/** What lies beside the road, read from an aerial photo unrolled along the lap: paint, tarmac and gravel (build-runoff.ts). */

/** the unrolled photo: three columns to a centre-line point, rows 0.5 m apart, from 3 m inside the road's edge to 65 m out */
export const FINE = 3;
export const PITCH = 0.5;
export const INSIDE = 6;
export const ROWS = 130;

/** what a cell is; the first five are paint, numbered as in runoffPaint.ts */
export const KIND = { other: 0, green: 1, red: 2, yellow: 3, white: 4, blue: 5, tarmac: 6, fresh: 7, gravel: 8, fence: 9 } as const;

/** NAIP's summer photo of Austin */
export function kindOf(r: number, g: number, b: number): number {
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const sat = hi ? (hi - lo) / hi : 0;
  if (lo > 226) return KIND.white;
  if (r === hi && sat > 0.36 && r > 150 && g - b < 0.3 * (r - b)) return KIND.red;
  if (g === hi && b > r + 22 && sat > 0.2) return KIND.green;
  if (b === hi && sat > 0.2) return KIND.blue;
  if (hi < 145 && sat < 0.13) return KIND.fresh;
  if (sat < 0.17 && r - g > 5 && hi > 190) return KIND.gravel;
  if (sat < 0.13 && hi > 145) return KIND.tarmac;
  return KIND.other;
}

/** where a photo's gravel and tarmac lie among the greys: the darkest channel and the saturation gravel has, and what tarmac is */
export interface Surfaces {
  gravel: [darkest: number, saturation: number];
  tarmac: (r: number, g: number, b: number, sat: number) => boolean;
  paint?: (r: number, g: number, b: number) => number;
}
export const SURFACES: Record<string, Surfaces> = {
  // (its grass is straw)
  barcelona: { gravel: [160, 0.21], tarmac: (r, _g, _b, sat) => sat < 0.13 && r > 95 },
  // (a winter photo, blue all over: only grass is greener than it is blue)
  spa: { gravel: [185, 0.13], tarmac: (_r, g, b, sat) => b > g && b > 84 && sat < 0.36 },
  imola: { gravel: [148, 0.25], tarmac: (r, _g, _b, sat) => sat < 0.11 && r > 105 },
  "red-bull-ring": { gravel: [161, 0.07], tarmac: (r, g, b, sat) => b >= g - 1 && sat < 0.13 && r > 85 },
  zandvoort: { gravel: [184, 0.11], tarmac: (r, _g, _b, sat) => sat < 0.08 && r > 100 },
  // (no gravel; its wide patches of turquoise are read here, since nothing else was; cream is a kerb)
  interlagos: { gravel: [255, 0], tarmac: (r, _g, _b, sat) => sat < 0.16 && r > 70, paint: (r, g, b) => (b > r + 30 && g > r + 25 ? KIND.green : r > 165 && g > 165 ? KIND.tarmac : 0) },
};

/** a photo without paint of its own to read: gravel, tarmac or neither */
export function plainKind(r: number, g: number, b: number, s: Surfaces): number {
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const sat = hi ? (hi - lo) / hi : 0;
  if (lo > s.gravel[0] && sat < s.gravel[1]) return KIND.gravel;
  const paint = s.paint?.(r, g, b);
  if (paint) return paint;
  // (paint and kerbs: which colour is build-paint.ts's to say, here they are only no grass)
  if ((r > g + 28 && b > 0.88 * g) || (r < g - 45 && b > 0.55 * g && g > 110)) return KIND.tarmac;
  return s.tarmac(r, g, b, sat) ? KIND.tarmac : KIND.other;
}

/**
 * Makes a gravel bed (or a painted patch) whole, in place: a strip of grass or a pale kerb up to 6 m wide between it and the road goes with it,
 * and it ends at the tyres and the rail behind it, too thin to be seen (what follows is the service road).
 */
export function wholeBeds(kinds: Uint8Array, n: number) {
  const rows = INSIDE + ROWS;
  for (let i = 0; i < n; i++) {
    const is = (k: number, c: number) => kinds[k * n + i] === c;
    let [k, bare] = [INSIDE, 0];
    const all = (c: number) => [0, 1, 2, 3, 4, 5].every((d) => is(k + d, c));
    const bed = () => all(KIND.gravel) || all(KIND.green);
    for (; k < rows - 6 && bare <= 12 && !bed(); k++) bare = is(k, KIND.other) ? bare + 1 : 0;
    if (k >= rows - 6 || bare > 12) continue;
    if (is(k, KIND.green)) {
      for (let q = k - 1; q >= INSIDE; q--) if (is(q, KIND.other)) kinds[q * n + i] = KIND.tarmac;
      continue;
    }
    for (let q = k - 1; q >= INSIDE + 3 && is(q, KIND.other); q--) kinds[q * n + i] = KIND.gravel;
    for (let q = INSIDE; q < INSIDE + 3; q++) if (is(q, KIND.other)) kinds[q * n + i] = KIND.tarmac;
    // (a first strip under 5 m wide with more behind it is an old road's edge, not the bed)
    for (let more = true; more; ) {
      const from = k;
      while (k < rows - 6 && [0, 1, 2].some((d) => is(k + d, KIND.gravel))) k++;
      let next = k;
      while (next < rows - 6 && next < k + 10 && !Array.from({ length: 6 }, (_, d) => is(next + d, KIND.gravel)).every(Boolean)) next++;
      more = k - from < 10 && next < Math.min(k + 10, rows - 6);
      if (more) for (; k < next; k++) if (is(k, KIND.other)) kinds[k * n + i] = KIND.gravel;
    }
    for (let d = 0; d < 5; d++) kinds[(k + d) * n + i] = KIND.other;
  }
  // a pale strip that is nowhere 8 m deep is a paved path beside a straight
  const deep = Array.from({ length: n }, (_, i) => {
    let c = 0;
    for (let k = INSIDE; k < rows; k++) if (kinds[k * n + i] === KIND.gravel) c++;
    return c;
  });
  const start = deep.findIndex((d) => !d);
  for (let q = 0; start >= 0 && q < n; q++) {
    let e = q;
    while (e < n && deep[(start + e) % n]) e++;
    if (e > q && Math.max(...Array.from({ length: e - q }, (_, a) => deep[(start + q + a) % n])) < 16)
      for (let a = q; a < e; a++) for (let k = INSIDE; k < rows; k++) if (kinds[k * n + ((start + a) % n)] === KIND.gravel) kinds[k * n + ((start + a) % n)] = KIND.other;
    q = e;
  }
}

/** v along the lap with peaks narrower than `peak` columns either way cut off, then gaps up to `gap` filled */
function level(v: number[], peak: number, gap: number): number[] {
  const n = v.length;
  const over = (u: number[], reach: number, f: (...x: number[]) => number) => u.map((_, i) => f(...Array.from({ length: 2 * reach + 1 }, (_, a) => u[(i + a - reach + n) % n])));
  return over(over(over(over(v, peak, Math.min), peak, Math.max), gap, Math.max), gap, Math.min);
}

/**
 * Tidies what was read in place: no seams of tarmac between two paints or gaps in the strip along the road, and gravel only
 * as one bed at the outside, whose inner edge runs on where a few columns were misread.
 */
function tidy(cells: Uint8Array, n: number, ends: number[]) {
  const paint = (c: number) => c >= 1 && c <= 5;
  const was = cells.slice();
  for (let i = 0; i < n; i++)
    for (let k = 0; k < ends[i]; k++) {
      if (paint(was[k * n + i])) continue;
      const near = (di: number, dk: number, far: number) => {
        for (let q = 1; q <= far; q++) {
          const c = k + dk * q >= 0 && k + dk * q < ROWS ? was[(k + dk * q) * n + ((i + di * q + n) % n)] : 0;
          if (paint(c)) return c;
        }
        return 0;
      };
      const [a, b] = [near(0, -1, 2), near(0, 1, 2)];
      if (a && b) cells[k * n + i] = a;
      else if (k < 6 && near(-1, 0, 6) && near(-1, 0, 6) === near(1, 0, 6)) cells[k * n + i] = near(1, 0, 6);
    }
  // the bed begins where the most gravel and the least else lies from there out
  const width = ends.map((end, i) => {
    let [sum, best, at] = [0, 4, end];
    for (let k = end - 1; k >= 0; k--) if ((sum += cells[k * n + i] === KIND.gravel ? 1 : -1) > best) [best, at] = [sum, k];
    return end - at;
  });
  const bed = level(width, 3, 11);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < ends[i]; k++) {
      const c = cells[k * n + i];
      if (k >= ends[i] - bed[i]) cells[k * n + i] = paint(c) ? c : KIND.gravel;
      else if (c === KIND.gravel) cells[k * n + i] = KIND.tarmac;
    }
}

/** Each cell takes the kind most of its neighbours are: a car, a tyre mark or a noisy pixel is not a surface. */
function settle(m: Uint8Array, n: number, rows: number): Uint8Array {
  const out = new Uint8Array(m.length);
  const votes = new Uint8Array(9);
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      votes.fill(0);
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (k + b >= 0 && k + b < rows) votes[m[(k + b) * n + ((i + a + n) % n)]] += a || b ? 1 : 2;
      let best = m[k * n + i];
      for (let c = 0; c < 9; c++) if (votes[c] > votes[best]) best = c;
      out[k * n + i] = best;
    }
  return out;
}

/**
 * kinds: `n` columns by INSIDE + ROWS rows. Returns ROWS rows from the road's edge out: the paint, tarmac and gravel that belong
 * to the run-off, up to the first strip of grass or the fence (perimeter roads, car parks and roofs beyond it are left
 * out); and one cell of fence where that road begins. What is narrower than twice `peak` columns is a gate, not run-off.
 */
export function runoffSurface(kinds: Uint8Array, n: number, peak = 4): Uint8Array {
  const rows = INSIDE + ROWS;
  const m = settle(kinds, n, rows);
  const paint = (c: number) => c >= 1 && c <= 5;
  // the road drawn from the map lies up to 3 m off the photo's: the strip painted along its edge says by how much
  const start = Array.from({ length: n }, (_, i) => {
    for (let k = 0; k < INSIDE * 2; k++) if ([KIND.red, KIND.green, KIND.blue].includes(m[k * n + i] as 1)) return k - INSIDE;
    return null;
  });
  const cells = new Uint8Array(n * ROWS);
  const middle = (v: number[], i: number, reach: number) => Array.from({ length: 2 * reach + 1 }, (_, a) => v[(i + a - reach + n) % n]).sort((a, b) => a - b)[reach];
  const shift = start.map((_, i) => {
    const near = Array.from({ length: 25 }, (_, a) => start[(i + a - 12 + n) % n]).filter((v): v is number => v !== null).sort((a, b) => a - b);
    return near.length > 5 ? near[near.length >> 1] : 0;
  });
  const at = (i: number, k: number) => (k + INSIDE + shift[i] < rows && k + INSIDE + shift[i] >= 0 ? m[(k + INSIDE + shift[i]) * n + i] : 0);
  // how far out the run-off reaches: to where 2 m of grass begin (a column stopped short by a blurred edge or a shadow goes with its neighbours)
  const reach = start.map((_, i) => {
    let [k, bare] = [0, 0];
    for (; k < ROWS && bare < 4; k++) bare = at(i, k) ? 0 : bare + 1;
    return k - bare;
  });
  const ends = level(reach, peak, Math.max(11, peak));
  const fence = start.map((_, i) => {
    for (let run = 0, q = ends[i] + 1; q < ROWS; q++) {
      run = at(i, q) === KIND.tarmac || at(i, q) === KIND.gravel ? run + 1 : 0;
      if (run === 6) return q - 5;
    }
    return ROWS;
  });
  for (let i = 0; i < n; i++) {
    const end = ends[i];
    let last: number = KIND.tarmac;
    for (let k = 0; k < end; k++) cells[k * n + i] = last = at(i, k) || last;
    // the road's own new tarmac, where it is wider than ours
    for (let k = 0; k < 10 && cells[k * n + i] === KIND.fresh; k++) cells[k * n + i] = KIND.tarmac;
    const f = middle(fence, i, 7);
    if (f < ROWS && f >= end) cells[f * n + i] = KIND.fence;
  }
  tidy(cells, n, ends);
  // specks of paint are cars, signs and letters
  const seen = new Uint8Array(cells.length);
  for (let s = 0; s < cells.length; s++) {
    if (seen[s] || !(paint(cells[s]) || cells[s] === KIND.fresh)) continue;
    const patch = [s];
    seen[s] = 1;
    for (let q = 0; q < patch.length; q++) {
      const [i, k] = [patch[q] % n, Math.floor(patch[q] / n)];
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = (k + b) * n + ((i + a + n) % n);
        if (k + b >= 0 && k + b < ROWS && !seen[p] && (paint(cells[p]) || cells[p] === KIND.fresh)) seen[p] = patch.push(p) && 1;
      }
    }
    if (patch.length < 40) for (const p of patch) cells[p] = KIND.tarmac;
  }
  return cells;
}

/**
 * The same from a satellite's 10 m pixels, where only a wide patch of blue can be told apart (Yas Marina): it starts at the
 * road's edge, since the pixels there are half road, and its outer edge is evened out.
 */
export function bluePatches(kinds: Uint8Array, n: number): Uint8Array {
  const to = Array.from({ length: n }, (_, i) => {
    const row = (k: number) => kinds[(k + INSIDE) * n + i] === KIND.blue;
    let k = 0;
    while (k < 20 && !row(k)) k++;
    if (k === 20) return 0;
    while (k < ROWS && (row(k) || row(k + 1) || row(k + 2))) k++;
    return k;
  });
  const even = level(to, 10, 20);
  const cells = new Uint8Array(n * ROWS);
  for (let i = 0; i < n; i++) {
    const near = Array.from({ length: 25 }, (_, a) => even[(i + a - 12 + n) % n]);
    const end = even[i] ? near.reduce((a, b) => a + b) / 25 : 0;
    for (let k = 0; k < end; k++) cells[k * n + i] = KIND.blue;
  }
  return cells;
}
