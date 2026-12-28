/**
 * Per-game analytics, the numbers a monetisation partner asks for: how many
 * who open a game finish it (completion), how many come back the next day
 * (retention), and how many games a visit plays (depth). Umami is
 * cookieless and has no idea who anyone is, so each event carries a few coarse
 * buckets worked out on the device from what it already keeps (see
 * games/profile.ts): how many days it has played, when it last played, how much
 * of today's set is done. Never an id, a date or a time; nothing is stored for
 * this.
 *
 * Events:
 *   Visit           once per page load: last_played, player, app (opened as the installed app), lang
 *   Game started    game, mode, player
 *   Game finished   game, mode, player, today (daily set done, "3/5"), plus a result
 *   Daily set done  the whole set finished today: player
 *   Share           a result shared or copied: what (the game, or "challenge"), player
 */
import { track } from "../analytics";
import { standalone } from "../install";
import { reminderPlayed } from "../reminder";
import { roadPlayed } from "../community";
import { countRetry, recordGame } from "../online";
import { LANG } from "../i18n";
import { dateKey } from "../modes/daily";
import { playedDays } from "./profile";
import { type GameId, todayProgress } from "./registry";

/** Games outside the registry that report too. */
export type Tracked = GameId | "trivia";
export type Mode = "daily" | "practice" | "endless" | "archive";
type Props = Record<string, string | number | boolean>;

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY_MS);

/** How long this device has played: days with a daily game finished. */
export function playerBucket(days: number): string {
  return days <= 1 ? "new" : days <= 3 ? "2-3 days" : days <= 7 ? "4-7 days" : days <= 30 ? "8-30 days" : "31+ days";
}

/** When this device last finished a daily game, before today. */
export function lastPlayedBucket(days: Iterable<string>, today = dateKey()): string {
  let last: string | null = null;
  for (const d of days) if (d < today && (last === null || d > last)) last = d;
  if (last === null) return "never";
  const gap = daysBetween(last, today);
  return gap === 1 ? "yesterday" : gap <= 7 ? "2-7 days ago" : "8+ days ago";
}

function player(): string {
  return playerBucket(playedDays().size);
}

let visited = false;
/** Once per page load: the retention signal (a "yesterday" visit is a day-1 return). */
export function visit() {
  if (visited) return;
  visited = true;
  const days = playedDays();
  track("Visit", { last_played: lastPlayedBucket(days.keys()), player: playerBucket(days.size), app: standalone(), lang: LANG });
}

const started = new Set<string>();
/** A game was begun (once per game and mode per page load). */
export function gameStarted(game: Tracked, mode: Mode) {
  const key = `${game}:${mode}`;
  if (started.has(key)) return;
  started.add(key);
  track("Game started", { game, mode, player: player() });
}

/** A result was shared or copied, from any game's share button. */
export function shared(what: string) {
  track("Share", { what, player: player() });
}

const challenge = { opened: false, raced: false, beaten: false };
/** A "beat my lap" link was opened: the start of the referral funnel (once per page load). */
export function challengeOpened(circuit: string) {
  if (challenge.opened) return;
  challenge.opened = true;
  track("Challenge opened", { circuit, player: player() });
}

/** A lap against a challenge: the first one reports whether it beat the link's time, the first win reports once more. */
export function challengeLap(circuit: string, beat: boolean) {
  if (!challenge.raced) {
    challenge.raced = true;
    track("Challenge raced", { circuit, beat, player: player() });
  }
  if (beat && !challenge.beaten) {
    challenge.beaten = true;
    track("Challenge beaten", { circuit, player: player() });
  }
}

/** A game was finished (its result saved now or in this render), so today's set counts it. */
const finishedThisVisit = new Set<string>();

/** A daily game lost: out of tries, unsolved or with no medal, the moment an extra life would be offered. */
export const missedDaily = (r: Props): boolean =>
  r.solved === false || r.won === false || r.medal === "none" || r.penalty === true || r.score === "retired" || r.score === "0";

export function gameFinished(game: Tracked, mode: Mode, result: Props = {}) {
  // retry demand for a rewarded "extra life": a go again in the same visit, or a daily game lost
  const key = `${game}/${mode}`;
  countRetry(dateKey(), game, mode, finishedThisVisit.has(key) ? "again" : "first");
  finishedThisVisit.add(key);
  if (mode === "daily" && missedDaily(result)) countRetry(dateKey(), game, mode, "missed");
  // a tick later: some games save their result in a state updater, which runs after the click
  setTimeout(() => {
    const { done, total } = todayProgress();
    track("Game finished", { game, mode, player: player(), today: `${done}/${total}`, ...result });
    if (mode === "daily" && done === total) track("Daily set done", { player: player() });
    // a daily game played today: today's reminder isn't needed
    if (mode === "daily") {
      void reminderPlayed();
      // counted for today's road to 1,000, and credits the invite this device came in on
      // counted, then this game noted on today's row (it splits ties in the Championship)
      void roadPlayed().then(() => recordGame(dateKey(), game));
      // the first daily game finished is when the pitlane name is offered (ui/Pitlane.tsx decides whether to)
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("lapdle:pitlane", { detail: { force: false } }));
    }
  }, 0);
}
