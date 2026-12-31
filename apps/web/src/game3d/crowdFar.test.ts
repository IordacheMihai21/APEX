import * as THREE from "three";
import { expect, test } from "vitest";
import { buildCrowd } from "./grandstand";

test("a distant stand is the same people in one draw, in the same places and shirts", () => {
  const people = Array.from({ length: 12 }, (_, k) => ({ x: k, y: 2, h: 1, face: 0 }));
  const crowd = buildCrowd(people, () => 0.5, "lite", new THREE.Vector3());
  const bodies = crowd.group.children[0] as THREE.InstancedMesh;
  expect(crowd.distant.count).toBe(12);
  expect(crowd.distant.instanceMatrix).toBe(bodies.instanceMatrix);
  expect(crowd.distant.instanceColor).toBe(bodies.instanceColor);
  expect(crowd.distant.boundingSphere!.radius).toBeGreaterThan(5);
});
