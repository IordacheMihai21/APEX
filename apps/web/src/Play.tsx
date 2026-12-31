import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { tomorrowQuali } from "./games/tomorrow";
import { t, tn } from "./i18n";
import { CATALOG, loadScenery, loadTrack } from "./game/catalog";
import { type Condition, LINE_STYLES, type LineStyle } from "@apex/engine";
import { Game, type MapView, type Mode, type Snapshot } from "./game/game";
import { challengeLap, challengeOpened, gameFinished, gameStarted } from "./games/events";
import { DAILY_HINT_AFTER_LAPS, DAILY_LAPS, type DailyRecord, bestMedal, conditionOf, endDay, recordHint, loadDaily, recordLap, poleLap } from "./modes/daily";
import { type Grade, gradeFor } from "./modes/grading";
import { type RoundOutcome, SEASON_LAPS, SEASON_ROUNDS, type SeasonStore, currentTrack, loadSeason, newSeason, recordSeasonLap, rivalMs, seasonDone } from "./modes/season";
import { CornerTower } from "./ui/CornerTower";
import { DragSheet } from "./ui/PhoneSheet";
import { NextToday } from "./ui/NextToday";
import { KofiButton } from "./ui/Kofi";
import { ShareDayButton } from "./ui/ShareDay";
import { ReminderOffer } from "./ui/Reminder";
import { go } from "./ui/FinishCard";
import { usePhone } from "./ui/usePhone";
import { GateSlider } from "./ui/GateSlider";
import { LapGrid } from "./ui/LapGrid";
import { RaceHud, SectorCells } from "./ui/RaceHud";
import { SpeedTrace } from "./ui/SpeedTrace";
import { MedalDisc, MedalRow } from "./ui/Medals";
import { MEDAL_COLOR, MEDAL_NAME, medalFor, realPole } from "./modes/medals";
import { challengeUrl } from "./modes/challenge";
import { Roll } from "./ui/Roll";
import { delta, lapTime } from "./ui/format";
import { ChevronDown, ChevronRight, Frame, Minus, NudgeLeft, NudgeRight, Plus, Undo, WholeTrack } from "./ui/icons";
import { iconBtn, primaryBtn, secondaryBtn } from "./ui/styles";
import { Loading, ShareButton, StandingLine, boardOf, dailyShare, dayHeadline, useCountdown } from "./Dialogs";
import { cachedStanding, fetchLeaderLap, fetchTopLaps, submitDailyLine } from "./online";
import { roadPlayed } from "./community";
import { CORNER_MEDAL_MS, type CornerWeek, cornerMedal, cornerShare, daysLeft, loadCornerWeek, recordCornerRun, weekNumber, weeklyCorner } from "./modes/corner";
import { shareLink } from "./shareLink";
import { has3D, lap3DOn, setLap3D } from "./game3d/available";
import { LoadingTips } from "./ui/LoadingTips";
import { loadGarage } from "./game3d/garage";

// the 3D view of a corner (three.js and the corner's surroundings) loads only when it is opened
const Corner3D = lazy(() => import("./ui/Corner3D"));
const Lap3D = lazy(() => import("./ui/Lap3D"));
/** the flying lap's run towards the line in 3D before the lights start lighting (ms) */
const FLYING_MS = 3000;
const Garage3D = lazy(() => import("./ui/Garage3D").then((m) => ({ default: m.Garage3D })));
/** The 3D view, live since 16 Nov 2026 on the circuits whose 3D world is built (has3D). */
const SHOW_3D = true;

const GRADE_TEXT: Record<Grade, string> = { purple: "text-purple", green: "text-green", yellow: "text-yellow", red: "text-kerb" };

function useSnapshot(game: Game): Snapshot {
  return useSyncExternalStore(game.subscribe, game.getSnapshot);
}

/**
 * One session on one circuit. The mode controller lives here: it restores the
 * session from storage, persists every lap, and locks the game when the
 * session is over (6 daily laps, a won/lost season round).
 */
export function Play({
  mode,
  trackId,
  challenge,
  watch,
  day,
  condition,
  onNext,
}: {
  mode: Mode;
  trackId: string;
  challenge?: number[];
  /** open straight into the perfect-lap demo (a finished daily) */
  watch?: boolean;
  /** a past daily from the archive (YYYY-MM-DD): played the same way, kept apart, unranked */
  day?: string;
  /** practice conditions (the daily's come from the day) */
  condition?: Condition;
  onNext: (trackId: string | null) => void;
}) {
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<DailyRecord | null>(null);
  const [round, setRound] = useState<Round>(null);
  const [practiceLaps, setPracticeLaps] = useState<Grade[][]>([]);
  const [week, setWeek] = useState<CornerWeek | null>(() => (mode === "corner" ? loadCornerWeek() : null));

  useEffect(() => {
    let alive = true;
    const materials = import("./game/bakedMaterials").then((m) => m.loadBakedMaterials(trackId, mode === "daily" ? conditionOf(loadDaily(day, !!day)) === "wet" : condition === "wet"));
    Promise.all([loadTrack(trackId), loadScenery(trackId).catch(() => null), materials])
      .then(([t, scenery]) => {
        if (!alive) return;
        let g: Game;
        if (mode === "daily") {
          const rec = loadDaily(day, !!day);
          setDaily(rec);
          // a best line the board never took (the server turned it away, or the network failed): send it again
          const recBoard = boardOf(rec);
          if (recBoard && rec.bestKnots && !cachedStanding(recBoard)) void submitDailyLine(recBoard, rec.bestKnots);
          g = new Game(t, { scenery, mode, lapLimit: DAILY_LAPS, lapsUsed: rec.laps.length, startKnots: rec.knots, locked: rec.status !== "playing", condition: conditionOf(rec) });
          g.onLap = (lap) => {
            const before = loadDaily(day, !!day);
            const next = recordLap(before, { lapTimeMs: lap.lapTimeMs, grades: lap.grades }, lap.knots);
            const qmode = day ? "archive" : "daily";
            if (before.laps.length === 0) gameStarted("quali", qmode);
            // today's first lap counts the device on the road to 1,000, and credits the invite it came in on
            if (!day) void roadPlayed();
            if (next.status !== "playing" && before.status === "playing") gameFinished("quali", qmode, { medal: bestMedal(next) ?? "none", laps: next.laps.length });
            // today's best line goes on the board (the server times it); archive replays don't
            const board = boardOf(next);
            if (board) void submitDailyLine(board, next.bestKnots ?? lap.knots);
            setDaily(next);
            if (next.status !== "playing") g.lock();
          };
        } else if (mode === "season") {
          const store = loadSeason();
          const run = store.run!;
          const rival = rivalMs(t.optimalTimeMs!, run.results.length);
          setRound({ outcome: "continue", laps: [], store });
          g = new Game(t, { scenery, mode, lapLimit: SEASON_LAPS, lapsUsed: run.lapsUsed, rivalMs: rival, startKnots: run.knots });
          g.onLap = (lap) => {
            const { store: next, outcome } = recordSeasonLap(lap.lapTimeMs, rival, lap.knots);
            setRound((r) => ({ outcome, laps: [...(r?.laps ?? []), lap.grades], store: next }));
            if (outcome !== "continue") g.lock();
          };
        } else if (mode === "corner") {
          const wc = weeklyCorner();
          g = new Game(t, { scenery, mode, lapLimit: null, focus: wc.complex, startKnots: loadCornerWeek()?.knots });
          g.onLap = (lap) => {
            const r = g.focusResult();
            if (r) setWeek(recordCornerRun({ deltaMs: Math.round(r.deltaMs), timeMs: Math.round(r.timeMs), knots: lap.knots }));
          };
        } else {
          g = new Game(t, { scenery, mode, lapLimit: null, challengeKnots: challenge, condition });
          const challengeMs = g.getSnapshot().challengeMs;
          if (challengeMs !== null) challengeOpened(trackId);
          g.onLap = (lap) => {
            setPracticeLaps((p) => [...p, lap.grades].slice(-3));
            if (challengeMs !== null) challengeLap(trackId, lap.lapTimeMs < challengeMs);
          };
        }
        setGame(g);
        // dev only: the game on the window, for checking it by hand
        if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = g;
        if (watch) setTimeout(() => g.watchPerfect(), 600);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [mode, trackId, day, condition]);

  if (!game) return <Loading trackId={trackId} error={error} />;
  const onEndDay = () => {
    if (!daily) return;
    const next = endDay(daily);
    if (next === daily) return;
    gameFinished("quali", day ? "archive" : "daily", { medal: bestMedal(next) ?? "none", laps: next.laps.length, way: "ended" });
    setDaily(next);
    game.lock();
  };
  return <GameView game={game} daily={daily} round={round} practiceLaps={practiceLaps} week={week} onNext={onNext} onHint={() => setDaily((d) => (d ? recordHint(d) : d))} onEndDay={onEndDay} />;
}

type Round = { outcome: RoundOutcome; laps: Grade[][]; store: SeasonStore } | null;

function GameView({
  game,
  daily,
  round,
  practiceLaps,
  week,
  onNext,
  onHint,
  onEndDay,
}: {
  game: Game;
  daily: DailyRecord | null;
  round: Round;
  practiceLaps: Grade[][];
  week: CornerWeek | null;
  onNext: (trackId: string | null) => void;
  onHint: () => void;
  onEndDay: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tower = useRef<HTMLDivElement>(null);
  const raceRef = useRef(() => game.race());
  const s = useSnapshot(game);
  // lives here, not in the setup bar, so it sees the race start and can close itself
  const coach = useCoach(s);

  useEffect(() => {
    game.attach(canvas.current!);
    return () => game.detach();
  }, [game]);

  // the tower owns the left edge: keep the camera's subject clear of it
  useEffect(() => {
    const el = tower.current;
    if (!el) return;
    const ro = new ResizeObserver(() => game.setInsets({ left: el.getBoundingClientRect().width + 8 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [game]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("[role=dialog]")) return;
      const k = e.key;
      if ((k === "z" && (e.metaKey || e.ctrlKey)) || k === "Backspace") {
        e.preventDefault();
        game.undo();
      } else if (s.phase === "setup" && (k === "ArrowLeft" || k === "ArrowRight")) {
        e.preventDefault();
        // ← moves the car left on track (positive offset = left of travel)
        game.nudge((k === "ArrowLeft" ? 1 : -1) * (e.shiftKey ? 0.5 : 0.05));
      } else if (s.phase === "setup" && (k === "Tab" || k === "ArrowUp" || k === "ArrowDown")) {
        e.preventDefault();
        game.stepGate(k === "ArrowUp" || (k === "Tab" && !e.shiftKey) ? 1 : -1);
      } else if (s.phase === "setup" && (k === "1" || k === "2" || k === "3")) {
        game.applyStyle(LINE_STYLES[Number(k) - 1]);
      } else if (s.phase === "setup" && (k === "]" || k === "[")) {
        game.stepComplex(k === "]" ? 1 : -1);
      } else if (k === "Enter") {
        if (s.phase === "setup") raceRef.current();
        else if (s.phase === "result" && !s.locked) game.adjust();
      } else if (k === "Escape" && (s.phase === "race" || s.phase === "lights")) game.skip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // startRace (declared below) reads the 3D state: a ref keeps the latest
  }, [game, s.phase, s.locked]);

  const names = game.controls.complexes.map((c) => c.name);
  const lapRows = s.mode === "daily" ? (daily?.laps.map((l) => l.grades) ?? []) : s.mode === "season" ? (round?.laps ?? []) : practiceLaps;
  const racing = s.phase === "race" || s.phase === "lights";
  const phone = usePhone();
  const [towerOpen, setTowerOpen] = useState(false);
  // the lap in 3D, where the circuit has been built for it: loaded with the game, shown while the lap runs
  const can3D = SHOW_3D && has3D(game.track.id);
  const [view3D, setView3D] = useState(() => can3D && lap3DOn());
  const [prepare3D, setPrepare3D] = useState(false);
  const [garage, setGarage] = useState(false);
  // the garage has the graphics card to itself: the 3D lap, rebuilt with the new paint after it anyway, waits until it
  // closes, and the map underneath isn't drawn
  const openGarage = () => {
    setPrepare3D(false);
    setGarage(true);
  };
  useEffect(() => {
    if (!garage) return;
    game.setCovered(true);
    return () => game.setCovered(false);
  }, [garage, game]);
  // bumped when the garage closes, so the 3D lap rebuilds with the new paint and number
  const [carRev, setCarRev] = useState(0);
  const toggle3D = () => {
    setLap3D(!view3D);
    setView3D(!view3D);
  };
  // the 3D view froze the page or crawled: the lap carries on on the map, for this visit only (the next tries 3D again)
  const [slow3D, setSlow3D] = useState(false);
  const tooSlow = useCallback(() => {
    setView3D(false);
    setSlow3D(true);
  }, []);
  // Lights out with the 3D lap still loading: the lap waits (tips on screen) until the scene is ready, then starts as a
  // flying lap; it never begins on the map and switches over halfway
  const [ready3D, setReady3D] = useState(false);
  const [waiting3D, setWaiting3D] = useState(false);
  const onReady3D = useCallback(() => setReady3D(true), []);
  const onFailed3D = useCallback(() => setView3D(false), []);
  useEffect(() => setReady3D(false), [carRev]);
  const use3D = can3D && view3D;
  const startRace = () => {
    if (use3D && !ready3D) {
      setPrepare3D(true);
      setWaiting3D(true);
      return;
    }
    game.race(use3D ? FLYING_MS : 0);
  };
  raceRef.current = startRace;
  useEffect(() => {
    if (!waiting3D) return;
    if (use3D && !ready3D) {
      // a phone that takes too long: race on the map rather than keep the player waiting
      const id = setTimeout(() => setView3D(false), 20000);
      return () => clearTimeout(id);
    }
    setWaiting3D(false);
    game.race(use3D ? FLYING_MS : 0);
  }, [waiting3D, ready3D, use3D, game]);
  // Scene construction can hold the main thread for seconds on a phone. Wait until the
  // player has stopped touching the map before starting it; a race tap still starts
  // the game at once, with the map visible until the 3D scene is ready.
  useEffect(() => {
    if (!can3D || !view3D || prepare3D || racing || garage) return;
    let timer = 0;
    let idle = 0;
    const schedule = () => {
      clearTimeout(timer);
      if (idle) window.cancelIdleCallback?.(idle);
      timer = window.setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(() => setPrepare3D(true), { timeout: 2000 });
        else setPrepare3D(true);
      }, 1500);
    };
    window.addEventListener("pointerdown", schedule, true);
    const onPointerMove = (event: PointerEvent) => { if (event.buttons) schedule(); };
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("keydown", schedule, true);
    schedule();
    return () => {
      clearTimeout(timer);
      if (idle) window.cancelIdleCallback?.(idle);
      window.removeEventListener("pointerdown", schedule, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("keydown", schedule, true);
    };
  }, [can3D, view3D, prepare3D, racing, garage]);
  const showGrades = s.grades && (s.phase === "result" || s.phase === "setup");
  const rows = names.map((name, i) => {
    const g = s.grades?.[i];
    const visible = g && (showGrades || (racing && i < s.revealed));
    return { name, grade: visible ? g.grade : null, deltaMs: visible ? g.deltaMs : null };
  });
  // the 3D lap keeps the picture for the car: no list of corners, no tab, no credit button (it stands on the setup screen)
  const lap3D = racing && use3D && ready3D;
  const lap = Math.min(s.lapsUsed + (s.phase === "result" ? 0 : 1), s.lapLimit ?? Infinity);
  const header = s.lapLimit !== null ? t("Lap {n}/{total}", { n: Math.max(1, lap), total: s.lapLimit }) : t("Practice");

  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={t("{circuit} circuit", { circuit: game.track.name })} />
      {view3D && (prepare3D || racing) && (
        <Suspense fallback={null}>
          <Lap3D key={carRev} game={game} visible={racing} onTooSlow={tooSlow} onReady={onReady3D} onFailed={onFailed3D} />
        </Suspense>
      )}
      {waiting3D && use3D && <LoadingTips onSkip={() => setView3D(false)} />}
      {slow3D && (
        <p className="absolute top-14 left-1/2 z-10 w-[min(92%,420px)] -translate-x-1/2 border border-line bg-night/90 px-3 py-2 text-center text-[13px] text-paint" role="status">
          {t("3D was too slow on this device just now, so this lap plays on the map. Your time isn't affected.")}
        </p>
      )}
      {/* one corner needs no tower of corners */}
      <div className={`absolute left-2 flex flex-col items-start gap-1.5 ${lap3D ? "hidden" : phone && racing ? "top-[60px]" : "top-2"}`}>
      {/* phones: the corners fold into a tab (setup and race); the result sheet lists them itself */}
      {phone && game.focus === null && s.phase === "setup" && (
        <button
          type="button"
          onClick={() => setTowerOpen((o) => !o)}
          aria-expanded={towerOpen}
          className="flex items-center gap-2 border border-line bg-night/90 py-1.5 pr-2 pl-2.5 text-left"
        >
          <span className="label text-paint">{header}</span>
          <span className="text-[12px] font-bold text-paint [font-stretch:80%]">{rows[s.activeGroup]?.name}</span>
          <ChevronDown className={`h-3.5 w-3.5 text-steel transition-transform ${towerOpen ? "rotate-180" : ""}`} />
        </button>
      )}
      <div ref={tower} className={game.focus !== null || (phone && (!towerOpen || s.phase === "result" || racing)) ? "hidden" : ""}>
        <CornerTower
          rows={rows}
          active={s.activeGroup}
          header={phone ? "" : header}
          live={racing}
          onSelect={s.phase === "setup" && !s.locked ? (i) => game.selectGate(i, 0) : s.phase === "result" && !s.locked ? (i) => game.adjust(game.controls.complexes[i].corners[0]) : undefined}
        />
      </div>
      {game.scenery.hasOsm && <OsmCredit />}
      </div>
      {s.phase === "setup" && !s.locked && <ViewControls game={game} view3D={can3D ? view3D : null} onToggle3D={toggle3D} onGarage={openGarage} />}
      {garage && (
        <Suspense fallback={null}>
          <Garage3D onClose={() => { setGarage(false); setCarRev((r) => r + 1); }} />
        </Suspense>
      )}
      {s.phase === "setup" && !s.locked && <ControlBar s={s} game={game} coach={coach} onRace={startRace} />}
      {s.phase === "setup" && s.locked && daily && <LockedNote daily={daily} game={game} onHub={() => onNext(null)} />}
      {racing && <RaceHud s={s} onSkip={lap3D ? undefined : () => game.skip()} />}
      {s.phase === "result" && s.result && s.mode === "corner" && <CornerResult game={game} week={week} onGrid={() => onNext(null)} />}
      {s.phase === "result" && s.result && s.mode !== "corner" && <ResultSheet s={s} game={game} lapRows={lapRows} daily={daily} round={round} onNext={onNext} names={names} onHint={onHint} onEndDay={onEndDay} replay3D={use3D} />}
    </>
  );
}

/** Reports a panel's size to the game so the camera frames around it. */
function useInset(game: Game, side: "bottom" | "right") {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const parent = el.offsetParent?.getBoundingClientRect();
      if (!parent) return;
      if (side === "bottom") game.setInsets({ bottom: parent.bottom - r.top, right: 0 });
      else game.setInsets({ right: parent.right - r.left, bottom: 0 });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      game.setInsets({ bottom: 0, right: 0 });
    };
  }, [game, side]);
  return ref;
}

function ViewControls({ game, view3D, onToggle3D, onGarage }: { game: Game; view3D: boolean | null; onToggle3D: () => void; onGarage: () => void }) {
  const car = loadGarage();
  return (
    // the column itself lets touches through to the map (it is as wide as its widest button); only the buttons take them
    <div className="pointer-events-none absolute top-[140px] right-2 flex flex-col items-end [&>*]:pointer-events-auto">
      {view3D !== null && (
        <>
          {/* the lap's view as a broadcast-style switch: the lit side is the one you'll watch */}
          <div className="mb-2 flex items-stretch border border-line bg-night/90" role="radiogroup" aria-label={t("View")}>
            <span className="label flex items-center px-2 text-[10px] text-steel">{t("View")}</span>
            {([false, true] as const).map((on) => (
              <button
                key={String(on)}
                role="radio"
                aria-checked={view3D === on}
                onClick={() => view3D !== on && onToggle3D()}
                className={`wide px-2.5 py-1.5 text-[15px] italic ${view3D === on ? "bg-ink text-night" : "text-steel hover:text-paint"}`}
              >
                {on ? "3D" : "2D"}
              </button>
            ))}
          </div>
          {/* the garage, wearing your car: its colours and its number */}
          <button className="mb-2 flex items-center gap-2 border border-line bg-night/90 py-1.5 pr-2 pl-2.5 text-paint hover:border-paint/40" onClick={onGarage} title={t("Garage: your car's colours and number")}>
            <span className="label text-[10px] text-steel">{t("Garage")}</span>
            <span className="wide text-[15px] italic">{car.number ? `#${car.number}` : "#"}</span>
            <span className="h-4 w-4 border border-paint/30" style={{ background: `linear-gradient(135deg, ${car.paint} 55%, ${car.paint2} 55%)` }} aria-hidden="true" />
          </button>
        </>
      )}
      <button className={`${iconBtn} border-b-0`} onClick={() => game.zoom(1.4)} aria-label={t("Zoom in")} title={t("Zoom in")}>
        <Plus />
      </button>
      <button className={`${iconBtn} border-b-0`} onClick={() => game.zoom(1 / 1.4)} aria-label={t("Zoom out")} title={t("Zoom out")}>
        <Minus />
      </button>
      <button className={`${iconBtn} border-b-0`} onClick={() => game.showOverview()} aria-label={t("Show the whole track")} title={t("Whole track")}>
        <WholeTrack />
      </button>
      <button className={iconBtn} onClick={() => game.recenter()} aria-label={t("Back to the selected corner")} title={t("Back to corner")}>
        <Frame />
      </button>
    </div>
  );
}

/** Segment text; the selected segment (and small groups) spell the label out. */
function gateLabel(g: { label: string; corner?: string }, selected: boolean, count: number): React.ReactNode {
  const full = selected || count <= 4;
  if (g.label === "Apex") return full ? `${t("Apex")} ${g.corner ?? ""}`.trim() : (g.corner ?? t("A"));
  if (g.label === "Turn-in") return full ? t("Turn-in") : t("In");
  if (g.label === "Exit") return full ? t("Exit") : t("Out");
  if (g.label === "Approach") return full ? t("Approach") : t("App");
  if (g.label === "Track-out") return full ? t("Track-out") : t("TO");
  return full ? t("Mid") : <span className="block h-1.5 w-1.5 bg-current" aria-hidden="true" />;
}

/**
 * Setup controls as a lower-third: the corner and point in one line, the
 * points as a segmented strip, the precision slider, and the start.
 */
const STYLE_NAME: Record<LineStyle, string> = { early: t("Early apex"), classic: t("Classic"), late: t("Late apex") };
const STYLE_HINT: Record<LineStyle, string> = {
  early: t("Turn in early, then run wide on the exit."),
  classic: t("Outside, inside at the apex, outside again."),
  late: t("Stay wide, apex late, straighter exit."),
};

function useFineTune(): [boolean, (v: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("apex.finetune") === "1";
    } catch {
      return false;
    }
  });
  const set = (v: boolean) => {
    setOpen(v);
    try {
      localStorage.setItem("apex.finetune", v ? "1" : "0");
    } catch {
      /* preference just won't persist */
    }
  };
  return [open, set];
}

/**
 * First-run coaching: three short prompts over the first line, shown once.
 * Each step advances on what actually happens in the game (so keys work as
 * well as taps): a style picked, a move to the next corner, then the race.
 */
const COACH_KEY = "apex.coach.v1";
const COACH: string[] = [
  t("Set your line one corner at a time. Pick how you take this one: early, classic or late apex."),
  t("Each corner keeps its own line. Press Next to set the following one."),
  t("Ready? Lights out races your line, and the physics turns it into a lap time."),
];

function useCoach(s: Snapshot) {
  const [step, setStep] = useState(() => {
    try {
      return localStorage.getItem(COACH_KEY) ? COACH.length : 0;
    } catch {
      return COACH.length;
    }
  });
  const from = useRef({ style: s.style, complex: s.complex });
  const finish = useCallback(() => {
    setStep(COACH.length);
    try {
      localStorage.setItem(COACH_KEY, "1");
    } catch {
      /* it shows again next time, no harm */
    }
  }, []);
  useEffect(() => {
    if (step === 0 && s.style !== from.current.style) setStep(1);
    else if (step === 1 && s.complex !== from.current.complex) setStep(2);
  }, [s.style, s.complex, step]);
  // racing the first line is the end of the lesson
  useEffect(() => {
    if (step < COACH.length && s.phase !== "setup") finish();
  }, [s.phase, step, finish]);
  return { step, active: step < COACH.length && s.mode !== "corner", picked: () => step === 0 && setStep(1), skip: finish };
}

function ControlBar({ s, game, coach, onRace }: { s: Snapshot; game: Game; coach: ReturnType<typeof useCoach>; onRace: () => void }) {
  const phone = usePhone();
  const ref = useInset(game, "bottom");
  const [fine, setFine] = useFineTune();
  const [view3d, setView3d] = useState(false);
  const cx = game.controls.complexes[s.complex];
  const open3d = SHOW_3D && (
    <button className={secondaryBtn} onClick={() => setView3d(true)} title={t("See this corner and your line in 3D")}>
      {t("3D view")}
    </button>
  );
  const overlay3d =
    view3d &&
    createPortal(
      <Suspense fallback={<div className="fixed inset-0 z-30 grid place-items-center bg-night text-[15px] text-steel">{t("Loading the corner in 3D…")}</div>}>
        <Corner3D game={game} onClose={() => setView3d(false)} />
      </Suspense>,
      document.body,
    );
  const inside = cx.direction === "mixed" ? null : cx.direction;
  const gate = cx.gates[s.gate];
  const last = s.complex === game.controls.complexes.length - 1;
  const coachTip = (
    <>
        {coach.active && (
          <div key={coach.step} className="coach-in mb-4 flex items-start gap-3 rounded-sm border border-ink/30 bg-ink/10 px-3 py-2" role="status">
            <span className="mt-[7px] flex shrink-0 gap-1" aria-label={t("Tip {n} of {total}", { n: coach.step + 1, total: COACH.length })}>
              {COACH.map((_, i) => (
                <span key={i} className={`h-1 w-3 ${i <= coach.step ? "bg-ink" : "bg-asphalt"}`} />
              ))}
            </span>
            <p className="flex-1 text-[14px] leading-snug text-paint">{COACH[coach.step]}</p>
            <button className="shrink-0 px-1 text-[13px] text-steel underline decoration-line underline-offset-4 hover:text-paint" onClick={coach.skip}>
              {t("Skip")}
            </button>
          </div>
        )}
    </>
  );
  const headRow = (
    <>
        <div className="flex items-center justify-between gap-3">
          <h2 className="wide truncate text-[20px] leading-none text-paint">
            {s.mode === "corner" ? weeklyCorner().name : cx.name}
            {fine && <span className="ml-2 text-[13px] text-ink">{gate.label === "Apex" && gate.corner ? `${t("Apex")} ${gate.corner}` : t(gate.label)}</span>}
          </h2>
          {game.focus === null && (
          <span className="flex shrink-0 items-center gap-2">
            <span className="caption num">
              {t("Corner {n} of {total}", { n: s.complex + 1, total: game.controls.complexes.length })}
            </span>
            <button className={`btn-line inline-flex items-center gap-1 border border-paint/20 py-1 pr-1.5 pl-2.5 text-[13px] font-semibold text-paint/90 ${coach.active && coach.step === 1 ? "coach-ring" : ""}`} onClick={() => game.nextComplex()}>
              {last ? t("First corner") : t("Next")}
              <ChevronRight className="h-4 w-4" />
            </button>
          </span>
          )}
        </div>

    </>
  );
  const challengeLine = (
    <>
        {s.challengeMs !== null && (
          <p className="mt-1.5 text-[13px] text-paint">
            {t("Challenge: beat")} <span className="num font-bold">{lapTime(s.challengeMs)}</span>
          </p>
        )}

    </>
  );
  const styleBlock = (
    <>
        {/* the one-tap line for this corner */}
        <div className={`mt-3.5 grid grid-cols-3 border border-line ${coach.active && coach.step === 0 ? "coach-ring" : ""}`} role="radiogroup" aria-label={t("Line through this corner")}>
          {LINE_STYLES.map((st) => (
            <button
              key={st}
              role="radio"
              aria-checked={s.style === st}
              onClick={() => {
                game.applyStyle(st);
                coach.picked();
              }}
              className={`style-pick h-10 border-r border-line text-[14px] font-semibold last:border-r-0 ${s.style === st ? "bg-paint text-night" : "text-paint/85 hover:bg-graphite"}`}
            >
              {STYLE_NAME[st]}
            </button>
          ))}
        </div>
        <p className="caption mt-2.5 min-h-[17px] leading-snug">{s.style ? STYLE_HINT[s.style] : t("Your own line. Pick a style to start from one, or fine-tune each point.")}</p>
        <p className="caption mt-0.5 hidden text-steel/70 [@media(hover:hover)_and_(min-width:720px)]:block">{game.focus !== null ? t("Keys: 1, 2, 3 for a style, Enter to race.") : t("Keys: 1, 2, 3 for a style, ] for the next corner, Enter to race.")}</p>

        {fine && (
          <>
            <div className="mt-2.5 flex overflow-x-auto border border-line [scrollbar-width:none]" role="tablist" aria-label={t("Points in this corner")}>
              {cx.gates.map((g, i) => (
                <button
                  key={g.knot}
                  role="tab"
                  aria-selected={i === s.gate}
                  aria-label={g.label === "Apex" && g.corner ? `${t("Apex")} ${g.corner}` : t(g.label)}
                  onClick={() => game.selectGate(s.complex, i)}
                  className={`grid h-9 min-w-10 shrink-0 place-items-center border-r border-line px-2.5 text-[12px] font-bold whitespace-nowrap uppercase tracking-[0.04em] last:border-r-0 [font-stretch:85%] ${cx.gates.length <= 5 ? "flex-1" : "flex-none"} ${
                    i === s.gate ? "bg-paint text-night" : "text-paint/80 hover:bg-graphite"
                  }`}
                >
                  {gateLabel(g, i === s.gate, cx.gates.length)}
                </button>
              ))}
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button className={iconBtn} onClick={() => game.nudge(0.05)} aria-label={t("Move 5 cm left")}>
                <NudgeLeft />
              </button>
              <div className="min-w-0 flex-1">
                <GateSlider
                  offset={s.offset}
                  limit={s.limit}
                  inside={inside}
                  onBegin={() => {
                    game.beginEdit();
                    return game.getSnapshot().offset;
                  }}
                  onChange={(v) => game.setOffset(v)}
                  onEnd={() => game.endEdit()}
                />
              </div>
              <button className={iconBtn} onClick={() => game.nudge(-0.05)} aria-label={t("Move 5 cm right")}>
                <NudgeRight />
              </button>
            </div>
          </>
        )}

    </>
  );
  const actionRow = (
    <>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button className={iconBtn} onClick={() => game.undo()} disabled={!s.canUndo} aria-label={t("Undo")} title={t("Undo")}>
            <Undo />
          </button>
          <button className={secondaryBtn} onClick={() => setFine(!fine)} aria-expanded={fine}>
            {fine ? t("Done") : t("Fine-tune")}
          </button>
          {open3d}
          {game.canReview && (
            <button className={secondaryBtn} onClick={() => game.reviewLastLap()}>
              {t("Last lap's times")}
            </button>
          )}
          {s.pbMs !== null && s.mode === "practice" && (
            <button className={secondaryBtn} onClick={() => game.loadBest()}>
              {t("Best line")}
            </button>
          )}
          <button className={`${primaryBtn} flex-1 basis-40 ${coach.active && coach.step === 2 ? "coach-ring" : ""}`} onClick={onRace}>
            {t("Lights out")}
          </button>
        </div>
    </>
  );
  const actionRowPhone = (
    <>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button className={iconBtn} onClick={() => game.undo()} disabled={!s.canUndo} aria-label={t("Undo")} title={t("Undo")}>
            <Undo />
          </button>
          <button className={secondaryBtn} onClick={() => setFine(!fine)} aria-expanded={fine}>
            {fine ? t("Done") : t("Fine-tune")}
          </button>
          {open3d}
          {game.canReview && (
            <button className={secondaryBtn} onClick={() => game.reviewLastLap()}>
              {t("Last lap's times")}
            </button>
          )}
          {s.pbMs !== null && s.mode === "practice" && (
            <button className={secondaryBtn} onClick={() => game.loadBest()}>
              {t("Best line")}
            </button>
          )}
        </div>
    </>
  );

  // phones: the corner and Lights out stay on top; everything else unfolds under them as the panel is dragged up
  if (phone)
    return (
      <DragSheet
        game={game}
        initial="open"
        head={
          <>
            {headRow}
            <div className="mt-3 flex">
          <button className={`${primaryBtn} w-full ${coach.active && coach.step === 2 ? "coach-ring" : ""}`} onClick={onRace}>
            {t("Lights out")}
          </button>
            </div>
          </>
        }
      >
        {coachTip}
        {challengeLine}
        {styleBlock}
        {actionRowPhone}
        {overlay3d}
      </DragSheet>
    );

  const controls = (
    <>
      {coachTip}
      {headRow}
      {challengeLine}
      {styleBlock}
      {actionRow}
      {overlay3d}
    </>
  );

  return (
    <div ref={ref} className="absolute inset-x-0 bottom-0 flex justify-center min-[720px]:px-3 min-[720px]:pb-3">
      <div className="wipe-in w-full max-w-[560px] border-t border-line bg-night/94 px-4 pt-4 pb-[max(14px,env(safe-area-inset-bottom))] backdrop-blur-[3px] min-[720px]:border min-[720px]:px-3 min-[720px]:pt-3">
        {controls}
      </div>
    </div>
  );
}

/**
 * One corner the lap lost time in: the gap, the coach's reason, and an opt-in
 * hint for which way to move. Tapping the row goes back to fix that corner.
 */
function CoachRow({ name, deltaMs, game, hintsOpen, onHint }: { name: string; deltaMs: number; game: Game; hintsOpen: boolean; onHint?: () => void }) {
  const [shown, setShown] = useState(false);
  const c = game.coach(name);
  return (
    <li className="flex items-center gap-2 border-b border-line py-2">
      <button onClick={() => game.adjust(name)} className="group flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="w-14 shrink-0">
          <span className="block text-[14px] font-bold text-paint [font-stretch:85%]">{name}</span>
          <span className={`num block text-[13px] font-semibold ${GRADE_TEXT[gradeFor(deltaMs)]}`}>{delta(deltaMs)}</span>
        </span>
        <span className={`min-w-0 flex-1 text-[13px] leading-snug ${shown ? "text-paint" : "text-steel"}`}>{c ? (shown ? c.hint : c.why) : ""}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-steel transition-transform group-hover:translate-x-0.5" />
      </button>
      {c && hintsOpen && !shown && (
        <button
          className="btn-line shrink-0 border border-paint/20 px-2.5 py-1 text-[13px] font-semibold text-paint/90"
          onClick={() => {
            setShown(true);
            onHint?.();
          }}
        >
          {t("Hint")}
        </button>
      )}
    </li>
  );
}

const MAP_VIEW_NAME: Record<MapView, string> = { corners: t("Corners"), best: t("Previous best"), challenge: t("Challenge") };

/** What the circuit map shows after a lap: corner grades, or a mini-sector duel. */
function MapViewSwitch({ s, game }: { s: Snapshot; game: Game }) {
  return (
    <div className="mt-3 border-t border-line pt-2.5">
      <div className="grid border border-line" style={{ gridTemplateColumns: `repeat(${s.mapViews.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={t("Map shows")}>
        {s.mapViews.map((v) => (
          <button
            key={v}
            role="radio"
            aria-checked={s.mapView === v}
            onClick={() => game.setMapView(v)}
            className={`h-8 border-r border-line text-[13px] font-semibold last:border-r-0 ${s.mapView === v ? "bg-paint text-night" : "text-paint/85 hover:bg-graphite"}`}
          >
            {MAP_VIEW_NAME[v]}
          </button>
        ))}
      </div>
      <p className="caption mt-1.5 flex flex-wrap gap-x-3">
        {s.mapView === "corners" ? (
          t("Each corner coloured by time lost to the perfect lap.")
        ) : (
          <>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 bg-ink" />
              {t("You were quicker")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className={`h-2 w-2 ${s.mapView === "challenge" ? "bg-paint" : "bg-steel"}`} />
              {s.mapView === "challenge" ? t("Challenger was quicker") : t("Your previous best was quicker")}
            </span>
          </>
        )}
      </p>
    </div>
  );
}

/** One timing line: label left, value right. */
function TimingLine({ label, value, tone = "text-paint", order = 0 }: { label: string; value: string; tone?: string; order?: number }) {
  return (
    <div style={{ "--d": `${640 + order * 90}ms` } as React.CSSProperties} className="rise flex items-baseline justify-between gap-3 border-t border-line py-1.5">
      <span className="caption">{label}</span>
      <span className={`num text-[15px] font-bold ${tone}`}>{value}</span>
    </div>
  );
}

function ResultSheet({
  s,
  game,
  lapRows,
  daily,
  round,
  onNext,
  names,
  onHint,
  onEndDay,
  replay3D,
}: {
  s: Snapshot;
  game: Game;
  lapRows: Grade[][];
  daily: DailyRecord | null;
  round: Round;
  onNext: (trackId: string | null) => void;
  names: string[];
  onHint: () => void;
  onEndDay: () => void;
  replay3D: boolean;
}) {
  const r = s.result!;
  // hints open after two laps in the daily, any time elsewhere; daily hints are counted for the share text
  const hintsOpen = s.mode !== "daily" || s.lapsUsed >= DAILY_HINT_AFTER_LAPS;
  const worst = r.losses.filter((l) => l.deltaMs > 50 && l.complex >= 0).slice(0, 3);
  const phone = usePhone();
  const ref = useInset(game, "right");
  // the main button takes the focus (autoFocus) and the browser scrolls the panel down to it: start at the top, the time first
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [ref, r]);
  const countdown = useCountdown();
  const info = CATALOG.find((c) => c.id === game.track.id)!;
  const total = s.mode === "daily" ? DAILY_LAPS : s.mode === "season" ? SEASON_LAPS : Math.max(1, lapRows.length);

  let headline: string;
  let body: string;
  let actions: React.ReactNode;
  if (s.mode === "daily" && daily && daily.status !== "playing") {
    const dayMedal = bestMedal(daily);
    headline = daily.status === "won" ? t("Pole") : dayMedal ? (daily.archive ? t(MEDAL_NAME[dayMedal]) : t("{medal} today", { medal: t(MEDAL_NAME[dayMedal]) })) : daily.ended ? t("Day over") : t("Out of laps");
    body = daily.status === "won" ? t("Every corner perfect on lap {n} of {total}.", { n: poleLap(daily), total: DAILY_LAPS }) : daily.archive ? t("An archive replay: it doesn't count for your streak.") : t("Tomorrow: {circuit}, in {time}.", { circuit: tomorrowQuali(daily.key), time: countdown });
    actions = (
      <>
        <ShareButton {...dailyShare(daily)} />
        {!daily.archive && <ShareDayButton />}
        {!daily.archive && <NextToday />}
        {!daily.archive && <ReminderOffer from="quali" className="mt-1 basis-full" />}
        <button className={secondaryBtn} onClick={() => game.watchPerfect()}>
          {t("Watch perfect lap")}
        </button>
        <WatchLeader game={game} daily={daily} />
        <KofiButton />
        <button className={secondaryBtn} onClick={() => onNext(null)}>
          {daily.archive ? t("Archive") : t("Grid")}
        </button>
      </>
    );
  } else if (s.mode === "season" && round && round.outcome !== "continue") {
    const run = round.store.run!;
    const done = seasonDone(run);
    const wins = run.results.filter((x) => x === "W").length;
    headline = round.outcome === "won" ? t("Pole position") : t("Rival keeps pole");
    body = done
      ? wins === SEASON_ROUNDS
        ? t("12-0. The perfect season.")
        : t("Season over at {score}. The perfect season is still out there.", { score: `${wins}-${run.results.length - wins}` })
      : t("Season {score} after round {n} of {total}.", { score: `${wins}-${run.results.length - wins}`, n: run.results.length, total: SEASON_ROUNDS });
    actions = done ? (
      <>
        <button className={`${primaryBtn} flex-1`} onClick={() => onNext(currentTrack(newSeason().run!))}>
          {t("New season")}
        </button>
        <button className={secondaryBtn} onClick={() => onNext(null)}>
          {t("Grid")}
        </button>
      </>
    ) : (
      <button className={`${primaryBtn} flex-1`} onClick={() => onNext(currentTrack(loadSeason().run!))}>
        {t("Next race")}
      </button>
    );
  } else {
    const left = (s.lapLimit ?? 0) - s.lapsUsed;
    const beat = s.challengeMs !== null && r.lapTimeMs < s.challengeMs;
    headline = r.allPurple ? t("Pole") : beat ? t("Challenge beaten") : s.mode === "practice" ? t("Lap complete") : tn(left, "{n} lap left", "{n} laps left");
    // in the daily, the corner that cost the most is the next thing to do, not something to scroll down to
    const top = s.mode === "daily" && !r.allPurple ? worst[0] : undefined;
    body = r.allPurple
      ? s.mode === "daily" && left > 0
        ? t(left === 1 ? "Every corner perfect: pole is yours. {n} lap left to chase the perfect lap, {time}." : "Every corner perfect: pole is yours. {n} laps left to chase the perfect lap, {time}.", { n: left, time: lapTime(r.targetMs) })
        : t("Every corner perfect.")
      : s.mode === "season"
        ? t("Beat {time} to take pole.", { time: lapTime(s.rivalMs ?? 0) })
        : top
          ? t("Biggest loss: {corner}, {delta}. Fix it, then drive lap {n}.", { corner: top.name, delta: delta(top.deltaMs), n: s.lapsUsed + 1 })
          : t("Tap a corner to fix it.");
    // someone who came in on a "beat my lap" link: today's Quali is what brings them back tomorrow
    const today = s.challengeMs !== null ? loadDaily() : null;
    const toDaily = today && today.status === "playing" ? CATALOG.find((c) => c.id === today.trackId) : undefined;
    actions = (
      <>
        {toDaily && (
          <button className={`${primaryBtn} w-full`} onClick={() => go("quali")} aria-label={t("Play today's Quali at {circuit}", { circuit: toDaily.name })}>
            {t("Play today's Quali")} {toDaily.flag}
          </button>
        )}
        {top && (
          <button className={`${primaryBtn} flex-1`} onClick={() => game.adjust(top.name)} autoFocus>
            {t("Fix {corner}", { corner: top.name })}
          </button>
        )}
        <button className={`${toDaily || top ? secondaryBtn : primaryBtn} flex-1`} onClick={() => game.adjust()} autoFocus={!toDaily && !top}>
          {t("Improve line")}
        </button>
        {s.mode === "daily" && daily && daily.status === "playing" && daily.laps.length > 0 && <EndDayButton onEnd={onEndDay} />}
        {/* most players leave mid-day: the dare and tomorrow's circuit show after every daily lap, not only at the end */}
        {s.mode === "daily" && daily && daily.status === "playing" && !daily.archive && daily.bestKnots && (
          <>
            <ShareButton
              label={t("Beat my {time}", { time: lapTime(Math.min(...daily.laps.map((l) => l.lapTimeMs))) })}
              variant="secondary"
              text={t("Beat my {time} at {circuit} in Lapdle: {link}", {
                time: lapTime(Math.min(...daily.laps.map((l) => l.lapTimeMs))),
                circuit: info.name,
                link: challengeUrl({ trackId: daily.trackId, knots: daily.bestKnots }),
              })}
            />
            <p className="basis-full text-[13px] text-steel">
              {t("Tomorrow's Daily Quali:")} <span className="font-semibold text-paint">{tomorrowQuali(daily.key)}</span>.
            </p>
            <ReminderOffer from="quali-lap" className="mt-0 basis-full" />
          </>
        )}
        {s.mode === "practice" && (
          <ShareButton
            label={t("Challenge")}
            variant="secondary"
            text={t("Beat my {time} at {circuit} in Lapdle: {link}", { time: lapTime(r.lapTimeMs), circuit: info.name, link: challengeUrl({ trackId: game.track.id, knots: game.currentKnots() }) })}
          />
        )}
      </>
    );
  }

  // in 3D only: that's where the cameras, the pause and the scrub bar are
  const watchAgain = replay3D && (
    <button className={secondaryBtn} onClick={() => game.watchAgain()}>
      {t("Watch the lap again")}
    </button>
  );
  const lapMedal = medalFor(game.track.id, r.lapTimeMs, r.grades.map((g) => g.grade), game.condition);
  const pole = realPole(game.track.id, game.condition);
  const trace = useMemo(() => game.speedTrace(), [game, r]);
  const vsRival = s.mode === "season" && s.rivalMs !== null ? r.lapTimeMs - s.rivalMs : null;
  const pbDelta = r.pbBeforeMs === null ? null : r.lapTimeMs - r.pbBeforeMs;

  const timeCard = (
    <>
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="caption">{t("Lap time")}</div>
            <Roll text={lapTime(r.lapTimeMs)} className="wide text-[34px] text-paint" />
          </div>
          <div className={`plate-in cut-l num px-3 py-1.5 text-[15px] font-bold ${r.allPurple ? "bg-purple text-night" : "bg-graphite text-paint"}`}>
            {delta(r.deltaTargetMs)}
          </div>
        </div>
    </>
  );
  const statsBlock = (
    <>
        <div className="mt-2">
          <MedalRow trackId={game.track.id} medal={lapMedal} lapTimeMs={r.lapTimeMs} stamp={!!lapMedal && r.newPb} condition={game.condition} />
          {s.mode === "daily" && daily && <StandingLine daily={daily} className="border-t border-line py-2" />}
          <div className="border-t border-line pt-2 pb-1">
            <SectorCells sectors={s.sectors} />
            <p className="caption mt-1 flex flex-wrap gap-x-3">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 bg-purple" />
                {t("Perfect sector")}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 bg-green" />
                {t("Your best")}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 bg-yellow" />
                {t("Slower")}
              </span>
            </p>
          </div>
          {s.challengeMs !== null && (
            <TimingLine label={t("Challenge {time}", { time: lapTime(s.challengeMs) })} value={delta(r.lapTimeMs - s.challengeMs)} tone={r.lapTimeMs < s.challengeMs ? "text-ink" : "text-paint"} />
          )}
          <TimingLine label={t("Perfect lap")} value={lapTime(r.targetMs)} />
          {pole && (
            <TimingLine order={1} label={t("Real 2025 pole {time}", { time: lapTime(pole.ms) })} value={delta(r.lapTimeMs - pole.ms)} tone={r.lapTimeMs < pole.ms ? "text-ink" : "text-paint"} />
          )}
          {vsRival !== null && <TimingLine order={1} label={t("Rival pole {time}", { time: lapTime(s.rivalMs!) })} value={delta(vsRival)} tone={vsRival < 0 ? "text-ink" : "text-paint"} />}
          <TimingLine
            order={2}
            label={pbDelta === null ? t("Personal best") : r.newPb ? t("New personal best") : t("Personal best")}
            value={pbDelta === null ? t("First lap") : delta(pbDelta)}
            tone={pbDelta === null || r.newPb ? "text-ink" : "text-paint"}
          />
        </div>
    </>
  );
  const outcomeBlock = (
    <>
        {/* outcome and the lap board */}
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <h2 className="wide text-[20px] leading-none text-paint">{headline}</h2>
          {s.mode !== "practice" && (
            <span className="caption num">
              {t("Lap {n} of {total}", { n: lapRows.length, total })}
            </span>
          )}
        </div>
    </>
  );
  const lapBoard = (
    <>
        <p className="mt-1.5 text-[14px] leading-snug text-paint/75">{body}</p>
        <div className="mt-2.5">
          <LapGrid rows={lapRows} total={total} cols={names.length} labels={names} revealLast />
        </div>
        {trace && <SpeedTrace data={trace} />}
        {!s.locked && worst.length > 0 && (
          <ul className="mt-3 border-t border-line" aria-label={t("Where the time went")}>
            {worst.map((l) => (
              <CoachRow key={l.name} name={l.name} deltaMs={l.deltaMs} game={game} hintsOpen={hintsOpen} onHint={s.mode === "daily" ? onHint : undefined} />
            ))}
            {!hintsOpen && <li className="caption py-2">{t("Hints open after lap {n}.", { n: DAILY_HINT_AFTER_LAPS })}</li>}
          </ul>
        )}
    </>
  );

  if (phone)
    return (
      <DragSheet
        game={game}
        full
        head={
          <>
            {timeCard}
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <h2 className="wide text-[18px] leading-none text-paint">{headline}</h2>
              {s.mode !== "practice" && (
                <span className="caption num">
                  {t("Lap {n} of {total}", { n: lapRows.length, total })}
                </span>
              )}
            </div>
            {s.mode === "daily" && <p className="mt-1.5 text-[14px] leading-snug text-paint/80">{body}</p>}
            <div className="mt-3 flex flex-wrap gap-2.5">
              {actions}
              {watchAgain}
            </div>
          </>
        }
      >
        {statsBlock}
        {s.mapViews.length > 1 && <MapViewSwitch s={s} game={game} />}
        <div className="mt-3 border-t border-line pt-3" />
        {lapBoard}
        <Legend />
      </DragSheet>
    );

  return (
    <div
      ref={ref}
      className="absolute inset-x-0 bottom-0 max-h-[70%] overflow-y-auto min-[720px]:inset-x-auto min-[720px]:top-2 min-[720px]:right-2 min-[720px]:bottom-2 min-[720px]:max-h-none min-[720px]:w-[380px]"
    >
      <div className="wipe-in border-t border-line bg-night/95 px-4 pt-4 pb-[max(14px,env(safe-area-inset-bottom))] backdrop-blur-[3px] min-[720px]:min-h-full min-[720px]:border min-[720px]:px-3 min-[720px]:pt-3">
        {timeCard}
        {statsBlock}
        {s.mapViews.length > 1 && <MapViewSwitch s={s} game={game} />}
        {outcomeBlock}
        {lapBoard}
        <Legend />
        <div className="mt-3 flex flex-wrap gap-2">
          {actions}
          {watchAgain}
        </div>
      </div>
    </div>
  );
}

/** Ends the Daily Quali on the best lap so far; the first tap asks, a second within 3 s ends it. */
function EndDayButton({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(timer);
  }, [sure]);
  return (
    <button className={secondaryBtn} onClick={() => (sure ? onEnd() : setSure(true))}>
      {sure ? t("Tap again to end the day") : t("End the day")}
    </button>
  );
}

/**
 * Your lap against the day's leader, in 3D (their line as the ghost): once your laps are done, on a circuit built in
 * 3D. The leader's line comes from the server only to a device that has raced the board.
 */
function WatchLeader({ game, daily }: { game: Game; daily: DailyRecord }) {
  const [state, setState] = useState<"idle" | "loading" | "none">("idle");
  const board = boardOf(daily);
  if (!SHOW_3D || !has3D(game.track.id) || !daily.bestKnots || !board) return null;
  return (
    <button
      className={secondaryBtn}
      disabled={state !== "idle"}
      onClick={async () => {
        setState("loading");
        // the day's top five as ghosts when the server has them; the leader alone otherwise
        const top = await fetchTopLaps(board, 5);
        const lead = top?.[0] ?? (await fetchLeaderLap(board));
        if (!lead) return setState("none");
        setState("idle");
        game.watchVsLeader(daily.bestKnots!, lead.knots, lead.nickname, (top ?? []).slice(1).map((r) => ({ knots: r.knots, name: r.nickname })));
      }}
    >
      {state === "none" ? t("The leader's lap isn't available") : state === "loading" ? t("Loading the leader's lap…") : t("Race your lap vs today's top 5")}
    </button>
  );
}

/** Daily already finished today: the circuit stays visible, with the result and a way out. */
function LockedNote({ daily, game, onHub }: { daily: DailyRecord; game: Game; onHub: () => void }) {
  const countdown = useCountdown();
  const phone = usePhone();
  const actions = (
    <>
      {game.canReview && (
        <button className={secondaryBtn} onClick={() => game.reviewLastLap()}>
          {t("Last lap's times")}
        </button>
      )}
      <button className={secondaryBtn} onClick={() => game.watchPerfect()}>
        {t("Watch the perfect lap")}
      </button>
      <WatchLeader game={game} daily={daily} />
      <ShareButton {...dailyShare(daily)} />
      {!daily.archive && <NextToday />}
      <button className={secondaryBtn} onClick={onHub}>
        {daily.archive ? t("Archive") : t("Grid")}
      </button>
    </>
  );
  if (phone)
    return (
      <DragSheet
        game={game}
        head={
          <>
            <h2 className="wide text-[20px] leading-none text-paint">{dayHeadline(daily)}</h2>
            <p className="mt-1.5 text-[14px] text-paint/75">{daily.archive ? t("An archive replay, unranked.") : t("Tomorrow: {circuit}, in {time}.", { circuit: tomorrowQuali(daily.key), time: countdown })}</p>
            <div className="mt-3 flex flex-wrap gap-2.5">{actions}</div>
          </>
        }
      >
        <StandingLine daily={daily} className="mt-2" />
        <div className="mt-3">
          <LapGrid rows={daily.laps.map((l) => l.grades)} total={DAILY_LAPS} cols={game.controls.complexes.length} />
        </div>
      </DragSheet>
    );
  return (
    <div className="absolute inset-x-0 bottom-0 flex justify-center">
      <div className="wipe-in w-full max-w-[560px] border-t border-line bg-night/95 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <h2 className="wide text-[20px] leading-none text-paint">{dayHeadline(daily)}</h2>
        <StandingLine daily={daily} className="mt-1.5" />
        <p className="mt-1.5 text-[14px] text-paint/75">
          {daily.archive ? t("An archive replay, unranked.") : t("Tomorrow: {circuit}, in {time}.", { circuit: tomorrowQuali(daily.key), time: countdown })}
          {game.getSnapshot().perfectShown ? ` ${t("The perfect line is now drawn under yours.")}` : ""}
        </p>
        <div className="mt-3">
          <LapGrid rows={daily.laps.map((l) => l.grades)} total={DAILY_LAPS} cols={game.controls.complexes.length} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={secondaryBtn} onClick={() => game.watchPerfect()}>
            {t("Watch the perfect lap")}
          </button>
          <ShareButton {...dailyShare(daily)} />
          {!daily.archive && <NextToday />}
          <button className={secondaryBtn} onClick={onHub}>
            {daily.archive ? t("Archive") : t("Grid")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Legend() {
  const items: [string, string][] = [
    ["bg-purple", t("Perfect")],
    ["bg-green", t("Within 0.15s")],
    ["bg-yellow", t("Within 0.4s")],
    ["bg-kerb", t("Slower")],
  ];
  return (
    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
      {items.map(([c, label]) => (
        <span key={label} className="caption flex items-center gap-1.5 whitespace-nowrap">
          <span className={`h-2 w-2 shrink-0 ${c}`} />
          {label}
        </span>
      ))}
    </div>
  );
}

/**
 * The weekly corner's result: time through the corner, the gap to the perfect
 * line, this run's medal, the ladder, and the week's best so far.
 */
function CornerResult({ game, week, onGrid }: { game: Game; week: CornerWeek | null; onGrid: () => void }) {
  const r = game.focusResult();
  const ref = useInset(game, "bottom");
  if (!r) return null;
  const wc = weeklyCorner();
  const medal = cornerMedal(r.deltaMs);
  const bestMedal = week ? cornerMedal(week.bestDeltaMs) : null;
  const gap = (ms: number) => (ms <= 0 ? t("on the perfect line") : `+${(ms / 1000).toFixed(3)} s`);
  const tone = r.deltaMs <= CORNER_MEDAL_MS.pole ? "text-purple" : r.deltaMs <= CORNER_MEDAL_MS.silver ? "text-green" : r.deltaMs <= CORNER_MEDAL_MS.bronze ? "text-yellow" : "text-kerb";
  const left = daysLeft();
  return (
    <div ref={ref} className="absolute inset-x-0 bottom-0 flex justify-center min-[720px]:px-3 min-[720px]:pb-3">
      <div className="wipe-in w-full max-w-[560px] border-t border-line bg-night/95 p-4 pb-[max(14px,env(safe-area-inset-bottom))] min-[720px]:border">
        <p className="caption">{t("Corner of the week #{n}", { n: weekNumber() })}</p>
        <div className="mt-1 flex items-end justify-between gap-4">
          <h2 className="wide text-[22px] leading-none text-paint">{wc.name}</h2>
          <span className="flex items-center gap-2">
            {medal ? <MedalDisc medal={medal} size={18} /> : null}
            <span className="wide text-[15px] text-paint">{medal ? t(MEDAL_NAME[medal]) : t("No medal")}</span>
          </span>
        </div>
        {/* the score is the time lost to the perfect line in this corner, nothing else */}
        <div className="mt-3 flex items-baseline gap-3">
          <span className={`wide num text-[40px] leading-none ${tone}`}>{r.deltaMs <= 0 ? t("Perfect") : `+${(r.deltaMs / 1000).toFixed(3)}`}</span>
          <span className="text-[14px] text-steel">{r.deltaMs <= 0 ? t("through {corner}", { corner: wc.name }) : t("s lost to the perfect line through {corner}", { corner: wc.name })}</span>
        </div>
        <ol className="mt-4 grid grid-cols-4 gap-2" aria-label={t("Medal targets")}>
          {(["bronze", "silver", "gold", "pole"] as const).map((m) => {
            const on = r.deltaMs <= CORNER_MEDAL_MS[m];
            return (
              <li key={m} className={`flex flex-col gap-1 border-t-2 pt-1.5 ${on ? "" : "border-line"}`} style={on ? { borderColor: MEDAL_COLOR[m] } : undefined}>
                <span className={`text-[13px] font-semibold ${on ? "text-paint" : "text-steel"}`}>{t(MEDAL_NAME[m])}</span>
                <span className={`num text-[13px] ${on ? "text-paint" : "text-steel"}`}>+{(CORNER_MEDAL_MS[m] / 1000).toFixed(2)} s</span>
              </li>
            );
          })}
        </ol>
        {week && (
          <p className="caption mt-3">
            {t("Your best this week:")} <span className="text-paint">{gap(week.bestDeltaMs)}</span>
            {bestMedal ? `, ${t(MEDAL_NAME[bestMedal])}` : ""}, {tn(week.tries, "{n} try", "{n} tries")}. {left === 1 ? t("Last day.") : tn(left, "{n} day left.", "{n} days left.")}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={`${primaryBtn} flex-1`} onClick={() => game.adjust()} autoFocus>
            {t("Try again")}
          </button>
          {week && <ShareButton text={`${cornerShare(week, wc)}\n${shareLink("/corner", "share-corner")}`} label={t("Share")} variant="secondary" />}
          <button className={secondaryBtn} onClick={onGrid}>
            {t("Grid")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The OpenStreetMap credit (ODbL): shown for five seconds, then folded into an (i) in the corner that brings it back,
 * as the OSMF attribution guidelines allow.
 */
function OsmCredit() {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setOpen(false), 5000);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <div className="flex items-center gap-1 [@media(max-height:460px)]:min-[720px]:absolute [@media(max-height:460px)]:min-[720px]:bottom-0 [@media(max-height:460px)]:min-[720px]:left-full [@media(max-height:460px)]:min-[720px]:ml-1.5 [@media(max-height:460px)]:min-[720px]:w-max">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("Map data credits")}
        aria-expanded={open}
        className="grid h-6 w-6 place-items-center rounded-full border border-line bg-night/80 text-[12px] font-bold text-steel"
      >
        i
      </button>
      {open && (
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="bg-night/80 px-1.5 py-0.5 text-[11px] text-steel hover:text-paint">
          {t("© OpenStreetMap contributors")}
        </a>
      )}
    </div>
  );
}
