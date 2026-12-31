/**
 * New Year on the home page: the last ten seconds of 2026 on the start lights, lights out at midnight (the player's
 * own clock), then a few seconds of fireworks. Whoever wasn't there gets the fireworks once on each of the first two
 * days of 2027. ?newyear=midnight plays the countdown on any day, ?newyear=1 the fireworks.
 */
const NEW_YEAR = new Date(2027, 0, 1).getTime();
const LAST = "2027-01-02";
const SEEN_KEY = "apex.newyear.seen";
export const COUNT_FROM = 10;
/** how long the show runs at midnight, and on a later visit; a click or Escape ends either (WCAG 2.2.2) */
export const SHOW_MS = 8600;
export const VISIT_MS = 6300;

export type NewYearStep = { kind: "off" } | { kind: "count"; n: number } | { kind: "show" };

/** What the home page does at `ms`; `day` is that moment's calendar day, `seen` the last day the fireworks played. */
export function newYearStep(ms: number, day: string, seen: string | null): NewYearStep {
  const left = NEW_YEAR - ms;
  if (left > 0) return left <= COUNT_FROM * 1000 ? { kind: "count", n: Math.ceil(left / 1000) } : { kind: "off" };
  return day <= LAST && seen !== day ? { kind: "show" } : { kind: "off" };
}

/** The greeting by the play button: 1 and 2 January, until the first daily game of the year is done. */
export const newYearGreeting = (day: string, played: Iterable<string>) => day >= "2027-01-01" && day <= LAST && ![...played].some((d) => d >= "2027-01-01");

export function newYearSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}
export function markNewYearSeen(day: string) {
  try {
    localStorage.setItem(SEEN_KEY, day);
  } catch {
    /* private mode: it plays again on the next visit */
  }
}

/** The clock's shift for a preview (`q` is ?newyear=): midnight in 12 seconds, or just past it. Null for none. */
export const newYearShift = (q: string | null, now: number) => (q === "midnight" ? NEW_YEAR - 12_000 - now : q ? NEW_YEAR - now : null);
