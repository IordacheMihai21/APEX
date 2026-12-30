import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { SPIELBERG_PITS, spielbergPits } from "./spielbergPits";

describe("the pit building at Spielberg", () => {
  const build = (fine: boolean) => {
    const parts: Record<string, THREE.BufferGeometry> = {};
    spielbergPits(() => 680, fine, (part, g) => (parts[part] = g));
    return parts;
  };
  it("is whole in every part, off the road, and lighter for phones", () => {
    const [full, lite] = [build(true), build(false)];
    expect(Object.keys(full).sort()).toEqual(["glass", "light", "matt", "rail", "road", "room", "sign"]);
    for (const g of Object.values(full)) {
      const p = g.getAttribute("position");
      expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
      for (let i = 0; i < p.count; i++) {
        const [x, y] = [p.getX(i) - 91.7, -p.getZ(i) + 397.6];
        expect(x * 0.9648 + y * 0.263).toBeLessThan(SPIELBERG_PITS.length + 8);
        expect(x * -0.263 + y * 0.9648).toBeGreaterThan(-13.4); // (the road's edge is 14.5 m out)
        expect(p.getY(i) - 680).toBeLessThan(19);
      }
    }
    expect(lite.matt.getAttribute("position").count).toBeLessThan(full.matt.getAttribute("position").count);
  });
});
