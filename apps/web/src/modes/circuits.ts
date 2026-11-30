import { CATALOG } from "../game/catalog";
import { OUTLINES } from "../game/outlines";

export type Continent = "Europe" | "Asia" | "North America" | "South America";

/**
 * Public facts about the real circuits, for the trivia games: official lap
 * length, official corner count, the year of the first world championship
 * Grand Prix held there, race distance in laps, and the 2025 pole lap.
 * Venue facts only: no teams, drivers or results.
 *
 * Sources (checked 2026-10-03): length, first Grand Prix and laps from the
 * circuit panel on formula1.com's 2025 race pages; corners from the current
 * Grand Prix layout in each circuit's Wikipedia infobox (formula1.com doesn't
 * list them); pole laps from Jolpica (api.jolpi.ca, the Ergast successor),
 * via outlines.ts. Spielberg is the 2025 layout's official 4.326 km.
 */
export interface CircuitFacts {
  id: string;
  name: string;
  country: string;
  flag: string;
  continent: Continent;
  lengthKm: number;
  turns: number;
  firstGp: number;
  laps: number;
  poleMs: number | null;
  /** the season of the pole lap in poleMs, when it isn't the latest (2025) */
  poleYear?: number;
}

const FACTS: Record<string, Omit<CircuitFacts, "id" | "name" | "country" | "flag" | "poleMs">> = {
  monza: { continent: "Europe", lengthKm: 5.793, turns: 11, firstGp: 1950, laps: 53 },
  spa: { continent: "Europe", lengthKm: 7.004, turns: 19, firstGp: 1950, laps: 44 },
  silverstone: { continent: "Europe", lengthKm: 5.891, turns: 18, firstGp: 1950, laps: 52 },
  suzuka: { continent: "Asia", lengthKm: 5.807, turns: 18, firstGp: 1987, laps: 53 },
  monaco: { continent: "Europe", lengthKm: 3.337, turns: 19, firstGp: 1950, laps: 78 },
  interlagos: { continent: "South America", lengthKm: 4.309, turns: 15, firstGp: 1973, laps: 71 },
  hungaroring: { continent: "Europe", lengthKm: 4.381, turns: 14, firstGp: 1986, laps: 70 },
  "red-bull-ring": { continent: "Europe", lengthKm: 4.326, turns: 10, firstGp: 1970, laps: 71 },
  zandvoort: { continent: "Europe", lengthKm: 4.259, turns: 14, firstGp: 1952, laps: 72 },
  austin: { continent: "North America", lengthKm: 5.513, turns: 20, firstGp: 2012, laps: 56 },
  barcelona: { continent: "Europe", lengthKm: 4.657, turns: 14, firstGp: 1991, laps: 66 },
  imola: { continent: "Europe", lengthKm: 4.909, turns: 19, firstGp: 1980, laps: 63 },
};

/** The twelve real circuits, in catalog order. */
export const CIRCUITS: CircuitFacts[] = CATALOG.filter((t) => FACTS[t.id]).map((t) => ({
  id: t.id,
  name: t.name,
  country: t.country,
  flag: t.flag,
  poleMs: OUTLINES[t.id]?.realPoleMs ?? null,
  ...FACTS[t.id],
}));

export const circuit = (id: string) => CIRCUITS.find((c) => c.id === id)!;

/**
 * Official figures for circuits that are in the game for a race week only (not in CIRCUITS, so the minigames, the
 * trivia and the circuit guides don't change). Sources (checked 2026-11-10): formula1.com Las Vegas circuit panel
 * (6.201 km, 17 corners, 50 laps, first Grand Prix 2023); pole is the 2024 lap (2025 qualifying was wet).
 */
export const EVENT_FACTS: Record<string, CircuitFacts> = {
  "las-vegas": { id: "las-vegas", name: "Las Vegas", country: "United States", flag: "🇺🇸", poleMs: 92_312, poleYear: 2024, continent: "North America", lengthKm: 6.201, turns: 17, firstGp: 2023, laps: 50 },
  // formula1.com and the FIA (checked 2026-11-30): 5.281 km and 16 corners since the 2021 layout, 58 laps, first Grand
  // Prix 2009; pole 2025 1:22.207
  "yas-marina": { id: "yas-marina", name: "Yas Marina", country: "United Arab Emirates", flag: "🇦🇪", poleMs: 82_207, continent: "Asia", lengthKm: 5.281, turns: 16, firstGp: 2009, laps: 58 },
};
/** The official figures for any circuit in the game, race-week ones included (undefined for the test circuit). */
export const factsOf = (id: string): CircuitFacts | undefined => CIRCUITS.find((c) => c.id === id) ?? EVENT_FACTS[id];

/** A circuit's public address segment (/circuits/<slug>): the venue's place name where the internal id carries a sponsor's. */
export const circuitSlug = (id: string) => (id === "red-bull-ring" ? "spielberg" : id);
export const circuitBySlug = (slug: string) => CIRCUITS.find((c) => circuitSlug(c.id) === slug);

/** Circuits with a guide page (/circuits/<slug>): the twelve, then the race-week ones. Only the guides use this list. */
export const GUIDE_CIRCUITS: CircuitFacts[] = [...CIRCUITS, ...Object.values(EVENT_FACTS)];
export const guideBySlug = (slug: string) => GUIDE_CIRCUITS.find((c) => circuitSlug(c.id) === slug);

/** A small seeded generator (mulberry32), so a day's puzzle is the same for everyone. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function load<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return { ...fallback };
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* records just won't persist */
  }
}
