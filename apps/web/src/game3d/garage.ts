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
import { type PackId, carLocked, keepCar, locked, wanted } from "../shop";
import { type EngineKind, ENGINES } from "./engines";

export interface Garage {
  paint: string;
  paint2: string;
  /** a third colour, on the 1992 car's top (none: its main colour) */
  paint3?: string;
  /** a pattern over the main paint, drawn in `ink`: 1 to 3 the holiday liveries' (game/holiday.ts), the rest PATTERNS; none: plain */
  pattern?: number;
  ink?: string;
  /** colours of their own for smaller parts (none: they follow the main or the second colour) */
  colours: Partial<Record<Area, string>>;
  /** how the paint shines */
  finish: Finish;
  numberStyle: (typeof NUMBER_STYLES)[number];
  /** whose garage it is, on its wall (none: the board name); kept on this device */
  name?: string;
  /** the player's own number, 2-99 (null: none chosen yet) */
  number: number | null;
  /** run number 1 on the days they've earned it */
  useOne: boolean;
  /** the swappable parts (cosmetic only: the lap is the same) */
  parts: CarParts;
  /** which car (cosmetic only: the lap is the same) */
  model: CarModel;
  /** the engine it sounds like (none: the car's own) */
  engine?: EngineKind;
}

/** the cars on offer: the 2026 car (with its parts), the 1988 turbo car, the 1992 active-suspension car, the 2004 V10 car, the 2009 car, the 2020 car and the 2023 car */
export const CAR_MODELS = ["2026", "1988", "1992", "2004", "2009", "2020", "2023"] as const;
export type CarModel = (typeof CAR_MODELS)[number];
/** the cars whose nose, rear wing and rims go on any other (pieceSwap.ts), in the parts by their year */
export const PIECE_YEARS = ["1988", "1992", "2004", "2009", "2020", "2023"] as const;
export type PieceYear = (typeof PIECE_YEARS)[number];

/** the parts with a colour of their own: the line along the side (2026), the wings (2026), the halo (2026), the driver's helmet and its visor */
export const AREAS = ["accent", "wings", "halo", "helmet", "visor"] as const;
export type Area = (typeof AREAS)[number];
/** "flip" turns to another colour at a glancing angle */
export const FINISHES = ["gloss", "satin", "matte", "metallic", "chrome", "flip"] as const;
export type Finish = (typeof FINISHES)[number];
export const NUMBER_STYLES = ["plain", "roundel", "outline"] as const;
/** the patterns anyone may paint on: racing stripes, chequers, a fade, camouflage, dazzle, halftone dots (drawn in carF1.ts) */
export const PATTERNS = [4, 5, 6, 7, 8, 9] as const;

/** the front wing, 2026 car only: its own, or one after an earlier time (carParts.ts) */
export const FRONT_WINGS = ["2026", "1980s", "1990s", "2000s", "2010s"] as const;
/** the rear wing, 2026 car only: its own, the 1980s box, the dipped one of 2017 to 2021, a steep high-downforce stack (Monaco) or a thin low-drag plane (Monza) */
export const REAR_WINGS = ["2026", "1980s", "spoon", "high", "low"] as const;
/** any car: what the engine cover carries, and the extra little wings */
export const COVERS = ["own", "fin", "airbox"] as const;
export const EXTRAS = ["none", "t", "x"] as const;
/** any car: the tread, the sidewall's marking and the rims */
export const TYRES = ["slick", "grooved", "inter", "wet"] as const;
export const SIDEWALLS = ["band", "arcs", "letters", "wall", "plain"] as const;
export const RIMS = ["own", "five", "mesh", "ten", "fan", "cover"] as const;
export interface CarParts {
  halo: boolean;
  /** rim size in inches: 18 since 2022, 13 before */
  wheels: 13 | 18;
  /** "2026": the car's own, whichever car; a year: that car's nose and wing */
  frontWing: (typeof FRONT_WINGS)[number] | PieceYear;
  rearWing: (typeof REAR_WINGS)[number] | PieceYear;
  cover: (typeof COVERS)[number];
  extra: (typeof EXTRAS)[number];
  tyre: (typeof TYRES)[number];
  rim: (typeof RIMS)[number] | PieceYear;
  /** none: as the car came (the 2026 car a band, the old ones lettering) */
  sidewall?: (typeof SIDEWALLS)[number];
  /** the sidewall marking's colour (none: the soft's red, the old cars' off-white) */
  band?: string;
  /** (none: the rim's own dark metal) */
  rimColour?: string;
}
export const DEFAULT_PARTS: CarParts = { halo: true, wheels: 18, frontWing: "2026", rearWing: "2026", cover: "own", extra: "none", tyre: "slick", rim: "own" };

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (x: unknown) => (typeof x === "string" && HEX.test(x) ? x : undefined);
const oneOf = <T>(list: readonly T[], x: unknown) => (list.includes(x as T) ? (x as T) : undefined);
/** without the keys that have nothing in them */
const filled = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** the saved parts, each checked (an unknown value falls back to the 2026 car's) */
export function validParts(p: unknown): CarParts {
  const o = (p && typeof p === "object" ? p : {}) as Partial<CarParts>;
  return filled({
    halo: o.halo !== false,
    wheels: o.wheels === 13 ? 13 : 18,
    frontWing: oneOf([...FRONT_WINGS, ...PIECE_YEARS], o.frontWing) ?? "2026",
    rearWing: oneOf([...REAR_WINGS, ...PIECE_YEARS], o.rearWing) ?? "2026",
    cover: oneOf(COVERS, o.cover) ?? "own",
    extra: oneOf(EXTRAS, o.extra) ?? "none",
    tyre: oneOf(TYRES, o.tyre) ?? "slick",
    rim: oneOf([...RIMS, ...PIECE_YEARS], o.rim) ?? "own",
    sidewall: oneOf(SIDEWALLS, o.sidewall),
    band: hex(o.band),
    rimColour: hex(o.rimColour),
  });
}

/** the paints on offer, all bright enough to read on a track */
export const PAINTS = ["#ff6a13", "#e10600", "#1e5bc6", "#00a19c", "#2fa84f", "#ffd400", "#ff2d8a", "#7a3cff", "#f2f2ee", "#141518"];
export const PAINTS2 = ["#141518", "#f2f2ee", "#3b4048", "#c9a227", "#0d2a5c"];
/** the sidewall colours the tyres have worn, by compound */
export const COMPOUNDS: [string, string][] = [
  ["#ff8fc2", "Hypersoft"], ["#7b3fe4", "Ultrasoft"], ["#e8121b", "Soft"], ["#ffd12e", "Medium"], ["#f2f2ee", "Hard compound"], ["#ff7a1a", "Superhard"], ["#2fa84f", "Intermediate"], ["#2f8be6", "Full wet"],
];
export const RIM_COLOURS = ["#3a3e45", "#141518", "#c9ccd1", "#c9a227", "#f2f2ee", "#e10600"];
type Livery = Pick<Garage, "paint" | "paint2"> & Partial<Pick<Garage, "pattern" | "ink" | "finish" | "colours">>;
/** ready-made looks for anyone, in the spirit of well-known colour schemes */
export const LOOKS: (Livery & { id: string; name: string })[] = [
  { id: "gold", name: "Black and gold", paint: "#141518", paint2: "#c9a227", colours: { accent: "#c9a227", helmet: "#141518", visor: "#c9a227" } },
  { id: "racing", name: "Racing stripes", paint: "#0d2a5c", paint2: "#f2f2ee", pattern: 4, ink: "#f2f2ee" },
  { id: "emerald", name: "Emerald", paint: "#0b8a4a", paint2: "#1e5bc6", colours: { accent: "#ffd400" }, finish: "metallic" },
  { id: "flag", name: "Chequered flag", paint: "#f2f2ee", paint2: "#141518", pattern: 5, ink: "#141518" },
  { id: "test", name: "Winter test", paint: "#3b4048", paint2: "#141518", pattern: 8, ink: "#f2f2ee", finish: "matte" },
  { id: "mirror", name: "Mirror", paint: "#c9ccd1", paint2: "#e10600", finish: "chrome" },
  { id: "chameleon", name: "Chameleon", paint: "#00a19c", paint2: "#141518", finish: "flip" },
];
/**
 * The colours of the 2026 grid, laid where each car wears them (teamPaint in carF1.ts, by pattern number). The colours alone:
 * no names, numbers, sponsors or logos, and each is called by its colours.
 */
export const TEAM_LOOKS: (Livery & { id: string; name: string })[] = [
  { id: "papaya", name: "Papaya and black", paint: "#ff7a00", paint2: "#141518", ink: "#0f6f8c", pattern: 10, colours: { wings: "#ff7a00", halo: "#141518", accent: "#ff7a00", helmet: "#ff7a00" } },
  { id: "scarlet", name: "Scarlet and white", paint: "#d3121d", paint2: "#1b1c1f", ink: "#f4f4f0", pattern: 11, colours: { wings: "#1b1c1f", halo: "#1b1c1f", helmet: "#d3121d" } },
  { id: "midnight", name: "Midnight blue", paint: "#0c1640", paint2: "#1a35b8", ink: "#d9142b", pattern: 12, colours: { accent: "#ffc61a", wings: "#1a35b8", halo: "#0c1640", helmet: "#1a35b8" } },
  { id: "arrow", name: "Black and silver", paint: "#0f1012", paint2: "#c3c8ce", ink: "#00b8a4", pattern: 13, colours: { wings: "#1b1d20", halo: "#0f1012", accent: "#00b8a4", helmet: "#c3c8ce" } },
  { id: "emerald26", name: "Racing green", paint: "#006a4e", paint2: "#141518", ink: "#d4ea1c", pattern: 14, finish: "satin", colours: { wings: "#141518", halo: "#006a4e", accent: "#d4ea1c", helmet: "#006a4e" } },
  { id: "azure", name: "Blue and pink", paint: "#1672d8", paint2: "#ff66c0", ink: "#141518", pattern: 15, colours: { wings: "#ff66c0", halo: "#ff66c0", accent: "#ff66c0", helmet: "#ff66c0" } },
  { id: "snow", name: "White and red", paint: "#f2f2ee", paint2: "#e0161c", ink: "#141518", pattern: 16, colours: { wings: "#f2f2ee", halo: "#f2f2ee", accent: "#e0161c", helmet: "#e0161c" } },
  { id: "porcelain", name: "White and blue", paint: "#f2f2ee", paint2: "#1646d2", ink: "#e01a2b", pattern: 17, finish: "satin", colours: { accent: "#ffc61a", wings: "#f2f2ee", halo: "#141518", helmet: "#1646d2" } },
  { id: "electric", name: "Electric blue", paint: "#0f32e0", paint2: "#27a9d6", ink: "#f2f2ee", pattern: 18, colours: { accent: "#141518", wings: "#141518", halo: "#141518", helmet: "#0f32e0" } },
  { id: "titanium", name: "Titanium and red", paint: "#b9bcc0", paint2: "#f0281e", ink: "#141518", pattern: 19, finish: "metallic", colours: { accent: "#f0281e", wings: "#141518", halo: "#b9bcc0", helmet: "#f0281e" } },
  { id: "halves", name: "Black and white halves", paint: "#e9e9e6", paint2: "#141518", ink: "#6d7177", pattern: 20, colours: { accent: "#e9e9e6", wings: "#8b8f95", halo: "#141518", helmet: "#e9e9e6" } },
];
/** the schemes a dark LAPDLE reads better on */
export const DARK_MARKS = [16, 17, 19];
/** One friend who plays from your link unlocks this ultraviolet and acid-lime car. */
export const PULSE_LIVERY = { paint: "#6945ff", paint2: "#b8ff3b" };
/** the special livery, for three friends who played from your link: hot pink with turquoise, as the Neon grid car */
export const NEON_LIVERY = { paint: "#ff2d95", paint2: "#19e3d6" };

/**
 * The colours each car comes in, put on when it is picked. Lapdle's own: the models are after real cars, so none of these
 * may be the colours a team ran, of any year.
 */
export const OWN_LOOKS: Record<CarModel, Pick<Garage, "paint" | "paint2" | "paint3" | "finish">> = {
  "1988": { paint: "#f1e6cf", paint2: "#5b1f5e", paint3: undefined, finish: "gloss" },
  "1992": { paint: "#efe4cf", paint2: "#a4532c", paint3: "#24272b", finish: "gloss" },
  "2004": { paint: "#b9c7a0", paint2: "#3a1f3d", paint3: undefined, finish: "gloss" },
  "2009": { paint: "#ff7a66", paint2: "#14213d", paint3: undefined, finish: "gloss" },
  "2020": { paint: "#6b4fd8", paint2: "#f2f2ee", paint3: undefined, finish: "metallic" },
  "2023": { paint: "#ece7da", paint2: "#2b2e33", paint3: "#3fc49a", finish: "satin" },
  "2026": { paint: "#d9c7a3", paint2: "#141518", paint3: "#0f7c80", finish: "metallic" },
};

/**
 * The look the standings show the others: they know the garage's own colours only
 * (supabase/migrations/20261118_garage_standings.sql), so one mixed by the player goes as the nearest of those.
 */
export function sharedLook(g: Pick<Garage, "paint" | "paint2">) {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // (the liveries earned with friends go as they are: nobody lands on one by mixing)
  const nearest = (hex: string, from: string[], earned: string[]) => {
    if (earned.includes(hex)) return hex;
    const a = rgb(hex);
    const off = (c: string) => rgb(c).reduce((sum, x, i) => sum + (x - a[i]) ** 2, 0);
    return from.reduce((best, c) => (off(c) < off(best) ? c : best));
  };
  return { paint: nearest(g.paint, PAINTS, [PULSE_LIVERY.paint, NEON_LIVERY.paint]), paint2: nearest(g.paint2, PAINTS2, [PULSE_LIVERY.paint2, NEON_LIVERY.paint2]) };
}

/** the car as the 3D scenes draw it */
export const lookOf = (g: Garage) => ({ paint: g.paint, paint2: g.paint2, paint3: g.paint3, pattern: g.pattern, ink: g.ink, finish: g.finish, numberStyle: g.numberStyle, parts: g.parts, model: g.model, ...g.colours, accent: g.colours.accent ?? "#f2f2ee" });

/** the engines the old cars had; the others are V6 hybrids */
const OWN_ENGINE: Partial<Record<CarModel, EngineKind>> = { "1988": "turbo", "1992": "v10", "2004": "v10", "2009": "v8" };
export const engineOf = (g: Garage): EngineKind => g.engine ?? OWN_ENGINE[g.model] ?? "hybrid";

const KEY = "apex.garage";
export const DEFAULT_GARAGE: Garage = { paint: PAINTS[0], paint2: PAINTS2[0], colours: {}, finish: "gloss", numberStyle: "plain", number: null, useOne: true, parts: DEFAULT_PARTS, model: "2026" };

/** The player's garage. A car they don't own (shop.ts) comes back as the 2026 car, here for every game at once. */
export function loadGarage(): Garage {
  const g = savedGarage();
  if (carLocked(g.model)) {
    keepCar(g.model);
    g.model = "2026";
  }
  return { ...g, parts: withoutPieces(g.parts, piecesDue(g)) };
}
/** the car they were trying when they went to sign in */
export const wantedGarage = () => {
  const g = wanted();
  return g && typeof g === "object" ? checked(g) : null;
};
function savedGarage(): Garage {
  try {
    return checked(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return checked(null);
  }
}

// ---- trying: anything goes on the car in the garage, and only what is theirs is saved or raced
/** the parts that come in a pack, and what each is called there */
export const PIECES = { frontWing: "nose", rearWing: "rearWing", rim: "rims" } as const;
type PieceKey = keyof typeof PIECES;
/** something on the car that isn't theirs, and the pack it comes in */
export interface Due {
  what: "car" | "livery" | PieceKey;
  pack: PackId;
}
const piecesDue = (g: Garage): Due[] =>
  (Object.keys(PIECES) as PieceKey[]).flatMap((what) => {
    const year = PIECE_YEARS.find((y) => y === g.parts[what]);
    // (a car's own pieces are part of it)
    return year && year !== g.model && locked(`${PIECES[what]}:${year}`) ? [{ what, pack: year }] : [];
  });
const withoutPieces = (p: CarParts, due: Due[], back: CarParts = DEFAULT_PARTS): CarParts =>
  ({ ...p, ...Object.fromEntries(due.flatMap(({ what }) => (what === "car" || what === "livery" ? [] : [[what, back[what]]]))) });
/** What on this car is still to be bought. `livery`: it wears a Christmas one that isn't theirs (ui/Garage3D.tsx knows). */
export const dueOn = (g: Garage, livery: boolean): Due[] => [
  ...(carLocked(g.model) ? [{ what: "car", pack: g.model as PackId } as const] : []),
  ...(livery ? [{ what: "livery", pack: "christmas" } as const] : []),
  ...piecesDue(g),
];
/** The car without what is still to be bought: that goes back to what they had before, the rest stays as they made it. */
export function theirs(g: Garage, due: Due[]): Garage {
  if (!due.length) return g;
  const had = loadGarage();
  const { paint, paint2, paint3, pattern, ink, finish, colours, model } = had;
  const car = due.some((d) => d.what === "car");
  const back: Garage = {
    ...g,
    ...(car || due.some((d) => d.what === "livery") ? { paint, paint2, paint3, pattern, ink, finish, colours } : {}),
    ...(car ? { model } : {}),
  };
  // (on their own car again, the other one's pieces are due too)
  return { ...back, parts: withoutPieces(back.parts, piecesDue(back), had.parts) };
}

function checked(x: unknown): Garage {
  try {
    const g = x as Partial<Garage> | null;
    if (!g) return { ...DEFAULT_GARAGE, parts: { ...DEFAULT_PARTS }, colours: {} };
    return {
      paint: hex(g.paint) ?? DEFAULT_GARAGE.paint,
      paint2: hex(g.paint2) ?? DEFAULT_GARAGE.paint2,
      paint3: hex(g.paint3),
      pattern: Number.isInteger(g.pattern) && g.pattern! >= 1 && g.pattern! <= 9 + TEAM_LOOKS.length ? g.pattern : undefined,
      ink: hex(g.ink),
      colours: filled(Object.fromEntries(AREAS.map((a) => [a, hex(g.colours?.[a])]))),
      finish: oneOf(FINISHES, g.finish) ?? "gloss",
      numberStyle: oneOf(NUMBER_STYLES, g.numberStyle) ?? "plain",
      name: typeof g.name === "string" && g.name.trim() ? g.name.slice(0, 16) : undefined,
      number: validNumber(g.number) ? g.number : null,
      useOne: g.useOne !== false,
      parts: validParts(g.parts),
      model: CAR_MODELS.includes(g.model as CarModel) ? (g.model as CarModel) : "2026",
      engine: ENGINES.includes(g.engine as EngineKind) ? g.engine : undefined,
    };
  } catch {
    return { ...DEFAULT_GARAGE, parts: { ...DEFAULT_PARTS }, colours: {} };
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
