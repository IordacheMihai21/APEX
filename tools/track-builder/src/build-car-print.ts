/**
 * The garage's 2004 and 2020 cars, from scale-model files for 3D printing by Porterito27 (Printables), CC BY 4.0, both
 * marked by the author as their own original creation:
 * - 2004: "F1 BMW Williams FW26 2004" (https://www.printables.com/model/1051127-f1-bmw-williams-fw26-2004);
 * - 2020: "F1 Mercedes W11 2020" (https://www.printables.com/model/1087865-f1-mercedes-w11-2020).
 * No names or logos: the files are bare grey geometry, painted in the player's colours.
 *
 * Each source is one OBJ mesh (Z up) without materials, so the parts are found by position:
 * - the wheels: the four drums about the hubs (from the tyres' contact patches, the radius from the tyre's top); in
 *   each, "tyre" beyond 74 % of the radius, "rim" inside;
 * - "paint2": the wings (the front wing outboard of the nose, the rear wing over the gearbox);
 * - "carbon": the floor and the faces turned down;
 * - "paint": the rest of the bodywork.
 * Normals are smoothed across edges under 40 degrees; the materials are double-sided. A model sitting turned a little
 * about the vertical (the 2004 file, by 9 degrees) is squared up on its tyres.
 *
 * Scaled to the real wheelbase, then narrowed to the rules' overall width (the print models' tyres stick out). Frame as car-f1.glb: metres, Y up, nose towards -Z, the middle of the wheelbase
 * at the origin, the ground at y = 0, wheels wheel-FL/FR/RL/RR about their hubs (+x is the car's right).
 *
 * Input (not in git): marketing/models/era/dl/{fw26,w11}/*.obj. Outputs: apps/web/src/game3d/car-{2004,2020}{,-lite}.glb.
 * Usage: npm run build:car-print -- 2004|2020, then npm run build:car-smooth -- car-2004 (or car-2020)
 */
import { resolve } from "node:path";
import { readFileSync, statSync } from "node:fs";
import { bakeOcclusion } from "./bake-occlusion";
import { Document, type Material, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const CARS = {
  "2004": { obj: "fw26/williams-fw26-v7.obj", width: 1.8, wheelbase: 3.14, helmet: [0, 0.77, 0.06], title: "F1 BMW Williams FW26 2004", url: "https://www.printables.com/model/1051127-f1-bmw-williams-fw26-2004" },
  "2020": { obj: "w11/w11-20.obj", width: 2.0, wheelbase: 3.73, helmet: [0, 0.81, -0.36], title: "F1 Mercedes W11 2020", url: "https://www.printables.com/model/1087865-f1-mercedes-w11-2020" },
} as const;
const id = process.argv[2] as keyof typeof CARS;
const CAR = CARS[id];
if (!CAR) throw new Error(`usage: build-car-print.ts ${Object.keys(CARS).join("|")}`);

const root = resolve(import.meta.dirname, "../../..");
const OUT = resolve(root, "apps/web/src/game3d");
const BAKED = ["paint", "paint2", "carbon"];
const BUDGET = {
  full: { paint: 90_000, paint2: 30_000, carbon: 90_000, rim: 8_000, tyre: 4_000 },
  lite: { paint: 30_000, paint2: 10_000, carbon: 26_000, rim: 2_000, tyre: 1_200 },
};

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

// ---- the OBJ (positions and faces only; Z up, fanned into triangles)
const raw: number[] = [];
const T: number[] = [];
for (const line of readFileSync(resolve(root, "marketing/models/era/dl", CAR.obj), "utf8").split("\n")) {
  if (line.startsWith("v ")) {
    const [, x, y, z] = line.trim().split(/\s+/).map(Number);
    raw.push(x, z, -y); // Z up to Y up
  } else if (line.startsWith("f ")) {
    const f = line.trim().split(/\s+/).slice(1).map((s) => parseInt(s, 10) - 1);
    for (let i = 1; i + 1 < f.length; i++) T.push(f[0], f[i], f[i + 1]);
  }
}
const nV = raw.length / 3;
const nT = T.length / 3;

// ---- the frame (only vertices the faces use: the files carry stray points)
const used = new Uint8Array(nV);
for (const v of T) used[v] = 1;
let [x0, x1, y0, z0, z1] = [0, 0, 0, 0, 0];
const bounds = () => {
  [x0, x1, y0, z0, z1] = [Infinity, -Infinity, Infinity, Infinity, -Infinity];
  for (let i = 0; i < nV; i++) {
    if (!used[i]) continue;
    x0 = Math.min(x0, raw[3 * i]); x1 = Math.max(x1, raw[3 * i]);
    y0 = Math.min(y0, raw[3 * i + 1]);
    z0 = Math.min(z0, raw[3 * i + 2]); z1 = Math.max(z1, raw[3 * i + 2]);
  }
};
bounds();
// the long axis must be z: if the source runs along x, swap x and z (a quarter turn)
const alongX = x1 - x0 > z1 - z0;
if (alongX) {
  for (let i = 0; i < raw.length; i += 3) [raw[i], raw[i + 2]] = [-raw[i + 2], raw[i]];
  bounds();
}
// contact patches, per quadrant (the cars sit with rake, so each tyre has its own lowest point): outboard vertices
// within 0.4 % of the length of that tyre's lowest
let box: { min: number[]; max: number[]; outer: number }[] = [];
const patches = () => {
  const xm = (x0 + x1) / 2;
  const zh = (z0 + z1) / 2;
  const quadOf = (i: number) => (Math.abs(raw[3 * i] - xm) < 0.25 * (x1 - x0) ? -1 : (raw[3 * i + 2] < zh ? 0 : 2) + (raw[3 * i] > xm ? 1 : 0));
  const lowest = [Infinity, Infinity, Infinity, Infinity];
  for (let i = 0; i < nV; i++) { const q = used[i] ? quadOf(i) : -1; if (q >= 0) lowest[q] = Math.min(lowest[q], raw[3 * i + 1]); }
  // the contact line (vertices within 0.4 % of the length of the lowest): its z, and its x extent (the tread); then the
  // tyre's outer face, the outermost point of its lower part (within 3 % of the length either way, 2 % up). Each hub
  // is half the axle's widest tread in from the outer face (inboard, the floor's edge sits as low as the tyres)
  const zs = [0, 0, 0, 0];
  const ns = [0, 0, 0, 0];
  const ext = [0, 1, 2, 3].map(() => [Infinity, -Infinity]);
  for (let i = 0; i < nV; i++) {
    const q = used[i] ? quadOf(i) : -1;
    if (q < 0 || raw[3 * i + 1] > lowest[q] + 0.004 * (z1 - z0)) continue;
    zs[q] += raw[3 * i + 2];
    ns[q]++;
    ext[q] = [Math.min(ext[q][0], raw[3 * i]), Math.max(ext[q][1], raw[3 * i])];
  }
  const outer = [0, 0, 0, 0];
  for (let i = 0; i < nV; i++) {
    const q = used[i] ? quadOf(i) : -1;
    if (q < 0 || raw[3 * i + 1] > lowest[q] + 0.02 * (z1 - z0) || Math.abs(raw[3 * i + 2] - zs[q] / ns[q]) > 0.03 * (z1 - z0)) continue;
    outer[q] = Math.max(outer[q], Math.abs(raw[3 * i] - xm));
  }
  box = [0, 1, 2, 3].map((q) => {
    const tread = Math.max(ext[q & 2][1] - ext[q & 2][0], ext[(q & 2) + 1][1] - ext[(q & 2) + 1][0]);
    const sign = q & 1 ? 1 : -1;
    const x = xm + sign * (outer[q] - tread / 2);
    return { min: [x - tread / 2, lowest[q], zs[q] / ns[q]], max: [x + tread / 2, lowest[q], zs[q] / ns[q]], outer: xm + sign * outer[q] };
  });
};
const mid = (q: number, k: number) => (box[q].min[k] + box[q].max[k]) / 2;
patches();
// a model can sit turned a little about the vertical: square it up on the line from front to rear patches (left and
// right outer faces averaged, so the rear tyres being wider than the front ones cancels out)
const yaw = (Math.atan2(box[2].outer - box[0].outer, mid(2, 2) - mid(0, 2)) + Math.atan2(box[3].outer - box[1].outer, mid(3, 2) - mid(1, 2))) / 2;
{
  const [c, s, xc, zc] = [Math.cos(yaw), Math.sin(yaw), (x0 + x1) / 2, (z0 + z1) / 2];
  for (let i = 0; i < raw.length; i += 3) {
    const [dx, dz] = [raw[i] - xc, raw[i + 2] - zc];
    [raw[i], raw[i + 2]] = [xc + dx * c - dz * s, zc + dx * s + dz * c];
  }
  bounds();
  patches();
}
const xMidRaw = (x0 + x1) / 2;
const len = z1 - z0;
const zA = (mid(0, 2) + mid(1, 2)) / 2;
const zB = (mid(2, 2) + mid(3, 2)) / 2;
// scaled to the real wheelbase, then narrowed to the rules' width if the model's tyres stick out further
const S = CAR.wheelbase / (zB - zA);
const WIDTH = Math.min(1, CAR.width / ((x1 - x0) * S));
// the nose is the end whose low parts span the car's width (the front wing)
const lowWidth = (za: number, zb: number) => {
  let w = 0;
  for (let i = 0; i < nV; i++) if (used[i] && raw[3 * i + 2] >= za && raw[3 * i + 2] <= zb && (raw[3 * i + 1] - y0) * S < 0.25) w = Math.max(w, Math.abs(raw[3 * i] - xMidRaw));
  return w;
};
const end = 0.25 / S;
const dir = lowWidth(z0, z0 + end) > lowWidth(z1 - end, z1) ? 1 : -1;
const zMidRaw = (zA + zB) / 2;
const G = new Float32Array(raw.length);
for (let i = 0; i < raw.length; i += 3) G.set([dir * (raw[i] - xMidRaw) * S * WIDTH, (raw[i + 1] - y0) * S, dir * (raw[i + 2] - zMidRaw) * S], i);
const zFg = -CAR.wheelbase / 2;
const zRg = CAR.wheelbase / 2;
// per wheel: the patch's x extent (the tread), and the tyre's top over its middle (open wheels: nothing above it)
const hubs = [0, 1, 2, 3].map((q) => {
  const bx = box[q];
  const gx = [bx.min[0], bx.max[0]].map((x) => dir * (x - xMidRaw) * S * WIDTH);
  const xc = (gx[0] + gx[1]) / 2;
  const zq = dir * (mid(q, 2) - zMidRaw) * S;
  const ground = (bx.min[1] - y0) * S;
  let top = 0;
  for (let i = 0; i < nV; i++)
    if (used[i] && Math.abs(G[3 * i] - xc) < 0.06 && Math.abs(G[3 * i + 2] - zq) < 0.05 && G[3 * i + 1] < 0.9) top = Math.max(top, G[3 * i + 1]);
  const r = (top - ground) / 2;
  const id = `${zq < 0 ? "F" : "R"}${xc > 0 ? "R" : "L"}`;
  // the tread is narrower than the tyre's shoulders: widen it a little
  return { id, c: [xc, ground + r, zq] as [number, number, number], r, half: Math.max(0.16, Math.abs(gx[1] - gx[0]) / 2 + 0.04) };
});
// both tyres of an axle are the same size (a steered or bulged tyre can hide its top from the search)
for (const h of hubs) {
  const r = Math.max(...hubs.filter((o) => o.id[0] === h.id[0]).map((o) => o.r));
  h.c[1] += r - h.r;
  h.r = r;
}
console.log(`${id}: ${nT} triangles, ${alongX ? "along x, " : ""}nose ${dir > 0 ? "-z" : "+z"}, scale ${S.toFixed(4)}, width x${WIDTH.toFixed(3)}, yaw ${((yaw * 180) / Math.PI).toFixed(1)} deg, length ${(len * S).toFixed(2)} m`);
console.log(hubs.map((h) => `${h.id} ${h.c.map((x) => x.toFixed(2)).join(" ")} r${h.r.toFixed(3)} w${(2 * h.half).toFixed(2)}`).join(" | "));

// ---- welded vertices, face normals (each file is one welded shell, so loose parts cannot be told apart)
const keyOf = new Map<string, number>();
const wid = new Int32Array(nV);
for (let i = 0; i < nV; i++) {
  const k = `${G[3 * i].toFixed(4)},${G[3 * i + 1].toFixed(4)},${G[3 * i + 2].toFixed(4)}`;
  let j = keyOf.get(k);
  if (j === undefined) keyOf.set(k, (j = keyOf.size));
  wid[i] = j;
}
const faceN = new Float32Array(nT * 3);
for (let t = 0; t < nT; t++) {
  const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((k) => G[3 * T[3 * t + i] + k]));
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  faceN.set([n[0] / l, n[1] / l, n[2] / l], 3 * t);
}

// ---- the cockpit: the airbox is the highest point on the centreline between the axles (the T-cam's place); the
// helmet was measured in the built car: at the back of the cockpit opening, its middle level with the sides
let air = { y: 0, z: 0 };
for (let i = 0; i < G.length; i += 3) if (Math.abs(G[i]) < 0.08 && G[i + 2] > zFg + 0.8 && G[i + 2] < zRg - 0.8 && G[i + 1] > air.y) air = { y: G[i + 1], z: G[i + 2] };
const helmet = [...CAR.helmet];
console.log(`airbox top ${air.y.toFixed(2)} m at z ${air.z.toFixed(2)}; helmet at ${helmet.map((x) => x.toFixed(2)).join(" ")}`);

// ---- triangles into groups
const groups = new Map<string, number[]>();
const add = (k: string, t: number) => {
  let l = groups.get(k);
  if (!l) groups.set(k, (l = []));
  l.push(t);
};
for (let t = 0; t < nT; t++) {
  const c = [0, 1, 2].map((k) => (G[3 * T[3 * t] + k] + G[3 * T[3 * t + 1] + k] + G[3 * T[3 * t + 2] + k]) / 3);
  const h = hubs.find((hh) => Math.abs(c[0] - hh.c[0]) < hh.half && Math.hypot(c[1] - hh.c[1], c[2] - hh.c[2]) < hh.r * 1.03);
  if (h) {
    add(`${Math.hypot(c[1] - h.c[1], c[2] - h.c[2]) > h.r * 0.74 ? "tyre" : "rim"}-${h.id}`, t);
    continue;
  }
  const [x, y, z] = c;
  const ax = Math.abs(x);
  if (z > zRg + 0.15 && y > 0.4) add("paint2", t); // the rear wing
  else if (z < zFg - 0.2 && y < 0.32 && ax > 0.14) add("paint2", t); // the front wing, the nose stays
  else if (y < 0.06 || (faceN[3 * t + 1] < -0.6 && y < 0.4)) add("carbon", t);
  else add("paint", t);
}
console.log([...groups].map(([k, v]) => `${k} ${v.length}`).join(", "));

// ---- one welded, smoothed, simplified mesh per group, about `origin`
const around = new Map<number, number[]>();
for (let t = 0; t < nT; t++) for (let c = 0; c < 3; c++) { const w = wid[T[3 * t + c]]; const l = around.get(w); if (l) l.push(t); else around.set(w, [t]); }
const COS = Math.cos((40 * Math.PI) / 180);
function geometry(key: string, budget: number, origin: [number, number, number]) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const seen = new Map<string, number>();
  for (const t of groups.get(key)!)
    for (let c = 0; c < 3; c++) {
      const v = T[3 * t + c];
      const n = [0, 0, 0];
      for (const f of around.get(wid[v])!) {
        const d = faceN[3 * f] * faceN[3 * t] + faceN[3 * f + 1] * faceN[3 * t + 1] + faceN[3 * f + 2] * faceN[3 * t + 2];
        if (d > COS) for (let k = 0; k < 3; k++) n[k] += faceN[3 * f + k];
      }
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      const nn = n.map((x) => x / l);
      const k = `${wid[v]}|${nn.map((x) => x.toFixed(2)).join()}`;
      let j = seen.get(k);
      if (j === undefined) {
        seen.set(k, (j = seen.size));
        pos.push(G[3 * v] - origin[0], G[3 * v + 1] - origin[1], G[3 * v + 2] - origin[2]);
        nrm.push(nn[0], nn[1], nn[2]);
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

async function build(file: string, budget: (typeof BUDGET)["full"], aoSize: number) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name: string, hex: string, metal: number, rough: number): Material =>
    doc.createMaterial(name).setBaseColorFactor([...srgb(hex), 1]).setMetallicFactor(metal).setRoughnessFactor(rough).setDoubleSided(true);
  const M: Record<string, Material> = {
    paint: mat("paint", "#f2f2ee", 0.05, 0.42),
    paint2: mat("paint2", "#1b2a5c", 0.05, 0.42),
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
    source: { body: `This work is based on "${CAR.title}" by Porterito27, CC BY 4.0` },
    tyreRadius: Math.max(...hubs.map((h) => h.r)),
    // the eye just under the helmet's top; the T-cam over the airbox
    cameras: { cockpit: [0, helmet[1] + 0.06, helmet[2] - 0.02], tcam: [0, air.y + 0.09, air.z - 0.12] },
    helmet,
  });
  doc.createScene("car").addChild(car);
  for (const key of ["paint", "paint2", "carbon"] as const) if (groups.has(key)) car.addChild(doc.createNode(key).setMesh(meshOf(key, M[key], budget[key])));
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
  await build(resolve(OUT, `car-${id}.glb`), BUDGET.full, 2048);
  await build(resolve(OUT, `car-${id}-lite.glb`), BUDGET.lite, 512);
}
