import { expect, it } from "vitest";
import { rush } from "./rush";

it("most of the rush is there at 200 km/h, and it never drops as the car gains speed", () => {
  expect(rush(0)).toBe(0);
  expect(rush(80 / 3.6)).toBeLessThan(0.15);
  expect(rush(200 / 3.6)).toBeGreaterThan(0.8);
  expect(rush(332 / 3.6)).toBe(1);
  for (let v = 1; v < 100; v++) expect(rush(v)).toBeGreaterThanOrEqual(rush(v - 1));
});
