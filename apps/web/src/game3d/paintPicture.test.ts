import { expect, test } from "vitest";
import { paintPicture } from "./circuitWorld";

test("the paint of the longest lap still fits a phone's widest picture, each colour in its place along the lap", () => {
  const [n, rows] = [8406, 4];
  const cells = new Uint8Array(n * rows);
  // red over the last quarter of the lap
  for (let k = 0; k < rows; k++) cells.fill(2, k * n + Math.round(n * 0.75), (k + 1) * n);
  const { data, height } = paintPicture(cells, n, rows, [2], [1]).image as { data: Uint8Array; height: number };
  expect(height).toBe(8192);
  const at = (f: number) => data[Math.floor(f * height) * rows * 4];
  expect([at(0.5), at(0.74), at(0.76), at(0.99)]).toEqual([0, 0, 255, 255]);
});
