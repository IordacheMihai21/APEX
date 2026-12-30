import { describe, expect, it } from "vitest";
import { LANE_HALF, pitMouths } from "./pitMouths";

// a straight road along x, 2.5 m to a point, 6.5 m half wide; side 0 is y > 0
const N = 800;
const at = (side: number, i: number, d: number): [number, number] => [i * 2.5, (side ? -1 : 1) * (6.5 + d)];
const near = (x: number, y: number): [number, number] => [Math.round(x / 2.5), Math.abs(y)];
// the lane as mapped: 11 m from the road's centre at both ends, 24 m in between
const lane = [500, 11, 560, 24, 940, 24, 1000, 11];

describe("pitMouths", () => {
  const { lanes, mouths } = pitMouths([lane], N, 6.5, at, near);
  it("leads both ends of the lane into the road", () => {
    expect(lanes[0][1]).toBeLessThan(6.5);
    expect(lanes[0].at(-1)).toBeLessThan(6.5);
    expect(lanes[0][0]).toBeLessThan(500);
    expect(lanes[0].at(-2)).toBeGreaterThan(1000);
  });
  it("keeps the barrier outside the lane until there is room for a wall", () => {
    expect(mouths).toHaveLength(2);
    for (const m of mouths) {
      expect(m.side).toBe(0);
      expect(m.mid.get(m.last)! - LANE_HALF).toBeGreaterThan(1.5);
      expect(m.rail.length).toBeGreaterThan(5);
      for (const [, y] of m.rail) expect(y).toBeGreaterThan(6.5 + 8);
    }
    expect(mouths[0].rail.at(-1)![0]).toBeGreaterThan(mouths[0].rail[0][0]);
    expect(mouths[1].rail.at(-1)![0]).toBeLessThan(mouths[1].rail[0][0]);
  });
  it("leaves alone pieces that meet and lanes far from the road", () => {
    expect(pitMouths([[500, 11, 600, 24], [600, 24, 700, 24]], N, 6.5, at, near).mouths).toHaveLength(1);
    expect(pitMouths([[500, 150, 600, 150]], N, 6.5, at, near).mouths).toHaveLength(0);
  });
});
