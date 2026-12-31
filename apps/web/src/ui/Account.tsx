import { useEffect, useState } from "react";
import { type Profile, type SignIn, checkCode, deleteAccount, resume, sendCode, signOut, takeAccount, withGoogle } from "../account";
import { loadGarage } from "../game3d/garage";
import { currentRun } from "../games/profile";
import { LANG, t, tn, withLang } from "../i18n";
import { dateKey } from "../modes/schedule";
import { ACCOUNTS_ON, GOOGLE_ON, myNickname } from "../online";
import { openPitlane } from "./Pitlane";
import { inAppBrowser } from "./Restore";
import { primaryBtn, secondaryBtn } from "./styles";

const input = "h-[46px] w-full min-w-0 border border-paint/20 bg-night px-3 text-[16px] text-paint focus-visible:outline-2 focus-visible:outline-ink";
const wrong = "mt-1.5 text-[13px] text-kerb";
const link = "text-paint underline decoration-line underline-offset-4 hover:decoration-paint";
/** Every game reads the player when the page loads, so a change of player loads it again. */
const reload = (path: string) => location.replace(withLang(path));

/** /login and /profile: signing in when signed out, the player's profile when signed in. */
export function AccountPage() {
  const [at, setAt] = useState<SignIn | { kind: "loading" }>({ kind: "loading" });
  const load = (fresh = /\/login\/?$/.test(location.pathname)) => {
    setAt({ kind: "loading" });
    void resume().then(
      (r) => (r.kind === "in" && fresh ? reload("/garage") : setAt(r)),
      () => setAt({ kind: "failed" }),
    );
  };
  useEffect(() => {
    if (ACCOUNTS_ON) load();
  }, []);
  return (
    <div className="h-full overflow-y-auto select-text">
      <article className="mx-auto min-h-full max-w-[560px] bg-night px-4 pt-8 pb-16 md:px-8 lg:pt-12">
        {!ACCOUNTS_ON ? (
          <>
            <Title>{t("Save your progress")}</Title>
            <p className="mt-3 text-[15px] text-steel">{t("Accounts aren't open yet. Your progress is kept in this browser.")}</p>
          </>
        ) : at.kind === "loading" ? (
          <p className="text-[15px] text-steel" role="status">
            {t("Loading…")}
          </p>
        ) : at.kind === "failed" ? (
          <>
            <Title>{t("That didn't work")}</Title>
            <p className="mt-3 text-[15px] text-steel">{t("That didn't work. Check your connection and try again.")}</p>
            <button className={`${secondaryBtn} mt-5`} onClick={() => load()}>
              {t("Try again")}
            </button>
          </>
        ) : at.kind === "choose" ? (
          <Choose profile={at.profile} />
        ) : at.kind === "in" ? (
          <ProfileView profile={at.profile} email={at.email} />
        ) : (
          <Login googleFailed={!!at.googleFailed} onDone={() => load(true)} />
        )}
      </article>
    </div>
  );
}

const Title = ({ children }: { children: React.ReactNode }) => <h1 className="wide text-[clamp(30px,6vw,46px)] leading-none text-paint">{children}</h1>;

function Login({ googleFailed, onDone }: { googleFailed: boolean; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(googleFailed ? t("Google sign-in didn't finish. Try again, or use your email.") : null);
  // Google refuses to sign anyone in inside another app's browser
  const google = GOOGLE_ON && !inAppBrowser();

  const send = async () => {
    setBusy(true);
    setError(null);
    const r = await sendCode(email.trim()).catch(() => "failed" as const);
    setBusy(false);
    if (r === "sent") setSent(true);
    else setError(r === "invalid" ? t("That email address doesn't look right.") : r === "wait" ? t("Too many tries. Wait a minute, then ask for a new code.") : t("That didn't work. Check your connection and try again."));
  };
  const check = async () => {
    setBusy(true);
    setError(null);
    const ok = await checkCode(email.trim(), code.replace(/\s/g, "")).catch(() => null);
    if (ok) return onDone();
    setBusy(false);
    setError(ok === false ? t("That code is wrong or has expired.") : t("That didn't work. Check your connection and try again."));
  };

  return (
    <>
      <Title>{t("Save your progress")}</Title>
      <p className="mt-3 text-[15px] leading-relaxed text-steel">{t("Sign in to keep your racing name, your streak and your car on every phone and computer. Playing stays free, without an account.")}</p>
      <div className="mt-7 border-t border-line pt-6">
        {sent ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void check();
            }}
          >
            <label htmlFor="code" className="text-[15px] text-paint">
              {t("Type the code we sent to {email}", { email: email.trim() })}
            </label>
            <input id="code" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={12} className={`${input} num mt-2 text-[22px] tracking-[0.2em]`} />
            <p className="mt-1.5 text-[13px] text-steel">{t("It can take a minute. Look in the spam folder too.")}</p>
            {error && <p className={wrong} role="alert">{error}</p>}
            <button type="submit" className={`${primaryBtn} mt-4 w-full`} disabled={busy}>
              {busy ? t("Checking…") : t("Sign in")}
            </button>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button type="button" className={`${secondaryBtn} flex-1`} disabled={busy} onClick={() => void send()}>
                {t("Send a new code")}
              </button>
              <button
                type="button"
                className={`${secondaryBtn} flex-1`}
                onClick={() => {
                  setSent(false);
                  setCode("");
                  setError(null);
                }}
              >
                {t("Use another email")}
              </button>
            </div>
          </form>
        ) : (
          <>
            {google && (
              <>
                <button
                  className={`${secondaryBtn} h-[48px] w-full`}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    if (await withGoogle().catch(() => false)) return;
                    setBusy(false);
                    setError(t("Google sign-in didn't finish. Try again, or use your email."));
                  }}
                >
                  {t("Continue with Google")}
                </button>
                <p className="my-4 text-center text-[13px] text-steel">{t("or")}</p>
              </>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <label htmlFor="email" className="text-[15px] text-paint">
                {t("Your email")}
              </label>
              <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={`${input} mt-2`} />
              {error && <p className={wrong} role="alert">{error}</p>}
              <button type="submit" className={`${primaryBtn} mt-4 w-full`} disabled={busy}>
                {busy ? t("Sending…") : t("Email me a code")}
              </button>
              <p className="mt-2 text-[13px] text-steel">{t("No password. We email you a code each time you sign in.")}</p>
            </form>
          </>
        )}
      </div>
      <p className="mt-7 text-[13px] leading-relaxed text-steel">
        {t("Under 16? Ask a parent first.")}{" "}
        <a className={link} href={withLang("/privacy")}>
          {t("What we keep, and how to delete it")}
        </a>
      </p>
    </>
  );
}

/** Signed in on a browser where someone has already played: nothing is replaced without asking. */
function Choose({ profile }: { profile: Profile }) {
  const mine = myNickname();
  return (
    <>
      <Title>{t("Use your account's progress?")}</Title>
      <p className="mt-3 text-[15px] leading-relaxed text-steel">
        {t("Your account has {name} with {n} days played.", { name: profile.nickname ?? t("a driver without a name"), n: profile.days.length })}{" "}
        {mine ? t("This browser has {name}.", { name: mine }) : t("This browser has progress of its own.")}
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-steel">{t("The two aren't added together. What's on this browser is put aside and comes back when you sign out.")}</p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button
          className={`${primaryBtn} flex-1 basis-60`}
          onClick={() => {
            takeAccount(profile);
            reload("/garage");
          }}
        >
          {t("Use my account")}
        </button>
        <button className={`${secondaryBtn} flex-1 basis-40`} onClick={() => void signOut().then(() => reload("/"))}>
          {t("Keep this browser's")}
        </button>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 border-t border-line pt-5">
      <h2 className="wide text-[20px] leading-tight text-paint">{title}</h2>
      <div className="mt-3 text-[15px] leading-relaxed text-steel">{children}</div>
    </section>
  );
}

function ProfileView({ profile, email }: { profile: Profile; email: string | null }) {
  const today = dateKey();
  const car = loadGarage();
  const [name, setName] = useState(myNickname);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"out" | "delete" | null>(null);
  useEffect(() => {
    // the name changes in the pitlane dialog (online.ts says when)
    const on = () => setName(myNickname());
    window.addEventListener("apex:standing", on);
    return () => window.removeEventListener("apex:standing", on);
  }, []);
  const run = async (what: "out" | "delete", act: () => Promise<boolean>) => {
    setBusy(true);
    setError(null);
    if (await act().catch(() => false)) return reload("/");
    setBusy(false);
    setError(what);
  };
  const failed = <p className={wrong} role="alert">{t("That didn't work. Check your connection and try again.")}</p>;
  const stats: [number, string][] = [
    [profile.days.length, t("days played")],
    [currentRun(new Set(profile.days), today), t("days in a row")],
    [profile.days.filter((d) => d.startsWith(today.slice(0, 7))).length, t("days this month")],
  ];
  return (
    <>
      <p className="caption text-ink">{t("Your profile")}</p>
      <h1 className="wide mt-1 text-[clamp(30px,7vw,46px)] leading-none break-words text-paint">{name ?? t("No racing name yet")}</h1>
      <button className={`${secondaryBtn} mt-4`} onClick={() => openPitlane(true)}>
        {name ? t("Change your name") : t("Pick a racing name")}
      </button>
      <dl className="mt-7 grid grid-cols-3 border border-line">
        {stats.map(([n, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end border-l border-line px-3 py-3 first:border-l-0">
            <dt className="text-[13px] leading-tight text-steel">{label}</dt>
            <dd className="num text-[26px] leading-tight text-paint">{n}</dd>
          </div>
        ))}
      </dl>

      <Section title={t("Your car")}>
        <p className="flex flex-wrap items-center gap-2.5 text-paint">
          <span aria-hidden="true" className="inline-block h-6 w-6 border border-paint/20" style={{ background: car.paint }} />
          <span aria-hidden="true" className="inline-block h-6 w-6 border border-paint/20" style={{ background: car.paint2 }} />
          {t("{year} car", { year: car.model })}
          {car.number ? `, ${t("number {n}", { n: car.number })}` : ""}
        </p>
        <p className="mt-2">{t("It follows you to every device you sign in on.")}</p>
        <a className={`${secondaryBtn} mt-4`} href={withLang("/garage")}>
          {t("Open the garage")}
        </a>
      </Section>

      <Section title={t("Purchases")}>
        <p>{t("No purchases. There's nothing for sale on Lapdle yet; anything you buy later will be listed here with its date and price.")}</p>
      </Section>

      <Section title={t("Account")}>
        {email && <p className="break-all text-paint">{email}</p>}
        <p>{t("Since {date}", { date: new Date(profile.created_at).toLocaleDateString(LANG === "es" ? "es" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) })}</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button className={secondaryBtn} disabled={busy} onClick={() => void run("out", () => signOut())}>
            {t("Sign out")}
          </button>
          <button className={secondaryBtn} disabled={busy} onClick={() => void run("out", () => signOut(true))}>
            {t("Sign out everywhere")}
          </button>
        </div>
        {error === "out" && failed}
        <p className="mt-3 text-[13px]">{t("Your name, streak and car stay in your account. The games' own records stay in this browser.")}</p>
      </Section>

      <Section title={t("Delete the account")}>
        <p>{t("Deletes your email, racing name, days played, results and car for good. This can't be undone.")}</p>
        {sure ? (
          <div className="mt-4 border border-kerb p-4">
            <p className="text-paint">{tn(profile.days.length, "Delete the account and {n} day played?", "Delete the account and {n} days played?")}</p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button className={`${secondaryBtn} border-kerb! text-kerb!`} disabled={busy} onClick={() => void run("delete", deleteAccount)}>
                {busy ? t("Deleting…") : t("Yes, delete it for good")}
              </button>
              <button className={secondaryBtn} disabled={busy} onClick={() => setSure(false)}>
                {t("Keep it")}
              </button>
            </div>
            {error === "delete" && failed}
          </div>
        ) : (
          <button className={`${secondaryBtn} mt-4`} onClick={() => setSure(true)}>
            {t("Delete my account")}
          </button>
        )}
      </Section>
    </>
  );
}
