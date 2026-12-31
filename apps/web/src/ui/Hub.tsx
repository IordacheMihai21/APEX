import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { tomorrowQuali } from "../games/tomorrow";
import { t, tn, withLang } from "../i18n";
import { ShareDayButton } from "./ShareDay";
import { GAMES, type GamePage, type InfoPage, game, inSet, todayProgress } from "../games/registry";
import { playStreak } from "../games/profile";
import { InstallBand } from "./Install";
import { RoadBand } from "./RoadBand";
import { CommunityBand } from "./CommunityBand";
import { Championship } from "./Championship";
import type { GameTrack } from "@apex/engine";
import { CATALOG } from "../game/catalog";
import { OUTLINES, type Outline, type OutlineDetail, loadOutlineDetail } from "../game/outlines";
import { cachedStanding, submitDailyLine } from "../online";
import { CONDITION_NOTE, DAILY_LAPS, CONDITION_NAME, bestMedal, conditionOf, dailyNumber, qualifyingDay, raceWeek, dailyStats, dateKey, loadDaily, msToNextDay, poleLap } from "../modes/daily";
import { type Grade, bestPerGroup } from "../modes/grading";
import { SEASON_ROUNDS, currentTrack, loadSeason, seasonDone } from "../modes/season";
import { cornerLabel, dailyCorner, raceWeekCorner } from "../modes/makeCornerDay";
import { fromClips } from "../analytics";
import { MEDAL_NAME, type Medal, nextMedal } from "../modes/medals";
import { CIRCUITS, factsOf } from "../modes/circuits";
import { cornerMedal, daysLeft, loadCornerWeek, weekNumber, weeklyCorner } from "../modes/corner";
import { loadHigherLower } from "../modes/higherLower";
import { MYSTERY_TRIES, REVEAL, isOver, isSolved, loadMystery, mysteryAnswer, revealOffset } from "../modes/mystery";
import { loadPitStop, secs } from "../modes/pitstop";
import { loadReaction } from "../modes/reaction";
import { ADS_ON, AdSlot } from "./Ads";
import { Chequered, ChevronRight, Down, GameMarks, LowDownforce, Rain, Up } from "./icons";
import { Footer } from "./Footer";
import { GameAbout } from "../content/GameAbout";
import { Gantry } from "./Gantry";
import { MedalDisc, MedalLadder, PoleTarget } from "./Medals";
import { lapTime } from "./format";
import { LapGrid } from "./LapGrid";
import { Roll } from "./Roll";
import { Segments } from "./Segments";
import { primaryBtn, secondaryBtn } from "./styles";
import { setVegas, vegasOn, vegasWeek } from "../game/vegasNight";
import { HolidayBand, HolidayStrip } from "./HolidayBand";
import { SeasonBand } from "./SeasonBand";
import { Garland } from "./HolidayLights";
import { loadGarage } from "../game3d/garage";

const Garage3D = lazy(() => import("./Garage3D").then((m) => ({ default: m.Garage3D })));

export type HubAction =
  | { kind: "daily" }
  | { kind: "daily-summary" }
  | { kind: "season"; fresh: boolean }
  | { kind: "practice" }
  | { kind: "practice-track"; trackId: string }
  | { kind: "mini"; game: GamePage | InfoPage }
  | { kind: "corner" }
  | { kind: "stats" };

const PLAYBACK = 4;
/** Before a season is drawn, the calendar shows the twelve circuits in catalog order. */
const POOL = CATALOG.filter((t) => t.id !== "kestrel").map((t) => t.id);

function hms(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Animations rest while their part of the page is out of sight: dozens of them down the page took a third of a phone's time. */
function useRestOffscreen() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seen = new IntersectionObserver(
      (es) => {
        for (const e of es) e.target.classList.toggle("at-rest", !e.isIntersecting);
      },
      { rootMargin: "120px" },
    );
    const watch = () => {
      seen.disconnect();
      for (const el of ref.current!.children) seen.observe(el);
    };
    watch();
    // bands come and go (the community's numbers, a won medal)
    const kids = new MutationObserver(watch);
    kids.observe(ref.current!, { childList: true });
    return () => {
      seen.disconnect();
      kids.disconnect();
    };
  }, []);
  return ref;
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

/**
 * Today at a glance, the way a timing screen shows session status: how many of
 * the two dailies are done, each one's state (a chequered flag once it's
 * finished), and the medal streak. Each entry opens its game.
 */
/** A daily game's mark in the Today bar before it is played (a small dot for a game without one). */
function TodayMark({ id }: { id: string }) {
  const Mark = (GameMarks as Record<string, ((p: { className?: string }) => React.ReactElement) | undefined>)[id];
  return Mark ? <Mark className="h-4 w-4" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />;
}

/**
 * The streak at stake: a player who kept a run going until yesterday and hasn't
 * played today sees how long it is and the one tap that keeps it (the first game
 * of today's set still to play). Gone once a daily is done today.
 */
function StreakRisk({ day, onAction }: { day: string; onAction: (a: HubAction) => void }) {
  const streak = playStreak(day);
  if (streak.current < 1 || streak.playedToday) return null;
  const next = todayProgress(day).items.find((i) => i.status.state !== "done")?.game;
  if (!next) return null;
  const go = () => onAction(next.id === "quali" ? { kind: "daily" } : { kind: "mini", game: next.route!.slice(1) as GamePage });
  return (
    <div className="border-b border-line bg-ink/10">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 md:px-8">
        <p className="text-[14px] text-paint">
          <span className="font-semibold">{t("Your {n}-day streak ends at midnight.", { n: streak.current })}</span>{" "}
          <span className="text-paint/80">{t("One daily keeps it going.")}</span>
        </p>
        <button className={`${primaryBtn} shrink-0`} onClick={go}>
          {t("Keep it: {game}", { game: next.name })}
        </button>
      </div>
    </div>
  );
}

function TodayBar({ daily, onAction }: { daily: ReturnType<typeof loadDaily>; onAction: (a: HubAction) => void }) {
  const streak = playStreak(daily.key);
  // the daily set and today's status of each, from the registry
  const { items: today, done: played } = todayProgress(daily.key);
  const items = today.map(({ game: g, status }) => ({
    key: g.id,
    name: g.name,
    short: g.short,
    done: status.state === "done",
    state: status.label,
    medal: status.medal ?? null,
    act: () =>
      onAction(
        g.id === "quali" ? (status.state === "done" ? { kind: "daily-summary" } : { kind: "daily" }) : { kind: "mini", game: g.route!.slice(1) as GamePage },
      ),
  }));
  return (
    <nav aria-label={t("Today's dailies")} className="border-b border-line bg-board/60">
      <div className="mx-auto flex max-w-[1240px] items-stretch gap-x-3 px-4 sm:gap-x-6 md:px-8">
        <p className="flex shrink-0 items-center gap-3 py-2.5">
          <span className="hidden text-[13px] text-steel sm:inline">{t("Today")}</span>
          <span className="num text-[13px] font-semibold text-paint">
            {played}/{items.length}
            <span className="sr-only"> {t("daily games played today")}</span>
          </span>
          <span className="hidden gap-1 sm:max-lg:flex" aria-hidden="true">
            {items.map((i) => (
              <span key={i.key} className={`today-pip h-1.5 w-5 ${i.done ? "bg-ink" : "bg-asphalt"}`} />
            ))}
          </span>
        </p>
        <ul className="flex min-w-0 flex-1 items-stretch">
          {items.map((i) => (
            <li key={i.key} className="min-w-0 flex-1 border-line sm:border-l">
              <button onClick={i.act} aria-label={`${i.name}: ${i.state}`} className="today-item flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2 text-center lg:flex-row lg:justify-start lg:gap-2.5 lg:px-4 lg:py-2.5 lg:text-left">
                <span className={`grid h-5 w-4 shrink-0 place-items-center lg:h-6 lg:w-6 ${i.done ? "text-paint" : "text-steel/60"}`}>
                  {i.medal ? <MedalDisc medal={i.medal} size={16} /> : i.done ? <Chequered className="h-4 w-4" /> : <TodayMark id={i.key} />}
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[11px] font-semibold text-paint sm:text-[13px]">
                    {i.short}
                  </span>
                  <span className={`hidden truncate text-[12px] lg:block ${i.done ? "text-paint/75" : "text-steel"}`}>{i.state}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p
          className="flex shrink-0 items-center gap-1.5 border-l border-line py-2.5 pl-3 text-[12px] text-steel sm:gap-2 sm:pl-4"
          title={t("Days in a row with a daily game played. Best {best}.", { best: streak.best }) + (streak.current && !streak.playedToday ? " " + t("Play one today to keep it.") : "")}
        >
          <span className={`wide num text-[18px] leading-none ${streak.current && !streak.playedToday ? "text-steel" : "text-paint"}`}>{streak.current}</span>
          <span className="leading-tight">
            <span className="hidden sm:inline">{t("day")}</span>
            <br className="hidden sm:inline" />
            {t("streak")}
          </span>
        </p>
      </div>
    </nav>
  );
}

/** The weekly corner's circuit with that corner lit in ink (paths load on their own, like the hero's). */
function CornerMap({ trackId, complex }: { trackId: string; complex: number }) {
  const [detail, setDetail] = useState<OutlineDetail | null>(null);
  useEffect(() => {
    let live = true;
    loadOutlineDetail(trackId).then((d) => live && setDetail(d));
    return () => {
      live = false;
    };
  }, [trackId]);
  const o = OUTLINES[trackId];
  if (!detail || !o) return <div className="aspect-square w-full" />;
  const w = Math.max(o.width * 2.2, 20);
  return (
    <svg viewBox="0 0 1000 1000" className="aspect-square w-full overflow-visible" role="img" aria-label={t("Map of {circuit} with the corner marked", { circuit: CATALOG.find((c) => c.id === trackId)?.name ?? "" })}>
      <path d={detail.ribbon} fill="none" stroke="#23262d" strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
      <path d={detail.corners[complex]} fill="none" stroke="var(--color-ink)" strokeWidth={w * 0.55} strokeLinejoin="round" strokeLinecap="round" className="corner-glow" />
    </svg>
  );
}

/**
 * For a visit that came in from one of our short videos (a tagged bio or description link): the clips show Make the
 * corner, so today's corner comes first, one tap away, instead of the Quali the page leads with. Dismissable.
 */
/**
 * Vegas Night: during Las Vegas Grand Prix week the hub says why Lapdle has gone neon, with a switch back to the
 * classic look (and back again).
 */
function VegasBand() {
  const [on, setOn] = useState(vegasOn);
  if (!vegasWeek() && !on) return null;
  const flip = () => {
    setVegas(!on);
    setOn(!on);
  };
  return (
    <section aria-label={t("Vice City week")} className="border-b border-line bg-board/80">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-8">
        <p className="min-w-0 flex-1 text-[14px] leading-snug text-paint/90">
          <span className="wide vegas-sign mr-2 text-[17px] uppercase">{t("Vice City week")}</span>
          {t("GTA 6 lands on 19 November and the Las Vegas Grand Prix races on the 21st, so Lapdle goes neon until Monday 23rd.")}{" "}
          <a href="/team" className="font-semibold text-ink underline-offset-4 hover:underline">
            {t("Bring 3 friends this week and your car goes Neon on the grid.")}
          </a>
        </p>
        <button className={secondaryBtn} onClick={flip}>
          {on ? t("Classic look") : t("Neon look")}
        </button>
      </div>
    </section>
  );
}

function ClipCard({ onAction }: { onAction: (a: HubAction) => void }) {
  const [shown, setShown] = useState(fromClips);
  if (!shown) return null;
  const { corner, circuit } = cornerLabel(dailyCorner().corner);
  const done = game("make-the-corner").today().state === "done";
  return (
    <section aria-label={t("Today's corner, from the clips")} className="border-b border-line bg-board">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 md:px-8">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-ink">{t("From the clips?")}</p>
          <p className="mt-0.5 text-[17px] font-semibold leading-snug text-paint">
            {done ? t("You've taken today's corner. Try it again, or play the rest of today's set.") : t("Brake for {corner} at {circuit} yourself. Three runs, the same corner for everyone.", { corner, circuit })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button className={`${primaryBtn} min-w-[200px]`} onClick={() => onAction({ kind: "mini", game: "make-the-corner" })}>
            {done ? t("Practice corners") : t("Take today's corner")}
          </button>
          <button className="px-2 py-1 text-[22px] leading-none text-steel hover:text-paint" aria-label={t("Hide")} onClick={() => setShown(false)}>
            ×
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Corner of the week: one famous corner, unlimited tries, a medal for the
 * week. Map on the left (the corner lit on its circuit), the brief on the right.
 */
function CornerBand({ onAction }: { onAction: (a: HubAction) => void }) {
  const wc = weeklyCorner();
  const week = loadCornerWeek();
  const left = daysLeft();
  const medal = week ? cornerMedal(week.bestDeltaMs) : null;
  const info = CATALOG.find((t) => t.id === wc.trackId)!;
  return (
    <section aria-labelledby="corner-h" className="border-t border-line">
      <div className="mx-auto grid max-w-[1240px] grid-cols-[96px_minmax(0,1fr)] items-center gap-x-5 gap-y-4 px-4 py-10 sm:grid-cols-[160px_minmax(0,1fr)] md:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-x-12 lg:py-14">
        <div className="in-view w-full max-w-[340px] justify-self-center lg:row-span-2">
          <CornerMap trackId={wc.trackId} complex={wc.complex} />
        </div>
        <div className="min-w-0 lg:self-end">
          <p className="text-[14px] font-semibold text-ink">
            {t("Corner of the week #{n}", { n: weekNumber() })}, {left === 1 ? t("last day") : tn(left, "{n} day left", "{n} days left")}
          </p>
          <h2 id="corner-h" className="wide mt-2 text-[clamp(26px,4vw,40px)] leading-[1.02] text-paint">
            {wc.name}
          </h2>
          <p className="mt-1 text-[14px] text-steel">{info.name}</p>
          <p className="mt-3 hidden max-w-[52ch] text-[15px] leading-snug text-paint/85 sm:block">{wc.note}</p>
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-x-6 gap-y-3 lg:col-span-1 lg:col-start-2 lg:self-start">
          <button className={`${secondaryBtn} min-w-[200px]`} onClick={() => onAction({ kind: "corner" })}>
            {week ? t("Try again") : t("Take the corner")}
          </button>
          <span className="flex items-center gap-2 text-[14px]">
            {week ? (
              <>
                {medal ? <MedalDisc medal={medal} size={14} /> : null}
                <span className="text-paint">{medal ? t(MEDAL_NAME[medal]) : t("No medal yet")}</span>
                <span className="num text-steel">
                  {week.bestDeltaMs <= 0 ? t("on the perfect line") : `+${(week.bestDeltaMs / 1000).toFixed(3)} s`}, {tn(week.tries, "{n} try", "{n} tries")}
                </span>
              </>
            ) : (
              <span className="text-steel">{t("Unlimited tries. Your best counts for the week.")}</span>
            )}
          </span>
        </div>
      </div>
    </section>
  );
}

/** Four quick games beside the lap: one daily puzzle, one streak, one reflex test. */
/**
 * The game cards, in two groups: today's set (the daily games besides the
 * Quali, which has the hero) and the extras. Each card shows today's status
 * and what its button does.
 */
function GameCards({ onAction, group }: { onAction: (a: HubAction) => void; group: "daily" | "extras" }) {
  const mystery = loadMystery();
  const answer = OUTLINES[mysteryAnswer(mystery.key)];
  const hl = loadHigherLower();
  const hlToday = game("higher-lower").today();
  const orderToday = game("corner-order").today();
  const mcToday = game("make-the-corner").today();
  const trapToday = game("speed-trap").today();
  const caseToday = game("speed-detective").today();
  const lineupToday = game("line-up").today();
  const aerialToday = game("aerial").today();
  const deepToday = game("backmarker").today();
  const contextoToday = game("grid-contexto").today();
  const gridToday = game("paddock-grid").today();
  const reaction = loadReaction();
  const pit = loadPitStop();
  const d = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;
  const status = isOver(mystery)
    ? isSolved(mystery)
      ? t("Solved in {n}. Back tomorrow.", { n: mystery.guesses.length })
      : t("Missed today. Back tomorrow.")
    : mystery.guesses.length
      ? tn(MYSTERY_TRIES - mystery.guesses.length, "{n} guess left", "{n} guesses left")
      : t("New today");
  const games = [
    {
      game: "mystery" as const,
      title: game("mystery").name,
      blurb: game("mystery").blurb,
      status,
      cta: isOver(mystery) ? t("See today's answer") : t("Guess the circuit"),
      art: (
        <svg viewBox="0 0 1000 1000" className="h-full w-auto" aria-hidden="true">
          <path d={answer.outline} pathLength={1} fill="none" stroke="var(--color-ink)" strokeWidth={34} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${REVEAL[0]} 1`} strokeDashoffset={-revealOffset(mystery.key)} />
        </svg>
      ),
    },
    {
      game: "higher-lower" as const,
      title: game("higher-lower").name,
      blurb: game("higher-lower").blurb,
      // today's ten first; once done, the endless run
      status: hlToday.state === "done" ? t("Today {result}. Endless next.", { result: hlToday.label }) : hlToday.state === "playing" ? hlToday.label : hl.best ? t("New today. Best run {n}", { n: hl.best }) : t("New today"),
      cta: hlToday.state === "done" ? t("Start a run") : hlToday.state === "playing" ? t("Finish today's ten") : t("Today's ten calls"),
      art: (
        <span className="wide flex items-center gap-3 text-[34px] leading-none text-paint">
          7.004 <span className="flex flex-col text-steel"><Up className="h-5 w-5" /><Down className="h-5 w-5" /></span> <span className="text-steel/50">?</span>
        </span>
      ),
    },
    {
      game: "pit-stop" as const,
      title: game("pit-stop").name,
      blurb: game("pit-stop").blurb,
      status: pit.days[dateKey()] ? t("Today {time} s", { time: secs(pit.days[dateKey()].totalMs) }) : pit.best !== null ? t("New today. Best {time} s", { time: secs(pit.best) }) : t("New today"),
      cta: pit.days[dateKey()] ? t("Practice stops") : t("Box, box"),
      art: (
        <span className="flex gap-1.5" aria-hidden="true">
          {["S", "K", "F", "J"].map((k, i) => (
            <span key={k} className={`pit-key wide !static !animate-none !text-[20px] ${i === 0 ? "" : "opacity-40"}`}>
              {k}
            </span>
          ))}
        </span>
      ),
    },
    {
      game: "make-the-corner" as const,
      title: game("make-the-corner").name,
      blurb: game("make-the-corner").blurb,
      status: mcToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: mcToday.label }) : mcToday.state === "playing" ? mcToday.label : t("New today"),
      cta: mcToday.state === "done" ? t("Practice corners") : mcToday.state === "playing" ? t("Finish today's runs") : t("Take the corner"),
      art: (
        <svg viewBox="0 0 120 80" className="h-[72px] w-auto" aria-hidden="true">
          <path d="M14 76 L14 40 Q14 12 44 12 L112 12" fill="none" stroke="#3a3f48" strokeWidth={18} />
          <path d="M14 76 L14 40 Q14 12 44 12 L112 12" fill="none" stroke="var(--color-ink)" strokeWidth={3} strokeDasharray="7 6" />
          <path d="M23 40 Q23 21 44 21" fill="none" stroke="#c8241c" strokeWidth={4} strokeDasharray="5 5" />
          <circle cx={21} cy={58} r={5} fill="var(--color-paint)" />
        </svg>
      ),
    },
    {
      game: "speed-detective" as const,
      title: game("speed-detective").name,
      blurb: game("speed-detective").blurb,
      status: caseToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: caseToday.label }) : caseToday.state === "playing" ? caseToday.label : t("New today"),
      cta: caseToday.state === "done" ? t("Practice cases") : t("Open the case"),
      art: (
        <svg viewBox="0 0 120 80" className="h-[72px] w-auto" aria-hidden="true">
          <path d="M34 80 L34 44 Q34 18 60 18 L120 18" fill="none" stroke="#3a3f48" strokeWidth={20} />
          <path d="M24 70 H44" stroke="var(--color-ink)" strokeWidth={3} />
          <path d="M31 68 V12 M37 68 V12" fill="none" stroke="var(--color-paint)" strokeOpacity={0.6} strokeWidth={1.8} strokeDasharray="5 3" />
          <path d="M29 4 H39 V12 H29 Z" fill="var(--color-paint)" />
          <path d="M42 24 H52 V32 H42 Z" fill="var(--color-ink)" />
        </svg>
      ),
    },
    {
      game: "corner-order" as const,
      title: game("corner-order").name,
      blurb: game("corner-order").blurb,
      status: orderToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: orderToday.label }) : orderToday.state === "playing" ? orderToday.label : t("New today"),
      cta: orderToday.state === "done" ? t("See today's order") : t("Sort the corners"),
      art: (
        <span className="flex items-end gap-1.5" aria-hidden="true">
          {["M8 34 Q8 8 34 8", "M6 30 L20 10 L34 30", "M8 8 Q34 8 34 34"].map((d, i) => (
            <span key={d} className="relative grid h-11 w-11 place-items-center border border-line bg-night">
              <svg viewBox="0 0 42 42" className="h-8 w-8">
                <path d={d} fill="none" stroke="#f2f2ee" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="num absolute -top-2 -left-1.5 bg-ink px-1 text-[11px] font-bold text-night">{[3, 1, 2][i]}</span>
            </span>
          ))}
        </span>
      ),
    },
    {
      game: "speed-trap" as const,
      title: game("speed-trap").name,
      blurb: game("speed-trap").blurb,
      status: trapToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: trapToday.label }) : trapToday.state === "playing" ? trapToday.label : t("New today"),
      cta: trapToday.state === "done" ? t("See today's speeds") : t("Clock the speed"),
      art: (
        <span className="wide num flex items-baseline gap-2 text-[34px] leading-none text-paint" aria-hidden="true">
          2<span className="text-steel/50">??</span>
          <span className="text-[14px] text-steel">km/h</span>
        </span>
      ),
    },
    {
      game: "line-up" as const,
      title: game("line-up").name,
      blurb: game("line-up").blurb,
      status: lineupToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: lineupToday.label }) : lineupToday.state === "playing" ? lineupToday.label : t("New today"),
      cta: lineupToday.state === "done" ? t("See today's groups") : t("Find the groups"),
      art: (
        <span className="grid grid-cols-4 gap-1" aria-hidden="true">
          {["var(--color-yellow)", "var(--color-green)", "#5aa9ff", "var(--color-purple)"].flatMap((c, r) =>
            [0, 1, 2, 3].map((i) => <span key={`${r}${i}`} className="h-3.5 w-7" style={{ background: (i + r) % 4 === 0 ? c : "var(--color-graphite)" }} />),
          )}
        </span>
      ),
    },
    {
      game: "aerial" as const,
      title: game("aerial").name,
      blurb: game("aerial").blurb,
      status: aerialToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: aerialToday.label }) : aerialToday.state === "playing" ? aerialToday.label : t("New today"),
      cta: aerialToday.state === "done" ? t("See today's circuit") : t("Look down"),
      art: (
        <span className="relative block h-12 w-20 overflow-hidden border border-line" aria-hidden="true" style={{ background: "#466636" }}>
          <span className="absolute -top-2 -left-3 h-9 w-12 rounded-[40%]" style={{ background: "#284724" }} />
          <span className="absolute -right-3 -bottom-3 h-9 w-11 rounded-[45%]" style={{ background: "#24465c" }} />
          <span className="absolute top-5 left-0 h-[3px] w-full -rotate-12" style={{ background: "#6a6d70" }} />
          <span className="absolute top-2 left-9 h-2.5 w-3" style={{ background: "#8a8378" }} />
        </span>
      ),
    },
    {
      game: "backmarker" as const,
      title: game("backmarker").name,
      blurb: game("backmarker").blurb,
      status: deepToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: deepToday.label }) : deepToday.state === "playing" ? deepToday.label : t("New today"),
      cta: deepToday.state === "done" ? t("See today's answers") : t("Go deep"),
      art: (
        <span className="flex flex-col gap-1 text-[15px] leading-none" aria-hidden="true">
          <span className="text-steel line-through decoration-kerb">Hamilton</span>
          <span className="wide text-paint">
            Jochen Rindt <span className="text-purple">+96</span>
          </span>
        </span>
      ),
    },
    {
      game: "paddock-grid" as const,
      title: game("paddock-grid").name,
      blurb: game("paddock-grid").blurb,
      status: gridToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: gridToday.label }) : gridToday.state === "playing" ? gridToday.label : t("New today"),
      cta: gridToday.state === "done" ? t("See today's grid") : t("Fill the grid"),
      art: (
        <span className="grid w-20 grid-cols-3 gap-0.5" aria-hidden="true">
          {["var(--color-green)", "var(--color-graphite)", "var(--color-purple)", "var(--color-graphite)", "var(--color-green)", "var(--color-green)", "var(--color-purple)", "var(--color-graphite)", "var(--color-green)"].map((c, i) => (
            <span key={i} className="aspect-square" style={{ background: c }} />
          ))}
        </span>
      ),
    },
    {
      game: "grid-contexto" as const,
      title: game("grid-contexto").name,
      blurb: game("grid-contexto").blurb,
      status: contextoToday.state === "done" ? t("Today {result}. Back tomorrow.", { result: contextoToday.label }) : contextoToday.state === "playing" ? contextoToday.label : t("New today"),
      cta: contextoToday.state === "done" ? t("See the secret driver") : t("Find the driver"),
      art: (
        <span className="flex w-36 flex-col gap-1 text-[13px] leading-none" aria-hidden="true">
          {(
            [
              ["Prost", "P3", "var(--color-green)", "88%"],
              ["Piquet", "P41", "var(--color-yellow)", "55%"],
              ["Vettel", "P402", "var(--color-kerb)", "14%"],
            ] as const
          ).map(([n, p, c, w]) => (
            <span key={n} className="relative flex h-5 items-center justify-between overflow-hidden bg-graphite px-1.5">
              <span className="absolute inset-y-0 left-0 opacity-40" style={{ width: w, background: c }} />
              <span className="relative text-paint">{n}</span>
              <span className="wide relative" style={{ color: c }}>
                {p}
              </span>
            </span>
          ))}
        </span>
      ),
    },
    {
      game: "reaction" as const,
      title: game("reaction").name,
      blurb: game("reaction").blurb,
      status: reaction.best !== null ? t("Best {time} s", { time: (reaction.best / 1000).toFixed(3) }) : t("Five lights, one tap"),
      cta: t("Test your reaction"),
      art: <Gantry lit={0} size="sm" label={t("Start lights")} />,
    },
  ];
  // in the registry's order, the same as the Today bar
  const order = (id: string) => GAMES.findIndex((x) => x.id === id);
  const shown = games.filter((g) => inSet(game(g.game)) === (group === "daily")).sort((a, b) => order(a.game) - order(b.game));
  const progress = todayProgress();
  return (
    <section aria-labelledby={`games-${group}-h`} className="border-t border-line">
      <div className="mx-auto max-w-[1240px] px-4 py-12 md:px-8 lg:py-16">
        {group === "daily" ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <h2 id="games-daily-h" className="wide text-[34px] leading-none text-paint">
                {t("Today's set")}
              </h2>
              <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <p className="text-[14px] text-steel">
                  <span className="num font-semibold text-paint">{t("{done} of {total}", { done: progress.done, total: progress.total })}</span> {t("played. A new set at midnight.")}
                </p>
                <ShareDayButton />
              </span>
            </div>
            <p className="mt-3 text-[15px] text-steel">
              {t(shown.length === 1 ? "{count} more daily beside the Quali. The same puzzles for everyone, a few minutes each." : "{count} more dailies beside the Quali. The same puzzles for everyone, a few minutes each.", { count: t(COUNT_WORD[shown.length] ?? String(shown.length)) })}
            </p>
          </>
        ) : (
          <>
            <h2 id="games-extras-h" className="wide text-[34px] leading-none text-paint">
              {t("More to play")}
            </h2>
            <p className="mt-3 text-[15px] text-steel">{t("Any time, as often as you like.")}</p>
          </>
        )}
        <ul className={`mt-6 grid gap-3 md:grid-cols-2 ${shown.length === 3 ? "lg:grid-cols-3" : shown.length >= 4 ? "xl:grid-cols-4" : ""}`}>
          {shown.map((g, i) => {
            const done = inSet(game(g.game)) && game(g.game).today().state === "done";
            return (
              <li key={g.game} className="in-view" style={d(i * 60)}>
                <button onClick={() => onAction({ kind: "mini", game: g.game })} className="track-tile flex h-full w-full border border-line bg-board/70 text-left max-md:items-center max-md:gap-4 max-md:p-3 md:flex-col md:p-5">
                  {/* phones: one row a game, its drawing small on the left */}
                  <span className="flex items-center gap-3 max-md:h-12 max-md:w-20 max-md:shrink-0 max-md:justify-center max-md:overflow-hidden md:h-[88px] md:justify-between max-md:[&>:first-child]:[zoom:0.42]">
                    {g.art}
                    {done && (
                      <span className="flex shrink-0 items-center gap-1.5 self-start text-[12px] font-semibold text-paint/80 max-md:hidden">
                        <Chequered className="h-4 w-4" /> {t("Done")}
                      </span>
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col md:w-full">
                    <span className="wide text-[17px] leading-tight text-paint md:mt-5 md:text-[22px] md:leading-none">{g.title}</span>
                    <span className="mt-2 text-[14px] text-steel max-md:hidden">{g.blurb}</span>
                    <span className="flex items-baseline justify-between gap-3 max-md:mt-1 md:mt-auto md:pt-5">
                      <span className="caption">{g.status}</span>
                      <span className="text-[14px] font-semibold whitespace-nowrap text-ink max-md:hidden">{g.cta}</span>
                    </span>
                  </span>
                  {done ? <Chequered className="h-5 w-5 shrink-0 text-paint/80 md:hidden" /> : <ChevronRight className="h-5 w-5 shrink-0 text-ink md:hidden" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The way into the garage before the lap: your car's picture, in and out without leaving the hub. */
function GarageDoor() {
  const [open, setOpen] = useState(false);
  const car = loadGarage();
  return (
    <>
      <button className="track-tile mt-3 flex w-full items-center gap-3 border border-line bg-board px-3 py-2 text-left sm:max-w-[440px]" onClick={() => setOpen(true)}>
        <img src={`/cars/garage-${car.model}.webp`} alt="" width={80} height={45} loading="lazy" className="h-[45px] w-20 shrink-0 object-contain" />
        <span className="min-w-0 flex-1">
          <span className="wide block text-[17px] leading-tight text-paint">{t("Your garage")}</span>
          <span className="caption mt-1 block">{t("Paint, tyres, parts and engine")}</span>
        </span>
        <span className="h-5 w-5 shrink-0 border border-paint/30" style={{ background: `linear-gradient(135deg, ${car.paint} 55%, ${car.paint2} 55%)` }} aria-hidden="true" />
        <ChevronRight className="h-5 w-5 shrink-0 text-ink" />
      </button>
      {open && (
        <Suspense fallback={null}>
          <Garage3D onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

const COUNT_WORD: Record<number, string> = { 1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six" };

/** An in-content ad between sections, on phones and tablets; wide screens have the side rails. */
function AdBand() {
  if (!ADS_ON) return null;
  return (
    <div className="flex justify-center border-t border-line py-8 xl:hidden">
      <AdSlot kind="inline" />
    </div>
  );
}

/** Circuit outline as a small SVG from a precomputed outline (north-up, start marked). */
export function CircuitOutline({ track, className = "" }: { track: GameTrack | string; className?: string }) {
  const o = OUTLINES[typeof track === "string" ? track : track.id];
  if (!o) return null;
  return (
    <svg viewBox="0 0 1000 1000" className={className} aria-hidden="true">
      <path d={o.outline} fill="none" stroke="currentColor" strokeWidth={42} strokeLinejoin="round" />
      <circle cx={o.start[0]} cy={o.start[1]} r={46} fill="#ff6a13" stroke="#0a0b0d" strokeWidth={18} />
    </svg>
  );
}

/**
 * Today's circuit, drawn the way a timing map is: one quiet asphalt stroke,
 * today's best lap painted over it in sector colours (one stroke per corner
 * group, lit in lap order), the perfect line as a hairline, and the car as an orange dot with
 * a tapering streak. The car runs the optimal lap at the speeds the physics
 * engine computes (×4, the game's playback), so the streak stretches on the
 * straights and shrinks under braking. The track draws itself in once.
 */
const GRADE_STROKE: Record<Grade, string> = { purple: "var(--color-purple)", green: "var(--color-green)", yellow: "var(--color-yellow)", red: "var(--color-kerb)" };

function HeroCircuit({ id, o, grades }: { id: string; o: Outline; grades: Grade[] | null }) {
  // the paths load on their own (a few kB, cached offline); the box holds its size meanwhile
  const [detail, setDetail] = useState<{ id: string; d: OutlineDetail } | null>(null);
  useEffect(() => {
    let live = true;
    loadOutlineDetail(id).then((d) => live && setDetail({ id, d }));
    return () => {
      live = false;
    };
  }, [id]);
  if (!detail || detail.id !== id) return null;
  return <HeroMap id={id} o={{ ...o, ...detail.d }} grades={grades} />;
}

function HeroMap({ id, o, grades }: { id: string; o: Outline & OutlineDetail; grades: Grade[] | null }) {
  const reduce = useReducedMotion();
  // the lap runs on the svg's own clock, which goes on out of sight and in the copy for the other screen size
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => (e.isIntersecting ? svg.current?.unpauseAnimations() : svg.current?.pauseAnimations()));
    seen.observe(svg.current!);
    return () => seen.disconnect();
  }, []);
  const w = Math.max(o.width * 2.2, 20);
  const lineId = `line-${id}`;
  const dur = `${o.lapMs / PLAYBACK}ms`;
  const points = o.keyPoints.split(";").map(Number);
  // a dash of length len whose head sits at the car: offset = len - progress
  const trail = (len: number) => points.map((p) => (len - p).toFixed(4)).join(";");
  const timing = { dur, begin: "1.3s", repeatCount: "indefinite", calcMode: "linear", keyTimes: o.keyTimes } as const;
  return (
    <svg ref={svg} viewBox="0 0 1000 1000" className="hero-map h-full w-full overflow-visible" role="img" aria-label={t("Map of {circuit}", { circuit: CATALOG.find((c) => c.id === id)?.name ?? "" })}>
      <path className="draw draw-1" pathLength={1} d={o.ribbon} fill="none" stroke="#23262d" strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
      {grades &&
        o.groups.map((g, i) =>
          grades[i] ? (
            <path
              key={i}
              className="sector-in"
              style={{ "--d": `${950 + i * 70}ms` } as React.CSSProperties}
              d={g}
              fill="none"
              stroke={GRADE_STROKE[grades[i]]}
              strokeWidth={w * 0.42}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null,
        )}
      <path id={lineId} className="draw draw-2" pathLength={1} d={o.line} fill="none" stroke="#f2f2ee" strokeOpacity={0.22} strokeWidth={2} strokeLinejoin="round" />
      {!reduce &&
        (
          [
            [0.16, 0.1, 3],
            [0.07, 0.3, 4.5],
            [0.025, 0.85, 6],
          ] as const
        ).map(([len, op, sw]) => (
          <path
            key={len}
            className="fade-late"
            pathLength={1}
            d={o.line}
            fill="none"
            stroke="#ff6a13"
            strokeOpacity={op}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${len} ${1 - len}`}
            strokeDashoffset={len}
          >
            <animate attributeName="stroke-dashoffset" values={trail(len)} {...timing} />
          </path>
        ))}
      <g className="fade-late">
        <circle r={10} fill="#ff6a13" stroke="#0a0b0d" strokeWidth={4}>
          {!reduce && (
            <animateMotion {...timing} keyPoints={o.keyPoints}>
              <mpath href={`#${lineId}`} />
            </animateMotion>
          )}
        </circle>
      </g>
    </svg>
  );
}

/** What the map is showing: your best lap today against the lap you are hunting. */
function MapCaption({ o, bestMs, medal, perfectMs }: { o: Outline; bestMs: number | null; medal: Medal | null; perfectMs: number }) {
  return (
    <figcaption className="fade-in-late grid grid-cols-2 gap-4 border-t border-line pt-3">
      <div>
        <div className="text-[13px] text-steel">{bestMs === null ? t("No lap yet today") : t("Your best today")}</div>
        <div className="mt-1 flex items-center gap-2">
          {medal && <MedalDisc medal={medal} size={14} />}
          <span className="wide num text-[15px] text-paint">{bestMs === null ? "-:--.---" : lapTime(bestMs)}</span>
        </div>
      </div>
      <div className="text-right">
        <div className="text-[13px] text-steel">{t("Perfect lap, driven live")}</div>
        <div className="wide num mt-1 text-[15px] text-paint">{lapTime(perfectMs)}</div>
      </div>
    </figcaption>
  );
}

export function Hub({ onAction }: { onAction: (a: HubAction) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const today = dateKey(new Date(now));
  const daily = useMemo(() => loadDaily(today), [today]);
  // a best line of today's the board never took (turned away, or the network failed): send it again on any visit
  useEffect(() => {
    if (daily.archive || !daily.bestKnots) return;
    const board = { day: daily.key, trackId: daily.trackId, condition: conditionOf(daily) };
    if (!cachedStanding(board)) void submitDailyLine(board, daily.bestKnots);
  }, [daily]);
  const stats = useMemo(() => dailyStats(), []);
  const season = useMemo(() => loadSeason(), []);

  const info = CATALOG.find((c) => c.id === daily.trackId)!;
  // the official figures, the same ones the minigames use (our corner groups can differ)
  const facts = factsOf(daily.trackId);
  const condition = conditionOf(daily);
  // build today's circuit textures ahead, so lights out opens without a freeze. Not during page
  // load (the work would block the first seconds): on the player's first touch, scroll or key,
  // or after six quiet seconds, whichever comes first
  useEffect(() => {
    let done = false;
    const warm = () => {
      if (done) return;
      done = true;
      stop();
      import("../game/prewarm").then((m) => m.prewarm(daily.trackId, condition === "wet")).catch(() => {});
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    const timer = setTimeout(warm, 6000);
    const stop = () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, warm, true);
    };
    for (const e of events) window.addEventListener(e, warm, { capture: true, passive: true, once: true });
    return stop;
  }, [daily.trackId, condition]);
  const o = OUTLINES[daily.trackId];
  const perfectMs = condition === "dry" ? o.lapMs : (o.conditions[condition]?.lapMs ?? o.lapMs);
  const left = msToNextDay(new Date(now));
  // the gantry is the clock: a pod lights for every fifth of the day gone; at midnight, lights out
  const lit = Math.min(5, Math.floor(((86_400_000 - left) / 86_400_000) * 5) + 1);
  const cols = daily.laps[0]?.grades.length ?? 8;
  const finished = daily.status !== "playing";
  const run = season.run && !seasonDone(season.run) ? season.run : null;
  const wins = run?.results.filter((r) => r === "W").length ?? 0;
  const losses = (run?.results.length ?? 0) - wins;
  const lapsLeft = DAILY_LAPS - daily.laps.length;
  const week = raceWeek(today);
  const quali = qualifyingDay(today);
  const weekName = week ? CATALOG.find((c) => c.id === week.trackId)?.name : null;
  const medal = bestMedal(daily);
  const next = nextMedal(daily.trackId, medal, conditionOf(daily));
  // today's fastest lap (its time goes in the caption)
  const best = daily.laps.reduce<(typeof daily.laps)[number] | null>((b, l) => (!b || l.lapTimeMs < b.lapTimeMs ? l : b), null);
  // the map paints each corner group in its personal best of the day, F1 style:
  // the best colour reached there on any lap, not just the fastest lap's
  const sectorBest = bestPerGroup(daily.laps.map((l) => l.grades));
  const d = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

  const page = useRestOffscreen();

  return (
    <div ref={page} className="hub relative h-full overflow-x-hidden overflow-y-auto">
      <TodayBar daily={daily} onAction={onAction} />
      <StreakRisk day={today} onAction={onAction} />
      <CommunityBand />
      <SeasonBand />
      <VegasBand />
      <HolidayStrip />
      {week && (
        <p className="border-b border-line bg-board px-4 py-2 text-center text-[13px] text-paint/90">
          {quali ? (
            <>
              <span className="font-semibold text-ink">{t("Qualifying day at {circuit}.", { circuit: weekName ?? "" })}</span> {raceWeekCorner(today) ? t("Today's Daily Quali and Make the corner are on the race-weekend circuit.") : t("Today's Daily Quali is on the race-weekend circuit.")}
            </>
          ) : (
            <>
              <span className="font-semibold text-ink">{t("Race week:")}</span> {t("{circuit} hosts its Grand Prix this weekend.", { circuit: weekName ?? "" })}{" "}
              {raceWeekCorner(today) ? t("Make the corner runs its corners all week, and Saturday's Daily Quali is there.") : t("Saturday's Daily Quali is there.")}
            </>
          )}
        </p>
      )}
      <ClipCard onAction={onAction} />
      {/* today's circuit */}
      <section
        aria-labelledby="daily-h"
        className="relative mx-auto grid max-w-[1240px] grid-cols-[minmax(0,1fr)] gap-x-10 px-4 pt-5 pb-10 md:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:pt-10 lg:pb-14"
      >
        <div className="@container relative z-[1] flex flex-col">
          <div className="rise flex items-center gap-4" style={d(0)}>
            <Gantry lit={lit} size="sm" sequence label={t("Next Daily Quali in {time}", { time: hms(left) })} />
            <div className="leading-tight">
              <div className="text-[13px] text-steel">{t("Next circuit in")}</div>
              <Segments text={hms(left)} className="mt-1 h-4" color="#ff2b1a" ghost={0.18} />
            </div>
          </div>

          <p className="rise mt-6 text-[15px] font-semibold text-ink lg:mt-12" style={d(60)}>
            {t("Daily Quali No. {n}", { n: dailyNumber() })}
            {quali ? t(", race-weekend special") : ""}
          </p>
          <h1 id="daily-h" className="reveal-up wide mt-2 pb-1 text-[clamp(36px,12.5cqw,84px)] [overflow-wrap:anywhere] leading-[0.95] text-paint" style={d(100)}>
            <span className="sr-only">{t("Lapdle, the daily racing line challenge. Today's circuit:")} </span>
            <span>{info.name}</span>
          </h1>
          <p className="rise mt-2 text-[15px] text-steel" style={d(200)}>
            {t("{country}, {km} km, {n} corners", { country: t(info.country), km: (facts?.lengthKm ?? o.lengthM / 1000).toFixed(3), n: facts?.turns ?? o.cornerCount })}
          </p>
          {condition !== "dry" && (
            <p className="rise mt-3 flex items-start gap-2.5 text-[14px] leading-snug text-paint/85" style={d(230)}>
              <span className="grid h-7 w-7 shrink-0 place-items-center border border-line text-paint">{condition === "wet" ? <Rain className="h-4 w-4" /> : <LowDownforce className="h-4 w-4" />}</span>
              <span>
                <span className="font-semibold text-paint">{t(CONDITION_NAME[condition])}.</span> {t(CONDITION_NOTE[condition])}
              </span>
            </p>
          )}

          {/* the map sits inline on phones, beside the copy from lg */}
          <figure className="mt-4 w-full max-w-[460px] self-center lg:hidden">
            <div className="h-[min(26vh,320px)] w-full">
              <HeroCircuit id={daily.trackId} o={o} grades={sectorBest} />
            </div>
            <MapCaption o={o} bestMs={best?.lapTimeMs ?? null} medal={medal} perfectMs={perfectMs} />
          </figure>

          <div className="rise mt-4 max-w-[440px] lg:mt-10" style={d(260)}>
            <p className="mb-2.5 text-[15px] leading-snug text-paint/85">
              {daily.status === "won"
                ? t("Pole on lap {n}. Tomorrow: {circuit}.", { n: poleLap(daily), circuit: tomorrowQuali(today) })
                : daily.status === "lost"
                  ? t(medal ? "{end} with {medal}. Tomorrow: {circuit}." : "{end}. Tomorrow: {circuit}.", {
                      end: daily.ended ? tn(daily.laps.length, "Day ended after {n} lap", "Day ended after {n} laps") : t("Out of laps"),
                      medal: medal ? t(MEDAL_NAME[medal]) : "",
                      circuit: tomorrowQuali(today),
                    })
                  : daily.laps.length
                    ? next
                      ? t("{left}. {medal} is next.", { left: tn(lapsLeft, "{n} lap left", "{n} laps left"), medal: t(MEDAL_NAME[next.medal]) })
                      : `${tn(lapsLeft, "{n} lap left", "{n} laps left")}.`
                    : t("Six laps to earn a medal.")}
            </p>
            <LapGrid rows={daily.laps.map((l) => l.grades)} total={DAILY_LAPS} cols={cols} size="sm" />
            <div className="mt-4">
              <MedalLadder trackId={daily.trackId} best={medal} condition={conditionOf(daily)} />
              <PoleTarget trackId={daily.trackId} bestMs={best?.lapTimeMs ?? null} condition={conditionOf(daily)} />
            </div>
            {/* on phones the action stays in reach while the hero is on screen */}
            <div className="sticky bottom-0 z-[2] -mx-4 mt-1 bg-gradient-to-t from-night from-60% to-transparent px-4 pt-4 pb-[max(12px,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:bg-none sm:px-0 sm:pb-0">
              {finished ? (
                // the day is done: the next thing to play is a past day
                <span className="flex flex-wrap gap-2">
                  <button className={`${primaryBtn} flex-1 sm:flex-none sm:min-w-[220px]`} onClick={() => onAction({ kind: "mini", game: "archive" })}>
                    {t("Play past days")}
                  </button>
                  <button className={`${secondaryBtn} flex-1 sm:flex-none`} onClick={() => onAction({ kind: "daily-summary" })}>
                    {t("Today's result")}
                  </button>
                </span>
              ) : (
                <button className={`${primaryBtn} w-full sm:w-auto sm:min-w-[260px]`} onClick={() => onAction({ kind: "daily" })}>
                  {/* not "Lights out": that button is on the next screen, and two of them read as a tap that did nothing */}
                  {daily.laps.length ? t("Continue") : t("Set your line")}
                </button>
              )}
            </div>
            <GarageDoor />
          </div>
        </div>

        <figure className="hidden w-full max-w-[600px] justify-self-end lg:block">
          <div className="aspect-square w-full p-[4%]">
            <HeroCircuit id={daily.trackId} o={o} grades={sectorBest} />
          </div>
          <MapCaption o={o} bestMs={best?.lapTimeMs ?? null} medal={medal} perfectMs={perfectMs} />
        </figure>
      </section>

      {/* the rest of today's set, then an ad before the extras */}
      <GameCards onAction={onAction} group="daily" />
      <HolidayBand />
      <InstallBand />
      <RoadBand />
      <Championship />
      <AdBand />

      {/* more to play: the extras, then the weekly corner, the season and practice */}
      <GameCards onAction={onAction} group="extras" />

      {/* the corner of the week */}
      {!week && <CornerBand onAction={onAction} />}

      {/* perfect season */}
      <section aria-labelledby="season-h" className="border-t border-line bg-board/60">
        <div className="mx-auto grid max-w-[1240px] grid-cols-[minmax(0,1fr)] gap-8 px-4 py-12 md:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:items-center lg:py-16">
          <div>
            <h2 id="season-h" className="wide text-[34px] leading-none text-paint">
              {t("Perfect Season")}
            </h2>
            <p className="mt-3 max-w-[38ch] text-[15px] leading-snug text-steel">
              {run
                ? t("Round {n} of {total}: {circuit}. Beat the rival's pole in three laps.", { n: run.results.length + 1, total: SEASON_ROUNDS, circuit: CATALOG.find((c) => c.id === currentTrack(run))?.name ?? "" })
                : season.best
                  ? t("Your best is {score}. Twelve circuits, three laps each, one rival on pole.", { score: `${season.best.wins}-${season.best.losses}` })
                  : t("Twelve circuits, three laps each, one rival on pole. Win all twelve.")}
            </p>
            <div className="mt-6 flex items-center gap-4">
              <Roll text={run ? `${wins}-${losses}` : season.best ? `${season.best.wins}-${season.best.losses}` : "12-0"} className="wide text-[44px] text-paint" />
              <span className="text-[13px] leading-tight text-steel">{run ? t("this season") : season.best ? t("best season") : t("the target")}</span>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button className={run ? primaryBtn : secondaryBtn} onClick={() => onAction({ kind: "season", fresh: !run })}>
                {run ? t("Next race") : t("Start a season")}
              </button>
              {run && (
                <button className={secondaryBtn} onClick={() => onAction({ kind: "season", fresh: true })}>
                  {t("Restart")}
                </button>
              )}
            </div>
          </div>

          {/* the calendar: twelve rounds, each its own circuit once a season is drawn */}
          <ol className="grid grid-cols-4 gap-x-3 gap-y-5 sm:grid-cols-6" aria-label={t("Season calendar")}>
            {Array.from({ length: SEASON_ROUNDS }, (_, i) => {
              const id = run?.order[i] ?? POOL[i];
              const r = run?.results[i];
              const current = !!run && i === run.results.length;
              const tone = r === "W" ? "text-paint" : r === "L" ? "text-steel/40" : current ? "text-ink" : "text-[#3a3f49]";
              return (
                <li key={i} className="in-view flex flex-col items-center" style={d(i * 40)}>
                  <div className={`aspect-square w-full max-w-[84px] ${tone}`}>
                    <CircuitOutline track={id} className="h-full w-full" />
                  </div>
                  <span className={`num mt-1.5 text-[12px] font-semibold ${current ? "text-ink" : "text-steel"}`}>
                    R{i + 1}
                    {r ? ` ${r === "W" ? t("Pole") : "P2"}` : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* free practice */}
      <section aria-labelledby="practice-h" className="border-t border-line">
        <div className="mx-auto max-w-[1240px] px-4 pt-12 md:px-8 lg:pt-16">
          <h2 id="practice-h" className="wide text-[34px] leading-none text-paint">
            {t("Free Practice")}
          </h2>
          <p className="mt-3 text-[15px] text-steel">
            {t("Any circuit, unlimited laps, the perfect line on demand.")}{" "}
            <a href="/circuits" className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint">
              {t("Circuit guides")}
            </a>
          </p>
        </div>
        <ul className="mx-auto flex max-w-[1240px] snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-6 pb-12 [scrollbar-color:#2b2f37_transparent] [scrollbar-width:thin] md:px-8 lg:pb-16">
          {CATALOG.filter((c) => OUTLINES[c.id] && c.id !== "kestrel").map((t2, i) => {
            const to = OUTLINES[t2.id];
            return (
              <li key={t2.id} className="in-view shrink-0 snap-start" style={d(i * 35)}>
                <button onClick={() => onAction({ kind: "practice-track", trackId: t2.id })} className="track-tile flex w-[176px] flex-col border border-line bg-board/70 p-3 text-left">
                  <svg viewBox="0 0 1000 1000" className="aspect-square w-full" aria-hidden="true">
                    <path d={to.outline} fill="none" stroke="#2b2f37" strokeWidth={46} strokeLinejoin="round" />
                    <path className="tile-lap" pathLength={1} d={to.outline} fill="none" stroke="#f2f2ee" strokeWidth={22} strokeLinejoin="round" />
                  </svg>
                  <span className="wide mt-3 truncate text-[15px] leading-tight text-paint">{t2.name}</span>
                  <span className="mt-0.5 text-[13px] text-steel">
                    {t(t2.country)}, {(to.lengthM / 1000).toFixed(1)} km
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>


      {/* record */}
      <section aria-label={t("Your record")} className="border-t border-line">
        <p className="mx-auto flex max-w-[1240px] flex-wrap items-baseline gap-x-6 gap-y-2 px-4 py-6 text-[13px] text-steel md:px-8">
          {stats.played === 0 ? (
            <span>{t("Win a medal in the Daily Quali to start your record.")}</span>
          ) : (
            <>
              <span>
                <Roll text={String(stats.played)} className="wide mr-1.5 text-[15px] text-paint" />
                {stats.played === 1 ? t("daily played") : t("dailies played")}
              </span>
              <span>
                <Roll text={String(stats.medalDays)} className="wide mr-1.5 text-[15px] text-paint" />
                {stats.medalDays === 1 ? t("medal") : t("medals")}
              </span>
              <span>
                <Roll text={String(stats.poles)} className="wide mr-1.5 text-[15px] text-purple" />
                {stats.poles === 1 ? t("pole") : t("poles")}
              </span>
              <span>
                <Roll text={String(stats.streak)} className="wide mr-1.5 text-[15px] text-ink" />
                {t("day medal streak, best {n}", { n: stats.bestStreak })}
              </span>
            </>
          )}
          <button className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" onClick={() => onAction({ kind: "stats" })}>
            {t("See your record")}
          </button>
          <button className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" onClick={() => onAction({ kind: "mini", game: "archive" })}>
            {t("Past dailies")}
          </button>
        </p>
      </section>

      <AdBand />

      {/* what Lapdle is, in plain words: for new visitors and for search engines */}
      <section aria-labelledby="about-h" className="border-t border-line">
        {/* one column, the same width and edge as the About Daily Quali text below it */}
        <div className="mx-auto max-w-[68ch] px-4 pt-12 md:px-8 lg:pt-16">
          <h2 id="about-h" className="wide text-[clamp(24px,3.4vw,34px)] leading-none text-paint">
            {t("The daily racing line challenge")}
          </h2>
          <div className="mt-4 space-y-3 text-[16px] leading-relaxed text-paint/85">
            <p>
              {t("Lapdle is a free daily puzzle for anyone who loves a good racing line. Every day there is one real circuit to master. Choose how you take each corner (early apex, classic or late), then watch your car drive that line with real physics and see, corner by corner, where the time went.")}
            </p>
            <p>
              {t("You have six laps to earn a medal and close in on the perfect lap, and a new circuit arrives every day. Between laps, name a circuit from a few corners, call higher or lower on circuit facts, run a pit stop or test your start against the lights. It plays in your browser, with no account and no download.")}{" "}
              <a href={withLang("/how-to-play")} className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint">
                {t("How to play every game")}
              </a>
              {" · "}
              <a href="/learn" className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint">
                {t("Learn the racing line")}
              </a>
              {" · "}
              <a href="/corners" className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint">
                {t("Famous corners")}
              </a>
              .
            </p>
          </div>
        </div>
      </section>

      <GameAbout id="quali" />
      <Garland />
      <Footer onAction={onAction} />
    </div>
  );
}
