import type { Mesh } from "three";
import { expect, test } from "vitest";
import vegas from "../../../../data/tracks/las-vegas.v1.json";
import { buildVegasMonorail, monorailLine } from "./vegasMonorail";

const near = (x: number, y: number) => Math.min(...vegas.centerline.map(([a, b]) => Math.hypot(a - x, b - y)));

test("the monorail crosses the lap twice, and beside it stays off the road", () => {
  const { length, at } = monorailLine();
  let over = 0;
  let was = false;
  let along = 0;
  for (let s = 0; s < length; s += 2) {
    const [x, y] = at(s);
    const on = near(x, y) < 7;
    if (on && !was) over++;
    if (on) along += 2;
    was = on;
  }
  expect(over).toBe(2);
  expect(along).toBeLessThan(70);
});

test("its train keeps to the line at any time", () => {
  const rail = buildVegasMonorail(() => 0, near, false);
  for (const t of [0, 60, 130, 200, 400]) {
    rail.update(t);
    for (const car of rail.group.children.slice(-4)) {
      expect(Number.isFinite(car.position.x)).toBe(true);
      expect(car.position.y).toBeCloseTo(12.1);
    }
  }
  rail.dispose();
});

test("every point of it has a place, on ground that is not flat", () => {
  const rail = buildVegasMonorail((x, y) => Math.sin(x / 50) + y / 100, near, true);
  rail.group.traverse((o) => {
    const p = (o as Mesh).geometry?.getAttribute("position");
    if (p) expect(p.array.every(Number.isFinite)).toBe(true);
  });
  rail.dispose();
});
