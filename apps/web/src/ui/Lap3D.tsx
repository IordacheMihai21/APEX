import { useEffect, useRef, useState } from "react";
import { isChampion, loadGarage, numberToday } from "../game3d/garage";
import { t } from "../i18n";
import { type Game, PLAYBACK_SPEED } from "../game/game";
import { type LapCamera, LapScene, sessionHour } from "../game3d/lapScene";
import { LapSound } from "../game3d/lapSound";
import { saveLine, savedLine } from "../game3d/available";
import { yieldToPlayer } from "../game3d/quiet";
import { lapTime } from "./format";
import { Broadcast, LineMark, Pause, PlayMark, SoundOff, SoundOn } from "./icons";

type Samples = { elapsedMs: ArrayLike<number>; distance: ArrayLike<number> };
/** metres along a lap at tMs, and the ms at which it passed d metres */
const lerpBy = (xs: ArrayLike<number>, ys: ArrayLike<number>, x: number) => {
  let lo = 0;
  let hi = xs.length - 1;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[hi]) return ys[hi];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (xs[m] <= x) lo = m;
    else hi = m;
  }
  return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / Math.max(1e-6, xs[hi] - xs[lo]);
};
const distAt = (s: Samples, tMs: number) => lerpBy(s.elapsedMs, s.distance, tMs);
const timeAt = (s: Samples, d: number) => lerpBy(s.distance, s.elapsedMs, d);
type TowerRow = { name: string; gap: number; me: boolean };

const CAMERAS: LapCamera[] = ["chase", "tcam", "cockpit", "nose", "low", "rear", "tv", "aerial"];
const CAMERA_NAME: Record<LapCamera, string> = { chase: "Chase", tcam: "T-cam", cockpit: "Cockpit", nose: "Nose", low: "Front wheel", rear: "Rear", tv: "TV", aerial: "Helicopter" };
/** the 3D lap's playback: real time, or twice as fast (the map's own replay runs at PLAYBACK_SPEED) */
const SPEEDS = [1, 2];
const viewBtn = "grid h-11 w-11 place-items-center hover:text-paint";
const SPEED_KEY = "apex.lap3d.speed";
const savedSpeed = () => {
  try {
    const x = Number(localStorage.getItem(SPEED_KEY));
    return SPEEDS.includes(x) ? x : 1;
  } catch {
    return 1;
  }
};

/**
 * The Daily Quali lap in 3D, over the map while the lap runs: game3d/lapScene.ts draws the circuit and the car on the
 * game's own race clock, so the timing tower and the sectors above stay in step. A button opens the
 * cameras; the lap can be paused and moved to any point of it.
 * Loaded only when the player watches in 3D, with three.js.
 */
export default function Lap3D({ game, visible, onTooSlow, onReady, onFailed }: { game: Game; visible: boolean; onTooSlow?: () => void; onReady?: () => void; onFailed?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<LapScene | null>(null);
  const [cam, setCam] = useState<LapCamera>("chase");
  const [choosing, setChoosing] = useState(false);
  // the clock is running (not the lights): the lap can be held and moved
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const scrub = useRef<HTMLInputElement>(null);
  /** the bar is held: it follows the finger, not the clock */
  const scrubbing = useRef(false);
  const [failed, setFailed] = useState(false);
  const sound = useRef<LapSound | null>(null);
  const [muted, setMuted] = useState(false);
  const [ghostName, setGhostName] = useState<string | null>(null);
  const [speed, setSpeed] = useState(savedSpeed);
  const [lineOn, setLineOn] = useState(savedLine);
  // racing the day's top laps: the running order, live
  const [tower, setTower] = useState<TowerRow[] | null>(null);

  // a lap that freezes for seconds is better off continuing on the map
  useEffect(() => {
    if (!scene || !visible) return;
    if (typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes?.includes("longtask")) return;
    const watch = new PerformanceObserver((list) => {
      if (list.getEntries().some((e) => e.duration > 8000)) {
        watch.disconnect();
        onTooSlow?.();
      }
    });
    watch.observe({ type: "longtask" });
    return () => watch.disconnect();
  }, [scene, visible, onTooSlow]);

  useEffect(() => {
    let live = true;
    let made: LapScene | null = null;
    const debug = new URLSearchParams(location.search).has("perf") || (window as Window & { __lap3dDebug?: boolean }).__lap3dDebug === true;
    const mark = (stage: string) => { if (debug) performance.mark(`lap3d:${stage}`); };
    const mine = loadGarage();
    mark("create-start");
    LapScene.create(canvas.current!, game.track.id, game.condition, sessionHour(game.track.id), mine)
      .then(async (s) => {
        mark("create-done");
        if (!live) return s.dispose();
        made = s;
        // your number; number 1 if you set yesterday's fastest lap (and want it)
        s.setCarNumber(numberToday(mine, false));
        void isChampion().then((c) => live && c && s.setCarNumber(numberToday(mine, true)));
        // the audio context too: opening the audio device can hold the page for most of a second, so it's made
        // before the 3D scene appears, silent until a tap lets it play
        let audioReady: Promise<void> = Promise.resolve();
        if (!sound.current) {
          await yieldToPlayer();
          if (!live) return;
          sound.current = new LapSound();
          mark("audio-start");
          audioReady = sound.current.start().then(() => mark("audio-done")).catch(() => mark("audio-error"));
          setMuted(sound.current.isMuted);
          if (import.meta.env.DEV) (window as unknown as { __lapSound: LapSound }).__lapSound = sound.current;
        }
        // Keep the map visible until shaders, textures and audio are ready. A
        // tap during preparation starts the lap without this work on its frames.
        s.resize(canvas.current!.clientWidth, canvas.current!.clientHeight);
        await yieldToPlayer();
        if (!live) return;
        mark("warm-start");
        await Promise.all([s.warm().then(() => mark("warm-done")).catch(() => mark("warm-error")), audioReady]);
        if (!live) return;
        mark("scene-visible");
        setScene(s);
        onReady?.();
      })
      .catch((error) => {
        mark("create-error");
        if (debug) console.error("Lap3D preparation failed", error);
        if (live) {
          setFailed(true);
          onFailed?.();
        }
      });
    return () => {
      live = false;
      made?.dispose();
    };
  }, [game]);

  useEffect(() => {
    if (!scene) return;
    const el = canvas.current!;
    const ro = new ResizeObserver(() => scene.resize(el.clientWidth, el.clientHeight));
    ro.observe(el);
    scene.resize(el.clientWidth, el.clientHeight);
    let raf = 0;
    let lapOf: unknown = null;
    let towerAt = 0;
    // too slow to watch: under about 15 frames a second for six seconds of the lap (the resolution drops first, see
    // adaptResolution), or one frame held 8 s
    let last = 0;
    let slowFor = 0;
    let gaveUp = false;
    const resetTiming = () => { last = 0; slowFor = 0; };
    document.addEventListener("visibilitychange", resetTiming);
    window.addEventListener("pageshow", resetTiming);
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) {
        sound.current?.fade();
        resetTiming();
        return;
      }
      const now = performance.now();
      if (last) {
        const dt = now - last;
        slowFor = dt > 66 ? slowFor + dt : Math.max(0, slowFor - dt);
        if (!gaveUp && (slowFor > 6000 || dt > 8000)) {
          gaveUp = true;
          onTooSlow?.();
        }
      }
      last = now;
      const lv = game.lapView();
      if (!lv) return;
      if (lv.sim !== lapOf) {
        lapOf = lv.sim;
        scene.setLap(lv.sim, lv.ghost, lv.ghostScale);
        scene.setRivals(lv.rivals.map((r) => r.sim));
        setGhostName(lv.ghostName);
        if (!lv.rivals.length) setTower(null);
        // the sound starts with the lap (the race button was the tap browsers need)
        sound.current?.resume();
      }
      scene.frame(lv.tMs);
      setRunning(lv.phase === "race");
      const bar = scrub.current;
      if (bar) {
        const [from, to] = lv.span;
        const at = Math.max(from, lv.tMs);
        bar.min = String(Math.ceil(from));
        bar.max = String(Math.floor(to));
        if (!scrubbing.current) bar.value = String(at);
        bar.style.setProperty("--at", `${((at - from) / (to - from)) * 100}%`);
        // whole seconds: a screen reader reads it again each time it changes
        bar.setAttribute("aria-valuetext", lapTime(Math.floor(at / 1000) * 1000));
      }
      // the running order, four times a second: by distance covered, the gap as the time since the car in front was there
      if (lv.rivals.length && now - towerAt > 250) {
        towerAt = now;
        const tm = Math.max(0, lv.tMs);
        const cars = [
          { name: t("You"), s: lv.sim.samples, me: true },
          { name: lv.ghostName || t("the leader"), s: lv.ghost.samples, me: false },
          ...lv.rivals.map((r) => ({ name: r.name || t("Unnamed driver"), s: r.sim.samples, me: false })),
        ].map((c) => ({ ...c, d: distAt(c.s, tm) }));
        cars.sort((a, b) => b.d - a.d);
        setTower(cars.map((c) => ({ name: c.name, me: c.me, gap: (tm - timeAt(cars[0].s, c.d)) / 1000 })));
      }
      game.setWheelDrive(scene.wheelGear, scene.wheelRevs);
      const tele = scene.telemetry;
      // by the game's phase, not the scene's lap clock: on the first frame of the race that clock still reads 0, and
      // fading then silenced the whole lap until the next tap
      if (!lv.paused && (lv.phase === "race" || lv.phase === "lights")) sound.current?.update(tele.v, tele.along, { distance: tele.cameraDistance, onboard: tele.onboard, wall: tele.wallNear }, tele.crowdNear);
      else sound.current?.fade();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      game.setWheelDrive(null);
      ro.disconnect();
      document.removeEventListener("visibilitychange", resetTiming);
      window.removeEventListener("pageshow", resetTiming);
    };
  }, [scene, game, visible]);
  useEffect(() => {
    // browsers that only let audio start inside a tap (Safari): the race button's tap wakes it
    const wake = () => sound.current?.resume();
    document.addEventListener("pointerup", wake, true);
    return () => {
      document.removeEventListener("pointerup", wake, true);
      sound.current?.dispose();
    };
  }, []);

  useEffect(() => scene?.setCamera(cam), [scene, cam]);
  // the lap over, skipped, or carrying on on the map: never left paused
  useEffect(() => {
    if (!visible) return;
    return () => {
      game.setPaused(false);
      setPaused(false);
      setRunning(false);
      scrubbing.current = false;
    };
  }, [visible, game]);
  useEffect(() => scene?.setLineVisible(lineOn), [scene, lineOn]);

  // while the 3D lap is on screen, the map underneath needn't be drawn, nor the theme's snow and lights move (index.css)
  useEffect(() => {
    if (!scene || !visible) return;
    const page = document.documentElement.classList;
    game.setCovered(true);
    page.add("full-3d");
    return () => {
      game.setCovered(false);
      page.remove("full-3d");
    };
  }, [scene, visible, game]);

  // Keep the chosen 3D pace even while its scene is preparing: the temporary
  // map must not race through the lap at 4x before the 3D view can appear.
  useEffect(() => {
    if (!visible || failed) return;
    game.setSpeed(speed);
    return () => game.setSpeed(PLAYBACK_SPEED);
  }, [visible, failed, game, speed]);

  // the controls come up at the start, on a tap, a move of the mouse or a key, and leave the picture to the car after
  const [shown, setShown] = useState(true);
  const hold = paused || choosing;
  useEffect(() => {
    if (!scene || !visible) return;
    let timer = 0;
    const show = () => {
      setShown(true);
      clearTimeout(timer);
      if (!hold) timer = window.setTimeout(() => (scrubbing.current ? show() : setShown(false)), 3000);
    };
    show();
    const events = ["pointerdown", "pointermove", "keydown"] as const;
    for (const e of events) window.addEventListener(e, show);
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, show);
    };
  }, [scene, visible, hold]);

  return (
    <div className={`absolute inset-0 ${visible && scene ? "" : "pointer-events-none invisible"}`} aria-hidden={!visible || !scene}>
      {/* over the map for a moment: a phone's graphics chip, idle while the line was drawn, drops its first few frames */}
      <canvas ref={canvas} className={`h-full w-full ${visible && scene ? "lap3d-in" : ""}`} aria-label={t("The lap in 3D")} />
      {!scene && !failed && visible && <p className="absolute inset-0 grid place-items-center bg-night/80 text-[14px] text-steel">{t("Loading the circuit in 3D…")}</p>}
      {scene && visible && tower && (
        <ol className={`absolute top-[56px] left-2 min-w-[150px] bg-night/70 py-1 text-[12px] transition-opacity duration-300 min-[720px]:top-2 ${shown ? "max-[719px]:opacity-0" : ""}`} aria-label={t("Running order")}>
          {tower.map((r, i) => (
            <li key={r.name + i} className={`flex items-baseline gap-2 px-2 py-0.5 ${r.me ? "bg-ink/25 text-paint" : "text-paint/85"}`}>
              <span className="num w-4 text-steel">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
              <span className="num text-steel">{i === 0 ? "" : `+${r.gap.toFixed(1)}`}</span>
            </li>
          ))}
        </ol>
      )}
      {/* the controls, one group under the timing strip: pause, the place in the lap and the pace; then how you watch it, and Skip */}
      {scene && visible && (
        <div className={`absolute inset-x-0 top-[52px] z-[1] mx-auto flex max-w-[460px] flex-col items-center px-1 text-paint/90 [filter:drop-shadow(0_1px_2px_rgb(0_0_0/0.8))] transition-opacity duration-300 ${shown ? "" : "pointer-events-none opacity-0"}`}>
          {running && (
            <div className="flex w-full items-stretch">
              <button
                className="grid h-11 w-11 shrink-0 place-items-center hover:text-paint"
                onClick={() => {
                  game.setPaused(!paused);
                  setPaused(!paused);
                }}
                aria-label={paused ? t("Resume") : t("Pause")}
              >
                {paused ? <PlayMark className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <input
                ref={scrub}
                type="range"
                step={1}
                defaultValue={0}
                aria-label={t("Place in the lap")}
                className="trap-range scrub-range h-11 min-w-0 flex-1"
                onPointerDown={() => {
                  scrubbing.current = true;
                  game.setPaused(true);
                  // on the window: the finger is often lifted off the bar
                  const drop = () => {
                    window.removeEventListener("pointerup", drop);
                    window.removeEventListener("pointercancel", drop);
                    if (!scrubbing.current) return; // the lap was left meanwhile
                    scrubbing.current = false;
                    game.setPaused(paused);
                  };
                  window.addEventListener("pointerup", drop);
                  window.addEventListener("pointercancel", drop);
                }}
                onInput={(e) => {
                  game.seek(Number(e.currentTarget.value));
                  scene.cut();
                }}
              />
              <button
                className="num h-11 w-11 shrink-0 text-[13px] font-bold hover:text-paint"
                onClick={() => {
                  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
                  setSpeed(next);
                  try {
                    localStorage.setItem(SPEED_KEY, String(next));
                  } catch {
                    // private mode: the choice lasts the visit
                  }
                }}
                aria-label={`${t("Change speed")}: ${speed === 1 ? t("real time") : `${speed}×`}`}
              >
                {speed}×
              </button>
            </div>
          )}
          <div className="flex w-full items-center">
            <button className={viewBtn} onClick={() => setChoosing(!choosing)} aria-expanded={choosing} aria-label={`${t("Change camera")}: ${t(CAMERA_NAME[cam])}`} title={t("Change camera")}>
              <Broadcast className="h-5 w-5" />
            </button>
            <button
              className={`${viewBtn} ${lineOn ? "" : "text-steel/60"}`}
              onClick={() => {
                const next = !lineOn;
                setLineOn(next);
                saveLine(next);
              }}
              aria-pressed={lineOn}
              aria-label={lineOn ? t("Racing line: on") : t("Racing line: off")}
              title={lineOn ? t("Racing line: on") : t("Racing line: off")}
            >
              <LineMark className="h-5 w-5" />
            </button>
            <button
              className={`${viewBtn} ${muted ? "text-steel/60" : ""}`}
              onClick={() => {
                const next = !muted;
                sound.current?.setMuted(next);
                setMuted(next);
              }}
              aria-pressed={!muted}
              aria-label={muted ? t("Sound: off") : t("Sound: on")}
              title={muted ? t("Sound: off") : t("Sound: on")}
            >
              {muted ? <SoundOff className="h-5 w-5" /> : <SoundOn className="h-5 w-5" />}
            </button>
            <button className="ml-auto h-11 px-3 text-[14px] font-bold hover:text-paint" onClick={() => game.skip()}>
              {t("Skip")}
            </button>
          </div>
          {choosing && (
            <div className="grid w-[264px] grid-cols-2 border border-line bg-night/90" role="radiogroup" aria-label={t("Change camera")}>
              {CAMERAS.map((c) => (
                <button
                  key={c}
                  role="radio"
                  aria-checked={c === cam}
                  className={`px-3 py-2 text-left text-[13px] font-semibold ${c === cam ? "bg-ink text-night" : "text-paint hover:bg-graphite"}`}
                  onClick={() => {
                    setCam(c);
                    // on a phone the list covers the car
                    if (innerWidth < 720 || innerHeight <= 460) setChoosing(false);
                  }}
                >
                  {t(CAMERA_NAME[c])}
                </button>
              ))}
            </div>
          )}
          {ghostName !== null && !tower && (
            <p className="text-[12px] font-semibold">{t("Ghost: {name}, the day's fastest", { name: ghostName || t("the leader") })}</p>
          )}
        </div>
      )}
    </div>
  );
}
