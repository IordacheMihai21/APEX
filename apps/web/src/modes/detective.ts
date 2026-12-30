import { CONDITION_CARS, type Condition, carConstants, gripAt } from "@apex/engine";
import { t } from "../i18n";
import { load, save, seeded } from "./circuits";
import { dailyNumber, dateKey } from "./daily";
import type { CornerData } from "./makeCorner";
import { CORNERS, type CornerEntry, cornerOfDay, dailyCorner } from "./makeCornerDay";

/**
 * The Speed Detective: a car has gone straight on at a real corner. Its brake marks and the place where it stopped are
 * there; how fast did it arrive? The player sets a speed and sends their own car down the same road: it brakes at the
 * same place, goes straight on at the same place, and stops short of the other car or past it. Five tries, and a hint
 * after each miss.
 *
 * The car is the physics engine's: its grip (downforce growing with speed) and drag slow it on the road, and the
 * run-off slows it as it does in Make the corner.
 */
export interface Case {
  corner: CornerEntry;
  condition: Condition;
  /** the arrival speed against the perfect lap's */
  pace: number;
  /** how much of the run-off's room it used (0..1) */
  reach: number;
  /** how hard the run-off slows a car here (m/s²): firm grass to deep gravel */
  drag: number;
}

export const TRIES = 5;
export const MAX_POINTS = 1000;
export const tryPoints = (tries: number) => MAX_POINTS - 200 * (tries - 1);
/** This near (km/h) is right. */
export const TOLERANCE = 5;
export const MIN_SPEED = 180;
export const MAX_SPEED = 380;

/** The run-off a case uses, metres past the road's edge. */
const REACH = [6, 34];
/** Metres from the road's edge to the barrier, straight on from the turn-in (measured in the 3D circuits); the corners left out have no room to stop in, and a bridge hides Barcelona's Turns 11-12. */
export const ROOM: Record<string, number> = {
  "austin-0": 30, "austin-5": 31, "austin-6": 51, "austin-11": 48, "austin-12": 36,
  "barcelona-2": 12, "barcelona-3": 28,
  "hungaroring-0": 29, "hungaroring-6": 29, "hungaroring-9": 43, "hungaroring-10": 27,
  "imola-2": 17, "monaco-0": 10, "monza-3": 31, "red-bull-ring-0": 9, "red-bull-ring-1": 8.5, "spa-0": 14, "zandvoort-0": 11,
};
export const CASE_CORNERS = CORNERS.filter((c) => c.id in ROOM);
/** The other car's marks run this far beside the line (m, towards the corner), so that the two never stand in one place. */
const ASIDE = 3.2;

export function makeCase(corner: CornerEntry, seed: number): Case {
  const rand = seeded(seed);
  const c = rand();
  return { corner, condition: c < 0.4 ? "dry" : c < 0.75 ? "wet" : "lowdf", pace: 0.84 + rand() * 0.2, reach: rand(), drag: 8 + rand() * 6 };
}

/** Today's case: Make the corner's rotation half a round ahead, and never the corner that game has today. */
export function dailyCase(key = dateKey()): Case {
  const n = dailyNumber(key);
  const taken = dailyCorner(key).corner.id;
  let i = n + 11;
  while (cornerOfDay(i).id === taken || !CASE_CORNERS.includes(cornerOfDay(i))) i += 5;
  return makeCase(cornerOfDay(i), n * 7_919 + 29);
}

export function practiceCase(not?: string): Case {
  const pool = CASE_CORNERS.filter((c) => c.id !== not);
  return makeCase(pool[Math.floor(Math.random() * pool.length)], Math.floor(Math.random() * 1e9));
}

export interface Frame {
  x: number;
  y: number;
  heading: number;
  kappa: number;
  v: number;
  braking: boolean;
  /** metres along the line; none once the car is off the road */
  s?: number;
}

/** The road of a case: along the racing line to the turn-in, then straight on, over the edge and into the run-off. */
export interface Way {
  turnS: number;
  /** metres from the turn-in to the road's edge */
  edge: number;
  at(s: number, aside?: number): { x: number; y: number; heading: number };
}

export function wayOut(c: CornerData, condition: Condition): Way {
  const k = c.conditions[condition];
  const top = k.kappa[k.apex];
  // the turn-in: where the line has a third of the apex's curvature
  let j = k.apex;
  while (j > 2 && k.kappa[j] * Math.sign(top) > Math.abs(top) * 0.3) j--;
  const headingAt = (i: number) => {
    const a = Math.max(0, i - 2);
    const b = Math.min(j + 1, i + 2);
    return Math.atan2(c.y[b] - c.y[a], c.x[b] - c.x[a]);
  };
  const h = headingAt(j);
  const [ux, uy, x0, y0] = [Math.cos(h), Math.sin(h), c.x[j], c.y[j]];
  let edge = Infinity;
  for (const [ex, ey] of [[c.lx, c.ly], [c.rx, c.ry]])
    for (let i = Math.max(0, j - 3); i < ex.length - 1; i++) {
      const [ax, ay, dx, dy] = [ex[i] - x0, ey[i] - y0, ex[i + 1] - ex[i], ey[i + 1] - ey[i]];
      const det = ux * dy - uy * dx;
      if (Math.abs(det) < 1e-9) continue;
      const along = (ax * dy - ay * dx) / det;
      const share = (ax * uy - ay * ux) / det;
      if (along > 0 && share >= 0 && share <= 1) edge = Math.min(edge, along);
    }
  return {
    turnS: c.s[j],
    edge,
    at(s, aside = 0) {
      const beside = (x: number, y: number, heading: number) => ({ x: x - Math.sin(heading) * aside, y: y + Math.cos(heading) * aside, heading });
      const past = s - c.s[j];
      if (past >= 0) return beside(x0 + ux * past, y0 + uy * past, h);
      let i = 0;
      while (i < j - 1 && c.s[i + 1] <= s) i++;
      const f = Math.max(0, (s - c.s[i]) / (c.s[i + 1] - c.s[i]));
      const [a, b] = [headingAt(i), headingAt(i + 1)];
      return beside(c.x[i] + (c.x[i + 1] - c.x[i]) * f, c.y[i] + (c.y[i + 1] - c.y[i]) * f, a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f);
    },
  };
}

const STEP = 1 / 240;

export interface Scene {
  way: Way;
  /** where the brakes went on (m along the line), and where the car stopped */
  brakeS: number;
  stopS: number;
  /** the answer (km/h) */
  speed: number;
  /** what the perfect lap arrives with (km/h) */
  usual: number;
  /** metres further for 10 km/h more */
  per10: number;
  /** how far beside the line the other car drove (m, + = left) */
  aside: number;
}

/** Metres from the brakes to the stop at a speed (km/h), with `road` metres of road before the run-off. */
function brakeRun({ condition, drag }: Case, kmh: number, road: number, each?: (d: number, v: number) => void): number {
  const cc = carConstants(CONDITION_CARS[condition]);
  let v = kmh / 3.6;
  let d = 0;
  while (v > 0) {
    each?.(d, v);
    const a = d < road ? gripAt(cc, v) + cc.kDrag * v * v : drag;
    const next = Math.max(0, v - a * STEP);
    d += ((v + next) / 2) * STEP;
    v = next;
  }
  each?.(d, 0);
  return d;
}

export function layOut(c: CornerData, k: Case): Scene {
  const way = wayOut(c, k.condition);
  const lap = c.conditions[k.condition];
  const usual = Math.round(lap.speed[lap.brake] * 3.6);
  const speed = Math.min(MAX_SPEED - 8, Math.round(usual * k.pace));
  // the speed it leaves the road with follows from how far it went there, and the brakes from that
  const off = REACH[0] + k.reach * (Math.min(REACH[1], ROOM[k.corner.id] - 2) - REACH[0]);
  const leave = Math.sqrt(2 * k.drag * off);
  let road = 0;
  brakeRun(k, speed, Infinity, (d, v) => {
    if (v >= leave) road = d;
  });
  const brakeS = way.turnS + way.edge - road;
  const stop = (kmh: number) => brakeRun(k, kmh, road);
  return { way, brakeS, stopS: brakeS + stop(speed), speed, usual, per10: Math.round(stop(speed + 5) - stop(speed - 5)), aside: ASIDE * Math.sign(lap.kappa[lap.apex]) };
}

/** Where a car at this speed stops against the other one, in metres (+ = past it). */
export const gapOf = (k: Case, z: Scene, kmh: number) => Math.round(z.brakeS + brakeRun(k, kmh, z.way.turnS + z.way.edge - z.brakeS) - z.stopS) + 0;

/** Seconds of run-up shown before the brakes: the same for any speed, so that two cars brake together. */
const RUN_UP = 1.4;
/** The run, 60 times a second: the player's car, or the other one (beside it, and turned a little when it stops). */
export function drive(k: Case, z: Scene, kmh: number, other = false): Frame[] {
  const { way, brakeS } = z;
  const v0 = kmh / 3.6;
  const edgeS = way.turnS + way.edge;
  const frames: Frame[] = [];
  const add = (s: number, v: number, braking: boolean) => {
    const p = way.at(s, other ? z.aside : 0);
    const spin = other ? 0.25 * Math.sign(z.aside) * Math.min(1, Math.max(0, s - edgeS) / 6) : 0;
    frames.push({ ...p, heading: p.heading + spin, kappa: 0, v, braking, ...(s < edgeS && { s }) });
  };
  for (let n = RUN_UP * 60; n > 0; n--) add(brakeS - (n * v0) / 60, v0, false);
  let i = 0;
  brakeRun(k, kmh, edgeS - brakeS, (d, v) => {
    if (i++ % 4 === 0 || v === 0) add(brakeS + d, v, true);
  });
  return frames;
}

/** A stretch this wide (km/h) with the answer somewhere in it, never right at its ends. */
export function band(z: Scene, width: number): [number, number] {
  const from = z.speed - 2 - (Math.floor(z.stopS * 1000) % (width - 3));
  return [from, from + width];
}

/** The speeds tried, in order, and once the case is over whether the last was right. */
export interface CaseRecord {
  tries: number[];
  solved?: boolean;
}
export const NEW_CASE: CaseRecord = { tries: [] };
export const caseOver = (r: CaseRecord) => r.solved !== undefined;
export function tryOut(r: CaseRecord, kmh: number, answer: number): CaseRecord {
  if (caseOver(r)) return r;
  const tries = [...r.tries, kmh];
  const right = Math.abs(kmh - answer) <= TOLERANCE;
  return right || tries.length >= TRIES ? { tries, solved: right } : { tries };
}
export const casePoints = (r: CaseRecord) => (r.solved ? tryPoints(r.tries.length) : 0);

const KEY = "apex.detective.v3";
interface Store {
  days: Record<string, CaseRecord>;
}
const loadAll = () => load<Store>(KEY, { days: {} });
export const dayCase = (key = dateKey()): CaseRecord => loadAll().days[key] ?? NEW_CASE;
export function saveCase(r: CaseRecord, key = dateKey()) {
  save(KEY, { days: { ...loadAll().days, [key]: r } });
}
export const detectiveDoneDays = () =>
  Object.entries(loadAll().days)
    .filter(([, r]) => caseOver(r))
    .map(([k]) => k);

export function detectiveStats() {
  const done = Object.values(loadAll().days).filter(caseOver);
  const points = done.map(casePoints);
  return {
    played: done.length,
    solved: done.filter((r) => r.solved).length,
    average: points.length ? Math.round(points.reduce((a, b) => a + b, 0) / points.length) : null,
  };
}

/** "Solved in 2 tries", for the finish card and the share. */
export function caseResult(r: CaseRecord): string {
  if (!r.solved) return t("Case lost");
  return r.tries.length === 1 ? t("Solved in 1 try") : t("Solved in {n} tries", { n: r.tries.length });
}

/** The result without the answer: which way each try missed, not by how much. */
export function caseShare(r: CaseRecord, answer: number, link: string, key = dateKey()): string {
  const row = r.tries.map((v) => (Math.abs(v - answer) <= TOLERANCE ? "✅" : v < answer ? "🔼" : "🔽")).join("");
  return `${t("Lapdle Speed Detective #{n}", { n: dailyNumber(key) })}\n${row} ${r.solved ? r.tries.length : "X"}/${TRIES}, ${casePoints(r)}/${MAX_POINTS}\n${link}`;
}
