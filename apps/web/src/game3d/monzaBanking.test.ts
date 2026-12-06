import { describe, expect, it } from "vitest";
import { ovalChain } from "./monzaBanking";

describe("ovalChain", () => {
  it("joins pieces end to end, jumps the gap at a crossing, and leaves out a side road", () => {
    const a = [0, -100, 0, 0];
    const b = [0, 0, 0, 100];
    const c = [0, 140, 0, 240]; // beyond a 40 m gap, straight on
    const side = [0, 0, 100, 0]; // a right angle off the joint
    const chain = ovalChain([b, side, c, a]);
    const ys = chain.map((p) => p[1]);
    expect(Math.min(...ys)).toBe(-100);
    expect(Math.max(...ys)).toBeGreaterThan(236);
    expect(chain.every((p) => Math.abs(p[0]) < 1e-9)).toBe(true);
  });
});
