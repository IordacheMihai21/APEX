import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { MONZA_PODIUM, monzaPits } from "./monzaPits";

describe("Monza's pits", () => {
  const build = (fine: boolean) => {
    const parts: Record<string, THREE.BufferGeometry> = {};
    monzaPits(() => 180, fine, (part, g) => (parts[part] = g));
    return parts;
  };
  const across = (x: number, y: number) => (x + 427.2) * 0.99429 - (y + 801.1) * 0.10675;
  const full = build(true);
  it("keeps clear of the road below the podium, which hangs over the lane near the Parabolica end", () => {
    for (const g of Object.values(full)) {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) if (p.getY(i) - 180 < MONZA_PODIUM.deck - 1.2) expect(across(p.getX(i), -p.getZ(i))).toBeGreaterThan(-18.9); // (the road's edge is at -19)
    }
  });
  it("lays level ground facing up, and is lighter for phones", () => {
    const p = full.road.getAttribute("position");
    const [ax, az, bx, bz] = [p.getX(1) - p.getX(0), p.getZ(1) - p.getZ(0), p.getX(2) - p.getX(0), p.getZ(2) - p.getZ(0)];
    expect(az * bx - ax * bz).toBeGreaterThan(0);
    expect(build(false).matt.getAttribute("position").count).toBeLessThan(full.matt.getAttribute("position").count);
  });
});
