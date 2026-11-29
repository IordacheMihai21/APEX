import { load, save } from "./circuits";
import { t } from "../i18n";
import { dailyNumber, dateKey } from "./daily";

/**
 * Grid Contexto: guess the secret driver of the day. Every driver who started a World Championship race is ranked by
 * how much they have in common with the secret one (teammates, teams, nationality, era, what they won); a guess shows
 * its place in that order, P1 being the secret driver. Unlimited guesses; a hint names a driver halfway up from the
 * best guess so far. Data: game/contexto.json, from tools/track-builder/src/build-contexto.ts (F1DB).
 */
/** [name, nation, tier (3 champion, 2 winner, 1 podium, 0), starts, seasons as team * 100 + (year - 1950)] */
export type ContextoDriver = [string, number, number, number, number[]];
export interface ContextoData {
  nations: string[];
  teams: string[];
  drivers: ContextoDriver[];
  secrets: number[];
}

const teamOf = (s: number) => Math.floor(s / 100);
const yearOf = (s: number) => (s % 100) + 1950;

/** How much driver b has in common with a; teammates count most, then shared teams, nationality, era, palmarès. */
export function closeness(a: ContextoDriver, b: ContextoDriver): number {
  const sa = new Set(a[4]);
  const mates = b[4].filter((s) => sa.has(s)).length;
  const ta = new Set(a[4].map(teamOf));
  const shared = new Set(b[4].map(teamOf).filter((x) => ta.has(x))).size;
  const ya = a[4].map(yearOf);
  const yb = b[4].map(yearOf);
  const gap = Math.max(0, Math.min(...yb) - Math.max(...ya), Math.min(...ya) - Math.max(...yb));
  return 30 * Math.min(mates, 3) + 14 * Math.min(shared, 3) + (a[1] === b[1] ? 28 : 0) + 22 * Math.exp(-gap / 6) + (a[2] === b[2] ? 14 : Math.abs(a[2] - b[2]) === 1 ? 6 : 0);
}

/** Every driver's place (1 = the secret one) for this secret driver; ties go to the better known, first in the list. */
export function ranking(drivers: ContextoDriver[], secret: number): number[] {
  const score = drivers.map((d, i) => (i === secret ? Infinity : closeness(drivers[secret], d)));
  const order = drivers.map((_, i) => i).sort((x, y) => score[y] - score[x] || x - y);
  const rank = new Array<number>(drivers.length);
  order.forEach((i, k) => (rank[i] = k + 1));
  return rank;
}

export const dailySecret = (data: ContextoData, key = dateKey()) => data.secrets[dailyNumber(key) % data.secrets.length];

/** A hint: the first driver not yet guessed from halfway between P1 and the best guess (from P{start} with none). */
export function hintFor(rank: number[], guessed: number[], start = 120): number | null {
  const best = guessed.length ? Math.min(...guessed.map((g) => rank[g])) : start * 2;
  if (best <= 2) return null;
  const byRank = rank.map((r, i) => [r, i]).sort((a, b) => a[0] - b[0]);
  const taken = new Set(guessed);
  for (let r = Math.max(2, Math.floor(best / 2)); r < best; r++) if (!taken.has(byRank[r - 1][1])) return byRank[r - 1][1];
  return null;
}

export type Band = "green" | "yellow" | "red";
export const band = (r: number): Band => (r <= 25 ? "green" : r <= 120 ? "yellow" : "red");
/** How full the guess's bar is: a log scale, so the climb from P300 to P30 shows as much as from P30 to P3. */
export const barWidth = (r: number, total: number) => (r <= 1 ? 100 : Math.max(4, Math.min(100, 100 * (1 - Math.log(r) / Math.log(total)))));

export interface ContextoDay {
  guesses: number[];
  /** the guesses that came from a hint */
  hints: number[];
  solved?: boolean;
  gaveUp?: boolean;
}

const KEY = "apex.contexto.v1";
const loadDays = () => load<{ days: Record<string, ContextoDay> }>(KEY, { days: {} }).days;
export const contextoDay = (key = dateKey()): ContextoDay => loadDays()[key] ?? { guesses: [], hints: [] };
export const contextoOver = (d: ContextoDay) => !!d.solved || !!d.gaveUp;

export function saveContextoDay(d: ContextoDay, key = dateKey()) {
  save(KEY, { days: { ...loadDays(), [key]: d } });
}

export const contextoDoneDays = () =>
  Object.entries(loadDays())
    .filter(([, d]) => contextoOver(d))
    .map(([k]) => k);

const SQUARE: Record<Band, string> = { green: "🟩", yellow: "🟨", red: "🟥" };
export function contextoShare(d: ContextoDay, rank: number[], link: string, key = dateKey()): string {
  const count = (b: Band) => d.guesses.filter((g) => band(rank[g]) === b).length;
  const head = d.gaveUp
    ? t("Lapdle Grid Contexto #{n}: retired after {g} guesses", { n: dailyNumber(key), g: d.guesses.length })
    : t("Lapdle Grid Contexto #{n}: P1 in {g} guesses", { n: dailyNumber(key), g: d.guesses.length }) + (d.hints.length ? ` · ${t("{h} hints", { h: d.hints.length })}` : "");
  return `${head}\n${(["green", "yellow", "red"] as Band[]).map((b) => `${SQUARE[b]} ${count(b)}`).join("\n")}\n${link}`;
}
