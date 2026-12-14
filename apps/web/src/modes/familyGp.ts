/**
 * Family GP: Make the corner for a room, on one phone. Two to six drivers take turns at the same practice corner,
 * two runs each (everyone's first run, then everyone's second), and the best run of each makes the podium. Nothing is
 * saved or sent: the day's own runs and the boards are untouched.
 */
export const FAMILY_RUNS = 2;

// read when the app starts (main.tsx imports this), before the app tidies the address and drops ?family
const asked = typeof location !== "undefined" && new URLSearchParams(location.search).has("family");
/** Whether this visit began on a Family GP link (it opens the names form). */
export const takeFamilyLink = () => asked;
export const FAMILY_MAX = 6;
export type Family = { names: string[]; runs: number[][] };

/** The names typed in, trimmed, at most 16 characters, blanks dropped, at most six. */
export const familyNames = (raw: string[]) => raw.map((s) => s.trim().slice(0, 16)).filter(Boolean).slice(0, FAMILY_MAX);

export const newFamily = (names: string[]): Family => ({ names, runs: names.map(() => []) });

/** Whose run is next (an index into names), or null once everyone has had their runs. */
export function familyTurn(f: Family): number | null {
  const done = f.runs.reduce((n, r) => n + r.length, 0);
  return done >= f.names.length * FAMILY_RUNS ? null : done % f.names.length;
}

/** The next driver's run, scored. */
export function addFamilyRun(f: Family, points: number): Family {
  const i = familyTurn(f);
  if (i === null) return f;
  return { ...f, runs: f.runs.map((r, j) => (j === i ? [...r, points] : r)) };
}

/** Best run first; a tie goes to the better other run, then to whoever drove first. */
export function familyPodium(f: Family): { name: string; best: number }[] {
  return f.names
    .map((name, i) => {
      const r = [...f.runs[i]].sort((a, b) => b - a);
      return { name, best: r[0] ?? 0, second: r[1] ?? 0, i };
    })
    .sort((a, b) => b.best - a.best || b.second - a.second || a.i - b.i)
    .map(({ name, best }) => ({ name, best }));
}

/** The podium as text to share. */
export function familyShare(f: Family, corner: string, link: string): string {
  const medal = ["🥇", "🥈", "🥉"];
  const rows = familyPodium(f).map((p, i) => `${medal[i] ?? `${i + 1}.`} ${p.name} ${p.best}`);
  return [`Family GP 🎄 ${corner}`, ...rows, link].join("\n");
}
