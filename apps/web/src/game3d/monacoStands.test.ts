import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildGrandstand } from "./grandstand";
import { MONACO_STANDS } from "./monacoStands";

describe("Monaco's grandstands", () => {
  it("each have their own stretch of the lap, none overlapping another on the same side", () => {
    for (const side of ["left", "right"]) {
      const on = MONACO_STANDS.filter((s) => s.side === side).sort((a, b) => a.from - b.from);
      on.forEach((s, i) => {
        expect(s.to).toBeGreaterThan(s.from);
        expect(s.to).toBeLessThan(3337);
        if (i) expect(s.from).toBeGreaterThanOrEqual(on[i - 1].to);
      });
    }
  });
  it("are open scaffolding: no concrete behind the front wall, legs down past the ground", () => {
    const stand = buildGrandstand([0, 0, 25, 0, 25, 12, 0, 12], [0, 1], 8, 0, () => 0.5, 0.7, { roof: false, fine: true })!;
    expect(stand.concrete).toHaveLength(1);
    expect(stand.roof).toHaveLength(0);
    expect(stand.people.length).toBeGreaterThan(100);
    const low = Math.min(...stand.steel.map((g) => new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute).min.y));
    expect(low).toBeLessThan(-4);
  });
});
