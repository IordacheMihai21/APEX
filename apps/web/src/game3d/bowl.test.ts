import { afterEach, expect, test } from "vitest";
import zandvoort from "../game/circuit3d/zandvoort.json";
import { AUSTIN_PAINT } from "./austinPaint";
import { inside, setGround, strip } from "./geometry";

afterEach(() => setGround(() => 0));

test("a strip over a bowl-shaped road lies on it all the way across, with no step where the bowl begins", () => {
  const h = (x: number, y: number) => (x > 10 && x < 40 ? 0.011 * y * y * Math.sin(((x - 10) / 30) * Math.PI) : 0);
  setGround(h, (x) => x > 10 && x < 40);
  const g = strip(Array.from({ length: 21 }, (_, i) => ({ a: [i * 2.5, 6, 0.03], b: [i * 2.5, -6, 0.03], v: i * 2.5 })));
  const [p, uv, n] = ["position", "uv", "normal"].map((k) => g.getAttribute(k));
  for (let i = 0; i < p.count; i++) {
    expect(p.getY(i)).toBeCloseTo(h(p.getX(i), -p.getZ(i)) + 0.03, 5);
    expect(uv.getX(i)).toBeCloseTo(6 + p.getZ(i), 4);
    expect(uv.getY(i)).toBeCloseTo(p.getX(i), 4);
    expect(n.getY(i)).toBeGreaterThan(0.9);
  }
  // the whole road is there once: its area seen from above
  let area = 0;
  const ix = g.index!;
  for (let t = 0; t < ix.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [p.getX(ix.getX(t + k)), p.getZ(ix.getX(t + k))]);
    area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  expect(area).toBeCloseTo(50 * 12, 1);
});

test("Hugenholtz is the bowl it was measured as, fading out at both ends", () => {
  const { from, q } = zandvoort.bow;
  expect(from * 2.5).toBeGreaterThan(840);
  expect(Math.max(...q)).toBeGreaterThan(90);
  expect(Math.max(q[0], q[q.length - 1])).toBeLessThan(15);
});

test("the red outside Austin's turn 1 lies within its fence", () => {
  const z = AUSTIN_PAINT.find((a) => a.yard)!;
  for (const f of z.fields) for (const [x, y] of f.p.slice(1, 7)) expect(inside(z.yard!.flat(), x, y) || y < -590, `${x},${y}`).toBe(true);
});
