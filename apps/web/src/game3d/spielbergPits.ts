import * as THREE from "three";
import { type V3, solids } from "./solids";

/**
 * Spielberg's pit building, four pieces in a row over one line of garages: the glass pavilion under white membranes at
 * the turn 1 end, the long floor of leaning glass with two more tents on its roof, the podium and the control block
 * that hangs out over the lane, and the 2026 extension with its louvres. The plan is traced from Austria's open aerial
 * photo, the shapes and colours are from photographs, the heights estimated. The sponsors' marks are left out.
 *
 * s runs from the turn 1 end back towards the last corner, r back from the front line (m); heights are over the lane.
 */
export type SpielbergPart = "matt" | "glass" | "rail" | "room" | "light" | "sign" | "road";

export const spielbergAt = (s: number, r: number): [number, number] => [91.7 + 0.9648 * s - 0.263 * r, -397.6 + 0.263 * s + 0.9648 * r];
export const SPIELBERG_PITS = { length: 337, depth: 22.6, garages: 34 };
const { length: L, depth: D } = SPIELBERG_PITS;

const SILVER = "#9aa1a9", WHITE = "#eeeeea", DOOR = "#cfd2d4", DARK = "#202327", ROOF = "#c3c6c7", DECK = "#b7b2aa", BAND = "#6d7280", CONCRETE = "#a8a49c", STEEL = "#6e757b", RED = "#cf2a33";

/** the podium's wall: LAPDLE, large, over rows of it small */
export function podiumTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [512, 200];
  const g = c.getContext("2d")!;
  g.fillStyle = "#1c2744";
  g.fillRect(0, 0, 512, 200);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(255,255,255,0.13)";
  g.font = "italic 800 13px Arial, sans-serif";
  for (let y = 0; y < 11; y++) for (let x = 0; x < 9; x++) g.fillText("LAPDLE", x * 64 + (y % 2) * 32, y * 20 + 8);
  g.fillStyle = "#ffffff";
  g.font = "italic 900 92px Arial, sans-serif";
  g.fillText("LAPDLE", 256, 92, 430);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function spielbergPits(groundAt: (x: number, y: number) => number, fine: boolean, put: (part: SpielbergPart, g: THREE.BufferGeometry) => void): void {
  // level with the lane from one end to the other
  const [g0, g1] = [groundAt(...spielbergAt(0, -3)), groundAt(...spielbergAt(L, -3))];
  const level = (s: number) => g0 + ((g1 - g0) * Math.max(0, Math.min(L, s))) / L;
  const world = ([s, r, h]: V3): V3 => {
    const [x, y] = spielbergAt(s, r);
    return [x, level(s) + h, -y];
  };
  const { face, wall, box, flush } = solids<SpielbergPart>(world);
  /** the skin between two edges drawn point by point, clad in panels if `clad` */
  const loft = (part: SpielbergPart, colour: string, a: V3[], b: V3[], clad = false) => {
    for (let k = 0; k + 1 < a.length; k++) {
      const q = [a[k], b[k], b[k + 1], a[k + 1]];
      face(part, colour, q, clad ? q.map(([s, r, h]) => [(s + r) / 6, h / 3]) : undefined);
    }
  };
  /** a section [r, h] drawn out from s0 to s1 */
  const run = (part: SpielbergPart, colour: string, s0: number, s1: number, section: [number, number][], clad = false) =>
    loft(part, colour, section.map(([r, h]): V3 => [s0, r, h]), section.map(([r, h]): V3 => [s1, r, h]), clad);
  const end = (colour: string, s: number, section: [number, number][]) => face("matt", colour, section.map(([r, h]): V3 => [s, r, h]));
  const post = (a: V3, b: V3, w: number, colour = STEEL) => {
    for (const [x, y] of [[w, 0], [0, w]]) face("matt", colour, [[a[0] - x, a[1] - y, a[2]], [b[0] - x, b[1] - y, b[2]], [b[0] + x, b[1] + y, b[2]], [a[0] + x, a[1] + y, a[2]]]);
  };
  /** glass along an edge, on brackets, leaning out over the lane */
  const railing = (s0: number, s1: number, r: number, h: number) => {
    face("rail", "", [[s0, r, h], [s1, r, h], [s1, r - 0.35, h + 1.1], [s0, r - 0.35, h + 1.1]]);
    if (fine) for (let s = s0 + 0.6; s < s1; s += 2.4) post([s, r + 0.12, h - 0.2], [s, r - 0.2, h + 1], 0.04);
  };
  /** a white membrane roof in bays along s (or across, along r), each bay arched, its front edge drawn down */
  const membrane = (s0: number, s1: number, h: number, bays: number, across: boolean, skew = 0) => {
    const arc = fine ? 4 : 2;
    const [n, m] = across ? [6, bays * arc] : [bays * arc, 6];
    const p = (i: number, j: number): V3 => {
      const [u, v] = [i / n, j / m];
      const lift = 0.42 * Math.sin((((across ? j : i) % arc) / arc) * Math.PI);
      const r = -0.4 + (D + 0.6) * v;
      return [s0 + (s1 + skew * v - s0) * u, r, h + 1.3 * Math.sin(Math.PI * (0.12 + 0.76 * v)) + lift - 0.5];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) face("matt", WHITE, [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]);
  };

  // ---- the garages, all along under the first floor
  const [F, B, T] = [2, 16, 4.1];
  const pitch = 7;
  const plain = new Set([0, 5, 9, 13, 18, 22, 27, 31, 36, 40]); // (stairs and stores: no door)
  const bays = SPIELBERG_PITS.garages + plain.size;
  const last = 3 + bays * pitch;
  face("matt", DOOR, [[1, F, 0.04], [last, F, 0.04], [last, B, 0.04], [1, B, 0.04]]);
  wall(DARK, [1, B], [last, B], 0, 2.6);
  wall(DOOR, [1, B], [last, B], 2.6, T);
  wall(CONCRETE, [1, F], [L - 1, F], -4, 0.04);
  wall(WHITE, [1, F], [3, F], 0, T);
  for (let n = 0; n <= bays; n++) {
    const s = 3 + n * pitch;
    box("matt", WHITE, s - 0.45, s + 0.45, F - 0.25, F + 0.35, 0, T);
    wall(DOOR, [s, F], [s, B], 0, T);
    if (n === bays) break;
    if (plain.has(n)) {
      wall(WHITE, [s, F], [s + pitch, F], 0, T);
      continue;
    }
    // the door rolled up: its last panel shows, with the windows; the team's lit room behind
    face("matt", DOOR, [[s, F + 0.1, T - 0.9], [s + pitch, F + 0.1, T - 0.9], [s + pitch, F + 0.1, T], [s, F + 0.1, T]]);
    if (fine) for (let k = 0; k < 6; k++) face("glass", "", [[s + 0.7 + k * 0.95, F + 0.08, T - 0.78], [s + 1.5 + k * 0.95, F + 0.08, T - 0.78], [s + 1.5 + k * 0.95, F + 0.08, T - 0.25], [s + 0.7 + k * 0.95, F + 0.08, T - 0.25]]);
    for (const d of fine ? [0.3, 0.7] : [0.5]) face("light", "", [[s + pitch * d - 0.15, F + 1, T - 0.05], [s + pitch * d + 0.15, F + 1, T - 0.05], [s + pitch * d + 0.15, B - 1, T - 0.05], [s + pitch * d - 0.15, B - 1, T - 0.05]]);
    for (const u of [0.25, 0.5, 0.75]) face("light", "", [[s + pitch * u - 0.5, B - 0.05, 1.5], [s + pitch * u + 0.5, B - 0.05, 1.5], [s + pitch * u + 0.5, B - 0.05, 2.1], [s + pitch * u - 0.5, B - 0.05, 2.1]]);
    box("matt", STEEL, s + 0.9, s + pitch - 0.9, B - 1, B - 0.1, 0.05, 1.1);
  }
  // the floor over them and its silver edge; the back, with a door to the paddock for each garage
  const edge: [number, number][] = [[F + 0.4, T], [0.3, T + 0.1], [-0.35, 5.5], [-0.1, 5.5], [0, 5]];
  run("matt", SILVER, 0, 281, edge, true);
  end(SILVER, 0, [...edge, [D, 5], [D, T]]);
  face("matt", DECK, [[0, 0, 5], [L - 6, 0, 5], [L - 6, D, 5], [0, D, 5]]);
  wall(WHITE, [0, D], [281, D], -4, 5);
  wall(WHITE, [0, D], [0, F], -4, T);
  for (let n = 0; n < bays; n++) if (!plain.has(n)) face("matt", DOOR, [[4.5 + n * pitch, D + 0.04, 0], [8.5 + n * pitch, D + 0.04, 0], [8.5 + n * pitch, D + 0.04, 3.2], [4.5 + n * pitch, D + 0.04, 3.2]]);

  // ---- the pavilion at the turn 1 end: glass to the eaves, white posts, the membrane over it
  const W = 84;
  railing(0, W, -0.2, 5.5);
  for (const [a, b] of [[[5, 3.6], [W, 3.6]], [[W, 3.6], [W + 6, D - 0.3]], [[W + 6, D - 0.3], [1, D - 0.3]], [[1, D - 0.3], [1, 8]], [[1, 8], [5, 3.6]]] as [[number, number], [number, number]][]) {
    face("glass", "", [[...a, 5], [...b, 5], [...b, 9], [...a, 9]]);
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (fine ? 2.55 : 5.1));
    for (let k = 0; k <= n; k++) post([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 5], [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 9.1], 0.09, WHITE);
  }
  membrane(0, W, 8.9, 17, false, 6);

  // ---- the long floor: leaning glass in fours, a loggia between each, the deep silver edge of the roof terrace over it
  const [M, P, H] = [87, 222, 10.3];
  const brow: [number, number][] = [[1.4, 8.2], [0.2, 8.25], [-0.7, H], [-0.45, H], [-0.4, 10]];
  run("matt", SILVER, M, P, brow, true);
  face("matt", DARK, [[M, 1.4, 8.2], [P, 1.4, 8.2], [P, 7, 8.2], [M, 7, 8.2]]);
  for (let s = M; s < P - 0.1; s += 13.5) {
    const g = s + 8.5;
    face("glass", "", [[s, 2.8, 5], [g, 2.8, 5], [g, 1, 8.2], [s, 1, 8.2]]);
    for (let k = 0; k <= 4; k += fine ? 1 : 4) post([s + (8.5 * k) / 4, 2.74, 5], [s + (8.5 * k) / 4, 0.94, 8.2], 0.05, SILVER);
    face("room", "", [[g, 6, 5], [s + 13.5, 6, 5], [s + 13.5, 6, 8.2], [g, 6, 8.2]], [[0, 0.5], [0.6, 0.5], [0.6, 0.75], [0, 0.75]]);
    for (const e of [g, s + 13.5]) face("matt", DARK, [[e, 2.8, 5], [e, 6, 5], [e, 6, 8.2], [e, 1, 8.2]]);
    face("rail", "", [[g, 1.2, 5], [s + 13.5, 1.2, 5], [s + 13.5, 1.2, 6.1], [g, 1.2, 6.1]]);
  }
  for (const s of [M, P]) {
    face("glass", "", [[s, 2.8, 5], [s, 9, 5], [s, 9, 8.2], [s, 1, 8.2]]);
    end(SILVER, s, [...brow, [D, 10], [D, 5], [9, 5], [9, 8.2]]);
  }
  wall(SILVER, [M, D], [281, D], 5, H, H, true);
  for (let s = M + 4; s < 276; s += 9) face("glass", "", [[s, D + 0.04, 6.1], [s + 6, D + 0.04, 6.1], [s + 6, D + 0.04, 8], [s, D + 0.04, 8]]);
  // the terrace on its roof, the grey lines in its paving, the stair houses, the tents and the white steel frame
  face("matt", DECK, [[M, -0.4, 10], [P, -0.4, 10], [P, 4.4, 10], [281, 4.4, 10], [281, D, 10], [M, D, 10]]);
  for (const [a, b, c, d] of [[M, P, 0, 1.8], [170, 173, 1.8, D], [173, 194, 11, 12.6]]) face("matt", BAND, [[a, c, 10.03], [b, c, 10.03], [b, d, 10.03], [a, d, 10.03]]);
  railing(M, P, -0.5, H);
  for (const [a, b, r, h] of [[98.5, 103.6, 12.4, 2.8], [127, 139, 6.4, 3], [162.5, 167.6, 12.4, 2.8], [191.5, 196.8, 12.4, 2.8], [219.5, 224.6, 12.4, 2.8]]) {
    box("matt", DARK, a, b, r, D, 10, 10 + h);
    box("matt", STEEL, a - 0.15, b + 0.15, r - 0.15, D + 0.1, 10 + h, 10.2 + h);
  }
  for (const [a, b] of [[104.5, 125], [141, 162]]) {
    for (const [p, q] of [[[a, 3.2], [b, 3.2]], [[b, 3.2], [b, D - 0.4]], [[b, D - 0.4], [a, D - 0.4]], [[a, D - 0.4], [a, 3.2]]] as [[number, number], [number, number]][]) {
      face("glass", "", [[...p, 10], [...q, 10], [...q, 13.6], [...p, 13.6]]);
      const n = fine ? 7 : 3;
      for (let k = 0; k <= n; k++) post([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, 10], [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, 13.8], 0.13, WHITE);
      wall(WHITE, p, q, 12.3, 12.55);
    }
    membrane(a - 0.6, b + 0.6, 13.7, 5, true);
  }
  for (const s of [129, 133, 137]) for (const [a, b] of [[[s, 7, 13], [s, 7, 18]], [[s, 7, 18], [s, 13, 13]], [[s, 7, 15.5], [s, 10, 15.5]]] as [V3, V3][]) post(a, b, 0.12, WHITE);
  for (const h of [15.5, 18]) post([129, 7, h], [137, 7, h], 0.12, WHITE);

  // ---- the podium, out over the lane between the long floor and the control block
  const X = 235;
  box("matt", SILVER, P, X, -3.2, 4.4, 4.5, 5.35);
  face("sign", "", [[P, 4.4, 5.35], [X, 4.4, 5.35], [X, 4.4, 10.4], [P, 4.4, 10.4]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  wall(WHITE, [P, 4.35], [X, 4.35], 10.4, 11);
  for (const [a, h] of [[226, 0.55], [227.8, 0.85], [229.6, 0.35]]) box("matt", WHITE, a, a + 1.8, 1.4, 3, 5.35, 5.35 + h);
  for (let s = P + 0.3; s < X; s += 2.1) post([s, -3, 5.35], [s, -3.3, 6.5], 0.05, DARK);
  for (const h of [0.45, 0.8, 1.13]) post([P, -3.05 - 0.23 * h, 5.35 + h], [X, -3.05 - 0.23 * h, 5.35 + h], 0.025, WHITE);

  // ---- the control block: silver, its front turning out over the lane, all glass between floor and brow
  {
    const E = 281;
    /** its section, `o` further out at the far end */
    const front = (o: number): [number, number][] => [[F + 0.4, 4.4], [-0.6 - o * 0.55, 5.6], [-0.9 - o * 0.75, 6.3], [-1.4 - o * 0.95, 10.1], [-1 - o, 12]];
    const [a, b] = [front(0), front(3.7)];
    const at = (s: number, f: [number, number][]) => f.map(([r, h]): V3 => [s, r, h]);
    const [p, q] = [at(X, a), at(E, b)];
    loft("matt", SILVER, p.slice(0, 3), q.slice(0, 3), true);
    loft("matt", SILVER, p.slice(3), q.slice(3), true);
    const mix = (u: V3, v: V3, t: number): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t - 0.05, u[2] + (v[2] - u[2]) * t];
    const step = fine ? 1 : 4;
    for (let k = 0; k <= 20; k += step) {
      post(mix(p[2], q[2], k / 20), mix(p[3], q[3], k / 20), 0.06, SILVER);
      // (pane by pane: the front twists as it turns)
      if (k < 20) face("glass", "", [mix(p[2], q[2], k / 20), mix(p[2], q[2], (k + step) / 20), mix(p[3], q[3], (k + step) / 20), mix(p[3], q[3], k / 20)]);
    }
    for (const [s, f, o] of [[X, a, -0.05], [E, b, 0.05]] as [number, [number, number][], number][]) {
      end(SILVER, s, [...f, [14.5, 12], [14.5, 4.4]]);
      // the glass turns the corner
      face("glass", "", [[s + o, f[2][0], 6.3], [s + o, 4.6, 6.3], [s + o, 3.2, 10.1], [s + o, f[3][0], 10.1]]);
    }
    wall(SILVER, [X, 14.5], [E, 14.5], 10, 12, 12, true);
    face("matt", ROOF, [p[4], q[4], [E, 14.5, 12], [X, 14.5, 12]]);
    for (const [s0, s1] of [[252, 256.5], [258, 270]]) box("matt", WHITE, s0, s1, 16, 18.6, 10, 11.6);
  }

  // ---- the extension: louvres and a concrete foot at its end, a deep terrace under a long roof, the end leaning in
  {
    const [E, G] = [281, last];
    /** how far the end has leant in at height h */
    const e = (h: number) => L - h * 1.1;
    const lip: [number, number][] = [[F + 0.4, T], [1.2, T + 0.1], [1, 5.6], [1.25, 5.6], [1.3, 5]];
    loft("matt", SILVER, lip.map(([r, h]): V3 => [E, r, h]), lip.map(([r, h]): V3 => [e(h), r, h]), true);
    wall(CONCRETE, [G, 1.6], [L, 1.6], -4, 1.5);
    face("matt", SILVER, [[G, 1.5, 1.5], [e(1.5), 1.5, 1.5], [e(T), 1.5, T], [G, 1.5, T]], [[0, 0.5], [4, 0.5], [4, 1.4], [0, 1.4]]);
    face("matt", DARK, [[G + 0.8, 1.45, 1.6], [e(1.6) - 3.4, 1.45, 1.6], [e(3.9) - 3.4, 1.45, 3.9], [G + 0.8, 1.45, 3.9]]);
    if (fine) for (let h = 1.75; h < 3.9; h += 0.24) face("matt", STEEL, [[G + 0.8, 1.42, h], [e(h) - 3.4, 1.42, h], [e(h) - 3.4, 1.3, h - 0.08], [G + 0.8, 1.3, h - 0.08]]);
    // the end, and the back
    face("matt", SILVER, [[L + 4.4, 1.6, -4], [L + 4.4, D, -4], [e(5.6), D, 5.6], [e(5.6), 1.05, 5.6]], [[0, -1.3], [3.5, -1.3], [3.5, 1.9], [0, 1.9]]);
    face("matt", DARK, [[e(1.6) + 0.06, 6, 1.6], [e(1.6) + 0.06, D - 1, 1.6], [e(3.9) + 0.06, D - 1, 3.9], [e(3.9) + 0.06, 8.5, 3.9]]);
    wall(SILVER, [E, D], [L, D], -4, 0);
    face("matt", SILVER, [[E, D, 0], [e(0), D, 0], [e(9.9), D, 9.9], [E, D, 9.9]], [[0, 0], [9, 0], [9, 3.3], [0, 3.3]]);
    face("rail", "", [[E, 1.1, 5.6], [e(5.6), 1.1, 5.6], [e(6.7), 1.1, 6.7], [E, 1.1, 6.7]]);
    face("rail", "", [[e(5.6), 1.1, 5.6], [e(5.6), D, 5.6], [e(6.7), D, 6.7], [e(6.7), 1.1, 6.7]]);
    // the rooms well back in the shade, and the roof
    for (const [a, b] of [[[E, 7], [325, 7]], [[325, 7], [325, D]]] as [[number, number], [number, number]][]) face("glass", "", [[...a, 5], [...b, 5], [...b, 8.1], [...a, 8.1]]);
    const [u, v] = [8.1, 9.9];
    face("matt", DARK, [[E, 0.7, u], [e(u) + 2.5, 0.7, u], [e(u) + 2.5, D, u], [E, D, u]]);
    face("matt", SILVER, [[E, 0.7, u], [e(u) + 2.5, 0.7, u], [e(v) + 2, 1.3, v], [E, 1.3, v]], [[0, 0], [8.5, 0], [8.5, 0.65], [0, 0.65]]);
    face("matt", SILVER, [[e(u) + 2.5, 0.7, u], [e(u) + 2.5, D, u], [e(v) + 2, D, v], [e(v) + 2, 1.3, v]], [[0, 0], [3.6, 0], [3.6, 0.65], [0, 0.65]]);
    face("matt", ROOF, [[E, 1.3, v], [e(v) + 2, 1.3, v], [e(v) + 2, D, v], [E, D, v]]);
  }

  // ---- in front of the doors, on the ground as it lies: concrete, the red strip between its white lines, the fast lane
  // (corners anticlockwise from above: facing down, they would shade themselves)
  const on = (s: number, r: number, h: number): V3 => [s, r, groundAt(...spielbergAt(s, r)) - level(s) + h];
  const lay = (part: SpielbergPart, colour: string, s0: number, s1: number, r0: number, r1: number, h: number) => {
    for (let s = s0; s < s1; s += 6) face(part, colour, [on(s, r1, h), on(s + 6, r1, h), on(s + 6, r0, h), on(s, r0, h)], part === "road" ? [[r1 / 12, s / 12], [r1 / 12, (s + 6) / 12], [r0 / 12, (s + 6) / 12], [r0 / 12, s / 12]] : undefined);
  };
  lay("road", "", -36, 30, F, -6.2, 0.05);
  lay("road", "", -36, 0, -6.2, -9.1, 0.05);
  for (const [r0, r1] of [[F, -2], [-2, -6.2]]) lay("matt", CONCRETE, 30, L, r0, r1, 0.05);
  for (const [r0, r1, colour] of [[-6.2, -6.4, WHITE], [-6.4, -8.9, RED], [-8.9, -9.1, WHITE]] as [number, number, string][]) lay("matt", colour, 0, 342, r0, r1, 0.055);
  lay("road", "", -36, 342, -9.1, -13.3, 0.05);
  flush(put);
}
