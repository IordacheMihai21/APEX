import { deviceId, rpc } from "../online";

/**
 * 2027 predictions: the drivers' champion, the constructors' champion and the winner of the first race, picked before
 * the season starts (supabase/migrations/20261214_predictions_2027.sql keeps the same lists and lock). The picks stay
 * on the device too, so the form shows them again; the server keeps one set per device and counts them.
 */
export const LOCK_AT = Date.UTC(2027, 2, 12); // the first practice in Bahrain, 12 March 2027
export const predictionsOpen = (now = Date.now()) => now < LOCK_AT;

// the 2026 grid; "other" covers anyone new in 2027
export const DRIVERS: [string, string][] = [
  ["norris", "Lando Norris"], ["piastri", "Oscar Piastri"], ["russell", "George Russell"], ["antonelli", "Kimi Antonelli"],
  ["verstappen", "Max Verstappen"], ["hadjar", "Isack Hadjar"], ["leclerc", "Charles Leclerc"], ["hamilton", "Lewis Hamilton"],
  ["albon", "Alexander Albon"], ["sainz", "Carlos Sainz"], ["lawson", "Liam Lawson"], ["lindblad", "Arvid Lindblad"],
  ["alonso", "Fernando Alonso"], ["stroll", "Lance Stroll"], ["ocon", "Esteban Ocon"], ["bearman", "Oliver Bearman"],
  ["hulkenberg", "Nico Hülkenberg"], ["bortoleto", "Gabriel Bortoleto"], ["gasly", "Pierre Gasly"], ["colapinto", "Franco Colapinto"],
  ["perez", "Sergio Pérez"], ["bottas", "Valtteri Bottas"], ["other", "Someone else"],
];
export const TEAMS: [string, string][] = [
  ["mclaren", "McLaren"], ["mercedes", "Mercedes"], ["redbull", "Red Bull"], ["ferrari", "Ferrari"], ["williams", "Williams"],
  ["racingbulls", "Racing Bulls"], ["astonmartin", "Aston Martin"], ["haas", "Haas"], ["audi", "Audi"], ["alpine", "Alpine"], ["cadillac", "Cadillac"],
];
export type Picks = { champion: string; team: string; first: string };
export type Question = keyof Picks;
export type Tally = Record<Question, { pick: string; share: number }[]>;

const KEY = "apex.predictions.2027";
export function myPicks(): Picks | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as Picks | null;
    return p && DRIVERS.some(([id]) => id === p.champion) && TEAMS.some(([id]) => id === p.team) && DRIVERS.some(([id]) => id === p.first) ? p : null;
  } catch {
    return null;
  }
}

/** Send the picks; kept on the device only when the server took them. */
export async function savePicks(p: Picks): Promise<"ok" | "locked" | "noplay" | "invalid" | "failed"> {
  const r = await rpc<string>("save_prediction_2027", { p_device: deviceId(), p_champion: p.champion, p_team: p.team, p_first: p.first });
  if (r === "ok") {
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      // private mode: the server still has them
    }
  }
  return r === "ok" || r === "locked" || r === "noplay" || r === "invalid" ? r : "failed";
}

/** The rows the server counts, as each question's three most picked, with their share. */
export function toTally(rows: { question: string; pick: string; n: number }[]): Tally {
  const out: Tally = { champion: [], team: [], first: [] };
  for (const q of Object.keys(out) as Question[]) {
    const mine = rows.filter((r) => r.question === q);
    const total = mine.reduce((s, r) => s + r.n, 0);
    out[q] = mine
      .sort((a, b) => b.n - a.n || a.pick.localeCompare(b.pick))
      .slice(0, 3)
      .map((r) => ({ pick: r.pick, share: Math.round((100 * r.n) / total) }));
  }
  return out;
}

export async function fetchTally(): Promise<Tally | null> {
  const rows = await rpc<{ question: string; pick: string; n: number }[]>("prediction_tally_2027", {});
  return rows && toTally(rows);
}

export const pickName = (q: Question, id: string) => (q === "team" ? TEAMS : DRIVERS).find(([x]) => x === id)?.[1] ?? id;
