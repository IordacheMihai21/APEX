import { DiscordLogo, EnvelopeSimple, type Icon, InstagramLogo, TiktokLogo, XLogo, YoutubeLogo } from "@phosphor-icons/react";
import { KofiButton } from "./Kofi";
import { t, withLang } from "../i18n";
import { ADS_CONSENT, OPERATOR, SOCIAL, openConsent } from "../legal";
import type { HubAction } from "./Hub";
import { InstallLink } from "./Install";

const ICON: Record<(typeof SOCIAL)[number]["id"], Icon> = { x: XLogo, instagram: InstagramLogo, tiktok: TiktokLogo, youtube: YoutubeLogo, discord: DiscordLogo };

const link = "text-left text-[14px] text-paint/80 transition-colors hover:text-paint";
const heading = "caption text-steel";

/** A footer link: a plain page address, or an app screen opened through the hub. */
type Item = [string, string | HubAction];

/**
 * The site footer: what Lapdle is and who it isn't affiliated with, three short
 * columns of pages (the games are on the grid above, not repeated here), then
 * legal links, contact and social accounts in one line at the bottom.
 */
export function Footer({ onAction }: { onAction: (a: HubAction) => void }) {
  const cols: [string, Item[]][] = [
    [
      t("Learn"),
      [
        [t("How to play"), withLang("/how-to-play")],
        [t("Learn the racing line"), "/learn"],
        [t("Circuit guides"), "/circuits"],
        [t("Famous corners"), "/corners"],
        [t("Circuit trivia"), "/trivia"],
      ],
    ],
    [
      t("Community"),
      [
        [t("Hall of Champions"), withLang("/champions")],
        [t("Lap records"), withLang("/records")],
        [t("Lapdle in numbers"), withLang("/numbers")],
        [t("What's new"), "/updates"],
      ],
    ],
    [
      "Lapdle",
      [
        [t("About"), "/about"],
        [t("Contact"), "/contact"],
        [t("Press kit"), "/press"],
      ],
    ],
  ];
  const item = ([name, to]: Item) => (
    <li key={name}>
      {typeof to === "string" ? (
        <a className={link} href={to}>
          {name}
        </a>
      ) : (
        <button className={link} onClick={() => onAction(to)}>
          {name}
        </button>
      )}
    </li>
  );
  const small = "text-[12px] text-steel transition-colors hover:text-paint";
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
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
          {cols.map(([title, items]) => (
            <nav key={title} aria-label={title}>
              <h2 className={heading}>{title}</h2>
              <ul className="mt-3 space-y-2.5">
                {items.map(item)}
                {title === "Lapdle" && <InstallLink className={link} />}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] md:px-8">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-steel">
            <span>
              © {year} {OPERATOR.name || "Lapdle"}
            </span>
            <button className={small} onClick={() => onAction({ kind: "mini", game: "privacy" })}>
              {t("Privacy")}
            </button>
            <button className={small} onClick={() => onAction({ kind: "mini", game: "legal" })}>
              {t("Legal and terms")}
            </button>
            {ADS_CONSENT && (
              <button className={small} onClick={openConsent}>
                {t("Cookie choices")}
              </button>
            )}
            {OPERATOR.email && (
              <a className={`${small} inline-flex items-center gap-1.5`} href={`mailto:${OPERATOR.email}`}>
                <EnvelopeSimple weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
                {OPERATOR.email}
              </a>
            )}
          </p>
          {SOCIAL.length > 0 && (
            <ul className="flex gap-1" aria-label={t("Lapdle on social media")}>
              {SOCIAL.map((s) => {
                const I = ICON[s.id];
                return (
                  <li key={s.id}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer me"
                      aria-label={t("Lapdle on {site}", { site: s.name })}
                      className="grid h-9 w-9 place-items-center border border-line text-paint/80 transition-colors hover:border-paint/40 hover:text-paint"
                    >
                      <I weight="bold" className="h-[17px] w-[17px]" aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </footer>
  );
}
