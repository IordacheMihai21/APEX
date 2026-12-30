import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { PIT_PLANS, drawPits } from "./pitBuildings";

describe.each(Object.entries(PIT_PLANS))("the pits of %s", (_, plan) => {
  // in the building's own axes: x = s, y = -r, on a gentle slope
  const build = (fine: boolean) => {
    const parts: Record<string, THREE.BufferGeometry> = {};
    drawPits(plan, (s, r) => [s, -r], (x) => 20 - x * 0.02, fine, (part, g) => (parts[part] = g));
    return parts;
  };
  const full = build(true);
  it("keeps off the road, and has no broken corner", () => {
    for (const g of Object.values(full)) {
      const p = g.getAttribute("position");
      let nearest = Infinity;
      for (let i = 0; i < p.count; i++) nearest = Math.min(nearest, p.getZ(i));
      expect(nearest).toBeGreaterThan(plan.clear); // (z = -y = r; NaN fails too)
    }
  });
  it("stands on the slope, its lane facing up, and is lighter for phones", () => {
    const p = full.matt.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const over = p.getY(i) - (20 - p.getX(i) * 0.02);
      if (over < -2.6 || over > 23) throw new Error(`${over} m over the ground at s ${p.getX(i)}`);
    }
    const road = full.road?.getAttribute("position");
    if (road) {
      const d = (i: number) => [road.getX(i) - road.getX(0), road.getZ(i) - road.getZ(0)];
      expect(d(1)[1] * d(2)[0] - d(1)[0] * d(2)[1]).toBeGreaterThan(0);
    }
    expect(build(false).matt.getAttribute("position").count).toBeLessThan(p.count);
  });
});
