/**
 * The garage's 1992 car: "Williams FW14B" by RubénGM14 (RG14), CC BY 4.0
 * (https://sketchfab.com/3d-models/e84d5941fd354881abdd97ca791e8e2a). No team names or logos: the source has none (one
 * grey STL shell) and the bodywork is painted in the player's colours.
 *
 * The source has no materials, so the parts are found by position:
 * - the wheels: the four drums about the hubs (found from the wheel pieces, mirrored across the car's centre if one is
 *   welded to its upright); in each, "tyre" beyond 72 % of the radius, "rim" inside;
 * - "carbon": everything but the bodywork shell (suspension, engine, radiators, bolts), and the shell's floor and
 *   faces turned down;
 * - "paint2": the wings;
 * - "paint": the rest of the shell, which the game paints in its second colour below PAINT_SPLIT (per pixel: the
 *   STL's long triangles would cut it in a saw-tooth);
 * - dropped: the raised lettering (a period sponsor's name), rows of small pieces on one baseline.
 * Normals are smoothed across edges under 40 degrees (the STL's are per face). The materials are double-sided: the
 * STL's mirrored half is wound the other way round, so one-sided it would show the engine through the right sidepod.
 *
 * Scaled to the real car's 2.92 m wheelbase. Frame as car-f1.glb: metres, Y up, nose towards -Z, the middle of the
 * wheelbase at the origin, the ground at y = 0, wheels wheel-FL/FR/RL/RR about their hubs (+x is the car's right).
 * Root extras: cockpit cameras and the helmet's place, in the game frame.
 *
 * Input (not in git): marketing/models/era/rgfw14b.glb. Outputs: apps/web/src/game3d/car-1992.glb and car-1992-lite.glb.
 * Usage: npm run build:car-1992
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
const SRC = resolve(root, "marketing/models/era/rgfw14b.glb");
const OUT = resolve(root, "apps/web/src/game3d");
const WHEELBASE = 2.92;
const FRONT_TRACK = 1.803;
/** where the bodywork's second colour stops, metres up (the lower sidepods and the floor's edge) */
const PAINT_SPLIT = 0.3;
/** where the third colour starts, metres up: the cockpit surround and the engine cover (the sidepods stay below) */
const PAINT_TOP = 0.5;
/** the lite file's share of each mesh's triangles */
const LITE = 0.4;

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const src = await io.read(SRC);

// ---- every triangle in the source's frame (x back, y up, z across: +z is the car's left)
const P: number[] = [];
const I: number[] = [];
for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const pa = prim.getAttribute("POSITION")!;
    const base = P.length / 3;
    const v = [0, 0, 0];
    for (let i = 0; i < pa.getCount(); i++) {
      pa.getElement(i, v);
      for (let k = 0; k < 3; k++) P.push(m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]);
    }
    const ix = prim.getIndices()!;
    for (let i = 0; i < ix.getCount(); i++) I.push(base + ix.getScalar(i));
  }
}
const triCount = I.length / 3;

// ---- welded positions and the connected pieces
const keyOf = new Map<string, number>();
const welded = new Int32Array(P.length / 3);
for (let i = 0; i < welded.length; i++) {
  const k = `${P[3 * i].toFixed(4)},${P[3 * i + 1].toFixed(4)},${P[3 * i + 2].toFixed(4)}`;
  let j = keyOf.get(k);
  if (j === undefined) keyOf.set(k, (j = keyOf.size));
  welded[i] = j;
}
const parent = Int32Array.from({ length: keyOf.size }, (_, i) => i);
const find = (x: number) => {
  while (parent[x] !== x) x = parent[x] = parent[parent[x]];
  return x;
};
for (let t = 0; t < I.length; t += 3) {
  const a = find(welded[I[t]]);
  parent[find(welded[I[t + 1]])] = a;
  parent[find(welded[I[t + 2]])] = a;
}
interface Piece {
  tris: number[];
  min: number[];
  max: number[];
}
const byRoot = new Map<number, Piece>();
const pieceOf = new Int32Array(triCount);
const all = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
for (let t = 0; t < triCount; t++) {
  const r = find(welded[I[3 * t]]);
  pieceOf[t] = r;
  let p = byRoot.get(r);
  if (!p) byRoot.set(r, (p = { tris: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }));
  p.tris.push(t);
  for (let c = 0; c < 3; c++)
    for (let k = 0; k < 3; k++) {
      const x = P[3 * I[3 * t + c] + k];
      p.min[k] = Math.min(p.min[k], x);
      p.max[k] = Math.max(p.max[k], x);
      all.min[k] = Math.min(all.min[k], x);
      all.max[k] = Math.max(all.max[k], x);
    }
}
const cz = (all.min[2] + all.max[2]) / 2;
/** the bodywork shell, one piece from the front wing to the rear wing: the only part that is painted */
const mainPiece = [...byRoot.entries()].sort((a, b) => b[1].tris.length - a[1].tris.length)[0][0];
// raised lettering (a period sponsor's name on the sidepods, another word up by the roll hoop): rows of 3 or more small
// pieces sharing one baseline, i.e. the same extent along two axes. Dropped: no names reach the game
const lettering = new Set<number>();
{
  const rows = new Map<string, number[]>();
  for (const [r, p] of byRoot) {
    const size = [0, 1, 2].map((k) => p.max[k] - p.min[k]);
    if (p.tris.length > 200 || Math.max(...size) > 0.12 * (all.max[0] - all.min[0])) continue;
    for (const [a, c] of [[0, 1], [1, 2], [0, 2]]) {
      const k = `${a}:${p.min[a].toFixed(3)}:${p.max[a].toFixed(3)}|${c}:${p.min[c].toFixed(3)}:${p.max[c].toFixed(3)}`;
      rows.set(k, [...(rows.get(k) ?? []), r]);
    }
  }
  for (const row of rows.values()) if (row.length >= 3) for (const r of row) lettering.add(r);
  // flat letters on one plane (a name painted on the cockpit's back): their heights differ, so they share only the plane
  const planes = new Map<string, number[]>();
  for (const [r, p] of byRoot) {
    if (p.tris.length > 200) continue;
    for (let a = 0; a < 3; a++)
      if (p.max[a] - p.min[a] < 0.02) {
        const k = `${a}:${p.min[a].toFixed(2)}`;
        planes.set(k, [...(planes.get(k) ?? []), r]);
      }
  }
  for (const plane of planes.values()) if (plane.length >= 4) for (const r of plane) lettering.add(r);
}

// ---- the hubs: wheel pieces are as long as they are tall and stand on the ground
const wheelPieces = [...byRoot.values()].filter((p) => {
  const sx = p.max[0] - p.min[0];
  const sy = p.max[1] - p.min[1];
  return Math.abs(sx - sy) < 0.03 * sy && sy > 0.12 * (all.max[0] - all.min[0]) && p.min[1] < 0.02 * sy;
});
const midX = (all.min[0] + all.max[0]) / 2;
interface Hub {
  id: string;
  c: [number, number, number];
  r: number;
  halfWidth: number;
}
const hubs: Hub[] = [];
for (const front of [true, false]) {
  const axle = wheelPieces.filter((p) => (p.min[0] + p.max[0]) / 2 < midX === front);
  if (!axle.length) throw new Error(`no ${front ? "front" : "rear"} wheel found`);
  // the widest (the tyre), mirrored for the other side
  const p = axle.sort((a, b) => b.max[2] - b.min[2] - (a.max[2] - a.min[2]))[0];
  const c: [number, number, number] = [(p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2];
  for (const z of [c[2], 2 * cz - c[2]])
    hubs.push({ id: `${front ? "F" : "R"}${z > cz ? "L" : "R"}`, c: [c[0], c[1], z], r: (p.max[1] - p.min[1]) / 2, halfWidth: (p.max[2] - p.min[2]) / 2 });
}
const xFront = hubs[0].c[0];
const xRear = hubs[2].c[0];
const S = WHEELBASE / (xRear - xFront);
const xMid = (xFront + xRear) / 2;
/** the source is wide for its wheelbase (front track 1.88 m): narrowed to the real car's 1803 mm front track (rear 1676 mm,
 * which this leaves at 1.64 m; the bodywork comes to 1.40 m, the rules' limit between the axles) */
const WIDTH = FRONT_TRACK / (Math.abs(hubs[0].c[2] - hubs[1].c[2]) * S);
console.log(`source: ${triCount} triangles, ${byRoot.size} pieces, wheelbase ${(xRear - xFront).toFixed(2)} units, scale ${S.toFixed(5)}, width x${WIDTH.toFixed(3)}`);
/** source to game: nose (-x) to -z, the car's right (-z) to +x */
const game = (x: number, y: number, z: number): [number, number, number] => [-(z - cz) * S * WIDTH, y * S, (x - xMid) * S];

// ---- smooth normals (40 degree crease), per corner
const faceN = new Float32Array(triCount * 3);
for (let t = 0; t < triCount; t++) {
  const [a, b, c] = [I[3 * t], I[3 * t + 1], I[3 * t + 2]];
  const u = [0, 1, 2].map((k) => P[3 * b + k] - P[3 * a + k]);
  const w = [0, 1, 2].map((k) => P[3 * c + k] - P[3 * a + k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  faceN.set([n[0] / l, n[1] / l, n[2] / l], 3 * t);
}
const facesAt: number[][] = Array.from({ length: keyOf.size }, () => []);
for (let t = 0; t < triCount; t++) for (let c = 0; c < 3; c++) facesAt[welded[I[3 * t + c]]].push(t);
const COS = Math.cos((40 * Math.PI) / 180);
const cornerN = (t: number, c: number) => {
  const n = [0, 0, 0];
  for (const f of facesAt[welded[I[3 * t + c]]])
    if (faceN[3 * f] * faceN[3 * t] + faceN[3 * f + 1] * faceN[3 * t + 1] + faceN[3 * f + 2] * faceN[3 * t + 2] > COS)
      for (let k = 0; k < 3; k++) n[k] += faceN[3 * f + k];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return n.map((x) => x / l);
};

// ---- triangles into groups
const groups = new Map<string, number[]>();
const add = (k: string, t: number) => {
  let g = groups.get(k);
  if (!g) groups.set(k, (g = []));
  g.push(t);
};
const zFrontG = game(xFront, 0, cz)[2];
const zRearG = game(xRear, 0, cz)[2];
for (let t = 0; t < triCount; t++) {
  const vs = [0, 1, 2].map((c) => I[3 * t + c]);
  const c = [0, 1, 2].map((k) => (P[3 * vs[0] + k] + P[3 * vs[1] + k] + P[3 * vs[2] + k]) / 3);
  const hub = hubs.find((h) => Math.hypot(c[0] - h.c[0], c[1] - h.c[1]) < h.r * 1.03 && Math.abs(c[2] - h.c[2]) < h.halfWidth + 0.04 * h.r);
  if (hub) {
    const r = Math.min(...vs.map((v) => Math.hypot(P[3 * v] - hub.c[0], P[3 * v + 1] - hub.c[1])));
    add(`${r >= 0.72 * hub.r ? "tyre" : "rim"}-${hub.id}`, t);
    continue;
  }
  const [x, y, z] = game(c[0], c[1], c[2]);
  const ny = faceN[3 * t + 1];
  const ax = Math.abs(x);
  if (lettering.has(pieceOf[t])) continue;
  const shell = pieceOf[t] === mainPiece;
  if (z > zRearG + 0.2 && y > 0.45) add("paint2", t); // the rear wing (its elements are loose pieces)
  else if (!shell || y < 0.07 || (ny < -0.6 && y < 0.45)) add("carbon", t); // suspension, engine, floor, undersides
  else if (z < zFrontG - 0.3 && y < 0.3 && ax > 0.12) add("paint2", t); // the front wing, the nose stays
  else add("paint", t);
}
console.log([...groups].map(([k, v]) => `${k} ${v.length}`).join(", "));

/** one welded mesh per group, in the game frame about `origin`, simplified to `keep` of its triangles */
function geometry(key: string, keep: number, origin: [number, number, number]) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const seen = new Map<string, number>();
  for (const t of groups.get(key)!)
    for (let c = 0; c < 3; c++) {
      const v = I[3 * t + c];
      const g = game(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
      const s = cornerN(t, c);
      // a normal under the narrowing: scaled by the inverse
      const n0 = [-s[2] / WIDTH, s[1], s[0]];
      const nl = Math.hypot(n0[0], n0[1], n0[2]);
      const n = n0.map((x) => x / nl);
      const k = `${welded[v]}|${n.map((x) => x.toFixed(2)).join()}`;
      let j = seen.get(k);
      if (j === undefined) {
        seen.set(k, (j = seen.size));
        pos.push(g[0] - origin[0], g[1] - origin[1], g[2] - origin[2]);
        nrm.push(n[0], n[1], n[2]);
      }
      idx.push(j);
    }
  let ix = Uint32Array.from(idx);
  const Pa = Float32Array.from(pos);
  if (keep < 1) [ix] = MeshoptSimplifier.simplify(ix, Pa, 3, Math.floor((ix.length / 3) * keep) * 3, 0.005, []);
  const used = new Map<number, number>();
  const p2: number[] = [];
  const n2: number[] = [];
  const i2 = new Uint32Array(ix.length);
  ix.forEach((v, i) => {
    let j = used.get(v);
    if (j === undefined) {
      used.set(v, (j = used.size));
      p2.push(Pa[3 * v], Pa[3 * v + 1], Pa[3 * v + 2]);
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

async function build(file: string, keep: number, aoSize: number) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name: string, hex: string, metal: number, rough: number): Material =>
    // double-sided: the STL's mirrored half has its triangles wound the other way round
    doc.createMaterial(name).setBaseColorFactor([...srgb(hex), 1]).setMetallicFactor(metal).setRoughnessFactor(rough).setDoubleSided(true);
  const M: Record<string, Material> = {
    paint: mat("paint", "#f2f2ee", 0.05, 0.42),
    paint2: mat("paint2", "#1e5bc6", 0.05, 0.42),
    carbon: mat("carbon", "#101114", 0.3, 0.5),
    tyre: mat("tyre", "#1a1a1a", 0, 0.88),
    rim: mat("rim", "#2b2e34", 0.7, 0.35),
  };
  const meshOf = (key: string, material: Material, k: number, origin: [number, number, number] = [0, 0, 0]) => {
    const g = geometry(key, k, origin);
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(g.P).setBuffer(buffer))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(g.N).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(g.I).setBuffer(buffer))
      .setMaterial(material);
    return doc.createMesh(key).addPrimitive(prim);
  };
  const car = doc.createNode("car").setExtras({
    source: { body: 'This work is based on "Williams FW14B" by RubénGM14, CC BY 4.0' },
    tyreRadius: hubs[0].r * S,
    paintSplit: PAINT_SPLIT,
    // the third colour on top behind the nose, the second all over the nose: ahead of the cockpit opening (30 units back)
    paintTop: PAINT_TOP,
    paintNose: game(28, 0, cz)[2],
    // the cockpit opening runs from 30 to 50 source units back, the roll hoop is at 55
    // the eye 10 cm over the scuttle (0.69 m) so the track shows past it; the T-cam over the airbox, behind the roll hoop
    cameras: { cockpit: game(45, 30.5, cz), tcam: game(58, 46, cz) },
    helmet: game(45, 24.5, cz),
  });
  doc.createScene("car").addChild(car);
  for (const key of ["paint", "paint2", "carbon"]) if (groups.has(key)) car.addChild(doc.createNode(key).setMesh(meshOf(key, M[key], keep)));
  for (const h of hubs) {
    const hub = game(...h.c);
    const node = doc.createNode(`wheel-${h.id}`).setTranslation(hub);
    node.addChild(doc.createNode(`tyre-${h.id}`).setMesh(meshOf(`tyre-${h.id}`, M.tyre, keep, hub)));
    if (groups.has(`rim-${h.id}`)) node.addChild(doc.createNode(`rim-${h.id}`).setMesh(meshOf(`rim-${h.id}`, M.rim, keep, hub)));
    car.addChild(node);
  }
  await doc.transform(dedup(), prune());
  // the STL's halves are wound both ways: Blender turns the faces outward before it bakes
  const out = await bakeOcclusion(io, doc, file, aoSize, ["paint", "paint2", "carbon"], true);
  await out.transform(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(file, out);
  let tris = 0;
  for (const m of out.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  console.log(`${file}: ${Math.round(tris)} triangles, ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}

await build(resolve(OUT, "car-1992.glb"), 1, 2048);
await build(resolve(OUT, "car-1992-lite.glb"), LITE, 512);
