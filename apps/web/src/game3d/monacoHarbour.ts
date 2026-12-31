import * as THREE from "three";
import { groundAt } from "./geometry";

type P = [number, number];

/** the height map's own level for the sea off Monaco (m, in its datum: the start line of the raw data is 0) */
export const MONACO_SEA = -9.5;

/**
 * The road's height above the sea along the lap (m). The height map measures roofs, quay walls and the tunnel's hill
 * here, not the road: its harbour front climbs and falls by 11 m where the real one is all but flat. These are from
 * IGN's RGE ALTI ground model (Licence Ouverte 2.0), level through the tunnel, 42 m from the lowest to the highest,
 * and 1.5 m up so that the harbour front stands clear of the water.
 */
const ROAD: [number, number][] = [
  [0, 5.2], [40, 5.2], [80, 5.2], [120, 5.5], [160, 6.6], [200, 8], [240, 9.2], [280, 11.5], [320, 14.7], [360, 18.1], [400, 21.6], [440, 25.3], [480, 28.6], [520, 32.5], [560, 35.8], [600, 38.7], [640, 40.6], [680, 41], [720, 41.2], [760, 41.6], [800, 42.5], [840, 43.2], [880, 43.6], [920, 44.2], [960, 42.7], [1000, 39.9], [1040, 36.8], [1080, 33.8], [1120, 30.9], [1160, 28.1], [1200, 25.1], [1240, 22.3], [1280, 20.2], [1320, 17.4], [1360, 14.5], [1400, 11.4], [1440, 9.6], [1480, 9.2], [1520, 9.1], [1560, 9], [1600, 9], [1640, 9], [1680, 9], [1720, 8.9], [1760, 8.9], [1800, 8.9], [1840, 8.9], [1880, 8.9], [1920, 9], [1960, 8.9], [2000, 8.2], [2040, 6.6], [2080, 4.8], [2120, 3.8], [2160, 3.7], [2200, 3.8], [2240, 3.9], [2280, 3.9], [2320, 3.9], [2360, 3.8], [2400, 3.6], [2440, 3.2], [2480, 3.1], [2520, 3.1], [2560, 2.8], [2600, 2.7], [2640, 2.7], [2680, 2.7], [2720, 2.7], [2760, 2.8], [2800, 2.6], [2840, 2.6], [2880, 2.9], [2920, 3.5], [2960, 4.8], [3000, 6.3], [3040, 6.2], [3080, 5.6], [3120, 5.4], [3160, 5.2], [3200, 5.1], [3240, 5.1], [3280, 5.1], [3320, 5.2], [3327, 5.2],
];
export function monacoRoad(s: number): number {
  let k = 1;
  while (k < ROAD.length - 1 && ROAD[k][0] < s) k++;
  const [a, b] = [ROAD[k - 1], ROAD[k]];
  return MONACO_SEA + a[1] + ((b[1] - a[1]) * Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0]))));
}

export interface Quays {
  /** metres inland from the nearest quay edge (negative over the water), or Infinity away from them */
  inland(x: number, y: number): number;
  /** the stone wall along the water, and the promenade paved along its top */
  walls: () => THREE.BufferGeometry;
  deck: () => THREE.BufferGeometry;
}

/**
 * The harbour's quays: upright stone walls on the map's own waterline, wherever `built` says the shore is a quay and
 * not rocks. @param sea the level of the water
 */
export function quays(rings: number[][], sea: number, built: (x: number, y: number) => boolean): Quays {
  // the ring's edges, each with its way inland (out of the water)
  const edges: { a: P; b: P; nx: number; ny: number; len: number }[] = [];
  for (const ring of rings) {
    const pts: P[] = [];
    for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], ring[i + 1]]);
    if (pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    const area = pts.reduce((s, p, i) => s + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0);
    const way = area > 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
      const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) continue;
      if (!built((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
      // the water is on the left of an anticlockwise ring: inland is to the right
      const [nx, ny] = [((b[1] - a[1]) / len) * way, (-(b[0] - a[0]) / len) * way];
      edges.push({ a, b, nx, ny, len });
    }
  }
  const cells = new Map<string, number[]>();
  const CELL = 20;
  edges.forEach((e, i) => {
    for (let gx = Math.floor((Math.min(e.a[0], e.b[0]) - 16) / CELL); gx <= Math.floor((Math.max(e.a[0], e.b[0]) + 16) / CELL); gx++)
      for (let gy = Math.floor((Math.min(e.a[1], e.b[1]) - 16) / CELL); gy <= Math.floor((Math.max(e.a[1], e.b[1]) + 16) / CELL); gy++) {
        const l = cells.get(`${gx},${gy}`);
        if (l) l.push(i);
        else cells.set(`${gx},${gy}`, [i]);
      }
  });
  const inland = (x: number, y: number) => {
    let best = 16;
    let d = Infinity;
    for (const i of cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []) {
      const e = edges[i];
      const u = Math.max(0, Math.min(1, ((x - e.a[0]) * (e.b[0] - e.a[0]) + (y - e.a[1]) * (e.b[1] - e.a[1])) / (e.len * e.len)));
      const [ex, ey] = [x - e.a[0] - (e.b[0] - e.a[0]) * u, y - e.a[1] - (e.b[1] - e.a[1]) * u];
      const dist = Math.hypot(ex, ey);
      const over = ex * e.nx + ey * e.ny;
      // at a corner two edges are equally near: the one it lies more squarely beside decides the side
      if (dist < best - 1e-6 || (dist < best + 1e-6 && Math.abs(over) > Math.abs(d))) {
        best = Math.min(best, dist);
        d = over >= 0 ? dist : -dist;
      }
    }
    return d;
  };
  /** the edges cut to 4 m, so wall and deck follow the ground's level */
  const pieces = () =>
    edges.flatMap((e) => {
      const n = Math.max(1, Math.ceil(e.len / 4));
      const p = (k: number): P => [e.a[0] + ((e.b[0] - e.a[0]) * k) / n, e.a[1] + ((e.b[1] - e.a[1]) * k) / n];
      return Array.from({ length: n }, (_, k) => ({ a: p(k), b: p(k + 1), e }));
    });
  const geometry = (pos: number[], uv: number[], col?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    if (col) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  };
  const top = ([x, y]: P) => Math.max(sea + 1.2, groundAt(x, y));
  return {
    inland,
    walls() {
      const pos: number[] = [];
      const uv: number[] = [];
      const col: number[] = [];
      for (const { a, b, e } of pieces()) {
        const ua = Math.hypot(a[0] - e.a[0], a[1] - e.a[1]);
        const ub = Math.hypot(b[0] - e.a[0], b[1] - e.a[1]);
        // dark and weedy at the waterline, dry pale stone above, a lighter coping along the top
        const bands = (t: number): [number, number][] => [[sea - 3, 0.3], [sea + 0.35, 0.34], [sea + 0.6, 0.85], [t - 0.35, 1], [t - 0.34, 1.25], [t, 1.25]];
        const [ba, bb] = [bands(top(a)), bands(top(b))];
        for (let k = 0; k < ba.length - 1; k++) {
          const v = [[a, ba[k], ua], [b, bb[k], ub], [b, bb[k + 1], ub], [a, ba[k], ua], [b, bb[k + 1], ub], [a, ba[k + 1], ua]] as [P, [number, number], number][];
          // the coping stands 12 cm proud of the wall
          const proud = k >= 3 ? 0.12 : 0;
          for (const [p, [h, c], u] of v) {
            pos.push(p[0] - e.nx * proud, h, -(p[1] - e.ny * proud));
            uv.push(u, h - sea);
            col.push(c, c, c * 0.96);
          }
        }
      }
      return geometry(pos, uv, col);
    },
    deck() {
      const pos: number[] = [];
      const uv: number[] = [];
      const reach = [-0.12, 3, 6, 9, 12];
      for (const { a, b, e } of pieces()) {
        const at = (p: P, d: number): [number, number, number] => {
          const [x, y] = [p[0] + e.nx * d, p[1] + e.ny * d];
          return [x, d <= 0 ? top(p) : Math.max(sea + 1.2, groundAt(x, y)) - 0.02, -y];
        };
        for (let k = 0; k < reach.length - 1; k++) {
          // not where the land is narrower than the deck (a mole: its other side has its own)
          const mid = inland((a[0] + b[0]) / 2 + e.nx * reach[k + 1], (a[1] + b[1]) / 2 + e.ny * reach[k + 1]);
          if (mid < 0) break;
          const q = [at(a, reach[k]), at(b, reach[k]), at(b, reach[k + 1]), at(a, reach[k + 1])];
          const up = (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) < 0;
          for (const i of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
            pos.push(...q[i]);
            uv.push(q[i][0], -q[i][2]);
          }
        }
      }
      return geometry(pos, uv);
    },
  };
}

/** The pit building's materials by part. */
export type PitPart = "white" | "dark" | "glass" | "room" | "rail" | "steel" | "light" | "band" | "floor";

/**
 * A pit building (Monaco's, between the start straight and the harbour, and the other circuits' on their mapped
 * footprints): a row of garages open to the pit lane, two floors of
 * glazed terraces over them and a flat roof reaching out over the lot. Built bay by bay along the straight.
 * @param at a place beside the straight: metres along the lap from the line (may be negative), metres out from the track's edge
 * @param put takes each box as it is made
 */
export function pitBuilding(at: (s: number, out: number) => P, from: number, to: number, front: number, depth: number, put: (part: PitPart, g: THREE.BufferGeometry) => void): void {
  const BAY = 6;
  const count = Math.round((to - from) / BAY);
  for (let n = 0; n < count; n++) {
    const s = from + (n + 0.5) * BAY;
    const [x0, y0] = at(s, front);
    const [bx, by] = at(s, front + 1);
    const [fx, fy] = [bx - x0, by - y0];
    const angle = Math.atan2(fx, -fy);
    const [tx, ty] = [Math.cos(angle), Math.sin(angle)];
    const base = groundAt(x0, y0);
    const W = BAY + 0.15;
    /** centred t along the bay and from f0 to f1 back, h0 to h1 up */
    const box = (part: PitPart, t: number, len: number, f0: number, f1: number, h0: number, h1: number) => {
      const g = new THREE.BoxGeometry(len, h1 - h0, f1 - f0);
      if (part === "room") {
        // two of the eight windows of roomTextures, on one of its upper floors
        const uv = g.getAttribute("uv") as THREE.BufferAttribute;
        const [col, row] = [(n * 3 + Math.round(h0)) % 4, 1 + ((n * 5 + Math.round(h0 / 3.7)) % 3)];
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / 4, (row + uv.getY(i)) / 4);
      }
      g.rotateY(angle);
      const f = (f0 + f1) / 2;
      g.translate(x0 + tx * t + fx * f, base + (h0 + h1) / 2, -(y0 + ty * t + fy * f));
      put(part, g);
    };
    // the garage: a pale floor, lit ceiling, side walls between the bays, a back wall with a dark cabinet along it
    box("floor", 0, W, 0, depth, -4, 0.06);
    box("white", -BAY / 2, 0.3, 0, depth, 0, 3.7);
    box("white", 0, W, depth - 0.3, depth, 0, 11.2);
    box("dark", 0, BAY - 1.2, depth - 1.1, depth - 0.35, 0.06, 1.1);
    box("light", -1.4, 0.35, 1, depth - 1.5, 3.55, 3.62);
    box("light", 1.4, 0.35, 1, depth - 1.5, 3.55, 3.62);
    // the back, on the harbour: a door in every bay, a strip of windows on each floor between the slabs
    box("dark", -1.2, 1.3, depth, depth + 0.04, 0, 2.3);
    box("glass", 1.1, 2.2, depth, depth + 0.04, 1.1, 2.6);
    for (const h of [4.6, 8.3]) {
      box("room", 0, BAY - 0.9, depth, depth + 0.04, h, h + 1.9);
      box("steel", 0, 0.1, depth + 0.02, depth + 0.1, h, h + 1.9);
    }
    for (const h of [3.7, 7.4]) box("white", 0, W, depth, depth + 0.35, h, h + 0.35);
    box("steel", BAY / 2, 0.14, depth, depth + 0.14, 0, 11.2);
    // the header over the doors, with its band of colour
    box("white", 0, W, -0.25, 0.3, 3.1, 4.1);
    box("band", 0, W, -0.3, -0.25, 3.35, 3.85);
    for (const floor of [0, 1]) {
      const h = 3.7 + floor * 3.7;
      // the terrace: its slab, a glass balustrade under a steel rail, the glazed rooms set back behind it
      box("white", 0, W, -1.2, depth, h, h + 0.4);
      box("rail", 0, W, -1.15, -1.1, h + 0.4, h + 1.35);
      box("steel", 0, W, -1.18, -1.08, h + 1.35, h + 1.42);
      box("room", 0, W, 1.4, 1.5, h + 0.4, h + 3.7);
      for (const t of [-BAY / 2, 0]) box("white", t, 0.14, 1.32, 1.42, h + 0.4, h + 3.7);
      box("steel", -BAY / 2, 0.16, -1, -0.84, h + 0.4, h + 3.7);
    }
    box("white", 0, W, -2.4, depth + 0.3, 11.1, 11.45);
    box("dark", 0, W, -2.45, -2.4, 11.1, 11.45);
    if (n % 3 === 0) box("steel", 1, 2.4, 4, 6, 11.45, 12.6);
    // the end walls
    if (n === 0) box("white", -BAY / 2 - 0.1, 0.25, 0, depth, 0, 11.2);
    if (n === count - 1) box("white", BAY / 2 + 0.1, 0.25, 0, depth, 0, 11.2);
  }
}

/**
 * Where a pit building stands on a mapped footprint (x, y pairs): its long side by the pit lane is the front. Null when
 * the footprint isn't one: too short, too square, or no pit lane along it.
 * @param lanes the pit lanes' centre lines (x, y pairs)
 * @param gap how far from the front one may run (m)
 */
export function pitFront(flat: number[], lanes: number[][], gap = 30): { length: number; depth: number; at: (s: number, out: number) => P } | null {
  const n = flat.length / 2;
  const pt = (i: number): P => [flat[2 * (i % n)], flat[2 * (i % n) + 1]];
  let [ux, uy, longest] = [1, 0, 0];
  for (let i = 0; i < n; i++) {
    const [a, b] = [pt(i), pt(i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > longest) [ux, uy, longest] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, len];
  }
  // the footprint in its own axes: u along it, v across
  const own = (x: number, y: number): P => [x * ux + y * uy, -x * uy + y * ux];
  const ring = Array.from({ length: n }, (_, i) => own(...pt(i)));
  const [u0, u1] = [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0]))];
  const length = u1 - u0;
  /** where the footprint begins and ends across it, u along */
  const across = (u: number): P | null => {
    const v = ring.flatMap((a, i) => {
      const b = ring[(i + 1) % n];
      return a[0] <= u !== b[0] <= u ? [a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0])] : [];
    });
    return v.length ? [Math.min(...v), Math.max(...v)] : null;
  };
  const cuts: P[] = [];
  for (let u = u0 + 3; u < u1; u += 6) cuts.push(across(u) ?? cuts[cuts.length - 1] ?? [0, 0]);
  const median = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];
  const depth = median(cuts.map(([a, b]) => b - a));
  if (length < 80 || depth < 10 || depth > 45 || length < depth * 3) return null;
  const [v0, v1] = [median(cuts.map((c) => c[0])), median(cuts.map((c) => c[1]))];
  // the lane has to run along most of one side, close to it
  const beside = [0, 0];
  for (const lane of lanes)
    for (let i = 0; i + 3 < lane.length; i += 2) {
      const [a, b] = [own(lane[i], lane[i + 1]), own(lane[i + 2], lane[i + 3])];
      const run = Math.min(u1, Math.max(a[0], b[0])) - Math.max(u0, Math.min(a[0], b[0]));
      const v = (a[1] + b[1]) / 2;
      if (run <= 0) continue;
      if (v < v0 && v > v0 - gap) beside[0] += run;
      if (v > v1 && v < v1 + gap) beside[1] += run;
    }
  const side = beside[0] >= beside[1] ? 0 : 1;
  if (beside[side] < length * 0.5) return null;
  const front = side ? v1 : v0;
  return {
    length,
    depth,
    at: (s, out) => {
      const cut = cuts[Math.min(cuts.length - 1, Math.max(0, Math.floor(s / 6)))][side];
      // small steps in the drawing are smoothed out, a real bend in the building is followed
      const v = (Math.abs(cut - front) < 2.5 ? front : cut) + (side ? -out : out);
      return [(u0 + s) * ux - v * uy, (u0 + s) * uy + v * ux];
    },
  };
}
