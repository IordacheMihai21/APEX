/**
 * What the garage's shop holds, and what this player owns of it. Off unless the site is built with VITE_SHOP=on (and
 * accounts): then nothing is locked and nothing about it shows. Ownership is by thing; a pack is a list of things. The
 * server decides (supabase/migrations/20261231_entitlements.sql) and this browser keeps a copy, so the garage works offline.
 */
import type { CarModel } from "./game3d/garage";
import { ACCOUNTS_ON, signedIn } from "./online";

export const SHOP_ON = ACCOUNTS_ON && import.meta.env.VITE_SHOP === "on";

type SoldCar = Exclude<CarModel, "2026">;
export type PackId = SoldCar | "christmas";
export const CAR_PACKS: SoldCar[] = ["1988", "1992", "2004", "2009", "2020", "2023"];
const car = (y: SoldCar) => ({ price: 500, items: [`car:${y}`, `nose:${y}`, `rearWing:${y}`, `rims:${y}`] });
/** What one thing costs in coins, by kind. A car is sold only with its pack: its price counts once some of the pack is theirs. Prices are shown from here and charged by the server from its own (20270103_coins.sql). */
export const ITEM_COINS = { car: 250, nose: 100, rearWing: 100, rims: 100, livery: 60, colour: 40 };
/** What money buys: coins, at the same rate whatever the size. In euros, tax included. */
export const COIN_PACKS = [
  { id: "300", price: 2.99, coins: 300 },
  { id: "500", price: 4.99, coins: 500 },
  { id: "1000", price: 9.99, coins: 1000 },
  { id: "2000", price: 19.99, coins: 2000 },
];
/** In coins; a pack costs less than its things one by one. */
export const PACKS: Record<PackId, { price: number; items: string[] }> = {
  "1988": car("1988"), "1992": car("1992"), "2004": car("2004"), "2009": car("2009"), "2020": car("2020"), "2023": car("2023"),
  christmas: { price: 300, items: ["livery:evergreen", "livery:candy", "livery:frost", "livery:sweater", "livery:special", "livery:midnight", "colour:holly", "colour:snow", "colour:tinsel"] },
};
/** the car packs still missing, 1 to 6 of them, bought together */
const ALL_CARS = [500, 800, 1100, 1400, 1700, 2000];

/** The wheel's chances for a player with nothing, to show a guest. The server has its own (20270101_wheel.sql): what a player sees is from there. */
export type PrizeKind = "piece" | "christmas" | "car" | "pack";
export const WHEEL_ODDS: Record<PrizeKind, number> = { piece: 0.65, christmas: 0.25, car: 0.08, pack: 0.02 };

const ITEMS_KEY = "apex.items";
const KEPT_KEY = "apex.kept";
const WANTED_KEY = "apex.wanted";
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

/** This player's things; null when they're signed in and the server hasn't told this browser yet. */
function mine(): string[] | null {
  if (!signedIn()) return [];
  try {
    const list = JSON.parse(read(ITEMS_KEY) ?? "null") as unknown;
    return Array.isArray(list) ? (list as string[]) : null;
  } catch {
    return null;
  }
}
export function saveItems(items: string[] | null) {
  if (items) localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  else localStorage.removeItem(ITEMS_KEY);
  if (items?.includes(`car:${keptCar()}`)) localStorage.removeItem(KEPT_KEY);
}

export const owns = (item: string) => SHOP_ON && !!mine()?.includes(item);
/** Whether this is still to be unlocked. Not while the player's list is unknown: their own car would be swapped out and saved over. */
export function locked(item: string): boolean {
  const list = SHOP_ON ? mine() : null;
  return !!list && !list.includes(item);
}
export const carLocked = (m: CarModel) => m !== "2026" && locked(`car:${m}`);
/** What a thing costs this player, and what it opens: a piece ("nose:2009"), a pack ("pack:2009") or "all" six cars; never more than what's missing would piece by piece. Null: theirs already, or a car without its pack. */
export function thingCoins(thing: string, owned = mine() ?? []): { price: number; items: string[] } | null {
  const pack = (id: PackId) => {
    const items = PACKS[id].items.filter((i) => !owned.includes(i));
    return { price: Math.min(PACKS[id].price, items.reduce((sum, i) => sum + ITEM_COINS[i.split(":")[0] as keyof typeof ITEM_COINS], 0)), items };
  };
  const [kind, id] = thing.split(":");
  if (thing === "all") {
    const left = CAR_PACKS.map(pack).filter((p) => p.items.length);
    return left.length ? { price: Math.min(ALL_CARS[left.length - 1], left.reduce((sum, p) => sum + p.price, 0)), items: left.flatMap((p) => p.items) } : null;
  }
  if (kind === "pack") return id in PACKS && pack(id as PackId).items.length ? pack(id as PackId) : null;
  return kind !== "car" && Object.values(PACKS).some((p) => p.items.includes(thing)) && !owned.includes(thing) ? { price: ITEM_COINS[kind as keyof typeof ITEM_COINS], items: [thing] } : null;
}

/** The car a player without an account had before the shop: theirs for good once they make one (my_items() checks they had played). */
export const keptCar = () => read(KEPT_KEY) as CarModel | null;
export function keepCar(m: CarModel) {
  try {
    if (!signedIn() && !keptCar()) localStorage.setItem(KEPT_KEY, m);
  } catch {
    /* private mode */
  }
}

/** The order Stripe's page sent the player back with (?paid=), until it is confirmed. Read now: App rewrites the address. */
export const back = { paid: SHOP_ON && typeof location !== "undefined" ? new URLSearchParams(location.search).get("paid") : null };

/** The car as it was being tried, to come back to after signing in (this tab only): garage.ts reads it. */
export function want(look: object | null) {
  try {
    if (look) sessionStorage.setItem(WANTED_KEY, JSON.stringify(look));
    else sessionStorage.removeItem(WANTED_KEY);
  } catch {
    /* they find it again in the garage */
  }
}
export function wanted(): unknown {
  try {
    return SHOP_ON ? JSON.parse(sessionStorage.getItem(WANTED_KEY) ?? "null") : null;
  } catch {
    return null;
  }
}
