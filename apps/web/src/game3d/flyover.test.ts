import { expect, test } from "vitest";
import suzuka from "../../../../data/tracks/suzuka.v1.json";
import road from "../game/circuit3d/suzuka.json";
import { bridged, FLYOVERS, separate } from "./flyover";

const f = FLYOVERS.suzuka;

test("Suzuka crosses itself where the bridge is", () => {
  const [a, b] = [suzuka.centerline[f.under], suzuka.centerline[f.over]];
  expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(2);
});

test("a car with its fence fits under the bridge, and neither road gets steep", () => {
  const h = Float64Array.from(road.road, (v) => v * road.unit);
  const step = suzuka.lengthMeters / h.length;
  separate(h, step, f);
  expect(h[f.over] - h[f.under]).toBeGreaterThan(6);
  for (const at of [f.under, f.over]) for (let k = -70; k < 70; k++) expect(Math.abs(h[at + k + 1] - h[at + k]) / step).toBeLessThan(0.13);
});

test("heights over the bridge are filled in, a real slope is left alone", () => {
  const s = Array.from({ length: 40 }, (_, i) => i * 2.5);
  const slope = s.map((d) => d * 0.1);
  const seen = slope.map((h, i) => (i > 10 && i < 20 ? h - 6 : h));
  bridged(seen, s).forEach((h, i) => expect(h).toBeCloseTo(slope[i]));
  expect(bridged([...slope], s)).toEqual(slope);
});
