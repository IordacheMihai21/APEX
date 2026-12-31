import { useState } from "react";
import { Flag } from "@phosphor-icons/react";
import { CHAMPIONS } from "../content/champions";
import { predictionsOpen } from "../modes/predictions";
import { dateKey } from "../modes/schedule";
import { t, withLang } from "../i18n";
import { Predictions } from "./Predictions";
import { secondaryBtn } from "./styles";
import { constructorsOn } from "./Constructors";

export const SEASON_FROM = "2027-01-01";
/** The "season starts now" line shows for the first two weeks; the predictions stay until they lock. */
const SEASON_NEWS_TO = "2027-01-14";

/** From New Year's Day the hub holds the 2027 predictions (the Winter Paddock had them in December). */
export const seasonBandOn = (day = dateKey()) => day >= SEASON_FROM && predictionsOpen();

/** Season 2027: the January Championship opens at zero, last month's champion, and the picks for the year. */
export function SeasonBand() {
  const day = dateKey();
  // as the page opened: coming up at midnight, it pushed the New Year greeting off its place
  const [on] = useState(() => seasonBandOn(day));
  if (!on) return null;
  const champ = CHAMPIONS.find((c) => c.month === "2026-12");
  return (
    <section aria-label={t("Season 2027")} className="border-b border-line bg-board/80">
      <div className="mx-auto max-w-[1240px] px-4 py-5 md:px-8">
        {day <= SEASON_NEWS_TO && (
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1">
              <h2 className="wide flex items-center gap-2 text-[17px] text-paint uppercase">
                <Flag aria-hidden="true" weight="bold" className="text-ink" />
                {t("Season 2027 starts now")}
              </h2>
              <p className="mt-1 text-[14px] leading-snug text-paint/90">
                {t("The January Championship starts at zero for everyone: a Grand Prix for every day you play, two when you finish the whole daily set.")}
                {champ && <> {t("December's champion: {name}, on {n} Grands Prix.", { name: champ.name, n: champ.gps })}</>}
              </p>
              {constructorsOn(day) && (
                <p className="mt-1 text-[14px] leading-snug text-paint/90">
                  <span className="font-semibold text-ink">{t("New: the Constructors' Championship.")}</span> {t("Team up with a friend, or let us find you a teammate.")}{" "}
                  <a className="font-semibold text-ink underline-offset-4 hover:underline" href={`${withLang("/championship")}#constructors`}>
                    {t("Find a teammate")}
                  </a>
                </p>
              )}
            </div>
            <a className={secondaryBtn} href={withLang("/championship")}>
              {t("See the Championship")}
            </a>
          </div>
        )}
        <Predictions />
      </div>
    </section>
  );
}
