import { expect, test } from "vitest";
import { crowns } from "./canopy";

test("crowns: one tree per crown, its tallest point first, none beyond reach", () => {
  // two round crowns 30 m apart beside a straight, and a third too far away
  const peaks = [[0, 20, 12], [30, 20, 8], [0, 300, 15]];
  const height = (x: number, y: number) => Math.max(0, ...peaks.map(([a, b, h]) => h - 3 * Math.hypot(x - a, y - b)));
  const lap = Array.from({ length: 21 }, (_, k): [number, number] => [k * 5 - 50, 0]);
  const trees = crowns(height, [-60, -20, 60, 320], lap, 100);
  expect(trees.map((t) => t.slice(0, 3))).toEqual([[0, 20, 12], [30, 20, 8]]);
});
