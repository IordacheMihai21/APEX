/**
 * Deep cut questions from F1DB (https://github.com/f1db/f1db, CC BY 4.0), written to
 * apps/web/src/game/deepcut.json. Each question ("A driver who won the Monaco Grand Prix")
 * lists every right answer with a guess at how often players would say it (fame × how much
 * they did it), so the game can score rare answers before enough players have answered.
 * The questions come out already in play order (kinds interleaved), five a day.
 *
 * Needs data/raw/f1db/ (npm run build:lineup downloads it). Usage: npm run build:deepcut
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const RELEASE = "v2026.17.0";
const root = resolve(import.meta.dirname, "../../..");
const db = JSON.parse(readFileSync(resolve(root, `data/raw/f1db/f1db-${RELEASE}.json`), "utf8")) as Record<string, any[]>;
const out = resolve(root, "apps/web/src/game/deepcut.json");

type Pool = "driver" | "team" | "circuit";
interface Q {
  kind: string;
  pool: Pool;
  text: string;
  /** [index into the pool, prior weight] */
  answers: Map<string, number>;
}

// the Indianapolis 500 counted for the championship in the 1950s, but nobody thinks of it as F1
const races = db.races.filter((r) => r.grandPrixId !== "indianapolis" && r.raceResults?.length);
const drivers = new Map(db.drivers.map((d) => [d.id as string, d]));
const teams = new Map(db.constructors.map((c) => [c.id as string, c]));
const countries = new Map(db.countries.map((c) => [c.id as string, c]));
const gps = new Map(db.grandsPrix.map((g) => [g.id as string, g]));

const lastYear = new Map<string, number>();
const starts = new Map<string, number>();
const teamStarts = new Map<string, Map<string, number>>(); // team → driver → starts
const teamWins = new Map<string, Map<string, number>>();
const driverTeams = new Map<string, Map<string, number>>(); // driver → team → starts
const gpWins = new Map<string, Map<string, number>>();
const bump = (m: Map<string, Map<string, number>>, a: string, b: string) => {
  if (!m.has(a)) m.set(a, new Map());
  m.get(a)!.set(b, (m.get(a)!.get(b) ?? 0) + 1);
};
for (const r of races)
  for (const x of r.raceResults) {
    if (!x.driverId || !x.constructorId) continue;
    lastYear.set(x.driverId, Math.max(lastYear.get(x.driverId) ?? 0, r.year));
    starts.set(x.driverId, (starts.get(x.driverId) ?? 0) + 1);
    bump(teamStarts, x.constructorId, x.driverId);
    bump(driverTeams, x.driverId, x.constructorId);
    if (x.positionNumber === 1) {
      bump(teamWins, x.constructorId, x.driverId);
      bump(gpWins, r.grandPrixId, x.driverId);
    }
  }

/** How readily a player would think of this driver: success, plus the era today's fans grew up with. */
function fame(id: string): number {
  const d = drivers.get(id)!;
  const f = 1 + 3 * d.totalRaceWins + d.totalPodiums + d.totalRaceStarts / 20 + 15 * d.totalChampionshipWins;
  const y = lastYear.get(id) ?? 1950;
  return f * (y >= 2010 ? 3 : y >= 1995 ? 2 : y >= 1980 ? 1.3 : 1);
}
const teamFame = (id: string) => 1 + teams.get(id)!.totalRaceWins + teams.get(id)!.totalRaceStarts / 50;

const qs: Q[] = [];
const add = (kind: string, pool: Pool, text: string, answers: Map<string, number>, min = 6, max = 140) => {
  if (answers.size >= min && answers.size <= max) qs.push({ kind, pool, text, answers });
};
const weigh = (m: Map<string, number>, f: (id: string) => number) => new Map([...m].map(([id, n]) => [id, f(id) * Math.sqrt(n)]));

// winners of a Grand Prix
for (const [gp, m] of gpWins) if (gps.get(gp)!.totalRacesHeld >= 15) add("gp", "driver", `A driver who won the ${gps.get(gp)!.fullName}`, weigh(m, fame), 8);

// who raced for, and who won for, a team
for (const [team, m] of teamStarts) {
  const t = teams.get(team)!;
  if (t.totalRaceStarts < 150) continue;
  add("team", "driver", `A driver who raced for ${t.name}`, weigh(m, fame), 10, 120);
  const w = teamWins.get(team);
  if (w) add("teamwin", "driver", `A driver who won a race for ${t.name}`, weigh(w, fame), 5);
}

// drivers from a country, and race winners from a country
const byNation = new Map<string, Map<string, number>>();
const winnersByNation = new Map<string, Map<string, number>>();
for (const [id, n] of starts) {
  const d = drivers.get(id)!;
  bump(byNation, d.nationalityCountryId, id);
  byNation.get(d.nationalityCountryId)!.set(id, n);
  if (d.totalRaceWins > 0) {
    bump(winnersByNation, d.nationalityCountryId, id);
    winnersByNation.get(d.nationalityCountryId)!.set(id, d.totalRaceWins);
  }
}
for (const [c, m] of byNation) add("nation", "driver", `A Formula 1 driver from ${countries.get(c)!.name}`, weigh(m, fame), 8, 90);
for (const [c, m] of winnersByNation) add("nationwin", "driver", `A race winner from ${countries.get(c)!.name}`, weigh(m, fame), 4);

// a few one-offs
const of = (ids: string[], n: (id: string) => number = () => 1) => new Map(ids.map((id) => [id, n(id)]));
const raced = [...starts.keys()];
add("misc", "driver", "A world champion", weigh(of(raced.filter((id) => drivers.get(id)!.totalChampionshipWins > 0), (id) => drivers.get(id)!.totalChampionshipWins), fame));
add("misc", "driver", "A driver who won exactly one Grand Prix", weigh(of(raced.filter((id) => drivers.get(id)!.totalRaceWins === 1)), fame));
add("misc", "driver", "A driver who stood on the podium but never won a race", weigh(of(raced.filter((id) => drivers.get(id)!.totalRaceWins === 0 && drivers.get(id)!.totalPodiums > 0), (id) => drivers.get(id)!.totalPodiums), fame), 6, 160);
add("misc", "driver", "A driver who started 250 races or more", weigh(of(raced.filter((id) => (starts.get(id) ?? 0) >= 250)), fame), 6);
add("misc", "driver", "A driver who took pole but never won a race", weigh(of(raced.filter((id) => drivers.get(id)!.totalRaceWins === 0 && drivers.get(id)!.totalPolePositions > 0)), fame), 4);
add("misc", "driver", "A driver whose father also raced in F1", weigh(of(raced.filter((id) => (drivers.get(id)!.familyRelationships ?? []).some((r: any) => r.type === "SON" && starts.has(r.driverId)))), fame), 4);

// the teams of a much-travelled driver
for (const [id, m] of driverTeams) {
  const d = drivers.get(id)!;
  // drivers players have heard of: recent enough, and a winner or a long career
  if (m.size < 5 || (lastYear.get(id) ?? 0) < 1975 || (d.totalRaceWins === 0 && d.totalRaceStarts < 120)) continue;
  add("teams", "team", `A team ${drivers.get(id)!.name} raced for`, weigh(new Map([...m].map(([t, n]) => [t, n * n])), (t) => Math.sqrt(teamFame(t))), 5);
}

// circuits in a country
const circuitsIn = new Map<string, Map<string, number>>();
const circuitRaces = new Map<string, number>();
for (const r of races) circuitRaces.set(r.circuitId, (circuitRaces.get(r.circuitId) ?? 0) + 1);
for (const c of db.circuits) if (circuitRaces.has(c.id)) bump(circuitsIn, c.countryId, c.id);
for (const [c, m] of circuitsIn) add("circuits", "circuit", `A circuit in ${countries.get(c)!.name} that held a Grand Prix`, weigh(new Map([...m.keys()].map((id) => [id, circuitRaces.get(id)!])), (id) => circuitRaces.get(id)!), 3);

// ---------------------------------------------------------------- pools and play order

const poolIds: Record<Pool, string[]> = {
  driver: raced.sort((a, b) => fame(b) - fame(a)),
  team: [...new Set(races.flatMap((r) => r.raceResults.map((x: any) => x.constructorId)))].filter(Boolean).sort((a, b) => teamFame(b) - teamFame(a)),
  circuit: [...circuitRaces.keys()].sort((a, b) => circuitRaces.get(b)! - circuitRaces.get(a)!),
};
const names: Record<Pool, (id: string) => string> = {
  driver: (id) => drivers.get(id)!.name,
  team: (id) => teams.get(id)!.name,
  circuit: (id) => db.circuits.find((c) => c.id === id)!.name,
};
// one entry per name: Team Lotus and the 2012 Lotus are both "Lotus" to a player
const shown = Object.fromEntries((Object.keys(poolIds) as Pool[]).map((p) => [p, [...new Set(poolIds[p].map(names[p]))]])) as Record<Pool, string[]>;
const index = Object.fromEntries((Object.keys(poolIds) as Pool[]).map((p) => [p, new Map(poolIds[p].map((id) => [id, shown[p].indexOf(names[p](id))]))])) as Record<Pool, Map<string, number>>;

// a fixed shuffle within each kind, then dealt round-robin so a day mixes kinds
let seed = 20261129;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const kinds = new Map<string, Q[]>();
for (const q of qs) kinds.set(q.kind, [...(kinds.get(q.kind) ?? []), q]);
for (const list of kinds.values())
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
const order: Q[] = [];
const queues = [...kinds.values()];
// the bigger kinds come round more often, in proportion to their size
const total = qs.length;
const share = queues.map((l) => l.length / total);
const credit = queues.map(() => 0);
while (order.length < total) {
  queues.forEach((list, k) => (credit[k] = list.length ? credit[k] + share[k] : -Infinity));
  const k = credit.indexOf(Math.max(...credit));
  credit[k] -= 1;
  order.push(queues[k].shift()!);
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
writeFileSync(
  out,
  JSON.stringify({
    source: `F1DB ${RELEASE} (CC BY 4.0)`,
    pools: shown,
    questions: order.map((q) => {
      const sum = [...q.answers.values()].reduce((a, b) => a + b, 0);
      const merged = new Map<number, number>();
      for (const [id, w] of q.answers) merged.set(index[q.pool].get(id)!, (merged.get(index[q.pool].get(id)!) ?? 0) + w / sum);
      return { pool: q.pool, text: q.text, answers: [...merged].map(([i, w]) => [i, r3(w)]) };
    }),
  }),
);
console.log(`${order.length} questions (${[...kinds.keys()].join(", ")}), pools ${Object.entries(poolIds).map(([p, l]) => `${p} ${l.length}`).join(", ")} -> ${out}`);
