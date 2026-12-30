import { describe, expect, it } from "vitest";
import { outlines, openAt } from "./yasHotel";

describe("the outline of a field", () => {
  it("is one closed loop round a disc, counter-clockwise, on its edge", () => {
    const loops = outlines((i, j) => 6.3 - Math.hypot(i - 10, j - 10), 21, 21);
    expect(loops).toHaveLength(1);
    for (const [x, y] of loops[0]) expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(6.3, 1);
    const area = loops[0].reduce((a, p, k) => a + p[0] * loops[0][(k + 1) % loops[0].length][1] - loops[0][(k + 1) % loops[0].length][0] * p[1], 0) / 2;
    expect(area).toBeGreaterThan(115);
  });
});

it("the shell is open over the two roof terraces and closed over the track", () => {
  expect(openAt(0, -216)).toBeGreaterThan(10);
  expect(openAt(118, -200)).toBeGreaterThan(10);
  expect(openAt(80, -205)).toBeLessThan(0);
});
