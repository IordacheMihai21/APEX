import { describe, expect, it } from "vitest";
import track from "../../../../data/tracks/monaco.v1.json";
import { setGround, stationAt } from "./geometry";
import { MONACO_SEA, monacoRoad, pitFront, quays } from "./monacoHarbour";

describe("Monaco's road heights", () => {
  const lap = Array.from({ length: 334 }, (_, i) => monacoRoad(i * 10) - MONACO_SEA);
  it("climb 42 m from the harbour to the Casino, never steeper than 13%, and close the loop", () => {
    const rise = Math.max(...lap) - Math.min(...lap);
    expect(rise).toBeGreaterThan(41);
    expect(rise).toBeLessThan(43);
    lap.forEach((h, i) => i && expect(Math.abs(h - lap[i - 1])).toBeLessThan(1.3));
    expect(monacoRoad(track.lengthMeters)).toBeCloseTo(monacoRoad(0), 1);
  });
  it("keep the harbour front within a metre or so, from Tabac to La Rascasse", () => {
    const front = lap.slice(239, 287);
    expect(Math.max(...front) - Math.min(...front)).toBeLessThan(1.2);
  });
});

describe("the road's height under a wheel", () => {
  it("runs on without a step, on the inside of the hairpin too", () => {
    const { centerline: c, leftBoundary: L, rightBoundary: R, lengthMeters } = track;
    const n = c.length;
    const high = (x: number, y: number) => {
      let near = 0;
      c.forEach((p, i) => (p[0] - x) ** 2 + (p[1] - y) ** 2 < (c[near][0] - x) ** 2 + (c[near][1] - y) ** 2 && (near = i));
      const [i, u] = stationAt(L, R, near, x, y);
      return monacoRoad(((i + u) * lengthMeters) / n);
    };
    // 1000 to 1400 m, from Mirabeau to Portier, 0.8 m from either edge
    for (const share of [0.08, 0.92]) {
      let last = NaN;
      for (let k = 400; k < 560; k += 0.05) {
        const [i, u] = [Math.floor(k), k % 1];
        const at = (a: number) => [0, 1].map((d) => L[a][d] + (R[a][d] - L[a][d]) * share);
        const [p, q] = [at(i), at(i + 1)];
        const h = high(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u);
        if (!Number.isNaN(last)) expect(Math.abs(h - last)).toBeLessThan(0.03);
        last = h;
      }
    }
  });
});

describe("the harbour chicane", () => {
  it("is the real one: a tight left after the tunnel, a right of the same radius, a gentler flick back to straight", () => {
    const c = track.centerline;
    const heading = (i: number) => Math.atan2(c[i + 1][1] - c[i][1], c[i + 1][0] - c[i][0]);
    const turned = (from: number, to: number) => {
      let sum = 0;
      for (let i = from; i < to; i++) sum += Math.atan2(Math.sin(heading(i + 1) - heading(i)), Math.cos(heading(i + 1) - heading(i)));
      return (sum * 180) / Math.PI;
    };
    expect(turned(830, 846)).toBeGreaterThan(60);
    expect(turned(846, 862)).toBeLessThan(-60);
    // and out of it the road runs on the way it came
    expect(Math.abs(turned(824, 884))).toBeLessThan(20);
  });
});

describe("the quays", () => {
  it("know inland from water whichever way round the ring is drawn, and wall every edge", () => {
    setGround(() => 3);
    const square = [0, 0, 100, 0, 100, 100, 0, 100];
    const back = [0, 0, 0, 100, 100, 100, 100, 0];
    for (const ring of [square, back]) {
      const q = quays([ring], 0, () => true);
      expect(q.inland(50, -5)).toBeCloseTo(5);
      expect(q.inland(50, 5)).toBeCloseTo(-5);
      expect(q.inland(500, 500)).toBe(Infinity);
      const wall = q.walls();
      wall.computeBoundingBox();
      expect(wall.boundingBox!.max.y).toBeCloseTo(3);
      expect(wall.boundingBox!.min.y).toBeCloseTo(-3);
    }
    setGround(() => 0);
  });
});

describe("pit buildings on mapped footprints", () => {
  const box = [0, 0, 300, 0, 300, 20, 0, 20];
  it("face the pit lane, whichever side it runs and whichever way the ring is drawn", () => {
    for (const ring of [box, [0, 0, 0, 20, 300, 20, 300, 0]])
      for (const [lane, front, back] of [[-8, 0, 20], [28, 20, 0]]) {
        const pit = pitFront(ring, [[-50, lane, 350, lane]])!;
        expect(pit.length).toBeCloseTo(300);
        expect(pit.depth).toBeCloseTo(20);
        expect(pit.at(50, 0)[1]).toBeCloseTo(front);
        expect(pit.at(50, pit.depth)[1]).toBeCloseTo(back);
      }
  });
  it("aren't found away from a pit lane, or on a small or square building", () => {
    expect(pitFront(box, [[-50, 90, 350, 90]])).toBeNull();
    expect(pitFront(box, [])).toBeNull();
    expect(pitFront([0, 0, 40, 0, 40, 20, 0, 20], [[-50, -8, 350, -8]])).toBeNull();
    expect(pitFront([0, 0, 100, 0, 100, 90, 0, 90], [[-50, -8, 350, -8]])).toBeNull();
  });
});
