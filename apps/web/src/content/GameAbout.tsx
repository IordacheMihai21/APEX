import { type GameId, game } from "../games/registry";
import { LANG, t, withLang } from "../i18n";
import { article } from "./articles";
import { GAME_ABOUT } from "./gameText";
import { Section, link } from "./Guides";
import { ChevronDown } from "../ui/icons";

/**
 * A page of text under each game, in the app and in its static page: what the game is about in the real sport, how
 * it works, how it's scored, tips, and where to read more. No browser state, so the build renders the same markup.
 * In the app the parts are folded, one row each (the text stays in the page); the static pages (`open`) show it all.
 */
export function GameAbout({ id, open = false }: { id: GameId; open?: boolean }) {
  const g = game(id);
  const more = GAME_ABOUT[id];
  const Part = open ? Section : Fold;
  return (
    <div className={open ? "space-y-8" : "mx-auto max-w-[68ch] px-4 pt-10 pb-12 md:px-8"}>
      <Part title={t("About {game}", { game: g.name })}>
        <p>{g.guide.intro}</p>
        {more.about.map((p) => (
          <p key={p}>{t(p)}</p>
        ))}
      </Part>
      {g.howTo && (
        <Part title={t("How it works")}>
          <ol className="list-decimal space-y-2 pl-5 marker:text-ink">
            {g.howTo.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Part>
      )}
      <Part title={t("Scoring")}>
        <p>{g.guide.scoring}</p>
      </Part>
      <Part title={t("Tips")}>
        <ul className="list-disc space-y-2 pl-5 marker:text-ink">
          {g.guide.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </Part>
      <Part title={t("Read more")}>
        <ul className="space-y-2">
          <li>
            <a className={link} href={withLang(`/how-to-play/${id}`)}>
              {t("Rules, scoring and tips for {game}", { game: g.name })}
            </a>
          </li>
          {/* the Learn articles and circuit guides are in English only */}
          {more.learn.map((slug) => (
            <li key={slug}>
              <a className={link} href={`/learn/${slug}`} hrefLang={LANG === "es" ? "en" : undefined}>
                {article(slug)!.title}
              </a>
            </li>
          ))}
          <li>
            <a className={link} href="/circuits" hrefLang={LANG === "es" ? "en" : undefined}>
              {t("Circuit guides")}
            </a>
          </li>
        </ul>
      </Part>
    </div>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-t border-line last:border-b">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 py-3 [&::-webkit-details-marker]:hidden">
        <h2 className="wide text-[17px] leading-tight text-paint">{title}</h2>
        <ChevronDown className="h-4 w-4 shrink-0 text-steel transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-3 pb-6 text-[16px] leading-relaxed text-paint/85">{children}</div>
    </details>
  );
}
