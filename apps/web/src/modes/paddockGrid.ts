import DATA from "../game/grid.json";
import { load, save, seeded } from "./circuits";
import { roundPoints } from "./deepcut";
import { t } from "../i18n";
import { dailyNumber, dateKey } from "./daily";

/**
 * Paddock Grid: a 3x3 board, three categories across the top and three down the side (teams, nationalities,
 * achievements). Each cell wants a driver who fits both its row and its column; nine guesses for nine cells, and a
 * driver counts once. A right answer scores by how rare it is: the share of the cell's drivers' fame it holds (as
 * Backmarker's built-in guess), so Hamilton for "Mercedes x World champion" scores little and Rosberg more.
 * The facts come from F1DB (game/grid.json, built by npm run build:grid, CC BY 4.0). A day's grid comes from the date,
 * the same for everyone.
 */
export const SIZE = 3;
export const CELLS = SIZE * SIZE;
export const GUESSES = CELLS;
/** a cell needs this many drivers who fit, so it is never a one-name riddle */
const MIN_FIT = 3;

export interface Category {
  id: string;
  kind: "team" | "nation" | "fact";
  title: string;
  members: number[];
}
export const DRIVERS: string[] = DATA.drivers;
export const GRID_SOURCE = DATA.source;
const FAME: number[] = DATA.fame;
const CATS = DATA.categories as Category[];
const SETS = new Map(CATS.map((c) => [c.id, new Set(c.members)]));

export interface Puzzle {
  rows: Category[];
  cols: Category[];
}

/** the drivers who fit a cell (cell = row * 3 + column) */
export function fits(p: Puzzle, cell: number): number[] {
  const col = SETS.get(p.cols[cell % SIZE].id)!;
  return p.rows[Math.floor(cell / SIZE)].members.filter((d) => col.has(d));
}

/**
 * Nine different drivers on the board, the best known first, keeping any squares already filled (a small
 * backtracking search, the squares with the fewest options first). Null when it can't be done.
 */
export function fillBoard(p: Puzzle, keep = new Map<number, number>()): Map<number, number> | null {
  const open = Array.from({ length: CELLS }, (_, c) => c).filter((c) => !keep.has(c));
  const lists = new Map(open.map((c) => [c, fits(p, c)]));
  open.sort((a, b) => lists.get(a)!.length - lists.get(b)!.length);
  const out = new Map(keep);
  const used = new Set(keep.values());
  const go = (i: number): boolean => {
    if (i === open.length) return true;
    for (const d of lists.get(open[i])!) {
      if (used.has(d)) continue;
      used.add(d);
      out.set(open[i], d);
      if (go(i + 1)) return true;
      used.delete(d);
      out.delete(open[i]);
    }
    return false;
  };
  return go(0) ? out : null;
}
const solvable = (p: Puzzle) => fillBoard(p) !== null;

const pick = <T>(xs: T[], rand: () => number) => xs[Math.floor(rand() * xs.length)];

/**
 * The day's grid: three teams down the side (the big ones more often), and across the top one more team, one
 * nationality or achievement, and one achievement, in a shuffled order. Redrawn until every cell has at least
 * MIN_FIT drivers and the board can be filled with nine different ones.
 */
export function dailyGrid(key = dateKey()): Puzzle {
  const rand = seeded(dailyNumber(key) * 7919 + 101);
  const teams = CATS.filter((c) => c.kind === "team");
  // the big teams twice in the hat
  const hat = [...teams, ...teams.filter((c) => c.members.length >= 20)];
  const nations = CATS.filter((c) => c.kind === "nation");
  const facts = CATS.filter((c) => c.kind === "fact");
  for (let tries = 0; tries < 2000; tries++) {
    const rows: Category[] = [];
    while (rows.length < SIZE) {
      const c = pick(hat, rand);
      if (!rows.includes(c)) rows.push(c);
    }
    const team = pick(hat, rand);
    const second = rand() < 0.5 ? pick(nations, rand) : pick(facts, rand);
    const fact = pick(facts, rand);
    // a Fisher-Yates shuffle: sort() with a random comparator differs between browsers' engines
    const cols = [team, second, fact];
    for (let i = cols.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [cols[i], cols[j]] = [cols[j], cols[i]];
    }
    if (new Set([...rows, ...cols]).size !== SIZE * 2) continue;
    const p = { rows, cols };
    if (Array.from({ length: CELLS }, (_, c) => fits(p, c).length).every((n) => n >= MIN_FIT) && solvable(p)) return p;
  }
  throw new Error(`no grid for ${key}`);
}

/** The points a right answer scores: rarer drivers (a smaller share of the cell's fame) score more, 100 at most. */
export function cellPoints(p: Puzzle, cell: number, driver: number): number {
  const all = fits(p, cell);
  const sum = all.reduce((a, d) => a + FAME[d], 0);
  return roundPoints(FAME[driver] / sum);
}

/** the answers shown once the day is over: the player's own, and nine different best-known drivers round them */
export const revealed = (p: Puzzle, filled: Map<number, { driver: number }>) =>
  fillBoard(p, new Map([...filled].map(([c, f]) => [c, f.driver]))) ?? new Map<number, number>();

export interface Guess {
  cell: number;
  driver: number;
}
const KEY = "apex.paddockgrid.v1";
const loadDays = () => load<{ days: Record<string, Guess[]> }>(KEY, { days: {} }).days;
export const gridGuesses = (key = dateKey()): Guess[] => loadDays()[key] ?? [];

/** The day so far: the filled cells (cell → driver and points), the guesses left, and whether it's over. */
export function gridState(p: Puzzle, guesses: Guess[]) {
  const filled = new Map<number, { driver: number; points: number }>();
  for (const g of guesses) if (!filled.has(g.cell) && fits(p, g.cell).includes(g.driver)) filled.set(g.cell, { driver: g.driver, points: cellPoints(p, g.cell, g.driver) });
  const left = GUESSES - guesses.length;
  const points = [...filled.values()].reduce((a, f) => a + f.points, 0);
  return { filled, left, points, over: left <= 0 || filled.size === CELLS };
}

/** Records a guess; a used driver, a filled cell or a finished day leave it unchanged. Returns the day's guesses. */
export function recordGridGuess(p: Puzzle, g: Guess, key = dateKey()): Guess[] {
  const days = loadDays();
  const guesses = days[key] ?? [];
  const s = gridState(p, guesses);
  if (s.over || s.filled.has(g.cell) || [...s.filled.values()].some((f) => f.driver === g.driver)) return guesses;
  const next = [...guesses, g];
  save(KEY, { days: { ...days, [key]: next } });
  return next;
}

export const gridDoneDays = () =>
  Object.entries(loadDays())
    .filter(([k, g]) => gridState(dailyGrid(k), g).over)
    .map(([k]) => k);

export function gridStats() {
  const days = loadDays();
  const states = gridDoneDays().map((k) => gridState(dailyGrid(k), days[k]));
  return { played: states.length, full: states.filter((s) => s.filled.size === CELLS).length, best: Math.max(0, ...states.map((s) => s.points)) };
}

export function gridShare(p: Puzzle, guesses: Guess[], link: string, key = dateKey()): string {
  const s = gridState(p, guesses);
  const rows = Array.from({ length: SIZE }, (_, r) =>
    Array.from({ length: SIZE }, (_, c) => {
      const f = s.filled.get(r * SIZE + c);
      return !f ? "⬜" : f.points >= 70 ? "🟪" : "🟩";
    }).join(""),
  );
  return `${t("Lapdle Paddock Grid #{n}", { n: dailyNumber(key) })} ${s.filled.size}/${CELLS} · ${t("{n} pts", { n: s.points })}\n${rows.join("\n")}\n${link}`;
}
