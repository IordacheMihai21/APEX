import type { ReactNode } from "react";
import { t } from "../i18n";
import { dailyNumber } from "../modes/daily";
import { type GameId } from "../games/registry";
import { HowToPlay } from "./HowToPlay";

/** A daily game's title over its picture, as in Make the corner: the name, a line under it, and the how-to button. */
export function GameTop({ game, title, sub, children }: { game: Exclude<GameId, "quali">; title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-4 pt-3 lg:px-6 lg:pt-5">
      <div className="min-w-0 pt-1">
        <h1 className="wide text-[clamp(20px,2.6vw,34px)] leading-none text-paint">{title}</h1>
        {sub && <div className="mt-1.5 text-[14px] leading-snug text-paint/80">{sub}</div>}
      </div>
      <div className="flex shrink-0 items-start gap-4">
        {children}
        <HowToPlay game={game} />
      </div>
    </header>
  );
}

/** Today's round or the free one. */
export function ModeSwitch<M extends string>({ mode, free, freeLabel, onChange }: { mode: M | "daily"; free: M; freeLabel: string; onChange: (m: M | "daily") => void }) {
  return (
    <div role="radiogroup" aria-label={t("Mode")} className="inline-flex shrink-0 border border-line bg-board">
      {(["daily", free] as const).map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={`h-11 px-4 text-[14px] font-semibold whitespace-nowrap transition-colors ${mode === m ? "bg-paint text-night" : "text-steel hover:text-paint"}`}
        >
          {m === "daily" ? t("Daily #{n}", { n: dailyNumber() }) : freeLabel}
        </button>
      ))}
    </div>
  );
}
