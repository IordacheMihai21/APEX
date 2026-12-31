import { expect, test } from "vitest";
import austin from "../../../../data/tracks/austin.v1.json";
import { AUSTIN_PAINT, REACH, starPoints, toRoad } from "./austinPaint";

test("a map point goes to the road's terms and back", () => {
  const at = (i: number, d: number): [number, number] => [i * 2.5, 7 + d];
  const [i, d] = toRoad(31, 19, 0, 40, at)!;
  expect(i).toBeCloseTo(12.4);
  expect(d).toBeCloseTo(12);
});

test("every star lies on its own run-off", () => {
  for (const z of AUSTIN_PAINT) {
    const [A, B] = (z.sign === 1 ? [austin.leftBoundary, austin.rightBoundary] : [austin.rightBoundary, austin.leftBoundary]) as [number, number][][];
    const at = (i: number, d: number): [number, number] => {
      const w = Math.hypot(A[i][0] - B[i][0], A[i][1] - B[i][1]);
      return [A[i][0] + ((A[i][0] - B[i][0]) / w) * d, A[i][1] + ((A[i][1] - B[i][1]) / w) * d];
    };
    for (const s of z.stars)
      for (const p of starPoints(s)) {
        const r = toRoad(...p, z.from, z.to, at);
        expect(r, String(s)).not.toBeNull();
        expect(r![1], String(s)).toBeGreaterThan(0);
        expect(r![1], String(s)).toBeLessThan(REACH);
      }
  }
});
