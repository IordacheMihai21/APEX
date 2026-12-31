import { describe, expect, it } from "vitest";
import { standPieces } from "./grandstand";

// a hairpin: a semicircle of radius 60 round the origin (upper half), the track running along it
const track = Array.from({ length: 181 }, (_, i) => {
  const a = (i / 180) * Math.PI;
  return [Math.cos(a) * 60, Math.sin(a) * 60] as [number, number];
});
const near = (x: number, y: number) => {
  let best = Infinity, k = 0;
  track.forEach(([tx, ty], i) => {
    const d = Math.hypot(tx - x, ty - y);
    if (d < best) [best, k] = [d, i];
  });
  return { x: track[k][0], y: track[k][1], s: k * ((60 * Math.PI) / 180) };
};
/** does the rectangle a piece is built as (its extents along and across `away`) cover the point? */
const covers = (p: { flat: number[]; away: [number, number] }, x: number, y: number) => {
  const [fx, fy] = p.away;
  const f = (px: number, py: number) => px * fx + py * fy;
  const t = (px: number, py: number) => -px * fy + py * fx;
  const fs: number[] = [], ts: number[] = [];
  for (let i = 0; i < p.flat.length; i += 2) [fs[i / 2], ts[i / 2]] = [f(p.flat[i], p.flat[i + 1]), t(p.flat[i], p.flat[i + 1])];
  return f(x, y) > Math.min(...fs) && f(x, y) < Math.max(...fs) && t(x, y) > Math.min(...ts) && t(x, y) < Math.max(...ts);
};

describe("standPieces", () => {
  it("keeps a straight stand whole", () => {
    const flat = [-40, 80, 40, 80, 40, 95, -40, 95];
    expect(standPieces(flat, near)).toHaveLength(1);
  });
  it("keeps a straight stand whole that stands askew to the nearest track, facing it", () => {
    // 100 m long, 12 m deep, its line at 45 degrees to the way to the track
    const [c, s] = [Math.SQRT1_2, Math.SQRT1_2];
    const flat = [[-50, 0], [50, 0], [50, 12], [-50, 12]].flatMap(([t, f]) => [120 - c * t + s * f, s * t + c * f]);
    const pieces = standPieces(flat, near);
    expect(pieces).toHaveLength(1);
    expect(pieces[0].away[0]).toBeCloseTo(s);
    expect(pieces[0].away[1]).toBeCloseTo(c);
  });
  it("splits a stand curved round a hairpin so no piece covers the track", () => {
    // a 12 m deep strip round the outside of the hairpin, 75 to 87 m from its centre
    const outer = Array.from({ length: 31 }, (_, i) => (i / 30) * Math.PI).flatMap((a) => [Math.cos(a) * 87, Math.sin(a) * 87]);
    const inner = Array.from({ length: 31 }, (_, i) => ((30 - i) / 30) * Math.PI).flatMap((a) => [Math.cos(a) * 75, Math.sin(a) * 75]);
    const pieces = standPieces([...outer, ...inner], near);
    expect(pieces.length).toBeGreaterThan(3);
    for (const p of pieces) for (const [x, y] of track) expect(covers(p, x, y)).toBe(false);
  });
});
