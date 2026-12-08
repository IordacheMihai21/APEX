/**
 * The garage's 2009 car: "Brawn GP" by chwashere123, CC BY 4.0
 * (https://sketchfab.com/3d-models/fe961100dcd140fb8d8e7545cbb10bd4). No team names or logos reach the game.
 *
 * The source (an OBJ through Sketchfab) has one flat colour per material and its sponsor lettering modelled into the
 * bodywork: letters in their own colours, lying in (or filling holes cut in) the panels around them. So:
 * - the lettering is absorbed: each small piece lying flat on a bigger surface takes that surface's material (the red
 *   names on white sidepods turn white, the white names on the tyres turn black);
 * - the colours become the game's: the white "paint" (the player's main colour), the fluorescent yellow "paint2",
 *   the blacks and greys "carbon", the light greys "metal";
 * - the wheels: the four drums about the hubs (found from the tyres' dark grey); in each, "tyre" beyond 74 % of the
 *   radius, "rim" inside.
 *
 * Scaled to the real car's 4.70 m length and narrowed to the rules' 1.80 m overall width. Frame as car-f1.glb: metres,
 * Y up, nose towards -Z, the middle of the wheelbase at the origin, the ground at y = 0, wheels wheel-FL/FR/RL/RR about
 * their hubs (+x is the car's right). Root extras: cockpit cameras and the helmet's place.
 *
 * Input (not in git): marketing/models/era/dl/brawn/brawn.glb. Outputs: apps/web/src/game3d/car-2009.glb, -lite.glb.
 * Usage: npm run build:car-2009
 */
import { resolve } from "node:path";
import { statSync } from "node:fs";
import { bakeOcclusion } from "./bake-occlusion";
import { Document, type Material, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "../../..");
const SRC = resolve(root, "marketing/models/era/dl/brawn/brawn.glb");
const OUT = resolve(root, "apps/web/src/game3d");
const LENGTH = 4.7;
const WIDTH_MAX = 1.8;
const BAKED = ["paint", "paint2", "carbon", "metal"];
const BUDGET = {
  full: { paint: 70_000, paint2: 20_000, carbon: 80_000, metal: 20_000, rim: 8_000, tyre: 3_000, other: 4_000 },
  lite: { paint: 28_000, paint2: 8_000, carbon: 24_000, metal: 5_000, rim: 2_000, tyre: 1_000, other: 1_000 },
};
/** the source's colours (its material names start r_g_b) to the game's materials */
const COLOUR: [string, string][] = [
  ["0.90,0.90,0.90", "paint"],
  ["0.92,0.92,0.92", "paint"],
  ["0.91,0.81,0.81", "paint"],
  ["0.98,1.00,0.46", "paint2"],
  ["0.70,0.70,0.70", "metal"],
  ["0.73,0.74,0.75", "metal"],
  ["0.14,0.69,0.65", "tyre"],
];
const matOf = (key: string) => COLOUR.find(([k]) => k === key)?.[1] ?? "carbon";
/** the colours of the lettering (the reds, the black, the small badges): only these get absorbed */
const LETTERING = new Set(["0.00,0.00,0.00", "1.00,0.00,0.00", "0.83,0.02,0.02", "0.87,0.10,0.13", "1.00,0.24,0.19", "0.92,0.92,0.92",
  "0.91,0.81,0.81", "0.28,0.55,0.16", "0.37,0.65,0.24", "0.97,0.53,0.00", "0.49,0.09,0.56", "0.40,0.40,0.40", "0.50,0.50,0.50", "0.14,0.69,0.65", "0.90,0.90,0.90"]);

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const src = await io.read(SRC);

// ---- every triangle in the source's frame (x back, y up, z across), with its colour
const P: number[] = [];
const T: { v: [number, number, number]; key: string }[] = [];
for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const key = prim.getMaterial()!.getName().split("_").slice(0, 3).map((x) => (+x).toFixed(2)).join(",");
    const pa = prim.getAttribute("POSITION")!;
    const base = P.length / 3;
    const v = [0, 0, 0];
    for (let i = 0; i < pa.getCount(); i++) {
      pa.getElement(i, v);
      for (let k = 0; k < 3; k++) P.push(m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]);
    }
    const ix = prim.getIndices()!;
    for (let i = 0; i < ix.getCount(); i += 3) T.push({ v: [base + ix.getScalar(i), base + ix.getScalar(i + 1), base + ix.getScalar(i + 2)], key });
  }
}

// ---- into the game frame: scaled to the length, narrowed to the width, the wheelbase's middle at the origin
let [x0, x1, y0, z0, z1] = [Infinity, -Infinity, Infinity, Infinity, -Infinity];
for (let i = 0; i < P.length; i += 3) {
  x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]);
  y0 = Math.min(y0, P[i + 1]);
  z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]);
}
const S = LENGTH / (x1 - x0);
const WIDTH = Math.min(1, WIDTH_MAX / ((z1 - z0) * S));
// the tyres (dark grey, low down): their four boxes give the hubs
const TYRE_KEY = "0.14,0.14,0.14";
const quads = new Map<string, { min: number[]; max: number[] }>();
const xMidRaw = (x0 + x1) / 2;
const zMidRaw = (z0 + z1) / 2;
for (const t of T) {
  if (t.key !== TYRE_KEY) continue;
  for (const v of t.v) {
    const p = [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
    if (p[1] > y0 + (x1 - x0) * 0.16) continue; // above the tyres' tops
    const q = `${p[0] < xMidRaw ? "F" : "R"}${p[2] > zMidRaw ? "L" : "R"}`;
    const b = quads.get(q) ?? { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], p[k]); b.max[k] = Math.max(b.max[k], p[k]); }
    quads.set(q, b);
  }
}
if (quads.size !== 4) throw new Error(`expected 4 tyres, found ${quads.size}`);
const hubRaw = [...quads].map(([id, b]) => ({ id, c: b.min.map((m, k) => (m + b.max[k]) / 2), r: (b.max[1] - b.min[1]) / 2, w: b.max[2] - b.min[2] }));
const xF = (hubRaw.filter((h) => h.id[0] === "F").reduce((s, h) => s + h.c[0], 0)) / 2;
const xR = (hubRaw.filter((h) => h.id[0] === "R").reduce((s, h) => s + h.c[0], 0)) / 2;
const xMid = (xF + xR) / 2;
const cz = hubRaw.reduce((s, h) => s + h.c[2], 0) / 4;
const yGround = Math.min(...hubRaw.map((h) => h.c[1] - h.r));
const game = (x: number, y: number, z: number): [number, number, number] => [-(z - cz) * S * WIDTH, (y - yGround) * S, (x - xMid) * S];
const G = new Float32Array(P.length);
for (let i = 0; i < P.length; i += 3) G.set(game(P[i], P[i + 1], P[i + 2]), i);
const hubs = hubRaw.map((h) => ({ id: h.id, c: game(h.c[0], h.c[1], h.c[2]), r: h.r * S, half: (h.w * S * WIDTH) / 2 }));
const tyreR = Math.max(...hubs.map((h) => h.r));
console.log(`scale ${S.toFixed(3)}, width x${WIDTH.toFixed(3)}, wheelbase ${((xR - xF) * S).toFixed(3)} m, tyre r ${tyreR.toFixed(3)}`);
console.log(hubs.map((h) => `${h.id} ${h.c.map((x) => x.toFixed(3)).join(" ")}`).join(" | "));

// ---- welded connected pieces (one colour each)
const keyOf = new Map<string, number>();
const wid = new Int32Array(G.length / 3);
for (let i = 0; i < wid.length; i++) {
  const k = `${G[3 * i].toFixed(4)},${G[3 * i + 1].toFixed(4)},${G[3 * i + 2].toFixed(4)}|`;
  let j = keyOf.get(k);
  if (j === undefined) keyOf.set(k, (j = keyOf.size));
  wid[i] = j;
}
const parent = Int32Array.from({ length: T.length }, (_, i) => i);
const find = (a: number): number => (parent[a] === a ? a : (parent[a] = find(parent[a])));
{
  const byVert = new Map<string, number>();
  T.forEach((t, i) => {
    for (const v of t.v) {
      const k = `${t.key}|${wid[v]}`;
      const j = byVert.get(k);
      if (j === undefined) byVert.set(k, i);
      else parent[find(i)] = find(j);
    }
  });
}
const pieces = new Map<number, number[]>();
T.forEach((_, i) => {
  const r = find(i);
  let l = pieces.get(r);
  if (!l) pieces.set(r, (l = []));
  l.push(i);
});
const boxOf = (tris: number[]) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const v of T[t].v) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], G[3 * v + k]); max[k] = Math.max(max[k], G[3 * v + k]); }
  return { min, max, diag: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) };
};

// ---- the lettering: small pieces in a lettering colour whose vertices lie on the plane of a bigger surface nearby
const MAX_LETTER = 0.9; // m, bounding-box diagonal (a sidepod's name)
const isCand = new Uint8Array(T.length);
const candidates: number[][] = [];
for (const tris of pieces.values()) {
  // the dark grey and the yellow are bodywork too, so only their letter-sized pieces (the name on the engine cover)
  const key = T[tris[0]].key;
  const max = key === "0.09,0.09,0.09" || key === "0.98,1.00,0.46" ? 0.3 : LETTERING.has(key) ? MAX_LETTER : 0;
  if (boxOf(tris).diag > max) continue;
  candidates.push(tris);
  for (const t of tris) isCand[t] = 1;
}
// the hosts: every other triangle, binned by its centroid (cell 4 cm)
const CELL = 0.04;
const grid = new Map<string, number[]>();
const cell = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
const centroid = (t: number) => [0, 1, 2].map((k) => (G[3 * T[t].v[0] + k] + G[3 * T[t].v[1] + k] + G[3 * T[t].v[2] + k]) / 3);
T.forEach((_, t) => {
  if (isCand[t]) return;
  const c = centroid(t);
  const k = cell(c[0], c[1], c[2]);
  let l = grid.get(k);
  if (!l) grid.set(k, (l = []));
  l.push(t);
});
const planeDist = (t: number, p: number[]) => {
  const [a, b, c] = T[t].v.map((v) => [G[3 * v], G[3 * v + 1], G[3 * v + 2]]);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-12) return Infinity;
  return Math.abs((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] + (p[2] - a[2]) * n[2]) / l;
};
/** the host under a point: among the triangles within ~8 cm, the one whose plane is nearest (and that plane's distance) */
const hostOf = (p: number[]) => {
  let best = -1;
  let bestD = Infinity;
  const [i, j, k] = p.map((x) => Math.floor(x / CELL));
  for (let a = -2; a <= 2; a++)
    for (let b = -2; b <= 2; b++)
      for (let c = -2; c <= 2; c++)
        for (const t of grid.get(`${i + a},${j + b},${k + c}`) ?? []) {
          const d = planeDist(t, p) + 0.02 * Math.hypot(...centroid(t).map((x, q) => x - p[q])); // nearer hosts win ties
          if (d < bestD) [best, bestD] = [t, d];
        }
  return { t: best, d: best < 0 ? Infinity : planeDist(best, p) };
};
const normalOf = (t: number) => {
  const [a, b, c] = T[t].v.map((v) => [G[3 * v], G[3 * v + 1], G[3 * v + 2]]);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return n.map((x) => x / l);
};
/** whether a point lies on a host triangle (within 6 mm of its plane, inside its edges) */
const onHost = (p: number[]) => {
  const [i, j, k] = p.map((x) => Math.floor(x / CELL));
  for (let a = -2; a <= 2; a++)
    for (let b = -2; b <= 2; b++)
      for (let c = -2; c <= 2; c++)
        for (const t of grid.get(`${i + a},${j + b},${k + c}`) ?? []) {
          if (planeDist(t, p) > 0.006) continue;
          const [A, B, C] = T[t].v.map((v) => [G[3 * v], G[3 * v + 1], G[3 * v + 2]]);
          const n = normalOf(t);
          const side = (U: number[], V: number[]) => {
            const e = [V[0] - U[0], V[1] - U[1], V[2] - U[2]];
            const q = [p[0] - U[0], p[1] - U[1], p[2] - U[2]];
            return (e[1] * q[2] - e[2] * q[1]) * n[0] + (e[2] * q[0] - e[0] * q[2]) * n[1] + (e[0] * q[1] - e[1] * q[0]) * n[2];
          };
          if (side(A, B) >= 0 && side(B, C) >= 0 && side(C, A) >= 0) return true;
        }
  return false;
};
const newKey = new Map<number, string>();
let absorbed = 0;
let dropped = 0;
for (const tris of candidates) {
  const verts = [...new Set(tris.flatMap((t) => T[t].v))];
  const step = Math.max(1, Math.floor(verts.length / 60));
  const votes = new Map<string, number>();
  let on = 0;
  let n = 0;
  for (let i = 0; i < verts.length; i += step) {
    const p = [G[3 * verts[i]], G[3 * verts[i] + 1], G[3 * verts[i] + 2]];
    const h = hostOf(p);
    n++;
    if (h.t >= 0 && h.d < 0.006) {
      on++;
      votes.set(T[h.t].key, (votes.get(T[h.t].key) ?? 0) + 1);
    }
  }
  if (on < n * 0.8) continue;
  const key = [...votes].sort((a, b) => b[1] - a[1])[0][0];
  if (key === T[tris[0]].key) continue;
  // laid over a whole panel (the panel goes on under it): dropped; set into a hole cut in the panel: it fills the hole,
  // pressed onto the panel's plane (an inset letter would keep its outline in the baked shading)
  const tstep = Math.max(1, Math.floor(tris.length / 40));
  let over = 0;
  let m = 0;
  for (let i = 0; i < tris.length; i += tstep, m++) if (onHost(centroid(tris[i]))) over++;
  if (over >= m * 0.6) {
    for (const t of tris) newKey.set(t, "drop");
    dropped++;
    continue;
  }
  for (const v of verts) {
    const p = [G[3 * v], G[3 * v + 1], G[3 * v + 2]];
    const h = hostOf(p);
    if (h.t < 0 || h.d > 0.012) continue;
    const n = normalOf(h.t);
    const a = T[h.t].v[0];
    const s = (p[0] - G[3 * a]) * n[0] + (p[1] - G[3 * a + 1]) * n[1] + (p[2] - G[3 * a + 2]) * n[2];
    for (let k = 0; k < 3; k++) G[3 * v + k] = p[k] - s * n[k];
  }
  for (const t of tris) newKey.set(t, key);
  absorbed++;
}
console.log(`lettering: of ${candidates.length} small pieces, ${absorbed} fill holes in the surface under them, ${dropped} laid over it dropped`);

// ---- triangles into output groups
const groups = new Map<string, number[]>();
const add = (k: string, t: number) => {
  let l = groups.get(k);
  if (!l) groups.set(k, (l = []));
  l.push(t);
};
T.forEach((tri, t) => {
  const c = centroid(t);
  const h = hubs.find((hh) => Math.abs(c[0] - hh.c[0]) < hh.half * 1.05 && Math.hypot(c[1] - hh.c[1], c[2] - hh.c[2]) < hh.r * 1.02);
  if (h) {
    add(`${Math.hypot(c[1] - h.c[1], c[2] - h.c[2]) > h.r * 0.74 ? "tyre" : "rim"}-${h.id}`, t);
    return;
  }
  if (newKey.get(t) === "drop") return;
  const m = matOf(newKey.get(t) ?? tri.key);
  add(m === "tyre" ? "carbon" : m, t);
});
console.log([...groups].map(([k, v]) => `${k} ${v.length}`).join(", "));

// ---- one welded, smoothed, simplified mesh per group, about `origin`
function geometry(key: string, budget: number, origin: [number, number, number]) {
  const tris = groups.get(key)!;
  // vertex normals: area-weighted face normals, shared across edges under 40 degrees (the source's are per face)
  const fn = tris.map((t) => {
    const [a, b, c] = T[t].v.map((v) => [G[3 * v], G[3 * v + 1], G[3 * v + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  });
  const around = new Map<number, number[]>();
  tris.forEach((t, i) => T[t].v.forEach((v) => { const l = around.get(wid[v]) ?? []; l.push(i); around.set(wid[v], l); }));
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const seen = new Map<string, number>();
  const cos40 = Math.cos((40 * Math.PI) / 180);
  tris.forEach((t, i) => {
    const f = fn[i];
    const fl = Math.hypot(f[0], f[1], f[2]) || 1;
    for (const v of T[t].v) {
      const n = [0, 0, 0];
      for (const j of around.get(wid[v])!) {
        const g = fn[j];
        const gl = Math.hypot(g[0], g[1], g[2]) || 1;
        // both windings count (the source's halves are wound either way): the side facing this face
        const dot = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / (fl * gl);
        if (Math.abs(dot) >= cos40) for (let k = 0; k < 3; k++) n[k] += Math.sign(dot) * g[k];
      }
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      const nn = n.map((x) => x / nl);
      const k = `${wid[v]}|${nn.map((x) => x.toFixed(2)).join()}`;
      let j = seen.get(k);
      if (j === undefined) {
        seen.set(k, (j = seen.size));
        pos.push(G[3 * v] - origin[0], G[3 * v + 1] - origin[1], G[3 * v + 2] - origin[2]);
        nrm.push(nn[0], nn[1], nn[2]);
      }
      idx.push(j);
    }
  });
  let I = Uint32Array.from(idx);
  const Pp = Float32Array.from(pos);
  const target = budget * 3;
  if (I.length > target) {
    [I] = MeshoptSimplifier.simplify(I, Pp, 3, target, 0.01, []);
    if (I.length > target * 1.3) [I] = MeshoptSimplifier.simplifySloppy(I, Pp, 3, null, target, 0.02);
  }
  const used = new Map<number, number>();
  const p2: number[] = [];
  const n2: number[] = [];
  const i2 = new Uint32Array(I.length);
  I.forEach((v, i) => {
    let j = used.get(v);
    if (j === undefined) {
      used.set(v, (j = used.size));
      p2.push(Pp[3 * v], Pp[3 * v + 1], Pp[3 * v + 2]);
      n2.push(nrm[3 * v], nrm[3 * v + 1], nrm[3 * v + 2]);
    }
    i2[i] = j;
  });
  return { P: Float32Array.from(p2), N: Float32Array.from(n2), I: i2 };
}

const srgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];

// the cockpit: the steering wheel (the source's brown-grey) gives where the driver sits
const wheelTris = T.map((t, i) => (t.key === "0.30,0.29,0.26" ? i : -1)).filter((i) => i >= 0);
const sw = boxOf(wheelTris);
const swZ = (sw.min[2] + sw.max[2]) / 2;
const swY = sw.max[1];
console.log(`steering wheel top ${swY.toFixed(2)} m at z ${swZ.toFixed(2)}`);

async function build(file: string, budget: (typeof BUDGET)["full"], aoSize: number) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name: string, hex: string, metal: number, rough: number): Material =>
    doc.createMaterial(name).setBaseColorFactor([...srgb(hex), 1]).setMetallicFactor(metal).setRoughnessFactor(rough).setDoubleSided(true);
  const M: Record<string, Material> = {
    paint: mat("paint", "#f2f2ee", 0.05, 0.42),
    paint2: mat("paint2", "#d8f000", 0.05, 0.42),
    carbon: mat("carbon", "#101114", 0.3, 0.5),
    metal: mat("metal", "#8a8b90", 0.9, 0.35),
    tyre: mat("tyre", "#1a1a1a", 0, 0.88),
    rim: mat("rim", "#2b2e34", 0.7, 0.35),
  };
  const meshOf = (key: string, material: Material, n: number, origin: [number, number, number] = [0, 0, 0]) => {
    const g = geometry(key, n, origin);
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(g.P).setBuffer(buffer))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(g.N).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(g.I).setBuffer(buffer))
      .setMaterial(material);
    return doc.createMesh(key).addPrimitive(prim);
  };
  const car = doc.createNode("car").setExtras({
    source: { body: 'This work is based on "Brawn GP" by chwashere123, CC BY 4.0 (lettering removed)' },
    tyreRadius: tyreR,
    // the eye over the cockpit rim behind the wheel; the T-cam over the airbox
    cameras: { cockpit: [0, swY + 0.2, swZ + 0.55], tcam: [0, swY + 0.5, swZ + 0.95] },
    // measured in the built car: the head at the back of the cockpit opening, its middle level with the sides
    helmet: [0, 0.72, -0.08],
  });
  doc.createScene("car").addChild(car);
  for (const key of ["paint", "paint2", "carbon", "metal"])
    if (groups.has(key)) car.addChild(doc.createNode(key).setMesh(meshOf(key, M[key], budget[key as keyof typeof budget] ?? budget.other)));
  for (const h of hubs) {
    const node = doc.createNode(`wheel-${h.id}`).setTranslation(h.c);
    node.addChild(doc.createNode(`tyre-${h.id}`).setMesh(meshOf(`tyre-${h.id}`, M.tyre, budget.tyre, h.c)));
    if (groups.has(`rim-${h.id}`)) node.addChild(doc.createNode(`rim-${h.id}`).setMesh(meshOf(`rim-${h.id}`, M.rim, budget.rim, h.c)));
    car.addChild(node);
  }
  await doc.transform(dedup(), prune());
  const out = await bakeOcclusion(io, doc, file, aoSize, BAKED, true);
  await out.transform(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(file, out);
  let tris = 0;
  for (const m of out.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  console.log(`${file}: ${Math.round(tris)} triangles, ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}

if (!process.env.DRY) {
  await build(resolve(OUT, "car-2009.glb"), BUDGET.full, 2048);
  await build(resolve(OUT, "car-2009-lite.glb"), BUDGET.lite, 512);
}
