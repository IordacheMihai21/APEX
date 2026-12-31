import * as THREE from "three";
import { type V3, solids } from "./solids";

/**
 * Silverstone's pit building, the Wing: 355 m of garages under two storeys of glass and silver panels, a dark roof
 * folded like a wing that rears up 30 m over the podium at the Club end. Its plan is the map's; the folds and their
 * heights were measured on aerial and ground photographs (the 30 m tip's shadow gives the scale of the others).
 *
 * s runs from the tip towards Abbey, r across from the pit lane to the paddock (both m); heights are over the pit lane.
 */
export type WingPart = "matt" | "glass" | "room" | "light";

const [CX, CY] = [-351, -270.5];
const [DX, DY] = [0.6022, 0.7983];
/** the tip lies this far before the footprint's middle */
const MIDDLE = 174.7;
export const WING_LENGTH = 355;

const line = (nodes: [number, number][]) => (s: number) => {
  let i = 1;
  while (i < nodes.length - 1 && s > nodes[i][0]) i++;
  const [[a, u], [b, v]] = [nodes[i - 1], nodes[i]];
  return u + ((v - u) * Math.max(0, Math.min(1, (s - a) / (b - a))));
};
/** the roof's edge over the pit lane, and over the paddock */
const front = line([[0, -4.3], [12.5, -3.1], [66, -4.3], [126, -6.1], [191, -8.5], [355, -13.6]]);
const back = line([[12.5, 24.9], [66, 24.2], [92, 23.1], [129, 22.6], [160, 20.1], [355, 13.9]]);
const FOLDS: [number, number][] = [[12.5, 18.6], [62.5, 19.2], [92, 17.2], [126, 22.8], [172, 12.7], [205, 12.9], [231, 14.6], [251, 12.8], [355, 13.4]];
/** the height of the roof's edges */
export const wingRoof = line(FOLDS);
/** the ridge between them: how far across, and how much higher */
const RIDGE = 0.58;
const RISE = 2.8;

const at = (s: number, r: number): [number, number] => [CX + DX * (s - MIDDLE) + DY * r, CY + DY * (s - MIDDLE) - DX * r];

const SILVER = "#a9adaf", ROOF = "#6d7478", WHITE = "#f1f1ee", RED = "#c4262a", BLACK = "#24272b", COAL = "#30343a", BEIGE = "#f3eee0", CREAM = "#dad6c4", STONE = "#a8a69f", SOLAR = "#14181f", INSIDE = "#c6c9ca", STEEL = "#8c9296";

export function silverstoneWing(groundAt: (x: number, y: number) => number, fine: boolean, put: (part: WingPart, g: THREE.BufferGeometry) => void): void {
  // the pit lane falls a little from one end to the other
  const [g0, g1] = [at(12, front(12) - 3), at(WING_LENGTH, front(WING_LENGTH) - 3)].map((p) => groundAt(...p));
  const world = ([s, r, h]: V3): V3 => {
    const [x, y] = at(s, r);
    return [x, g0 + ((g1 - g0) * s) / WING_LENGTH + h, -y];
  };
  const { face, wall, box, flush } = solids<WingPart>(world, { [BEIGE]: 1.5 });
  /** a square tube from a to b */
  const tube = (a: V3, b: V3, w = 0.18) => {
    for (const [x, y] of [[1, 1], [1, -1]]) face("matt", STEEL, [[a[0], a[1] - w * x, a[2] - w * y], [b[0], b[1] - w * x, b[2] - w * y], [b[0], b[1] + w * x, b[2] + w * y], [a[0], a[1] + w * x, a[2] + w * y]]);
  };

  const cuts = [...FOLDS.map((f) => f[0]), 148].sort((a, b) => a - b);
  for (let k = 1; k < cuts.length; k++) {
    const [a, b] = [cuts[k - 1], cuts[k]];
    const [ha, hb] = [wingRoof(a), wingRoof(b)];
    const across = (s: number, f: number) => front(s) + (back(s) - front(s)) * f;
    const top = (s: number, f: number, up = 0): V3 => [s, across(s, f), wingRoof(s) + RISE * (f < RIDGE ? f / RIDGE : (1 - f) / (1 - RIDGE)) + up];
    for (const [f0, f1] of [[0, RIDGE], [RIDGE, 1]]) {
      face("matt", ROOF, [top(a, f0), top(b, f0), top(b, f1), top(a, f1)], [[a / 6, f0 * 9], [b / 6, f0 * 9], [b / 6, f1 * 9], [a / 6, f1 * 9]]);
      const n = Math.max(1, Math.round((b - a) / 13));
      for (let i = 0; i < n; i++) {
        const [p, q] = [a + ((b - a) * (i + 0.07)) / n, a + ((b - a) * (i + 0.93)) / n];
        const [d0, d1] = [f0 + 0.06, f1 - 0.07];
        face("matt", SOLAR, [top(p, d0, 0.14), top(q, d0, 0.14), top(q, d1, 0.14), top(p, d1, 0.14)]);
      }
    }
    for (const side of [0, 1]) {
      // the roof's edge: a white band, a red line under it, then a dark slope in to the head of the wall
      const edge = side ? back : front;
      const inward = side ? -1 : 1;
      const deep = side ? 2.2 : 3;
      const E = (s: number, d: number, h: number): V3 => [s, edge(s) + inward * d, wingRoof(s) + h];
      const strip = (colour: string, d0: number, y0: number, d1: number, y1: number) => face("matt", colour, [E(a, d0, y0), E(b, d0, y0), E(b, d1, y1), E(a, d1, y1)]);
      strip(WHITE, 0, 0.05, 0, -0.95);
      strip(BLACK, 0, -0.95, 0.35, -0.95);
      strip(RED, 0.35, -0.95, 0.35, -1.3);
      strip(BLACK, 0.35, -1.3, deep, -2.3);
      // the wall in bands: garages, panels, a strip of windows, panels, then glass up to the roof
      const w = (s: number): [number, number] => [s, edge(s) + inward * deep];
      const [A, B] = [w(a), w(b)];
      const out = (p: [number, number], d: number): [number, number] => [p[0], p[1] - inward * d];
      for (const [y0, y1] of [[4.3, 7], [9.7, 12.2]]) {
        const cap = (h: number) => Math.min(y1, h - 2.3);
        wall(SILVER, out(A, 0.35), out(B, 0.35), y0, cap(ha), cap(hb), true);
        for (const y of [y0, y1]) if (y < Math.min(ha, hb) - 2.3) face("matt", SILVER, [[...A, y], [...B, y], [...out(B, 0.35), y], [...out(A, 0.35), y]]);
      }
      const rooms = [[a, 1], [b, 1], [b, 2], [a, 2]].map(([s, v]) => [s / 24, v / 4]);
      face("room", "", [[...A, 7], [...B, 7], [...B, 9.7], [...A, 9.7]], rooms);
      const truss = a === 126;
      if (Math.max(ha, hb) > 14.6) {
        const top3 = [Math.max(12.2, ha - 2.3), Math.max(12.2, hb - 2.3)];
        if (truss) {
          wall(SILVER, A, B, 12.2, top3[0], top3[1], true);
          const tip: V3 = [a, out(A, 1.4)[1], top3[0]];
          const foot: V3 = [b, out(B, 1.4)[1], 7];
          const eave: V3 = [b, out(B, 1.4)[1], top3[1]];
          tube(tip, foot, 0.28);
          tube(eave, foot, 0.28);
          tube(eave, [(a + b) / 2, tip[1], (tip[2] + foot[2]) / 2]);
          tube([(a + b) / 2, tip[1], (tip[2] + eave[2]) / 2], [(a + b) / 2, tip[1], (tip[2] + foot[2]) / 2]);
        } else {
          face("glass", "", [[...A, 12.2], [...B, 12.2], [...B, top3[1]], [...A, top3[0]]]);
          if (fine)
            for (let h = 14.6; h < Math.max(...top3); h += 2.4) {
              // (a rail along the glass only as far as the glass is that tall)
              const f = top3[0] === top3[1] ? 0 : (h - top3[0]) / (top3[1] - top3[0]);
              const [p, q] = top3[0] > h ? [a, top3[1] > h ? b : a + (b - a) * f] : [a + (b - a) * f, b];
              wall(BLACK, out([p, w(p)[1]], 0.06), out([q, w(q)[1]], 0.06), h - 0.05, h + 0.05);
            }
        }
      }
      if (fine)
        for (let s = Math.ceil(a / 3) * 3; s < b; s += 3) {
          const r = w(s)[1] - inward * 0.08;
          face("matt", BLACK, [[s - 0.06, r, 7], [s + 0.06, r, 7], [s + 0.06, r, 9.7], [s - 0.06, r, 9.7]]);
          const h = wingRoof(s) - 2.3;
          if (h > 12.4 && !truss) face("matt", BLACK, [[s - 0.05, r, 12.2], [s + 0.05, r, 12.2], [s + 0.05, r, h], [s - 0.05, r, h]]);
        }
      if (side) wall(BLACK, A, B, -2, 4.3, 4.3, true);
      else {
        // behind the garages' doors: one deep room, its floor, back wall and ceiling
        const D = 13;
        face("matt", STONE, [[...A, 0.05], [...B, 0.05], [b, B[1] + D, 0.05], [a, A[1] + D, 0.05]]);
        face("matt", BLACK, [[...A, 4.3], [...B, 4.3], [b, B[1] + D, 4.3], [a, A[1] + D, 4.3]]);
        wall(INSIDE, [a, A[1] + D], [b, B[1] + D], 0, 4.3);
        wall(BLACK, A, B, -2, 0.05);
      }
    }
  }
  // the 41 garages: a pier and a wall between each, lights in the ceiling, a dark cabinet along the back; doors behind
  const bay = (WING_LENGTH - 14) / 41;
  for (let n = 0; n <= 41; n++) {
    const s = 14 + n * bay;
    const r = front(s) + 3;
    box("matt", SILVER, s - 0.35, s + 0.35, r - 0.3, r + 0.4, -1, 4.35);
    wall(INSIDE, [s, r + 0.4], [s, r + 13], 0, 4.3);
    if (n === 41) break;
    const m = s + bay / 2;
    box("matt", BLACK, s + 0.8, s + bay - 0.8, r + 11.9, r + 12.9, 0, 1.2);
    for (const d of fine ? [-1.8, 1.8] : [0]) face("light", "", [[m + d - 0.2, r + 1, 4.22], [m + d + 0.2, r + 1, 4.22], [m + d + 0.2, r + 11, 4.22], [m + d - 0.2, r + 11, 4.22]]);
    const q = back(m) - 2.14;
    face("matt", n % 3 ? COAL : INSIDE, [[m - 1.7, q, 0], [m + 1.7, q, 0], [m + 1.7, q, 3.2], [m - 1.7, q, 3.2]]);
  }

  // concrete from the garages to the pit lane, laid on the ground as it falls
  for (let s = 0; s < WING_LENGTH; s += 5)
    for (const [d0, d1] of [[3, -1], [-1, -5]]) {
      const e = Math.min(WING_LENGTH, s + 5);
      const on = (q: number, d: number): V3 => {
        const r = front(q) + d;
        return [q, r, groundAt(...at(q, r)) - g0 - ((g1 - g0) * q) / WING_LENGTH + 0.05];
      };
      face("matt", "#8d8d89", [on(s, d0), on(e, d0), on(e, d1), on(s, d1)]);
    }

  // the Abbey end: a plain wall of panels under the roof's edge
  {
    const s = WING_LENGTH;
    const h = wingRoof(s);
    const [r0, r1] = [front(s), back(s)];
    const ridge = r0 + (r1 - r0) * RIDGE;
    const e = s - 0.6;
    face("matt", SILVER, [[e, r0 + 3, -2], [e, r1 - 2.2, -2], [e, r1 - 2.2, h - 0.9], [e, ridge, h + RISE - 1], [e, r0 + 3, h - 0.9]], [r0 + 3, r1 - 2.2, r1 - 2.2, ridge, r0 + 3].map((r, i) => [r / 6, [-2, -2, h - 0.9, h + RISE - 1, h - 0.9][i] / 3]));
    for (const [a, b, x, y] of [[r0, ridge, h, h + RISE], [ridge, r1, h + RISE, h]]) face("matt", WHITE, [[s, a, x - 0.95], [s, b, y - 0.95], [s, b, y + 0.05], [s, a, x + 0.05]]);
  }

  // the Club end: the same bands turned round the corner, glass under the raised roof
  {
    const s = 14;
    const [r0, r1] = [front(s) + 3, back(s) - 2.2];
    const end = (colour: string, d: number, h0: number, h1: number, clad = false) => face("matt", colour, [[s - d, r0, h0], [s - d, r1, h0], [s - d, r1, h1], [s - d, r0, h1]], clad ? [[r0 / 6, h0 / 3], [r1 / 6, h0 / 3], [r1 / 6, h1 / 3], [r0 / 6, h1 / 3]] : undefined);
    end(BLACK, 0, -2, 4.3);
    end(SILVER, 0.35, 4.3, 7, true);
    end(SILVER, 0.35, 9.7, 12.2, true);
    face("room", "", [[s, r0, 7], [s, r1, 7], [s, r1, 9.7], [s, r0, 9.7]], [[0, 0.5], [0.95, 0.5], [0.95, 0.75], [0, 0.75]]);
    face("glass", "", [[s, r0, 12.2], [s, r1, 12.2], [s, r1, 19], [s, r0, 19]]);
    for (let r = r0; r < r1; r += 2.4) face("matt", BLACK, [[s - 0.08, r - 0.06, 7], [s - 0.08, r + 0.06, 7], [s - 0.08, r + 0.06, 19], [s - 0.08, r - 0.06, 19]]);
  }

  // the raised tip: the roof turned up over the end, from the paddock's corner to 30 m over the pit lane
  {
    const plate: V3[] = [[12.5, front(12.5), 18.65], [0, front(0), 30], [4.8, 16.6, 25.1], [12.5, back(12.5), 18.65]];
    face("matt", ROOF, plate, plate.map(([s, r]) => [r / 6, s / 3]));
    // (its underside looks down and away from the building)
    const n = new THREE.Vector3(-11.4, 0, -12.5).normalize();
    const down = (p: V3, d: number): V3 => [p[0] + n.x * d, p[1], p[2] + n.z * d];
    /** the plate's outline drawn in by d along every edge but the fold */
    const mid = plate.reduce((m, p) => [m[0] + p[0] / 4, m[1] + p[1] / 4, m[2] + p[2] / 4], [0, 0, 0]);
    const drawn = (d: number): V3[] => plate.map((p, i) => {
      const f = d / 14;
      const q = p.map((v, k) => v + (mid[k] - v) * f) as V3;
      return i === 0 || i === 3 ? [p[0], q[1], p[2]] : q;
    });
    const rim = (colour: string, a: V3[], b: V3[]) => {
      for (let i = 0; i < 3; i++) face("matt", colour, [a[i], a[i + 1], b[i + 1], b[i]]);
    };
    const lip = plate.map((p) => down(p, 0.95));
    const shadow = drawn(0.4).map((p) => down(p, 0.95));
    const stripe = drawn(0.5).map((p) => down(p, 1.45));
    const under = drawn(3).map((p) => down(p, 2.1));
    rim(WHITE, plate, lip);
    rim(BLACK, lip, shadow);
    rim(RED, shadow, stripe);
    rim(BLACK, stripe, under);
    face("matt", BEIGE, under, under.map(([s, r]) => [r / 6, s / 3]));
    // its foot closes on the head of the end wall
    face("matt", BEIGE, [under[0], under[3], [14, back(14) - 2.2, 16.2], [14, front(14) + 3, 16.2]]);
  }

  // the podium's black tower at the corner of the Club end, leaning towards the building, a low block behind it
  {
    const [A, B, C, D, F] = ([[-16, -6.2], [-5, -4], [-3, 9.8], [-22.5, 7.2], [-23.3, 5.4]] as [number, number][]).map(([s, r]): [number, number] => [s + 5, r]);
    const quad = (a: V3, b: V3, c: V3, d: V3, nu: number, nv: number) => {
      const p = (u: number, v: number) => a.map((_, k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v) as V3;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) face("matt", (i + j) % 2 ? BLACK : COAL, [p(i / nu, j / nv), p((i + 1) / nu, j / nv), p((i + 1) / nu, (j + 1) / nv), p(i / nu, (j + 1) / nv)]);
    };
    // the broad face looks out over Club, its top drawn out over the pit lane; the narrow one falls to the building
    const tall: V3 = [A[0] + 2.4, A[1] - 3.8, 20.6];
    const low: V3 = [F[0] + 0.8, F[1] - 1.3, 15.6];
    const inner = (p: V3): V3 => [p[0] + 1, p[1] + 0.7, p[2] - 0.2];
    quad([...F, -1], [...A, -1], tall, low, 10, 14);
    quad([...A, -1], [...B, -1], [...B, 12.2], tall, 8, 14);
    face("matt", COAL, [low, tall, inner(tall), inner(low)]);
    face("matt", COAL, [tall, [...B, 12.2], [B[0], B[1] + 0.8, 12], inner(tall)]);
    face("matt", BLACK, [inner(low), inner(tall), [B[0], B[1] + 0.8, 11.6], [F[0] + 1, F[1] + 0.7, 11.6]]);
    // the low block: a pale roof, silver panels to the paddock
    face("matt", CREAM, [[A[0] + 0.3, A[1] + 0.3, 11.6], [B[0], B[1] + 0.2, 11.6], [...C, 11.6], [...D, 11.6], [F[0] + 0.3, F[1], 11.6]]);
    wall(SILVER, D, C, -2, 12, 12, true);
    wall(SILVER, F, D, -2, 12, 12, true);
    // (set back from the pit lane, so the building's own corner stands clear of it)
    wall(SILVER, [B[0] + 1, 4], [14, 4], -2, 12, 12, true);
    wall(SILVER, C, [14, 9.8], -2, 12, 12, true);
    face("matt", CREAM, [[B[0] + 1, 4, 11.6], [14, 4, 11.6], [14, 9.8, 11.6], [...C, 11.6]]);
    // the podium: a dark recess, the chequered back wall, its balcony over the end of the pit lane
    const len = Math.hypot(A[0] - F[0], A[1] - F[1]);
    const [es, er] = [(A[0] - F[0]) / len, (A[1] - F[1]) / len];
    /** u metres along the broad face, d out from it */
    const on = (u: number, h: number, d: number): V3 => [F[0] + es * u + er * d, F[1] + er * u - es * d, h];
    const block = (colour: string, u0: number, u1: number, d0: number, d1: number, h0: number, h1: number) => {
      const c = (i: number) => on(i & 1 ? u1 : u0, i & 4 ? h1 : h0, i & 2 ? d1 : d0);
      for (const f of [[0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 3, 2], [4, 5, 7, 6]]) face("matt", colour, f.map(c));
    };
    const upright = (colour: string, u0: number, u1: number, d: number, h0: number, h1: number) => face("matt", colour, [on(u0, h0, d), on(u1, h0, d), on(u1, h1, d), on(u0, h1, d)]);
    upright("#0d0e10", 2.4, 10.4, 0.1, 3.6, 9.6);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) upright((i + j) % 2 ? BLACK : WHITE, 3.4 + i * 0.5, 3.9 + i * 0.5, 0.16, 3.9 + j * 0.5, 4.4 + j * 0.5);
    block(WHITE, 0.5, len + 1, -0.5, 3, 3.1, 3.6);
    for (const [u, h] of [[5.5, 4.3], [3.6, 4.05], [7.4, 3.9]]) block(u === 5.5 ? RED : STEEL, u, u + 1.8, 0.6, 2, 3.6, h);
    for (let u = 0.55; u < len + 1; u += 1.4) block(STEEL, u, u + 0.06, 2.88, 2.94, 3.6, 4.7);
    block(STEEL, 0.5, len + 1, 2.86, 2.98, 4.65, 4.75);
  }

  // the wide stairs from the paddock up to the glass under the tip
  const [foot, head, STEPS] = [-14, 11, 24];
  for (let i = 0; i < STEPS; i++) {
    const [s0, s1] = [foot + ((head - foot) * i) / STEPS, foot + ((head - foot) * (i + 1)) / STEPS];
    const h = (12.2 * (i + 1)) / STEPS;
    face("matt", STONE, [[s0, 10, h - 12.2 / STEPS], [s0, 17.5, h - 12.2 / STEPS], [s0, 17.5, h], [s0, 10, h]]);
    face("matt", "#bdbbb3", [[s0, 10, h], [s1, 10, h], [s1, 17.5, h], [s0, 17.5, h]]);
  }
  face("matt", STONE, [[head, 10, 12.2], [14, 10, 12.2], [14, 17.5, 12.2], [head, 17.5, 12.2]]);
  wall(STONE, [foot, 17.5], [head, 17.5], -2, -0.2, 12.2);
  wall(STONE, [head, 17.5], [14, 17.5], -2, 12.2);
  for (const r of [10.2, 13.7, 17.3]) tube([foot, r, 1], [head, r, 13.2], 0.05);

  flush(put);
}
