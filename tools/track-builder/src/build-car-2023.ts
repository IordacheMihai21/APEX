/**
 * The garage's 2023 car: "Oracle Red Bull F1 Car RB19 2023" by Redgrund, CC BY 4.0
 * (https://sketchfab.com/3d-models/e4afe46f3aab4b23a418da06fc163821). No team names or logos reach the game.
 *
 * The source is one baked mesh: its livery (and every sponsor's logo) is a painted texture, which the game drops. The
 * texture still says where each part is: per triangle,
 * - the dark blue bodywork: "paint" (the player's main colour);
 * - the black and dark grey (floor, wings, halo, suspension): "carbon";
 * - every other colour (the logos, the red and yellow accents): whatever surrounds it, so the logos melt into the
 *   panel under them;
 * - the wheels: the four drums about the hubs (from the tyres' contact patches); "tyre" beyond 74 % of the radius,
 *   "rim" inside. The driver's helmet (a separate shell in the cockpit) goes: the game puts its own there.
 *
 * Scaled to the rules' 2.00 m overall width. Frame as car-f1.glb: metres, Y up, nose towards -Z, the middle of the
 * wheelbase at the origin, the ground at y = 0, wheels wheel-FL/FR/RL/RR about their hubs (+x is the car's right).
 *
 * Input (not in git): marketing/models/era/dl/rb19/rb19.glb. Outputs: apps/web/src/game3d/car-2023.glb, -lite.glb.
 * Usage: npm run build:car-2023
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
const SRC = resolve(root, "marketing/models/era/dl/rb19/rb19.glb");
const OUT = process.env.OUT_DIR ?? resolve(root, "apps/web/src/game3d");
const WIDTH = 2.0;
/** 18-inch wheels: 720 mm tyres */
const TYRE_R = 0.36;
const BAKED = ["paint", "carbon"];
const BUDGET = {
  full: { paint: 90_000, carbon: 130_000, rim: 8_000, tyre: 3_000 },
  lite: { paint: 30_000, carbon: 36_000, rim: 2_000, tyre: 1_000 },
};

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const src = await io.read(SRC);
const tex = src.getRoot().listMaterials()[0].getBaseColorTexture()!;
const { data: px, info } = await sharp(tex.getImage()!).raw().toBuffer({ resolveWithObject: true });

// ---- every triangle in the source's frame (x across, y up, z along), with the texture's colour under it
const P: number[] = [];
const UV: number[] = [];
const T: number[] = [];
for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const pa = prim.getAttribute("POSITION")!;
    const ua = prim.getAttribute("TEXCOORD_0")!;
    const base = P.length / 3;
    const v = [0, 0, 0];
    const t = [0, 0];
    for (let i = 0; i < pa.getCount(); i++) {
      pa.getElement(i, v);
      for (let k = 0; k < 3; k++) P.push(m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]);
      ua.getElement(i, t);
      UV.push(t[0], t[1]);
    }
    const ix = prim.getIndices()!;
    for (let i = 0; i < ix.getCount(); i++) T.push(base + ix.getScalar(i));
  }
}
const nT = T.length / 3;
const nV = P.length / 3;

// ---- the frame: which end is the nose (the front wing spans the car's width low down; the diffuser does not)
let [x0, x1, y0, z0, z1] = [Infinity, -Infinity, Infinity, Infinity, -Infinity];
for (let i = 0; i < P.length; i += 3) {
  x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]);
  y0 = Math.min(y0, P[i + 1]);
  z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]);
}
const S = WIDTH / (x1 - x0);
const lowWidth = (za: number, zb: number) => {
  let w = 0;
  for (let i = 0; i < P.length; i += 3) if (P[i + 2] >= za && P[i + 2] <= zb && (P[i + 1] - y0) * S < 0.25) w = Math.max(w, Math.abs(P[i] - (x0 + x1) / 2));
  return w;
};
const end = 0.3 / S;
const noseAtMin = lowWidth(z0, z0 + end) > lowWidth(z1 - end, z1);
const dir = noseAtMin ? 1 : -1; // game z = dir * (z - zMid) * S, nose to -z
// the contact patches: the lowest vertices, in four quadrants
const zMidRaw = (z0 + z1) / 2;
const xMidRaw = (x0 + x1) / 2;
const patch = new Map<string, { min: number[]; max: number[] }>();
for (let i = 0; i < P.length; i += 3) {
  if ((P[i + 1] - y0) * S > 0.012) continue;
  const front = (P[i + 2] < zMidRaw) === noseAtMin;
  const right = (P[i] - xMidRaw) * dir > 0; // game +x, with the half turn when the nose is at +z
  const q = `${front ? "F" : "R"}${right ? "R" : "L"}`;
  const b = patch.get(q) ?? { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], P[i + k]); b.max[k] = Math.max(b.max[k], P[i + k]); }
  patch.set(q, b);
}
if (patch.size !== 4) throw new Error(`expected 4 contact patches, found ${[...patch.keys()]}`);
const zF = [...patch].filter(([q]) => q[0] === "F").reduce((s, [, b]) => s + (b.min[2] + b.max[2]) / 4, 0);
const zR = [...patch].filter(([q]) => q[0] === "R").reduce((s, [, b]) => s + (b.min[2] + b.max[2]) / 4, 0);
const zMid = (zF + zR) / 2;
const game = (x: number, y: number, z: number): [number, number, number] => [dir * (x - xMidRaw) * S, (y - y0) * S, dir * (z - zMid) * S];
const G = new Float32Array(P.length);
for (let i = 0; i < P.length; i += 3) G.set(game(P[i], P[i + 1], P[i + 2]), i);
// the nose is a fifth broader on the real car: pushed out from its middle, the wing's elements on either side giving way
const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
for (let i = 0; i < G.length; i += 3) {
  const x = Math.abs(G[i]);
  G[i] += Math.sign(G[i]) * 0.022 * Math.min(1, x / 0.1) * (1 - ease((x - 0.12) / 0.25)) * ease((-1.6 - G[i + 2]) / 0.7);
}
const hubs = [...patch].map(([id, b]) => {
  const c = game((b.min[0] + b.max[0]) / 2, y0, (b.min[2] + b.max[2]) / 2);
  return { id, c: [c[0], TYRE_R, c[2]] as [number, number, number], half: ((b.max[0] - b.min[0]) * S) / 2 + 0.02 };
});
console.log(`nose at ${noseAtMin ? "-z" : "+z"}, scale ${S.toFixed(3)}, length ${((z1 - z0) * S).toFixed(2)} m, wheelbase ${(Math.abs(zR - zF) * S).toFixed(3)} m`);
console.log(hubs.map((h) => `${h.id} ${h.c.map((x) => x.toFixed(2)).join(" ")} w${(2 * h.half).toFixed(2)}`).join(" | "));

// ---- the texture's colour per triangle (at its centre): 0 dark blue (paint), 1 black/grey (carbon), 2 anything else
const cls = new Uint8Array(nT);
for (let t = 0; t < nT; t++) {
  let u = 0;
  let v = 0;
  for (let c = 0; c < 3; c++) { u += UV[2 * T[3 * t + c]] / 3; v += UV[2 * T[3 * t + c] + 1] / 3; }
  const x = Math.min(info.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * info.width)));
  const y = Math.min(info.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * info.height)));
  const o = (y * info.width + x) * info.channels;
  const [r, g, b] = [px[o], px[o + 1], px[o + 2]];
  const hi = Math.max(r, g, b);
  cls[t] = b - r > 14 && b - g > 10 && hi < 120 ? 0 : hi < 70 && hi - Math.min(r, g, b) < 24 ? 1 : 2;
}

// ---- welded adjacency (triangles sharing an edge)
const keyOf = new Map<string, number>();
const wid = new Int32Array(nV);
for (let i = 0; i < nV; i++) {
  const k = `${G[3 * i].toFixed(4)},${G[3 * i + 1].toFixed(4)},${G[3 * i + 2].toFixed(4)}`;
  let j = keyOf.get(k);
  if (j === undefined) keyOf.set(k, (j = keyOf.size));
  wid[i] = j;
}
const edgeTris = new Map<string, number[]>();
for (let t = 0; t < nT; t++)
  for (let c = 0; c < 3; c++) {
    const a = wid[T[3 * t + c]];
    const b = wid[T[3 * t + ((c + 1) % 3)]];
    const k = a < b ? `${a},${b}` : `${b},${a}`;
    const l = edgeTris.get(k);
    if (l) l.push(t);
    else edgeTris.set(k, [t]);
  }
const nbr: number[][] = Array.from({ length: nT }, () => []);
for (const l of edgeTris.values()) if (l.length > 1) for (const a of l) for (const b of l) if (a !== b) nbr[a].push(b);

// ---- shells (connected pieces): the helmet is the shell in the cockpit that is mostly "other" colours
const shell = new Int32Array(nT).fill(-1);
const shells: number[][] = [];
for (let s = 0; s < nT; s++) {
  if (shell[s] >= 0) continue;
  const list = [s];
  shell[s] = shells.length;
  for (let i = 0; i < list.length; i++) for (const n of nbr[list[i]]) if (shell[n] < 0) { shell[n] = shells.length; list.push(n); }
  shells.push(list);
}
const centroid = (t: number) => [0, 1, 2].map((k) => (G[3 * T[3 * t] + k] + G[3 * T[3 * t + 1] + k] + G[3 * T[3 * t + 2] + k]) / 3);
const drop = new Uint8Array(nT);
let helmetAt: number[] | null = null;
for (const list of shells) {
  if (list.length < 200) continue;
  const c = [0, 0, 0];
  let other = 0;
  for (const t of list) { const p = centroid(t); for (let k = 0; k < 3; k++) c[k] += p[k] / list.length; if (cls[t] === 2) other++; }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const t of list) for (let k = 0; k < 3; k++) { const p = centroid(t)[k]; min[k] = Math.min(min[k], p); max[k] = Math.max(max[k], p); }
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (Math.abs(c[0]) < 0.1 && c[1] > 0.6 && c[1] < 1.0 && Math.abs(c[2]) < 1.2 && size < 0.4 && other > list.length * 0.4) {
    for (const t of list) drop[t] = 1;
    helmetAt = c;
  }
}
console.log(`${shells.length} shells; helmet ${helmetAt ? `at ${helmetAt.map((x) => x.toFixed(2)).join(" ")}` : "not found"}`);

// ---- the logos melt: every "other" triangle takes its neighbours' colour, round after round; then specks under 0.01 m²
// of either colour inside the other flip
for (let round = 0; round < 400; round++) {
  let left = 0;
  const next = cls.slice();
  for (let t = 0; t < nT; t++) {
    if (cls[t] !== 2) continue;
    let a = 0;
    let b = 0;
    for (const n of nbr[t]) { if (cls[n] === 0) a++; else if (cls[n] === 1) b++; }
    if (a + b === 0) { left++; continue; }
    next[t] = a >= b ? 0 : 1;
  }
  cls.set(next);
  if (!left) break;
}
for (let t = 0; t < nT; t++) if (cls[t] === 2) cls[t] = 1;
const area = (t: number) => {
  const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((k) => G[3 * T[3 * t + i] + k]));
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
};
{
  const seen = new Uint8Array(nT);
  let flipped = 0;
  for (let s = 0; s < nT; s++) {
    if (seen[s]) continue;
    const list = [s];
    seen[s] = 1;
    let a = 0;
    for (let i = 0; i < list.length; i++) {
      a += area(list[i]);
      for (const n of nbr[list[i]]) if (!seen[n] && cls[n] === cls[s]) { seen[n] = 1; list.push(n); }
    }
    if (a < 0.01) { for (const t of list) cls[t] = 1 - cls[t]; flipped++; }
  }
  console.log(`${flipped} specks flipped`);
}

// ---- triangles into output groups
const groups = new Map<string, number[]>();
const add = (k: string, t: number) => {
  let l = groups.get(k);
  if (!l) groups.set(k, (l = []));
  l.push(t);
};
for (let t = 0; t < nT; t++) {
  if (drop[t]) continue;
  const c = centroid(t);
  const h = hubs.find((hh) => Math.abs(c[0] - hh.c[0]) < hh.half && Math.hypot(c[1] - hh.c[1], c[2] - hh.c[2]) < TYRE_R * 1.03);
  if (h) add(`${Math.hypot(c[1] - h.c[1], c[2] - h.c[2]) > TYRE_R * 0.74 ? "tyre" : "rim"}-${h.id}`, t);
  else add(cls[t] === 0 ? "paint" : "carbon", t);
}
console.log([...groups].map(([k, v]) => `${k} ${v.length}`).join(", "));

// ---- one welded, simplified mesh per group, about `origin` (the source's normals are smooth and its windings sound)
const NS = (() => {
  const n: number[] = [];
  for (const node of src.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const na = prim.getAttribute("NORMAL")!;
      const v = [0, 0, 0];
      for (let i = 0; i < na.getCount(); i++) {
        na.getElement(i, v);
        const w = [0, 1, 2].map((k) => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2]);
        // into the game frame: x and z turn with the frame
        const g = [dir * w[0], w[1], dir * w[2]];
        const l = Math.hypot(g[0], g[1], g[2]) || 1;
        n.push(g[0] / l, g[1] / l, g[2] / l);
      }
    }
  }
  return n;
})();
function geometry(key: string, budget: number, origin: [number, number, number]) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const seen = new Map<string, number>();
  for (const t of groups.get(key)!)
    for (let c = 0; c < 3; c++) {
      const v = T[3 * t + c];
      const k = `${wid[v]}|${[0, 1, 2].map((q) => NS[3 * v + q].toFixed(2)).join()}`;
      let j = seen.get(k);
      if (j === undefined) {
        seen.set(k, (j = seen.size));
        pos.push(G[3 * v] - origin[0], G[3 * v + 1] - origin[1], G[3 * v + 2] - origin[2]);
        nrm.push(NS[3 * v], NS[3 * v + 1], NS[3 * v + 2]);
      }
      idx.push(j);
    }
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

// measured in the built car (the source's own helmet shell sits on the nose): the head at the back of the cockpit
// opening, its middle level with the sides
const helmet = [0, 0.84, -0.12];
async function build(file: string, budget: (typeof BUDGET)["full"], aoSize: number) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name: string, hex: string, metal: number, rough: number): Material =>
    doc.createMaterial(name).setBaseColorFactor([...srgb(hex), 1]).setMetallicFactor(metal).setRoughnessFactor(rough);
  const M: Record<string, Material> = {
    paint: mat("paint", "#1b2a5c", 0.05, 0.42),
    carbon: mat("carbon", "#101114", 0.3, 0.5),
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
    source: { body: 'This work is based on "Oracle Red Bull F1 Car RB19 2023" by Redgrund, CC BY 4.0 (livery and logos removed)' },
    tyreRadius: TYRE_R,
    // the eye just under the helmet's top looking over the halo's front; the T-cam over the airbox behind
    cameras: { cockpit: [0, helmet[1] + 0.06, helmet[2] - 0.02], tcam: [0, 1.1, -0.58] },
    helmet,
  });
  doc.createScene("car").addChild(car);
  for (const key of ["paint", "carbon"]) car.addChild(doc.createNode(key).setMesh(meshOf(key, M[key], budget[key as "paint" | "carbon"])));
  for (const h of hubs) {
    const node = doc.createNode(`wheel-${h.id}`).setTranslation(h.c);
    node.addChild(doc.createNode(`tyre-${h.id}`).setMesh(meshOf(`tyre-${h.id}`, M.tyre, budget.tyre, h.c)));
    if (groups.has(`rim-${h.id}`)) node.addChild(doc.createNode(`rim-${h.id}`).setMesh(meshOf(`rim-${h.id}`, M.rim, budget.rim, h.c)));
    car.addChild(node);
  }
  await doc.transform(dedup(), prune());
  const out = await bakeOcclusion(io, doc, file, aoSize, BAKED);
  await out.transform(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(file, out);
  let tris = 0;
  for (const m of out.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  console.log(`${file}: ${Math.round(tris)} triangles, ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}

if (!process.env.DRY) {
  await build(resolve(OUT, "car-2023.glb"), BUDGET.full, 2048);
  await build(resolve(OUT, "car-2023-lite.glb"), BUDGET.lite, 512);
}
