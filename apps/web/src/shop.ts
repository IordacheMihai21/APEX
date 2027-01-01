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
const car = (y: SoldCar) => ({ price: 4.99, items: [`car:${y}`, `nose:${y}`, `rearWing:${y}`, `rims:${y}`] });
/** Prices in euros, tax included: shown here, charged by the server from its own list. */
export const PACKS: Record<PackId, { price: number; items: string[] }> = {
  "1988": car("1988"), "1992": car("1992"), "2004": car("2004"), "2009": car("2009"), "2020": car("2020"), "2023": car("2023"),
  christmas: { price: 2.99, items: ["livery:evergreen", "livery:candy", "livery:frost", "livery:sweater", "livery:special", "livery:midnight", "colour:holly", "colour:snow", "colour:tinsel"] },
};
/** all six cars, by how many whole packs the player already has */
export const ALL_CARS = [19.99, 16.99, 13.99, 10.99, 7.99, 4.99];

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
/** What all six cars cost this player, and whether that is all of them or the rest (null: one or none left to get). */
export function allCars(): { price: number; rest: boolean } | null {
  const list = mine() ?? [];
  const whole = CAR_PACKS.filter((p) => PACKS[p].items.every((i) => list.includes(i))).length;
  return whole >= CAR_PACKS.length - 1 ? null : { price: ALL_CARS[whole], rest: whole > 0 };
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
