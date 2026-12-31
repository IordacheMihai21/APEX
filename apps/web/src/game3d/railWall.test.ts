import { describe, expect, it } from "vitest";
import { pressed, retainingWall, setGround } from "./geometry";

describe("steel rails and retaining walls", () => {
  it("joins the lines of a rail into one sheet, split at a gap, on the ground's height", () => {
    setGround((x) => x);
    const line = (y: number): ([number, number] | null)[] => [[0, y], [1, y], null, [3, y], [4, y]];
    const g = pressed([line(0), line(0.1), line(0)], [0, 0.5, 1]);
    setGround(() => 0);
    const pos = g.getAttribute("position");
    expect(pos.count).toBe(12);
    expect(g.getIndex()!.count).toBe(2 * 2 * 6); // two runs of one bay, two folds each
    expect(pos.getY(2)).toBe(1);
    expect(pos.getY(11)).toBe(5);
  });

  it("stands a wall from under the ground to its top and reaches back level, split at a gap", () => {
    const s = (x: number) => ({ foot: [x, 0] as [number, number], back: [x, 5] as [number, number], top: 3 });
    const g = retainingWall([s(0), s(2), null, s(6), s(8)]);
    const pos = g.getAttribute("position");
    expect(g.getIndex()!.count).toBe(2 * 2 * 6);
    expect([pos.getY(0), pos.getY(1), pos.getY(2), pos.getY(3)].map((v) => +v.toFixed(2))).toEqual([-0.3, 3, 3, 3]);
    expect(pos.getZ(3)).toBe(-5);
  });
});
