import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Order } from "../account";
import { LANG, t, withLang } from "../i18n";
import { COLOURS } from "../community";
import { HOLIDAY_LIVERIES } from "../game/holiday";
import { type Due, type Garage, OWN_LOOKS, PIECES, PIECE_YEARS } from "../game3d/garage";
import { call, rpc, signedIn } from "../online";
import { COIN_PACKS, type PackId, back, keptCar, owns, saveItems, thingCoins, want } from "../shop";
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

/** What coins come to in money, said wherever something is priced in them: one is about a cent, whichever size they're bought in. */
export const aboutEuros = (coins: number) => t("about {price}", { price: euro(coins / 100) });

/** This player's coins, from the server (null: not known yet, or signed out). Asking also brings in what playing has earned. */
export interface Purse {
  coins: number;
  /** days of this week (Monday to Sunday) played so far */
  week: number;
  open: boolean;
}
export const fetchPurse = () => rpc<Purse>("my_coins", {});

/** The yes before coins are spent: what they go on, what is left after, and that it can't be undone. */
function Spend({ things, name, purse, onBought, onCoins, onBack }: { things: string[]; name: string; purse: Purse | null; onBought: (coins: number) => void; onCoins: (need: number) => void; onBack: () => void }) {
  const price = billOf(things);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = useRef<HTMLParagraphElement>(null);
  useEffect(() => top.current?.focus(), []);
  const left = purse && purse.coins - price;
  const buy = async () => {
    setBusy(true);
    setError(null);
    const r = await rpc<{ status: "bought" | "price" | "short" | "owned" | "closed"; coins?: number; items?: string[] }>("buy_things", { p_things: things, p_coins: price });
    setBusy(false);
    if (r?.status === "bought") {
      saveItems(r.items!);
      return onBought(r.coins!);
    }
    setError(r?.status === "short" ? t("You don't have enough coins for this.") : r?.status === "closed" ? t("The shop isn't open.") : r ? t("Something changed on another device. Close the garage, open it again and check the price.") : t("That didn't work. Check your connection and try again."));
  };
  return (
    <div className="gar-offer">
      <p ref={top} tabIndex={-1} className="wide text-[20px] leading-tight text-paint outline-none">{name}</p>
      <p className="mt-1 text-paint"><b className="wide mr-1.5 text-[26px]">{t("{n} coins", { n: price })}</b> {aboutEuros(price)}</p>
      {left !== null && <p className="mt-2 font-semibold text-paint">{left >= 0 ? t("You have {n}. {left} stay with you.", { n: purse!.coins, left }) : t("You have {n}. You need {need} more.", { n: purse!.coins, need: -left })}</p>}
      <p className="mt-2">{t("It stays in your account for at least 2 years, and can't be changed back into coins. It changes how the car looks, never the lap time.")}</p>
      <div className="gar-buys">
        {left !== null && left < 0 ? (
          <button type="button" className="gar-go" onClick={() => onCoins(-left)}>{t("Get coins")}</button>
        ) : (
          <button type="button" className="gar-go" disabled={busy || left === null} onClick={() => void buy()}>{busy ? t("Buying…") : t("Buy for {n} coins", { n: price })}</button>
        )}
        <button type="button" className="gar-tool text-[15px] font-semibold" disabled={busy} onClick={onBack}>{t("Back")}</button>
      </div>
      {error && <p className="font-semibold text-paint" role="alert">{error}</p>}
    </div>
  );
}
/** what these come to together, as the server adds them up */
export const billOf = (things: string[]) => [...new Set(things)].reduce((sum, x) => sum + (thingCoins(x)?.price ?? 0), 0);

/** Where coins are bought with money, and the only thing that is. `need`: what was missing for the thing they came from. */
export function CoinShop({ g, purse, need, onBack }: { g: Garage; purse: Purse | null; need: number; onBack?: () => void }) {
  const [pick, setPick] = useState(() => (COIN_PACKS.find((p) => p.coins >= Math.max(need, 500)) ?? COIN_PACKS[3]).id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => top.current?.focus(), []);
  // (back from Stripe's page with the browser's own button: the page may be the one that was left)
  useEffect(() => {
    const again = () => setBusy(false);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);
  const pack = COIN_PACKS.find((p) => p.id === pick)!;
  const pay = async () => {
    setBusy(true);
    setError(null);
    const res = await call("/functions/v1/checkout", { pack: pick, lang: LANG }).catch(() => null);
    const r = (await res?.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (r?.url) {
      want(g);
      location.assign(r.url);
      return;
    }
    setBusy(false);
    setError(
      r?.error === "confirming" ? t("Your last payment is still being confirmed. Wait a minute before you buy again.")
      : r?.error === "closed" ? t("The shop isn't open. Nothing was charged.")
      : r?.error === "wait" ? t("Too many tries today. Nothing was charged.")
      : t("The payment page didn't open. Nothing was charged: check your connection and try again."),
    );
  };
  return (
    <div ref={top} tabIndex={-1} className="gar-wheel outline-none">
      <div>
        <h3 className="wide text-[22px] leading-tight text-paint">{t("Coins")}</h3>
        {purse && <p className="mt-1 text-paint"><b className="wide mr-1.5 text-[26px]">{purse.coins}</b>{t("in your account")}</p>}
        {need > 0 && <p className="font-semibold text-paint">{t("You need {n} more for what you chose.", { n: need })}</p>}
        <p className="wide mt-3 text-[15px] text-paint">{t("Earn them by playing")}</p>
        <p>{t("5 coins for each day you finish a daily game, and 15 more for all seven days from Monday to Sunday.")}</p>
        {purse && (
          <p className="mt-2 flex flex-wrap items-center gap-3 text-paint">
            <span className="gar-friends" aria-hidden="true">{[1, 2, 3, 4, 5, 6, 7].map((n) => <i key={n} data-on={purse.week >= n} />)}</span>
            {t("{n} of 7 days this week", { n: purse.week })}
          </p>
        )}
      </div>
      <div className="min-w-0">
        <fieldset>
          <legend className="wide text-[15px] text-paint">{t("Or buy them")}</legend>
          <div className="gar-coin-packs">
            {COIN_PACKS.map((p) => (
              <label key={p.id}>
                <input type="radio" name="coins" className="sr-only" checked={p.id === pick} onChange={() => setPick(p.id)} />
                <b className="wide">{p.coins}</b>
                <span>{euro(p.price)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="gar-buys">
          {signedIn() ? (
            <button type="button" className="gar-go" disabled={busy} onClick={() => void pay()}>{busy ? t("Opening the payment page…") : t("Pay {price}", { price: euro(pack.price) })}</button>
          ) : (
            <a className="gar-go" href={withLang("/login")} onClick={() => want(g)}>{t("Sign in")}</a>
          )}
          {onBack && <button type="button" className="gar-tool text-[15px] font-semibold" disabled={busy} onClick={onBack}>{t("Back")}</button>}
        </div>
        {error && <p className="font-semibold text-paint" role="alert">{error}</p>}
        <p className="text-[13px]">{t("VAT included, paid once. You pay on Stripe's page: your card number never reaches us. If you're under 18, ask a parent first.")}</p>
        <p className="mt-1 text-[13px]">
          {t("Changed your mind? Coins you bought and haven't spent can be refunded for 14 days:")}{" "}
          <a className="underline underline-offset-4" href="mailto:contact@lapdle.com">contact@lapdle.com</a>. {t("Spent coins can't be refunded, on the wheel either.")} {t("They only work in this garage and stay in your account for at least 2 years.")}{" "}
          <a className="underline underline-offset-4" href="/legal">{t("Terms")}</a>
        </p>
      </div>
    </div>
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
      const found = await import("../account").then((m) => m.myOrders()).then((all) => all?.find((o) => o.id === id)).catch(() => null);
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
      <p className="wide text-[20px] leading-tight text-paint">{!order ? t("The payment is being confirmed") : inHand ? t("{n} coins added", { n: order.coins }) : t("That payment was returned to you")}</p>
      {(!order || !inHand) && (
        <p className="mt-1">{order ? t("Its coins went back too.") : slow ? t("It's taking longer than usual. You can go on playing: the coins come in by themselves once the payment is confirmed. Don't pay again.") : t("It takes a few seconds.")}</p>
      )}
    </div>
  );
}

/** The reckoning: what on the car is free or theirs, and what is still to be bought, piece by piece or as whole packs. Signing in comes back to the same car. */
export function CarBill({ g, due, livery, purse, onBought, onCoins, onBack, onWork, ready }: { g: Garage; due: Due[]; livery?: string; purse: Purse | null; onBought: (coins: number) => void; onCoins: (need: number) => void; onBack: () => void; onWork: () => void; ready: boolean }) {
  const [spend, setSpend] = useState<{ things: string[]; name: string } | null>(null);
  const packs = [...new Set(due.map((d) => d.pack))];
  const things = dueThings(due, livery);
  const all = packs.some((p) => p !== "christmas") ? thingCoins("all") : null;
  const total = billOf(things);
  const kept = !signedIn() ? due.find((d) => d.what === "car" && d.pack === keptCar()) : undefined;
  const buy = (what: string[], name: string, label: string, className: string) =>
    signedIn() ? (
      <button type="button" className={className} onClick={() => setSpend({ things: what, name })}>
        {label}
      </button>
    ) : (
      <a className={className} href={withLang("/login")} onClick={() => want(g)}>
        {label}
      </a>
    );
  if (spend) return <Spend {...spend} purse={purse} onBought={onBought} onCoins={onCoins} onBack={() => setSpend(null)} />;
  const own = (part: string, item: string) => (PIECE_YEARS.some((y) => y === part) && owns(`${item}:${part}`) ? t("Already yours") : t("Free"));
  /** an old car's own piece comes with the car */
  const its = (part: string, item: string) => (g.model !== "2026" && (part === "2026" || part === "own" || part === g.model) ? t("Comes with the car") : own(part, item));
  const lines: { what: Due["what"]; name: string; has: string }[] = [
    { what: "car", name: due.some((d) => d.what === "car") ? packName(g.model as PackId) : `${t("Car")} ${g.model}`, has: own(g.model, "car") },
    { what: "livery", name: t("Colours"), has: t("Free") },
    { what: "frontWing", name: t("Nose and front wing"), has: its(g.parts.frontWing, "nose") },
    { what: "rearWing", name: t("Rear wing"), has: its(g.parts.rearWing, "rearWing") },
    { what: "rim", name: t("Rims"), has: its(g.parts.rim, "rims") },
  ];
  const tool = "gar-tool text-[15px] font-semibold";
  const onIt = t("What's on the car");
  return (
    <div className="gar-offer">
      <p className="wide text-[20px] leading-tight text-paint">{t("On this car")}</p>
      <ul className="gar-bill">
        {lines.map(({ what, name, has }) => {
          const d = due.find((x) => x.what === what);
          return (
            <li key={what} data-due={!!d}>
              {d ? <Locked className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              <span>{d && what !== "car" && d.pack !== "christmas" ? `${name} ${d.pack}` : name}</span>
              <b>{d ? t("{n} coins", { n: billOf(dueThings([d], livery)) }) : has}</b>
            </li>
          );
        })}
      </ul>
      <p className="text-[13px]">{t("The rest is free: tyres, engine, number and name.")}</p>
      <div className="gar-buys">
        {buy(things, onIt, t("Buy it · {n} coins", { n: total }), "gar-go")}
        <button type="button" className={tool} disabled={!ready} onClick={onWork}>{t("Customise")}</button>
        <button type="button" className={tool} onClick={onBack}>{t("Take off what isn't mine")}</button>
      </div>
      <p>{t("{n} coins", { n: total })}, {aboutEuros(total)}{purse && `. ${t("You have {n} coins", { n: purse.coins })}`}</p>
      {kept && <p className="mt-2 font-semibold text-paint">{t("This was your car before the shop. Sign in and it stays yours, free.")}</p>}
      {packs.map((pack) => {
        const whole = thingCoins(`pack:${pack}`)!;
        // (nothing else left in it)
        if (whole.items.every((x) => things.includes(x))) return null;
        return (
          <section key={pack}>
            <p className="wide mt-4 text-[17px] leading-tight text-paint">{packName(pack)}</p>
            <p>{pack === "christmas" ? t("Six liveries and three line colours from December 2026.") : things.includes(`pack:${pack}`) ? t("The car comes only with its whole pack. The parts fit your other cars too.") : t("Everything below. The parts fit your other cars too.")}</p>
            <Contents pack={pack} />
            {things.join() !== `pack:${pack}` && <div className="gar-buys">{buy([`pack:${pack}`], packName(pack), t("The whole pack · {n} coins", { n: whole.price }), tool)}</div>}
          </section>
        );
      })}
      {all && (
        <>
          <p className="wide mt-4 text-[17px] leading-tight text-paint">{t("All six cars")}</p>
          <p>{t("The six cars from 1988 to 2023 with their pieces, for less the more of them you have. Cars added later aren't included.")}</p>
          <div className="gar-buys">{buy(["all"], t("All six cars"), t("Everything you don't have · {n} coins", { n: all.price }), tool)}</div>
        </>
      )}
      <p className="text-[13px]">{t("You can try anything. What isn't bought comes off when you close the garage.")}</p>
    </div>
  );
}
/** what on the car isn't theirs, as the shop sells it */
export const dueThings = (due: Due[], livery?: string) => due.map(({ what, pack }) => (what === "car" ? `pack:${pack}` : what === "livery" ? `livery:${livery}` : `${PIECES[what]}:${pack}`));
