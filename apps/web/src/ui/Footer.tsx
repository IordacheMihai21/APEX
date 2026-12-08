import { DiscordLogo, EnvelopeSimple, type Icon, InstagramLogo, TiktokLogo, XLogo, YoutubeLogo } from "@phosphor-icons/react";
import { KofiButton } from "./Kofi";
import { t, withLang } from "../i18n";
import { ADS_CONSENT, OPERATOR, SOCIAL, openConsent } from "../legal";
import { GAMES, type GamePage } from "../games/registry";
import { loadSeason, seasonDone } from "../modes/season";
import type { HubAction } from "./Hub";
import { InstallLink } from "./Install";

const ICON: Record<(typeof SOCIAL)[number]["id"], Icon> = { x: XLogo, instagram: InstagramLogo, tiktok: TiktokLogo, youtube: YoutubeLogo, discord: DiscordLogo };

const link = "text-left text-[14px] text-paint/80 transition-colors hover:text-paint";
const heading = "caption text-steel";

/**
 * The site footer: what Lapdle is and who it isn't affiliated with, every game
 * and page in two short columns, then contact, social accounts and cookie
 * choices. Square, hairline-divided, like the rest of the grid.
 */
export function Footer({ onAction }: { onAction: (a: HubAction) => void }) {
  // carry on a season under way, otherwise start one
  const run = loadSeason().run;
  const underWay = !!run && !seasonDone(run);
  const play: [string, HubAction][] = [
    [t("Daily Quali"), { kind: "daily" }],
    [t("Corner of the week"), { kind: "corner" }],
    [t("Perfect Season"), { kind: "season", fresh: !underWay }],
    [t("Free Practice"), { kind: "practice" }],
    [t("Past dailies"), { kind: "mini", game: "archive" }],
  ];
  // every game with its own page, from the registry, then the record
  const minis: [string, HubAction][] = [
    ...GAMES.filter((g) => g.route).map((g): [string, HubAction] => [g.name, { kind: "mini", game: g.route!.slice(1) as GamePage }]),
    [t("Your record"), { kind: "stats" }],
  ];
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-line bg-night">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-4 pt-12 pb-10 md:px-8 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:pt-14">
        <div className="max-w-[46ch]">
          <span className="wide text-[26px] leading-none tracking-[0.02em] text-paint">
            LAPDLE
          </span>
          <p className="mt-4 text-[15px] leading-relaxed text-paint/85">{t("A daily racing-line puzzle on real circuits. Set your line through every corner, drive it, chase the perfect lap.")}</p>
          <p className="mt-3 text-[13px] leading-relaxed text-steel">
            {t("An independent game, not affiliated with any racing series, governing body or team. Circuit names refer to the venues only. Map data © OpenStreetMap contributors.")}
          </p>
          <p className="mt-5 text-[13px] leading-relaxed text-steel">{t("Lapdle is free to play. A coffee helps keep the servers running.")}</p>
          <KofiButton className="mt-2.5" />
          {ADS_CONSENT && (
            <button onClick={openConsent} className="mt-5 block border border-paint/20 px-3 py-2 text-[13px] font-semibold text-paint/90 transition-colors hover:border-paint/50">
              {t("Cookie choices")}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
          <nav aria-label={t("Play")}>
            <h2 className={heading}>{t("Play")}</h2>
            <ul className="mt-3 space-y-2.5">
              {play.map(([name, a]) => (
                <li key={name}>
                  <button className={link} onClick={() => onAction(a)}>
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t("Minigames")}>
            <h2 className={heading}>{t("Between laps")}</h2>
            <ul className="mt-3 space-y-2.5">
              {minis.map(([name, a]) => (
                <li key={name}>
                  <button className={link} onClick={() => onAction(a)}>
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="col-span-2 sm:col-span-1">
            <h2 className={heading}>Lapdle</h2>
            <ul className="mt-3 space-y-2.5">
              <li>
                <a className={link} href={withLang("/how-to-play")}>
                  {t("How to play")}
                </a>
              </li>
              <li>
                <a className={link} href="/circuits">
                  {t("Circuit guides")}
                </a>
              </li>
              <li>
                <a className={link} href={withLang("/records")}>
                  {t("Lap records")}
                </a>
              </li>
              <li>
                <a className={link} href={withLang("/champions")}>
                  {t("Hall of Champions")}
                </a>
              </li>
              <li>
                <a className={link} href="/corners">
                  {t("Famous corners")}
                </a>
              </li>
              <li>
                <a className={link} href="/learn">
                  {t("Learn the racing line")}
                </a>
              </li>
              <li>
                <a className={link} href="/updates">
                  {t("What's new")}
                </a>
              </li>
              <li>
                <a className={link} href="/trivia">
                  {t("Circuit trivia")}
                </a>
              </li>
              <InstallLink className={link} />
              <li>
                <a className={link} href="/about">
                  {t("About")}
                </a>
              </li>
              <li>
                <a className={link} href="/contact">
                  {t("Contact")}
                </a>
              </li>
              <li>
                <a className={link} href="/press">
                  {t("Press kit")}
                </a>
              </li>
              <li>
                <a className={link} href={withLang("/numbers")}>
                  {t("Lapdle in numbers")}
                </a>
              </li>
              <li>
                <button className={link} onClick={() => onAction({ kind: "mini", game: "privacy" })}>
                  {t("Privacy")}
                </button>
              </li>
              <li>
                <button className={link} onClick={() => onAction({ kind: "mini", game: "legal" })}>
                  {t("Legal and terms")}
                </button>
              </li>
              {OPERATOR.email && (
                <li>
                  <a className={`${link} inline-flex items-center gap-2`} href={`mailto:${OPERATOR.email}`}>
                    <EnvelopeSimple weight="bold" className="h-4 w-4 text-steel" aria-hidden="true" />
                    {OPERATOR.email}
                  </a>
                </li>
              )}
            </ul>
            {SOCIAL.length > 0 && (
              <ul className="mt-5 flex gap-1" aria-label={t("Lapdle on social media")}>
                {SOCIAL.map((s) => {
                  const I = ICON[s.id];
                  return (
                    <li key={s.id}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer me"
                        aria-label={t("Lapdle on {site}", { site: s.name })}
                        className="grid h-10 w-10 place-items-center border border-line text-paint/80 transition-colors hover:border-paint/40 hover:text-paint"
                      >
                        <I weight="bold" className="h-[18px] w-[18px]" aria-hidden="true" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <p className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-x-6 gap-y-1 px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] text-[12px] text-steel md:px-8">
          <span>
            © {year} {OPERATOR.name || "Lapdle"}
          </span>
          <span>{t("Times and lines are simulated. Facts checked against official race pages.")}</span>
        </p>
      </div>
    </footer>
  );
}
