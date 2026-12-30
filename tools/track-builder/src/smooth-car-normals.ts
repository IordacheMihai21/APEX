/**
 * Gives the older cars' bodywork normals worked out afresh from its shape. The models came with facets (each triangle its
 * own way up), which show in a clear coat as broken reflections. Faces that meet at less than CREASE share a normal;
 * sharper edges stay sharp. Works on the built files, after the build-car-*.ts:
 *   npx tsx tools/track-builder/src/smooth-car-normals.ts [car-2009 ...]
 */
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { NodeIO, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const root = resolve(import.meta.dirname, "../../..");
const CREASE = Math.cos((38 * Math.PI) / 180);
/** points nearer than this (m) are one point */
const WELD = 0.0003;
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

const all = ["1988", "1992", "2004", "2009", "2020", "2023"].flatMap((y) => [`car-${y}`, `car-${y}-lite`]);
for (const name of process.argv.length > 2 ? process.argv.slice(2) : all) {
  const file = resolve(process.env.OUT_DIR ?? resolve(root, "apps/web/src/game3d"), `${name}.glb`);
  const before = statSync(file).size;
  const doc = await io.read(file);
  const prims: { p: Primitive; first: number; m: number[] }[] = [];
  /** per face: its normal (by its winding), and per corner: its point and its weight (the angle there, times the area) */
  const face: number[] = [];
  const point: number[] = [];
  const weight: number[] = [];
  const points = new Map<string, number>();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || /^(tyre|rim|wheel)/.test(node.getName())) continue;
    const m = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const at = p.getAttribute("POSITION")!;
      const idx = p.getIndices()!;
      prims.push({ p, first: face.length / 3, m });
      const v = [0, 0, 0];
      const c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let f = 0; f < idx.getCount(); f += 3) {
        for (let k = 0; k < 3; k++) {
          at.getElement(idx.getScalar(f + k), v);
          for (let a = 0; a < 3; a++) c[k]![a] = m[a]! * v[0]! + m[4 + a]! * v[1]! + m[8 + a]! * v[2]! + m[12 + a]!;
          const key = c[k]!.map((x) => Math.round(x / WELD)).join();
          let id = points.get(key);
          if (id === undefined) points.set(key, (id = points.size));
          point.push(id);
        }
        const sub = (a: number[], b: number[]) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
        const e = sub(c[1]!, c[0]!);
        const g = sub(c[2]!, c[0]!);
        const n = [e[1]! * g[2]! - e[2]! * g[1]!, e[2]! * g[0]! - e[0]! * g[2]!, e[0]! * g[1]! - e[1]! * g[0]!];
        const area = Math.hypot(...n);
        face.push(...n.map((x) => (area > 0 ? x / area : 0)));
        for (let k = 0; k < 3; k++) {
          const a = sub(c[(k + 1) % 3]!, c[k]!);
          const b = sub(c[(k + 2) % 3]!, c[k]!);
          const cos = (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / (Math.hypot(...a) * Math.hypot(...b) || 1);
          weight.push(Math.acos(Math.min(1, Math.max(-1, cos))) * area);
        }
      }
    }
  }
  const fans: number[][] = Array.from({ length: points.size }, () => []);
  point.forEach((id, corner) => fans[id]!.push(corner));

  for (const { p, first, m } of prims) {
    const idx = p.getIndices()!;
    const made = new Map<string, number>();
    const from: number[] = [];
    const normals: number[] = [];
    const out = new Uint32Array(idx.getCount());
    for (let i = 0; i < idx.getCount(); i++) {
      const corner = first * 3 + i;
      const f = Math.floor(corner / 3) * 3;
      const [x, y, z] = [face[f]!, face[f + 1]!, face[f + 2]!];
      const n = [0, 0, 0];
      for (const o of fans[point[corner]!]!) {
        const g = Math.floor(o / 3) * 3;
        if (face[g]! * x + face[g + 1]! * y + face[g + 2]! * z < CREASE) continue;
        for (let k = 0; k < 3; k++) n[k]! += face[g + k]! * weight[o]!;
      }
      // (from the car's frame into the mesh's own)
      n.splice(0, 3, ...[0, 1, 2].map((c) => m[c * 4]! * n[0]! + m[c * 4 + 1]! * n[1]! + m[c * 4 + 2]! * n[2]!));
      const l = Math.hypot(...n);
      // (a face with no area keeps the model's own normal)
      if (!l) p.getAttribute("NORMAL")!.getElement(idx.getScalar(i), n);
      const q = n.map((a) => Math.round((a / (l || 1)) * 32767));
      const key = `${idx.getScalar(i)},${q.map((a) => a >> 5).join()}`;
      let id = made.get(key);
      if (id === undefined) {
        made.set(key, (id = from.length));
        from.push(idx.getScalar(i));
        normals.push(...q);
      }
      out[i] = id;
    }
    for (const semantic of p.listSemantics()) {
      const old = p.getAttribute(semantic)!;
      const size = old.getElementSize();
      const src = old.getArray()!;
      const array = semantic === "NORMAL" ? Int16Array.from(normals) : new (src.constructor as new (n: number) => typeof src)(from.length * size);
      if (semantic !== "NORMAL") from.forEach((v, i) => array.set(src.subarray(v * size, v * size + size), i * size));
      p.setAttribute(semantic, old.clone().setArray(array).setNormalized(semantic === "NORMAL" || old.getNormalized()));
      if (old.listParents().length < 2) old.dispose();
    }
    p.setIndices(idx.clone().setArray(from.length < 65535 ? Uint16Array.from(out) : out));
    if (idx.listParents().length < 2) idx.dispose();
  }
  await io.write(file, doc);
  console.log(`${name}: ${(before / 1048576).toFixed(2)} -> ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}
