import { describe, expect, it } from "vitest";
import { pullToCliff, rockDistance } from "./monacoRock";

// a point on the middle of the north cliff line; the high ground is to its south
const [x, y] = [-116, -547.2];

describe("the Rock's cliffs", () => {
  it("pull the hillside together on the cliff line: a step above it the ground is read from far up the slope, a step below from far down", () => {
    expect(pullToCliff(x, y - 10, 1)[1]).toBeLessThan(y - 25);
    expect(pullToCliff(x, y + 10, 1)[1]).toBeGreaterThan(y + 18);
  });
  it("leave the road and everything away from the Rock alone", () => {
    expect(pullToCliff(x, y - 10, 0)).toEqual([x, y - 10]);
    expect(pullToCliff(300, 200, 1)).toEqual([300, 200]);
    expect(rockDistance(300, 200)).toBe(Infinity);
  });
});
