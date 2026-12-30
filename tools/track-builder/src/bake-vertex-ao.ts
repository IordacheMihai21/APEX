/**
 * Gives the 2026 car its occlusion, one byte a vertex (_AO): its body is one dense mesh, so it needs no texture. The
 * other cars carry theirs as a texture (bake-occlusion.ts). Works on the built files, after build-car-f1.ts:
 *   npx tsx tools/track-builder/src/bake-vertex-ao.ts
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { NodeIO, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const root = resolve(import.meta.dirname, "../../..");
const BLENDER = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender";
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

for (const name of ["car-f1", "car-f1-lite"]) {
  const file = resolve(root, `apps/web/src/game3d/${name}.glb`);
  const doc = await io.read(file);
  const dir = mkdtempSync(join(tmpdir(), "ao-"));
  const prims: Primitive[] = [];
  for (const node of doc.getRoot().listNodes()) {
    // (the wheels turn: they shade nothing)
    const mesh = node.getMesh();
    if (!mesh || /^(tyre|rim)-/.test(node.getName())) continue;
    const m = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const at = p.getAttribute("POSITION")!;
      const pos = new Float32Array(at.getCount() * 3);
      const v = [0, 0, 0];
      for (let i = 0; i < at.getCount(); i++) {
        at.getElement(i, v);
        for (let k = 0; k < 3; k++) pos[i * 3 + k] = m[k]! * v[0]! + m[4 + k]! * v[1]! + m[8 + k]! * v[2]! + m[12 + k]!;
      }
      writeFileSync(join(dir, `${prims.length}.pos`), pos);
      writeFileSync(join(dir, `${prims.length}.idx`), Uint32Array.from(p.getIndices()!.getArray()!));
      prims.push(p);
    }
  }
  execFileSync(BLENDER, ["--background", "--factory-startup", "--python", resolve(root, "tools/track-builder/blender/bake_vertex_ao.py"), "--", dir], { stdio: ["ignore", "inherit", "inherit"] });
  prims.forEach((p, i) => {
    if (p.getMaterial()?.getName() !== "body") return;
    const ao = new Uint8Array(readFileSync(join(dir, `${i}.ao`)));
    p.setAttribute("_AO", doc.createAccessor().setType("SCALAR").setNormalized(true).setArray(ao).setBuffer(doc.getRoot().listBuffers()[0]!));
  });
  rmSync(dir, { recursive: true });
  await io.write(file, doc);
  console.log(`${file}: ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}
