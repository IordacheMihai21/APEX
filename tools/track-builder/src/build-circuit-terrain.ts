/**
 * The ground under a whole circuit, for the 3D lap: real elevation (./elevation.ts) on a 5 m grid over the circuit's
 * scenery box and 500 m beyond it.
 *
 * Satellite heights are of the surface (roofs and treetops) and a few metres noisy, so:
 * - the ground is sampled on a 20 m grid, each point taking the lower quarter of its 5 x 5 neighbourhood, and the 5 m
 *   grid is interpolated from that;
 * - the road follows the lap's height profile, smoothed round the lap (Gaussian, sigma 18 m), each point the lowest of
 *   a few samples within 15 m;
 * - the ground across the track is laid flat at the profile's height out to FLAT_IN from the centre line, blending
 *   back to the real terrain by FLAT_TO.
 *
 * Output:
 * - apps/web/src/game/circuit3d/<id>.bin: Int16 heights relative to the start line, row by row from the south-west
 *   (x east, y north, track metres), in the unit declared by the JSON (1 cm or more for mountain circuits);
 * - <id>.json: the grid (x0, y0, step, nx, ny, unit) and the road's height at every centre-line point.
 * The fictional Kestrel test circuit has a flat grid because it has no geographic source.
 * Usage: npm run build:circuit-terrain -- spa
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GameTrack } from "@apex/engine";
import { elevation } from "./elevation";
import { circuitFrame, loadFeatures } from "./import-geojson";
import { lidar } from "./lidar";
import { REAL_CIRCUITS } from "./real-circuits";

const STEP = 5;
const COARSE = 20;
const MARGIN = 500;
const FLAT_IN = 24;
const FLAT_TO = 75;
/** how steep the ground beside the track may rise or fall from the road (per metre beyond FLAT_IN); null leaves it */
const SIDE_SLOPE: Record<string, number | null> = { spa: 0.22, monaco: null };
const SIDE_SLOPE_DEFAULT = 0.35;
/** the steepest the road gets (rise per metre); real climbs above 10%: Spa's Raidillon, Monaco's Beau Rivage; Monza and Yas Marina are all but flat (the park's treetops and the hotel shook their profiles) */
const MAX_GRADE: Record<string, number> = { spa: 0.15, monaco: 0.14, monza: 0.03, "yas-marina": 0.02 };

/**
 * Where the surface heights wobble under the trees (a forest circuit), the road is made to climb or fall steadily
 * between its real high and low points (lap metres from the start line, each found as the profile's own extreme within
 * 300 m of the given place), then lightly smoothed; `keep` stretches keep their own short-scale shape (Eau Rouge).
 * Spa: a crest after the line before La Source, the Eau Rouge dip about 1.0 km, the top at Les Combes about 2.4 km, the bottom at Stavelot about 5.2 km
 * (about 102 m between them; see docs/DATA_SOURCES.md).
 */
interface Shape {
  /** turning points in order round the lap: [lap metres, "low" | "high"] */
  turns: [number, "low" | "high"][];
  /** stretches (lap metres) left as measured */
  keep: [number, number][];
}
const SHAPES: Record<string, Shape> = {
  spa: { turns: [[250, "high"], [1000, "low"], [2450, "high"], [5150, "low"]], keep: [[700, 1500]] },
};

/** No stretch steeper than `max` (rise per metre): an over-steep step is shared out between its neighbours, round the lap. */
export function capGradient(profile: number[], step: number, max: number): void {
  const N = profile.length;
  const lim = max * step;
  for (let pass = 0; pass < 400; pass++) {
    let moved = false;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const d = profile[j] - profile[i];
      if (Math.abs(d) <= lim) continue;
      const fix = (Math.abs(d) - lim) / 2;
      profile[i] += Math.sign(d) * fix;
      profile[j] -= Math.sign(d) * fix;
      moved = true;
    }
    if (!moved) break;
  }
}

/** Pool-adjacent-violators: the closest non-decreasing sequence (least squares) */
function isotonic(v: number[]): number[] {
  const blocks: { sum: number; n: number }[] = [];
  for (const x of v) {
    blocks.push({ sum: x, n: 1 });
    while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].n > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n) {
      const b = blocks.pop()!;
      blocks[blocks.length - 1].sum += b.sum;
      blocks[blocks.length - 1].n += b.n;
    }
  }
  return blocks.flatMap((b) => Array(b.n).fill(b.sum / b.n));
}

export function reshape(profile: number[], step: number, shape: Shape): void {
  const N = profile.length;
  const at = (m: number) => ((Math.round(m / step) % N) + N) % N;
  // the real extremes, near where they're expected
  const idx = shape.turns.map(([m, kind]) => {
    let best = at(m);
    for (let k = at(m - 300); k !== at(m + 300); k = (k + 1) % N) if (kind === "low" ? profile[k] < profile[best] : profile[k] > profile[best]) best = k;
    return { i: best, kind };
  });
  const kept = (i: number) => shape.keep.some(([a, b]) => i * step >= a && i * step <= b);
  const orig = profile.slice();
  // between each turning point and the next (round the lap), monotone towards it
  for (let t = 0; t < idx.length; t++) {
    const a = idx[t];
    const b = idx[(t + 1) % idx.length];
    const len = (b.i - a.i + N) % N;
    const seg = Array.from({ length: len + 1 }, (_, k) => orig[(a.i + k) % N]);
    const up = b.kind === "high";
    const fit = up ? isotonic(seg) : isotonic(seg.map((x) => -x)).map((x) => -x);
    for (let k = 0; k <= len; k++) {
      const i = (a.i + k) % N;
      if (!kept(i)) profile[i] = fit[k];
    }
  }
  // smoothing (sigma 90 m) outside the kept stretches, blending into them: a long climb, not a cliff in the data
  const s = 90 / step;
  const w = Math.ceil(3 * s);
  const flat = profile.slice();
  for (let i = 0; i < N; i++) {
    if (kept(i)) continue;
    let sum = 0;
    let wt = 0;
    for (let k = -w; k <= w; k++) {
      const g = Math.exp(-(k * k) / (2 * s * s));
      sum += g * flat[(i + k + N) % N];
      wt += g;
    }
    profile[i] = sum / wt;
  }
}

const root = resolve(import.meta.dirname, "../../..");
const outDir = resolve(root, "apps/web/src/game/circuit3d");
mkdirSync(outDir, { recursive: true });
const features = loadFeatures(resolve(root, "data/raw/bacinger/f1-circuits.geojson"));

const ids = process.argv.slice(2);
if (!ids.length) throw new Error("usage: build:circuit-terrain -- <track id> [...]");

for (const id of ids) {
  const track: GameTrack = JSON.parse(readFileSync(resolve(root, `data/tracks/${id}.v1.json`), "utf8"));
  if (id === "kestrel") {
    // The fictional test circuit has no geographic elevation or OSM scenery.
    const xs = track.centerline.map(([x]) => x);
    const ys = track.centerline.map(([, y]) => y);
    const x0 = Math.floor((Math.min(...xs) - MARGIN) / COARSE) * COARSE;
    const y0 = Math.floor((Math.min(...ys) - MARGIN) / COARSE) * COARSE;
    const x1 = Math.ceil((Math.max(...xs) + MARGIN) / COARSE) * COARSE;
    const y1 = Math.ceil((Math.max(...ys) + MARGIN) / COARSE) * COARSE;
    const nx = Math.round((x1 - x0) / STEP) + 1;
    const ny = Math.round((y1 - y0) / STEP) + 1;
    writeFileSync(resolve(outDir, `${id}.bin`), Buffer.from(new Int16Array(nx * ny).buffer));
    writeFileSync(resolve(outDir, `${id}.json`), JSON.stringify({ x0, y0, step: STEP, nx, ny, unit: 0.01, road: track.centerline.map(() => 0) }));
    console.log(`${id}: ${nx} x ${ny} at ${STEP} m, flat fictional terrain`);
    continue;
  }
  const rc = REAL_CIRCUITS.find((r) => r.id === id);
  if (!rc) throw new Error(`no real circuit ${id}`);
  const frame = circuitFrame(features.get(rc.sourceId)!, rc);
  const ll = (x: number, y: number) => frame.toLonLat(x, y);
  const scenery = JSON.parse(readFileSync(resolve(root, `data/scenery/${id}.json`), "utf8")) as { box: [number, number, number, number] };
  const cl = track.centerline;
  const N = cl.length;
  const step = track.lengthMeters / N;

  // Measured by laser: the road's own height and its lean (rise per metre to the left: banked corners, camber), and the
  // ground beside it as it is; the game joins the two within a few metres of the asphalt
  const [gx0, gy0, gx1, gy1] = [scenery.box[0] - MARGIN, scenery.box[1] - MARGIN, scenery.box[2] + MARGIN + COARSE, scenery.box[3] + MARGIN + COARSE];
  const rim = [ll(gx0, gy0), ll(gx1, gy0), ll(gx0, gy1), ll(gx1, gy1)];
  const measured = await lidar(id, [Math.min(...rim.map((p) => p[0])), Math.min(...rim.map((p) => p[1])), Math.max(...rim.map((p) => p[0])), Math.max(...rim.map((p) => p[1]))]);
  if (measured) {
    const z = async (x: number, y: number) => await measured.at(...ll(x, y));
    const ACROSS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
    const own = await Promise.all(cl.map(async ([x, y], i) => {
      const [a, b] = [cl[(i - 2 + N) % N], cl[(i + 2) % N]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [lx, ly] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      const hs = await Promise.all(ACROSS.map((d) => z(x + lx * d, y + ly * d)));
      return { h: hs.reduce((p, q) => p + q, 0) / hs.length, bank: measured.fine ? hs.reduce((p, q, k) => p + q * ACROSS[k], 0) / ACROSS.reduce((p, q) => p + q * q, 0) : 0, bow: measured.fine ? hs.reduce((p, q, k) => p + q * (ACROSS[k] ** 2 - 10), 0) / ACROSS.reduce((p, q) => p + (q * q - 10) ** 2, 0) : 0 };
    }));
    const even = (v: number[], metres: number) => {
      const s = metres / step;
      const g = Array.from({ length: 2 * Math.ceil(3 * s) + 1 }, (_, k) => Math.exp(-((k - Math.ceil(3 * s)) ** 2) / (2 * s * s)));
      const sum = g.reduce((p, q) => p + q, 0);
      return v.map((_, i) => g.reduce((p, q, k) => p + q * v[(i + k - Math.ceil(3 * s) + N) % N], 0) / sum);
    };
    const road = even(own.map((o) => o.h), measured.fine ? 8 : 25);
    const bank = even(own.map((o) => o.bank), 8);
    // a corner built as a bowl (Hugenholtz); elsewhere the road is as good as flat across, and what is measured is noise
    const curve = even(own.map((o) => o.bow), 8).map((b) => Math.round(b * 1e4));
    const deep = curve.indexOf(Math.max(...curve));
    let [from, to] = [deep, deep];
    while (curve[from - 1] > 0) from--;
    while (curve[to + 1] > 0) to++;
    const bow = curve[deep] > 60 ? { bow: { from, q: curve.slice(from, to + 1) } } : {};
    capGradient(road, step, MAX_GRADE[id] ?? 0.14);
    const x0 = Math.floor((scenery.box[0] - MARGIN) / COARSE) * COARSE;
    const y0 = Math.floor((scenery.box[1] - MARGIN) / COARSE) * COARSE;
    const nx = (Math.ceil((scenery.box[2] + MARGIN - x0) / COARSE) * COARSE) / STEP + 1;
    const ny = (Math.ceil((scenery.box[3] + MARGIN - y0) / COARSE) * COARSE) / STEP + 1;
    // each grid point the mean of its own 5 m square
    const SUB = [-1.7, 0, 1.7];
    const grid: number[] = [];
    for (let j = 0; j < ny; j++)
      grid.push(...(await Promise.all(Array.from({ length: nx }, async (_, i) => {
        const hs = await Promise.all(SUB.flatMap((a) => SUB.map((b) => z(x0 + i * STEP + a, y0 + j * STEP + b))));
        return hs.reduce((p, q) => p + q, 0) / 9 - road[0];
      }))));
    const [lo, hi] = grid.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
    const cm = Math.max(1, Math.ceil((Math.max(-lo, hi) * 100) / 32767));
    writeFileSync(resolve(outDir, `${id}.bin`), Buffer.from(Int16Array.from(grid, (v) => Math.round((v * 100) / cm)).buffer));
    writeFileSync(
      resolve(outDir, `${id}.json`),
      JSON.stringify({ x0, y0, step: STEP, nx, ny, unit: cm / 100, road: road.map((h) => Math.round(((h - road[0]) * 100) / cm)), bank: bank.map((b) => Math.round(b * 1000)), ...bow }),
    );
    const steep = track.corners.map((c) => [c.name, Math.round((Math.atan(Math.abs(bank[Math.round(c.apexDistance / step) % N])) * 180) / Math.PI)] as const);
    console.log(`${id}: ${nx} x ${ny} at ${STEP} m, by laser: ground ${lo.toFixed(0)} to +${hi.toFixed(0)} m, road ${(Math.min(...road) - road[0]).toFixed(1)} to +${(Math.max(...road) - road[0]).toFixed(1)} m; lean at the corners ${steep.map(([n, d]) => `${n} ${d}°`).join(", ")}`);
    continue;
  }

  // the lap's height profile
  const around = [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15], [10, 10], [-10, 10], [10, -10], [-10, -10]];
  const raw = await Promise.all(cl.map(async ([x, y]) => Math.min(...(await Promise.all(around.map(([a, b]) => elevation(...ll(x + a, y + b))))))));
  // smoothed over 60 m (the surface heights carry roofs and treetops, which rocked the road up and down every 100 m on
  // circuits that are really flat); a circuit with a shape of its own takes it after (Spa)
  const sigma = (SHAPES[id] ? 18 : 60) / step;
  const w = Math.ceil(3 * sigma);
  const kernel = Array.from({ length: 2 * w + 1 }, (_, k) => Math.exp(-((k - w) ** 2) / (2 * sigma * sigma)));
  const ksum = kernel.reduce((a, b) => a + b, 0);
  const profile = raw.map((_, i) => kernel.reduce((a, kv, k) => a + kv * raw[(i + k - w + N) % N], 0) / ksum);
  const shape = SHAPES[id];
  if (shape) reshape(profile, step, shape);
  capGradient(profile, step, MAX_GRADE[id] ?? 0.1);
  const zero = profile[0];

  // the grid
  const [bx0, by0, bx1, by1] = scenery.box;
  const x0 = Math.floor((bx0 - MARGIN) / COARSE) * COARSE;
  const y0 = Math.floor((by0 - MARGIN) / COARSE) * COARSE;
  const cnx = Math.ceil((bx1 + MARGIN - x0) / COARSE) + 1;
  const cny = Math.ceil((by1 + MARGIN - y0) / COARSE) + 1;
  const coarse = new Float32Array(cnx * cny);
  for (let j = 0; j < cny; j++) {
    const row = await Promise.all(Array.from({ length: cnx }, (_, i) => elevation(...ll(x0 + i * COARSE, y0 + j * COARSE))));
    coarse.set(row, j * cnx);
  }
  const soft = coarse.map((_, k) => {
    const i = k % cnx;
    const j = Math.floor(k / cnx);
    const v: number[] = [];
    for (let b = -2; b <= 2; b++)
      for (let a = -2; a <= 2; a++) {
        const ii = i + a;
        const jj = j + b;
        if (ii >= 0 && jj >= 0 && ii < cnx && jj < cny) v.push(coarse[jj * cnx + ii]);
      }
    v.sort((p, q) => p - q);
    return v[Math.floor(v.length / 4)];
  });
  // Under a forest the surface heights are the treetops: the ground beside the track rose like a valley's sides. Within
  // reach of the track the ground may climb or fall from the road by at most SIDE_SLOPE per metre beyond FLAT_IN (real
  // banks and hillsides keep their shape, a wall of treetops doesn't)
  const side = id in SIDE_SLOPE ? SIDE_SLOPE[id] : SIDE_SLOPE_DEFAULT;
  if (side !== null) {
    const sub = Array.from({ length: Math.ceil(N / 4) }, (_, k) => k * 4);
    for (let j = 0; j < cny; j++)
      for (let i = 0; i < cnx; i++) {
        const x = x0 + i * COARSE;
        const y = y0 + j * COARSE;
        let best = 0;
        let bd = Infinity;
        for (const k of sub) {
          const d = (cl[k][0] - x) ** 2 + (cl[k][1] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        const reach = side * Math.max(0, Math.sqrt(bd) - FLAT_IN);
        const k = j * cnx + i;
        soft[k] = Math.min(profile[best] + reach, Math.max(profile[best] - reach, soft[k]));
      }
  }
  const softAt = (x: number, y: number) => {
    const fx = Math.min(cnx - 1.001, Math.max(0, (x - x0) / COARSE));
    const fy = Math.min(cny - 1.001, Math.max(0, (y - y0) / COARSE));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const h = (a: number, b: number) => soft[b * cnx + a];
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };

  // the centre line in 25 m cells, for the nearest point of the track
  const CELL = 25;
  const cells = new Map<string, number[]>();
  cl.forEach(([x, y], i) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    cells.set(key, [...(cells.get(key) ?? []), i]);
  });
  const nearest = (x: number, y: number): [number, number] => {
    let best = -1;
    let bd = Infinity;
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    for (let a = -4; a <= 4; a++)
      for (let b = -4; b <= 4; b++)
        for (const i of cells.get(`${gx + a},${gy + b}`) ?? []) {
          const d = (cl[i][0] - x) ** 2 + (cl[i][1] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
    return [best, Math.sqrt(bd)];
  };

  const nx = Math.round(((cnx - 1) * COARSE) / STEP) + 1;
  const ny = Math.round(((cny - 1) * COARSE) / STEP) + 1;
  const centimetres = new Int32Array(nx * ny);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * STEP;
      const y = y0 + j * STEP;
      const g = softAt(x, y);
      const [ni, d] = nearest(x, y);
      const t = ni < 0 ? 0 : Math.min(1, Math.max(0, (FLAT_TO - d) / (FLAT_TO - FLAT_IN)));
      const blend = t * t * (3 - 2 * t);
      const h = g * (1 - blend) + (ni < 0 ? g : profile[ni]) * blend;
      const v = Math.round((h - zero) * 100);
      centimetres[j * nx + i] = v;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  // Int16 centimetres can only hold ±327 m. Keep centimetres where possible and
  // use a coarser unit for mountain circuits, so distant hills cannot wrap below the ground.
  const cmPerUnit = Math.max(1, Math.ceil(Math.max(Math.abs(lo), Math.abs(hi)) / 32767));
  const out = Int16Array.from(centimetres, (v) => Math.round(v / cmPerUnit));
  writeFileSync(resolve(outDir, `${id}.bin`), Buffer.from(out.buffer));
  writeFileSync(
    resolve(outDir, `${id}.json`),
    JSON.stringify({ x0, y0, step: STEP, nx, ny, unit: cmPerUnit / 100, road: profile.map((p) => Math.round(((p - zero) * 100) / cmPerUnit)) }),
  );
  const pl = Math.min(...profile) - zero;
  const ph = Math.max(...profile) - zero;
  console.log(`${id}: ${nx} x ${ny} at ${STEP} m, ground ${(lo / 100).toFixed(0)} to +${(hi / 100).toFixed(0)} m, road ${pl.toFixed(1)} to +${ph.toFixed(1)} m from the start line`);
}
