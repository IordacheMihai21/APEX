import * as THREE from "three";
import { expect, test } from "vitest";
import { buildVehicles, parkedCar, parkingBays, teamTruck } from "./parkedVehicles";

const inBox = (_: number[], x: number, y: number) => x > 0 && x < 60 && y > 0 && y < 40;
test("cars stand inside the car park and clear of each other", () => {
  const bays = parkingBays([0, 0, 60, 0, 60, 40, 0, 40, 0, 0], inBox);
  expect(bays.length).toBeGreaterThan(60);
  for (const [x, y] of bays) expect(inBox([], x, y)).toBe(true);
  bays.forEach(([x, y], i) => bays.slice(i + 1).forEach(([u, v]) => expect(Math.abs(x - u) > 2.4 || Math.abs(y - v) > 4.8).toBe(true)));
});
test("vehicles have their real size and stand on their wheels", () => {
  for (const [g, len, high] of [[parkedCar(false), 4.6, 1.45], [parkedCar(true), 4.6, 1.75], [teamTruck(), 16.5, 4.05]] as const) {
    g.computeBoundingBox();
    const s = g.boundingBox!.getSize(new THREE.Vector3());
    expect(Math.abs(s.x - len)).toBeLessThan(0.3);
    expect(Math.abs(s.y - high)).toBeLessThan(0.1);
    expect(g.boundingBox!.min.y).toBeGreaterThan(-0.01);
  }
});
test("a car on a slope is tilted with it, the right way up", () => {
  const { group, dispose } = buildVehicles([[10, 10, 0]], [], (x) => x * 0.1);
  const m = new THREE.Matrix4();
  const [near, far] = group.children[0].children as THREE.InstancedMesh[];
  near.getMatrixAt(0, m);
  // both shapes of it stand where it is parked
  group.updateMatrixWorld(true);
  for (const mesh of [near, far]) expect(new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld).distanceTo(new THREE.Vector3(10, 1.02, -10))).toBeLessThan(0.05);
  expect(far.geometry.attributes.position.count).toBeLessThan(near.geometry.attributes.position.count * 0.7);
  const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  m.extractBasis(x, y, z);
  expect(x.y).toBeGreaterThan(0.09);
  expect(y.y).toBeGreaterThan(0.99);
  expect(m.determinant()).toBeCloseTo(1, 5);
  dispose();
});
