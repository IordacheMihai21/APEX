import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type Parts, type Roadside, bigScreen, freeSite, lightPanel, marquee, mobileCrane, siteMatrix, telehandler } from "./monacoFurniture";

// a straight road north (y up the map), its barriers 6 m either side: side 0 the left, side 1 the right
const road = (free: Roadside["free"]): Roadside => ({
  count: 100,
  at: (i, side, out) => [(side ? 1 : -1) * (6 + out), i * 2.5],
  normal: (_, side) => [side ? 1 : -1, 0],
  free,
});
const bounds = (p: Parts) => {
  const b = new THREE.Box3();
  for (const g of Object.values(p).flat()) b.union(new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute));
  return b;
};

describe("Monaco's roadside furniture", () => {
  it("takes the nearest free ground, wholly behind the barrier", () => {
    const s = freeSite(road((x, y) => x > 6.4 && y > 140), 50, [0, 1], 10, 3, 20)!;
    expect(s.side).toBe(1);
    expect(s.i * 2.5 - 5).toBeGreaterThan(140);
    expect(s.i).toBeLessThan(61);
    expect(s.x - 1.5).toBeGreaterThanOrEqual(6.4);
  });
  it("gives up where there is no room", () => {
    expect(freeSite(road((x) => x > 6 && x < 8), 50, [0, 1], 10, 3, 20)).toBeNull();
  });
  it("faces the road, and turns towards the cars coming", () => {
    for (const side of [0, 1] as const) {
      const s = freeSite(road(() => true), 50, [side], 4, 2, 1)!;
      const front = (turn: number) => new THREE.Vector3(0, 0, 1).transformDirection(siteMatrix(s, 0, turn, [0, 1]));
      expect(front(0).x).toBeCloseTo(side ? -1 : 1);
      // the lap runs north (-z in three), so the cars come from the south (+z)
      expect(front(0.6).z).toBeGreaterThan(0.5);
    }
  });
  it("stands on the ground and fits its plot", () => {
    for (const [p, len, deep] of [[mobileCrane(), 12.2, 4], [telehandler(), 8, 3.4], [bigScreen(), 9, 2.4], [marquee(), 5.2, 5.2], [lightPanel(), 1.3, 0.6]] as const) {
      const b = bounds(p);
      expect(b.min.y).toBeGreaterThan(-0.05);
      expect(b.min.y).toBeLessThan(0.25);
      expect(b.max.z - b.min.z).toBeLessThan(deep);
      expect(b.max.x - b.min.x).toBeLessThan(len);
    }
  });
});
