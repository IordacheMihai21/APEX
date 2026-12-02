import { load, save } from "./circuits";
import { t } from "../i18n";
import { dailyNumber, dateKey } from "./daily";

/**
 * Backmarker (first called Deep cut): five Formula 1 questions a day, the same for everyone, 25 seconds each. Any right answer scores, but the
 * fewer players gave the same one, the more: Hamilton for "a world champion" scores little, Jochen Rindt a lot.
 * The questions and their right answers come from F1DB (game/deepcut.json, from
 * tools/track-builder/src/build-deepcut.ts), each answer with a guess at how often players would give it. That guess
 * stands in for the real counts until enough players have answered, and fades out as they do.
 */
export type Pool = "driver" | "team" | "circuit";
export interface DeepCutQuestion {
  pool: Pool;
  text: string;
  /** [index into the pool, the share of players expected to give it] */
  answers: [number, number][];
}
export interface DeepCutData {
  pools: Record<Pool, string[]>;
  questions: DeepCutQuestion[];
}

export const ROUNDS = 5;
export const SECONDS = 25;
/** How many players the built-in guess counts as: below this many real answers, it still weighs in. */
const PRIOR_PLAYERS = 10;

/** Today's five questions (indexes): five consecutive ones from the list, which is already in play order. */
export const dailyQuestions = (count: number, key = dateKey()) => Array.from({ length: ROUNDS }, (_, k) => (dailyNumber(key) * ROUNDS + k) % count);

/** Lowercase, no accents, letters and digits only: "Räikkönen" and "raikkonen" match. */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .trim();

/**
 * The names a typed query could mean, from the whole pool (every driver, team or circuit, right or not, so the list
 * gives nothing away). A name matches when one of its words, or the whole name, starts with the query.
 */
export function suggest(pool: string[], query: string, limit = 6): number[] {
  const q = fold(query);
  if (!q) return [];
  const whole: number[] = [];
  const word: number[] = [];
  pool.forEach((name, i) => {
    const f = fold(name);
    if (f.startsWith(q)) whole.push(i);
    else if (f.split(" ").some((w) => w.startsWith(q)) || f.replace(/ /g, "").startsWith(q.replace(/ /g, ""))) word.push(i);
  });
  return [...whole, ...word].slice(0, limit);
}

/** The share of players giving this answer: the real counts, with the built-in guess standing in for PRIOR_PLAYERS. */
export const answerShare = (prior: number, same = 0, total = 0) => (same + PRIOR_PLAYERS * prior) / (total + PRIOR_PLAYERS);

/** 100 for an answer nobody else gave, falling off steeply for the common ones (half the players: 29). */
export const roundPoints = (share: number) => Math.max(0, Math.min(100, Math.round(100 * (1 - Math.sqrt(share)))));

/** One round played: what was answered (null: time ran out), and its result, kept so a day never needs the data again. */
export interface DeepRound {
  answer: string | null;
  right: boolean;
  points: number;
  /** the share of players who gave the same answer, 0-1 */
  share: number;
  /** the most given answer, when the server could say */
  top?: string | null;
}

const KEY = "apex.deepcut.v1";
const loadDays = () => load<{ days: Record<string, DeepRound[]> }>(KEY, { days: {} }).days;

export const deepRounds = (key = dateKey()): DeepRound[] => loadDays()[key] ?? [];
export const deepDone = (rounds: DeepRound[]) => rounds.length >= ROUNDS;
export const deepScore = (rounds: DeepRound[]) => rounds.reduce((a, r) => a + r.points, 0);

/** Record a round; ignored once the day's five are in. */
export function recordDeepRound(round: DeepRound, key = dateKey()): DeepRound[] {
  const days = loadDays();
  const rounds = days[key] ?? [];
  if (deepDone(rounds)) return rounds;
  const next = [...rounds, round];
  save(KEY, { days: { ...days, [key]: next } });
  return next;
}

/** Update a round's counts once the server has answered (the points were first shown from the guess). */
export function settleDeepRound(index: number, round: DeepRound, key = dateKey()): DeepRound[] {
  const days = loadDays();
  const rounds = days[key] ?? [];
  if (!rounds[index]) return rounds;
  const next = rounds.map((r, i) => (i === index ? round : r));
  save(KEY, { days: { ...days, [key]: next } });
  return next;
}

export const deepDoneDays = () =>
  Object.entries(loadDays())
    .filter(([, r]) => deepDone(r))
    .map(([k]) => k);

export function deepStats() {
  const days = loadDays();
  const scores = deepDoneDays().map((k) => deepScore(days[k]));
  return { played: scores.length, best: scores.length ? Math.max(...scores) : null, average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
}

export type DeepGrade = "purple" | "green" | "yellow" | "red" | "miss";
export const deepGrade = (r: DeepRound): DeepGrade => (!r.right ? "miss" : r.points >= 80 ? "purple" : r.points >= 55 ? "green" : r.points >= 30 ? "yellow" : "red");

const SQUARE: Record<DeepGrade, string> = { purple: "🟪", green: "🟩", yellow: "🟨", red: "🟥", miss: "⬛" };
export function deepShare(rounds: DeepRound[], link: string, key = dateKey()): string {
  return `${t("Lapdle Backmarker #{n}", { n: dailyNumber(key) })} ${deepScore(rounds)}/${ROUNDS * 100}\n${rounds.map((r) => SQUARE[deepGrade(r)]).join("")}\n${link}`;
}

export function deepVerdict(score: number): string {
  return t(score >= 400 ? "Paddock historian" : score >= 300 ? "Grid expert" : score >= 180 ? "Knows the grid" : "Highlights viewer");
}
