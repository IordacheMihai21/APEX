import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { VEGAS_PITS, vegasPits } from "./vegasPits";

describe("the pit building at Las Vegas", () => {
  const build = (fine: boolean) => {
    const parts: Record<string, THREE.BufferGeometry> = {};
    vegasPits(() => 600, fine, true, (part, g) => (parts[part] = g));
    return parts;
  };
  it("is as long as the map's, whole in every part, lighter for phones", () => {
    const [full, lite] = [build(true), build(false)];
    expect(Object.keys(full).sort()).toEqual(["light", "matt", "room", "sign"]);
    for (const g of Object.values(full)) expect(Array.from(g.getAttribute("position").array).every(Number.isFinite)).toBe(true);
    const p = full.matt.getAttribute("position");
    let [lo, hi, top] = [Infinity, -Infinity, 0];
    for (let i = 0; i < p.count; i++) {
      const s = (p.getX(i) - 261.7) * 0.6604 + (-p.getZ(i) + 865.7) * 0.7509;
      [lo, hi, top] = [Math.min(lo, s), Math.max(hi, s), Math.max(top, p.getY(i) - 600)];
    }
    expect(hi - lo).toBeGreaterThan(VEGAS_PITS.length);
    expect(hi - lo).toBeLessThan(VEGAS_PITS.length + 8);
    expect(top).toBeLessThan(22);
    expect(lite.matt.getAttribute("position").count).toBeLessThan(p.count);
  });
  it("keeps off the start straight, whose edge is 15 m from its front", () => {
    for (const g of Object.values(build(true))) {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) expect((p.getX(i) - 261.7) * -0.7509 + (-p.getZ(i) + 865.7) * 0.6604).toBeGreaterThan(-4);
    }
  });
});
