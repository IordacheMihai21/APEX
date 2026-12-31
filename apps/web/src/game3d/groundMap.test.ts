import { expect, it } from "vitest";
import { lush, plants, reader } from "./groundMap";

it("reads the map's colour the right way up", () => {
  // two rows of two: red and green to the north, blue and white to the south
  const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
  const north = reader(px, 2, 2, [-10, -10, 10, 10], true);
  expect(north.at(-5, 5)).toEqual([1, 0, 0]);
  expect(north.at(5, 5)).toEqual([0, 1, 0]);
  expect(north.at(-5, -5)).toEqual([0, 0, 1]);
  expect(north.at(900, -900)).toEqual([1, 1, 1]); // beyond it, its nearest edge
  expect(reader(px, 2, 2, [-10, -10, 10, 10], false).at(-5, -5)).toEqual([1, 0, 0]);
});

it("tells lawns and dry grass from tarmac and sand", () => {
  const c = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255) as [number, number, number];
  for (const green of ["#4b6331", "#6a6a45"]) expect(plants(c(green))).toBeGreaterThan(0.8);
  for (const bare of ["#75736f", "#c3b08c", "#aca595", "#1d4652"]) expect(plants(c(bare))).toBeLessThan(0.2);
});

it("freshens green lawns and leaves straw and tarmac as they are", () => {
  expect(lush([0.29, 0.39, 0.19])[0]).toBeLessThan(0.7);
  for (const c of [[0.6, 0.55, 0.36], [0.46, 0.45, 0.44]] as [number, number, number][]) expect(lush(c)).toEqual([1, 1, 1]);
});
