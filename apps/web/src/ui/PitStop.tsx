import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { GameTop, ModeSwitch } from "./GameTop";
import { modalOpen } from "./HowToPlay";
import { AdBelow } from "./Ads";
import { GameAbout } from "../content/GameAbout";
import { FinishCard } from "./FinishCard";
import { gameFinished, gameStarted, shared } from "../games/events";
import { FRONT_AXLE, REAR_AXLE, TRACK_HALF, bareCar } from "../game/car";
import { loadGarage } from "../game3d/garage";
import type { PitCar } from "../game3d/storyCar";
import { dailyNumber, dateKey } from "../modes/daily";
import {
  type PitPlan,
  type PitResult,
  type StepGrade,
  WHEEL_NAME,
  type Wheel,
  dailyPlan,
  gradeStep,
  loadPitStop,
  makePlan,
  penaltyMs,
  pitShare,
  recordStop,
  secs,
  todaysStop,
  canRetryStop,
  verdict,
} from "../modes/pitstop";
import { ExtraLifeOffer } from "./ExtraLife";
import { extraLives } from "../games/extraLife";
import { Segments } from "./Segments";
import { Share } from "./icons";
import { primaryBtn, secondaryBtn } from "./styles";
import { shareLink } from "../shareLink";

type Phase = "idle" | "entering" | "service" | "hold" | "green" | "leaving" | "done";
type Mode = "daily" | "practice";

/* The pit box in metres: 8 wide, 11 deep, car centred at (4, 5.8), nose up. */
const BOX_W = 8;
const BOX_H = 11;
const CAR_X = 4;
const CAR_Y = 5.8;
const pctX = (m: number) => `${(m / BOX_W) * 100}%`;
const pctY = (m: number) => `${(m / BOX_H) * 100}%`;

type Spot = { x: number; y: number; w: number; l: number };
/** the drawn car's wheels, metres from its middle; the garage's car brings its own (game3d/storyCar.ts) */
const DRAWN: Record<Wheel, Spot> = {
  fl: { x: -TRACK_HALF, y: -FRONT_AXLE, w: 0.34, l: 0.66 },
  fr: { x: TRACK_HALF, y: -FRONT_AXLE, w: 0.34, l: 0.66 },
  rl: { x: -TRACK_HALF, y: -REAR_AXLE, w: 0.42, l: 0.74 },
  rr: { x: TRACK_HALF, y: -REAR_AXLE, w: 0.42, l: 0.74 },
};
const FOUR = Object.keys(DRAWN) as Wheel[];
/** the car's frame, metres (PIT_W and PIT_H in storyCar.ts, which loads three.js) */
const CAR_W = 3;
const CAR_H = 6.6;

/** a tyre cut from the picture of the car's own four; `worn` ones are duller */
function tyrePicture(car: PitCar | null, s: Spot, worn: boolean): CSSProperties | undefined {
  if (!car) return undefined;
  return {
    background: `url(${car.tyres}) ${((CAR_W / 2 + s.x - s.w / 2) / (CAR_W - s.w)) * 100}% ${((CAR_H / 2 + s.y - s.l / 2) / (CAR_H - s.l)) * 100}% / ${(CAR_W / s.w) * 100}% ${(CAR_H / s.l) * 100}% no-repeat`,
    boxShadow: "none",
    outline: "none",
    filter: `brightness(${worn ? 0.6 : 1.15}) drop-shadow(2px 4px 3px rgb(0 0 0 / 0.6))`,
  };
}

let drawn: { garage: string; car: Promise<PitCar | null> } | null = null;
/**
 * The player's car from the garage: undefined until it's settled, null when it can't be drawn. No stop starts before
 * that, as drawing it holds the page up; after 12 seconds (a slow connection) the drawn car takes its place.
 */
function usePitCar() {
  const [car, setCar] = useState<PitCar | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const mine = loadGarage();
    const garage = JSON.stringify(mine);
    if (drawn?.garage !== garage) drawn = { garage, car: import("../game3d/storyCar").then((m) => m.pitCar(mine)).catch(() => null) };
    void drawn.car.then((c) => live && setCar(c));
    const tooLong = window.setTimeout(() => setCar((c) => c ?? null), 12_000);
    return () => {
      live = false;
      clearTimeout(tooLong);
    };
  }, []);
  return car;
}

const GRADE_BG: Record<StepGrade, string> = { purple: "bg-purple", green: "bg-green", yellow: "bg-yellow", red: "bg-kerb" };
const GRADE_LINE: Record<StepGrade, string> = { purple: "var(--color-purple)", green: "var(--color-green)", yellow: "var(--color-yellow)", red: "var(--color-kerb)" };
const GRADE_TEXT: Record<StepGrade, string> = { purple: "text-purple", green: "text-green", yellow: "text-yellow", red: "text-kerb" };

const buzz = (ms: number | number[]) => navigator.vibrate?.(ms);

/** The car without wheels, drawn once from the game's own sprite code. */
function CarBody() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const { canvas } = bareCar(120);
    canvas.className = "h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    host.replaceChildren(canvas);
  }, []);
  return <div ref={ref} className="pit-body absolute inset-0" />;
}

/** The clock: runs from the car stopping to the release, plus penalties so far. */
function Clock({ phase, t0, endMs, penalty }: { phase: Phase; t0: number; endMs: number | null; penalty: number }) {
  const [now, setNow] = useState(0);
  const running = phase === "service" || phase === "hold" || phase === "green";
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  const ms = endMs ?? (running ? Math.max(0, now - t0) + penalty : 0);
  return (
    <div className={phase === "done" ? "text-paint" : running ? "text-paint" : "text-steel/60"} aria-live="off">
      <Segments text={secs(ms)} className="h-7 lg:h-9" ghost={0.12} />
    </div>
  );
}

/**
 * Pit stop. The car comes in and stops on its marks; the wheels light one at
 * a time in a random order, each showing its key (tap the wheel on a phone).
 * After the fourth, wait for the release light: go on green.
 */
export function PitStop({ onPlayDaily }: { onPlayDaily: () => void }) {
  const [rec, setRec] = useState(loadPitStop);
  const [mode, setMode] = useState<Mode>(() => (todaysStop(loadPitStop()) ? "practice" : "daily"));
  const [plan, setPlan] = useState<PitPlan>(() => (todaysStop(loadPitStop()) ? makePlan() : dailyPlan()));
  const [phase, setPhase] = useState<Phase>("idle");
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [splits, setSplits] = useState<number[]>([]);
  const [wrong, setWrong] = useState(0);
  const [early, setEarly] = useState(false);
  const [flash, setFlash] = useState<Wheel | null>(null);
  const [result, setResult] = useState<PitResult | null>(null);
  const [finish, setFinish] = useState(false);
  const [copied, setCopied] = useState(false);
  const t0 = useRef(0);
  const lastT = useRef(0);
  const greenAt = useRef(0);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clear = () => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clear, []);

  // the garage's car takes the drawn one's place between stops, never during one
  const pitCar = usePitCar();
  const onStage = useRef<PitCar | null>(null);
  if (phase === "idle") onStage.current = pitCar ?? null;
  const preparing = pitCar === undefined;
  const car = onStage.current;
  const at = car?.wheels ?? DRAWN;
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dailyDone = todaysStop(rec);
  const shown: PitResult | null = result ?? (mode === "daily" ? dailyDone : null);
  const locked = mode === "daily" && !!dailyDone && !canRetryStop(rec);

  const switchMode = (m: Mode) => {
    if (phase !== "idle" && phase !== "done") return;
    clear();
    setMode(m);
    setPlan(m === "daily" ? dailyPlan() : makePlan());
    setResult(null);
    setSplits([]);
    setWrong(0);
    setEarly(false);
    setPhase("idle");
  };

  const start = useCallback(() => {
    if (locked || preparing) return;
    gameStarted("pit-stop", mode);
    clear();
    const p = mode === "daily" ? dailyPlan() : result ? makePlan() : plan;
    setPlan(p);
    setAttempt((a) => a + 1);
    setStep(0);
    setSplits([]);
    setWrong(0);
    setEarly(false);
    setResult(null);
    setPhase("idle");
    // mount the car below the box, then let it roll in and settle on its marks
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setPhase("entering");
        later(
          () => {
            t0.current = lastT.current = performance.now();
            setPhase("service");
          },
          reduce ? 120 : 950,
        );
      }),
    );
  }, [locked, preparing, mode, plan, result, reduce]);

  const hit = useCallback(
    (by: { key?: string; wheel?: Wheel }) => {
      if (phase !== "service") return;
      const want = plan.order[step];
      const right = by.key ? by.key === plan.keys[step] : by.wheel === want;
      const now = performance.now();
      if (!right) {
        setWrong((w) => w + 1);
        setFlash(want);
        later(() => setFlash(null), 260);
        buzz([30, 40, 30]);
        return;
      }
      setSplits((s) => [...s, now - lastT.current]);
      lastT.current = now;
      buzz(12);
      if (step === 3) {
        setPhase("hold");
        later(() => {
          greenAt.current = performance.now();
          setPhase("green");
        }, plan.greenDelayMs);
      } else setStep(step + 1);
    },
    [phase, plan, step],
  );

  const release = useCallback(() => {
    if (phase === "hold") {
      if (!early) {
        setEarly(true);
        buzz([40, 30, 40]);
      }
      return;
    }
    if (phase !== "green") return;
    const now = performance.now();
    const all = [...splits, now - greenAt.current];
    const r: PitResult = { totalMs: Math.round(now - t0.current + penaltyMs({ wrongKeys: wrong, earlyRelease: early })), splits: all.map(Math.round), wrongKeys: wrong, earlyRelease: early };
    setSplits(all);
    setResult(r);
    setRec((x) => recordStop(x, r, mode === "daily" ? dateKey() : null));
    gameFinished("pit-stop", mode, { penalty: wrong > 0 || early });
    setPhase("leaving");
    later(() => {
      setPhase("done");
      setFinish(true);
    }, reduce ? 50 : 700);
  }, [phase, early, splits, wrong, mode, reduce]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || finish || modalOpen()) return; // a card has the keys while open
      const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (key === " " || key === "Enter") {
        e.preventDefault();
        if (phase === "idle" || phase === "done") start();
        else release();
      } else if (phase === "service" && /^[A-Z]$/.test(key)) hit({ key }); // any letter: a wrong one costs time
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [phase, start, release, hit, finish]);

  const share = async () => {
    if (!shown) return;
    shared("pit-stop");
    const text = mode === "daily" ? pitShare(shown, shareLink("/pit-stop", "share-pit-stop")) : t("Lapdle Pit stop: {s} s. Beat it: {link}", { s: secs(shown.totalMs), link: shareLink("/pit-stop", "share-pit-stop") });
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* share sheet dismissed */
    }
  };

  const penalty = penaltyMs({ wrongKeys: wrong, earlyRelease: early });
  const active = phase === "service" ? plan.order[step] : null;
  const doneWheels = new Set(plan.order.slice(0, phase === "service" ? step : phase === "idle" || phase === "entering" ? 0 : 4));
  // a wheel's name appears only once it lights, so the order isn't given away
  const reached = phase === "service" ? step + 1 : phase === "idle" || phase === "entering" ? (locked ? 4 : 0) : 4;
  const rows = [...plan.order.map((w, i) => (i < reached ? t(WHEEL_NAME[w]) : t("Wheel"))), t("Release")];
  const rowSplits = shown && phase !== "service" && phase !== "hold" && phase !== "green" ? shown.splits : splits;
  const avg = rec.recent.length ? rec.recent.reduce((a, b) => a + b, 0) / rec.recent.length : null;
  const carState = phase === "idle" ? "below" : phase === "leaving" || phase === "done" ? "gone" : "in";

  const act = () => (phase === "idle" || phase === "done" ? start() : release());
  const bar: [string, string] | null =
    phase === "idle"
      ? locked
        ? null
        : preparing
          ? [t("Getting your car ready"), "bg-graphite text-paint"]
          : [t("Call the car in"), "bg-ink text-night"]
      : phase === "entering"
        ? [t("Here it comes"), "bg-graphite text-paint"]
        : phase === "service"
          ? [t("Hit the lit tyre"), "bg-graphite text-paint"]
          : phase === "hold"
            ? [early ? t("Early: +1.0 s. Wait for green") : t("Wait for green"), "bg-lamp text-night"]
            : phase === "green"
              ? [t("Go"), "bg-green text-night"]
              : phase === "done" && mode === "practice"
                ? [t("Another stop"), "bg-ink text-night"]
                : null;
  const settled = phase === "leaving" || phase === "done" || locked;

  return (
    <div className="h-full overflow-y-auto">
      <div className="game-split max-lg:contents lg:grid lg:h-full lg:max-h-[860px] lg:min-h-[460px] lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        {/* the pit lane from above, filling the screen, the box in the middle of it */}
        <div
          className={`pit-lane relative h-[calc(100%-124px)] min-h-[400px] max-lg:[@media(max-height:740px)]:h-[calc(100%-62px)] touch-manipulation overflow-hidden select-none lg:h-auto lg:min-h-0 ${flash ? "pit-shake" : ""}`}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button, a, [role=dialog]")) return;
            act();
          }}
        >
          <div className="pit-stage absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            {/* painted floor: garage apron on the left, the box in yellow, the fast lane on the right */}
            <svg viewBox="0 0 800 1100" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
              <defs>
                <pattern id="apron" width="300" height="300" patternUnits="userSpaceOnUse">
                  <image href="/materials/concrete-paving.webp" width="300" height="300" preserveAspectRatio="none" />
                </pattern>
              </defs>
              <rect x="-3000" y="-1000" width="3110" height="3100" fill="#2b2d31" />
              <rect x="-3000" y="-1000" width="3110" height="3100" fill="url(#apron)" opacity="0.35" />
              <line x1="113" y1="-1000" x2="113" y2="2100" stroke="#e4e4df" strokeWidth="8" />
              <line x1="700" y1="-1000" x2="700" y2="2100" stroke="#e4e4df" strokeWidth="7" strokeDasharray="90 70" opacity="0.8" />
              <rect x="205" y="150" width="390" height="850" fill="none" stroke="#f5c518" strokeWidth="9" />
              <text x="400" y="264" textAnchor="middle" className="wide [text-shadow:none]!" fontSize="46" fill="#e4e4df" opacity="0.85">
                LAPDLE
              </text>
              {/* where the tyres stop */}
              {FOUR.map((w) => {
                const x = (CAR_X + at[w].x + Math.sign(at[w].x) * (at[w].w / 2 + 0.06)) * 100;
                const y = (CAR_Y + at[w].y) * 100;
                return <path key={w} d={`M${x} ${y - 45} L${x} ${y + 45}`} stroke="#e4e4df" strokeWidth="6" opacity="0.8" />;
              })}
            </svg>

            {/* the spare beside each wheel: a fresh tyre waiting, then the worn one, left on the ground */}
            {FOUR.map((w) => {
              const p = at[w];
              const left = p.x < 0;
              const done = doneWheels.has(w);
              return (
                <span key={w}>
                  <span
                    aria-hidden="true"
                    className={`pit-spare absolute -translate-x-1/2 -translate-y-1/2 ${done ? `pit-tyre-old ${left ? "pit-dropped-l" : "pit-dropped-r"}` : `pit-tyre-new ${left ? "pit-band-l" : "pit-band-r"}`}`}
                    style={{ left: pctX(CAR_X + p.x + Math.sign(p.x) * (p.w + 0.28)), top: pctY(CAR_Y + p.y), width: pctX(p.w), height: pctY(p.l), ...tyrePicture(car, p, done) }}
                  />
                  {active === w && (
                    // the key to press, for keyboards; on a phone the lit tyre itself is the target
                    <span
                      className={`pit-key wide pointer-events-none absolute -translate-y-1/2 [@media(hover:none)]:hidden ${left ? "-translate-x-full" : ""}`}
                      style={{ left: pctX(CAR_X + p.x + Math.sign(p.x) * (1.5 * p.w + 0.45)), top: pctY(CAR_Y + p.y) }}
                    >
                      {plan.keys[step]}
                    </span>
                  )}
                </span>
              );
            })}

            {/* the car: rolls in, sits on its marks, leaves on release */}
            <div
              key={attempt}
              className={`pit-car absolute -translate-x-1/2 -translate-y-1/2 pit-car-${carState}`}
              style={{ left: pctX(CAR_X), top: pctY(CAR_Y), width: pctX(CAR_W), height: pctY(CAR_H) }}
            >
              {FOUR.map((w) => {
                const p = at[w];
                const done = doneWheels.has(w);
                const on = active === w;
                const i = plan.order.indexOf(w);
                return (
                  <button
                    key={w}
                    aria-label={on ? t("{wheel} wheel, now: press {key}", { wheel: t(WHEEL_NAME[w]), key: plan.keys[step] }) : t("{wheel} wheel", { wheel: t(WHEEL_NAME[w]) })}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      hit({ wheel: w });
                    }}
                    disabled={phase !== "service"}
                    className={`pit-wheel absolute -translate-x-1/2 -translate-y-1/2 ${on ? "pit-wheel-on" : ""} ${flash === w ? "pit-wheel-flash" : ""}`}
                    style={{
                      left: `${((CAR_W / 2 + p.x) / CAR_W) * 100}%`,
                      top: `${((CAR_H / 2 + p.y) / CAR_H) * 100}%`,
                      width: `${(p.w / CAR_W) * 100}%`,
                      height: `${(p.l / CAR_H) * 100}%`,
                      // a changed wheel is ringed in its split's timing colour
                      outlineColor: done && splits[i] !== undefined ? GRADE_LINE[gradeStep(i, splits[i])] : undefined,
                    }}
                  >
                    {/* always a tyre on the hub: the worn one until the gun's done, then the fresh one seats */}
                    <span
                      key={done ? "fresh" : "worn"}
                      className={`pit-tyre ${done ? `pit-tyre-new ${p.x < 0 ? "pit-band-l pit-mount-l" : "pit-band-r pit-mount-r"}` : "pit-tyre-old"}`}
                      style={tyrePicture(car, p, !done)}
                    />
                  </button>
                );
              })}
              {car ? <img src={car.body} alt="" className="pointer-events-none absolute inset-0 h-full w-full" /> : <CarBody />}
            </div>
          </div>
          <div className="pit-night pointer-events-none absolute inset-0" />

          <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-night/85 to-transparent pb-8 [&_button]:pointer-events-auto [&_[role=dialog]]:pointer-events-auto">
            <GameTop game="pit-stop" title={t("Pit stop")} sub={<span className="[@media(max-height:460px)]:hidden">{mode === "daily" && !shown ? t("Today's stop. One attempt counts.") : t("Record: 1.80 s")}</span>} />
          </div>

          {/* the gantry over the box: the release lights and the clock */}
          <div className="pointer-events-none absolute top-[62px] left-1/2 flex -translate-x-1/2 items-center gap-3 border border-line bg-night px-3 py-2 [@media(max-height:460px)]:top-2 shadow-[0_8px_18px_rgb(0_0_0/0.55)] lg:top-[88px] lg:gap-4 lg:px-4 lg:py-3">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className={`pit-lamp h-5 w-5 rounded-full lg:h-6 lg:w-6 ${phase === "hold" || phase === "service" || phase === "entering" ? "pit-lamp-red" : ""}`} />
              <span className={`pit-lamp h-5 w-5 rounded-full lg:h-6 lg:w-6 ${phase === "green" || phase === "leaving" ? "pit-lamp-green" : ""}`} />
            </span>
            <Clock phase={phase} t0={t0.current} endMs={settled ? (shown?.totalMs ?? null) : null} penalty={penalty} />
            {(settled && shown ? penaltyMs(shown) : penalty) > 0 && (
              <span className="num text-[14px] font-semibold whitespace-nowrap text-kerb">+{((settled && shown ? penaltyMs(shown) : penalty) / 1000).toFixed(1)}</span>
            )}
          </div>

          {bar && (
            <button
              className={`wide absolute inset-x-3 bottom-3 grid h-14 [@media(max-height:460px)]:bottom-2 [@media(max-height:460px)]:h-11 place-items-center px-4 text-center text-[17px] leading-tight transition-colors duration-75 [text-shadow:none]! lg:right-auto lg:left-1/2 lg:w-[380px] lg:-translate-x-1/2 ${bar[1]}`}
              onPointerDown={(e) => {
                e.preventDefault();
                act();
              }}
              // a screen reader's press comes without a pointer
              onClick={(e) => e.detail === 0 && act()}
              aria-live="polite"
            >
              {bar[0]}
            </button>
          )}
        </div>

        <div className="flex flex-col border-line bg-board px-4 pt-3 pb-5 max-lg:border-t lg:overflow-y-auto lg:border-l lg:px-5 lg:pt-5">
          <div>
            <ModeSwitch mode={mode} free="practice" freeLabel={t("Practice")} onChange={switchMode} />
          </div>

          {(phase === "done" || locked) && shown && (
            <div className="rise mt-4">
              <p className="wide text-[22px] leading-tight text-paint">{t(verdict(shown.totalMs))}</p>
              {locked && <p className="mt-1.5 text-[14px] text-steel">{t("That was today's daily stop. Practice as much as you like.")}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {mode === "daily" && (
                  <button className={primaryBtn} onClick={() => switchMode("practice")}>
                    {t("Practice stops")}
                  </button>
                )}
                <button className={secondaryBtn} onClick={share}>
                  <Share className="h-4 w-4" /> {copied ? t("Copied") : t("Share")}
                </button>
                <button className={secondaryBtn} onClick={onPlayDaily}>
                  {t("Daily Quali")}
                </button>
              </div>
            </div>
          )}

          {/* the stop as a timing tower: one row per wheel in the order they lit, then the release */}
          <ol className="mt-4" aria-label={t("Splits")}>
            {rows.map((label, i) => {
              const ms = rowSplits[i];
              const grade = ms !== undefined ? gradeStep(i, ms) : null;
              const live = phase === "service" && i === step;
              return (
                <li key={`${label}-${i}`} className={`grid grid-cols-[4px_1fr_auto] items-center gap-3 py-1.5 pr-2 ${live ? "bg-graphite" : ""}`}>
                  <span className={`h-6 w-1 ${grade ? GRADE_BG[grade] : "bg-asphalt"}`} />
                  <span className={`text-[15px] ${ms !== undefined || live ? "text-paint" : "text-steel"}`}>{label}</span>
                  <span className={`num text-[16px] font-semibold ${grade ? GRADE_TEXT[grade] : "text-steel"}`}>{ms !== undefined ? secs(ms) : "-.---"}</span>
                </li>
              );
            })}
          </ol>

          <dl className="mt-4 flex gap-6 border-t border-line pt-4">
            {[
              [t("Best"), rec.best !== null ? secs(rec.best) : "-"],
              [t("Last 5 average"), avg !== null ? secs(avg) : "-"],
              [t("Stops"), String(rec.stops)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-[12px] text-steel">{k}</dt>
                <dd className="wide num text-[17px] leading-tight text-paint">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[14px] leading-snug text-steel">
            {t("Each wheel lights up in turn: hit its key, or tap the lit tyre on a phone. Then release the car on green. The fastest stop on record is 1.80 s.")}
          </p>
        </div>
      </div>
      {finish && shown && (
        <FinishCard
          game="pit-stop"
          eyebrow={mode === "daily" ? t("Pit stop #{n}", { n: dailyNumber() }) : t("Pit stop, practice")}
          title={t(verdict(shown.totalMs))}
          tone={rec.best !== null && shown.totalMs <= rec.best ? "win" : "neutral"}
          value={secs(shown.totalMs)}
          valueLabel={t("seconds")}
          message={
            shown.wrongKeys || shown.earlyRelease
              ? t(shown.earlyRelease ? "Includes {s} s of penalties (released before green)." : "Includes {s} s of penalties.", { s: (penaltyMs(shown) / 1000).toFixed(1) })
              : mode === "daily"
                ? t("Today's stop is on the board. Practice as much as you like.")
                : t("Clean stop: no penalties.")
          }
          stats={[
            [t("Best"), rec.best !== null ? secs(rec.best) : "-"],
            [t("Last 5"), avg !== null ? secs(avg) : "-"],
            [t("Stops"), String(rec.stops)],
          ]}
          shareText={mode === "daily" ? pitShare(shown, shareLink("/pit-stop", "share-pit-stop")) : t("Lapdle Pit stop: {s} s. Beat it: {link}", { s: secs(shown.totalMs), link: shareLink("/pit-stop", "share-pit-stop") })}
          again={
            mode === "daily"
              ? { label: t("Practice stops"), onClick: () => (setFinish(false), switchMode("practice")) }
              : { label: t("Go again"), onClick: () => (setFinish(false), start()) }
          }
          daily={mode === "daily" ? "daily pit stop" : undefined}
          extra={
            mode === "daily" && dailyDone && !dailyDone.retry && penaltyMs(dailyDone) > 0 && !extraLives("pit-stop", dateKey()) ? (
              <ExtraLifeOffer
                game="pit-stop"
                label={t("Watch an ad for one more stop")}
                onGranted={() => {
                  setFinish(false);
                  switchMode("daily");
                }}
              />
            ) : undefined
          }
          onClose={() => setFinish(false)}
        />
      )}
      <GameAbout id="pit-stop" />
      <AdBelow />
    </div>
  );
}

