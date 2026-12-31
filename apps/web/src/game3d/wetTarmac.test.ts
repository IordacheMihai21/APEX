import * as THREE from "three";
import { expect, test } from "vitest";
import { patchyTarmac } from "./textures";

const shader = (mirrors: boolean) => {
  const mat = new THREE.MeshStandardMaterial();
  patchyTarmac(mat, true, true, undefined, mirrors);
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(sh as never, null as never);
  return { code: sh.fragmentShader, key: mat.customProgramCacheKey() };
};

test("a wet road is see-through only where the reflections read its alpha", () => {
  expect(shader(true).code).toContain("gl_FragColor.a = 1.0 - water");
  expect(shader(false).code).not.toContain("gl_FragColor.a = 1.0 - water");
  expect(shader(true).key).not.toBe(shader(false).key);
});
