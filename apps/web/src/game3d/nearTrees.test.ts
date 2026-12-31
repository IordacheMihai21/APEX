import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildNearTrees } from "./nearTrees";
import type { TreeInstance } from "./treeImpostors";

const tree = (x: number, z: number): TreeInstance => ({ kind: "plane", x, y: 0, z, height: 12, tint: 0.5 });

describe("trees next to the camera", () => {
  it("changes only the near ones in view to models, and back once passed", () => {
    const ahead = tree(0, -30);
    const far = tree(0, -300);
    const behind = tree(0, 40);
    const hidden = new Map<TreeInstance, number>();
    const parts = [{ leaves: true, colour: [1, 1, 1] as [number, number, number], geometry: new THREE.BoxGeometry(), map: new THREE.Texture() }];
    const near = buildNearTrees([ahead, far, behind], { plane: parts }, (t, by) => hidden.set(t, by), () => 1, [1, 1, 1]);
    const camera = new THREE.PerspectiveCamera(56, 16 / 9);
    near.update(0, camera);
    expect([...hidden]).toEqual([[ahead, 1]]);
    // turned round: it fades, a bit at a time
    camera.rotation.y = Math.PI;
    near.update(0.05, camera);
    expect(hidden.get(ahead)).toBeCloseTo(1 - 0.05 / 0.15);
    near.update(1, camera);
    expect(hidden.get(ahead)).toBe(0);
    expect(hidden.get(behind)).toBe(1);
    expect(hidden.has(far)).toBe(false);
  });
});
