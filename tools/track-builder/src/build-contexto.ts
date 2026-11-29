/**
 * Grid Contexto data from F1DB (https://github.com/f1db/f1db, CC BY 4.0), written to apps/web/src/game/contexto.json:
 * every driver who started a World Championship race, with what the game compares them by (nationality, the teams
 * and seasons they raced, what they won), and the order the secret drivers come up in, one a day.
 *
 * Needs data/raw/f1db/ (npm run build:lineup downloads it). Usage: npm run build:contexto
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const RELEASE = "v2026.17.0";
const root = resolve(import.meta.dirname, "../../..");
const db = JSON.parse(readFileSync(resolve(root, `data/raw/f1db/f1db-${RELEASE}.json`), "utf8")) as Record<string, any[]>;
const out = resolve(root, "apps/web/src/game/contexto.json");

// the Indianapolis 500 counted for the championship in the 1950s, but nobody thinks of it as F1
const races = db.races.filter((r) => r.grandPrixId !== "indianapolis" && r.raceResults?.length);
const drivers = new Map(db.drivers.map((d) => [d.id as string, d]));
const teamName = new Map(db.constructors.map((c) => [c.id as string, c.name as string]));
const countryName = new Map(db.countries.map((c) => [c.id as string, c.name as string]));

const seasons = new Map<string, Set<string>>(); // driver → "team:year"
const starts = new Map<string, number>();
const lastYear = new Map<string, number>();
for (const r of races)
  for (const x of r.raceResults) {
    if (!x.driverId || !x.constructorId) continue;
    if (!seasons.has(x.driverId)) seasons.set(x.driverId, new Set());
    // by team name: Team Lotus and the 2012 Lotus are both "Lotus" to a player
    seasons.get(x.driverId)!.add(`${teamName.get(x.constructorId)}:${r.year}`);
    starts.set(x.driverId, (starts.get(x.driverId) ?? 0) + 1);
    lastYear.set(x.driverId, Math.max(lastYear.get(x.driverId) ?? 0, r.year));
  }

const fame = (id: string) => {
  const d = drivers.get(id)!;
  const f = 1 + 3 * d.totalRaceWins + d.totalPodiums + d.totalRaceStarts / 20 + 15 * d.totalChampionshipWins;
  const y = lastYear.get(id) ?? 1950;
  return f * (y >= 2010 ? 3 : y >= 1995 ? 2 : y >= 1980 ? 1.3 : 1);
};
/** 3 champion, 2 race winner, 1 podium, 0 neither */
const tier = (id: string) => {
  const d = drivers.get(id)!;
  return d.totalChampionshipWins > 0 ? 3 : d.totalRaceWins > 0 ? 2 : d.totalPodiums > 0 ? 1 : 0;
};

// the best known first: the search list offers them first
const ids = [...seasons.keys()].sort((a, b) => fame(b) - fame(a));
const nations = [...new Set(ids.map((id) => drivers.get(id)!.nationalityCountryId as string))];
const teams = [...new Set(ids.flatMap((id) => [...seasons.get(id)!].map((s) => s.split(":")[0])))];
// two drivers with one name (there are a few) get their first season to tell them apart
const names = ids.map((id) => drivers.get(id)!.name as string);
const dup = new Set(names.filter((n, i) => names.indexOf(n) !== i));
const shown = ids.map((id, i) => (dup.has(names[i]) ? `${names[i]} (${Math.min(...[...seasons.get(id)!].map((s) => +s.split(":")[1]))})` : names[i]));

// the secret drivers: ones a fan can get to, champions, winners and long careers of the 1980s on (still racing in 1985 or later), in a fixed shuffle
const secrets = ids.map((_, i) => i).filter((i) => {
  const d = drivers.get(ids[i])!;
  return (lastYear.get(ids[i]) ?? 0) >= 1985 && (d.totalRaceWins > 0 || d.totalRaceStarts >= 100);
});
let seed = 20261130;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
for (let i = secrets.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [secrets[i], secrets[j]] = [secrets[j], secrets[i]];
}

writeFileSync(
  out,
  JSON.stringify({
    source: `F1DB ${RELEASE} (CC BY 4.0)`,
    nations: nations.map((c) => countryName.get(c)),
    teams,
    // [name, nation, tier, starts, seasons as team index * 100 + (year - 1950)]
    drivers: ids.map((id, i) => [
      shown[i],
      nations.indexOf(drivers.get(id)!.nationalityCountryId),
      tier(id),
      starts.get(id),
      [...seasons.get(id)!].map((s) => {
        const [t, y] = s.split(":");
        return teams.indexOf(t) * 100 + (+y - 1950);
      }),
    ]),
    secrets,
  }),
);
console.log(`${ids.length} drivers, ${teams.length} teams, ${secrets.length} secret drivers -> ${out}`);
