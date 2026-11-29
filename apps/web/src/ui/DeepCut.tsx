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

/**
 * Deep cut: five F1 questions a day, 25 seconds each. Type a name, pick it from the list; a right answer scores more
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
    gameStarted("deep-cut", "daily");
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
      gameFinished("deep-cut", "daily", { score: band(deepScore(next)) });
      window.setTimeout(() => setFinish(true), 1800);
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

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[760px] px-4 pt-4 pb-12 md:px-8 md:pt-6 lg:pt-10">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="wide text-[clamp(26px,6vw,52px)] leading-none text-paint">{t("Deep cut")}</h1>
              <HowToPlay game="deep-cut" />
            </div>
            <p className="mt-1.5 text-[14px] text-steel md:mt-2 md:text-[15px]">{t("Any right answer scores. The rarer it is, the more.")}</p>
          </div>
          <p className="shrink-0 text-right">
            <span className="wide num block text-[22px] leading-none text-paint md:text-[26px]">
              {score}
              <span className="text-steel">/{ROUNDS * 100}</span>
            </span>
            <span className="caption mt-1 block">{t("Question {n}/{total}", { n: Math.min(index + 1, ROUNDS), total: ROUNDS })}</span>
          </p>
        </div>

        <ol className="mt-3 flex gap-1" aria-label={t("{n} of {total} questions played", { n: rounds.length, total: ROUNDS })}>
          {Array.from({ length: ROUNDS }, (_, i) => (
            <li key={i} className={`h-2 flex-1 ${i < rounds.length ? GRADE_BG[deepGrade(rounds[i])] : i === rounds.length ? "bg-paint/40" : "bg-asphalt"}`} />
          ))}
        </ol>

        {phase === "ready" ? (
          <div className="rise mt-8 border border-line bg-board/70 p-5 md:p-8">
            <p className="caption">{rounds.length ? t("Question {n} of {total}", { n: rounds.length + 1, total: ROUNDS }) : t("Five questions, {s} seconds each", { s: SECONDS })}</p>
            <p className="mt-2 text-[16px] text-paint md:text-[18px]">{t("Type a name and pick it from the list. One answer per question: think of one the others won't.")}</p>
            <button className={`${primaryBtn} mt-5 w-full`} onClick={ask}>
              {rounds.length ? t("Next question") : t("Start the clock")}
            </button>
          </div>
        ) : (
          <div className="mt-5">
            <p className="wide text-[clamp(24px,5.5vw,38px)] leading-tight text-paint">{t(q.text)}</p>
            {phase === "asking" ? (
              <>
                <div className="mt-3 h-1.5 bg-asphalt" role="timer" aria-label={t("{s} seconds left", { s: Math.ceil(left) })}>
                  <div className={`h-full ${left < 6 ? "bg-kerb" : "bg-paint"}`} style={{ width: `${(100 * left) / SECONDS}%` }} />
                </div>
                <p className={`num mt-1 text-right text-[13px] ${left < 6 ? "text-kerb" : "text-steel"}`}>{Math.ceil(left)} s</p>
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
                  className="mt-2 h-12 w-full border border-line bg-night px-3 text-[17px] text-paint outline-none focus:border-paint"
                />
                <ul className="mt-1 divide-y divide-line border border-line border-t-0 empty:hidden">
                  {hits.map((i) => (
                    <li key={i}>
                      <button className="w-full px-3 py-2.5 text-left text-[16px] text-paint hover:bg-board focus:bg-board" onClick={() => answer(i)}>
                        {pool[i]}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              last && (
                <div className="rise mt-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <p className={`wide text-[22px] leading-tight ${GRADE_TEXT[deepGrade(last)]}`}>
                      {last.answer === null ? t("Time's up") : last.right ? last.answer : t("{name}: not right", { name: last.answer })}
                    </p>
                    <p className="wide num text-[20px] text-paint">
                      +{last.points} <span className="text-[13px] text-steel">{t("pts")}</span>
                    </p>
                  </div>
                  {last.right && (
                    <p className="mt-1 text-[14px] text-steel">
                      {last.top !== undefined ? t("{pct} of players gave this answer.", { pct: pct(last.share) }) : t("About {pct} of players give this answer.", { pct: pct(last.share) })}
                    </p>
                  )}
                  <p className="mt-3 text-[14px] text-steel">
                    {t("Most common: {name}.", { name: last.top ?? common ?? "" })} {rare.length > 0 && t("Deep cuts: {names}.", { names: rare.join(", ") })}
                  </p>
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
              )
            )}
          </div>
        )}
      </div>

      <GameAbout id="deep-cut" />
      <AdBelow />

      {finish && done && (
        <FinishCard
          game="deep-cut"
          eyebrow={t("Deep cut #{n}", { n: dailyNumber() })}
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
          shareText={deepShare(rounds, shareLink("/deep-cut", "share-deep-cut"))}
          daily="set of questions"
          onClose={() => setFinish(false)}
        />
      )}
    </div>
  );
}

const band = (s: number) => (s >= 400 ? "400-500" : s >= 300 ? "300-399" : s >= 200 ? "200-299" : s >= 100 ? "100-199" : "0-99");
