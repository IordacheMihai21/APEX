import { ANALYTICS_ON } from "../analytics";
import { useState } from "react";
import { ADS_CONSENT as ADS, OPERATOR, OPERATOR_SET, openConsent } from "../legal";
import { ACCOUNTS_ON, GOOGLE_ON, ONLINE, existingDeviceId, forgetThisDevice, signedIn } from "../online";
import { secondaryBtn } from "./styles";


/** The device's anonymous id and a button that erases its leaderboard results. */
function ForgetMe() {
  const [id, setId] = useState(existingDeviceId);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [removed, setRemoved] = useState(0);
  return (
    <div className="space-y-3">
      <p>
        Your anonymous device number: <span className="num break-all text-paint">{id ?? "none yet (you haven't finished a daily lap online)"}</span>
      </p>
      {id && (
        <button
          className={secondaryBtn}
          disabled={state === "busy"}
          onClick={async () => {
            setState("busy");
            const n = await forgetThisDevice();
            if (n === null) setState("failed");
            else {
              setRemoved(n);
              setId(existingDeviceId);
              setState("done");
            }
          }}
        >
          {state === "busy" ? "Deleting…" : "Delete my leaderboard results"}
        </button>
      )}
      {state === "done" && <p className="text-paint">Done: {removed} {removed === 1 ? "result" : "results"} deleted{signedIn() ? ". Your account itself stays; you can delete it on your profile." : ", and this device has a new number from now on."}</p>}
      {state === "failed" && <p className="text-kerb">That didn't reach the server. Check your connection and try again, or write to us with your device number.</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h2 className="wide text-[20px] leading-tight text-paint">{title}</h2>
      <div className="mt-2.5 space-y-3 text-[15px] leading-relaxed text-paint/85">{children}</div>
    </section>
  );
}

/**
 * The privacy page, written from what the app actually does, and adapting to
 * what this build has switched on (ads, analytics, a contact address).
 */
export function Privacy() {
  const updated = ACCOUNTS_ON ? "31 December 2026" : "17 December 2026";
  return (
    <div className="h-full overflow-y-auto">
      <article className="mx-auto max-w-[68ch] space-y-7 px-4 pt-8 pb-16 md:px-8 lg:pt-12">
        <header>
          <h1 className="wide text-[clamp(32px,6vw,52px)] leading-none text-paint">Privacy</h1>
          <p className="mt-3 text-[14px] text-steel">Last updated {updated}.</p>
        </header>

        {ACCOUNTS_ON ? (
          <Section title="Accounts are optional">
            <p>You can play everything without an account, and then you never give us a name, an email address or a password.</p>
            <p>
              If you choose to sign in, we keep your email address, when the account was made and when you last signed in, the player number of this browser, and the look of your car, so that your racing name, the days you played
              and your car follow you to other devices.{" "}
              {GOOGLE_ON && "If you sign in with Google, Google also sends us the name and picture on your Google account; we don't show them or use them. "}
              There are no passwords: you get a code by email{GOOGLE_ON ? ", or Google confirms it's you" : ""}. Your email address is never shown to other players and we don't send you advertising.
            </p>
            <p>
              The account is stored in the same Supabase database in the EU (Frankfurt), and Brevo, a French email delivery service, receives your address to send you the codes. Your browser keeps you signed in with a key in its local storage until you sign out. The legal
              basis is providing the account you asked for (Art. 6(1)(b) GDPR). We keep it until you delete it: "Delete my account" in your account settings erases the email address, racing name, days played, results and car at once. With an
              account your racing name isn't deleted after 30 days without a game.
            </p>
          </Section>
        ) : (
          <Section title="No account, no sign-in">
            <p>Lapdle has no accounts. You never give us a name, an email address or a password to play.</p>
          </Section>
        )}

        <Section title="Loading the site">
          <p>
            Like any website, Lapdle is delivered by a hosting provider. To send you the pages, its servers necessarily receive your IP address and basic browser details, and keep short-lived access logs to keep the
            service running and secure (legitimate interest, Art. 6(1)(f) GDPR). We don't use these logs to identify or follow players.
          </p>
        </Section>

        <Section title="What stays on your device">
          <p>
            Your progress is saved in your browser's local storage on this device: daily results and streaks, personal bests and lines on each circuit, minigame records, and your settings (colour-blind colours).{" "}
            {ONLINE ? "Apart from the daily leaderboard entry described below, it never leaves the device." : "It never leaves the device."} Clearing this site's data in your browser deletes it.
          </p>
          <p>The app also keeps a short local log of game events (for example "lap finished") to help us improve the game during development. It stays on your device too.</p>
        </Section>

        {ONLINE && (
          <Section title="Daily leaderboard">
            <p>
              When you finish a Daily Quali lap, the app sends today's date, the circuit, the conditions, your best line of the day (the points of your racing line) and a random device number made on this device, so the
              game can tell you how you compare. The server times the line itself; no name or email is sent with it.
            </p>
            <p>
              It's stored in a database run by Supabase in the EU (Frankfurt). Other players only ever see totals (how many played, how many were faster, the median), never your device number or your line. We don't store
              your IP address with your result (to stop abuse, the server counts requests per IP as a salted one-way hash, kept for up to two days); Supabase keeps short-lived server logs for running the service.
              Results are kept for up to 30 days. The fastest lap on each circuit is also kept as an anonymous lap record (the time and the day only, with no device number or line), so it can't be
              traced back to anyone. The legal basis is our legitimate interest in running the leaderboard you see in the game (Art. 6(1)(f) GDPR).
            </p>
            <p>
              If you add a nickname to the board, it is stored with your device number and shown to everyone next to your best lap of the day and your position. Your two Garage paint colours are also stored with your nickname and shown on your car in the standings. The nickname is optional; you can change or remove it from the
              board at any time, and it is deleted 30 days after you last finish a daily game. When you play a daily game (a Daily Quali lap, or any other daily game finished), the app also sends the date with your device number once a day, so the home page can show how many
              people played today and, for players with a nickname, how many days they played this month in the Championship (these dates are kept 400 days). Links you share carry a random invite code made on your device (not your device number); when a friend who has never played before opens one and plays a daily
              game, their device number is stored against that code, so the code's owner can unlock colours. Only the count is ever shown, never who the friends are; these entries are kept 180 days.
            </p>
            <p>
              Your restore link (Menu, Your progress) is the address of this site with your anonymous device number in it. Opened in another browser, it asks
              the server for that number's nickname and the days it played, and if you confirm, that browser becomes the same anonymous player. Nothing else
              is sent or kept for it. Anyone with the link can play as you, so keep it to yourself.{ACCOUNTS_ON && " Once you save your progress in an account, the link stops working."}
            </p>
            <ForgetMe />
          </Section>
        )}

        {ONLINE && (
          <Section title="Daily reminder">
            <p>
              The reminder is off unless you turn it on, after your browser asks you to allow notifications. When you do, your browser gives us an address at its own push service (Google, Mozilla, Apple or
              Microsoft) and two keys that encrypt the message, and the app sends them with the hour you picked, your time zone (such as Europe/Vienna) and the site's language. When you finish a daily game, the app
              tells the server the date, so that day's reminder doesn't come. No name, account, email, device number or IP address is stored with it.
            </p>
            <p>
              It's stored in the same Supabase database in the EU (Frankfurt) and used only to send that one notification a day; the push service delivers it to your browser. Turning the reminder off in the menu
              deletes the entry at once, and so does blocking notifications for this site (the push service then tells us the address is gone). The legal basis is your consent (Art. 6(1)(a) GDPR), which you can
              withdraw at any time by turning it off.
            </p>
          </Section>
        )}

        {ANALYTICS_ON && (
          <Section title="Visit statistics">
            <p>
              We count visits with Umami, which uses no cookies and keeps no IP addresses in its statistics. A visit is grouped under an anonymous code worked out from the IP address and browser, which differs from site to site and changes every month. We see totals such as how many people
              opened the Daily Quali and how many laps were driven, by page, country and device type. To see how often people come back, the app adds a few rough ranges worked out on your device (such as
              "played yesterday" or "played 4 to 7 days"); no id, date or time is sent, and nothing is stored for it.
            </p>
            <p>
              We also use Google Analytics 4 to count visits and pages, the numbers advertising partners ask for. It sets cookies and sends Google your browser's details, the pages you open and your IP address, which Google uses for the country and doesn't store. In the
              European Economic Area, the UK and Switzerland it stores and reads nothing until you agree in the cookie message (Art. 6(1)(a) GDPR); without that agreement Google receives only cookieless pings without an id.
              Google may process this data in the United States under the EU-U.S. Data Privacy Framework. You can change your choice with "Change cookie choices" below.
            </p>
          </Section>
        )}

        {ADS && (
          <Section title="Advertising">
            <p>
              The game is free and paid for by ads served by Google AdSense. Google and its partners may use cookies or similar technologies to show ads and measure them, and, where you agree, to personalise them. In the
              European Economic Area, the UK and Switzerland you're asked for consent first, through Google's certified consent message, and you can change your choice at any time. Personalised ads are shown only with
              that consent (Art. 6(1)(a) GDPR).
            </p>
            <p>
              Google may process this data in the United States. Google is certified under the EU-U.S. Data Privacy Framework, which the European Commission recognises as giving adequate protection (Art. 45 GDPR).
            </p>
            <p>
              How Google uses information from sites that use its services:{" "}
              <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noreferrer">
                policies.google.com/technologies/partner-sites
              </a>
              . To turn off personalised ads from Google everywhere, use your Google ad settings:{" "}
              <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href="https://adssettings.google.com" target="_blank" rel="noreferrer">
                adssettings.google.com
              </a>
              .
            </p>
            <button
              className={secondaryBtn}
              onClick={openConsent}
            >
              Change cookie choices
            </button>
          </Section>
        )}

        <Section title="Map data and facts">
          <p>
            Circuit surroundings come from OpenStreetMap (© OpenStreetMap contributors, ODbL). Circuit facts come from public sources. Lapdle is an independent game, not affiliated with any racing series, governing body or team; circuit names refer to
            the venues only.
          </p>
        </Section>

        <Section title="Children">
          <p>
            Lapdle is a general-audience game, not directed at children. {ACCOUNTS_ON ? "It asks for no personal details to play; players under 16 should ask a parent before making an account." : "It has no accounts and asks for no personal details."} Where ads are shown, players under the age of digital consent (16 in Romania) shouldn't agree to
            personalised advertising; choose "Do not consent" in the cookie message, or ask a parent.
          </p>
        </Section>

        <Section title="Security">
          <p>
            The site only runs over HTTPS and sends strict security headers.{" "}
            {ONLINE && "The leaderboard database can't be read or written from the browser; results go through a server function that checks every submission and re-times the lap itself. "}
            No method is perfectly secure, but we keep what we hold to the minimum above.
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            Under the GDPR you can ask to access, correct or delete personal data about you, object to its use, or restrict it. Leaderboard results can be deleted at once with the button above; for anything else, write to us
            {OPERATOR.email ? (
              <>
                {" "}at{" "}
                <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href={`mailto:${OPERATOR.email}`}>
                  {OPERATOR.email}
                </a>
              </>
            ) : null}
            . We answer within one month. You can also complain to the Romanian data protection authority, ANSPDCP (
            <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href="https://www.dataprotection.ro" target="_blank" rel="noreferrer">
              dataprotection.ro
            </a>
            ), or the authority where you live.
          </p>
        </Section>

        <Section title="Changes to this policy">
          <p>If what Lapdle collects changes, we update this page first and change the date at the top. Links to other sites (OpenStreetMap, Google) follow those sites' own policies.</p>
        </Section>

        <Section title="Who runs Lapdle">
          {OPERATOR_SET ? (
            <p>
              {OPERATOR.name}
              {OPERATOR.address ? `, ${OPERATOR.address}` : ""}
              {OPERATOR.registration ? ` (${OPERATOR.registration})` : ""}. Contact:{" "}
              <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href={`mailto:${OPERATOR.email}`}>
                {OPERATOR.email}
              </a>
              . We are the data controller for the leaderboard.
            </p>
          ) : (
            <p>
              Contact:{" "}
              <a className="text-paint underline decoration-line underline-offset-4 hover:decoration-paint" href={`mailto:${OPERATOR.email}`}>
                {OPERATOR.email}
              </a>
              .
            </p>
          )}
        </Section>
      </article>
    </div>
  );
}
