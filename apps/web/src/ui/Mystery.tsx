import { type CSSProperties, useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { GameTop } from "./GameTop";
import { AdBelow } from "./Ads";
import { GameAbout } from "../content/GameAbout";
import { FinishCard } from "./FinishCard";
import { gameFinished, gameStarted, shared } from "../games/events";
import { OUTLINES } from "../game/outlines";
import { CIRCUITS, circuit } from "../modes/circuits";
import { dailyNumber, msToNextDay } from "../modes/daily";
import {
  type Dir,
  type Feedback,
  type Mark,
  MYSTERY_TRIES,
  REVEAL,
  isOver,
  isSolved,
  judge,
  loadMystery,
  mysteryAnswer,
  mysteryShare,
  mysteryStats,
  recordGuess,
  revealOffset,
} from "../modes/mystery";
import { Down, Share, Up } from "./icons";
import { primaryBtn, secondaryBtn } from "./styles";
import { shareLink } from "../shareLink";

const CELL: Record<Mark, string> = {
  hit: "bg-green text-night",
  near: "bg-yellow text-night",
  miss: "bg-graphite text-paint",
};

function Cell({ mark, dir, children, delay }: { mark: Mark; dir?: Dir; children: React.ReactNode; delay: number }) {
  return (
    <td className="p-0.5">
      <span className={`flip flex h-9 items-center justify-center gap-1 px-1 text-center text-[13px] lg:h-11 font-semibold ${CELL[mark]}`} style={{ animationDelay: `${delay}ms` }}>
        <span className="num">{children}</span>
        {dir === "up" && <Up className="h-3.5 w-3.5" />}
        {dir === "down" && <Down className="h-3.5 w-3.5" />}
      </span>
    </td>
  );
}

function Row({ f }: { f: Feedback }) {
  const c = circuit(f.id);
  return (
    <tr>
      <th scope="row" className="py-0.5 pr-2 text-left text-[14px] font-semibold text-paint">
        {c.name}
      </th>
      <Cell mark={f.country} delay={0}>
        <span className={c.country === "Netherlands" ? "block text-[11px] leading-tight" : ""}>{c.country === "Great Britain" ? "GB" : c.country === "United States" ? t("USA") : t(c.country)}</span>
      </Cell>
      <Cell mark={f.length.mark} dir={f.length.dir} delay={90}>
        {c.lengthKm.toFixed(2)}
      </Cell>
      <Cell mark={f.turns.mark} dir={f.turns.dir} delay={180}>
        {c.turns}
      </Cell>
      <Cell mark={f.firstGp.mark} dir={f.firstGp.dir} delay={270}>
        {c.firstGp}
      </Cell>
    </tr>
  );
}

const hms = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
};

/**
 * Mystery circuit: the outline draws in a little more with each wrong guess.
 * Pick from the twelve circuits; each guess is marked on country, length,
 * corners and first Grand Prix, with arrows pointing at the answer.
 */
export function Mystery({ onPlayDaily }: { onPlayDaily: () => void }) {
  const [day, setDay] = useState(loadMystery);
  const [copied, setCopied] = useState(false);
  const [left, setLeft] = useState(msToNextDay);
  useEffect(() => {
    const id = setInterval(() => setLeft(msToNextDay()), 1000);
    return () => clearInterval(id);
  }, []);

  const answer = mysteryAnswer(day.key);
  const o = OUTLINES[answer];
  const over = isOver(day);
  const solved = isSolved(day);
  const shown = over ? 1 : REVEAL[Math.min(day.guesses.length, REVEAL.length - 1)];
  const offset = revealOffset(day.key);
  const a = circuit(answer);

  // the finish card opens when the round ends here (not on a revisit), once the outline has drawn
  const wasOver = useRef(over);
  const [finish, setFinish] = useState(false);
  useEffect(() => {
    let timer = 0;
    if (over && !wasOver.current) timer = window.setTimeout(() => setFinish(true), 900);
    wasOver.current = over;
    return () => clearTimeout(timer);
  }, [over]);

  const share = async () => {
    shared("mystery");
    const text = mysteryShare(day, shareLink("/mystery", "share-mystery"));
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
      <div className="game-split max-lg:contents lg:grid lg:h-full lg:max-h-[860px] lg:min-h-[480px] lg:grid-cols-[minmax(0,1fr)_minmax(380px,440px)]">
        {/* the lap, as much of it as has been given away; phones: pinned, with room left under it for the clues and the answers */}
        <figure className={`mystery-stage relative z-10 flex flex-col overflow-hidden max-lg:top-0 ${over ? "mystery-over" : "max-lg:sticky"}`} style={{ "--rows": day.guesses.length } as CSSProperties}>
          <div className="max-lg:absolute max-lg:inset-x-0 max-lg:top-0">
            <GameTop game="mystery" title={t("Name the circuit")} sub={t("Mystery circuit #{n}", { n: dailyNumber(day.key) })} />
          </div>
          <div className={`min-h-0 flex-1 lg:p-6 ${over ? "max-lg:pt-14 max-lg:pb-12" : day.guesses.length > 2 ? "max-lg:pt-3 max-lg:pl-[34%]" : "max-lg:pt-12 max-lg:pb-6"}`}>
            <svg viewBox="0 0 1000 1000" className="h-full w-full" role="img" aria-label={over ? t("{circuit} circuit outline", { circuit: a.name }) : t("{n} percent of the mystery circuit", { n: Math.round(shown * 100) })}>
              {/* a piece of track: white edges, asphalt, and the line down its middle */}
              {([
                ["var(--color-paint)", 58],
                ["#33363c", 46],
                [over && solved ? "var(--color-green)" : "var(--color-ink)", 14],
              ] as [string, number][]).map(([stroke, width]) => (
                <path
                  key={width}
                  d={o.outline}
                  pathLength={1}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={width}
                  strokeLinejoin="round"
                  strokeDasharray={`${shown} ${1 - shown + 0.0001}`}
                  strokeDashoffset={-offset}
                  className="mystery-line"
                />
              ))}
              {over && <circle cx={o.start[0]} cy={o.start[1]} r={34} fill="var(--color-ink)" stroke="var(--color-night)" strokeWidth={14} />}
            </svg>
          </div>
          <figcaption className="flex items-end max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 justify-between gap-4 px-4 pb-3 lg:px-6 lg:pb-5">
            {over ? (
              <>
                <span className="wide text-[clamp(22px,3vw,40px)] leading-none text-paint">{a.name}</span>
                <span className="text-right text-[14px] text-paint/80">
                  {t(a.country)}, {a.lengthKm.toFixed(3)} km
                </span>
              </>
            ) : (
              <span className="text-[14px] text-paint/80">{t("{n}% of the lap shown", { n: Math.round(shown * 100) })}</span>
            )}
          </figcaption>
        </figure>

        <div className="flex flex-col gap-3 border-line bg-board px-3 pt-3 pb-4 max-lg:border-t lg:gap-5 lg:overflow-y-auto lg:border-l lg:px-5 lg:pt-5">
          {/* one mark per guess */}
          <ol className="flex gap-1" aria-label={t("Guess {n} of {total}", { n: Math.min(day.guesses.length + 1, MYSTERY_TRIES), total: MYSTERY_TRIES })}>
            {Array.from({ length: MYSTERY_TRIES }, (_, i) => (
              <li key={i} className={`h-2 flex-1 ${i < day.guesses.length ? (day.guesses[i] === answer ? "bg-green" : "bg-kerb") : i === day.guesses.length && !over ? "bg-paint/40" : "bg-asphalt"}`} />
            ))}
          </ol>

          {over ? (
            <div className="rise">
              <p className="wide text-[24px] leading-tight text-paint">
                {solved ? t("Got it in {n}.", { n: day.guesses.length }) : t("It was {circuit}.", { circuit: a.name })}
              </p>
              <p className="mt-1.5 text-[15px] text-steel">
                {t("Next mystery in")} <span className="num text-paint">{hms(left)}</span>
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className={primaryBtn} onClick={onPlayDaily}>
                  {t("Play the Daily Quali")}
                </button>
                <button className={secondaryBtn} onClick={share}>
                  <Share className="h-4 w-4" /> {copied ? t("Copied") : t("Share")}
                </button>
                <button className={secondaryBtn} onClick={() => setFinish(true)}>
                  {t("See result")}
                </button>
              </div>
            </div>
          ) : (
            // phones: the answers stay at the foot of the screen, under the clues; beside the lap they come first, so they never move
            <ul className="grid grid-cols-3 gap-1.5 max-lg:order-last" aria-label={t("Your guess")}>
              {CIRCUITS.map((c) => {
                const used = day.guesses.includes(c.id);
                return (
                  <li key={c.id}>
                    <button
                      disabled={used}
                      onClick={() =>
                        setDay((d) => {
                          const next = recordGuess(d, c.id);
                          if (d.guesses.length === 0) gameStarted("mystery", "daily");
                          if (isOver(next) && !isOver(d)) gameFinished("mystery", "daily", { solved: isSolved(next), guesses: next.guesses.length });
                          return next;
                        })
                      }
                      className="guess-chip h-12 w-full border border-line bg-graphite px-1.5 text-center text-[14px] leading-[1.15] font-semibold text-paint disabled:bg-transparent disabled:text-steel disabled:line-through lg:h-14"
                    >
                      {c.name}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {day.guesses.length > 0 && (
            <table className="w-full table-fixed border-separate border-spacing-0">
              <colgroup>
                <col className="w-[30%]" />
                <col />
                <col />
                <col />
                <col />
              </colgroup>
              <thead>
                <tr className="text-center text-[12px] text-steel">
                  <th className="pb-0.5 text-left font-normal">{t("Circuit")}</th>
                  <th className="pb-0.5 font-normal">{t("Country")}</th>
                  <th className="pb-0.5 font-normal">Km</th>
                  <th className="pb-0.5 font-normal">{t("Corners")}</th>
                  <th className="pb-0.5 font-normal">{t("First GP")}</th>
                </tr>
              </thead>
              <tbody>
                {day.guesses.map((g) => (
                  <Row key={g} f={judge(g, answer)} />
                ))}
              </tbody>
            </table>
          )}
          <p className="text-[14px] leading-snug text-steel max-lg:order-last max-lg:pt-2">
            {day.guesses.length > 0 ? (
              <>
                <span className="mr-1.5 inline-block h-2.5 w-2.5 bg-green align-middle" />
                {t("Exact")}
                <span className="mr-1.5 ml-4 inline-block h-2.5 w-2.5 bg-yellow align-middle" />
                {t("Close: same continent, within 0.5 km, 2 corners or 10 years")}
              </>
            ) : (
              t("{n} guesses. Every miss draws more of the lap, and the clues say how close you were.", { n: MYSTERY_TRIES })
            )}
          </p>
        </div>
      </div>
      {finish && over && (() => {
        const st = mysteryStats();
        return (
          <FinishCard
            game="mystery"
            eyebrow={t("Mystery circuit #{n}", { n: dailyNumber(day.key) })}
            title={solved ? t("Got it!") : t("Out of guesses")}
            tone={solved ? "win" : "loss"}
            value={`${solved ? day.guesses.length : "X"}/${MYSTERY_TRIES}`}
            valueLabel={t("guesses")}
            message={solved ? t("It's {circuit}.", { circuit: a.name }) : t("It was {circuit}.", { circuit: a.name })}
            stats={[
              [t("Played"), String(st.played)],
              [t("Solved"), st.played ? `${Math.round((100 * st.solved) / st.played)}%` : "-"],
              [t("Solved in a row"), String(st.streak)],
            ]}
            shareText={mysteryShare(day, shareLink("/mystery", "share-mystery"))}
            daily="mystery circuit"
            onClose={() => setFinish(false)}
          />
        );
      })()}
      <GameAbout id="mystery" />
      <AdBelow />
    </div>
  );
}
