import { useState } from "react";
import { BOXES, CHRISTMAS_GP, HOLIDAY_LIVERIES, type Gift, adventDays, adventOpen, boxesSeen, holidayOn, holidaySeason, openNextBox, setHoliday } from "../game/holiday";
import { COLOURS, grantColour } from "../community";
import { dateKey } from "../modes/schedule";
import { shareLink } from "../shareLink";
import { shareOrCopy } from "./ShareDay";
import { secondaryBtn } from "./styles";
import { t, withLang } from "../i18n";
import { WRAPPED_FROM } from "../modes/wrapped";
import { Predictions } from "./Predictions";

const giftName = (g: Gift) =>
  g.kind === "livery" ? t("{name} livery", { name: t(HOLIDAY_LIVERIES.find((l) => l.id === g.id)!.name) }) : g.kind === "colour" ? t("{name} line colour", { name: t(COLOURS.find((c) => c.id === g.id)!.name) }) : t("An F1 holiday fact");
const giftSwatch = (g: Gift) => {
  if (g.kind === "livery") {
    const l = HOLIDAY_LIVERIES.find((x) => x.id === g.id)!;
    return l.pattern === 1 ? `repeating-linear-gradient(120deg, ${l.paint} 0 4px, ${l.ink} 4px 8px)` : `linear-gradient(90deg, ${l.paint} 60%, ${l.paint2} 60%)`;
  }
  if (g.kind === "colour") {
    const c = COLOURS.find((x) => x.id === g.id)!;
    return c.swatch ?? c.hex;
  }
  return "#24463a";
};

/**
 * Winter Paddock on the hub (15 December to 2 January): why Lapdle has gone wintry, with a switch back to the classic
 * look; the Advent Garage, a box for each day played from 18 to 31 December; and the gift lap, an invite that gives
 * the friend and the sender the Candy Cane livery. On Christmas Day it names the Daily Quali the Christmas Grand Prix.
 */
export function HolidayBand() {
  const [on, setOn] = useState(holidayOn);
  const [seen, setSeen] = useState(boxesSeen);
  const [opened, setOpened] = useState<Gift | null>(null);
  const [copied, setCopied] = useState(false);
  if (!holidaySeason() && !on) return null;
  const earned = adventDays();
  const flip = () => {
    setHoliday(!on);
    setOn(!on);
  };
  const open = () => {
    const g = BOXES[seen];
    openNextBox();
    if (g.kind === "colour") grantColour(g.id);
    setSeen(boxesSeen());
    setOpened(g);
  };
  const gift = async () => {
    const text = t("A Christmas gift lap for you: play today's Lapdle and we both get the Candy Cane livery for our car. {link}", { link: shareLink("/", "giftlap") });
    setCopied(await shareOrCopy(text, "gift-lap"));
  };
  const christmas = dateKey() === CHRISTMAS_GP;
  return (
    <section aria-label={t("Winter Paddock")} className="border-b border-line bg-board/80">
      <div className="holiday-kerb h-1.5" aria-hidden="true" />
      <div className="mx-auto max-w-[1240px] space-y-3 px-4 py-3 md:px-8">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <p className="min-w-0 flex-1 text-[14px] leading-snug text-paint/90">
            <span className="wide holiday-sign mr-2 text-[17px] uppercase">{t("Winter Paddock")}</span>
            {christmas
              ? <strong className="text-paint">{t("Today's Daily Quali is the Christmas Grand Prix. Merry Christmas!")}</strong>
              : t("Snow on the grid until 2 January, and a present in the Advent Garage for every day you play.")}
          </p>
          <button className={secondaryBtn} onClick={flip}>
            {on ? t("Classic look") : t("Winter look")}
          </button>
        </div>
        {(adventOpen() || on || seen < earned) && (
          <div>
            <p className="mb-2 text-[13px] text-steel">
              <span className="font-semibold text-paint">{t("Advent Garage")}</span>{" "}
              {t("Play any daily game from 18 to 31 December and a box opens. Missed a day? The next day you play opens the next box. Box 10 holds the Christmas Special livery.")}
            </p>
            <ol className="flex flex-wrap gap-1.5" aria-label={t("Advent Garage")}>
              {BOXES.map((g, i) => {
                const isOpen = i < seen;
                const ready = i === seen && i < earned;
                return (
                  <li key={i}>
                    {ready ? (
                      <button className="hd-ready grid h-10 w-10 place-items-center border border-[#e8c15a] bg-[#7a1020] text-[13px] font-bold text-paint" onClick={open} aria-label={t("Open box {n}", { n: i + 1 })}>
                        {i + 1}
                      </button>
                    ) : (
                      <span
                        className={`grid h-10 w-10 place-items-center border text-[12px] ${isOpen ? "border-paint/30" : "border-line text-steel/60"} ${i === 9 && !isOpen ? "border-[#e8c15a]/60" : ""}`}
                        style={isOpen ? { background: giftSwatch(g) } : undefined}
                        title={isOpen ? giftName(g) : undefined}
                        aria-label={isOpen ? giftName(g) : t("Box {n}, still wrapped", { n: i + 1 })}
                      >
                        {isOpen ? (g.kind === "fact" ? "★" : "") : i + 1}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {opened && (
              <p className="mt-2 border-l-2 border-[#e8c15a] pl-3 text-[14px] text-paint" role="status">
                <strong>{giftName(opened)}</strong>
                {": "}
                {opened.kind === "fact" ? t(opened.text) : opened.kind === "livery" ? t("put it on in the Garage, in Daily Quali.") : t("pick it under Your colour in the menu.")}
              </p>
            )}
          </div>
        )}
        {dateKey() >= WRAPPED_FROM && (
          <a href={withLang("/wrapped")} className="flex items-center justify-between gap-4 border border-ink/40 px-4 py-3 hover:bg-graphite">
            <span className="text-[14px] text-paint">
              <strong className="wide mr-2 text-ink uppercase">{t("Wrapped 2026")}</strong>
              {t("Your year on Lapdle, and the driver type you turned out to be.")}
            </span>
            <span aria-hidden="true" className="text-ink">→</span>
          </a>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 text-[13px] text-steel">
            <span className="font-semibold text-paint">{t("Gift lap")}</span> {t("Send a friend today's lap. When they play, you both get the Candy Cane livery.")}
          </p>
          <button className={secondaryBtn} onClick={() => void gift()}>
            {copied ? t("Link copied") : t("Send a gift lap")}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 text-[13px] text-steel">
            <span className="font-semibold text-paint">{t("Family GP")}</span> {t("Round the Christmas table: one phone, the same corner, two runs each. Best run wins.")}
          </p>
          <a className={secondaryBtn} href={`${withLang("/make-the-corner")}?family`}>
            {t("Start a Family GP")}
          </a>
        </div>
        <Predictions />
      </div>
    </section>
  );
}
