import { expect, test } from "vitest";
import { houseRoof } from "./circuitWorld";

const heights = (g: { getAttribute(n: string): { count: number; getY(k: number): number } }) => Array.from({ length: g.getAttribute("position").count }, (_, k) => g.getAttribute("position").getY(k));
const box = [0, 0, 12, 0, 12, 6, 0, 6];

test("a house's roof rises from its eaves to a ridge, hipped or gabled", () => {
  for (const gabled of [false, true]) {
    const { slopes, gables, flue } = houseRoof(box, 6, 3, 5, gabled);
    const ys = heights(slopes);
    expect(Math.min(...ys)).toBe(5);
    expect(Math.max(...ys)).toBeCloseTo(5 + 6 * 0.24);
    expect(!!gables).toBe(gabled);
    expect(flue.y).toBeCloseTo(5 + 6 * 0.24); // on the ridge
    expect(flue.z).toBeCloseTo(-3);
    for (const v of slopes.getAttribute("normal").array) expect(Number.isFinite(v)).toBe(true);
  }
});

test("any other footprint gets a peak", () => {
  const { slopes, gables } = houseRoof([0, 0, 10, 0, 10, 5, 5, 5, 5, 10, 0, 10], 4, 4, 3, true);
  expect(gables).toBeNull();
  expect(slopes.getAttribute("position").count).toBe(18);
});
