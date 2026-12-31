import { ACCOUNTS_ON } from "../online";
import { CLUBS, GAMES, type GameDef, type GameId, PAGES, type InfoPage, PUBLIC_ROUTES, game } from "../games/registry";
import { LANG, t, withLang } from "../i18n";
import { GUIDE_CIRCUITS } from "../modes/circuits";
import { LAUNCH } from "../modes/schedule";
import { CHAMPIONS } from "./champions";
import { Page, Section, link } from "./Guides";
import { GameAbout } from "./GameAbout";
import { Privacy } from "../ui/Privacy";
import { Legal } from "../ui/Legal";

/**
 * What the game's own pages (the hub, each game, the archive and records)
 * carry in their static HTML: a title, a description and a short page of text
 * with links, so search engines and link previews see a real page with its
 * own address instead of an empty shell. The app replaces it as soon as it
 * starts (src/main.tsx renders into #root); it is never shown in the app.
 */

const playHref = (g: GameDef) => withLang(g.route ?? "/");

const INFO: Record<InfoPage, { h1: string; description: string; text: string }> = {
  archive: {
    h1: "Daily Quali archive",
    description: "Every past Daily Quali in Lapdle, circuit by circuit. Replay any day's circuit and conditions and chase that day's perfect lap. Free, no sign-up.",
    text: "Every past Daily Quali, kept by day. Open any of them to drive that day's circuit in that day's conditions and chase its perfect lap. Archive laps are played the same way and kept apart from the daily board.",
  },
  records: {
    h1: "Lap records",
    description: "The fastest Daily Quali laps on every circuit in Lapdle, each against the perfect lap, plus the boards of the last 30 days.",
    text: "The fastest Daily Quali lap ever set on each circuit and condition, measured against the perfect lap, and the boards of the last 30 days. Only laps from each day's real Daily Quali count.",
  },
  championship: {
    h1: "Championship",
    description: "This month's Championship in Lapdle: every named driver, one place each, ranked by Grands Prix (days with a daily game played).",
    text: "This month's Championship: a Grand Prix for each day you play a daily game, the podium, and every named driver in their own place. It starts again on the 1st.",
  },
  champions: {
    h1: "Hall of Champions",
    description: "Every monthly Championship winner in Lapdle, their car on show on a turntable and their portrait behind it.",
    text: "Win a month's Championship and you join the Hall of Champions: your car on a turntable under the spotlights, in your colours, with your portrait on the wall behind it.",
  },
  numbers: {
    h1: "Lapdle in numbers",
    description: "Lapdle's numbers, open to everyone: how many players finish a daily game every day since launch, the best day, the games and circuits.",
    text: "Anonymous totals, updated live: players every day since Lapdle launched in October 2026, the best day so far, and how many games and circuits there are to play.",
  },
  fastest: {
    h1: "Fastest today",
    description: "Today's Daily Quali podium and every driver who set a lap, one place each, against the perfect lap.",
    text: "Today's Daily Quali as a podium, then every driver who set a lap, fastest first, with the gap to the fastest and the perfect lap to chase.",
  },
  wrapped: {
    h1: "Lapdle Wrapped 2026",
    description: "Your year on Lapdle: days raced, your best streak, Daily Quali laps, your best corner and your driver type, as a picture to share.",
    text: "Your 2026 on Lapdle, read from your own device: the days you raced, your longest streak, your Daily Quali laps and poles, your best Make the corner score, and the kind of driver you are.",
  },
  team: {
    h1: "The team",
    description: "The Road to 1,000 as a starting grid: every driver who plays a Lapdle daily game puts one car on that day's grid.",
    text: "Every driver who plays a daily game puts one car on that day's grid, with their racing name and their car colour. Fill all 1,000 places in one day and a new circuit joins Lapdle for everyone.",
  },
  login: {
    h1: "Save your progress",
    description: "Sign in to Lapdle to keep your racing name, your streak and your car on every phone and computer. Playing stays free, without an account.",
    text: "Sign in to keep your racing name, your streak and your car on every phone and computer. Playing stays free, without an account.",
  },
  profile: {
    h1: "Your profile",
    description: "Your Lapdle account: your racing name, the days you raced, your car, your purchases, signing out and deleting the account.",
    text: "Your racing name, the days you raced, your car, your purchases and your account's settings.",
  },
  garage: {
    h1: "Your garage",
    description: "Your Lapdle car: its model, colours, parts and race number, the liveries you have and the ones still to unlock.",
    text: "Your car's model, colours, parts and race number, the liveries you have and the ones still to unlock.",
  },
  privacy: {
    h1: "Privacy",
    description: ACCOUNTS_ON ? "How Lapdle handles data: optional accounts, game progress kept on your device, an anonymous daily leaderboard entry, analytics, and ads and consent." : "How Lapdle handles data: no account, game progress kept on your device, an anonymous daily leaderboard entry, cookieless analytics, and ads and consent.",
    text: ACCOUNTS_ON ? "You can play without an account. Your progress is saved on your device, or in an account if you make one." : "Lapdle has no accounts. Your progress is saved on your device; a finished Daily Quali sends your line with an anonymous device number for the leaderboard. Analytics are cookieless and aggregate.",
  },
  legal: {
    h1: "Legal notice and terms",
    description: "Who runs Lapdle, the terms of use, and the sources and licences behind the circuits and maps.",
    text: "Who runs Lapdle, the terms for playing it, and the sources and licences of the circuit data and maps. Lapdle is an independent game, not affiliated with any racing series, governing body or team.",
  },
};

function GameList({ except }: { except?: GameId }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {GAMES.filter((g) => g.id !== except).map((g) => (
        <li key={g.id} className="py-3">
          <a className={`${link} wide text-[18px]`} href={playHref(g)}>
            {g.name}
          </a>
          <span className="mt-1 block text-[15px] leading-snug text-steel">{g.tagline}</span>
        </li>
      ))}
    </ul>
  );
}

function MoreLinks() {
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-2">
      <a className={link} href={withLang("/how-to-play")}>
        {t("How to play")}
      </a>
      <a className={link} href="/circuits">
        {t("Circuit guides")}
      </a>
      <a className={link} href="/trivia">
        {t("Circuit trivia")}
      </a>
      <a className={link} href="/corners">
        {t("Famous corners")}
      </a>
      <a className={link} href="/learn">
        {t("Learn the racing line")}
      </a>
      <a className={link} href="/about">
        {t("About Lapdle")}
      </a>
    </p>
  );
}

function Hub() {
  return (
    <Page>
      <header>
        <p className="caption">{t("Daily racing games")}</p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{t("Lapdle: the daily racing line challenge")}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">{game("quali").guide.intro}</p>
        <p className="mt-2 text-[15px] text-steel">{t("Free in the browser, no account, no download. A new set every day at midnight.")}</p>
      </header>
      <Section title={t("Today's games")}>
        <GameList />
      </Section>
      <GameAbout id="quali" className="space-y-8" />
      <MoreLinks />
    </Page>
  );
}

function GamePage({ id }: { id: GameId }) {
  const g = game(id);
  return (
    <Page>
      <header>
        <p className="caption">
          <a className={link} href={withLang("/")}>
            Lapdle
          </a>
        </p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{g.name}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">{g.blurb}</p>
        <p className="mt-2 text-[15px] text-steel">{g.cadence === "daily" ? t("A new round every day at midnight, the same for everyone.") : t("Play as often as you like.")}</p>
      </header>
      <GameAbout id={id} className="space-y-8" />
      <Section title={t("More to play")}>
        <GameList except={id} />
      </Section>
      <MoreLinks />
    </Page>
  );
}

function Corner() {
  return (
    <Page>
      <header>
        <p className="caption">
          <a className={link} href={withLang("/")}>
            Lapdle
          </a>
        </p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{t("Corner of the week")}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">
          {t("One famous corner a week. Set your line through it as often as you like and get as close as you can to the perfect time through that corner.")}
        </p>
      </header>
      <Section title={t("How it works")}>
        <p>{t("Each week, from Monday to Sunday, Lapdle picks one of the best-known corners in racing: La Source, Tarzan, the Parabolica, Sainte Dévote and others, traced from the real circuit. The rest of the lap runs on the perfect line, so everyone arrives at the corner at the same speed, and you only decide what happens inside it.")}</p>
        <p>{t("You set where the car brakes, how deep it turns in, where it touches the apex and how early it gets back on the power. The car then drives your line with the same physics as the Daily Quali, and the score is the time you lose to the perfect line through that corner alone.")}</p>
        <p>{t("You can try as often as you like. Your best run of the week is the one that counts, and it earns a medal the closer it gets to the perfect line. A new corner arrives every Monday.")}</p>
      </Section>
      <Section title={t("Famous corner guides")}>
        <p>{t("Every corner in the rotation has a guide: where it is and why it is famous, how to drive it, the mistakes to avoid, and the corner in numbers from Lapdle's own physics.")}</p>
        <p>
          <a className={link} href="/corners">
            {t("Famous corners")}
          </a>
        </p>
      </Section>
      <Section title={t("More to play")}>
        <GameList />
      </Section>
      <MoreLinks />
    </Page>
  );
}

const localDate = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(LANG === "es" ? "es" : "en-GB", { ...opts, timeZone: "UTC" });

/** /champions in the static HTML: every past winner and how to join them (the 3D hall itself needs the app). */
function ChampionsText() {
  return (
    <>
      <Section title={t("The champions")}>
        <ul className="divide-y divide-line border-y border-line">
          {CHAMPIONS.map((c) => (
            <li key={c.month} className="py-3">
              <span className="wide text-[18px] text-paint">
                {localDate(`${c.month}-15`, { month: "long", year: "numeric" })}: {c.name}
              </span>
              <span className="mt-1 block text-[15px] leading-snug text-steel">
                {t("{n} Grands Prix.", { n: c.gps })} {t(c.note)}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("How to join them")}>
        <p>{t("The Championship runs from the 1st to the last day of the month. A Grand Prix is a day you play a daily game. The driver with the most Grands Prix wins.")}</p>
        <p>{t("From 10 December 2026, a day with the complete set (all five daily games finished, as below) counts as two Grands Prix.")}</p>
        <p>{t("The champion picks their car's colours and race number, and can send us a photo for the portrait on the wall behind it.")}</p>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <a className={link} href={withLang("/championship")}>
            {t("This month's standings")}
          </a>
          <a className={link} href={withLang("/prize-rules")}>
            {t("Prize rules")}
          </a>
        </p>
      </Section>
    </>
  );
}

/** /numbers in the static HTML: what the live totals count, and the numbers that don't change by the hour. */
function NumbersText() {
  return (
    <>
      <Section title={t("What is counted")}>
        <p>{t("A player is a device that finished a daily game that day. The totals are anonymous: no names, no ids. The live page shows the players today, the best day so far, the days played by everyone added up, and a bar for each of the last 30 days.")}</p>
      </Section>
      <Section title={t("So far")}>
        <p>{t("Lapdle launched on {date} with one game, the Daily Quali. In November 2026 almost 7,000 drivers played, and on 29 November more than 3,200 raced in a single day.", { date: localDate(LAUNCH, { day: "numeric", month: "long", year: "numeric" }) })}</p>
        <p>{t("Today there are {games} games to play, {daily} of them new every day, on {circuits} real circuits.", { games: GAMES.length, daily: GAMES.filter((g) => g.cadence === "daily").length, circuits: GUIDE_CIRCUITS.length })}</p>
      </Section>
    </>
  );
}

function Info({ page }: { page: InfoPage }) {
  const p = INFO[page];
  return (
    <Page>
      <header>
        <p className="caption">
          <a className={link} href={withLang("/")}>
            Lapdle
          </a>
        </p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{t(p.h1)}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">{t(p.text)}</p>
      </header>
      {page === "champions" && <ChampionsText />}
      {page === "numbers" && <NumbersText />}
      <MoreLinks />
    </Page>
  );
}

/** The app's own addresses that get a static page (every public route). */
export const LANDING_ROUTES = PUBLIC_ROUTES;

/** A route's static page, title and description. */
export function landing(route: string): { node: React.ReactNode; title: string; description: string } {
  const quali = game("quali");
  if (route === "/") return { node: <Hub />, title: quali.title, description: quali.blurb };
  if (route === "/corner")
    return {
      node: <Corner />,
      title: t("Corner of the week: master one famous corner | Lapdle"),
      description: t("One famous corner a week from a real circuit. Set your line through it as often as you like and chase the perfect time. Free, no sign-up."),
    };
  const club = /^\/club\/([a-z0-9-]+)$/.exec(route)?.[1];
  if (club && club in CLUBS)
    return {
      node: (
        <div className="mx-auto max-w-[68ch] px-4 pt-8 pb-16 md:px-8">
          <p className="text-[14px] text-steel">{t("Club leaderboard")}</p>
          <h1 className="wide mt-1 text-[clamp(34px,7vw,58px)] leading-none text-paint">{CLUBS[club]}</h1>
          <p className="mt-3 text-[15px] leading-snug text-steel">{t("Today's Daily Quali with only the club's members on it. Join with your racing name, then race the daily lap as usual.")}</p>
          <MoreLinks />
        </div>
      ),
      title: t("{club}: the club leaderboard | Lapdle", { club: CLUBS[club] }),
      description: t("Today's Daily Quali with only the club's members on it. Join with your racing name, then race the daily lap as usual."),
    };
  const key = route.slice(1);
  if (key in PAGES) {
    const page = key as InfoPage;
    // the privacy page and the legal notice in full, as the app shows them, with the links home
    if (page === "privacy" || page === "legal")
      return {
        node: (
          <>
            {page === "privacy" ? <Privacy /> : <Legal />}
            <div className="mx-auto max-w-[68ch] px-4 pb-16 md:px-8">
              <MoreLinks />
            </div>
          </>
        ),
        title: t(PAGES[page]),
        description: t(INFO[page].description),
      };
    return { node: <Info page={page} />, title: t(PAGES[page]), description: t(INFO[page].description) };
  }
  const g = GAMES.find((x) => x.route === route);
  if (!g) throw new Error(`no static page for ${route}`);
  return { node: <GamePage id={g.id} />, title: g.title, description: `${g.blurb} ${t("Free, no sign-up.")}` };
}
