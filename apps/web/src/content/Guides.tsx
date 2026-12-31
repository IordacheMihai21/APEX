import { ACCOUNTS_ON } from "../online";
import { OPERATOR, SOCIAL } from "../legal";
import { GAMES, type GameDef, type GameId, game, inSet } from "../games/registry";
import { t, withLang } from "../i18n";

/**
 * The content pages: How to play (an index and one guide per game) and About.
 * Plain components with no browser state, so the build can render them to
 * static HTML for search engines (src/ssg) and the app renders the same
 * markup when the page is opened in the game. Internal links are ordinary
 * anchors; the app turns clicks on them into in-app navigation.
 */

export const link = "text-paint underline decoration-line underline-offset-4 hover:decoration-paint";

export function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <article className="mx-auto max-w-[68ch] space-y-8 px-4 pt-8 pb-16 md:px-8 lg:pt-12">{children}</article>
    </div>
  );
}

/** The guides' author in structured data: the team, never a personal name. */
export const TEAM = { "@type": "Organization", name: "Lapdle Team", url: "https://lapdle.com/about" };

/** "By Lapdle Team · Updated 17 Dec 2026" under a guide's title (the guides are English only). */
export function Byline({ updated }: { updated: string }) {
  const day = new Date(`${updated}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <p className="mt-3 text-[13px] text-steel">
      By{" "}
      <a className={link} href="/about">
        Lapdle Team
      </a>{" "}
      · Updated <time dateTime={updated}>{day}</time>
    </p>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h2 className="wide text-[22px] leading-tight text-paint">{title}</h2>
      <div className="mt-3 space-y-3 text-[16px] leading-relaxed text-paint/85">{children}</div>
    </section>
  );
}

/** Where a game is played: its own page, or the hub for the Daily Quali. */
const playHref = (g: GameDef) => withLang(g.route ?? "/");

export function HowToPlayIndex() {
  return (
    <Page>
      <header>
        <p className="caption">Lapdle</p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{t("How to play")}</h1>
        <p className="mt-4 text-[16px] leading-relaxed text-paint/85">
          {t("Lapdle is a set of short racing games on real circuits, new every day. The Daily Quali is the main event; the others take a minute or two each. Pick a game for its rules, scoring and tips.")}
        </p>
      </header>
      <ul className="divide-y divide-line border-y border-line">
        {GAMES.map((g) => (
          <li key={g.id}>
            <a href={withLang(`/how-to-play/${g.id}`)} className="group flex items-start gap-4 py-4">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="wide text-[20px] leading-tight text-paint">{g.name}</span>
                  {inSet(g) && <span className="bg-ink px-1.5 py-px text-[11px] font-bold tracking-[0.04em] text-night uppercase">{t("Daily")}</span>}
                </span>
                <span className="mt-1 block text-[15px] leading-snug text-steel">{g.guide.intro}</span>
              </span>
              <span className="mt-1 shrink-0 text-[14px] font-semibold text-ink transition-transform group-hover:translate-x-0.5">{t("Guide")} ›</span>
            </a>
          </li>
        ))}
      </ul>
    </Page>
  );
}

export function HowToPlayGuide({ id }: { id: GameId }) {
  const g = game(id);
  const others = GAMES.filter((x) => x.id !== id);
  return (
    <Page>
      <header>
        <p className="caption">
          <a className={link} href={withLang("/how-to-play")}>
            {t("How to play")}
          </a>
        </p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">{g.name}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">{g.guide.intro}</p>
        <p className="mt-2 text-[15px] text-steel">{g.cadence === "daily" ? t("A new round every day at midnight, the same for everyone.") : t("Play as often as you like.")}</p>
      </header>

      {g.howTo && (
        <Section title={t("How it works")}>
          <ol className="space-y-4">
            {g.howTo.steps.map((step, i) => (
              <li key={i} className="grid grid-cols-[28px_1fr] items-start gap-3">
                <span className="wide num grid h-7 w-7 place-items-center bg-ink text-[14px] text-night">{i + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title={t("Scoring")}>
        <p>{g.guide.scoring}</p>
        {g.howTo && <p className="text-steel">{g.howTo.tip}</p>}
      </Section>

      <Section title={t("Tips")}>
        <ul className="list-disc space-y-2 pl-5 marker:text-ink">
          {g.guide.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </Section>

      <div>
        <a href={playHref(g)} className="btn-go cut wide inline-flex items-center justify-center gap-2 bg-ink py-3 pr-10 pl-6 text-[15px] whitespace-nowrap text-night uppercase">
          {t("Play {game}", { game: g.name })}
        </a>
      </div>

      <Section title={t("More guides")}>
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {others.map((o) => (
            <li key={o.id}>
              <a className={link} href={withLang(`/how-to-play/${o.id}`)}>
                {o.name}
              </a>
            </li>
          ))}
        </ul>
      </Section>
    </Page>
  );
}

export function About() {
  return (
    <Page>
      <header>
        <p className="caption">About</p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">Lapdle</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">
          Lapdle is a daily racing line challenge: a set of short, free games on real circuits for anyone who enjoys a good racing line. It plays in the browser, with no account and no download.
        </p>
      </header>

      <Section title="The games">
        <p>Every day brings a new set, the same for everyone, and a few more to play whenever you like.</p>
        <ul className="divide-y divide-line border-y border-line">
          {GAMES.map((g) => (
            <li key={g.id} className="py-3">
              <a className={`${link} font-semibold`} href={`/how-to-play/${g.id}`}>
                {g.name}
              </a>
              <span className="text-steel">: {g.tagline}.</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Who makes Lapdle">
        <p>
          Lapdle is made by a small independent team of motorsport fans in Europe. It started in October 2026 as one game, the Daily Quali, from a simple question: could you learn the racing line by drawing it
          yourself on a real circuit and watching the lap that comes out? Everything since then, from the circuits and the physics to the guides and the 3D laps, is built and written by the same people.
        </p>
        <p>
          It keeps growing with its players. In November 2026 almost 7,000 drivers played, and on 29 November more than 3,200 raced in a single day. Many of the features came from their messages and comments,
          and when the community reached a thousand players a day, a new circuit (Yas Marina) joined for everyone.
        </p>
      </Section>

      <Section title="How scoring works">
        <p>
          In the Daily Quali every driver gets the same circuit, the same conditions and six laps. Each lap is timed by the physics model and compared, corner by corner, with the perfect lap: purple for the
          fastest possible, green for close, yellow and red for time lost. Your best lap sets your place on the day's board and your medal.
        </p>
        <p>
          Each day you play a daily game counts as a Grand Prix in the monthly Championship. The driver with the most Grands Prix at the end of the month wins it, a prize of 25 US dollars and a place in the{" "}
          <a className={link} href="/champions">
            Hall of Champions
          </a>
          . Results are checked on the server, and laps that break the rules are removed.
        </p>
      </Section>

      <Section title="How the circuits are made">
        <p>
          Each circuit is traced from real map data and drawn from above with its kerbs, run-off and surroundings. The car follows your line under a physics model with limits on grip, braking, cornering and power,
          so a better line really is faster. The perfect lap you chase is the fastest line that model can find.
        </p>
        <p>
          Map data is © OpenStreetMap contributors, available under the Open Database License. Circuit names refer to the real venues only; Lapdle is an independent game, not affiliated with any racing series,
          governing body or team.
        </p>
      </Section>

      <Section title="Always changing">
        <p>
          Lapdle is updated every week: new games, new guides and articles, fixes to the circuits and the physics. Every change players can see is listed, newest first, on{" "}
          <a className={link} href="/updates">
            What's new
          </a>
          .
        </p>
      </Section>

      <Section title="Our approach">
        <p>
          The facts in the guides, trivia and quiz games come from public records of the sport: race results, circuit maps and the published regulations. If you find a mistake, tell us and we correct it, and
          the fix shows up on the What's new page.
        </p>
        <p>
          Lapdle asks for no account and sells no data. Your progress stays on your device; a racing name on the standings is optional. Ads, when shown, help pay for the servers and keep every game free.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions, ideas or a bug to report? See all the ways to reach us on the{" "}
          <a className={link} href="/contact">
            contact page
          </a>
          , or write to{" "}
          <a className={link} href="mailto:contact@lapdle.com">
            contact@lapdle.com
          </a>
          . Read how your data is handled in the{" "}
          <a className={link} href="/privacy">
            privacy notice
          </a>
          .
        </p>
      </Section>
    </Page>
  );
}

/** /contact: every way to reach the people who make Lapdle. */
export function Contact() {
  return (
    <Page>
      <header>
        <p className="caption">Contact</p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">Get in touch</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">
          Lapdle is made by a small team, and we read every message. Bugs, ideas, a game that feels too hard or doesn't make sense: tell us, it's how the game gets better.
        </p>
      </header>

      <Section title="Email">
        <p>
          <a className={`${link} font-semibold`} href={`mailto:${OPERATOR.email}`}>
            {OPERATOR.email}
          </a>
        </p>
        <p>We usually answer within a day or two. It's the best place for bug reports (a screenshot helps a lot), a lost racing name, Championship prizes, press and partnerships.</p>
      </Section>

      {SOCIAL.length > 0 && (
        <Section title="Social">
          <p>If it's easier, message us on social media. New clips, Championship results and what's coming next go there first.</p>
          <ul className="divide-y divide-line border-y border-line">
            {SOCIAL.map((s) => (
              <li key={s.id} className="py-3">
                <a className={`${link} font-semibold`} href={s.url} rel="me noopener" target="_blank">
                  {s.name}
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Lost your racing name?">
        <p>
          {ACCOUNTS_ON ? "Without an account, a browser that clears its data can forget you. Sign in to save your name and days, or keep the restore link the standings offer; if you've lost it," : "Lapdle has no accounts, so a browser that clears its data can forget you. Pick a name on the standings and keep the restore link it offers; if you've lost it,"} email us the name and the days you
          played and we'll bring it back.
        </p>
      </Section>

      <Section title="More">
        <p>
          How Lapdle handles your data: the{" "}
          <a className={link} href="/privacy">
            privacy notice
          </a>
          . Terms and the sources of the circuit data:{" "}
          <a className={link} href="/legal">
            legal notice
          </a>
          . Who we are:{" "}
          <a className={link} href="/about">
            about Lapdle
          </a>
          .
        </p>
      </Section>
    </Page>
  );
}

/** /press: a press kit for writers and video creators: what Lapdle is, the numbers, assets to use, contact. */
export function Press() {
  const assets: [string, string][] = [
    ["/icon-512.png", "Logo (512 × 512, PNG)"],
    ["/og.png", "Cover image (1200 × 630, PNG)"],
  ];
  return (
    <Page>
      <header>
        <p className="caption">Press</p>
        <h1 className="wide mt-2 text-[clamp(32px,6vw,52px)] leading-none text-paint">Press kit</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-paint/90">
          Writing about Lapdle, or featuring it in a video? Everything you need is here. You're free to use these facts, the logo and the screenshots, and to film the game.
        </p>
      </header>

      <Section title="In one line">
        <p>Lapdle is a free daily set of racing games in the browser: draw the racing line round a real circuit and chase the perfect lap, then name the mystery circuit, nail a pit stop and more. No account, no download.</p>
      </Section>

      <Section title="Fact sheet">
        <ul className="divide-y divide-line border-y border-line">
          {[
            ["Launched", "6 October 2026, at lapdle.com"],
            ["Games", `${GAMES.length}, a new daily set every midnight, the same for everyone`],
            ["Circuits", "Real circuits traced from map data, from Monaco and Spa to Yas Marina, with 3D laps"],
            ["Players", "Almost 7,000 in November 2026; a record of more than 3,200 in one day (29 November)"],
            ["Price", "Free, with no account. Works on phones and computers, in English and Spanish"],
            ["Made by", "A small independent team of motorsport fans in Europe"],
            ["Live numbers", "lapdle.com/numbers"],
          ].map(([k, v]) => (
            <li key={k} className="flex gap-4 py-3">
              <span className="w-28 shrink-0 text-steel">{k}</span>
              <span>{v}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="What makes it different">
        <p>
          Most daily games are about words. Lapdle is about driving: you set your own racing line, corner by corner, and a physics model drives it, so a better line really is faster. Every player gets the same circuit and
          six laps, and the day's board, the monthly Championship and the Hall of Champions turn it into a race against everyone else.
        </p>
      </Section>

      <Section title="Logo and images">
        <ul className="divide-y divide-line border-y border-line">
          {assets.map(([href, label]) => (
            <li key={href} className="py-3">
              <a className={`${link} font-semibold`} href={href} download>
                {label}
              </a>
            </li>
          ))}
        </ul>
        <p>Need something else, such as a clip of a particular game or circuit, or a quote? Ask and we'll send it.</p>
      </Section>

      <Section title="Contact">
        <p>
          <a className={`${link} font-semibold`} href={`mailto:${OPERATOR.email}?subject=${encodeURIComponent("Press")}`}>
            {OPERATOR.email}
          </a>
          . Featured Lapdle somewhere? Tell us and we'll share it.
        </p>
        {SOCIAL.length > 0 && (
          <p>
            Lapdle on{" "}
            {SOCIAL.map((s, i) => (
              <span key={s.id}>
                {i > 0 && (i === SOCIAL.length - 1 ? " and " : ", ")}
                <a className={link} href={s.url} rel="me noopener" target="_blank">
                  {s.name}
                </a>
              </span>
            ))}
            .
          </p>
        )}
        <p>Lapdle is an independent game, not affiliated with Formula 1, the FIA or any team. Circuit names refer to the real venues only.</p>
      </Section>
    </Page>
  );
}
