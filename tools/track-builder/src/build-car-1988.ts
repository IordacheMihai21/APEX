/**
 * The garage's 1988 car: "McLaren MP4/4 1978" by RickPG001, CC BY 4.0
 * (https://sketchfab.com/3d-models/bb4fe0e40ee740d38be4696c1a75a05d). No team names or logos reach the game: the
 * source's textures (its sponsor decals) are dropped, and the bodywork is painted in the player's colours.
 *
 * The source is a Maya scene of 3.5 M triangles on a display plinth. Kept: the car, its tyres (one mesh each) and
 * everything under them; the plinth goes. Its materials become the game's:
 * - the white paint: "paint" (the player's main colour), the red paint: "paint2";
 * - black / grey metal and plastic: "carbon"; the shiny metal (bolts, wishbones, exhaust): "metal";
 * - the windscreen: "glass" (smoked);
 * - the tyres: "tyre"; the parts inside each tyre: "rim"; the rear light: "light"; the mirrors: "mirror".
 * Each is simplified to a budget (the rims and bolts are the bulk of the source).
 *
 * Scaled to the real car's 2.875 m wheelbase. Frame as car-f1.glb: metres, Y up, nose towards -Z, the middle of the
 * wheelbase at the origin, the ground at y = 0, wheels wheel-FL/FR/RL/RR about their hubs (+x is the car's right).
 * Root extras: cockpit cameras and the helmet's place, in the game frame.
 *
 * Input (not in git): marketing/models/era/rick.glb. Outputs: apps/web/src/game3d/car-1988.glb and car-1988-lite.glb.
 * Usage: npm run build:car-1988 (NOAO=1 OUT_DIR=/some/folder: a quick look at the shape, without the shading)
 */
import { resolve } from "node:path";
import { statSync } from "node:fs";
import { bakeOcclusion } from "./bake-occlusion";
import { Document, type Material, type Node, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "../../..");
const SRC = resolve(root, "marketing/models/era/rick.glb");
const OUT = process.env.OUT_DIR ?? resolve(root, "apps/web/src/game3d");
const WHEELBASE = 2.875;
const FRONT_TRACK = 1.824;
/** the meshes that get baked occlusion (Blender, ./bake-occlusion.ts) */
const BAKED = ["paint", "paint2", "carbon", "metal"];

/** triangle budgets per output mesh (wheels: per wheel) */
const BUDGET = {
  full: { paint: 60_000, paint2: 40_000, carbon: 180_000, metal: 60_000, rim: 16_000, tyre: 3_000, other: 4_000 },
  lite: { paint: 24_000, paint2: 16_000, carbon: 40_000, metal: 10_000, rim: 3_000, tyre: 1_000, other: 1_000 },
};
const MATERIAL: Record<string, string> = {
  New_White_Paint_shd: "paint",
  New_Red_Paint_shd: "paint2",
  New_Black_Metal: "carbon",
  New_Gray_Metal: "carbon",
  New_Bottoms_Plastic: "carbon",
  Default_Material: "carbon",
  vidrio_panel_shd: "glass",
  New_Shiny_Metal: "metal",
  espejo_shd: "mirror",
  aiStandardSurface10: "light",
  Llantas_shd: "tyre",
};

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const src = await io.read(SRC);
const carNode = src.getRoot().listNodes().find((n) => n.getName() === "mclaren");
if (!carNode) throw new Error("no 'mclaren' node in the source");

// ---- every triangle of the car in the source's world frame (x left, y up, z forward), with its material
interface Prim {
  name: string;
  mat: string;
  inWheels: boolean;
  P: Float32Array;
  N: Float32Array;
  I: Uint32Array;
}
const prims: Prim[] = [];
const underWheels = (n: Node) => {
  for (let p: Node | null = n; p; p = p.getParentNode()) if (p.getName() === "llantas") return true;
  return false;
};
carNode.traverse((node) => {
  const mesh = node.getMesh();
  if (!mesh) return;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial()?.getName() ?? "";
    const mat = MATERIAL[name];
    if (!mat) throw new Error(`unmapped material ${name}`);
    const pa = prim.getAttribute("POSITION")!;
    const na = prim.getAttribute("NORMAL")!;
    const n = pa.getCount();
    const P = new Float32Array(n * 3);
    const N = new Float32Array(n * 3);
    const v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      pa.getElement(i, v);
      for (let k = 0; k < 3; k++) P[3 * i + k] = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k];
      na.getElement(i, v);
      const w = [0, 1, 2].map((k) => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2]);
      const l = Math.hypot(w[0], w[1], w[2]) || 1;
      for (let k = 0; k < 3; k++) N[3 * i + k] = w[k] / l;
    }
    const ix = prim.getIndices();
    const I = ix ? Uint32Array.from(ix.getArray()!) : Uint32Array.from({ length: n }, (_, i) => i);
    prims.push({ name: node.getName(), mat, inWheels: underWheels(node), P, N, I });
  }
});
console.log(`source: ${prims.reduce((s, p) => s + p.I.length / 3, 0)} triangles in ${prims.length} primitives`);

// ---- the four tyres give the hubs, the wheelbase and the ground
const tyres = prims.filter((p) => p.mat === "tyre");
if (tyres.length !== 4) throw new Error(`expected 4 tyres, found ${tyres.length}`);
const boxOf = (p: Prim) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p.P[i + k]);
      max[k] = Math.max(max[k], p.P[i + k]);
    }
  return { min, max, c: [0, 1, 2].map((k) => (min[k] + max[k]) / 2) };
};
const hubs = tyres.map((t) => ({ tyre: t, ...boxOf(t) }));
const zs = hubs.map((h) => h.c[2]).sort((a, b) => a - b);
const zRear = (zs[0] + zs[1]) / 2;
const zFront = (zs[2] + zs[3]) / 2;
const yGround = Math.min(...hubs.map((h) => h.min[1]));
const S = WHEELBASE / (zFront - zRear);
const zMid = (zFront + zRear) / 2;
/** the source is wide for its wheelbase: narrowed to the real car's 1824 mm front track (rear 1670 mm) */
const front = hubs.filter((h) => h.c[2] > zMid);
const WIDTH = FRONT_TRACK / (Math.abs(front[0].c[0] - front[1].c[0]) * S);
console.log(`source wheelbase ${(zFront - zRear).toFixed(3)} m, scale ${S.toFixed(3)}, width x${WIDTH.toFixed(3)}`);
/** source to game: the half turn about Y, the scale, the shift */
const game = (x: number, y: number, z: number): [number, number, number] => [-x * S * WIDTH, (y - yGround) * S, -(z - zMid) * S];
/** and back */
const source = (x: number, y: number, z: number): [number, number, number] => [-x / (S * WIDTH), y / S + yGround, zMid - z / S];
const tyreR = (hubs[0].max[1] - hubs[0].min[1]) / 2;

// ---- the source's shape corrected against photographs of the real car
const lerp = (stops: [number, number][], z: number) => {
  if (z <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++)
    if (z < stops[i][0]) return stops[i - 1][1] + ((stops[i][1] - stops[i - 1][1]) * (z - stops[i - 1][0])) / (stops[i][0] - stops[i - 1][0]);
  return stops[stops.length - 1][1];
};
/** the nose: the source's tapers to a point, the real one is broad and blunt (by z: how much wider, how much taller) */
const NOSE_WIDER: [number, number][] = [[-2.38, 1.75], [-2.3, 1.72], [-2.15, 1.5], [-1.95, 1.24], [-1.65, 1.06], [-1.45, 1]];
const NOSE_TALLER: [number, number][] = [[-2.38, 1.95], [-2.3, 1.68], [-2.2, 1.44], [-2.05, 1.22], [-1.9, 1.09], [-1.7, 1]];
const NOSE_FLOOR = 0.1;
/** the mirrors' pods and glass, which are drawn anew below */
const inMirror = (g: number[]) => Math.abs(g[0]) > 0.19 && Math.abs(g[0]) < 0.3 && g[1] > 0.535 && g[1] < 0.6 && g[2] > -0.86 && g[2] < -0.76;
for (const p of prims) {
  if (p.mat === "tyre" || p.inWheels) continue;
  const g: [number, number, number][] = [];
  let wide = 0;
  let front = Infinity;
  for (let i = 0; i < p.P.length; i += 3) {
    const v = game(p.P[i], p.P[i + 1], p.P[i + 2]);
    g.push(v);
    wide = Math.max(wide, Math.abs(v[0]));
    front = Math.min(front, v[2]);
  }
  // the fasteners and the lamp on the pylon's face, where the real one has its two slots
  if (g.every(([x, y, z]) => Math.abs(x) < 0.07 && y > 0.6 && y < 0.72 && z > -0.12 && z < 0)) p.I = new Uint32Array(0);
  // (the wings run through it and stay)
  if (front < -1.45 && wide < 0.37)
    g.forEach(([x, y, z], i) => {
      if (z > -1.45) return;
      p.P.set(source(x * lerp(NOSE_WIDER, z), NOSE_FLOOR + (y - NOSE_FLOOR) * (y > NOSE_FLOOR ? lerp(NOSE_TALLER, z) : 1), z), 3 * i);
    });
  if (p.mat === "paint2" || p.mat === "mirror") p.I = p.I.filter((_, i) => !inMirror(g[p.I[i - (i % 3)]]));
}

/** a mesh of our own, given in the game's frame */
const draw = (mat: string, points: [number, number, number][], normals: [number, number, number][], tris: number[]) => {
  prims.push({
    name: "", mat, inWheels: false, I: Uint32Array.from(tris),
    P: Float32Array.from(points.flatMap((p) => source(...p))),
    N: Float32Array.from(normals.flatMap(([x, y, z]) => [-x * WIDTH, y, -z])),
  });
};
/** a rounded pod: a superellipsoid about `c`, its back cut flat for the glass */
for (const side of [-1, 1]) {
  const c = [side * 0.262, 0.572, -0.81], half = [0.066, 0.033, 0.044], rings = 24, around = 40, back = 0.45;
  const pow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
  const points: [number, number, number][] = [], normals: [number, number, number][] = [], tris: number[] = [];
  for (let i = 0; i <= rings; i++)
    for (let k = 0; k < around; k++) {
      const a = (Math.PI * i) / rings, b = (2 * Math.PI * k) / around;
      const dir = [pow(Math.sin(a), 0.75) * pow(Math.cos(b), 0.6), pow(Math.sin(a), 0.75) * pow(Math.sin(b), 0.6), -pow(Math.cos(a), 0.75)];
      const cut = dir[2] > back;
      points.push([c[0] + half[0] * dir[0], c[1] + half[1] * dir[1], c[2] + half[2] * Math.min(dir[2], back)]);
      const n = cut ? [0, 0, 1] : [pow(Math.sin(a), 1.25) * pow(Math.cos(b), 1.4) / half[0], pow(Math.sin(a), 1.25) * pow(Math.sin(b), 1.4) / half[1], -pow(Math.cos(a), 1.25) / half[2]];
      const l = Math.hypot(...n) || 1;
      normals.push([n[0] / l, n[1] / l, n[2] / l]);
      if (i < rings) {
        const at = i * around + k, next = i * around + ((k + 1) % around);
        tris.push(at, next, at + around, next, next + around, at + around);
      }
    }
  draw("paint2", points, normals, tris);
  const glass: [number, number, number][] = [], z = c[2] + half[2] * back + 0.0008;
  for (let k = 0; k < 32; k++) {
    const b = (2 * Math.PI * k) / 32;
    glass.push([c[0] + 0.051 * pow(Math.cos(b), 0.5), c[1] + 0.023 * pow(Math.sin(b), 0.5), z]);
  }
  draw("mirror", glass, glass.map(() => [0, 0, 1]), Array.from({ length: 30 }, (_, i) => [0, i + 1, i + 2]).flat());
}
/** the pylon under the roll hoop: the source has an access hole in its face, the real one two upright slots. A patch
 * under the face closes the hole, and the slots are laid on it */
{
  const face = prims.find((p) => p.name.startsWith("polySurface2768"))!;
  const pts = Array.from({ length: face.P.length / 3 }, (_, i) => game(face.P[3 * i], face.P[3 * i + 1], face.P[3 * i + 2]));
  /** the face's foremost point there: where a line along the car first meets it (over the hole: on the slope round it) */
  const depth = (x: number, y: number) => {
    let z = Infinity;
    for (let t = 0; t < face.I.length; t += 3) {
      const [a, b, c] = [pts[face.I[t]], pts[face.I[t + 1]], pts[face.I[t + 2]]];
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
      const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const at = u * a[2] + v * b[2] + (1 - u - v) * c[2];
      if (at > -0.3) z = Math.min(z, at);
    }
    const slope = -0.086 + 0.36 * (y - 0.59);
    return Math.abs(z - slope) < 0.012 ? z : slope;
  };
  const patch: [number, number, number][] = [], quads: number[] = [];
  for (let i = 0; i <= 12; i++)
    for (let k = 0; k <= 12; k++) {
      patch.push([-0.05 + k / 120, 0.6 + i / 120, -0.086 + 0.36 * (0.01 + i / 120) + 0.0008]);
      const at = 13 * i + k;
      if (i < 12 && k < 12) quads.push(at, at + 13, at + 1, at + 1, at + 13, at + 14);
    }
  draw("paint", patch, patch.map(() => [0, 0.34, -0.94]), quads);
  for (const side of [-1, 1]) {
    const points: [number, number, number][] = [], tris: number[] = [];
    const rows = 14, wide = 0.0095, bottom = 0.618, top = 0.69;
    for (let i = 0; i <= rows; i++) {
      const y = bottom + ((top - bottom) * i) / rows;
      const end = Math.min(y - bottom, top - y, wide);
      const w = Math.sqrt(Math.max(0, wide ** 2 - (wide - end) ** 2));
      for (const x of [side * 0.043 - w, side * 0.043 + w]) points.push([x, y, depth(x, y) - 0.007]);
      if (i < rows) tris.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    }
    if (points.some((p) => !Number.isFinite(p[2]))) throw new Error("the pylon's slots miss its face");
    draw("slot", points, points.map(() => [0, 0.2, -0.98]), tris);
  }
}

// ---- triangles into output groups: the body by material, the wheels' parts by the hub they turn about
const groups = new Map<string, { prim: Prim; tris: number[] }[]>();
const add = (key: string, prim: Prim, t: number) => {
  let list = groups.get(key);
  if (!list) groups.set(key, (list = []));
  let entry = list.find((e) => e.prim === prim);
  if (!entry) list.push((entry = { prim, tris: [] }));
  entry.tris.push(t);
};
const wheelId = (h: (typeof hubs)[number]) => `${h.c[2] > zMid ? "F" : "R"}${h.c[0] > 0 ? "L" : "R"}`;
for (const prim of prims) {
  for (let t = 0; t < prim.I.length / 3; t++) {
    const c = [0, 1, 2].map((k) => (prim.P[3 * prim.I[3 * t] + k] + prim.P[3 * prim.I[3 * t + 1] + k] + prim.P[3 * prim.I[3 * t + 2] + k]) / 3);
    if (prim.mat === "tyre") {
      add(`tyre-${wheelId(hubs.find((h) => h.tyre === prim)!)}`, prim, t);
      continue;
    }
    if (prim.inWheels) {
      // inside a tyre's drum: the rim, the brake and the hub turn with it; the rest (wishbones) stays on the body
      const h = hubs.find((hh) => Math.hypot(c[1] - hh.c[1], c[2] - hh.c[2]) < tyreR * 1.02 && c[0] >= hh.min[0] - 0.12 && c[0] <= hh.max[0] + 0.12);
      if (h) {
        add(`rim-${wheelId(h)}`, prim, t);
        continue;
      }
    }
    add(prim.mat, prim, t);
  }
}
console.log([...groups].map(([k, v]) => `${k} ${v.reduce((s, e) => s + e.tris.length, 0)}`).join(", "));

// ---- one welded, simplified mesh per group, in the game frame about `origin`
function geometry(key: string, budget: number, origin: [number, number, number]) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const seen = new Map<string, number>();
  for (const { prim, tris } of groups.get(key)!)
    for (const t of tris)
      for (let c = 0; c < 3; c++) {
        const v = prim.I[3 * t + c];
        const g = game(prim.P[3 * v], prim.P[3 * v + 1], prim.P[3 * v + 2]);
        // a normal under the narrowing: scaled by the inverse
        const n0 = [-prim.N[3 * v] / WIDTH, prim.N[3 * v + 1], -prim.N[3 * v + 2]];
        const nl = Math.hypot(n0[0], n0[1], n0[2]) || 1;
        const n = n0.map((x) => x / nl);
        // welded by position and (rounded) normal: the source's UV seams join, its hard edges stay
        const k = `${g.map((x) => x.toFixed(5)).join()}|${n.map((x) => x.toFixed(2)).join()}`;
        let j = seen.get(k);
        if (j === undefined) {
          seen.set(k, (j = seen.size));
          pos.push(g[0] - origin[0], g[1] - origin[1], g[2] - origin[2]);
          nrm.push(n[0], n[1], n[2]);
        }
        idx.push(j);
      }
  let I = Uint32Array.from(idx);
  const P = Float32Array.from(pos);
  console.log(`${key}: ${flipBackNormals(P, nrm, I)} normals turned to their faces`);
  const target = budget * 3;
  if (I.length > target) {
    [I] = MeshoptSimplifier.simplify(I, P, 3, target, 0.01, []);
    // many small closed parts (bolts) stop the edge collapses: then cluster
    if (I.length > target * 1.3) [I] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, target, 0.02);
  }
  // only the vertices still used
  const used = new Map<number, number>();
  const p2: number[] = [];
  const n2: number[] = [];
  const i2 = new Uint32Array(I.length);
  I.forEach((v, i) => {
    let j = used.get(v);
    if (j === undefined) {
      used.set(v, (j = used.size));
      p2.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
      n2.push(nrm[3 * v], nrm[3 * v + 1], nrm[3 * v + 2]);
    }
    i2[i] = j;
  });
  return { P: Float32Array.from(p2), N: Float32Array.from(n2), I: i2 };
}

/** Some source parts (the wing endplates) carry normals against their faces' winding, so they shade as if lit from
 * behind (dull gold in the sun): each vertex normal turns to the side its faces show. */
function flipBackNormals(P: Float32Array, N: number[], I: Uint32Array) {
  const acc = new Float64Array(N.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
    const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
    const f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; // area-weighted face normal
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) acc[3 * v + k] += f[k];
  }
  let flipped = 0;
  for (let v = 0; v < N.length / 3; v++) {
    if (N[3 * v] * acc[3 * v] + N[3 * v + 1] * acc[3 * v + 1] + N[3 * v + 2] * acc[3 * v + 2] < 0) {
      for (let k = 0; k < 3; k++) N[3 * v + k] = -N[3 * v + k];
      flipped++;
    }
  }
  return flipped;
}

const srgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];

async function build(file: string, budget: (typeof BUDGET)["full"], aoSize: number) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name: string, hex: string, metal: number, rough: number): Material =>
    doc.createMaterial(name).setBaseColorFactor([...srgb(hex), 1]).setMetallicFactor(metal).setRoughnessFactor(rough);
  const M: Record<string, Material> = {
    paint: mat("paint", "#f2f2ee", 0.05, 0.42),
    paint2: mat("paint2", "#e10600", 0.05, 0.42),
    carbon: mat("carbon", "#101114", 0.3, 0.5),
    metal: mat("metal", "#6a6b70", 0.9, 0.35),
    mirror: mat("mirror", "#9a9a9e", 1, 0.05),
    glass: mat("glass", "#0b0c0e", 0, 0.04).setAlphaMode("BLEND").setBaseColorFactor([0.012, 0.013, 0.016, 0.72]).setDoubleSided(true),
    slot: mat("slot", "#050506", 0, 0.9).setDoubleSided(true),
    light: mat("light", "#4a0606", 0, 0.3).setEmissiveFactor([1, 0.08, 0.05]),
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
    source: { body: 'This work is based on "McLaren MP4/4 1978" by RickPG001, CC BY 4.0 (textures and decals removed)' },
    tyreRadius: tyreR * S,
    // the driver lies far back under the roll hoop: the eye just ahead of it, the T-cam over it
    cameras: { cockpit: game(0, 0.8, 0.2), tcam: game(0.09, 1.1, -0.1) },
    // measured in the built car: the head at the back of the cockpit opening, its middle level with the sides
    helmet: [0, 0.5, -0.3],
  });
  doc.createScene("car").addChild(car);
  for (const key of ["paint", "paint2", "carbon", "metal", "mirror", "light", "glass", "slot"])
    if (groups.has(key)) car.addChild(doc.createNode(key).setMesh(meshOf(key, M[key], budget[key as keyof typeof budget] ?? budget.other)));
  for (const h of hubs) {
    const id = wheelId(h);
    const hub = game(h.c[0], h.c[1], h.c[2]);
    const node = doc.createNode(`wheel-${id}`).setTranslation(hub);
    node.addChild(doc.createNode(`tyre-${id}`).setMesh(meshOf(`tyre-${id}`, M.tyre, budget.tyre, hub)));
    if (groups.has(`rim-${id}`)) node.addChild(doc.createNode(`rim-${id}`).setMesh(meshOf(`rim-${id}`, M.rim, budget.rim, hub)));
    car.addChild(node);
  }
  await doc.transform(dedup(), prune());
  const out = process.env.NOAO ? doc : await bakeOcclusion(io, doc, file, aoSize, BAKED);
  await out.transform(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(file, out);
  let tris = 0;
  for (const m of out.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  console.log(`${file}: ${Math.round(tris)} triangles, ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}

await build(resolve(OUT, "car-1988.glb"), BUDGET.full, 2048);
if (!process.env.NOAO) await build(resolve(OUT, "car-1988-lite.glb"), BUDGET.lite, 512);
