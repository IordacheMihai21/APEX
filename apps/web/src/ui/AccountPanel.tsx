import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { type CoinMove, type Order, type Profile, changeEmail, confirmEmail, deleteAccount, fetchProfile, myCoinLog, myEmail, myOrders, signOut } from "../account";
import { cleanNickname } from "../games/nickname";
import { currentRun } from "../games/profile";
import { LANG, t, tn, withLang } from "../i18n";
import { dateKey } from "../modes/schedule";
import { existingDeviceId, myNickname, setNickname } from "../online";
import { SHOP_ON } from "../shop";
import { input, link, reload, wrong } from "./Account";
import { euro } from "./PackOffer";
import { thingOf } from "./Wheel";
import { copy } from "./Restore";
import { primaryBtn, secondaryBtn } from "./styles";

const TABS = ["profile", "email", "purchases", "code", "settings"] as const;
type Tab = (typeof TABS)[number];
const failed = () => t("That didn't work. Check your connection and try again.");

/** The account, in the garage: its menu along the bottom, the page picked beside the car. */
export function AccountPanel() {
  const [tab, setTab] = useState<Tab>("profile");
  const [at, setAt] = useState<{ profile: Profile; email: string | null } | "loading" | "failed">("loading");
  const load = () => {
    setAt("loading");
    void Promise.all([fetchProfile(), myEmail()]).then(
      ([profile, email]) => {
        // signed in, but not finished: /login asks which progress to keep
        if (profile && profile.device_id !== existingDeviceId()) return reload("/login");
        setAt(profile ? { profile, email } : "failed");
      },
      () => setAt("failed"),
    );
  };
  useEffect(load, []);

  const names: Record<Tab, string> = { profile: t("Profile"), email: t("Email"), purchases: t("Purchases"), code: t("Player code"), settings: t("Settings") };
  const keys = (e: KeyboardEvent) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + by + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`acc-tab-${next}`)?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label={t("My account")} className="flex gap-1 overflow-x-auto px-3 sm:px-6" onKeyDown={keys}>
        {TABS.map((x) => (
          <button
            key={x}
            id={`acc-tab-${x}`}
            type="button"
            role="tab"
            aria-selected={tab === x}
            aria-controls="acc-page"
            tabIndex={tab === x ? 0 : -1}
            className="gar-tab wide"
            onClick={(e) => {
              setTab(x);
              e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
            }}
          >
            {names[x]}
          </button>
        ))}
      </div>
      <div key={tab} id="acc-page" role="tabpanel" aria-labelledby={`acc-tab-${tab}`} className="gar-account select-text">
        {at === "loading" ? (
          <p role="status">{t("Loading…")}</p>
        ) : tab === "settings" ? (
          // (signing out works with no answer from the server)
          <Settings days={at === "failed" ? null : at.profile.days.length} />
        ) : at === "failed" ? (
          <>
            <p role="alert">{failed()}</p>
            <button type="button" className={`${secondaryBtn} mt-4`} onClick={load}>
              {t("Try again")}
            </button>
          </>
        ) : tab === "profile" ? (
          <ProfileTab profile={at.profile} />
        ) : tab === "email" ? (
          <EmailTab email={at.email} onChanged={(email) => setAt({ ...at, email })} />
        ) : tab === "purchases" && SHOP_ON ? (
          <PurchasesTab />
        ) : tab === "purchases" ? (
          <>
            <Heading>{t("Purchases")}</Heading>
            <p className="mt-2">{t("No purchases. There's nothing for sale on Lapdle yet; anything you buy later will be listed here with its date and price.")}</p>
          </>
        ) : (
          <CodeTab code={at.profile.device_id} />
        )}
      </div>
    </>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className="wide text-[24px] leading-tight break-words text-paint">{children}</h2>;

function ProfileTab({ profile }: { profile: Profile }) {
  const today = dateKey();
  const [name, setName] = useState(myNickname);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const clean = cleanNickname(typed ?? "");
    setBusy(true);
    const r = clean ? await setNickname(clean) : "invalid";
    setBusy(false);
    if (r !== "ok") return setError(r === "taken" ? t("That nickname is taken.") : r === "invalid" ? t("3 to 16 letters, numbers, spaces, dots, dashes or underscores.") : failed());
    setName(myNickname());
    setTyped(null);
    setError(null);
  };
  const stats: [number, string][] = [
    [profile.days.length, t("days played")],
    [currentRun(new Set(profile.days), today), t("days in a row")],
    [profile.days.filter((d) => d.startsWith(today.slice(0, 7))).length, t("days this month")],
  ];
  return (
    <>
      <Heading>{name ?? t("No racing name yet")}</Heading>
      <p className="mt-1 text-[14px]">{t("Since {date}", { date: new Date(profile.created_at).toLocaleDateString(LANG === "es" ? "es" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) })}</p>
      {typed === null ? (
        <button type="button" className={`${secondaryBtn} mt-3`} onClick={() => setTyped(name ?? "")}>
          {name ? t("Change your name") : t("Pick a racing name")}
        </button>
      ) : (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={16} aria-label={t("Nickname")} autoComplete="nickname" className={input} />
          {error && <p className={wrong} role="alert">{error}</p>}
          <div className="mt-2.5 flex gap-2.5">
            <button type="submit" className={`${primaryBtn} flex-1`} disabled={busy}>
              {busy ? t("Saving…") : t("Save")}
            </button>
            <button type="button" className={secondaryBtn} onClick={() => { setTyped(null); setError(null); }}>
              {t("Cancel")}
            </button>
          </div>
        </form>
      )}
      <dl className="mt-5 grid grid-cols-3 border border-line">
        {stats.map(([n, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end border-l border-line px-3 py-3 first:border-l-0">
            <dt className="text-[13px] leading-tight">{label}</dt>
            <dd className="num text-[26px] leading-tight text-paint">{n}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Moving to another email takes a code from each address, so nobody at an open browser can walk off with the account. */
function EmailTab({ email, onChanged }: { email: string | null; onChanged: (email: string) => void }) {
  const [step, setStep] = useState<"shown" | "ask" | "codes" | "changed">("shown");
  const [next, setNext] = useState("");
  const [codes, setCodes] = useState({ old: "", new: "" });
  /** the old address's code works once: not asked for again if the other one was wrong */
  const [oldDone, setOldDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const to = next.trim().toLowerCase();

  const send = async () => {
    if (to === email) return setError(t("That's the email you have now."));
    setBusy(true);
    setError(null);
    const r = await changeEmail(to).catch(() => "failed" as const);
    setBusy(false);
    if (r !== "sent") return setError(r === "used" ? t("Another account already uses that email.") : r === "invalid" ? t("That email address doesn't look right.") : r === "wait" ? t("Too many tries. Wait a minute, then ask for a new code.") : failed());
    setCodes({ old: "", new: "" });
    setOldDone(false);
    setStep("codes");
  };
  const check = async () => {
    setBusy(true);
    setError(null);
    const tryCode = async (address: string, code: string) => {
      const ok = await confirmEmail(address, code.replace(/\s/g, "")).catch(() => null);
      if (!ok) setError(ok === false ? t("The code for {email} is wrong or has expired.", { email: address }) : failed());
      return ok;
    };
    if (oldDone || (await tryCode(email!, codes.old))) {
      setOldDone(true);
      if (await tryCode(to, codes.new)) {
        onChanged(to);
        setStep("changed");
      }
    }
    setBusy(false);
  };
  const cancel = (
    <button type="button" className={secondaryBtn} disabled={busy} onClick={() => { setStep("shown"); setError(null); }}>
      {t("Cancel")}
    </button>
  );
  const codeField = (which: "old" | "new", address: string, done = false) => (
    <div className="mt-3">
      <label htmlFor={`acc-code-${which}`} className="break-words text-paint">
        {t("Code sent to {email}", { email: address })}
      </label>
      <input id={`acc-code-${which}`} required disabled={done} value={codes[which]} onChange={(e) => setCodes({ ...codes, [which]: e.target.value })} inputMode="numeric" autoComplete="one-time-code" maxLength={12} className={`${input} num mt-1.5 text-[20px] tracking-[0.2em] disabled:opacity-50`} />
    </div>
  );
  return (
    <>
      <Heading>{t("Email")}</Heading>
      <p className="mt-2 break-all text-paint">{email}</p>
      {step === "shown" || step === "changed" ? (
        <>
          <p className="mt-1" role={step === "changed" ? "status" : undefined}>{step === "changed" ? t("Changed. Sign in with this email from now on.") : t("Your sign-in codes go here. Other players never see it.")}</p>
          {email && (
            <button type="button" className={`${secondaryBtn} mt-4`} onClick={() => { setNext(""); setStep("ask"); }}>
              {t("Change email")}
            </button>
          )}
        </>
      ) : step === "ask" ? (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor="acc-email" className="text-paint">
            {t("New email")}
          </label>
          <input id="acc-email" type="email" required autoFocus value={next} onChange={(e) => setNext(e.target.value)} autoComplete="email" className={`${input} mt-1.5`} />
          <p className="mt-1.5 text-[13px]">{t("We send one code to each address, the old and the new, so you need both open.")}</p>
          {error && <p className={wrong} role="alert">{error}</p>}
          <div className="mt-3 flex gap-2.5">
            <button type="submit" className={`${primaryBtn} flex-1`} disabled={busy}>
              {busy ? t("Sending…") : t("Send the codes")}
            </button>
            {cancel}
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void check();
          }}
        >
          {codeField("old", email!, oldDone)}
          {codeField("new", to)}
          <p className="mt-1.5 text-[13px]">{t("It can take a minute. Look in the spam folder too.")}</p>
          {error && <p className={wrong} role="alert">{error}</p>}
          <div className="mt-3 flex gap-2.5">
            <button type="submit" className={`${primaryBtn} flex-1`} disabled={busy}>
              {busy ? t("Checking…") : t("Change email")}
            </button>
            {cancel}
          </div>
        </form>
      )}
    </>
  );
}

const onDay = (d: Date) => d.toLocaleDateString(LANG === "es" ? "es" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
function PurchasesTab() {
  const [orders, setOrders] = useState<Order[] | "loading" | null>("loading");
  const [log, setLog] = useState<CoinMove[]>([]);
  const load = () => {
    setOrders("loading");
    void Promise.all([myOrders(), myCoinLog()]).then(([o, l]) => {
      setOrders(l && o);
      setLog(l ?? []);
    });
  };
  useEffect(load, []);
  return (
    <>
      <Heading>{t("Purchases")}</Heading>
      {orders === "loading" ? (
        <p className="mt-2" role="status">{t("Loading…")}</p>
      ) : !orders ? (
        <>
          <p className="mt-2" role="alert">{failed()}</p>
          <button type="button" className={`${secondaryBtn} mt-4`} onClick={load}>{t("Try again")}</button>
        </>
      ) : !orders.length ? (
        <p className="mt-2">{t("You haven't bought any coins.")}</p>
      ) : (
        <ul className="mt-3 border-t border-line">
          {orders.map((o) => {
            return (
              <li key={o.id} className="border-b border-line py-3">
                <p className="flex items-baseline justify-between gap-4 text-paint">
                  <span className="font-semibold">{t("{n} coins", { n: o.coins })}</span>
                  <span className="num">{euro(o.cents / 100)}</span>
                </p>
                <p className="text-[14px]">{t("Paid on {date}", { date: onDay(new Date(o.paid_at)) })}</p>
                {o.status === "refunded" && <p className="text-[14px]">{t("Refunded, and the coins taken back")}</p>}
                {o.status === "disputed" && <p className="text-[14px]">{t("Taken back through your bank, and the coins with it")}</p>}
                <p className="num mt-1 text-[12px] break-all">{t("Order {id}", { id: o.id })}</p>
              </li>
            );
          })}
        </ul>
      )}
      {log.length > 0 && (
        <div className="mt-6">
          <Heading>{t("Coins in and out")}</Heading>
          <ul className="mt-3 border-t border-line">
            {log.map((m) => (
              <li key={m.id} className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-[14px]">
                <span>
                  {m.reason === "day" ? t("Played") : m.reason === "week" ? t("A full week") : m.reason === "order" ? (m.coins > 0 ? t("Bought") : t("Refunded")) : m.reason === "spin" ? `${t("Prize wheel")}: ${thingOf(m.ref).name}` : thingOf(m.ref).name}
                  <span className="text-steel"> · {onDay(new Date(m.reason === "day" ? `${m.ref}T12:00` : m.created_at))}</span>
                </span>
                <b className="num text-paint">{m.coins > 0 ? `+${m.coins}` : m.coins}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function CodeTab({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Heading>{t("Player code")}</Heading>
      <p className="num mt-2 break-all text-paint">{code}</p>
      <p className="mt-2">{t("It's yours alone. Send it to us if you write about your account or a purchase. Nobody can sign in with it.")}</p>
      <button type="button" className={`${secondaryBtn} mt-4`} onClick={() => void copy(code).then(setCopied)}>
        {copied ? t("Copied") : t("Copy the code")}
      </button>
    </>
  );
}

function Settings({ days }: { days: number | null }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"out" | "delete" | null>(null);
  const run = async (what: "out" | "delete", act: () => Promise<boolean>) => {
    setBusy(true);
    setError(null);
    if (await act().catch(() => false)) return reload("/");
    setBusy(false);
    setError(what);
  };
  return (
    <>
      <Heading>{t("Sign out")}</Heading>
      <p className="mt-2">{t("Your name, streak and car stay in your account. The games' own records stay in this browser.")}</p>
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button type="button" className={secondaryBtn} disabled={busy} onClick={() => void run("out", () => signOut())}>
          {t("Sign out")}
        </button>
        <button type="button" className={secondaryBtn} disabled={busy} onClick={() => void run("out", () => signOut(true))}>
          {t("Sign out everywhere")}
        </button>
      </div>
      {error === "out" && <p className={wrong} role="alert">{failed()}</p>}
      <div className="mt-6 border-t border-line pt-5">
        <Heading>{t("Delete the account")}</Heading>
        <p className="mt-2">{t("Deletes your email, racing name, days played, results and car for good. This can't be undone.")}</p>
        {SHOP_ON && <p className="mt-2">{t("What you bought is lost with it, and so are your coins. We keep a record of the payments, without your name or email.")}</p>}
        {sure ? (
          <div className="mt-3 border border-kerb p-4">
            <p className="text-paint">{days === null ? t("Delete the account") : tn(days, "Delete the account and {n} day played?", "Delete the account and {n} days played?")}</p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button type="button" className={`${secondaryBtn} border-kerb! text-kerb!`} disabled={busy} onClick={() => void run("delete", deleteAccount)}>
                {busy ? t("Deleting…") : t("Yes, delete it for good")}
              </button>
              <button type="button" className={secondaryBtn} disabled={busy} onClick={() => setSure(false)}>
                {t("Keep it")}
              </button>
            </div>
            {error === "delete" && <p className={wrong} role="alert">{failed()}</p>}
          </div>
        ) : (
          <button type="button" className={`${secondaryBtn} mt-3`} onClick={() => setSure(true)}>
            {t("Delete my account")}
          </button>
        )}
      </div>
      <p className="mt-5 text-[13px]">
        <a className={link} href={withLang("/privacy")}>
          {t("What we keep, and how to delete it")}
        </a>
      </p>
    </>
  );
}
