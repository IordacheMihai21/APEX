import { useEffect, useMemo, useRef, useState } from "react";
import { t, tn } from "../i18n";
import { HowToPlay, modalOpen } from "./HowToPlay";
import { AdBelow } from "./Ads";
import { GameAbout } from "../content/GameAbout";
import { FinishCard } from "./FinishCard";
import { NextToday } from "./NextToday";
import { gameFinished, gameStarted } from "../games/events";
import { dailyNumber } from "../modes/daily";
import { suggest } from "../modes/deepcut";
import { CELLS, DRIVERS, GRID_SOURCE, SIZE, dailyGrid, fits, gridGuesses, gridShare, gridState, gridStats, recordGridGuess, revealed } from "../modes/paddockGrid";
import { primaryBtn } from "./styles";
import { shareLink } from "../shareLink";

/**
 * Paddock Grid: three categories across, three down. Tap a cell, type a driver who fits both, pick them from the list.
 * Nine guesses, each driver once; rarer answers score more. The same grid for everyone each day.
 */
export function PaddockGrid() {
  const puzzle = useMemo(() => dailyGrid(), []);
  const [guesses, setGuesses] = useState(() => gridGuesses());
  const state = gridState(puzzle, guesses);
  const [cell, setCell] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [finish, setFinish] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (cell !== null) input.current?.focus();
  }, [cell]);

  const used = new Set([...state.filled.values()].map((f) => f.driver));
  const answers = useMemo(() => (state.over ? revealed(puzzle, state.filled) : null), [state.over, guesses.length]);
  const hits = suggest(DRIVERS, query);
  const say = (text: string) => {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 2200);
  };

  const guess = (driver: number) => {
    if (cell === null || state.over || modalOpen()) return;
    if (used.has(driver)) return say(t("{name} is already on the grid", { name: DRIVERS[driver] }));
    if (!guesses.length) gameStarted("paddock-grid", "daily");
    const next = recordGridGuess(puzzle, { cell, driver });
    setGuesses(next);
    setQuery("");
    const s = gridState(puzzle, next);
    const hit = s.filled.get(cell);
    say(hit?.driver === driver ? t("{name}: +{n}", { name: DRIVERS[driver], n: hit.points }) : t("{name} doesn't fit", { name: DRIVERS[driver] }));
    setCell(null);
    if (s.over) {
      gameFinished("paddock-grid", "daily", { filled: s.filled.size, points: s.points });
      window.setTimeout(() => setFinish(true), 1200);
    }
  };

  const st = gridStats();
  const Header = ({ title }: { title: string }) => (
    <div className="grid place-items-center px-1 text-center text-[12px] leading-tight font-semibold text-paint uppercase md:text-[14px]">{t(title)}</div>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[720px] px-4 pt-4 pb-12 md:px-8 md:pt-6 lg:pt-10">
        <div className="flex items-center gap-3">
          <h1 className="wide text-[clamp(26px,6vw,52px)] leading-none text-paint">{t("Paddock Grid")}</h1>
          <HowToPlay game="paddock-grid" />
        </div>
        <p className="mt-1.5 text-[14px] text-steel md:mt-2 md:text-[15px]">{t("Fill each square with a driver who fits its row and its column. Rare picks score more.")}</p>

        <div className="mt-4 grid grid-cols-[minmax(0,0.8fr)_repeat(3,minmax(0,1fr))] gap-1.5 md:gap-2">
          <div className="grid place-items-center text-center">
            <span className="wide text-[22px] leading-none text-paint">{state.left}</span>
            <span className="caption !text-[10px]">{tn(state.left, "guess left", "guesses left")}</span>
          </div>
          {puzzle.cols.map((c) => (
            <Header key={c.id} title={c.title} />
          ))}
          {puzzle.rows.map((r, ri) => (
            <div key={r.id} className="contents">
              <Header title={r.title} />
              {Array.from({ length: SIZE }, (_, ci) => {
                const i = ri * SIZE + ci;
                const f = state.filled.get(i);
                const reveal = state.over && !f;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={state.over || !!f}
                    onClick={() => setCell(cell === i ? null : i)}
                    aria-label={t("{row} and {col}", { row: t(r.title), col: t(puzzle.cols[ci].title) })}
                    className={`relative grid aspect-square place-items-center px-1 text-center text-[12px] leading-tight font-semibold break-words transition-colors md:text-[15px] ${
                      f ? (f.points >= 70 ? "bg-purple text-night" : "bg-green text-night") : cell === i ? "bg-paint text-night" : "bg-graphite text-paint hover:bg-asphalt"
                    }`}
                  >
                    {f ? (
                      <>
                        <span>{DRIVERS[f.driver]}</span>
                        <span className="absolute right-1 bottom-1 text-[10px] md:text-[12px]">+{f.points}</span>
                      </>
                    ) : reveal ? (
                      <span className="text-steel">{answers?.has(i) ? DRIVERS[answers.get(i)!] : ""}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <p className="mt-3 h-5 text-center text-[14px] font-semibold text-yellow" role="status">
          {toast}
        </p>

        {!state.over && cell !== null && (
          <div className="relative mt-2">
            <p className="caption mb-1.5">
              {t(puzzle.rows[Math.floor(cell / SIZE)].title)} × {t(puzzle.cols[cell % SIZE].title)} · {tn(fits(puzzle, cell).length, "{n} driver fits", "{n} drivers fit")}
            </p>
            <input
              ref={input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setCell(null);
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (hits.length) guess(hits[0]);
              }}
              placeholder={t("Type a driver")}
              aria-label={t("Your answer")}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-13 w-full border border-line bg-night px-4 text-[18px] text-paint outline-none transition-colors focus:border-ink"
            />
            <ul className="divide-y divide-line border border-line border-t-0 bg-night empty:hidden">
              {hits.map((d, k) => (
                <li key={d}>
                  <button
                    className={`flex w-full items-center justify-between px-4 py-3 text-left text-[16px] hover:bg-graphite focus:bg-graphite ${used.has(d) ? "text-steel line-through" : "text-paint"}`}
                    onClick={() => guess(d)}
                  >
                    {DRIVERS[d]}
                    {k === 0 && <span className="caption hidden !text-[10px] md:inline">Enter</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!state.over && cell === null && <p className="mt-2 text-center text-[14px] text-steel">{t("Tap a square to name a driver.")}</p>}

        {state.over && (
          <div className="rise mt-4 text-center">
            <p className="wide text-[clamp(24px,5vw,36px)] leading-none text-paint">
              {state.filled.size === CELLS ? t("Full grid") : t("{n} of 9 squares", { n: state.filled.size })} · {t("{n} pts", { n: state.points })}
            </p>
            <p className="mt-2 text-[15px] text-paint/85">{t("The grey names are the best-known answers. A new grid tomorrow.")}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button className={primaryBtn} onClick={() => setFinish(true)}>
                {t("See result")}
              </button>
              <NextToday />
            </div>
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-[12px] text-steel">
        {t("Facts:")}{" "}
        <a className="underline decoration-line underline-offset-4 hover:text-paint" href={GRID_SOURCE.url} target="_blank" rel="noreferrer">
          {GRID_SOURCE.name}
        </a>{" "}
        ({GRID_SOURCE.license})
      </p>

      <GameAbout id="paddock-grid" />
      <AdBelow />

      {finish && state.over && (
        <FinishCard
          game="paddock-grid"
          eyebrow={t("Paddock Grid #{n}", { n: dailyNumber() })}
          title={state.filled.size === CELLS ? t("Full grid") : t("{n} of 9 squares", { n: state.filled.size })}
          tone={state.filled.size >= 6 ? "win" : "neutral"}
          value={String(state.points)}
          valueLabel={t("points, of 900")}
          message={tn(state.filled.size, "{n} square filled.", "{n} squares filled.")}
          stats={[
            [t("Played"), String(st.played)],
            [t("Full grids"), String(st.full)],
            [t("Best"), String(st.best)],
          ]}
          shareText={gridShare(puzzle, guesses, shareLink("/paddock-grid", "share-paddock-grid"))}
          daily="paddock-grid"
          onClose={() => setFinish(false)}
        />
      )}
    </div>
  );
}
