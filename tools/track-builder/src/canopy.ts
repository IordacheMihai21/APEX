/**
 * Single trees picked out of a map of canopy heights: the tallest point first, then the next one a crown's width away,
 * until the canopy is covered. Further from the lap they stand wider apart, where nobody can count them.
 * Each is [x, y, height, distance to the lap].
 */
export function crowns(height: (x: number, y: number) => number, box: [number, number, number, number], lap: [number, number][], reach: number): [number, number, number, number][] {
  const CELL = 50;
  const cells = new Map<string, [number, number][]>();
  const cell = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
  for (const p of lap) cells.set(cell(...p), [...(cells.get(cell(...p)) ?? []), p]);
  const away = (x: number, y: number) => {
    let best = Infinity;
    const n = Math.ceil(reach / CELL);
    // ring by ring, until nothing nearer can follow
    for (let r = 0; r <= n && (r - 1) * CELL < best; r++)
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r) for (const [px, py] of cells.get(cell(x + a * CELL, y + b * CELL)) ?? []) best = Math.min(best, Math.hypot(px - x, py - y));
    return best;
  };
  const spots: [number, number, number, number][] = [];
  for (let y0 = box[1]; y0 < box[3]; y0 += 10)
    for (let x0 = box[0]; x0 < box[2]; x0 += 10) {
      const near = away(x0 + 5, y0 + 5);
      if (near > reach) continue;
      for (let y = y0; y < y0 + 10; y++)
        for (let x = x0; x < x0 + 10; x++) {
          const h = height(x, y);
          if (h >= 3) spots.push([x, y, h, near]);
        }
    }
  spots.sort((a, b) => b[2] - a[2]);
  const taken = new Map<string, [number, number][]>();
  const BIN = 12;
  const bin = (x: number, y: number) => `${Math.floor(x / BIN)},${Math.floor(y / BIN)}`;
  const out: [number, number, number, number][] = [];
  for (const s of spots) {
    const [x, y, h, d] = s;
    const gap = Math.min(BIN, Math.min(6.5, Math.max(3.2, h * 0.36)) * (1 + Math.max(0, d - 80) / 260));
    let free = true;
    for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1 && free; b++) free = !(taken.get(bin(x + a * BIN, y + b * BIN)) ?? []).some((q) => Math.hypot(q[0] - x, q[1] - y) < gap);
    if (!free) continue;
    out.push(s);
    taken.set(bin(x, y), [...(taken.get(bin(x, y)) ?? []), [x, y]]);
  }
  return out;
}
