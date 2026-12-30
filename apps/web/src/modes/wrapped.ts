import { CATALOG } from "../game/catalog";
import { fullSet, playedDays } from "../games/profile";
import { type GameId, game } from "../games/registry";
import { allDailies, bestMedal } from "./daily";
import { cornerDoneDays, cornerScore, dayRuns } from "./makeCornerDay";

/**
 * Lapdle Wrapped: the player's year on this device, as a story of full-screen cards and a picture to share (ui/Wrapped.tsx). Read
 * only from what the games already keep locally: nothing is sent anywhere.
 */
export const WRAPPED_FROM = "2026-12-24";

export interface Persona {
  id: "pole" | "iron" | "noline" | "rain" | "corner" | "allrounder" | "trivia" | "pit" | "weekend";
  name: string;
  line: string;
}
const PERSONAS: Record<Persona["id"], Omit<Persona, "id">> = {
  pole: { name: "The Pole Sitter", line: "Saturday is your day: nobody wanted to start behind you." },
  iron: { name: "The Iron Man", line: "Rain, work or holidays, you were on the grid every day." },
  noline: { name: "The Late Braker", line: "Who needs a racing line? You found your own braking points." },
  rain: { name: "The Rain Master", line: "When the track got wet, you got faster." },
  corner: { name: "The Apex Hunter", line: "One corner a day, and you nailed it." },
  allrounder: { name: "The All-Rounder", line: "Every game in the set, done. Proper team-leader stuff." },
  trivia: { name: "The Paddock Brain", line: "Circuits, drivers, numbers: you knew them all." },
  pit: { name: "The Pit Wall", line: "Fast hands and a cool head: the crew would hire you." },
  weekend: { name: "The Weekend Warrior", line: "You came, you raced, you'll be back for more." },
};

export interface Wrapped {
  year: number;
  days: number;
  games: number;
  bestStreak: number;
  perfectDays: number;
  firstDay: string | null;
  /** the days raced, oldest first, for the calendar card */
  playedOn: string[];
  /** first and last day of the longest streak */
  streakFrom: string | null;
  streakTo: string | null;
  favouriteGame: string | null;
  /** up to five games, most played first, with the days each was played */
  topGames: { name: string; days: number }[];
  laps: number;
  poles: number;
  medals: number;
  favouriteCircuit: string | null;
  favouriteCircuitId: string | null;
  cornerBest: number | null;
  cornerDays: number;
  hardRuns: number;
  persona: Persona;
}

/** The values with how often each comes up, most first (the first seen wins a tie). */
const ranked = <T,>(xs: T[]): [T, number][] => {
  const n = new Map<T, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
};
const next = (key: string) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function wrapped(year = 2026): Wrapped {
  const y = String(year);
  const played = [...playedDays()].filter(([k]) => k.startsWith(y)).sort(([a], [b]) => a.localeCompare(b));
  let bestStreak = 0;
  let run = 0;
  let from: string | null = null;
  let streakFrom: string | null = null;
  let streakTo: string | null = null;
  let last: string | null = null;
  for (const [k] of played) {
    if (last !== null && next(last) === k) run++;
    else [run, from] = [1, k];
    if (run > bestStreak) [bestStreak, streakFrom, streakTo] = [run, from, k];
    last = k;
  }
  const ids = played.flatMap(([, g]) => g);
  const top = ranked(ids.filter((g): g is GameId => g !== "braking-point"));
  const fav = top[0]?.[0] ?? null;
  const quali = allDailies().filter((r) => r.key.startsWith(y) && !r.archive);
  const medals = quali.map(bestMedal);
  const poles = medals.filter((m) => m === "pole").length;
  const track = ranked(quali.map((r) => r.trackId))[0]?.[0] ?? null;
  const wetMedals = quali.filter((r, i) => r.condition === "wet" && medals[i]).length;
  const corner = cornerDoneDays().filter((k) => k.startsWith(y));
  const scores = corner.map((k) => cornerScore(dayRuns(k)));
  const hardRuns = corner.flatMap((k) => dayRuns(k)).filter((r) => r.hard).length;
  const perfectDays = played.filter(([k, g]) => fullSet(k, g)).length;

  // the first that fits, most special first
  const id: Persona["id"] =
    poles >= 5 ? "pole"
    : bestStreak >= 14 ? "iron"
    : hardRuns >= 6 ? "noline"
    : wetMedals >= 4 ? "rain"
    : perfectDays >= 7 ? "allrounder"
    : corner.length >= 10 && Math.max(...scores) >= 900 ? "corner"
    : fav === "mystery" || fav === "higher-lower" || fav === "paddock-grid" || fav === "grid-contexto" ? "trivia"
    : fav === "pit-stop" ? "pit"
    : "weekend";

  return {
    year,
    days: played.length,
    games: ids.length,
    bestStreak,
    perfectDays,
    firstDay: played[0]?.[0] ?? null,
    playedOn: played.map(([k]) => k),
    streakFrom,
    streakTo,
    topGames: top.slice(0, 5).map(([g, n]) => ({ name: game(g).name, days: n })),
    favouriteGame: fav ? game(fav).name : null,
    laps: quali.reduce((a, r) => a + r.laps.length, 0),
    poles,
    medals: medals.filter(Boolean).length,
    favouriteCircuit: track ? (CATALOG.find((c) => c.id === track)?.name ?? null) : null,
    favouriteCircuitId: track,
    cornerBest: scores.length ? Math.max(...scores) : null,
    cornerDays: corner.length,
    hardRuns,
    persona: { id, ...PERSONAS[id] },
  };
}
