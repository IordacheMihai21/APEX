/**
 * Build-time rendering of the content pages (How to play, Circuits, About) and the
 * app's own pages (see content/Landing.tsx) to static
 * HTML, so search engines and link previews get the full text without running
 * JavaScript. Built with `vite build --ssr` and used by scripts/prerender.mjs;
 * in the browser the app takes over and renders the same page.
 */
import { renderToString } from "react-dom/server";
import { About, Contact, Press, HowToPlayGuide, HowToPlayIndex } from "../content/Guides";
import { PrizeRules } from "../content/PrizeRules";
import { CircuitGuide, CircuitsIndex } from "../content/Circuits";
import { TriviaIndex, TriviaQuiz } from "../content/Trivia";
import { LearnArticle, LearnIndex } from "../content/Learn";
import { CornerGuide, CornersIndex } from "../content/Corners";
import { Updates } from "../content/Updates";
import { contentMeta, parseContent } from "../content/meta";
import { ChevronLeft } from "../ui/icons";
import { CONTENT_ROUTES, NOINDEX_ROUTES } from "../games/registry";
import { LANDING_ROUTES, landing } from "../content/Landing";
import { t, withLang } from "../i18n";

export { hasSpanish, indexedSpanish } from "../i18n";

/** The app's frame around a page (the header as the app draws it, with a link back to the grid). */
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] overflow-hidden">
      <header className="flex h-[52px] items-stretch justify-between border-b border-line bg-night pt-[env(safe-area-inset-top)]">
        <div className="flex min-w-0 items-stretch">
          <a href={withLang("/")} className="back grid w-12 shrink-0 place-items-center border-r border-line text-paint" aria-label={t("Back to the grid")}>
            <ChevronLeft />
          </a>
          <div className="flex min-w-0 items-center gap-3 px-3">
            <a href={withLang("/")} className="wide text-[17px] leading-none tracking-[0.02em] text-paint sm:text-[20px]">
              LAPDLE
            </a>
          </div>
        </div>
      </header>
      <main className="relative min-h-0">{children}</main>
    </div>
  );
}

export const routes = CONTENT_ROUTES;
/** The app's own pages (hub, games, archive, records…): static text the app replaces when it starts. */
export const landingRoutes = LANDING_ROUTES;

export function renderLanding(path: string): { html: string; title: string; description: string; noindex: boolean } {
  const { node, title, description } = landing(path);
  return { html: renderToString(<Frame>{node}</Frame>), title, description, noindex: NOINDEX_ROUTES.includes(path) };
}

export function render(path: string): { html: string; title: string; description: string } {
  const c = parseContent(path);
  if (!c) throw new Error(`not a content page: ${path}`);
  const page =
    c.page === "about" ? <About /> : c.page === "contact" ? <Contact /> : c.page === "press" ? <Press /> : c.page === "prize-rules" ? <PrizeRules /> : c.page === "updates" ? <Updates /> : c.page === "circuits" ? (
        c.id ? <CircuitGuide id={c.id} /> : <CircuitsIndex />
      ) : c.page === "corners" ? (
        c.slug ? <CornerGuide slug={c.slug} /> : <CornersIndex />
      ) : c.page === "learn" ? (
        c.slug ? <LearnArticle slug={c.slug} /> : <LearnIndex />
      ) : c.page === "trivia" ? (
        c.id ? <TriviaQuiz id={c.id} /> : <TriviaIndex />
      ) : c.game ? <HowToPlayGuide id={c.game} /> : <HowToPlayIndex />;
  return { html: renderToString(<Frame>{page}</Frame>), ...contentMeta(c) };
}
