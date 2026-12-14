/**
 * The player's car (the garage): its paint, its second colour and its race number, kept on this device only for now
 * (a shared, moderated version comes later). No three.js here, so the game's bundle can read it cheaply.
 *
 * Number 1 is the champion's: only the driver who set yesterday's fastest Daily Quali lap (under their board name)
 * may run it, for the day. Everyone else picks from 2 to 99. A driver who has earned it can also keep their own
 * number, as in F1.
 */
import { fetchBoard, fetchRecentBoards, myNickname } from "../online";
import { dateKey } from "../modes/schedule";

export interface Garage {
  paint: string;
  paint2: string;
  /** a third colour, on the 1992 car's top (none: its main colour) */
  paint3?: string;
  /** a holiday livery's pattern over the main paint (game/holiday.ts), drawn in `ink`; none: plain */
  pattern?: 0 | 1 | 2 | 3;
  ink?: string;
  /** the player's own number, 2-99 (null: none chosen yet) */
  number: number | null;
  /** run number 1 on the days they've earned it */
  useOne: boolean;
  /** the swappable parts (cosmetic only: the lap is the same) */
  parts: CarParts;
  /** which car (cosmetic only: the lap is the same) */
  model: CarModel;
}

/** the cars on offer: the 2026 car (with its parts), the 1988 turbo car, the 1992 active-suspension car, the 2004 V10 car, the 2009 car, the 2020 car and the 2023 car */
export const CAR_MODELS = ["2026", "1988", "1992", "2004", "2009", "2020", "2023"] as const;
export type CarModel = (typeof CAR_MODELS)[number];

/** the front wing: the 2026 car's own, a straight 1990s two-element wing, or a 2000s wing with a dipped centre */
export const FRONT_WINGS = ["2026", "1990s", "2000s"] as const;
/** the rear wing: the 2026 car's own, a steep high-downforce stack (Monaco) or a thin low-drag plane (Monza) */
export const REAR_WINGS = ["2026", "high", "low"] as const;
export interface CarParts {
  halo: boolean;
  /** rim size in inches: 18 since 2022, 13 before */
  wheels: 13 | 18;
  frontWing: (typeof FRONT_WINGS)[number];
  rearWing: (typeof REAR_WINGS)[number];
}
export const DEFAULT_PARTS: CarParts = { halo: true, wheels: 18, frontWing: "2026", rearWing: "2026" };

/** the saved parts, each checked (an unknown value falls back to the 2026 car's) */
export function validParts(p: unknown): CarParts {
  const o = (p && typeof p === "object" ? p : {}) as Partial<CarParts>;
  return {
    halo: o.halo !== false,
    wheels: o.wheels === 13 ? 13 : 18,
    frontWing: FRONT_WINGS.includes(o.frontWing as CarParts["frontWing"]) ? (o.frontWing as CarParts["frontWing"]) : "2026",
    rearWing: REAR_WINGS.includes(o.rearWing as CarParts["rearWing"]) ? (o.rearWing as CarParts["rearWing"]) : "2026",
  };
}

/** the paints on offer: no team's colours copied, all bright enough to read on a track */
export const PAINTS = ["#ff6a13", "#e10600", "#1e5bc6", "#00a19c", "#2fa84f", "#ffd400", "#ff2d8a", "#7a3cff", "#f2f2ee", "#141518"];
export const PAINTS2 = ["#141518", "#f2f2ee", "#3b4048", "#c9a227", "#0d2a5c"];
/** One friend who plays from your link unlocks this ultraviolet and acid-lime car. */
export const PULSE_LIVERY = { paint: "#6945ff", paint2: "#b8ff3b" };
/** the special livery, for three friends who played from your link: hot pink with turquoise, as the Neon grid car */
export const NEON_LIVERY = { paint: "#ff2d95", paint2: "#19e3d6" };

/**
 * The old cars' period colours (no names or logos: the colours alone), put on when the car is picked: the 1988 car
 * white with a fluorescent red top, the 1992 car white with a dark blue nose and floor and a yellow top, the 2004 car white with dark blue wings, the 2009 car white with fluorescent yellow, the 2020 car black with silver wings, the 2023 car dark blue.
 */
export const CLASSIC_LOOKS: Partial<Record<CarModel, Pick<Garage, "paint" | "paint2" | "paint3">>> = {
  "1988": { paint: "#f4f4f0", paint2: "#f0461e", paint3: undefined },
  "1992": { paint: "#f4f4f0", paint2: "#0d2a6c", paint3: "#f2c200" },
  "2004": { paint: "#f4f4f0", paint2: "#0d2a6c", paint3: undefined },
  "2009": { paint: "#f4f4f0", paint2: "#d8f000", paint3: undefined },
  "2020": { paint: "#141518", paint2: "#c3c7cc", paint3: undefined },
  "2023": { paint: "#1b2a5c", paint2: "#141518", paint3: undefined },
};

const KEY = "apex.garage";
export const DEFAULT_GARAGE: Garage = { paint: PAINTS[0], paint2: PAINTS2[0], number: null, useOne: true, parts: DEFAULT_PARTS, model: "2026" };

export function loadGarage(): Garage {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Garage> | null;
    if (!g) return { ...DEFAULT_GARAGE, parts: { ...DEFAULT_PARTS } };
    return {
      paint: typeof g.paint === "string" && /^#[0-9a-f]{6}$/i.test(g.paint) ? g.paint : DEFAULT_GARAGE.paint,
      paint2: typeof g.paint2 === "string" && /^#[0-9a-f]{6}$/i.test(g.paint2) ? g.paint2 : DEFAULT_GARAGE.paint2,
      paint3: typeof g.paint3 === "string" && /^#[0-9a-f]{6}$/i.test(g.paint3) ? g.paint3 : undefined,
      pattern: g.pattern === 1 || g.pattern === 2 || g.pattern === 3 ? g.pattern : undefined,
      ink: typeof g.ink === "string" && /^#[0-9a-f]{6}$/i.test(g.ink) ? g.ink : undefined,
      number: validNumber(g.number) ? g.number : null,
      useOne: g.useOne !== false,
      parts: validParts(g.parts),
      model: CAR_MODELS.includes(g.model as CarModel) ? (g.model as CarModel) : "2026",
    };
  } catch {
    return { ...DEFAULT_GARAGE, parts: { ...DEFAULT_PARTS } };
  }
}

export function saveGarage(g: Garage) {
  try {
    localStorage.setItem(KEY, JSON.stringify(g));
  } catch {
    // private mode: it lasts the visit
  }
}

/** a number a player may pick for themselves: 2 to 99 (1 is earned, not picked) */
export function validNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 2 && n <= 99;
}

const CHAMP_KEY = "apex.champion";

/**
 * Whether this device set yesterday's fastest Daily Quali lap, under its board name (checked once a day, then kept).
 * False when offline or unnamed: the champion is whoever tops the named board.
 */
export async function isChampion(today = dateKey()): Promise<boolean> {
  try {
    const kept = JSON.parse(localStorage.getItem(CHAMP_KEY) ?? "null") as { day: string; yes: boolean } | null;
    if (kept?.day === today) return kept.yes;
  } catch {
    /* check again */
  }
  const me = myNickname();
  if (!me) return false;
  const y = new Date(`${today}T12:00:00`);
  y.setDate(y.getDate() - 1);
  const yesterday = dateKey(y);
  const boards = await fetchRecentBoards();
  const day = boards?.find((b) => b.day === yesterday);
  if (!day) return false;
  const top = await fetchBoard({ day: yesterday, trackId: day.trackId, condition: day.condition }, 1);
  if (!top) return false;
  const yes = top[0]?.pos === 1 && top[0].nickname === me;
  try {
    localStorage.setItem(CHAMP_KEY, JSON.stringify({ day: today, yes }));
  } catch {
    /* not kept */
  }
  return yes;
}

/** the number on the car today: 1 for the champion who wants it, else their own (null: none) */
export function numberToday(g: Garage, champion: boolean): number | null {
  return champion && g.useOne ? 1 : g.number;
}
