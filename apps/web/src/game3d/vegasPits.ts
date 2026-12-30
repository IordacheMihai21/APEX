import * as THREE from "three";
import { type V3, solids } from "./solids";

/**
 * Las Vegas's pit building: 300 m of garages under two floors of glass, each floor's edge a white band leaning out over
 * the one below and its terrace running round the ends; on the roof deck a glowing canopy a sixth of a hectare wide. The
 * plan is the map's, the rest from aerial and night photographs. The canopy's sign is ours: no one else's mark is copied.
 *
 * s runs along the start straight the way the cars go, r back from the pit lane (m); heights are over the pit lane.
 */
export type VegasPart = "matt" | "room" | "light" | "sign";

const at = (s: number, r: number): [number, number] => [261.7 + 0.6604 * s - 0.7509 * r, -865.7 + 0.7509 * s + 0.6604 * r];
export const VEGAS_PITS = { length: 301, depth: 33 };
const { length: L, depth: D } = VEGAS_PITS;
/** the floors' edges, and the roof deck's */
const DECKS = [4.9, 9.7, 14.5];

const WHITE = "#eceef0", NAVY = "#1c2230", DARK = "#1b1d21", FLOOR = "#b4b6b6", DECK = "#a9a69f", STEEL = "#7f868b", GREY = "#3f434a", RED = "#d0242b", LANE = "#8a8a87", INSIDE = "#d5d7d8";

/** After dark, under the lamps of its own terraces and garages it is far brighter than the floodlights alone would make it. */
const LIT: Record<string, number> = { [WHITE]: 3.8, [FLOOR]: 3.6, [INSIDE]: 6, [NAVY]: 1.6 };

/** orange light, LAPDLE across it; its lower left corner is plain */
export function canopyTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [1024, 256];
  const g = c.getContext("2d")!;
  g.fillStyle = "#ff5a12";
  g.fillRect(0, 0, 1024, 256);
  // the tiles it is made of
  g.fillStyle = "rgba(70,14,0,0.35)";
  for (let x = 0; x < 1024; x += 32) g.fillRect(x, 0, 2, 256);
  for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 1024, 2);
  g.fillStyle = "#fff4ea";
  g.font = "italic 900 170px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("LAPDLE", 540, 134, 760);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const PLAIN = [0.014, 0.05];

export function vegasPits(groundAt: (x: number, y: number) => number, fine: boolean, night: boolean, put: (part: VegasPart, g: THREE.BufferGeometry) => void): void {
  // it stands level on its plinth as far as the lane allows: straight from one end's height to the other's
  const [g0, g1] = [groundAt(...at(0, -2)), groundAt(...at(L, -2))];
  const level = (s: number) => g0 + ((g1 - g0) * Math.max(0, Math.min(L, s))) / L;
  const world = ([s, r, h]: V3): V3 => {
    const [x, y] = at(s, r);
    return [x, level(s) + h, -y];
  };
  const { face, wall, box, flush } = solids<VegasPart>(world, night ? LIT : {});
  const tube = (a: V3, b: V3, w: number, colour = STEEL) => {
    for (const [x, y] of [[1, 0], [0, 1]]) face("matt", colour, [[a[0] - w * x, a[1] - w * y, a[2]], [b[0] - w * x, b[1] - w * y, b[2]], [b[0] + w * x, b[1] + w * y, b[2]], [a[0] + w * x, a[1] + w * y, a[2]]]);
  };
  /** the outline drawn in by d, as four walls: front, far end, back, near end */
  const ring = (d: number): [number, number][] => [[d, d], [L - d, d], [L - d, D - d], [d, D - d]];
  const round = (f: (a: [number, number], b: [number, number], k: number) => void, d: number) => ring(d).forEach((p, k, all) => f(p, all[(k + 1) % 4], k));

  for (const [n, h] of DECKS.entries()) {
    const top = n === DECKS.length - 1;
    // the band: out and up from the slab's edge, a rail of its own height inside it, light washing the soffit under it
    const lines: [string, number, number, number, number][] = [[WHITE, 0.9, h - 0.6, 0, h + 0.05], [WHITE, 0, h + 0.05, -0.15, h + 1.05], [WHITE, -0.15, h + 1.05, 0.12, h + 1.05], [WHITE, 0.12, h + 1.05, 0.2, h]];
    for (const [colour, d0, y0, d1, y1] of lines) {
      const [p, q] = [ring(d0), ring(d1)];
      for (let k = 0; k < 4; k++) {
        const [a, b] = [p[k], p[(k + 1) % 4]];
        const len = k % 2 ? D : L;
        const from = k % 2 ? 0 : 0.5;
        face("matt", colour, [[...a, y0], [...b, y0], [...q[(k + 1) % 4], y1], [...q[k], y1]], y1 > y0 ? [[from, y0 / 3], [from + len / 6, y0 / 3], [from + len / 6, y1 / 3], [from, y1 / 3]] : undefined);
      }
    }
    face("matt", top ? DECK : FLOOR, ring(0.1).map(([s, r]): V3 => [s, r, h]));
    face("matt", FLOOR, ring(0.9).map(([s, r]): V3 => [s, r, h - 0.6]));
    round((a, b, k) => {
      const [ux, uy] = k % 2 ? [0, 1] : [1, 0];
      const w = 0.09;
      face("light", "", [[a[0] - uy * w, a[1] - ux * w, h - 0.62], [b[0] - uy * w, b[1] - ux * w, h - 0.62], [b[0] + uy * w, b[1] + ux * w, h - 0.62], [a[0] + uy * w, a[1] + ux * w, h - 0.62]]);
    }, 1.6);
    // the red line along the deck, over the lane
    if (top) for (const [s0, s1, r] of [[0, L, -0.17]]) face("sign", "", [[s0, r, h + 0.75], [s1, r, h + 0.75], [s1, r, h + 0.95], [s0, r, h + 0.95]], [PLAIN, PLAIN, PLAIN, PLAIN]);
    if (top) continue;
    // the floor over this slab: rooms behind glass, set back under the next one; navy panels by the corners
    const y1 = DECKS[n + 1] - 0.6;
    round((a, b, k) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const p = (t: number): [number, number] => [a[0] + ux * t, a[1] + uy * t];
      const solid = k % 2 ? 6 : 9;
      wall(NAVY, p(0), p(solid), h, y1, y1, true);
      wall(NAVY, p(len - solid), p(len), h, y1, y1, true);
      const cells = Math.max(1, Math.round((len - 2 * solid) / 24));
      for (let c = 0; c < cells; c++) {
        const [t0, t1] = [solid + ((len - 2 * solid) * c) / cells, solid + ((len - 2 * solid) * (c + 1)) / cells];
        // (each stretch of eight windows from another of the texture's upper storeys)
        const v = 1 + ((c + n * 2 + k) % 3);
        face("room", "", [[...p(t0), h], [...p(t1), h], [...p(t1), y1], [...p(t0), y1]], [[0, v / 4], [1, v / 4], [1, (v + 1) / 4], [0, (v + 1) / 4]]);
      }
      if (fine)
        for (let t = solid; t <= len - solid + 0.1; t += 3) {
          const [s, r] = p(t);
          const [ox, oy] = [uy * 0.08, -ux * 0.08];
          face("matt", DARK, [[s + ox - ux * 0.06, r + oy - uy * 0.06, h], [s + ox + ux * 0.06, r + oy + uy * 0.06, h], [s + ox + ux * 0.06, r + oy + uy * 0.06, y1], [s + ox - ux * 0.06, r + oy - uy * 0.06, y1]]);
        }
    }, 2.8);
  }

  // the garages: one deep lit room, a pier and a wall between each, navy over their doors
  const bays = 40;
  const bay = (L - 12) / bays;
  const [F, B] = [1.4, 14];
  const under = DECKS[0] - 0.6;
  face("matt", FLOOR, [[6, F, 0.05], [L - 6, F, 0.05], [L - 6, B, 0.05], [6, B, 0.05]]);
  // (the back wall: each team's dark panels with screens on them, white above)
  wall(INSIDE, [6, B], [L - 6, B], 2.9, under);
  wall(NAVY, [6, B], [L - 6, B], 0, 2.9, 2.9, true);
  wall(NAVY, [6, F], [L - 6, F], 3.7, under, under, true);
  wall(DARK, [0.9, F], [L - 0.9, F], -4, 0.05);
  for (const [a, b] of [[0.9, 6], [L - 6, L - 0.9]]) wall(NAVY, [a, F], [b, F], 0, under, under, true);
  for (let n = 0; n <= bays; n++) {
    const s = 6 + n * bay;
    box("matt", WHITE, s - 0.3, s + 0.3, F - 0.12, F + 0.3, 0, 3.75);
    wall(INSIDE, [s, F + 0.3], [s, B], 2.9, under);
    wall(GREY, [s, F + 0.3], [s, B], 0, 2.9);
    if (n === bays) break;
    for (const u of [0.22, 0.5, 0.78]) face("light", "", [[s + bay * u - 0.55, B - 0.05, 1.5], [s + bay * u + 0.55, B - 0.05, 1.5], [s + bay * u + 0.55, B - 0.05, 2.15], [s + bay * u - 0.55, B - 0.05, 2.15]]);
    box("matt", STEEL, s + 0.9, s + bay - 0.9, B - 1, B - 0.1, 0.05, 1.2);
    for (const d of fine ? [0.3, 0.7] : [0.5]) face("light", "", [[s + bay * d - 0.17, F + 1, under - 0.05], [s + bay * d + 0.17, F + 1, under - 0.05], [s + bay * d + 0.17, B - 1.5, under - 0.05], [s + bay * d - 0.17, B - 1.5, under - 0.05]]);
  }
  for (const s of [1.4, L - 1.4]) wall(NAVY, [s, F], [s, D - 1.4], -4, under, under, true);
  wall(NAVY, [1.4, D - 1.4], [L - 1.4, D - 1.4], -4, under, under, true);
  for (let s = 9; s < L - 9; s += 12) face("matt", "#8f979d", [[s, D - 1.32, 0], [s + 3.2, D - 1.32, 0], [s + 3.2, D - 1.32, 3], [s, D - 1.32, 3]]);
  // concrete from the doors to the lane, on the ground as it lies
  for (let s = 0; s < L; s += 5) {
    const on = (q: number, r: number): V3 => [q, r, groundAt(...at(q, r)) - level(q) + 0.05];
    const e = Math.min(L, s + 5);
    for (const [r0, r1] of [[F, -1.2], [-1.2, -3.6]]) face("matt", LANE, [on(s, r1), on(e, r1), on(e, r0), on(s, r0)]);
  }

  // the roof deck: the canopy, its back corner a curve, tipped up towards the straight on slim posts
  {
    const y = (r: number) => 19.6 - (r / D) * 1.6;
    const curve: [number, number][] = [[1, 1], [21, 20.5], [25, 24.5], [30, 28], [36.5, 31], [45, 32.4]];
    const plan: [number, number][] = [[112, 1], ...curve, [146, 32.4]];
    const uv = plan.map(([s, r]) => [Math.max(0.01, s / 146), Math.max(0.02, r / 33)]);
    face("sign", "", plan.map(([s, r]): V3 => [s, r, y(r) + 0.7]), uv);
    face("matt", WHITE, plan.map(([s, r]): V3 => [s, r, y(r)]));
    plan.forEach((a, k) => {
      const b = plan[(k + 1) % plan.length];
      face("sign", "", [[...a, y(a[1])], [...b, y(b[1])], [...b, y(b[1]) + 0.7], [...a, y(a[1]) + 0.7]], [PLAIN, PLAIN, PLAIN, PLAIN]);
    });
    for (let s = 12; s < 130; s += 12) {
      if (s < 112) tube([s, 3, DECKS[2]], [s, 3, y(3)], 0.14);
      if (s > 24) tube([s, 24, DECKS[2]], [s, 24, y(24)], 0.14);
      if (s > 24 && s < 118) face("light", "", [[s, 5, y(5) - 0.03], [s + 0.4, 5, y(5) - 0.03], [s + 0.4, 22, y(22) - 0.03], [s, 22, y(22) - 0.03]]);
    }
    // the bars under it: a glazed room well back from the edge
    for (const [a, b, u] of [[[34, 11], [108, 11], 3], [[108, 11], [108, 26], 1], [[34, 26], [34, 11], 1]] as [[number, number], [number, number], number][]) face("room", "", [[...a, DECKS[2]], [...b, DECKS[2]], [...b, y(b[1])], [...a, y(a[1])]], [[0, 0.5], [u, 0.5], [u, 0.75], [0, 0.75]]);
  }
  // the stair and lift houses, the plant behind its screens, the pale pavilion by turn one
  const h = DECKS[2];
  box("matt", GREY, 2, 10, 23, 31, h, h + 4.2);
  for (const [a, b] of [[148, 178], [179, 193], [194, 211], [229, 246]]) {
    box("matt", "#d3d2cc", a, b, 19.5, 32, h, h + 2.6);
    if (fine) for (let s = a + 2; s < b - 3; s += 5) box("matt", STEEL, s, s + 2.8, 23, 28, h + 2.6, h + 3.5);
  }
  box("matt", "#e3e0d6", 247, 273, 20, 31.5, h, h + 4);
  box("matt", "#e3e0d6", 285, 299, 20, 31.5, h, h + 4);
  {
    const [a, b] = [223, 299];
    for (let k = 0; k < 6; k++) {
      const arch = (q: number): [number, number] => [1.6 + (15.5 * q) / 6, h + 3.3 + 1.5 * Math.sin((q / 6) * Math.PI)];
      const [[r0, y0], [r1, y1]] = [arch(k), arch(k + 1)];
      face("matt", "#c9d3dc", [[a, r0, y0], [b, r0, y0], [b, r1, y1], [a, r1, y1]]);
      for (const s of [a, b]) face("room", "", [[s, r0, h], [s, r1, h], [s, r1, y1], [s, r0, y0]], [[k / 6, 0.25], [(k + 1) / 6, 0.25], [(k + 1) / 6, 0.5], [k / 6, 0.5]]);
    }
    face("room", "", [[a, 1.6, h], [b, 1.6, h], [b, 1.6, h + 3.3], [a, 1.6, h + 3.3]], [[0, 0.75], [3, 0.75], [3, 1], [0, 1]]);
  }
  // the dark core that stands through the end by turn one, and the terrace behind it
  box("matt", GREY, L - 6, L + 1.2, 17, 25, -4, h + 5.6);
  {
    const plan: [number, number][] = [[284, 32], [288, 54.5], [303.5, 52.5], [305.5, 32]];
    face("matt", FLOOR, plan.map(([s, r]): V3 => [s, r, DECKS[0]]));
    plan.forEach((a, k) => {
      const b = plan[(k + 1) % 4];
      if (k === 3) return;
      wall(NAVY, a, b, -4, DECKS[0] - 0.6, DECKS[0] - 0.6, true);
      wall(WHITE, a, b, DECKS[0] - 0.6, DECKS[0] + 1.05, DECKS[0] + 1.05, true);
    });
  }

  // the way in from the paddock: a great white canopy rising to a point, lit from inside, the stairs under it
  {
    const plan: V3[] = [[3.4, 44.5, 11.6], [3.7, 64, 13.4], [54.7, 33, 9.6], [22, 33, 9.6]];
    face("matt", WHITE, plan.map(([s, r, y]): V3 => [s, r, y + 1.3]));
    face("matt", WHITE, plan);
    plan.forEach((a, k) => {
      const b = plan[(k + 1) % 4];
      face("matt", WHITE, [a, b, [b[0], b[1], b[2] + 1.3], [a[0], a[1], a[2] + 1.3]]);
    });
    const mix = (u: number, v: number): V3 => [0, 1, 2].map((k) => (plan[0][k] * (1 - u) + plan[1][k] * u) * (1 - v) + (plan[3][k] * (1 - u) + plan[2][k] * u) * v - (k === 2 ? 0.03 : 0)) as V3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) face("light", "", [mix(0.12 + i * 0.2, 0.08 + j * 0.17), mix(0.3 + i * 0.2, 0.08 + j * 0.17), mix(0.3 + i * 0.2, 0.23 + j * 0.17), mix(0.12 + i * 0.2, 0.23 + j * 0.17)]);
    // its two legs: a dark one, and the white one edged in red
    for (const [s, r, colour] of [[21, 38, DARK], [6, 57, WHITE]] as [number, number, string][]) {
      box("matt", colour, s, s + 3.2, r, r + 1.2, -4, 11.4);
      if (colour === WHITE) box("matt", RED, s + 3.2, s + 3.5, r, r + 1.2, -4, 11.4);
    }
    for (let k = 0; k < 16; k++) {
      const [r0, y0] = [52 - (k * 19) / 16, (k * DECKS[0]) / 16];
      box("matt", FLOOR, 27, 38, r0 - 19 / 16, r0, y0 - 1, y0 + DECKS[0] / 16);
    }
  }
  flush(put);
}
