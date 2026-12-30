import { dailySet } from "../games/registry";
import { t, withLang } from "../i18n";
import { OPERATOR } from "../legal";
import { Page, Section, link } from "./Guides";

/** /prize-rules: the rules of the monthly Championship prize. The tie-break order is the one in the database's championship(). */
export function PrizeRules() {
  return (
    <Page>
      <header>
        <p className="caption">{t("Championship")}</p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{t("Prize rules")}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">{t("The winner of each month's Championship gets 25 US dollars and a place in the Hall of Champions. In force from December 2026.")}</p>
      </header>

      <Section title={t("Who can win")}>
        <p>{t("Entry is free and there is nothing to buy. You need a racing name in the standings and to be 18 or older, in a country where this prize is legal and we can pay you. The people who make Lapdle can't win the prize.")}</p>
      </Section>

      <Section title={t("How to win")}>
        <p>{t("The Championship runs from the 1st to the last day of the month. A Grand Prix is a day you play a daily game. The driver with the most Grands Prix wins.")}</p>
        <p>{t("From 10 December 2026, a day with the complete set (all five daily games finished, as below) counts as two Grands Prix.")}</p>
        <p>{t("If drivers are level, these decide it, in this order:")}</p>
        <ol className="list-decimal space-y-2 pl-6">
          <li>{t("The most complete sets. A set is all five daily games finished on the same day: {games}. The Daily Quali counts as finished when you have driven all its laps or ended your day.", { games: dailySet().map((g) => g.name).join(", ") })} {t("From 1 January 2027 The Speed Detective takes the place of Pit stop in the set.")}</li>
          <li>{t("The longer run of days in a row this month, still going when the month ends.")}</li>
          <li>{t("Whoever first played Lapdle on an earlier day.")}</li>
          <li>{t("The alphabetical order of the racing names.")}</li>
        </ol>
      </Section>

      <Section title={t("Getting the prize")}>
        <p>{t("We announce the winner on Discord within 3 days of the end of the month. The winner then has 7 days to email us, and we pay through PayPal. If we don't hear from them, or they can't take the prize, it goes to the next driver.")}</p>
        <p>{t("We will ask you to show that the racing name is yours. Never post your restore link in public: whoever has it can use your name.")}</p>
      </Section>

      <Section title={t("Fair play")}>
        <p>{t("One racing name per person. No bots, no changed data and no results sent without playing. We may check results, remove them and disqualify drivers who break these rules.")}</p>
      </Section>

      <Section title={t("Contact")}>
        <p>
          {t("Questions about the prize:")}{" "}
          <a className={`${link} font-semibold`} href={`mailto:${OPERATOR.email}`}>
            {OPERATOR.email}
          </a>
        </p>
        <p>
          <a className={link} href={withLang("/championship")}>
            {t("See this month's Championship")}
          </a>
        </p>
      </Section>
    </Page>
  );
}
