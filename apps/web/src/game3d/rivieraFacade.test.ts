import { describe, expect, it } from "vitest";
import { fittedWalls, grow, sidesOf, slab } from "./rivieraFacade";

describe("Monaco's balconies", () => {
  it("reach outwards whichever way round the footprint is drawn", () => {
    for (const flat of [[0, 0, 10, 0, 10, 10, 0, 10], [0, 0, 0, 10, 10, 10, 10, 0]]) {
      const out = grow(flat, 1);
      expect([Math.min(...out), Math.max(...out)].map((v) => Math.round(v * 100) / 100)).toEqual([-1, 11]);
    }
  });
  it("lie between the slab's two heights", () => {
    const flat = [0, 0, 10, 0, 10, 10, 0, 10];
    const g = slab(flat, grow(flat, 1), 3, 3.2);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeCloseTo(3);
    expect(g.boundingBox!.max.y).toBeCloseTo(3.2);
  });
});

describe("Monaco's walls", () => {
  it("hold whole windows on every side and face outwards, whichever way round the footprint is drawn", () => {
    for (const flat of [[0, 0, 10, 0, 10, 1, 0, 1], [0, 0, 0, 1, 10, 1, 10, 0]]) {
      const sides = sidesOf(flat);
      expect(sides.map((s) => s.bays).sort()).toEqual([0, 0, 3, 3]);
      for (const s of sides) {
        const [x, y] = [s.a[0] + (s.tx * s.len) / 2 + s.ox * 0.1, s.a[1] + (s.ty * s.len) / 2 + s.oy * 0.1];
        expect(x < 0 || x > 10 || y < 0 || y > 1).toBe(true);
      }
      const uv = fittedWalls(sides, 0, 3, 0).getAttribute("uv");
      sides.forEach((s, i) => {
        const width = uv.getX(i * 6 + 1) - uv.getX(i * 6);
        if (s.bays) expect(width).toBeCloseTo(s.bays * 3);
        else expect(width).toBeLessThan(0.2); // too short for a window: bare plaster
      });
    }
  });
});
