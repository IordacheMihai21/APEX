import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildSpectators, buildVerge } from "./verge";

describe("the verges", () => {
  it("stand spectators' feet on the ground, sitting or standing", () => {
    for (const pose of ["stand", "sit"] as const) {
      const { group } = buildSpectators([{ x: 0, y: 0, h: 3, face: 0.7, pose }], () => 0.5, "lite", new THREE.Vector3());
      const box = new THREE.Box3().setFromObject(group);
      expect(box.min.y).toBeGreaterThan(2.9);
      expect(box.min.y).toBeLessThan(3.12);
      expect(box.max.y).toBeGreaterThan(pose === "stand" ? 4.5 : 3.8);
      expect(box.max.y).toBeLessThan(pose === "stand" ? 4.95 : 4.3);
    }
  });
  it("draw a stretch's grass only near the camera", async () => {
    const { group } = await buildVerge([[{ x: 0, y: 0, z: 0, tint: [1, 1, 1], dist: 9 }], []], new THREE.MeshStandardMaterial(), new THREE.Vector3(0, 1, 0));
    expect(group.children).toHaveLength(1);
    const lod = group.children[0] as THREE.LOD;
    lod.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera();
    for (const [z, level] of [[10, 0], [200, 1]]) {
      camera.position.z = z;
      camera.updateMatrixWorld();
      lod.update(camera);
      expect(lod.getCurrentLevel()).toBe(level);
    }
  });
});
