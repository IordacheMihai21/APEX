import * as THREE from "three";
import { expect, it } from "vitest";
import { cutIntoSections, joinStill } from "./sections";

const triangles = (g: THREE.Group) => (g.children as THREE.Mesh[]).reduce((n, m) => n + ((m.geometry.index ?? m.geometry.getAttribute("position")).count / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1), 0);

it("cuts a lap-long mesh into sections with the same triangles, each knowing where it is", () => {
  for (const flat of [false, true]) {
    const group = new THREE.Group();
    const plane = new THREE.PlaneGeometry(2000, 1000, 100, 50).rotateX(-Math.PI / 2);
    const whole = new THREE.Mesh(flat ? plane.toNonIndexed() : plane, new THREE.MeshBasicMaterial());
    whole.castShadow = true;
    group.add(whole);
    cutIntoSections(group, (x) => x);
    expect(group.children.length).toBeGreaterThan(20);
    expect(triangles(group)).toBe(10000);
    for (const m of group.children as THREE.Mesh[]) {
      expect(m.castShadow).toBe(true);
      expect(m.geometry.boundingSphere!.radius).toBeLessThan(320);
    }
  }
});

it("keeps every instance's place and colour", () => {
  const group = new THREE.Group();
  const all = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1000);
  for (let k = 0; k < 1000; k++) {
    all.setMatrixAt(k, new THREE.Matrix4().setPosition(k * 2, 0, 0));
    all.setColorAt(k, new THREE.Color(k / 1000, 0, 0));
  }
  group.add(all);
  cutIntoSections(group, (x) => x);
  expect(group.children).toHaveLength(10);
  const at = new THREE.Matrix4();
  const colour = new THREE.Color();
  const seen = new Set<number>();
  for (const m of group.children as THREE.InstancedMesh[])
    for (let n = 0; n < m.count; n++) {
      m.getMatrixAt(n, at);
      m.getColorAt(n, colour);
      const k = at.elements[12] / 2;
      seen.add(k);
      expect(colour.r).toBeCloseTo(k / 1000, 5);
    }
  expect(seen.size).toBe(1000);
});

it("leaves small, short and see-through meshes whole", () => {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshBasicMaterial()));
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(100, 100, 100, 100), new THREE.MeshBasicMaterial()));
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000, 100, 100), new THREE.MeshBasicMaterial({ transparent: true })));
  const before = [...group.children];
  cutIntoSections(group, (x) => x);
  expect(group.children).toEqual(before);
});

it("joins the still parts of a group by material, each where it stood, and leaves the rest", () => {
  const holder = new THREE.Group();
  holder.position.set(100, 0, 0);
  const steel = new THREE.MeshBasicMaterial();
  const inner = new THREE.Group();
  inner.position.y = 5;
  const [a, b] = [new THREE.Mesh(new THREE.BoxGeometry(), steel), new THREE.Mesh(new THREE.BoxGeometry(), steel)];
  a.position.x = -3;
  inner.add(b);
  const cloth = new THREE.MeshBasicMaterial();
  cloth.onBeforeCompile = () => {};
  const flags = [new THREE.Mesh(new THREE.PlaneGeometry(), cloth), new THREE.Mesh(new THREE.PlaneGeometry(), cloth)];
  holder.add(a, inner, ...flags);
  joinStill(holder, (x) => x);
  const joined = holder.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && m.material === steel);
  expect(joined).toHaveLength(1);
  joined[0].geometry.computeBoundingBox();
  expect(joined[0].geometry.boundingBox!.min.toArray()).toEqual([-3.5, -0.5, -0.5]);
  expect(joined[0].geometry.boundingBox!.max.toArray()).toEqual([0.5, 5.5, 0.5]);
  expect(flags.every((f) => f.parent === holder)).toBe(true);
});
