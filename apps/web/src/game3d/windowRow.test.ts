import { expect, test } from "vitest";
import { windowRow } from "./circuitWorld";

const panes = (ring: number[], pitch: number, gap: number) => (windowRow(ring, 1, 2, pitch, gap)?.getAttribute("position").count ?? 0) / 6;

test("a hut has one wide pane a side, a house one every few metres, and a post none", () => {
  expect(panes([0, 0, 3, 0, 3, 3, 0, 3], 30, 0.25)).toBe(4);
  expect(panes([0, 0, 10, 0, 10, 6.4, 0, 6.4], 3.1, 0.95)).toBe(2 * 3 + 2 * 2);
  expect(windowRow([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5], 1, 2, 30, 0.25)).toBeNull();
});
