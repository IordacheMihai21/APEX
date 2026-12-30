import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { fitShadow, patchFarShadows } from "./lapLight";

describe("the far shadow map", () => {
  it("holds the whole circuit, whatever the sun's height", () => {
    const lap = Array.from({ length: 60 }, (_, i) => new THREE.Vector3(Math.cos(i / 9.5) * 600 + 200, (i % 7) * 6, Math.sin(i / 9.5) * 350));
    for (const up of [0.15, 0.6, 0.98]) {
      const { position, centre, box } = fitShadow(lap, new THREE.Vector3(Math.sqrt(1 - up * up), up, 0), 90);
      const cam = new THREE.OrthographicCamera(box.left, box.right, box.top, box.bottom, box.near, box.far);
      cam.position.copy(position);
      cam.lookAt(centre);
      cam.updateMatrixWorld(true);
      for (const p of lap) {
        const q = p.clone().project(cam);
        expect(Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z))).toBeLessThan(1);
      }
    }
  });
  it("finds three.js's light loop (importing the module patches it), and patches it only once", () => {
    const once = patchFarShadows(THREE.ShaderChunk.lights_fragment_begin);
    expect(once).toContain("directionalShadowMap[ 1 ]");
    expect((once.match(/#if/g) ?? []).length).toBe((once.match(/#endif/g) ?? []).length);
  });
});
