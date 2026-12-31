import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { spaPits } from "./spaPits";

describe("Spa's pits", () => {
  const build = (fine: boolean) => {
    const parts: Record<string, THREE.BufferGeometry> = {};
    spaPits(() => 400, fine, (part, g) => (parts[part] = g));
    return parts;
  };
  const full = build(true);
  it("keeps off the road", () => {
    for (const g of Object.values(full)) {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) expect((p.getX(i) + 153.7) * 0.8664 + (-p.getZ(i) - 938.6) * 0.4994).toBeGreaterThan(-15); // (the road's edge is at -17.4)
    }
  });
  it("lays level ground facing up, and is lighter for phones", () => {
    const p = full.road.getAttribute("position");
    const [ax, az, bx, bz] = [p.getX(1) - p.getX(0), p.getZ(1) - p.getZ(0), p.getX(2) - p.getX(0), p.getZ(2) - p.getZ(0)];
    expect(az * bx - ax * bz).toBeGreaterThan(0);
    expect(build(false).matt.getAttribute("position").count).toBeLessThan(full.matt.getAttribute("position").count);
  });
});
