import { describe, expect, it } from "vitest";
import { pitTents, townPlot } from "./interlagos";

describe("Interlagos", () => {
  it("fills a plot with houses that stay on it", () => {
    let q = 7;
    const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
    const houses = Array.from({ length: 50 }, () => townPlot(1000, 500, 34, rnd)).flat();
    expect(houses.length).toBeGreaterThan(200);
    for (const h of houses) for (let i = 0; i < h.p.length; i += 2) expect(Math.hypot(h.p[i] - 1000, h.p[i + 1] - 500)).toBeLessThan(17 * Math.SQRT2);
  });
  it("faces every side of the tents to the sky", () => {
    const n = pitTents((s, out) => [s, out], 0, 114, 0, 24, () => 0).getAttribute("normal");
    // (either winding shows: the canvas is two-sided; but all the same way, so the light is even)
    const up = Array.from({ length: n.count }, (_, i) => Math.sign(n.getY(i)));
    expect(new Set(up).size).toBe(1);
  });
});
