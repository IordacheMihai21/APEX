import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Order } from "../account";
import { LANG, t, withLang } from "../i18n";
import { COLOURS } from "../community";
import { HOLIDAY_LIVERIES } from "../game/holiday";
import { type Due, type Garage, OWN_LOOKS, PIECE_YEARS } from "../game3d/garage";
import { call, signedIn } from "../online";
import { ALL_CARS, PACKS, type PackId, allCars, back, keptCar, owns, want } from "../shop";
import { Check, Locked } from "./icons";

export const euro = (n: number) => new Intl.NumberFormat(LANG === "es" ? "es" : "en-IE", { style: "currency", currency: "EUR" }).format(n);

export const dots = (colours: (string | undefined)[]) => <span className="gar-dots">{colours.map((c) => c && <i key={c} style={{ background: c }} />)}</span>;

/** What's in it, each thing with its picture. */
function Contents({ pack }: { pack: PackId }) {
  const list: { name: string; look: ReactNode }[] =
    pack === "christmas"
      ? [
          ...HOLIDAY_LIVERIES.map((l) => ({ name: t(l.name), look: dots([l.paint, l.paint2]) })),
          ...COLOURS.filter((c) => c.box).map((c) => ({ name: t(c.name), look: dots([c.swatch ?? c.hex]) })),
        ]
      : [
          { name: t("The car"), src: `garage-${pack}` },
          { name: t("Nose and front wing"), src: `pack-nose-${pack}` },
          { name: t("Rear wing"), src: `pack-rearWing-${pack}` },
          { name: t("Rims"), src: `pack-rims-${pack}` },
        ]
          .map(({ name, src }): { name: string; look: ReactNode } => ({ name, look: <img src={`/cars/${src}.webp`} alt="" /> }))
          .concat({ name: t("Its own colours"), look: dots([OWN_LOOKS[pack].paint, OWN_LOOKS[pack].paint2, OWN_LOOKS[pack].paint3]) });
  return (
    <ul className="gar-pack" aria-label={t("In the pack")}>
      {list.map((x) => (
        <li key={x.name}>
          {x.look}
          <span>{x.name}</span>
        </li>
      ))}
    </ul>
  );
}

export const packName = (pack: PackId) => (pack === "christmas" ? t("Christmas pack") : t("{year} pack", { year: pack }));

/** what was bought, or is about to be */
export const soldName = (pack: PackId | "all", price: number) => (pack !== "all" ? packName(pack) : price < ALL_CARS[0] ? t("The rest of the six cars") : t("All six cars"));

/** The last step before Stripe's page: what it costs, how long it stays, and the consent to have it at once. The server sets the price charged. */
function Till({ g, pack, price, onBack }: { g: Garage; pack: PackId | "all"; price: number; onBack: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = useRef<HTMLParagraphElement>(null);
  useEffect(() => top.current?.focus(), []);
  // (back from Stripe's page with the browser's own button: the page may be the one that was left)
  useEffect(() => {
    const again = () => setBusy(false);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);
  const pay = async () => {
    setBusy(true);
    setError(null);
    const res = await call("/functions/v1/checkout", { pack, agreed, lang: LANG }).catch(() => null);
    const r = (await res?.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (r?.url) {
      want(g);
      location.assign(r.url);
      return;
    }
    setBusy(false);
    setError(
      r?.error === "owned" ? t("You already have this one. Nothing was charged.")
      : r?.error === "confirming" ? t("Your last payment is still being confirmed. Wait a minute before you buy again.")
      : r?.error === "closed" ? t("The shop isn't open. Nothing was charged.")
      : r?.error === "wait" ? t("Too many tries today. Nothing was charged.")
      : t("The payment page didn't open. Nothing was charged: check your connection and try again."),
    );
  };
  return (
    <form
      className="gar-offer"
      onSubmit={(e) => {
        e.preventDefault();
        void pay();
      }}
    >
      <p ref={top} tabIndex={-1} className="wide text-[20px] leading-tight text-paint outline-none">{soldName(pack, price)}</p>
      <p className="mt-1 text-paint"><b className="wide mr-1.5 text-[26px]">{euro(price)}</b> {t("VAT included, paid once")}</p>
      <p className="mt-2">{t("It stays in your account for at least 2 years from today. If we close Lapdle sooner, you get your money back.")}</p>
      <p className="mt-1">{t("It changes how the car looks, never the lap time. If you're under 18, ask a parent first.")}</p>
      <label className="gar-agree">
        <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        {t("Unlock it as soon as I've paid. I understand that I then lose my 14 days to change my mind.")}
      </label>
      <div className="gar-buys">
        <button type="submit" className="gar-go" disabled={busy}>{busy ? t("Opening the payment page…") : t("Pay {price}", { price: euro(price) })}</button>
        <button type="button" className="gar-tool text-[15px] font-semibold" disabled={busy} onClick={onBack}>{t("Back")}</button>
      </div>
      {error && <p className="font-semibold text-paint" role="alert">{error}</p>}
      <p className="text-[13px]">{t("You pay on Stripe's page. Your card number never reaches us.")}</p>
    </form>
  );
}

/** Back from Stripe's page (?paid=<order>): that address proves nothing, so it waits for the server to say the payment is in. */
export function usePaid(onIn: () => void): { slow: boolean; order: Order | null } | null {
  const [id] = useState(() => (signedIn() ? back.paid : null));
  const [order, setOrder] = useState<Order | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!id) return;
    let live = true;
    let timer = 0;
    const ask = async (n: number) => {
      const found = await import("../account").then((m) => m.confirmed(id)).catch(() => null);
      if (!live) return;
      if (found) {
        back.paid = null;
        setOrder(found);
        return onIn();
      }
      if (n === 20) setSlow(true);
      timer = window.setTimeout(() => void ask(n + 1), n < 20 ? 1500 : 10_000);
    };
    void ask(1);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [id]);
  return id ? { slow, order } : null;
}
export function PaidNote({ paid: { slow, order } }: { paid: NonNullable<ReturnType<typeof usePaid>> }) {
  const inHand = order && (order.status === "paid" || order.status === "won");
  return (
    <div className="gar-offer" role="status">
      <p className="wide text-[20px] leading-tight text-paint">{!order ? t("The payment is being confirmed") : inHand ? t("Unlocked: {name}", { name: soldName(order.pack, order.cents / 100) }) : t("That payment was returned to you")}</p>
      <p className="mt-1">
        {!order
          ? slow ? t("It's taking longer than usual. You can go on playing: it unlocks by itself once the payment is confirmed. Don't pay again.") : t("It takes a few seconds.")
          : inHand ? t("It's on your account. You'll find the payment under My account, Purchases.") : t("What it unlocked is locked again.")}
      </p>
    </div>
  );
}

/** The reckoning: what on the car is free or theirs, what is still to be bought and in which pack. Signing in comes back to the same car. */
export function CarBill({ g, due, onBack, onWork, ready }: { g: Garage; due: Due[]; onBack: () => void; onWork: () => void; ready: boolean }) {
  const [till, setTill] = useState<PackId | "all" | null>(null);
  const packs = [...new Set(due.map((d) => d.pack))];
  const all = packs.some((p) => p !== "christmas") ? allCars() : null;
  const total = packs.reduce((sum, p) => sum + PACKS[p].price, 0);
  const keeps = (p: PackId) => !signedIn() && keptCar() === p;
  const buy = (what: PackId | "all", label: string, className: string) =>
    signedIn() ? (
      <button type="button" className={className} onClick={() => setTill(what)}>
        {label}
      </button>
    ) : (
      <a className={className} href={withLang("/login")} onClick={() => want(g)}>
        {label}
      </a>
    );
  if (till) return <Till g={g} pack={till} price={till === "all" ? all!.price : PACKS[till].price} onBack={() => setTill(null)} />;
  const own = (part: string, item: string) => (PIECE_YEARS.some((y) => y === part) && owns(`${item}:${part}`) ? t("Already yours") : t("Free"));
  /** an old car's own piece comes with the car */
  const its = (part: string, item: string) => (g.model !== "2026" && (part === "2026" || part === "own" || part === g.model) ? t("Comes with the car") : own(part, item));
  const lines: { what: Due["what"]; name: string; has: string }[] = [
    { what: "car", name: `${t("Car")} ${g.model}`, has: own(g.model, "car") },
    { what: "livery", name: t("Colours"), has: t("Free") },
    { what: "frontWing", name: t("Nose and front wing"), has: its(g.parts.frontWing, "nose") },
    { what: "rearWing", name: t("Rear wing"), has: its(g.parts.rearWing, "rearWing") },
    { what: "rim", name: t("Rims"), has: its(g.parts.rim, "rims") },
  ];
  return (
    <div className="gar-offer">
      <p className="wide text-[20px] leading-tight text-paint">{t("On this car")}</p>
      <ul className="gar-bill">
        {lines.map(({ what, name, has }) => {
          const pack = due.find((d) => d.what === what)?.pack;
          return (
            <li key={what} data-due={!!pack}>
              {pack ? <Locked className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              <span>{name}</span>
              <b>{pack ? packName(pack) : has}</b>
            </li>
          );
        })}
      </ul>
      <p className="text-[13px]">{t("The rest is free: tyres, engine, number and name.")}</p>
      {packs.length > 1 && <p className="mt-2 font-semibold text-paint">{t("To buy, {n} packs: {price}", { n: packs.length, price: euro(total) })}</p>}
      {packs.map((pack) => (
        <section key={pack}>
          <p className="wide mt-4 text-[17px] leading-tight text-paint">{packName(pack)}</p>
          <p>
            {keeps(pack)
              ? t("This was your car before the shop. Sign in and it stays yours, free.")
              : pack === "christmas"
                ? t("Six liveries and three line colours from December 2026.")
                : t("Everything below. The parts fit your other cars too.")}
          </p>
          <Contents pack={pack} />
          <div className="gar-buys">{keeps(pack) ? buy(pack, t("Sign in and keep it"), "gar-go") : buy(pack, t("Unlock it · {price}", { price: euro(PACKS[pack].price) }), "gar-go")}</div>
        </section>
      ))}
      <div className="gar-buys gar-ways">
        <button type="button" className="gar-tool text-[15px] font-semibold" disabled={!ready} onClick={onWork}>
          {t("Customise")}
        </button>
        <button type="button" className="gar-tool text-[15px] font-semibold" onClick={onBack}>
          {t("Take off what isn't mine")}
        </button>
        {all && buy("all", all.rest ? t("The rest of the six cars · {price}", { price: euro(all.price) }) : t("All six cars · {price}", { price: euro(all.price) }), "gar-tool text-[15px] font-semibold")}
      </div>
      {all && <p className="text-[13px]">{t("The six cars from 1988 to 2023. Cars added later aren't included.")}</p>}
      <p className="text-[13px]">
        {t("You can try anything. What isn't bought comes off when you close the garage.")}
      </p>
    </div>
  );
}
