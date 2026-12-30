import type * as THREE from "three";
import { type V3, solids } from "./solids";
import { type SpielbergPart, spielbergAt } from "./spielbergPits";

/**
 * Spielberg's main stand, and over the middle of it the Wing: 93 m of silver and glass on two raking pylons, shaped like
 * a car's rear wing. The plan is traced from Austria's open aerial photo, the section from photographs (heights from
 * their perspective, about a metre either way). The map has the stand and the hall behind it as one block, 37 m deep.
 *
 * Same axes as the pit building opposite (spielbergPits.ts): s back towards the last corner, r away from the track is
 * negative here; heights are over the foot of the stand.
 */
export const isMainStand = (cx: number, cy: number) => Math.hypot(cx - 257, cy + 413) < 60;
/** the ground carries the stand's own bank (7 m of it): its first row starts this far up, over a wall */
const FOOT = 2.5;
const [FRONT, BACK] = [-42, -52.6];
/** where the stand's stretches meet (s): level each, they step down with the straight */
const JOINS = [-33, 12, 50, 87, 180, 250, 320, 388];
const [W0, W1] = [86.8, 179.6];

const SILVER = "#a7adb3", PALE = "#e6e6e2", DARK = "#1d2024", LOUVRE = "#34383d", ROOF = "#8b949e", CONCRETE = "#a59c8c", STEEL = "#6e757b";

type Ground = (x: number, y: number) => number;
/** the foot of the stand along s: straight between the joins, level under the Wing */
function footOf(groundAt: Ground): (s: number) => number {
  const at = (s: number) => groundAt(...spielbergAt(s, -36));
  const knots = JOINS.map((s) => (s === 87 || s === 180 ? at(133) : at(s)));
  return (s) => {
    const k = Math.max(0, Math.min(JOINS.length - 2, JOINS.findIndex((j) => j > s) - 1));
    const t = Math.max(0, Math.min(1, (s - JOINS[k]) / (JOINS[k + 1] - JOINS[k])));
    return s >= JOINS[JOINS.length - 1] ? knots[knots.length - 1] : knots[k] + (knots[k + 1] - knots[k]) * t;
  };
}

/** the rows of seats, stretch by stretch: footprint, the way back from the track, the ground under the first row */
export function mainStand(groundAt: Ground): { flat: number[]; away: [number, number]; base: number }[] {
  const foot = footOf(groundAt);
  return JOINS.slice(1).map((s1, k) => {
    const s0 = JOINS[k];
    return { flat: [[s0, FRONT], [s1, FRONT], [s1, BACK], [s0, BACK]].flatMap(([s, r]) => spielbergAt(s, r)), away: [0.263, -0.9648], base: foot((s0 + s1) / 2) + FOOT };
  });
}

export function spielbergWing(groundAt: Ground, fine: boolean, put: (part: SpielbergPart, g: THREE.BufferGeometry) => void): void {
  const foot = footOf(groundAt);
  const { face, wall, box, flush } = solids<SpielbergPart>(([s, r, h]: V3): V3 => {
    const [x, y] = spielbergAt(s, r);
    return [x, foot(s) + h, -y];
  });
  const post = (a: V3, b: V3, w: number, colour = STEEL) => {
    for (const [x, y] of [[w, 0], [0, w]]) face("matt", colour, [[a[0] - x, a[1] - y, a[2]], [b[0] - x, b[1] - y, b[2]], [b[0] + x, b[1] + y, b[2]], [a[0] + x, a[1] + y, a[2]]]);
  };
  /** a skin along s between two points of the section [r, h], panelled every 6 m if `clad` */
  const skin = (part: SpielbergPart, colour: string, s0: number, s1: number, a: [number, number], b: [number, number], clad = false) =>
    face(part, colour, [[s0, ...a], [s1, ...a], [s1, ...b], [s0, ...b]], clad ? [[s0 / 6, 0], [s1 / 6, 0], [s1 / 6, 0.8], [s0 / 6, 0.8]] : undefined);
  /** slats across such a skin */
  const slats = (s0: number, s1: number, a: [number, number], b: [number, number], n: number, out: number) => {
    for (let k = 0; k < n; k++) {
      const p = (t: number, o: number): [number, number] => [a[0] + (b[0] - a[0]) * t - o, a[1] + (b[1] - a[1]) * t];
      skin("matt", STEEL, s0, s1, p((k + 0.15) / n, 0), p((k + 0.75) / n, out));
    }
  };

  // ---- the stand under its long roof
  for (let k = 0; k + 1 < JOINS.length; k++) {
    const [a, b] = [JOINS[k], JOINS[k + 1]];
    // (the seats are level on each stretch; the wall below them reaches the ground)
    const lift = Math.abs(foot(a) - foot(b)) / 2;
    wall(CONCRETE, [a, FRONT + 0.02], [b, FRONT + 0.02], -1.5, FOOT + 1.35 - lift, FOOT + 1.35 - lift, true);
    // its back: concrete out of the bank, black louvres over it up to the eaves
    if (k === 3) continue;
    wall(CONCRETE, [a, -58.4], [b, -58.4], 2, 9.4, 9.4, true);
    skin("matt", LOUVRE, a, b, [-58.6, 9], [-60.6, 12.2]);
    if (fine) slats(a, b, [-58.7, 9], [-60.7, 12.2], 7, 0.25);
    face("matt", CONCRETE, [[a, BACK - 0.4, 10.3], [b, BACK - 0.4, 10.3], [b, -58.4, 10.3], [a, -58.4, 10.3]]);
  }
  const [S0, S1] = [JOINS[0], JOINS[JOINS.length - 1]];
  for (let k = 0; k + 1 < JOINS.length; k++) {
    const [a, b] = [JOINS[k], JOINS[k + 1]];
    // front edge, underside, and the top, which falls to a gutter two thirds back
    skin("matt", PALE, a, b, [-41.4, 13.2], [-41.4, 13.55]);
    skin("matt", DARK, a, b, [-60.9, 12.2], [-41.4, 13.2]);
    skin("matt", ROOF, a, b, [-52, 12.75], [-41.4, 13.55]);
    skin("matt", ROOF, a, b, [-60.9, 12.95], [-52, 12.75]);
    skin("matt", ROOF, a, b, [-60.9, 12.2], [-60.9, 12.95]);
  }
  for (const s of [S0, S1]) face("matt", ROOF, [[s, -41.4, 13.2], [s, -41.4, 13.55], [s, -52, 12.75], [s, -60.9, 12.95], [s, -60.9, 12.2]]);
  for (let s = S0 + 4; s < S1; s += 7.5) {
    // rafters; every other one on a raking concrete pillar, glass against the wind between them
    face("matt", STEEL, [[s, -41.8, 13.15], [s, -41.8, 12.95], [s, -59, 11.6], [s, -59, 12.25]]);
    const centre = s > W0 && s < W1;
    if (centre || Math.round((s - S0 - 4) / 7.5) % 2) continue;
    face("matt", CONCRETE, [[s - 0.4, -56, 10], [s + 0.4, -56, 10], [s + 0.4, -54.2, 12.6], [s - 0.4, -54.2, 12.6]]);
    for (const e of [-0.4, 0.4]) face("matt", CONCRETE, [[s + e, -56, 10], [s + e, -57.1, 10], [s + e, -55.2, 12.5], [s + e, -54.2, 12.6]]);
    face("rail", "", [[s, -57.6, 10.3], [s + 14, -57.6, 10.3], [s + 14, -57.6, 12], [s, -57.6, 12]]);
  }

  // ---- the lounge behind the seats in the middle: dark glass, its balcony, the floor below
  const [L0, L1] = [90, 177];
  face("matt", CONCRETE, [[W0, BACK, 10.35], [W1, BACK, 10.35], [W1, -61, 10.35], [W0, -61, 10.35]]);
  for (const [a, b] of [[[L0, -54.4], [L1, -54.4]], [[L1, -54.4], [L1, -64]], [[L1, -64], [L0, -64]], [[L0, -64], [L0, -54.4]]] as [[number, number], [number, number]][]) {
    face("glass", "", [[...a, 10.3], [...b, 10.3], [...b, 12.7], [...a, 12.7]]);
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (fine ? 3 : 9));
    for (let k = 0; k <= n; k++) post([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 10.3], [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 12.7], 0.06);
  }
  skin("rail", "", W0, W1, [BACK, 10.35], [BACK + 0.25, 11.5]);

  // ---- the two pylons: a silver half and a glass half each, wider at the top
  for (const s of [92, 148]) {
    const at = (h: number, u: number): number => s + 12 + (u - 12) * (1 + (h - 10.3) * 0.035);
    const [lo, hi] = [10.3, 15.2];
    for (const [r, rTop] of [[-52.8, -50.4], [-64, -68]]) {
      face("glass", "", [[at(lo, 0), r, lo], [at(lo, 12), r, lo], [at(hi, 12), rTop, hi], [at(hi, 0), rTop, hi]]);
      face("matt", SILVER, [[at(lo, 12), r, lo], [at(lo, 24), r, lo], [at(hi, 24), rTop, hi], [at(hi, 12), rTop, hi]], [[0, 0], [4, 0], [4, 1.6], [0, 1.6]]);
    }
    for (const u of [0, 24]) face("matt", SILVER, [[at(lo, u), -52.8, lo], [at(lo, u), -64, lo], [at(hi, u), -68, hi], [at(hi, u), -50.4, hi]], [[0, 0], [2, 0], [3, 1.6], [0, 1.6]]);
  }

  // ---- the Wing. Its section, from the front's foot up over the roof and down the louvred back
  const [A, G0, G1, T, U, V, X]: [number, number][] = [[-45.3, 14.8], [-44.9, 15.8], [-43.1, 20.7], [-42.5, 22.3], [-65.6, 22], [-71.8, 16.5], [-66.5, 14.9]];
  skin("matt", SILVER, W0, W1, A, G0, true);
  skin("glass", "", W0, W1, G0, G1);
  skin("matt", SILVER, W0, W1, G1, T, true);
  face("matt", ROOF, [[W0, T[0], T[1] - 0.12], [W1, T[0], T[1] - 0.12], [W1, U[0], U[1]], [W0, U[0], U[1]]]);
  skin("matt", LOUVRE, W0, W1, U, V);
  slats(W0, W1, [U[0] - 0.1, U[1]], [V[0] - 0.1, V[1]], fine ? 16 : 6, 0.3);
  skin("matt", SILVER, W0, W1, V, X, true);
  skin("matt", LOUVRE, W0, W1, X, A);
  // the panes: three rows, a post every 2.9 m
  const pane = (s: number, t: number): V3 => [s, G0[0] + (G1[0] - G0[0]) * t + 0.03, G0[1] + (G1[1] - G0[1]) * t];
  const n = fine ? 32 : 8;
  for (let k = 0; k <= n; k++) {
    const s = W0 + ((W1 - W0) * k) / n;
    face("matt", STEEL, [[s - 0.05, ...pane(s, 0).slice(1)] as V3, [s + 0.05, ...pane(s, 0).slice(1)] as V3, [s + 0.05, ...pane(s, 1).slice(1)] as V3, [s - 0.05, ...pane(s, 1).slice(1)] as V3]);
  }
  for (const t of fine ? [0.36, 0.7] : []) face("matt", STEEL, [pane(W0, t - 0.01), pane(W1, t - 0.01), pane(W1, t + 0.01), pane(W0, t + 0.01)]);
  // the ends: silver, the glass running out in a wedge
  for (const [s, o] of [[W0, -0.04], [W1, 0.04]]) {
    // (in two halves, each without a dent, for the fan of triangles)
    const at = ([r, h]: [number, number]): V3 => [s, r, h];
    const plate = (pts: [number, number][]) => face("matt", SILVER, pts.map(at), pts.map(([r, h]) => [r / 6, h / 3]));
    plate([X, A, G0, G1, T, U]);
    plate([X, U, V]);
    const wedge: [number, number][] = [G0, G1, [-59, 19.7], [-59, 19.1], [-49.5, 15.7]];
    face("glass", "", wedge.map(([r, h]): V3 => [s + o, r, h]));
    for (let k = 1; k < 6; k++) {
      const r = G1[0] + ((-59 - G1[0]) * k) / 6;
      const low = r > -49.5 ? 15.75 : 15.7 + ((r + 49.5) / -9.5) * 3.4;
      post([s + o * 2, r, low], [s + o * 2, r, 20.7 + ((r - G1[0]) / (-59 - G1[0])) * -1], 0.05);
    }
  }

  // ---- the hall behind, down at the car park: a low roof with a white rim coming to a blunt point, louvres above it
  const rim: [number, number][] = [[72.6, -61], [72.6, -70.7], [121.8, -80.5], [145.1, -80.5], [192.5, -70.7], [192.5, -61]];
  skin("matt", LOUVRE, 74, 191, [-60.9, 10.3], [-65.5, 5.7]);
  if (fine) slats(74, 191, [-61, 10.3], [-65.6, 5.7], 11, 0.3);
  face("matt", ROOF, rim.map(([s, r]): V3 => [s, r, 5.6]));
  face("matt", PALE, rim.map(([s, r]): V3 => [s, r, 4.7]));
  rim.slice(1).forEach((b, k) => {
    const a = rim[k];
    wall(PALE, a, b, 4.7, 5.75);
    face("glass", "", [[a[0], a[1] + 3, -3], [b[0], b[1] + 3, -3], [b[0], b[1] + 3, 4.7], [a[0], a[1] + 3, 4.7]]);
  });
  for (const s of [116, 126, 138.5, 148.5]) box("matt", DARK, s, s + 2.2, -75.6, -72.6, 5.6, 6);
  flush(put);
}
