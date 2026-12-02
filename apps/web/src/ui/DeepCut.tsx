import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n";
import { HowToPlay, modalOpen } from "./HowToPlay";
import { AdBelow } from "./Ads";
import { GameAbout } from "../content/GameAbout";
import { FinishCard } from "./FinishCard";
import { NextToday } from "./NextToday";
import { gameFinished, gameStarted } from "../games/events";
import DATA from "../game/deepcut.json";
import { dailyNumber, dateKey } from "../modes/daily";
import { load, save } from "../modes/circuits";
import { deepCutAnswer } from "../online";
import {
  type DeepCutData,
  type DeepGrade,
  type DeepRound,
  ROUNDS,
  SECONDS,
  answerShare,
  dailyQuestions,
  deepDone,
  deepGrade,
  deepRounds,
  deepScore,
  deepShare,
  deepStats,
  deepVerdict,
  recordDeepRound,
  roundPoints,
  settleDeepRound,
  suggest,
} from "../modes/deepcut";
import { primaryBtn } from "./styles";
import { shareLink } from "../shareLink";

const data = DATA as unknown as DeepCutData;
const GRADE_BG: Record<DeepGrade, string> = { purple: "bg-purple", green: "bg-green", yellow: "bg-yellow", red: "bg-kerb", miss: "bg-graphite" };
const GRADE_TEXT: Record<DeepGrade, string> = { purple: "text-purple", green: "text-green", yellow: "text-yellow", red: "text-kerb", miss: "text-steel" };
const pct = (share: number) => (share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`);

// a question left open (the page closed or reloaded with the clock running) counts as timed out, so it can't be looked up
const OPEN_KEY = "apex.deepcut.open";
const openRound = () => load<{ day: string; round: number } | null>(OPEN_KEY, null);

/** A number that counts up to its target (straight to it with reduced motion). */
function useCountUp(target: number, ms = 1200, delay = 0) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setV(target);
    let raf = 0;
    const start = performance.now() + delay;
    const a = from.current;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      const x = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = x;
      setV(Math.round(x));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

/** The 25-second clock as a ring that empties; it pulses red for the last five. */
function TimerRing({ left }: { left: number }) {
  const R = 24;
  const C = 2 * Math.PI * R;
  const hurry = left < 6;
  return (
    <svg viewBox="0 0 60 60" className={`h-14 w-14 shrink-0 ${hurry ? "dc-ring-hurry" : ""}`} role="timer" aria-label={t("{s} seconds left", { s: Math.ceil(left) })}>
      <circle cx={30} cy={30} r={R} fill="none" stroke="var(--color-asphalt)" strokeWidth={5} />
      <circle cx={30} cy={30} r={R} fill="none" stroke={hurry ? "var(--color-kerb)" : "var(--color-ink)"} strokeWidth={5} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - left / SECONDS)} transform="rotate(-90 30 30)" />
      <text x={30} y={36} textAnchor="middle" className="wide num" fontSize={18} fill={hurry ? "var(--color-kerb)" : "var(--color-paint)"}>
        {Math.ceil(left)}
      </text>
    </svg>
  );
}

/** The bands of the climb, bottom to top, with the points where each starts (the grade boundaries). */
const TIERS: { from: number; label: string; color: string }[] = [
  { from: 0, label: "Backmarker", color: "var(--color-kerb)" },
  { from: 30, label: "Midfield", color: "var(--color-yellow)" },
  { from: 55, label: "Points", color: "var(--color-green)" },
  { from: 80, label: "Podium", color: "var(--color-purple)" },
];
const GRADE_VAR: Record<DeepGrade, string> = { purple: "var(--color-purple)", green: "var(--color-green)", yellow: "var(--color-yellow)", red: "var(--color-kerb)", miss: "var(--color-kerb)" };

/**
 * The climb: the answer's tag starts at the back of the field and drives up the classification to its score, past the
 * bands (backmarker, midfield, points, podium) to pole at 100. A wrong answer stays on the grid and shakes: DNF.
 */
function Climb({ round }: { round: DeepRound }) {
  const [go, setGo] = useState(false);
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const a = window.setTimeout(() => setGo(true), 80);
    const b = window.setTimeout(() => setLanded(true), 1800);
    return () => (window.clearTimeout(a), window.clearTimeout(b));
  }, []);
  const g = deepGrade(round);
  const shown = useCountUp(round.points, 1700, 80);
  const at = go && round.right ? round.points : 0;
  // the tag sits inside the column: its bottom edge runs from 0 to (100% - its height)
  const pos = `calc(${at / 100} * (100% - 44px))`;
  return (
    <div className="relative h-[230px] overflow-hidden border border-line bg-night md:h-[300px]" aria-hidden="true">
      {TIERS.map((tier, i) => {
        const to = TIERS[i + 1]?.from ?? 100;
        return (
          <div key={tier.label} className="absolute inset-x-0" style={{ bottom: `${tier.from}%`, height: `${to - tier.from}%`, background: `linear-gradient(90deg, transparent, color-mix(in srgb, ${tier.color} 9%, transparent))` }}>
            <div className="absolute inset-x-0 bottom-0 border-b border-dashed" style={{ borderColor: `color-mix(in srgb, ${tier.color} 45%, transparent)` }} />
            <span className="caption absolute right-2 bottom-1 !text-[10px] tracking-[0.12em] uppercase" style={{ color: tier.color }}>
              {t(tier.label)}
              {tier.from > 0 && <span className="hidden md:inline"> · {tier.from}</span>}
            </span>
          </div>
        );
      })}
      <span className="caption absolute top-1 right-2 !text-[10px] tracking-[0.12em] text-paint uppercase">
        {t("Pole")}
        <span className="hidden md:inline"> · 100</span>
      </span>
      {/* the grid down the left: P20 at the back, P1 at the top */}
      {[20, 15, 10, 5, 1].map((p) => (
        <span key={p} className="num absolute left-1.5 text-[10px] text-steel/60" style={{ bottom: `calc(${(20 - p) / 19} * (100% - 14px))` }}>
          P{p}
        </span>
      ))}
      <div className="dc-trail absolute bottom-0 left-[38px] w-[3px]" style={{ height: pos, background: `linear-gradient(0deg, transparent, ${GRADE_VAR[g]})` }} />
      <div className="dc-chip absolute left-[30px] right-[78px] md:right-[96px]" style={{ bottom: pos }}>
        <div className={`flex h-11 items-center gap-2 border border-line bg-graphite pr-2 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.8)] ${landed ? (round.right ? "dc-landed" : "dc-dnf") : ""}`}>
          <span className="h-full w-1.5 shrink-0" style={{ background: GRADE_VAR[g] }} />
          <span className="wide min-w-0 flex-1 truncate text-[13px] text-paint md:text-[15px]">{round.answer ?? t("No answer")}</span>
          <span className="wide num shrink-0 text-[15px] md:text-[17px]" style={{ color: GRADE_VAR[g] }}>
            {round.right ? `+${shown}` : "DNF"}
          </span>
        </div>
      </div>
    </div>
  );
}

/** One line of the day's sheet: the answer, and a bar that fills as its points count up. */
function SheetRow({ round, n, delay }: { round: DeepRound; n: number; delay: number }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setGo(true), delay);
    return () => window.clearTimeout(id);
  }, [delay]);
  const v = useCountUp(round.points, 1100, delay);
  const g = deepGrade(round);
  return (
    <li className={`relative flex h-11 items-center gap-3 overflow-hidden px-3 ${round.right ? "bg-graphite" : "bg-kerb/25"}`}>
      {round.right && <span className="dc-bar absolute inset-y-0 left-0 opacity-30" style={{ width: go ? `${round.points}%` : "0%", background: GRADE_VAR[g] }} />}
      <span className="num relative text-[12px] text-steel">Q{n}</span>
      <span className="wide relative min-w-0 flex-1 truncate text-[15px] text-paint">{round.answer ?? t("Time's up")}</span>
      <span className="wide num relative text-[17px]" style={{ color: round.right ? GRADE_VAR[g] : "var(--color-kerb)" }}>
        {round.right ? v : "×"}
      </span>
    </li>
  );
}

/** The day's five answers, Pointless style: bars fill one after another, then the total. */
function Sheet({ rounds }: { rounds: DeepRound[] }) {
  const total = useCountUp(deepScore(rounds), 1400, 300 * ROUNDS);
  return (
    <section className="dc-in mt-6">
      <div className="flex items-end justify-between border-b border-line pb-2">
        <p className="caption">{t("Today's answers")}</p>
        <p className="wide num text-[34px] leading-none text-paint">
          {total}
          <span className="text-[16px] text-steel">/{ROUNDS * 100}</span>
        </p>
      </div>
      <ol className="mt-2 grid gap-1">
        {rounds.map((r, i) => (
          <SheetRow key={i} round={r} n={i + 1} delay={300 * i} />
        ))}
      </ol>
    </section>
  );
}

/**
 * Backmarker (first called Deep cut): five F1 questions a day, 25 seconds each. Type a name, pick it from the list; a right answer scores more
 * the fewer players gave it.
 */
export function DeepCut() {
  const today = useMemo(() => dailyQuestions(data.questions.length), []);
  const [rounds, setRounds] = useState<DeepRound[]>(() => {
    const o = openRound();
    const played = deepRounds();
    if (o && o.day === dateKey() && o.round === played.length) {
      save(OPEN_KEY, null);
      return recordDeepRound({ answer: null, right: false, points: 0, share: 0 });
    }
    return played;
  });
  const done = deepDone(rounds);
  const [phase, setPhase] = useState<"ready" | "asking" | "revealed">(done ? "revealed" : "ready");
  const index = Math.min(phase === "revealed" ? rounds.length - 1 : rounds.length, ROUNDS - 1);
  const q = data.questions[today[index]];
  const pool = data.pools[q.pool];
  const [query, setQuery] = useState("");
  const [left, setLeft] = useState(SECONDS);
  const [finish, setFinish] = useState(false);
  const started = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = suggest(pool, query);

  const ask = () => {
    if (done || modalOpen()) return;
    gameStarted("backmarker", "daily");
    save(OPEN_KEY, { day: dateKey(), round: rounds.length });
    started.current = performance.now();
    setQuery("");
    setLeft(SECONDS);
    setPhase("asking");
  };

  const answer = (pick: number | null) => {
    if (phase !== "asking") return;
    const hit = pick === null ? undefined : q.answers.find(([i]) => i === pick);
    const name = pick === null ? null : pool[pick];
    const share = hit ? answerShare(hit[1]) : 0;
    const round: DeepRound = { answer: name, right: !!hit, points: hit ? roundPoints(share) : 0, share };
    const next = recordDeepRound(round);
    save(OPEN_KEY, null);
    setRounds(next);
    setPhase("revealed");
    if (hit && name) {
      const day = dateKey();
      void deepCutAnswer(day, index, name).then((c) => {
        if (!c?.total) return; // the first answer of the day: the estimate stands
        const s = answerShare(hit[1], c.same, c.total);
        setRounds(settleDeepRound(index, { ...round, share: s, points: roundPoints(s), top: c.top }, day));
      });
    }
    if (deepDone(next)) {
      gameFinished("backmarker", "daily", { score: band(deepScore(next)) });
      window.setTimeout(() => setFinish(true), 4200); // after the climb and the day's sheet have played
    }
  };

  // the clock
  useEffect(() => {
    if (phase !== "asking") return;
    input.current?.focus();
    const id = window.setInterval(() => {
      const s = SECONDS - (performance.now() - started.current) / 1000;
      setLeft(Math.max(0, s));
      if (s <= 0) answer(null);
    }, 100);
    return () => window.clearInterval(id);
  });

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.defaultPrevented || finish || modalOpen() || phase === "asking" || e.key !== "Enter") return;
      if (phase === "ready" || (phase === "revealed" && !done)) ask();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const score = deepScore(rounds);
  const st = deepStats();
  const last = phase === "revealed" ? rounds[index] : null;
  // after the answer: a few of the rarest right answers, to learn from
  const rare = last ? [...q.answers].sort((a, b) => a[1] - b[1]).filter(([i]) => pool[i] !== last.answer).slice(0, 3).map(([i]) => pool[i]) : [];
  const common = last ? pool[[...q.answers].sort((a, b) => b[1] - a[1])[0][0]] : null;
  const scoreShown = useCountUp(score, 1700, 80); // in step with the climb

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[820px] px-4 pt-4 pb-12 md:px-8 md:pt-6 lg:pt-10">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="wide text-[clamp(26px,6vw,52px)] leading-none text-paint">{t("Backmarker")}</h1>
              <HowToPlay game="backmarker" />
            </div>
            <p className="mt-1.5 text-[14px] text-steel md:mt-2 md:text-[15px]">{t("Any right answer scores. The rarer it is, the more.")}</p>
          </div>
          <p className="shrink-0 text-right">
            <span className="wide num block text-[22px] leading-none text-paint md:text-[26px]">
              {scoreShown}
              <span className="text-steel">/{ROUNDS * 100}</span>
            </span>
            <span className="caption mt-1 block">{t("Question {n}/{total}", { n: Math.min(index + 1, ROUNDS), total: ROUNDS })}</span>
          </p>
        </div>

        <ol className="mt-3 flex gap-1" aria-label={t("{n} of {total} questions played", { n: rounds.length, total: ROUNDS })}>
          {Array.from({ length: ROUNDS }, (_, i) => (
            <li key={i} className={`h-2 flex-1 transition-colors duration-500 ${i < rounds.length ? GRADE_BG[deepGrade(rounds[i])] : i === rounds.length ? "bg-ink/50" : "bg-asphalt"}`} />
          ))}
        </ol>

        {phase === "ready" ? (
          <div key="ready" className="dc-stage dc-in mt-6 border border-line p-5 md:p-8">
            <p className="caption relative">{rounds.length ? t("Question {n} of {total}", { n: rounds.length + 1, total: ROUNDS }) : t("Five questions, {s} seconds each", { s: SECONDS })}</p>
            <p className="wide relative mt-3 text-[clamp(22px,5vw,34px)] leading-tight text-paint">{t("Everyone says Hamilton.")}</p>
            <p className="relative mt-2 text-[16px] text-steel md:text-[17px]">{t("Type a name and pick it from the list. One answer per question: think of one the others won't.")}</p>
            <div className="relative mt-5 flex flex-wrap gap-1.5" aria-hidden="true">
              {TIERS.map((tier) => (
                <span key={tier.label} className="caption border px-2 py-1 !text-[10px] tracking-[0.12em] uppercase" style={{ color: tier.color, borderColor: `color-mix(in srgb, ${tier.color} 40%, transparent)` }}>
                  {t(tier.label)}
                </span>
              ))}
              <span className="caption border border-paint/40 px-2 py-1 !text-[10px] tracking-[0.12em] text-paint uppercase">{t("Pole")}</span>
            </div>
            <button className={`${primaryBtn} relative mt-6 w-full`} onClick={ask}>
              {rounds.length ? t("Next question") : t("Start the clock")}
            </button>
          </div>
        ) : (
          <div key={`q${index}`} className={`dc-stage mt-5 border border-line p-4 md:p-6 ${phase === "asking" && left < 6 ? "dc-hurry" : ""}`}>
            <div className="relative flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <p className="caption text-ink">{t("Question {n} of {total}", { n: index + 1, total: ROUNDS })}</p>
                <p className="dc-in wide mt-1.5 text-[clamp(22px,5.2vw,36px)] leading-tight text-paint">{t(q.text)}</p>
              </div>
              {phase === "asking" && <TimerRing left={left} />}
            </div>
            {phase === "asking" ? (
              <div className="relative mt-4">
                <input
                  ref={input}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault(); // the same Enter must not also start the next question
                    if (hits.length) answer(hits[0]);
                  }}
                  placeholder={t(q.pool === "driver" ? "Type a driver" : q.pool === "team" ? "Type a team" : "Type a circuit")}
                  aria-label={t("Your answer")}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="h-13 w-full border border-line bg-night px-4 text-[18px] text-paint outline-none transition-colors focus:border-ink"
                />
                <ul className="divide-y divide-line border border-line border-t-0 bg-night empty:hidden">
                  {hits.map((i, k) => (
                    <li key={i} className="dc-in" style={{ animationDelay: `${k * 35}ms` }}>
                      <button className="flex w-full items-center justify-between px-4 py-3 text-left text-[16px] text-paint hover:bg-graphite focus:bg-graphite" onClick={() => answer(i)}>
                        {pool[i]}
                        {k === 0 && <span className="caption hidden !text-[10px] md:inline">Enter</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              last && (
                <div className="relative mt-4 grid gap-4 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                  <Climb key={`${index}-${last.answer}`} round={last} />
                  <div className="dc-in" style={{ animationDelay: "500ms" }}>
                    <p className={`wide text-[22px] leading-tight ${GRADE_TEXT[deepGrade(last)]}`}>
                      {last.answer === null ? t("Time's up") : last.right ? t(TIER_LINE[deepGrade(last)]) : t("{name}: not right", { name: last.answer })}
                    </p>
                    {last.right && (
                      <p className="mt-1 text-[14px] text-steel">
                        {last.top !== undefined ? t("{pct} of players gave this answer.", { pct: pct(last.share) }) : t("About {pct} of players give this answer.", { pct: pct(last.share) })}
                      </p>
                    )}
                    <p className="caption mt-4">{t("Most common")}</p>
                    <p className="text-[15px] text-paint">{last.top ?? common}</p>
                    {rare.length > 0 && (
                      <>
                        <p className="caption mt-3">{t("Rare answers you could have said")}</p>
                        <p className="text-[15px] text-paint">{rare.join(", ")}</p>
                      </>
                    )}
                    {done ? (
                      <div className="mt-5 flex flex-wrap gap-2">
                        <button className={primaryBtn} onClick={() => setFinish(true)}>
                          {t("See result")}
                        </button>
                        <NextToday />
                      </div>
                    ) : (
                      <button className={`${primaryBtn} mt-5 w-full`} onClick={ask}>
                        {t("Question {n} of {total}", { n: rounds.length + 1, total: ROUNDS })}
                      </button>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {done && <Sheet rounds={rounds} />}
      </div>

      <GameAbout id="backmarker" />
      <AdBelow />

      {finish && done && (
        <FinishCard
          game="backmarker"
          eyebrow={t("Backmarker #{n}", { n: dailyNumber() })}
          title={deepVerdict(score)}
          tone={score >= 300 ? "win" : score >= 180 ? "neutral" : "loss"}
          value={String(score)}
          valueLabel={t("of {n} points", { n: ROUNDS * 100 })}
          message={rounds.map((r) => (r.right ? r.answer : "-")).join(", ")}
          stats={[
            [t("Played"), String(st.played)],
            [t("Average"), st.average !== null ? String(Math.round(st.average)) : "-"],
            [t("Best"), st.best !== null ? String(st.best) : "-"],
          ]}
          shareText={deepShare(rounds, shareLink("/backmarker", "share-backmarker"))}
          daily="set of questions"
          onClose={() => setFinish(false)}
        />
      )}
    </div>
  );
}

const TIER_LINE: Record<DeepGrade, string> = { purple: "Podium. Hardly anyone said that.", green: "In the points: a good rare answer.", yellow: "Midfield: plenty said it too.", red: "Stuck in the pack: everyone said it.", miss: "" };
const band = (s: number) => (s >= 400 ? "400-500" : s >= 300 ? "300-399" : s >= 200 ? "200-299" : s >= 100 ? "100-199" : "0-99");
