import { useEffect, useState } from "react";
import { LANG, t } from "../i18n";
import { LAUNCH, dateKey } from "../modes/schedule";
import { ONLINE, fetchTeamDays } from "../online";
import { GAMES } from "../games/registry";
import { CATALOG } from "../game/catalog";
import { Stat } from "./Podium";

const fmt = (n: number) => n.toLocaleString(LANG === "es" ? "es" : "en-GB");
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(LANG === "es" ? "es" : "en-GB", { day: "numeric", month: "short" });

/** /numbers: Lapdle in numbers, open to everyone: players every day since the count began (anonymous totals), the best day, the games and circuits. */
export function SiteStats() {
  const today = dateKey();
  const [days, setDays] = useState<{ day: string; cars: number }[] | null | undefined>(undefined);
  useEffect(() => {
    void fetchTeamDays(LAUNCH).then((d) => setDays(d ? d.filter((x) => x.day <= today) : null));
  }, [today]);
  const shown = days?.filter((d) => d.cars > 0) ?? [];
  const best = shown.reduce<{ day: string; cars: number } | null>((b, d) => (!b || d.cars > b.cars ? d : b), null);
  const total = shown.reduce((s, d) => s + d.cars, 0);
  const max = best?.cars ?? 1;
  const last30 = shown.slice(-30);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[920px] px-4 pt-8 pb-16 md:px-8">
        <p className="text-[14px] text-steel">{t("Lapdle in numbers")}</p>
        <h1 className="wide mt-1 text-[clamp(34px,7vw,58px)] leading-none text-paint">{t("Stats")}</h1>
        <p className="mt-3 max-w-[60ch] text-[14px] leading-snug text-steel">
          {t("Anonymous totals, updated live: a player is a device that finished a daily game that day. No names, no ids.")}
        </p>
        <div className="mt-8 grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
          <Stat label={t("Players today")} value={days ? fmt(shown.find((d) => d.day === today)?.cars ?? 0) : "-"} tone="var(--color-ink)" />
          <Stat label={t("Best day")} value={best ? fmt(best.cars) : "-"} tone="var(--color-yellow)" />
          <Stat label={t("Days played, all players")} value={days ? fmt(total) : "-"} />
          <Stat label={t("Days live")} value={fmt(Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${LAUNCH}T12:00:00Z`)) / 864e5) + 1)} />
        </div>
        {best && <p className="mt-2 text-[13px] text-steel">{t("Best day: {day}", { day: dayLabel(best.day) })}</p>}

        <section className="mt-10" aria-labelledby="stats-days">
          <h2 id="stats-days" className="wide text-[22px] leading-none text-paint">
            {t("Players per day, last 30 days")}
          </h2>
          {days === undefined && <p className="mt-4 text-[14px] text-steel">{t("Loading…")}</p>}
          {days === null && <p className="mt-4 text-[14px] text-steel">{ONLINE ? t("The numbers can't be reached right now.") : t("Stats need the online game.")}</p>}
          {last30.length > 0 && (
            <ol className="mt-4 flex h-[220px] items-end gap-[3px] border-b border-line" aria-label={t("Players per day, last 30 days")}>
              {last30.map((d) => (
                <li key={d.day} className="group relative flex h-full min-w-0 flex-1 items-end" title={`${dayLabel(d.day)}: ${fmt(d.cars)}`}>
                  <span className={`block w-full ${d.day === today ? "bg-ink" : d === best ? "bg-yellow" : "bg-paint/35"}`} style={{ height: `${Math.max(1.5, (d.cars / max) * 100)}%` }} />
                  <span className="sr-only">{`${dayLabel(d.day)}: ${fmt(d.cars)}`}</span>
                </li>
              ))}
            </ol>
          )}
          {last30.length > 0 && (
            <div className="mt-1 flex justify-between text-[12px] text-steel">
              <span>{dayLabel(last30[0].day)}</span>
              <span>{dayLabel(last30[last30.length - 1].day)}</span>
            </div>
          )}
        </section>

        <section className="mt-10 grid grid-cols-2 gap-px bg-line sm:grid-cols-3" aria-label={t("The game")}>
          <Stat label={t("Games")} value={String(GAMES.length)} />
          <Stat label={t("Circuits")} value={String(CATALOG.length)} />
          <Stat label={t("Live since")} value={dayLabel(LAUNCH)} />
        </section>
      </div>
    </div>
  );
}
