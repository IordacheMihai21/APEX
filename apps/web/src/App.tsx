import { HolidayLights, Wordmark } from "./ui/HolidayLights";
import { Suspense, lazy, useCallback, useEffect, useState, useRef } from "react";
import { ChallengeBanner } from "./ui/ChallengeBanner";
import { Pitlane } from "./ui/Pitlane";
import { InAppBanner, RestoreArrival } from "./ui/Restore";
import { CLUBS, GAME_PAGES, type GameId, type GamePage, type InfoPage, PAGES, game } from "./games/registry";
import { type ContentPage, contentMeta, contentPath, parseContent } from "./content/meta";
import { flushSync } from "react-dom";
import { colourBlind, setColourBlind } from "./game/palette";
import { CATALOG, loadScenery, loadTrack } from "./game/catalog";
import type { Condition } from "@apex/engine";
import type { Mode } from "./game/game";
import { CONDITION_NAME, dailyCondition, dailyNumber, dailyTrack, loadDaily } from "./modes/daily";
import { standalone } from "./install";
import { currentTrack, loadSeason, newSeason } from "./modes/season";
import { type HubAction, Hub } from "./ui/Hub";
import { ADS_ON, AdSlot, adShows } from "./ui/Ads";
import { Stats } from "./ui/Stats";
import { decodeChallenge } from "./modes/challenge";
import { ChevronLeft, ColourBlind, MenuIcon, Person } from "./ui/icons";
import { ACCOUNTS_ON, signedIn } from "./online";
import { Menu } from "./ui/Menu";
import { DailySummary, Loading, TrackPicker } from "./Dialogs";
import { fromAds, pageview } from "./analytics";
import { stripLang, t, withLang } from "./i18n";
import { weeklyCorner } from "./modes/corner";

// The hub is all a first visit needs; the race (engine, renderer, scenery) and
// the minigames load when they're opened, and the race is fetched early while idle.
// A tab left open across a deploy asks for chunk names that no longer exist:
// reload once to pick up the new build, rather than showing a broken screen.
function fresh<T>(load: () => Promise<T>): Promise<T> {
  return load().then(
    (m) => {
      sessionStorage.removeItem("apex.reloaded");
      return m;
    },
    (err) => {
      if (sessionStorage.getItem("apex.reloaded")) throw err;
      sessionStorage.setItem("apex.reloaded", "1");
      location.reload();
      return new Promise<T>(() => {});
    },
  );
}
const loadPlay = () => fresh(() => import("./Play"));
const Play = lazy(() => loadPlay().then((m) => ({ default: m.Play })));
const Reaction = lazy(() => fresh(() => import("./ui/Reaction")).then((m) => ({ default: m.Reaction })));
const Mystery = lazy(() => fresh(() => import("./ui/Mystery")).then((m) => ({ default: m.Mystery })));
const Legal = lazy(() => fresh(() => import("./ui/Legal")).then((m) => ({ default: m.Legal })));
const Privacy = lazy(() => fresh(() => import("./ui/Privacy")).then((m) => ({ default: m.Privacy })));
const Archive = lazy(() => fresh(() => import("./ui/Archive")).then((m) => ({ default: m.Archive })));
const PitStop = lazy(() => fresh(() => import("./ui/PitStop")).then((m) => ({ default: m.PitStop })));
const About = lazy(() => fresh(() => import("./content/Guides")).then((m) => ({ default: m.About })));
const PrizeRules = lazy(() => fresh(() => import("./content/PrizeRules")).then((m) => ({ default: m.PrizeRules })));
const Contact = lazy(() => fresh(() => import("./content/Guides")).then((m) => ({ default: m.Contact })));
const Press = lazy(() => fresh(() => import("./content/Guides")).then((m) => ({ default: m.Press })));
const HowToPlayIndex = lazy(() => fresh(() => import("./content/Guides")).then((m) => ({ default: m.HowToPlayIndex })));
const HowToPlayGuide = lazy(() => fresh(() => import("./content/Guides")).then((m) => ({ default: m.HowToPlayGuide })));
const CircuitsIndex = lazy(() => fresh(() => import("./content/Circuits")).then((m) => ({ default: m.CircuitsIndex })));
const CircuitGuide = lazy(() => fresh(() => import("./content/Circuits")).then((m) => ({ default: m.CircuitGuide })));
const MakeCorner = lazy(() => fresh(() => import("./ui/MakeCorner")).then((m) => ({ default: m.MakeCorner })));
const LearnIndex = lazy(() => fresh(() => import("./content/Learn")).then((m) => ({ default: m.LearnIndex })));
const Updates = lazy(() => fresh(() => import("./content/Updates")).then((m) => ({ default: m.Updates })));
const CornersIndex = lazy(() => fresh(() => import("./content/Corners")).then((m) => ({ default: m.CornersIndex })));
const CornerGuide = lazy(() => fresh(() => import("./content/Corners")).then((m) => ({ default: m.CornerGuide })));
const LearnArticle = lazy(() => fresh(() => import("./content/Learn")).then((m) => ({ default: m.LearnArticle })));
const TriviaIndex = lazy(() => fresh(() => import("./content/Trivia")).then((m) => ({ default: m.TriviaIndex })));
const TriviaQuiz = lazy(() => fresh(() => import("./content/Trivia")).then((m) => ({ default: m.TriviaQuiz })));
const Records = lazy(() => fresh(() => import("./ui/Records")).then((m) => ({ default: m.Records })));
const ChampionshipPage = lazy(() => fresh(() => import("./ui/Leaderboards")).then((m) => ({ default: m.ChampionshipPage })));
const HallOfChampions = lazy(() => fresh(() => import("./ui/HallOfChampions")).then((m) => ({ default: m.HallOfChampions })));
const SiteStats = lazy(() => fresh(() => import("./ui/SiteStats")).then((m) => ({ default: m.SiteStats })));
const Wrapped = lazy(() => fresh(() => import("./ui/Wrapped")).then((m) => ({ default: m.Wrapped })));
const AccountPage = lazy(() => fresh(() => import("./ui/Account")).then((m) => ({ default: m.AccountPage })));
const GaragePage = lazy(() => fresh(() => import("./ui/GaragePage")).then((m) => ({ default: m.GaragePage })));
const FastestPage = lazy(() => fresh(() => import("./ui/Leaderboards")).then((m) => ({ default: m.FastestPage })));
const ClubPage = lazy(() => fresh(() => import("./ui/Leaderboards")).then((m) => ({ default: m.ClubPage })));
const Team = lazy(() => fresh(() => import("./ui/Team")).then((m) => ({ default: m.Team })));
const OrderCorners = lazy(() => fresh(() => import("./ui/OrderCorners")).then((m) => ({ default: m.OrderCorners })));
const SpeedTrap = lazy(() => fresh(() => import("./ui/SpeedTrap")).then((m) => ({ default: m.SpeedTrap })));
const Lineup = lazy(() => fresh(() => import("./ui/Lineup")).then((m) => ({ default: m.Lineup })));
const DeepCut = lazy(() => fresh(() => import("./ui/DeepCut")).then((m) => ({ default: m.DeepCut })));
const PaddockGrid = lazy(() => fresh(() => import("./ui/PaddockGrid")).then((m) => ({ default: m.PaddockGrid })));
const GridContexto = lazy(() => fresh(() => import("./ui/GridContexto")).then((m) => ({ default: m.GridContexto })));
const AerialView = lazy(() => fresh(() => import("./ui/AerialView")).then((m) => ({ default: m.AerialView })));
const HigherLower = lazy(() => fresh(() => import("./ui/HigherLower")).then((m) => ({ default: m.HigherLower })));

/** A screen with its own address: a game's page or an info page (both declared in games/registry). */
type Mini = GamePage | InfoPage;
type Screen = { kind: "hub" } | { kind: "about" } | { kind: "contact" } | { kind: "press" } | { kind: "prize-rules" } | { kind: "howto"; game?: GameId } | { kind: "circuits"; id?: string } | { kind: "trivia"; id?: string } | { kind: "learn"; slug?: string } | { kind: "corners"; slug?: string } | { kind: "updates" } | { kind: "reaction" } | { kind: "mystery" } | { kind: "higher-lower" } | { kind: "make-the-corner" } | { kind: "corner-order" } | { kind: "speed-trap" } | { kind: "line-up" } | { kind: "aerial" } | { kind: "backmarker" } | { kind: "grid-contexto" } | { kind: "paddock-grid" } | { kind: "pit-stop" } | { kind: "archive" } | { kind: "records" } | { kind: "championship" } | { kind: "champions" } | { kind: "numbers" } | { kind: "fastest" } | { kind: "team" } | { kind: "wrapped" } | { kind: "login" } | { kind: "profile" } | { kind: "garage" } | { kind: "club"; id: string } | { kind: "privacy" } | { kind: "legal" } | { kind: "play"; mode: Mode; trackId: string; nonce?: number; challenge?: number[]; watch?: boolean; day?: string; condition?: Condition };

/** A practice link (?play=practice&track=…&cond=…), as the circuit guides use. */
function practiceFromQuery(search: string): Screen | null {
  const q = new URLSearchParams(search);
  const track = q.get("track");
  if (q.get("play") !== "practice" || !CATALOG.some((t) => t.id === track)) return null;
  const cond = q.get("cond");
  return { kind: "play", mode: "practice", trackId: track!, condition: cond === "wet" || cond === "lowdf" ? cond : undefined };
}

function initialScreen(): Screen {
  const q = new URLSearchParams(location.search);
  const vs = decodeChallenge(q.get("vs"));
  if (vs) return { kind: "play", mode: "practice", trackId: vs.trackId, challenge: vs.knots };
  const practice = practiceFromQuery(location.search);
  if (practice) return practice;
  const fromPath = screenFromPath(location.pathname);
  if (fromPath && fromPath.kind !== "hub") return fromPath;
  // an ad shows Make the corner and a click lands in the app's own browser, which waits on every extra screen:
  // straight into today's corner, the home page one tap back
  if (fromAds() && fromPath?.kind === "hub") return { kind: "make-the-corner" };
  const path = stripLang(location.pathname).replace(/\/$/, "").slice(1) || q.get("play");
  if (path === "corner") return { kind: "play", mode: "corner", trackId: weeklyCorner().trackId };
  if (path && isMini(path)) return { kind: path };
  // the installed app's "Daily Quali" shortcut
  if (path === "daily") return { kind: "play", mode: "daily", trackId: loadDaily().trackId };
  return { kind: "hub" };
}

const isMini = (k: string): k is Mini => (GAME_PAGES as readonly string[]).includes(k) || k in PAGES;
/** The screen an address leads to (pages with their own path; query-string links are read in initialScreen). */
function screenFromPath(pathname: string): Screen | null {
  const p = stripLang(pathname).replace(/^\/+|\/+$/g, "");
  if (p === "") return { kind: "hub" };
  if (p === "corner") return { kind: "play", mode: "corner", trackId: weeklyCorner().trackId };
  if (isMini(p)) return { kind: p };
  const club = /^club\/([a-z0-9-]+)$/.exec(p)?.[1];
  if (club && club in CLUBS) return { kind: "club", id: club };
  const c = parseContent(p);
  if (c) return c.page === "about" ? { kind: "about" } : c.page === "contact" ? { kind: "contact" } : c.page === "press" ? { kind: "press" } : c.page === "prize-rules" ? { kind: "prize-rules" } : c.page === "updates" ? { kind: "updates" } : c.page === "circuits" ? { kind: "circuits", id: c.id } : c.page === "trivia" ? { kind: "trivia", id: c.id } : c.page === "learn" ? { kind: "learn", slug: c.slug } : c.page === "corners" ? { kind: "corners", slug: c.slug } : { kind: "howto", game: c.game };
  return null;
}
function asContent(s: Screen): ContentPage | null {
  if (s.kind === "about") return { page: "about" };
  if (s.kind === "contact") return { page: "contact" };
  if (s.kind === "press") return { page: "press" };
  if (s.kind === "prize-rules") return { page: "prize-rules" };
  if (s.kind === "howto") return { page: "howto", game: s.game };
  if (s.kind === "circuits") return { page: "circuits", id: s.id };
  if (s.kind === "trivia") return { page: "trivia", id: s.id };
  if (s.kind === "learn") return { page: "learn", slug: s.slug };
  if (s.kind === "updates") return { page: "updates" };
  if (s.kind === "corners") return { page: "corners", slug: s.slug };
  return null;
}

/** The page title of a screen with its own address. */
const miniTitle = (k: Mini) => (k in PAGES ? t(PAGES[k as InfoPage]) : game(k as GamePage).title);

const MODE_LABEL: Record<Mode, string> = { daily: t("Daily Quali"), season: t("Perfect Season"), practice: t("Free Practice"), corner: t("Corner of the week") };

export function App() {
  const [screen, setScreenNow] = useState<Screen>(initialScreen);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(() => void loadPlay().catch(() => {}));
    // the garage page does this itself, before it opens
    if (signedIn() && screen.kind !== "garage") idle(() => void import("./account").then((m) => m.syncAccount()).catch(() => {}));
    // the installed app keeps today's circuit at hand, so the Daily Quali plays offline too
    if (standalone()) idle(() => void Promise.all([loadTrack(dailyTrack()), loadScenery(dailyTrack())]).catch(() => {}));
  }, []);
  // Grid <-> circuit goes through the cut (a slanted wipe) where view transitions exist.
  const setScreen = (next: Screen) => {
    type Transition = { ready: Promise<void>; finished: Promise<void> };
    const doc = document as Document & { startViewTransition?: (cb: () => void | Promise<void>) => Transition };
    if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return setScreenNow(next);
    // the new screen's code is in hand before the cut starts (the race is usually
    // prefetched already), so the wipe never lands on a loading state
    const code = next.kind === "play" ? loadPlay() : Promise.resolve();
    code.then(
      () => {
        const t = doc.startViewTransition!(() => flushSync(() => setScreenNow(next)));
        // a transition interrupted by another navigation is fine; the state change still lands
        t.ready.catch(() => {});
        t.finished.catch(() => {});
      },
      () => setScreenNow(next),
    );
  };
  const [picking, setPicking] = useState(false);
  const [summary, setSummary] = useState(false);
  const [stats, setStats] = useState(false);

  useEffect(() => {
    const url = new URL(location.href);
    url.search = "";
    const mini = isMini(screen.kind) ? screen.kind : null;
    const corner = screen.kind === "play" && screen.mode === "corner";
    const content = asContent(screen);
    url.pathname = withLang(mini ? `/${mini}` : corner ? "/corner" : content ? contentPath(content) : screen.kind === "club" ? `/club/${screen.id}` : "/");
    document.title = screen.kind === "club" ? t("{club}: the club leaderboard | Lapdle", { club: CLUBS[screen.id] }) : content ? contentMeta(content).title : mini ? miniTitle(mini) : corner ? t("Corner of the week: {corner} | Lapdle", { corner: weeklyCorner().name }) : game("quali").title;
    // each page is its own canonical address (practice and challenge links point back at the page they belong to)
    const canonical = `https://lapdle.com${url.pathname === "/" ? "/" : url.pathname}`;
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", canonical);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", canonical);
    if (screen.kind === "play" && screen.mode === "practice") {
      url.searchParams.set("play", "practice");
      url.searchParams.set("track", screen.trackId);
      if (screen.condition && screen.condition !== "dry") url.searchParams.set("cond", screen.condition);
    }
    // history: the grid is one entry, any game or page sits one entry above it, so a phone's
    // Back (or the browser's) returns to the grid instead of leaving the site, even when the
    // visit started on a deep link like /mystery
    const at = (history.state as { lapdle?: string } | null)?.lapdle;
    if (screen.kind === "hub") {
      if (at === "screen") history.back();
      else history.replaceState({ lapdle: "hub" }, "", url);
    } else if (at === "screen") history.replaceState({ lapdle: "screen" }, "", url);
    else {
      if (at !== "hub") history.replaceState({ lapdle: "hub" }, "", withLang("/"));
      history.pushState({ lapdle: "screen" }, "", url);
    }
    pageview();
  }, [screen]);

  // Back from a game or page lands on the grid entry: show the grid
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      if ((e.state as { lapdle?: string } | null)?.lapdle !== "screen") {
        setPicking(false);
        setStats(false);
        setSummary(false);
        setScreenNow({ kind: "hub" });
      }
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  // links in content pages and elsewhere: an anchor to one of the app's own pages opens it in place
  useEffect(() => {
    const on = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target || a.origin !== location.origin || a.hasAttribute("download")) return;
      const next = practiceFromQuery(a.search) ?? screenFromPath(a.pathname);
      if (!next) return;
      e.preventDefault();
      setScreen(next);
      document.querySelector("main [class*='overflow-y-auto']")?.scrollTo({ top: 0 });
    };
    document.addEventListener("click", on);
    return () => document.removeEventListener("click", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Play next" on a minigame's finish card
  const goRef = useRef<(to: string) => void>(() => {});
  goRef.current = (to: string) => (to === "quali" ? act({ kind: "daily" }) : isMini(to) ? setScreen({ kind: to }) : undefined);
  useEffect(() => {
    const on = (e: Event) => goRef.current((e as CustomEvent<string>).detail);
    window.addEventListener("lapdle:go", on);
    return () => window.removeEventListener("lapdle:go", on);
  }, []);

  const act = (a: HubAction) => {
    if (a.kind === "daily") setScreen({ kind: "play", mode: "daily", trackId: loadDaily().trackId });
    else if (a.kind === "daily-summary") setSummary(true);
    else if (a.kind === "practice") setPicking(true);
    else if (a.kind === "mini") setScreen({ kind: a.game });
    else if (a.kind === "corner") setScreen({ kind: "play", mode: "corner", trackId: weeklyCorner().trackId });
    else if (a.kind === "stats") setStats(true);
    else if (a.kind === "practice-track") setScreen({ kind: "play", mode: "practice", trackId: a.trackId });
    else {
      const store = a.fresh ? newSeason() : loadSeason();
      setScreen({ kind: "play", mode: "season", trackId: currentTrack(store.run!) });
    }
  };

  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const [cb, setCb] = useState(colourBlind);
  const toggleColourBlind = () => {
    setColourBlind(!cb);
    setCb(!cb);
  };


  // AdSense asks for ads well away from games that are played with the mouse
  // (150 px or more): the side rails stay off the race screen, where you drag
  // points across the whole map, and show everywhere else.
  // no ads while racing, nor on the archive and records (the player's own data, little text of their own)
  const adFree = screen.kind === "play" || screen.kind === "archive" || screen.kind === "records" || screen.kind === "team" || screen.kind === "club" || screen.kind === "wrapped" || screen.kind === "login" || screen.kind === "profile" || screen.kind === "garage";
  const rails = ADS_ON && !adFree;
  const track = screen.kind === "play" ? CATALOG.find((t) => t.id === screen.trackId) : null;

  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] overflow-hidden select-none">
      <header className="relative flex h-[52px] items-stretch justify-between border-b border-line bg-night pt-[env(safe-area-inset-top)]">
        {/* Winter Paddock: a string of lights along the top of the bar, inside it */}
        <HolidayLights className="hd-lights-header" count={60} />
        <div className="flex min-w-0 items-stretch">
          {screen.kind === "hub" ? (
            <button onClick={() => setMenu(true)} className="grid w-12 shrink-0 place-items-center border-r border-line text-paint transition-colors hover:bg-graphite active:bg-graphite" aria-label={t("Open the menu")} aria-expanded={menu}>
              <MenuIcon />
            </button>
          ) : (
            <button onClick={() => setScreen({ kind: "hub" })} className="back grid w-12 shrink-0 place-items-center border-r border-line text-paint transition-colors hover:bg-graphite active:bg-graphite" aria-label={t("Back to the grid")}>
              <ChevronLeft />
            </button>
          )}
          {screen.kind !== "hub" && (
            <div className="flex min-w-0 items-center gap-3 px-3">
              <button onClick={() => setScreen({ kind: "hub" })} className="wide text-[17px] leading-none tracking-[0.02em] text-paint sm:text-[20px]" aria-label={t("Lapdle home")}>
                <Wordmark />
              </button>
              {track && screen.kind === "play" && (
                <div className="min-w-0 leading-tight">
                  <div className="caption truncate">
                    {screen.day ? t("Archive, quali No. {n}", { n: dailyNumber(screen.day) }) : MODE_LABEL[screen.mode]}
                    {screen.mode === "daily" && dailyCondition(screen.day) !== "dry" ? `, ${t(CONDITION_NAME[dailyCondition(screen.day)]).toLowerCase()}` : ""}
                    {screen.mode === "practice" && screen.condition && screen.condition !== "dry" ? `, ${t(CONDITION_NAME[screen.condition]).toLowerCase()}` : ""}
                  </div>
                  <div className="truncate text-[14px] font-bold text-paint">{track.name}</div>
                </div>
              )}
            </div>
          )}
        </div>
        {/* on the home screen the wordmark sits in the middle, right above the Today bar */}
        {screen.kind === "hub" && (
          <button onClick={() => document.querySelector("main .hub")?.scrollTo({ top: 0, behavior: "smooth" })} className="wide absolute top-[env(safe-area-inset-top)] bottom-0 left-1/2 -translate-x-1/2 text-[19px] leading-none tracking-[0.02em] text-paint sm:text-[22px]" aria-label={t("Lapdle home")}>
            <Wordmark />
          </button>
        )}
        <span className="flex">
        {ACCOUNTS_ON && (
          <a href={withLang(signedIn() ? "/garage" : "/login")} aria-label={signedIn() ? t("Your garage") : t("Sign in")} title={signedIn() ? t("Your garage") : t("Sign in")} className={`grid w-12 shrink-0 place-items-center border-l border-line hover:bg-graphite ${signedIn() ? "text-ink" : "text-steel"}`}>
            <Person />
          </a>
        )}
        <button
          onClick={toggleColourBlind}
          aria-pressed={cb}
          aria-label={cb ? t("Colour-blind colours on. Turn off") : t("Colour-blind colours off. Turn on")}
          title={cb ? t("Colour-blind colours: on") : t("Colour-blind colours: off")}
          className={`grid w-12 shrink-0 place-items-center border-l border-line hover:bg-graphite ${cb ? "text-ink" : "text-steel"}`}
        >
          <ColourBlind />
        </button>
        </span>
      </header>

      <div className={`grid min-h-0 grid-cols-[minmax(0,1fr)] ${rails ? "xl:grid-cols-[176px_minmax(0,1fr)_176px] 2xl:grid-cols-[316px_minmax(0,1fr)_316px]" : ""}`}>
      {rails && (
        <aside aria-label={t("Advertisement")} className="hidden min-h-0 border-r border-line bg-night px-2 xl:flex xl:items-center">
          <AdSlot kind="rail" className="w-full" />
        </aside>
      )}
      <main className="relative min-h-0 [view-transition-name:stage]">
        <InAppBanner />
        <ChallengeBanner screen={screen.kind} />
        <Pitlane />
        <RestoreArrival />
        <Suspense fallback={screen.kind === "play" ? <Loading trackId={screen.trackId} error={null} /> : null}>
        {screen.kind === "hub" ? (
          <Hub onAction={act} />
        ) : screen.kind === "reaction" ? (
          <Reaction onPlayDaily={() => act({ kind: "daily" })} />
        ) : screen.kind === "mystery" ? (
          <Mystery onPlayDaily={() => act({ kind: "daily" })} />
        ) : screen.kind === "about" ? (
          <About />
        ) : screen.kind === "contact" ? (
          <Contact />
        ) : screen.kind === "press" ? (
          <Press />
        ) : screen.kind === "prize-rules" ? (
          <PrizeRules />
        ) : screen.kind === "howto" ? (
          screen.game ? <HowToPlayGuide id={screen.game} /> : <HowToPlayIndex />
        ) : screen.kind === "circuits" ? (
          screen.id ? <CircuitGuide id={screen.id} /> : <CircuitsIndex />
        ) : screen.kind === "corners" ? (
          screen.slug ? <CornerGuide key={screen.slug} slug={screen.slug} /> : <CornersIndex />
        ) : screen.kind === "updates" ? (
          <Updates />
        ) : screen.kind === "learn" ? (
          screen.slug ? <LearnArticle key={screen.slug} slug={screen.slug} /> : <LearnIndex />
        ) : screen.kind === "trivia" ? (
          screen.id ? <TriviaQuiz key={screen.id} id={screen.id} /> : <TriviaIndex />
        ) : screen.kind === "records" ? (
          <Records />
        ) : screen.kind === "championship" ? (
          <ChampionshipPage />
        ) : screen.kind === "champions" ? (
          <HallOfChampions />
        ) : screen.kind === "numbers" ? (
          <SiteStats />
        ) : screen.kind === "fastest" ? (
          <FastestPage />
        ) : screen.kind === "wrapped" ? (
          <Wrapped />
        ) : screen.kind === "login" || screen.kind === "profile" ? (
          <AccountPage />
        ) : screen.kind === "garage" ? (
          <GaragePage onClose={() => setScreen({ kind: "hub" })} />
        ) : screen.kind === "team" ? (
          <Team />
        ) : screen.kind === "club" ? (
          <ClubPage id={screen.id} />
        ) : screen.kind === "legal" ? (
          <Legal />
        ) : screen.kind === "privacy" ? (
          <Privacy />
        ) : screen.kind === "archive" ? (
          <Archive onPlay={(day, trackId) => setScreen({ kind: "play", mode: "daily", trackId, day })} />
        ) : screen.kind === "pit-stop" ? (
          <PitStop onPlayDaily={() => act({ kind: "daily" })} />
        ) : screen.kind === "backmarker" ? (
          <DeepCut />
        ) : screen.kind === "paddock-grid" ? (
          <PaddockGrid />
        ) : screen.kind === "grid-contexto" ? (
          <GridContexto />
        ) : screen.kind === "aerial" ? (
          <AerialView />
        ) : screen.kind === "line-up" ? (
          <Lineup />
        ) : screen.kind === "speed-trap" ? (
          <SpeedTrap />
        ) : screen.kind === "corner-order" ? (
          <OrderCorners />
        ) : screen.kind === "make-the-corner" ? (
          <MakeCorner />
        ) : screen.kind === "higher-lower" ? (
          <HigherLower onPlayDaily={() => act({ kind: "daily" })} />
        ) : (
          <Play
            key={`${screen.mode}:${screen.trackId}:${screen.day ?? ""}:${screen.condition ?? ""}:${screen.nonce ?? 0}`}
            mode={screen.mode}
            trackId={screen.trackId}
            challenge={screen.challenge}
            watch={screen.watch}
            day={screen.day}
            condition={screen.condition}
            onNext={(trackId) => setScreen(trackId ? { kind: "play", mode: screen.mode, trackId, nonce: Date.now() } : screen.day ? { kind: "archive" } : { kind: "hub" })}
          />
        )}
        </Suspense>
      </main>
      {rails && (
        <aside aria-label={t("Advertisement")} className="hidden min-h-0 border-l border-line bg-night px-2 xl:flex xl:items-center">
          <AdSlot kind="rail" className="w-full" />
        </aside>
      )}
      </div>

      {/* phones: a small strip under the page (its own row, so it never covers anything); never while racing, nor on the archive and records */}
      {!adFree && adShows("anchor") && (
        <aside aria-label={t("Advertisement")} className="flex justify-center border-t border-line bg-night pt-1 pb-[max(4px,env(safe-area-inset-bottom))] lg:hidden">
          <AdSlot kind="anchor" />
        </aside>
      )}

      {picking && (
        <TrackPicker
          onPick={(id, condition) => {
            setPicking(false);
            setScreen({ kind: "play", mode: "practice", trackId: id, condition });
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {stats && <Stats onClose={() => setStats(false)} />}
      <Menu open={menu} onClose={closeMenu} onAction={act} />
      {summary && (
        <DailySummary
          onClose={() => setSummary(false)}
          onWatch={() => {
            setSummary(false);
            setScreen({ kind: "play", mode: "daily", trackId: loadDaily().trackId, watch: true });
          }}
        />
      )}
    </div>
  );
}
