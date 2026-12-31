/**
 * Where the pit lane leaves the road and comes back to it. The map stops the lane beside the road, some 11 m from its
 * centre: drawn so, it ended square in the grass with the barrier across it. Here each loose end is led on along the
 * road until it has run into it, and the barrier on that side goes round the outside of the lane until there is room
 * for a wall between the two. All in track metres; the road's points are counted along the lap.
 */
type P = [number, number];

/** half the lane as drawn, and from its middle to the barrier outside it (m) */
export const LANE_HALF = 6;
const LANE_CLEAR = 6.8;
/** the road's points over which the lane runs into it */
const TAPER = 14;

export interface PitMouth {
  /** which side of the road (0 or 1, as `at`) */
  side: number;
  /** the lane's middle at each point of the road beside the mouth: m out from the road's edge */
  mid: Map<number, number>;
  /** the last of those points: from the next on the barrier stands between lane and road */
  last: number;
  /** the rail that goes on along the outside of the lane from there */
  rail: P[];
}

/**
 * @param lanes the lanes as mapped (x, y pairs)
 * @param at the place d metres out from the road's edge on a side, at a point of the lap
 * @param near the road's point nearest a place, and how far its centre is
 * @param nose the point of the lap where the wall between lane and road really begins, where it isn't right away, and how long the rail outside the lane is
 */
export function pitMouths(lanes: number[][], N: number, half: number, at: (side: number, i: number, d: number) => P, near: (x: number, y: number) => [number, number], nose?: { at: number; rail: number }): { lanes: number[][]; mouths: PitMouth[] } {
  const ends = lanes.flatMap((p, n) => [
    { n, first: true, x: p[0], y: p[1] },
    { n, first: false, x: p[p.length - 2], y: p[p.length - 1] },
  ]);
  const wrap = (i: number) => ((i % N) + N) % N;
  const led = lanes.map((p) => p.slice());
  const starts: { n: number; side: number; k: number; s: number }[] = [];
  for (const e of ends) {
    const [k, dist] = near(e.x, e.y);
    // (joined to the next piece, or going under the road to it, as at Yas Marina)
    if (k < 0 || dist > 17 || ends.some((o) => o !== e && o.n !== e.n && Math.hypot(o.x - e.x, o.y - e.y) < 40)) continue;
    const d = dist - half;
    const off = (side: number) => Math.hypot(at(side, k, d)[0] - e.x, at(side, k, d)[1] - e.y);
    const side = off(0) < off(1) ? 0 : 1;
    const own = e.first ? lanes[e.n] : backwards(lanes[e.n]);
    const [x1, y1] = along(own, 20);
    const ahead = wrap(near(x1, y1)[0] - k);
    if (!ahead) continue;
    const s = ahead < N / 2 ? 1 : -1;
    const lead: number[] = [];
    for (let m = TAPER; m > 0; m -= 2) {
      const t = m / TAPER;
      lead.push(...at(side, wrap(k - s * m), d - (4 + d) * t * t * (3 - 2 * t)));
    }
    const p = led[e.n];
    led[e.n] = e.first ? [...lead, ...p] : [...p, ...backwards(lead)];
    starts.push({ n: e.n, side, k, s });
  }
  const mouths = starts.map(({ side, k, s }): PitMouth => {
    const mid = new Map<number, number>();
    const all = led.map((p) => dense(p, 1));
    let last = wrap(k - s * TAPER);
    let from = -5;
    for (let m = -TAPER; m < 90; m++) {
      const i = wrap(k + s * m);
      let best = 1.2;
      let d = NaN;
      // only the lanes' points within reach of that line across the road (at() is straight in t), 6 m about its middle
      const [mx, my] = at(side, i, from + 1.5);
      const close = all.flatMap((p) => p.filter(([a, b]) => Math.abs(a - mx) < 6 && Math.abs(b - my) < 6));
      for (let t = from - 2; t < from + 5; t += 0.25) {
        const [x, y] = at(side, i, t);
        for (const [a, b] of close) {
          const l = Math.hypot(a - x, b - y);
          if (l < best) [best, d] = [l, t];
        }
      }
      if (Number.isNaN(d)) break;
      from = d;
      const nosed = nose && Math.abs(nose.at - k) < 90 && s > 0;
      if (nosed ? i >= nose.at : d - LANE_HALF > 2.6) break;
      mid.set(i, d);
      last = i;
    }
    // the rail outside, from the barrier's last place there
    const start = at(side, last, (mid.get(last) ?? 0) + LANE_CLEAR);
    const rail: P[] = [];
    const long = nose && Math.abs(nose.at - last) < 3 ? nose.rail : 40;
    const road = at(side, last, 0);
    for (const p of all) {
      const j = p.reduce((b, q, i) => (Math.hypot(q[0] - start[0], q[1] - start[1]) < Math.hypot(p[b][0] - start[0], p[b][1] - start[1]) ? i : b), 0);
      if (Math.hypot(p[j][0] - start[0], p[j][1] - start[1]) > LANE_CLEAR + 1) continue;
      // (on the way the mouth was followed, to the side away from the road)
      const next = at(side, wrap(last + s * 3), 0);
      const c = Math.min(p.length - 2, Math.max(1, j));
      const way = (p[c + 1][0] - p[c - 1][0]) * (next[0] - road[0]) + (p[c + 1][1] - p[c - 1][1]) * (next[1] - road[1]) > 0 ? 1 : -1;
      rail.push(start);
      for (let l = 3; l <= long; l += 3) {
        const q = j + way * l;
        if (q < 4 || q > p.length - 5) break;
        const [tx, ty] = [p[q + 4 * way][0] - p[q - 4 * way][0], p[q + 4 * way][1] - p[q - 4 * way][1]];
        const h = Math.hypot(tx, ty) || 1;
        const hand = (start[0] - p[j][0]) * -(p[c + 1][1] - p[c - 1][1]) * way + (start[1] - p[j][1]) * (p[c + 1][0] - p[c - 1][0]) * way > 0 ? 1 : -1;
        rail.push([p[q][0] - (ty / h) * LANE_CLEAR * hand, p[q][1] + (tx / h) * LANE_CLEAR * hand]);
      }
      break;
    }
    return { side, mid, last, rail };
  });
  return { lanes: led, mouths };
}

function backwards(p: number[]): number[] {
  const out: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}

/** a point every `every` metres or so */
function dense(p: number[], every: number): P[] {
  const out: P[] = [[p[0], p[1]]];
  for (let i = 2; i < p.length; i += 2) {
    const [dx, dy] = [p[i] - p[i - 2], p[i + 1] - p[i - 1]];
    const n = Math.max(1, Math.round(Math.hypot(dx, dy) / every));
    for (let k = 1; k <= n; k++) out.push([p[i - 2] + (dx * k) / n, p[i - 1] + (dy * k) / n]);
  }
  return out;
}

/** the point l metres along (or the end) */
function along(p: number[], l: number): P {
  const d = dense(p, 1);
  return d[Math.min(d.length - 1, l)];
}
