import { type CSSProperties, useEffect, useRef, useState } from "react";
import { COLOURS, adoptInviteCode, refreshInvites } from "../community";
import { HOLIDAY_LIVERIES } from "../game/holiday";
import { LANG, t, withLang } from "../i18n";
import { rpc, signedIn } from "../online";
import { type PrizeKind, WHEEL_ODDS, saveItems } from "../shop";
import { aboutEuros, dots, packName } from "./PackOffer";
import { sendInvite } from "./ShareDay";

/** my_wheel() and spin_wheel() in supabase/migrations/20270103_coins.sql */
interface State {
  open: boolean;
  named: boolean;
  code: string | null;
  /** friends no spin has used: those who count, and those who have played on one day only */
  ready: number;
  once: number;
  left: number;
  /** the coins that can turn it, and how many a turn takes */
  coins: number;
  cost: number;
  odds: Partial<Record<PrizeKind, number>>;
}
type Spin = { status: "won"; kind: PrizeKind; prize: string; items: string[] } | { status: "closed" | "limit" | "friends" | "short" | "all" };

const FRIENDS = 3;
const TURN_MS = 4600;
const KINDS: PrizeKind[] = ["piece", "christmas", "car", "pack"];
const TINT: Record<PrizeKind, string> = { piece: "#ff6a13", christmas: "#17814f", car: "#f2f2ee", pack: "#e8c15a" };
/** round the wheel: each kind in several slices, which together are as wide as its chance */
const ROUND: PrizeKind[] = ["piece", "christmas", "piece", "car", "piece", "christmas", "piece", "pack", "piece", "christmas", "car", "christmas"];

function slices(odds: State["odds"]) {
  let at = 0;
  return ROUND.flatMap((kind) => {
    const size = ((odds[kind] ?? 0) * 360) / ROUND.filter((k) => k === kind).length;
    at += size;
    return size ? [{ kind, from: at - size, size }] : [];
  });
}
const point = (deg: number, r: number) => `${(r * Math.sin((deg * Math.PI) / 180)).toFixed(3)} ${(-r * Math.cos((deg * Math.PI) / 180)).toFixed(3)}`;
// (a slice that is the whole wheel has no edges: two halves)
const sector = (from: number, size: number): string => (size > 359 ? sector(0, 180) + sector(180, 180) : `M0 0L${point(from, 80)}A80 80 0 ${size > 180 ? 1 : 0} 1 ${point(from + size, 80)}Z`);

/** a thing from the wheel or the shop: its name, and its picture */
export function thingOf(prize: string) {
  const [kind, id] = prize.split(":");
  const picture = (src: string) => <img src={`/cars/${src}.webp`} alt="" />;
  if (kind === "livery") {
    const l = HOLIDAY_LIVERIES.find((x) => x.id === id)!;
    return { name: t("{name} livery", { name: t(l.name) }), look: dots([l.paint, l.paint2]) };
  }
  if (kind === "colour") {
    const c = COLOURS.find((x) => x.id === id)!;
    return { name: t("{name} line colour", { name: t(c.name) }), look: dots([c.swatch ?? c.hex]) };
  }
  if (prize === "pack:christmas") return { name: packName("christmas"), look: null };
  if (prize === "all") return { name: t("The six cars"), look: null };
  if (kind === "pack" || kind === "car") return { name: kind === "pack" ? packName(id as "1988") : `${t("Car")} ${id}`, look: picture(`garage-${id}`) };
  return { name: `${{ nose: t("Nose and front wing"), rearWing: t("Rear wing"), rims: t("Rims") }[kind]} ${id}`, look: picture(`pack-${kind}-${id}`) };
}

/** The prize wheel, in the garage. The server draws the prize and it is theirs before this turns: the wheel only shows it. */
export function Wheel({ onWon, onCoins, onUse }: { onWon: () => void; onCoins: () => void; onUse: (prize: string) => void }) {
  const [state, setState] = useState<State | null>(null);
  /** the odds the wheel is cut by: still those of the last spin while its prize is shown */
  const [odds, setOdds] = useState<State["odds"]>(WHEEL_ODDS);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const [turning, setTurning] = useState(false);
  const [prize, setPrize] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const live = useRef(true);
  const timer = useRef(0);
  /** takes the focus when the button that had it goes, so the keys still reach the garage */
  const page = useRef<HTMLDivElement>(null);

  const load = async () => {
    let s = await rpc<State>("my_wheel", {});
    if (s?.named && s.code === null) {
      await adoptInviteCode(null);
      s = await rpc<State>("my_wheel", {});
    }
    if (s?.code) await adoptInviteCode(s.code);
    if (live.current) {
      setState(s);
      setFailed(!s);
    }
    return s;
  };
  useEffect(() => {
    live.current = true;
    page.current?.focus();
    // (first ties this browser's code to the name, where it isn't yet)
    if (signedIn()) void refreshInvites().then(load).then((s) => s && live.current && setOdds(s.odds));
    return () => {
      live.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);

  const spin = async (coins: boolean) => {
    const now = state!.odds;
    setPrize(null);
    setOdds(now);
    setTurning(true);
    page.current?.focus();
    const r = await rpc<Spin>("spin_wheel", { p_coins: coins });
    if (r?.status === "won") {
      // theirs from here on, whether or not they stay to watch
      saveItems(r.items);
      if (!live.current) return;
      onWon();
      const of = slices(now).filter((x) => x.kind === r.kind);
      const on = of[Math.floor(Math.random() * of.length)];
      const stop = on.from + on.size * (0.15 + 0.7 * Math.random());
      setTurn((x) => (Math.floor(x / 360) + 6) * 360 + 360 - stop);
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      timer.current = window.setTimeout(() => {
        setPrize(r.prize);
        setTurning(false);
        void load();
      }, still ? 0 : TURN_MS + 150);
      return;
    }
    if (!live.current) return;
    setTurning(false);
    // no answer, or something changed on another device: see where they stand
    const s = await load();
    if (!r) setFailed(true);
    if (s && live.current) setOdds(s.odds);
  };
  const invite = async () => {
    if (!(await sendInvite()) || !live.current) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const percent = (x: number) => new Intl.NumberFormat(LANG, { style: "percent", maximumFractionDigits: 1 }).format(x);
  const kindName: Record<PrizeKind, string> = { piece: t("A piece: nose, rear wing or rims"), christmas: t("A Christmas livery or line colour"), car: t("A car, without its pieces"), pack: t("A whole pack") };
  const empty = !!state && !Object.keys(state.odds).length;
  const spins = state ? Math.min(Math.floor(state.ready / FRIENDS), state.left) : 0;
  const paid = !!state && !empty && state.left > 0 && state.coins >= state.cost;
  const won = prize ? thingOf(prize) : null;
  const usable = prize && !prize.startsWith("colour:");

  return (
    <div ref={page} tabIndex={-1} className="gar-wheel outline-none">
      <div className="gar-turner">
        <svg viewBox="-100 -100 200 200" aria-hidden="true">
          <g style={{ transform: `rotate(${turn}deg)`, transitionDuration: turning ? `${TURN_MS}ms` : "0ms" } as CSSProperties}>
            <circle r="98" fill="#17191c" />
            <circle className="gar-turner-band" r="90" fill="none" strokeWidth="3.5" pathLength="100" strokeDasharray="17 8" />
            {slices(empty ? WHEEL_ODDS : odds).map((s) => (
              <path key={s.from} d={sector(s.from, s.size)} fill={TINT[s.kind]} stroke="#0b0c0e" strokeWidth="1.4" />
            ))}
            <circle r="23" fill="#0b0c0e" />
            {[0, 72, 144, 216, 288].map((a) => (
              <path key={a} d="M-2.6 -5L-4 -19H4L2.6 -5Z" fill="#8d939b" transform={`rotate(${a})`} />
            ))}
            <circle r="6" fill="#c9ccd1" />
          </g>
          <path d="M-8 -100H8L0 -80Z" fill="#f2f2ee" stroke="#0b0c0e" strokeWidth="1.6" />
        </svg>
      </div>

      <div className="min-w-0">
        <div role="status">
          {won ? (
            <div className="gar-won">
              {won.look}
              <p>
                <span className="block text-[13px]">{t("You won. It's in your account.")}</span>
                <span className="wide block text-[20px] leading-tight text-paint">{won.name}</span>
                {!usable && <span className="block text-[13px]">{t("Pick it in the menu, under Your colour.")}</span>}
              </p>
            </div>
          ) : (
            <>
              <h3 className="wide text-[22px] leading-tight text-paint">{t("Prize wheel")}</h3>
              <p className="mt-1 max-w-[52ch]">{t("A spin is free for every three friends who come in on your link and play on two days. Or it takes {n} coins ({price}).", { n: state?.cost ?? 100, price: aboutEuros(state?.cost ?? 100) })}</p>
            </>
          )}
        </div>

        {!signedIn() ? (
          <div className="gar-buys">
            <a className="gar-go" href={withLang("/login")}>{t("Sign in to spin")}</a>
          </div>
        ) : failed ? (
          <div className="gar-buys items-center">
            <p className="text-paint" role="alert">{t("The wheel can't be reached right now.")}</p>
            <button type="button" className="gar-tool text-[15px] font-semibold" onClick={() => void load().then((s) => s && setOdds(s.odds))}>{t("Try again")}</button>
          </div>
        ) : !state ? (
          <p className="my-4">{t("Loading…")}</p>
        ) : !state.open ? (
          <p className="my-4 text-paint">{t("The wheel isn't open yet.")}</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-paint">
              {state.named && <span className="gar-friends" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} data-on={state.ready >= n} />)}</span>}
              <span className="font-semibold">
                {empty ? t("You have everything on the wheel. Your friends stay saved.")
                  : spins ? (spins === 1 ? t("You have 1 spin") : t("You have {n} spins", { n: spins }))
                  : !state.left ? t("That's 4 spins this month. More on the 1st.")
                  : !state.named ? t("Your friends are counted on your racing name.")
                  : t("{n} of 3 friends", { n: state.ready })}
              </span>
              <span>{t("You have {n} coins", { n: state.coins })}</span>
            </div>
            {state.once > 0 && <p className="text-[13px]">{state.once === 1 ? t("1 more has played once: they count after a second day.") : t("{n} more have played once: they count after a second day.", { n: state.once })}</p>}
            <div className="gar-buys">
              {usable && <button type="button" className="gar-go" onClick={() => onUse(prize)}>{t("Put it on the car")}</button>}
              {spins > 0 && !empty && (
                <button type="button" className={usable ? "gar-tool text-[15px] font-semibold" : "gar-go"} disabled={turning} onClick={() => void spin(false)}>{prize ? t("Spin again") : t("Spin")}</button>
              )}
              {!spins && !empty && state.left > 0 && (
                <button type="button" className={usable || !paid ? "gar-tool text-[15px] font-semibold" : "gar-go"} disabled={turning} onClick={() => (paid ? void spin(true) : onCoins())}>{paid ? t("Spin for {n} coins", { n: state.cost }) : t("Get coins")}</button>
              )}
              {state.named ? (
                <button type="button" className={spins || paid || empty || prize ? "gar-tool text-[15px] font-semibold" : "gar-go"} onClick={() => void invite()}>{copied ? t("Link copied") : t("Invite friends")}</button>
              ) : (
                <a className="gar-tool text-[15px] font-semibold" href={withLang("/profile")}>{t("Choose a racing name")}</a>
              )}
            </div>
          </>
        )}

        {!empty && (!signedIn() || state) && (
          <>
            <p className="wide mt-3 text-[15px] text-paint">{t("Chances")}</p>
            <ul className="gar-odds">
              {KINDS.filter((k) => odds[k]).map((k) => (
                <li key={k}>
                  <i style={{ background: TINT[k] }} aria-hidden="true" />
                  <span>{kindName[k]}</span>
                  <b>{percent(odds[k]!)}</b>
                </li>
              ))}
            </ul>
            <p className="text-[13px]">{t("Only things you don't have come up. At most 4 spins a month. A friend counts for 180 days.")}</p>
          </>
        )}
      </div>
    </div>
  );
}
