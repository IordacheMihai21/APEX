/**
 * The garage's 1992 car: "Williams FW14B" by RubénGM14 (RG14), CC BY 4.0
 * (https://sketchfab.com/3d-models/e84d5941fd354881abdd97ca791e8e2a). No team names or logos: the source has none (one
 * grey STL shell) and the bodywork is painted in the player's colours.
 *
 * The source has no materials, so the parts are found by position:
 * - the wheels: the four drums about the hubs (found from the wheel pieces, mirrored across the car's centre if one is
 *   welded to its upright); in each, "tyre" beyond 72 % of the radius, "rim" inside;
 * - "carbon": everything but the bodywork shell (suspension, engine, radiators, bolts), and the shell's floor and
 *   undersides (what has more shell above it: the STL's halves are wound both ways, so a face can't tell up from down);
 * - "paint": the rest of the shell, coloured by place in the game (carF1.ts);
 * - dropped: the source's wings, flat slabs. Ours are drawn here after photographs of the real car: a front wing with a
 *   pale leading strip, twisted flaps and long low endplates in carbon; a rear wing of main plane, flap and beam;
 * - dropped: the raised lettering (a period sponsor's name), rows of small pieces on one baseline.
 * Normals are smoothed across edges under 40 degrees (the STL's are per face). The materials are double-sided: the
 * STL's mirrored half is wound the other way round, so one-sided it would show the engine through the right sidepod.
 *
 * Scaled to the real car's 2.92 m wheelbase. Frame as car-f1.glb: metres, Y up, nose towards -Z, the middle of the
 * wheelbase at the origin, the ground at y = 0, wheels wheel-FL/FR/RL/RR about their hubs (+x is the car's right).
 * Root extras: cockpit cameras and the helmet's place, in the game frame.
 *
 * Input (not in git): marketing/models/era/rgfw14b.glb. Outputs: apps/web/src/game3d/car-1992.glb and car-1992-lite.glb.
 * Usage: npm run build:car-1992 (NOAO=1 OUT_DIR=/some/folder: a quick look at the shape, without the shading)
 */
import { resolve } from "node:path";
import { statSync } from "node:fs";
import { BufferAttribute, BufferGeometry } from "three";
import { plate, rounded, wingElement } from "../../../apps/web/src/game3d/carParts";
import { bakeOcclusion } from "./bake-occlusion";
import { Document, type Material, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "../../..");
const SRC = resolve(root, "marketing/models/era/rgfw14b.glb");
const OUT = process.env.OUT_DIR ?? resolve(root, "apps/web/src/game3d");
const WHEELBASE = 2.92;
const FRONT_TRACK = 1.803;
/** the sidepods' tops, metres up: below it, their back part is in the main colour */
const PAINT_SPLIT = 0.5;
/** where the third colour starts, metres up: the cockpit's top and, higher, the airbox */
const PAINT_TOP = 0.56;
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
const sizeOf = (piece: number) => { const p = byRoot.get(piece)!; return Math.max(...[0, 1, 2].map((k) => p.max[k] - p.min[k])) * S; };
// the shell from above, for `covered`: whether more of it lies over a point
const roof: number[][] = [];
for (let t = 0; t < triCount; t++) if (pieceOf[t] === mainPiece) roof.push([0, 1, 2].flatMap((c) => game(P[3 * I[3 * t + c]], P[3 * I[3 * t + c] + 1], P[3 * I[3 * t + c] + 2])));
const covered = (x: number, y: number, z: number) =>
  roof.some((q) => {
    if (Math.max(q[1], q[4], q[7]) < y + 0.01 || Math.max(q[0], q[3], q[6]) < x || Math.min(q[0], q[3], q[6]) > x || Math.max(q[2], q[5], q[8]) < z || Math.min(q[2], q[5], q[8]) > z) return false;
    const d = (q[5] - q[8]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[2] - q[8]);
    if (Math.abs(d) < 1e-12) return false;
    const a = ((q[5] - q[8]) * (x - q[6]) + (q[6] - q[3]) * (z - q[8])) / d;
    const b = ((q[8] - q[2]) * (x - q[6]) + (q[0] - q[6]) * (z - q[8])) / d;
    return a >= 0 && b >= 0 && a + b <= 1 && a * q[1] + b * q[4] + (1 - a - b) * q[7] > y + 0.01;
  });
/** how wide (half) the nose is, from its tip back to where the wing ends */
const nose = (at: number) => Math.min(0.215, 0.075 + 0.26 * (at + 2.32));
/** the source's rear wing: loose pieces that reach up behind the rear axle */
const rearWing = new Set([...byRoot].filter(([, p]) => p.max[1] * S > 0.62 && (p.max[0] - xMid) * S > 1.6).map(([id]) => id));
const zFrontG = game(xFront, 0, cz)[2];
/** the front suspension's pieces, by where they stand: the lower wishbones on their own, the upper ones on the uprights */
const inBox = (z0: number, z1: number, x0: number, x1: number, y0: number, y1: number) =>
  new Set([...byRoot].filter(([, p]) => {
    const [a, b] = [game(p.min[0], p.min[1], p.min[2]), game(p.max[0], p.max[1], p.max[2])];
    const wide = [Math.abs(a[0]), Math.abs(b[0])].sort((u, w) => u - w);
    return [[a[2], z0], [b[2], z1], [wide[0], x0], [wide[1], x1], [a[1], y0], [b[1], y1]].every(([u, w]) => Math.abs(u - w) < 0.015);
  }).map(([id]) => id));
const wishbones = inBox(-1.77, -1.12, 0.2, 0.76, 0.12, 0.21);
const uprights = inBox(-1.77, -1.14, 0.18, 0.89, 0.18, 0.5);
if (wishbones.size !== 2 || uprights.size !== 2) throw new Error(`front suspension: ${wishbones.size} wishbones, ${uprights.size} uprights`);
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
  if (!shell && y > 0.4 && rearWing.has(pieceOf[t])) continue;
  // the front wing: what lies beside the nose
  const beside = vs.some((v) => { const q = game(P[3 * v], P[3 * v + 1], P[3 * v + 2]); return Math.abs(q[0]) > nose(q[2]) + 0.03; });
  if (shell && z < zFrontG - 0.2 && y < 0.5 && (ax > nose(z) || beside)) continue;
  // the maker's initial on each sidepod's front, a piece of its own
  if (!shell && y > 0.3 && y < 0.5 && z > -0.55 && z < -0.4 && ax > 0.4 && sizeOf(pieceOf[t]) < 0.07) continue;
  // the front wishbones' square bars: drawn anew below
  if (!shell && wishbones.has(pieceOf[t])) continue;
  if (!shell && uprights.has(pieceOf[t]) && vs.some((v) => { const q = game(P[3 * v], P[3 * v + 1], P[3 * v + 2]); return Math.abs(q[0]) < 0.3 && q[1] < 0.4; })) continue;
  if (!shell || y < 0.07 || (Math.abs(ny) > 0.6 && y < 0.3 && covered(x, y, z))) add("carbon", t); // suspension, engine, floor, undersides
  else add("paint", t);
}

// ---- the wings, right half and left
const drawn = new Map<string, BufferGeometry[]>();
const draw = (key: string, geo: BufferGeometry, where?: (z: number) => boolean) => {
  if (where) {
    const at = geo.getAttribute("position");
    const ix = [...geo.getIndex()!.array];
    geo.setIndex(ix.filter((_, i) => where((at.getZ(ix[i - (i % 3)]) + at.getZ(ix[i - (i % 3) + 1]) + at.getZ(ix[i - (i % 3) + 2])) / 3)));
  }
  drawn.set(key, [...(drawn.get(key) ?? []), geo]);
};
{
  const steps = (n: number, at: (u: number) => Parameters<typeof wingElement>[0][number]) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
  const main = () => wingElement(steps(2, (u) => ({ x: -0.7 + 1.4 * u, y: 0.1, z: -2.42, chord: 0.33, aoa: 0.05 })), 0.13, 0.05);
  draw("paint", main(), (z) => z < -2.31);
  draw("carbon", main(), (z) => z >= -2.31);
  for (const s of [-1, 1]) {
    // the front wishbones: slim streamlined legs, as on the real car, from the tub out to the upright
    for (const [from, to] of [[[0.2, 0.135, -1.745], [0.735, 0.195, -1.47]], [[0.24, 0.14, -1.155], [0.735, 0.195, -1.45]], [[0.235, 0.325, -1.55], [0.7, 0.445, -1.45]], [[0.235, 0.325, -1.18], [0.7, 0.445, -1.44]]]) {
      const ends = [from, to].map(([x, y, z]) => ({ x: s * x, y, z: z - 0.028, chord: 0.056, aoa: 0 }));
      draw("carbon", wingElement(s > 0 ? ends : ends.reverse(), 0.32, 0));
    }
    // the flap: nearly flat by the nose, twisted up towards the endplate
    const flap = steps(10, (u) => ({ x: s * (0.16 + 0.54 * u), y: 0.135 + 0.02 * u, z: -2.12, chord: 0.24 + 0.06 * u, aoa: 0.16 + 0.42 * u ** 1.5 }));
    draw("carbon", wingElement(s > 0 ? flap : flap.reverse(), 0.09, 0.05));
    const end: [number, number][] = [[-2.44, 0.05], [-1.8, 0.05], [-1.78, 0.32], [-1.86, 0.34], [-2.1, 0.27], [-2.3, 0.235], [-2.4, 0.2], [-2.44, 0.14]];
    draw("carbon", plate(s * 0.706, rounded(end, 0.07, 8), 0.011));
    // the skid under it, out to the side
    draw("carbon", wingElement(steps(1, (u) => ({ x: s * 0.72 - 0.035 + 0.07 * u, y: 0.05, z: -2.42, chord: 0.6, aoa: 0 })), 0.02, 0));
    const rear: [number, number][] = [[1.58, 0.42], [2.06, 0.42], [2.06, 0.985], [1.66, 0.985], [1.58, 0.9]];
    draw("paint2", plate(s * 0.476, rounded(rear, 0.06, 8), 0.01));
    draw("carbon", plate(s * 0.075, [[1.6, 0.36], [1.8, 0.36], [1.85, 0.6], [1.85, 0.85], [1.71, 0.85], [1.67, 0.6]], 0.012));
  }
  // the nose's flanks, cut open where the old wing met them: a wall from the wing up to the nose's own side, whose place
  // is read off the shell over the wing's height
  const HEIGHTS = [0.075, 0.13, 0.17, 0.19, 0.21, 0.23, 0.25, 0.27, 0.29, 0.31, 0.33];
  const wall: [number, number, number][][] = [];
  for (let z = -2.31; z < -1.68; z += 0.03) {
    const row = HEIGHTS.map((h) => {
      let x = 0;
      for (const q of roof)
        for (let e = 0; e < 3; e++) {
          // (each edge against the plane z, then its height against h)
          const [a, b, c] = [3 * e, 3 * ((e + 1) % 3), 3 * ((e + 2) % 3)];
          if ((q[a + 2] - z) * (q[b + 2] - z) >= 0 || (q[a + 2] - z) * (q[c + 2] - z) >= 0) continue;
          const [u, w] = [b, c].map((k) => (z - q[a + 2]) / (q[k + 2] - q[a + 2]));
          const [p1, p2] = [[b, u], [c, w]].map(([k, f]) => [q[a] + f * (q[k] - q[a]), q[a + 1] + f * (q[k + 1] - q[a + 1])]);
          if ((p1[1] - h) * (p2[1] - h) > 0 || p1[1] === p2[1]) continue;
          const at = Math.abs(p1[0] + ((h - p1[1]) / (p2[1] - p1[1])) * (p2[0] - p1[0]));
          if (at < nose(z) + 0.02 && at > nose(z) - 0.06 && at > x) x = at;
        }
      return x;
    });
    // (where the hole is, straight on from the nearest height that has a side; above the top, along the last one's edge)
    const has = row.flatMap((x, i) => (x ? [i] : []));
    if (!has.length) continue;
    const near = (i: number) => has.reduce((b, j) => (Math.abs(j - i) < Math.abs(b - i) ? j : b));
    const top = has[has.length - 1];
    wall.push(row.map((_, i) => [row[near(i)] - 0.002, HEIGHTS[Math.min(i, top)], z]));
  }
  for (const s of [-1, 1]) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(Float32Array.from(wall.flatMap((l) => l.flatMap(([x, y, z]) => [s * x, y, z]))), 3));
    const n = HEIGHTS.length;
    geo.setIndex(wall.slice(1).flatMap((l, i) => l.slice(1).flatMap((_, k) => {
      const [a, b, c, d] = [i * n + k, i * n + k + 1, (i + 1) * n + k, (i + 1) * n + k + 1];
      return s > 0 ? [a, b, c, c, b, d] : [a, c, b, c, d, b];
    })));
    geo.computeVertexNormals();
    draw("paint", geo);
  }
  const across = (y: number, z: number, chord: number, aoa: number, thick = 0.12) => wingElement(steps(2, (u) => ({ x: -0.472 + 0.944 * u, y, z, chord, aoa })), thick, 0.06);
  draw("paint", across(0.83, 1.64, 0.29, 0.2));
  draw("paint", across(0.9, 1.89, 0.15, 0.62, 0.1));
  draw("paint", across(0.53, 1.71, 0.18, 0.12));
}
console.log([...groups].map(([k, v]) => `${k} ${v.length}`).join(", "));

/** one welded mesh per group, in the game frame about `origin`, simplified to `keep` of its triangles */
function geometry(key: string, keep: number, origin: [number, number, number]) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const seen = new Map<string, number>();
  for (const t of groups.get(key) ?? [])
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
  for (const g of drawn.get(key) ?? []) {
    const base = pos.length / 3;
    for (const v of g.getAttribute("position").array) pos.push(v);
    for (const v of g.getAttribute("normal").array) nrm.push(v);
    for (const v of g.getIndex()!.array) idx.push(base + v);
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
    // the front half in the second colour, back to here
    paintTop: PAINT_TOP,
    paintNose: 0.2,
    // the cockpit opening runs from 30 to 50 source units back, the roll hoop is at 55
    // the eye 10 cm over the scuttle (0.69 m) so the track shows past it; the T-cam over the airbox, behind the roll hoop
    cameras: { cockpit: game(45, 30.5, cz), tcam: game(58, 46, cz) },
    helmet: game(45, 24.5, cz),
  });
  doc.createScene("car").addChild(car);
  for (const key of ["paint", "paint2", "carbon"]) if (groups.has(key) || drawn.has(key)) car.addChild(doc.createNode(key).setMesh(meshOf(key, M[key], keep)));
  for (const h of hubs) {
    const hub = game(...h.c);
    const node = doc.createNode(`wheel-${h.id}`).setTranslation(hub);
    node.addChild(doc.createNode(`tyre-${h.id}`).setMesh(meshOf(`tyre-${h.id}`, M.tyre, keep, hub)));
    if (groups.has(`rim-${h.id}`)) node.addChild(doc.createNode(`rim-${h.id}`).setMesh(meshOf(`rim-${h.id}`, M.rim, keep, hub)));
    car.addChild(node);
  }
  await doc.transform(dedup(), prune());
  // the STL's halves are wound both ways: Blender turns the faces outward before it bakes
  const out = process.env.NOAO ? doc : await bakeOcclusion(io, doc, file, aoSize, ["paint", "paint2", "carbon"], true);
  await out.transform(textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(file, out);
  let tris = 0;
  for (const m of out.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  console.log(`${file}: ${Math.round(tris)} triangles, ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}

await build(resolve(OUT, "car-1992.glb"), 1, 2048);
if (!process.env.NOAO) await build(resolve(OUT, "car-1992-lite.glb"), LITE, 512);
