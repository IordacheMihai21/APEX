import { afterEach, describe, expect, it } from "vitest";
import { polygon, setGround } from "./geometry";

describe("an area laid on the ground", () => {
  afterEach(() => setGround(() => 0));

  it("is cut fine enough to follow a slope, covers its whole area and spends few triangles on a thin strip", () => {
    setGround((x) => Math.sin(x / 20) * 5);
    const g = polygon([0, 0, 200, 0, 200, 4, 0, 4], 0)!;
    const p = g.getAttribute("position");
    const idx = g.index!.array;
    let area = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
      const cross = (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a));
      expect(cross).toBeLessThan(0); // faces up
      area -= cross / 2;
      expect(Math.hypot(p.getX(b) - p.getX(a), p.getZ(b) - p.getZ(a))).toBeLessThanOrEqual(8.001);
    }
    expect(area).toBeCloseTo(800, 3);
    expect(idx.length / 3).toBeLessThan(625); // half of an even 8 m grid over both triangles
    expect(polygon([0, 0, 200, 0, 200, 4, 0, 4], 0, true)!.index!.count).toBe(6);
  });
});
