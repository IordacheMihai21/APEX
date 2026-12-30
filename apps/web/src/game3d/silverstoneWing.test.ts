import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { WING_LENGTH, silverstoneWing, wingRoof } from "./silverstoneWing";

const build = (fine: boolean) => {
  const parts: Record<string, THREE.BufferGeometry> = {};
  silverstoneWing(() => 100, fine, (part, g) => (parts[part] = g));
  return parts;
};

describe("the Wing at Silverstone", () => {
  it("rises to its 30 m tip over the pit lane's level and stands on the ground", () => {
    const { matt } = build(true);
    matt.computeBoundingBox();
    expect(matt.boundingBox!.max.y).toBeCloseTo(130, 0);
    expect(matt.boundingBox!.min.y).toBeLessThan(100);
  });
  it("has the photographs' fold over the bridge, and falls to two storeys towards Abbey", () => {
    expect(wingRoof(126)).toBeGreaterThan(wingRoof(92) + 5);
    expect(wingRoof(126)).toBeGreaterThan(wingRoof(172) + 9);
    expect(wingRoof(WING_LENGTH)).toBeLessThan(14);
  });
  it("is whole in every part, without a broken number, and lighter for phones", () => {
    const [full, lite] = [build(true), build(false)];
    for (const g of Object.values(full)) expect(Array.from(g.getAttribute("position").array).every(Number.isFinite)).toBe(true);
    expect(Object.keys(full).sort()).toEqual(["glass", "light", "matt", "room"]);
    expect(lite.matt.getAttribute("position").count).toBeLessThan(full.matt.getAttribute("position").count);
  });
});
