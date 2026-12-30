import { useEffect, useMemo, useRef, useState } from "react";
import { t, tn } from "../i18n";
import { GameTop, ModeSwitch } from "./GameTop";
import { modalOpen } from "./HowToPlay";
import { AdBelow } from "./Ads";
import { GameAbout } from "../content/GameAbout";
import { FinishCard } from "./FinishCard";
import { gameFinished, gameStarted, shared } from "../games/events";
import type { CircuitFacts } from "../modes/circuits";
import {
  DAILY_CALLS,
  type Round,
  dailyCalls,
  dailyDone,
  dailyRounds,
  dailyScore,
  dailyShare,
  dailyStats,
  firstRound,
  isRight,
  loadHigherLower,
  nextRound,
  recordDailyCall,
  recordRun,
  value,
} from "../modes/higherLower";
import { dailyNumber } from "../modes/daily";
import { CircuitOutline } from "./Hub";
import { Roll } from "./Roll";
import { Down, Share, Up } from "./icons";
import { primaryBtn, secondaryBtn } from "./styles";
import { shareLink } from "../shareLink";

type Phase = "ask" | "right" | "wrong";

/** one circuit, half the board: its outline, and the number to beat or to guess */
function Half({ c, label, shown, tone, roll }: { c: CircuitFacts; label: string; shown: string | null; tone?: "right" | "wrong"; roll?: boolean }) {
  return (
    <div
      className={`hl-card flex min-h-0 min-w-0 items-center gap-4 px-4 lg:flex-col lg:justify-center lg:gap-6 lg:px-8 lg:text-center ${tone === "right" ? "bg-green text-night" : tone === "wrong" ? "bg-kerb text-night" : roll ? "bg-graphite text-paint" : "bg-board text-paint"} ${tone ? "**:[text-shadow:none]!" : ""}`}
    >
      <CircuitOutline track={c.id} className="aspect-square h-[min(82%,38vw)] shrink-0 lg:h-[min(52%,360px)]" />
      <div className="min-w-0">
        <p className="wide text-[18px] leading-tight lg:text-[clamp(24px,2.4vw,34px)]">{c.name}</p>
        <p className={`mt-3 text-[14px] lg:mt-4 ${tone ? "" : "text-paint/75"}`}>{label}</p>
        <p className="wide mt-0.5 h-[38px] text-[30px] leading-none whitespace-nowrap lg:h-[60px] lg:text-[52px]">
          {shown === null ? <span className="text-ink">?</span> : roll ? <Roll text={shown} /> : <span className="num">{shown}</span>}
        </p>
      </div>
    </div>
  );
}

/** The board both modes play on: two circuits filling the screen, the question and the two calls under them. */
function Board({ round, phase, onCall, sub, score, marks, over, children, note }: { round: Round; phase: Phase; onCall: (higher: boolean) => void; sub: React.ReactNode; score: React.ReactNode; marks?: React.ReactNode; over?: React.ReactNode; children?: React.ReactNode; note: string }) {
  const { stat, left, right } = round;
  const callBtn = "wide flex h-14 [@media(max-height:460px)]:h-11 items-center justify-center gap-2 bg-ink text-[17px] text-night transition-[transform,opacity] duration-75 [text-shadow:none]! active:translate-y-px disabled:opacity-35";
  return (
    <>
      <section className="flex h-[calc(100%-36px)] min-h-[520px] flex-col lg:max-h-[860px] [@media(max-height:460px)]:min-h-[290px]">
        <div className="bg-board pb-3">
          <GameTop game="higher-lower" title={t("Higher or lower")} sub={<span className="mt-2.5 block">{sub}</span>}>
            {score}
          </GameTop>
          {marks && <div className="px-4 pt-3 lg:px-6 [@media(max-height:460px)]:hidden">{marks}</div>}
        </div>
        {children ?? (
          <>
            <div
              key={`${left.id}-${right.id}-${stat.key}`}
              className="hl-deal grid min-h-0 flex-1 grid-rows-2 overflow-hidden lg:grid-cols-2 lg:grid-rows-1 [@media(max-height:460px)]:grid-cols-2 [@media(max-height:460px)]:grid-rows-1"
            >
              <Half c={left} label={stat.label} shown={stat.format(value(left, stat.key)!)} />
              <Half c={right} label={stat.label} shown={phase === "ask" ? null : stat.format(value(right, stat.key)!)} tone={phase === "ask" ? undefined : phase} roll />
            </div>
            <div className="bg-night px-3 pt-3 pb-3 lg:pt-4 lg:pb-5">
              {over ?? (
                <>
              <p className="grid min-h-[44px] [@media(max-height:460px)]:min-h-0 place-items-center text-center text-[16px] leading-snug text-balance text-paint lg:min-h-[28px] lg:text-[18px]" aria-live="polite">
                {phase === "ask" ? stat.ask(left.name, right.name) : phase === "right" ? t("Right.") : t("Wrong call.")}
              </p>
              <div className="mx-auto mt-2 grid max-w-[720px] grid-cols-2 gap-2 lg:mt-3">
                <button className={callBtn} disabled={phase !== "ask"} onClick={() => onCall(true)}>
                  <Up /> {stat.up}
                </button>
                <button className={callBtn} disabled={phase !== "ask"} onClick={() => onCall(false)}>
                  <Down /> {stat.down}
                </button>
              </div>
                </>
              )}
            </div>
          </>
        )}
      </section>
      <p className="bg-board px-4 py-4 text-center text-[14px] leading-snug text-steel">
        {note} {t("Pole laps are the real 2025 qualifying times.")}
        <span className="hidden [@media(hover:hover)]:inline"> {t("Arrow keys work too.")}</span>
      </p>
    </>
  );
}

/**
 * Higher or lower on real circuit facts: lap length, corners, the year of the
 * first Grand Prix, race laps, the 2025 pole lap. Get it right and the
 * revealed circuit becomes the one to beat; one wrong call ends the run.
 */
function Endless({ onPlayDaily, modeSwitch }: { onPlayDaily: () => void; modeSwitch: React.ReactNode }) {
  const [round, setRound] = useState<Round>(() => firstRound());
  const [phase, setPhase] = useState<Phase>("ask");
  const [streak, setStreak] = useState(0);
  const [rec, setRec] = useState(loadHigherLower);
  const [newBest, setNewBest] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  const [finish, setFinish] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const call = (higher: boolean) => {
    if (phase !== "ask") return;
    gameStarted("higher-lower", "endless");
    if (isRight(round, higher)) {
      setPhase("right");
      setStreak((s) => s + 1);
      timer.current = window.setTimeout(() => {
        setRound((r) => nextRound(r.right, Math.random, r.stat.key));
        setPhase("ask");
      }, 1300);
    } else {
      setPhase("wrong");
      setNewBest(streak > rec.best);
      setRec(recordRun(streak));
      gameFinished("higher-lower", "endless", { streak });
      // the card follows once the right answer has been on screen for a moment
      timer.current = window.setTimeout(() => setFinish(true), 1400);
    }
  };

  const again = () => {
    clearTimeout(timer.current);
    setFinish(false);
    setRound(firstRound());
    setStreak(0);
    setNewBest(false);
    setPhase("ask");
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (modalOpen()) return; // a how-to or finish card has the keys
      if (e.key === "ArrowUp") call(true);
      else if (e.key === "ArrowDown") call(false);
      else if (e.key === "Enter" && phase === "wrong" && !finish) again();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const runShare = () => t("Lapdle Higher or lower: {n} in a row on real circuit facts (best {best}). {link}", { n: streak, best: rec.best, link: shareLink("/higher-lower", "share-higher-lower") });
  const share = async () => {
    shared("higher-lower");
    const text = runShare();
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

  return (
    <div className="h-full overflow-y-auto">
      <Board
        round={round}
        phase={phase}
        onCall={call}
        sub={modeSwitch}
        score={
          <dl className="flex gap-4 text-right">
            <div>
              <dt className="text-[12px] text-steel">{t("Streak")}</dt>
              <dd className="wide num text-[20px] leading-tight text-paint">
                <Roll text={String(streak)} />
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-steel">{t("Best")}</dt>
              <dd className="wide num text-[20px] leading-tight text-paint">{Math.max(rec.best, streak)}</dd>
            </div>
          </dl>
        }
        over={
          phase === "wrong" ? (
        <div className="rise flex min-h-[108px] flex-col items-center justify-center text-center">
          <p className="wide text-[20px] text-paint">{newBest ? t("New best: {n} in a row.", { n: streak }) : t("{n} in a row.", { n: streak })}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {streak > 0 && (
              <button className={secondaryBtn} onClick={share}>
                <Share className="h-4 w-4" /> {copied ? t("Copied") : t("Share")}
              </button>
            )}
            <button className={primaryBtn} onClick={again}>
              {t("Go again")}
            </button>
            <button className={secondaryBtn} onClick={onPlayDaily}>
              {t("Daily Quali")}
            </button>
          </div>
        </div>
          ) : undefined
        }
        note={t("Real facts about the circuits. Call the next one right and keep going; one miss ends the run.")}
      />
      {finish && phase === "wrong" && (
        <FinishCard
          game="higher-lower"
          eyebrow={t("Higher or lower")}
          title={newBest ? t("New best run!") : t("Run over")}
          tone={newBest ? "win" : "loss"}
          value={String(streak)}
          valueLabel={streak === 1 ? t("right call") : t("right calls in a row")}
          message={newBest ? t("Your longest run yet.") : streak === 0 ? t("Missed the first one. The next run starts fresh.") : t("Your best run is {n}.", { n: rec.best })}
          stats={[
            [t("This run"), String(streak)],
            [t("Best"), String(rec.best)],
            [t("Runs"), String(rec.runs)],
          ]}
          shareText={runShare()}
          again={{ label: t("Play again"), onClick: again }}
          onClose={() => setFinish(false)}
        />
      )}
      <GameAbout id="higher-lower" />
      <AdBelow />
    </div>
  );
}

type Mode = "daily" | "endless";

/**
 * Higher or lower comes in two modes: the daily ten (the same calls for
 * everyone, scored out of ten, part of today's set) and the endless run.
 * It opens on the daily until today's ten are done.
 */
export function HigherLower({ onPlayDaily }: { onPlayDaily: () => void }) {
  const [mode, setMode] = useState<Mode>(() => (dailyDone(dailyCalls()) ? "endless" : "daily"));
  const modeSwitch = <ModeSwitch mode={mode} free="endless" freeLabel={t("Endless")} onChange={setMode} />;
  return mode === "daily" ? (
    <Daily key="daily" modeSwitch={modeSwitch} onEndless={() => setMode("endless")} />
  ) : (
    <Endless key="endless" onPlayDaily={onPlayDaily} modeSwitch={modeSwitch} />
  );
}

const verdict = (score: number) => t(score === DAILY_CALLS ? "Perfect ten!" : score >= 8 ? "Sharp calls" : score >= 5 ? "Solid day" : "Tough set");

/** Today's ten: every call is played, a miss costs a point. */
function Daily({ modeSwitch, onEndless }: { modeSwitch: React.ReactNode; onEndless: () => void }) {
  const rounds = useMemo(() => dailyRounds(), []);
  const [calls, setCalls] = useState<boolean[]>(() => dailyCalls());
  const [phase, setPhase] = useState<Phase>("ask");
  const [finish, setFinish] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const done = dailyDone(calls);
  // while a call is being revealed, keep showing that round
  const shownIndex = phase === "ask" ? Math.min(calls.length, DAILY_CALLS - 1) : calls.length - 1;
  const round = rounds[shownIndex];
  const score = dailyScore(calls);

  const call = (higher: boolean) => {
    if (phase !== "ask" || done || modalOpen()) return;
    gameStarted("higher-lower", "daily");
    const right = isRight(round, higher);
    const next = recordDailyCall(right);
    setCalls(next);
    setPhase(right ? "right" : "wrong");
    timer.current = window.setTimeout(() => {
      setPhase("ask");
      if (dailyDone(next)) {
        gameFinished("higher-lower", "daily", { score: dailyScore(next) });
        setFinish(true);
      }
    }, 1300);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp") call(true);
      else if (e.key === "ArrowDown") call(false);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const st = dailyStats();
  const squares = (
    <ol className="flex gap-1" aria-label={t("{n} of {total} calls made, {score} right", { n: calls.length, total: DAILY_CALLS, score })}>
      {Array.from({ length: DAILY_CALLS }, (_, i) => (
        <li
          key={i}
          className={`h-2 flex-1 ${i < calls.length ? (calls[i] ? "bg-green" : "bg-kerb") : i === calls.length && !done ? "bg-paint/40" : "bg-asphalt"}`}
        />
      ))}
    </ol>
  );

  return (
    <div className="h-full overflow-y-auto">
      <Board
        round={round}
        phase={phase}
        onCall={call}
        sub={modeSwitch}
        score={
          <p className="text-right">
            <span className="block text-[12px] text-steel">{t("Score")}</span>
            <span className="wide num text-[20px] leading-tight whitespace-nowrap text-paint">
              <Roll text={String(score)} />/{DAILY_CALLS}
            </span>
          </p>
        }
        marks={squares}
        note={t("Today's ten calls on real circuit facts, the same for everyone. A miss costs a point, not the round.")}
      >
        {done && phase === "ask" ? (
          <div className="rise grid flex-1 place-content-center justify-items-center bg-night px-4 text-center">
            <p className="wide num text-[clamp(64px,18vw,132px)] leading-none text-paint">
              {score}/{DAILY_CALLS}
            </p>
            <p className="mt-4 text-[17px] text-paint/85">
              {verdict(score)}. {t("New calls tomorrow.")}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-2">
              <button className={secondaryBtn} onClick={() => setFinish(true)}>
                {t("See result")}
              </button>
              <button className={primaryBtn} onClick={onEndless}>
                {t("Play endless")}
              </button>
            </div>
          </div>
        ) : undefined}
      </Board>
      {finish && done && (
        <FinishCard
          game="higher-lower"
          eyebrow={t("Higher or lower #{n}", { n: dailyNumber() })}
          title={verdict(score)}
          tone={score >= 8 ? "win" : score >= 5 ? "neutral" : "loss"}
          value={`${score}/${DAILY_CALLS}`}
          valueLabel={t("right calls")}
          message={score === DAILY_CALLS ? t("Every call right.") : tn(DAILY_CALLS - score, "{n} miss today.", "{n} misses today.")}
          stats={[
            [t("Played"), String(st.played)],
            [t("Average"), st.average !== null ? st.average.toFixed(1) : "-"],
            [t("Best"), st.best !== null ? `${st.best}/${DAILY_CALLS}` : "-"],
          ]}
          shareText={dailyShare(calls, shareLink("/higher-lower", "share-higher-lower"))}
          again={{ label: t("Play endless"), onClick: onEndless }}
          daily="daily ten"
          onClose={() => setFinish(false)}
        />
      )}
      <GameAbout id="higher-lower" />
      <AdBelow />
    </div>
  );
}
