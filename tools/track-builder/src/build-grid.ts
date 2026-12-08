/**
 * Paddock Grid facts from F1DB (https://github.com/f1db/f1db, CC BY 4.0), written to apps/web/src/game/grid.json:
 * every driver who started a World Championship race (the 1950s Indianapolis 500 left out), each with a guess at how
 * readily players think of them (fame), and the categories a grid's rows and columns are drawn from (teams,
 * nationalities, achievements), each with all its drivers. The game builds a day's 3x3 grid from these.
 *
 * Needs data/raw/f1db/ (npm run build:lineup downloads it). Usage: npm run build:grid
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const RELEASE = "v2026.17.0";
const root = resolve(import.meta.dirname, "../../..");
const db = JSON.parse(readFileSync(resolve(root, `data/raw/f1db/f1db-${RELEASE}.json`), "utf8")) as Record<string, any[]>;
const out = resolve(root, "apps/web/src/game/grid.json");

const races = db.races.filter((r) => r.grandPrixId !== "indianapolis" && r.raceResults?.length);
const drivers = new Map(db.drivers.map((d) => [d.id as string, d]));
const teams = new Map(db.constructors.map((c) => [c.id as string, c]));
const countries = new Map(db.countries.map((c) => [c.id as string, c]));

const starts = new Map<string, number>();
const years = new Map<string, Set<number>>();
const teamsOf = new Map<string, Set<string>>();
const teamLast = new Map<string, number>();
const winners = new Set<string>();
const podiums = new Set<string>();
for (const r of races)
  for (const x of r.raceResults) {
    if (!x.driverId || !x.constructorId) continue;
    starts.set(x.driverId, (starts.get(x.driverId) ?? 0) + 1);
    if (!years.has(x.driverId)) years.set(x.driverId, new Set());
    years.get(x.driverId)!.add(r.year);
    if (!teamsOf.has(x.driverId)) teamsOf.set(x.driverId, new Set());
    teamsOf.get(x.driverId)!.add(x.constructorId);
    teamLast.set(x.constructorId, Math.max(teamLast.get(x.constructorId) ?? 0, r.year));
    if (x.positionNumber === 1) winners.add(x.driverId);
    if (x.positionNumber >= 1 && x.positionNumber <= 3) podiums.add(x.driverId);
  }

/** How readily a player would think of this driver: success, plus the era today's fans grew up with (as Backmarker). */
function fame(id: string): number {
  const d = drivers.get(id)!;
  const f = 1 + 3 * d.totalRaceWins + d.totalPodiums + d.totalRaceStarts / 20 + 15 * d.totalChampionshipWins;
  const y = Math.max(...years.get(id)!);
  return f * (y >= 2010 ? 3 : y >= 1995 ? 2 : y >= 1980 ? 1.3 : 1);
}

const pool = [...starts.keys()].sort((a, b) => fame(b) - fame(a));
const index = new Map(pool.map((id, i) => [id, i]));
const of = (test: (id: string) => boolean) => pool.filter(test).map((id) => index.get(id)!);
const inDecade = (id: string, d: number) => [...years.get(id)!].some((y) => y >= d && y < d + 10);

type Kind = "team" | "nation" | "fact";
const categories: { id: string; kind: Kind; title: string; members: number[] }[] = [];
// teams players know: race winners that raced since 1975, or teams of this century, with at least six drivers
for (const [id, t] of teams) {
  const m = of((d) => teamsOf.get(d)!.has(id));
  const last = teamLast.get(id) ?? 0;
  if (m.length >= 6 && ((t.totalRaceWins > 0 && last >= 1975) || last >= 2000)) categories.push({ id: `team:${id}`, kind: "team", title: t.name, members: m });
}
// nationalities with at least eight drivers since 1970
const nations = new Map<string, string[]>();
for (const id of pool) {
  const c = drivers.get(id)!.nationalityCountryId;
  if (c && Math.max(...years.get(id)!) >= 1970) nations.set(c, [...(nations.get(c) ?? []), id]);
}
for (const [c, ids] of nations)
  if (ids.length >= 8) categories.push({ id: `nation:${c}`, kind: "nation", title: `From ${countries.get(c)!.name}`, members: of((d) => drivers.get(d)!.nationalityCountryId === c) });
const fact = (id: string, title: string, test: (d: string) => boolean) => categories.push({ id: `fact:${id}`, kind: "fact", title, members: of(test) });
fact("champion", "World champion", (d) => drivers.get(d)!.totalChampionshipWins > 0);
fact("winner", "Won a Grand Prix", (d) => winners.has(d));
fact("podium-no-win", "Podium, but never a win", (d) => podiums.has(d) && !winners.has(d));
fact("pole", "Took a pole position", (d) => drivers.get(d)!.totalPolePositions > 0);
fact("starts-150", "150 race starts or more", (d) => starts.get(d)! >= 150);
fact("one-team", "Raced for one team only", (d) => teamsOf.get(d)!.size === 1);
fact("2020s", "Raced in the 2020s", (d) => inDecade(d, 2020));
fact("2000s", "Raced in the 2000s", (d) => inDecade(d, 2000));
fact("1990s", "Raced in the 1990s", (d) => inDecade(d, 1990));
fact("1980s", "Raced in the 1980s", (d) => inDecade(d, 1980));

const data = {
  source: { name: "F1DB", url: "https://github.com/f1db/f1db", license: "CC BY 4.0", release: RELEASE },
  drivers: pool.map((id) => drivers.get(id)!.name as string),
  fame: pool.map((id) => Math.round(fame(id) * 10) / 10),
  categories,
};
// shortcut: a name shared by two drivers would make a guess ambiguous; F1DB's names are distinct, keep it so
if (new Set(data.drivers).size !== data.drivers.length) throw new Error("two drivers share a name");
writeFileSync(out, JSON.stringify(data));
console.log(`${pool.length} drivers, ${categories.length} categories (${["team", "nation", "fact"].map((k) => `${categories.filter((c) => c.kind === k).length} ${k}`).join(", ")}) → ${out}`);
