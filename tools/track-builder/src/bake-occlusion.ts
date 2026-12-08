/**
 * A car through Blender (tools/track-builder/blender/bake_ao.py): each baked mesh gets its own UVs and an occlusion
 * texture (the crevices, under the wings, round the cockpit), so the bodywork keeps its shape instead of reading as
 * moulded plastic. Without Blender the car is returned as it is. Used by the era car builds.
 */
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import type { Document, NodeIO } from "@gltf-transform/core";

const root = resolve(import.meta.dirname, "../../..");
const BLENDER = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender";
const BAKE = resolve(root, "tools/track-builder/blender/bake_ao.py");
/** the intermediate files (not in git) */
const WORK = resolve(root, "marketing/models/era/build");

/** `meshes`: the material names to bake; `recalc`: turn the faces outward first (sources wound both ways) */
export async function bakeOcclusion(io: NodeIO, doc: Document, file: string, size: number, meshes: string[], recalc = false): Promise<Document> {
  if (!existsSync(BLENDER)) {
    console.warn(`no Blender at ${BLENDER}: ${file} without baked occlusion`);
    return doc;
  }
  mkdirSync(WORK, { recursive: true });
  const name = file.split("/").pop()!.replace(".glb", "");
  const raw = resolve(WORK, `${name}.raw.glb`);
  const baked = resolve(WORK, `${name}.baked.glb`);
  const aoDir = resolve(WORK, `${name}-ao`);
  await io.write(raw, doc);
  execFileSync(BLENDER, ["--background", "--factory-startup", "--python", BAKE, "--", raw, baked, aoDir, String(size), ...meshes], {
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, BAKE_RECALC: recalc ? "1" : "0" },
  });
  const out = await io.read(baked);
  for (const m of out.getRoot().listMaterials()) {
    if (!meshes.includes(m.getName())) continue;
    const tex = out.createTexture(`ao-${m.getName()}`).setImage(readFileSync(resolve(aoDir, `${m.getName()}.png`))).setMimeType("image/png");
    m.setOcclusionTexture(tex);
  }
  return out;
}
