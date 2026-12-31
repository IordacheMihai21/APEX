/**
 * The player's daily habit across all games: the play streak and the days
 * they played. It is derived from each game's own records (nothing extra is
 * stored), so it is always consistent with them and counts days played before
 * it existed. A day counts when at least one game of the daily set was
 * finished; a "perfect day" is the whole set.
 */
import { dateKey } from "../modes/daily";
import { GAMES, type GameId, dailySet } from "./registry";
import { restoredDays } from "../online";
import { brakingDoneDays } from "../modes/braking";

export interface PlayStreak {
  /** days in a row with a daily game finished, up to today (or yesterday, until today is played) */
  current: number;
  best: number;
  /** today already counts */
  playedToday: boolean;
  /** days with at least one daily game finished */
  daysPlayed: number;
  /** days with the whole daily set finished */
  perfectDays: number;
}

const previous = (key: string) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return dateKey(d);
};

/** Which daily games were finished on each day: those of the set, and those that were or will be in it. */
export function playedDays(): Map<string, (GameId | "braking-point")[]> {
  const days = new Map<string, (GameId | "braking-point")[]>();
  for (const g of GAMES.filter((x) => x.inDailySet))
    for (const day of g.doneDays?.() ?? []) {
      const list = days.get(day) ?? [];
      list.push(g.id);
      days.set(day, list);
    }
  // Retired Braking Point still counts for streaks on the days it belonged to the daily set.
  for (const day of brakingDoneDays()) {
    if (day >= "2026-10-17") continue;
    const list = days.get(day) ?? [];
    list.push("braking-point");
    days.set(day, list);
  }
  // days played on this player's other browser, brought back by a restore link (online.ts)
  for (const day of restoredDays()) if (!days.has(day)) days.set(day, []);
  return days;
}

/** Whether a day's games make that day's whole set (before 17 October Braking Point stands in for Make the corner). */
export const fullSet = (day: string, games: (GameId | "braking-point")[]) =>
  dailySet(day).every((g) => games.includes(g.id) || (g.id === "make-the-corner" && games.includes("braking-point")));

/** From this day a full daily set scores a second Grand Prix (the server's championship() uses the same date). */
export const SET_BONUS_FROM = "2026-12-10";

/** This month's Grands Prix as the Championship counts them: one a day played, two for a full set from SET_BONUS_FROM. */
export function monthGps(today = dateKey()): number {
  let n = 0;
  for (const [day, games] of playedDays())
    if (day.slice(0, 7) === today.slice(0, 7) && day <= today) n += day >= SET_BONUS_FROM && fullSet(day, games) ? 2 : 1;
  return n;
}

/** Days in a row up to today, or up to yesterday while today is still to play (the run lives until midnight). */
export function currentRun(days: { has(day: string): boolean }, today = dateKey()): number {
  let n = 0;
  for (let d = days.has(today) ? today : previous(today); days.has(d); d = previous(d)) n++;
  return n;
}

export function playStreak(today = dateKey()): PlayStreak {
  const days = playedDays();
  const played = (d: string) => days.has(d);

  const playedToday = played(today);
  const current = currentRun(days, today);

  // the best run: walk the played days in order, counting consecutive ones
  let best = 0;
  let run = 0;
  let last: string | null = null;
  for (const d of [...days.keys()].filter((k) => k <= today).sort()) {
    run = last !== null && previous(d) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = d;
  }

  const perfectDays = [...days].filter(([day, games]) => fullSet(day, games)).length;
  return { current, best: Math.max(best, current), playedToday, daysPlayed: days.size, perfectDays };
}
