import type { Vec2 } from "@apex/engine";

export const dist2 = (a: Vec2, b: Vec2) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** Join open way geometries end to end into rings/chains (multipolygon members, coastline). */
export function joinChains(ways: Vec2[][], eps = 0.5): Vec2[][] {
  const pool = ways.map((w) => w.slice());
  const out: Vec2[][] = [];
  const e2 = eps * eps;
  while (pool.length) {
    let chain = pool.pop()!;
    let grown = true;
    while (grown && dist2(chain[0], chain[chain.length - 1]) > e2) {
      grown = false;
      for (let k = 0; k < pool.length; k++) {
        const w = pool[k];
        if (dist2(chain[chain.length - 1], w[0]) <= e2) chain = chain.concat(w.slice(1));
        else if (dist2(chain[chain.length - 1], w[w.length - 1]) <= e2) chain = chain.concat(w.slice(0, -1).reverse());
        else if (dist2(chain[0], w[w.length - 1]) <= e2) chain = w.slice(0, -1).concat(chain);
        else if (dist2(chain[0], w[0]) <= e2) chain = w.slice(1).reverse().concat(chain);
        else continue;
        pool.splice(k, 1);
        grown = true;
        break;
      }
    }
    out.push(chain);
  }
  return out;
}

/**
 * Sea polygons from coastline chains (land on the left, sea on the right),
 * closed along the clip box clockwise. Chains are first clipped to the box.
 */
export function seaFromCoast(chains: Vec2[][], box: [number, number, number, number]): Vec2[][] {
  const [x0, y0, x1, y1] = box;
  const inside = (p: Vec2) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  // split chains into in-box runs, each starting and ending on the box edge
  const runs: Vec2[][] = [];
  const closed: Vec2[][] = [];
  const clampTo = (p: Vec2): Vec2 => [Math.max(x0, Math.min(x1, p[0])), Math.max(y0, Math.min(y1, p[1]))];
  for (const c of chains) {
    const ring = dist2(c[0], c[c.length - 1]) < 1 && c.every(inside);
    if (ring) {
      closed.push(c); // an island or a fully enclosed lagoon edge
      continue;
    }
    let run: Vec2[] = [];
    for (let i = 0; i < c.length; i++) {
      if (inside(c[i])) {
        if (!run.length && i > 0) run.push(clampTo(c[i - 1]));
        run.push(c[i]);
      } else if (run.length) {
        run.push(clampTo(c[i]));
        runs.push(run);
        run = [];
      }
    }
    if (run.length > 1) runs.push(run);
  }
  if (!runs.length) return [];
  // perimeter position measured clockwise from the top-left corner (y up)
  const W = x1 - x0;
  const H = y1 - y0;
  const perim = ([x, y]: Vec2) => {
    if (Math.abs(y - y1) < 0.5) return x - x0; // top, left → right
    if (Math.abs(x - x1) < 0.5) return W + (y1 - y); // right, top → bottom
    if (Math.abs(y - y0) < 0.5) return W + H + (x1 - x); // bottom, right → left
    return 2 * W + H + (y - y0); // left, bottom → top
  };
  const corner = (t: number): Vec2 => (t < W ? [x1, y1] : t < W + H ? [x1, y0] : t < 2 * W + H ? [x0, y0] : [x0, y1]);
  const cornerT = [W, W + H, 2 * W + H, 2 * W + 2 * H];
  const L = 2 * W + 2 * H;
  const polys: Vec2[][] = [];
  const used = new Set<number>();
  for (let s = 0; s < runs.length; s++) {
    if (used.has(s)) continue;
    const poly: Vec2[] = [];
    let k = s;
    for (let guard = 0; guard < runs.length + 1; guard++) {
      used.add(k);
      poly.push(...runs[k]);
      // walk clockwise from this run's exit to the nearest run start
      const tExit = perim(runs[k][runs[k].length - 1]);
      let next = -1;
      let best = Infinity;
      runs.forEach((r, j) => {
        const d = (perim(r[0]) - tExit + L) % L;
        if (d < best) {
          best = d;
          next = j;
        }
      });
      for (const ct of cornerT) {
        const d = (ct - tExit + L) % L;
        if (d > 0 && d < best) poly.push(corner(ct - 1e-6));
      }
      if (next === s || used.has(next)) break;
      k = next;
    }
    polys.push(poly);
  }
  return polys.concat(closed);
}
