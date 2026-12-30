import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { type CornerView, type Shot, type Spot, createCornerView } from "../game3d/cornerView";
import { LapSound, soundMuted } from "../game3d/lapSound";
import { type Case, ROOM, type Scene, drive } from "../modes/detective";
import type { CornerData } from "../modes/makeCorner";
import { SoundOff, SoundOn } from "./icons";

export type Look = "all" | "marks" | "car" | "gap";

/** Where each view is seen from; `mine`: where the player's last car stopped (m along the way). */
function shotOf(look: Look, z: Scene, mine: number | null): Shot {
  const [b, w] = [z.way.at(z.brakeS), z.way.at(z.stopS, z.aside)];
  const far = Math.hypot(w.x - b.x, w.y - b.y);
  const [dx, dy] = [(w.x - b.x) / far, (w.y - b.y) / far];
  // the corner's side, where the road is
  const side = Math.sign(z.aside);
  const along = (m: number, up: number, out = 0): Spot => [b.x + dx * m - dy * side * out, b.y + dy * m + dx * side * out, up];
  /** from behind at a height: the first point near the bottom of the picture, the stop under the title */
  const behind = (from: number, back: number, high: number): Shot => {
    const [near, end] = [Math.atan2(high, back), Math.atan2(high, back + far - from)];
    return { eye: along(from - back, high), at: along(from + high / Math.tan(end + (near - end) * 0.39) - back, 0), fov: (((near - end) / 0.36) * 180) / Math.PI };
  };
  if (look === "all") return behind(0, 40, 27);
  if (look === "marks") return behind(far * 0.45, 13, 6);
  if (look === "car") return { eye: along(far - 9, 2.6, 6), at: along(far, 0.6), fov: 42 };
  const gap = mine === null ? 0 : mine - z.stopS;
  const size = 9 + Math.abs(gap) * 0.75;
  return { eye: along(far + gap / 2 - size * 0.75, 3 + size * 0.42, size * 0.75), at: along(far + gap / 2, 0.3), fov: 46 };
}

const mix = (a: Shot, b: Shot, u: number): Shot => {
  const to = (p: Spot, q: Spot) => p.map((v, n) => v + (q[n] - v) * u) as Spot;
  return { eye: to(a.eye, b.eye), at: to(a.at, b.at), fov: a.fov + (b.fov - a.fov) * u };
};
/** the same view from further round (radians), for a drag across the picture */
const turned = (s: Shot, a: number): Shot => {
  const [x, y] = [s.eye[0] - s.at[0], s.eye[1] - s.at[1]];
  return { ...s, eye: [s.at[0] + x * Math.cos(a) - y * Math.sin(a), s.at[1] + x * Math.sin(a) + y * Math.cos(a), s.eye[2]] };
};
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The case on its real circuit, in 3D: the other car where it stopped, its marks on the road, and the places where the
 * player's tries stopped. A try is driven by the player's own car; the last one with the other car beside it, at its
 * true speed. Drawn only while something moves.
 */
export default function CaseScene({ data, kase, scene, tries, look, told, run, onRan, onReady }: { data: CornerData; kase: Case; scene: Scene; tries: { kmh: number; stop: number }[]; look: Look; told: boolean; run: { kmh: number; both: boolean } | null; onRan: (hitBarrier: boolean) => void; onReady: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const speed = useRef<HTMLSpanElement>(null);
  const sound = useRef<LapSound | null>(null);
  const other = useRef<((x: number, y: number, heading: number, v: number) => void) | null>(null);
  const [view, setView] = useState<CornerView | null>(null);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(soundMuted);
  const cam = useRef<Shot | null>(null);
  const turn = useRef(0);
  /** draws the still picture again, after a drag */
  const redraw = useRef<(() => void) | null>(null);
  const skip = useRef(false);
  /** the last frame driven, for the still picture after it */
  const ended = useRef<ReturnType<typeof drive>[number] | null>(null);
  const done = useRef({ onRan, onReady });
  done.current = { onRan, onReady };

  useEffect(() => {
    let live = true;
    let made: CornerView | null = null;
    const fail = () => {
      if (!live) return;
      setFailed(true);
      done.current.onReady();
    };
    const start = async () => {
      // (a beat later: React's development double mount would build two scenes on one canvas)
      await Promise.resolve();
      if (!live) return;
      const v = await createCornerView(canvas.current!, data, kase.condition);
      if (!live) return v.dispose();
      made = v;
      v.setLineVisible(false);
      v.setCamera?.("chase");
      const sv = v.survey;
      if (sv) {
        const { way, brakeS, stopS, aside } = scene;
        const put = await sv.addCar();
        if (!live) return;
        other.current = put;
        // its marks: two tyres wide, from the brakes to where it stands
        for (const wheel of [-0.8, 0.8]) {
          const strip: [number, number, number, number][] = [];
          for (let s = brakeS; s < stopS - 1.5; s += 1.5) {
            const [l, r] = [way.at(s, aside + wheel + 0.17), way.at(s, aside + wheel - 0.17)];
            strip.push([l.x, l.y, r.x, r.y]);
          }
          sv.paint(`mark${wheel}`, strip, "#060607", 0.8);
        }
        const across = [-0.35, 0.35].map((m) => [way.at(brakeS + m, 6), way.at(brakeS + m, -6)]);
        sv.paint("brake", across.map(([l, r]) => [l.x, l.y, r.x, r.y]), "#ff6a13");
      }
      setView(v);
      done.current.onReady();
    };
    start().catch(fail);
    return () => {
      live = false;
      made?.dispose();
      sound.current?.dispose();
      sound.current = null;
    };
  }, [data, kase, scene]);

  // where the tries stopped, painted across the way
  useEffect(() => {
    if (!view?.survey) return;
    const { way } = scene;
    tries.forEach(({ stop }, i) => {
      const at = Math.min(stop, way.turnS + way.edge + ROOM[kase.corner.id]);
      const across = [-0.18, 0.18].map((m) => [way.at(at + m, 2.2), way.at(at + m, -2.2)]);
      view.survey!.paint(`try${i}`, across.map(([l, r]) => [l.x, l.y, r.x, r.y]), "#ff6a13");
    });
  }, [view, tries, scene, kase]);

  // the still picture: the camera eases from one view to the next
  useEffect(() => {
    if (!view || run) return;
    const { way, brakeS, stopS, aside } = scene;
    const last = tries[tries.length - 1] ?? null;
    turn.current = 0;
    const barrier = way.turnS + way.edge + ROOM[kase.corner.id];
    const goal = shotOf(look, scene, last && Math.min(last.stop, barrier));
    const from = cam.current ?? { ...goal, eye: [goal.eye[0], goal.eye[1], goal.eye[2] + 14] as Spot };
    const wreck = drive(kase, scene, scene.speed, true).pop()!;
    // before a try the player's car waits at the brakes
    const wait = way.at(brakeS - 4);
    const mine = ended.current ?? { ...wait, kappa: 0, s: brakeS - 4 };
    const spots: [Spot, string][] = [];
    const spot = (s: number, off: number, up: number): Spot => {
      const p = way.at(s, off);
      return [p.x, p.y, up];
    };
    if (look === "all") spots.push([spot(brakeS, 0, 1.4), t("It braked here")]);
    // side by side at the end, one tag over both
    const together = told && look === "gap" && !!last && Math.abs(last.stop - stopS) < 6;
    if (look !== "marks") spots.push([spot(stopS, together ? aside / 2 : aside, together ? 3 : 1.6), look === "gap" ? `${told ? scene.speed : "?"} km/h` : `${Math.round(stopS - brakeS)} m`]);
    if (look === "gap" && last && !together) spots.push([spot(Math.min(last.stop, barrier), 0, 1.6), `${last.kmh} km/h`]);
    if (look === "car") for (const y of tries) spots.push([spot(Math.min(y.stop, barrier), 0, 0.3), String(y.kmh)]);
    const label = () => {
      const el = tags.current;
      if (!el || !view.survey) return;
      while (el.children.length < spots.length) el.append(Object.assign(document.createElement("p"), { className: el.dataset.tag! }));
      const [w, h] = [box.current!.clientWidth, box.current!.clientHeight];
      const used: [number, number][] = [];
      const placed = [...el.children].map((node, i) => ({ p: node as HTMLElement, at: spots[i] && view.survey!.onScreen(spots[i][0]), text: spots[i]?.[1] }));
      // the nearest first: one that would cover it moves up, off the cars
      placed.sort((a, b) => (b.at?.[1] ?? 0) - (a.at?.[1] ?? 0));
      placed.forEach(({ p, at, text }) => {
        p.hidden = !at || at[0] < 0.02 || at[0] > 0.98 || at[1] < 0.1 || at[1] > 0.98;
        if (!at || p.hidden) return;
        let x = Math.min(0.84, Math.max(0.16, at[0])) * w;
        // never over the title, nor over another: above it, or beside it where there's no room
        let y = Math.max(at[1] * h, 130);
        for (const [ux, uy] of used)
          if (Math.abs(ux - x) < 104 && Math.abs(uy - y) < 34) {
            if (uy >= 166) y = uy - 36;
            else x = ux + (ux < w / 2 ? 112 : -112);
          }
        used.push([x, y]);
        p.textContent = text;
        p.style.left = `${x}px`;
        p.style.top = `${y}px`;
      });
    };
    const paint = (dt: number) => {
      view.survey?.setShot(cam.current && turned(cam.current, turn.current));
      other.current?.(wreck.x, wreck.y, wreck.heading, 0);
      view.render(mine, 0, false, dt);
      label();
    };
    redraw.current = () => paint(0);
    const long = still() ? 1 : 1100;
    let raf = 0;
    let t0 = 0;
    let before = 0;
    const tick = (now: number) => {
      t0 ||= now;
      const u = Math.min(1, (now - t0) / long);
      cam.current = mix(from, goal, u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);
      paint(before ? Math.min(0.1, (now - before) / 1000) : 1 / 60);
      before = now;
      // a moment more: the car's own easing settles
      if (now - t0 < long + 300) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const ro = new ResizeObserver(() => {
      view.resize(box.current!.clientWidth, box.current!.clientHeight);
      if (cam.current) paint(0);
    });
    ro.observe(box.current!);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      redraw.current = null;
    };
  }, [view, look, told, run, tries, kase, scene]);

  // a try: the player's car drives it (and beside it the other one, on the last)
  useEffect(() => {
    if (!run) return;
    if (failed) return done.current.onRan(false);
    if (!view) return;
    skip.current = false;
    view.survey?.setShot(null);
    for (const p of tags.current?.children ?? []) (p as HTMLElement).hidden = true;
    view.reset();
    const frames = drive(kase, scene, run.kmh);
    const theirs = drive(kase, scene, scene.speed, true);
    const length = run.both ? Math.max(frames.length, theirs.length) : frames.length;
    const eng = (sound.current ??= new LapSound());
    void eng.start();
    eng.resume();
    const ro = new ResizeObserver(() => view.resize(box.current!.clientWidth, box.current!.clientHeight));
    ro.observe(box.current!);
    let raf = 0;
    let t0 = 0;
    let before = 0;
    let i = 0;
    let drawn = frames[0];
    const tick = (now: number) => {
      t0 ||= now;
      const to = skip.current ? length - 1 : Math.min(length - 1, Math.floor(((now - t0) / 1000) * 60));
      // off the road it is drawn every 2 m at least: the scene looks for the barrier where it draws the car
      do {
        i = Math.min(i + 1, to);
        const f = frames[Math.min(i, frames.length - 1)];
        const o = theirs[run.both ? Math.min(i, theirs.length - 1) : theirs.length - 1];
        if (i === to || (f.s === undefined && Math.hypot(f.x - drawn.x, f.y - drawn.y) > 2)) {
          drawn = f;
          other.current?.(o.x, o.y, o.heading, run.both ? o.v : 0);
          view.render(f, f.v, f.braking, before ? Math.min(0.1, (now - before) / 1000) : 1 / 60);
          before = now;
        }
        ended.current = f;
      } while (i < to);
      const f = ended.current!;
      const v = view.crashed ? 0 : f.v;
      eng.update(v, f.braking ? -30 : 8, { distance: 5, onboard: false }, view.crowd);
      if (speed.current) speed.current.textContent = String(Math.round(v * 3.6));
      if (i < length - 1) raf = requestAnimationFrame(tick);
      else {
        eng.fade();
        cam.current = null;
        done.current.onRan(view.crashed);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      eng.fade();
    };
  }, [run, view, failed, kase, scene]);

  const drag = useRef<{ x: number; from: number } | null>(null);
  return (
    <div ref={box} className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvas}
        className="block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing"
        aria-label={t("The scene in 3D: the other car where it stopped, and its brake marks")}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, from: turn.current };
        }}
        onPointerMove={(e) => {
          if (!drag.current || !redraw.current) return;
          turn.current = Math.max(-0.7, Math.min(0.7, drag.current.from - (e.clientX - drag.current.x) / 260));
          redraw.current();
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <div ref={tags} data-tag="wide num pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] bg-night/85 px-2.5 py-1.5 text-[15px] leading-none whitespace-nowrap text-paint md:text-[18px]" />
      {!view && <p className="absolute inset-0 grid place-items-center bg-night p-6 text-center text-[14px] text-steel">{failed ? t("This device can't show the scene in 3D. The numbers still work.") : t("Loading the corner…")}</p>}
      {run && !failed && (
        <>
          <button
            type="button"
            onClick={() => {
              setMuted(!muted);
              (sound.current ??= new LapSound()).setMuted(!muted);
            }}
            aria-label={muted ? t("Turn the engine sound on") : t("Turn the engine sound off")}
            aria-pressed={!muted}
            className="absolute bottom-3 left-3 grid h-11 w-11 place-items-center bg-night/85 text-paint"
          >
            {muted ? <SoundOff className="h-5 w-5" /> : <SoundOn className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => (skip.current = true)} className="absolute bottom-3 left-16 h-11 bg-night/85 px-4 text-[14px] font-semibold text-paint">
            {t("Skip")}
          </button>
          <p className="absolute right-3 bottom-3 bg-night/85 px-3 py-2">
            <span ref={speed} className="wide num text-[28px] leading-none text-paint" /> <span className="text-[13px] text-steel">km/h</span>
          </p>
        </>
      )}
    </div>
  );
}
