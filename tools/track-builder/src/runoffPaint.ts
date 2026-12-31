/** The paint on a run-off, read from an aerial photo that has been unrolled beside the road. */

/** what a patch is painted with: 0 nothing, then the colours in this order */
export type Paint = "green" | "red" | "yellow" | "white";
export const PAINTS: Paint[] = ["green", "red", "yellow", "white"];

/** rows of the unrolled photo begin this far inside the road's edge (m), and stand this far apart */
export const INSIDE = 3;
export const PITCH = 0.25;
/** how far out the paint is kept (m), in rows */
export const ROWS = 72;

function colourOf(r: number, g: number, b: number, fade: number): number {
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const sat = hi ? (hi - lo) / hi : 0;
  if (hi > 205 && sat < 0.14) return 4;
  if (hi === lo) return 0;
  const hue = 60 * (hi === r ? ((g - b) / (hi - lo) + 6) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4);
  // (grass is yellower than any run-off's green, and far duller)
  // (where the colours are pale only the hue still parts them)
  if (hue > (fade < 1 ? 150 : 135) && hue < 186 && sat > (fade < 1 ? 0.2 : 0.3) && hi > 105) return 1;
  if ((hue < 14 || hue > 340) && sat > 0.42 * fade && hi > 120) return 2;
  if (hue > 38 && hue < 62 && sat > 0.36 * fade && hi > (fade < 1 ? 232 : 170)) return 3;
  return 0;
}

/**
 * rgb: the photo, `n` columns along the lap by INSIDE / PITCH + ROWS rows outwards. Returns n x ROWS paint numbers,
 * row by row, measured from the painted edge of the road. Lettering inside a painted patch is painted over.
 * fade: how strong the photo's colours are, 1 for full.
 */
export function runoffPaint(rgb: Uint8Array, n: number, allowed: Paint[], fade = 1): Uint8Array {
  const inner = INSIDE / PITCH;
  const rows = inner + ROWS;
  const at = (i: number, k: number) => k * n + ((i % n) + n) % n;
  let m = new Uint8Array(n * rows);
  for (let p = 0; p < m.length; p++) {
    const c = colourOf(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2], fade);
    if (c && allowed.includes(PAINTS[c - 1])) m[p] = c;
  }
  // gaps and letters up to about 3 m close over, one colour at a time
  const close = (c: number, along: number, out: number) => {
    const grown = new Uint8Array(m.length);
    for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) if (m[at(i, k)] === c) for (let b = -out; b <= out; b++) for (let a = -along; a <= along; a++) if (k + b >= 0 && k + b < rows) grown[at(i + a, k + b)] = 1;
    const shut = m.slice();
    for (let k = 0; k < rows; k++)
      for (let i = 0; i < n; i++) {
        if (m[at(i, k)]) continue;
        let all = true;
        for (let b = -out; all && b <= out; b++) for (let a = -along; all && a <= along; a++) all = k + b < 0 || k + b >= rows || grown[at(i + a, k + b)] === 1;
        if (all) shut[at(i, k)] = c;
      }
    m = shut;
  };
  const white = allowed.includes("white");
  // white is part of the pattern only between two of the other colours: elsewhere it is an edge line or pale gravel
  for (let i = 0; i < n; i++)
    for (let k = 0; k < rows; k++) {
      if (m[at(i, k)] !== 4) continue;
      let [a, e] = [k, k];
      while (e < rows && m[at(i, e)] === 4) e++;
      const beside = (q: number, way: number) => [0, 1, 2].some((x) => q + x * way >= 0 && q + x * way < rows && [2, 3].includes(m[at(i, q + x * way)]));
      if (e - a > 30 || !beside(a - 1, -1) || !beside(e, 1)) for (; a < e; a++) m[at(i, a)] = 0;
      k = e;
    }
  close(1, 1, 2);
  // (where white is part of the pattern the gaps are not letters)
  close(2, white ? 0 : 1, white ? 1 : 5);
  if (white) close(3, 1, 2);
  // a kerb's blocks and the edge line are narrower than any painted strip
  for (let i = 0; i < n; i++)
    for (let k = 0; k < rows; ) {
      let e = k;
      while (e < rows && m[at(i, e)] === m[at(i, k)]) e++;
      if (e - k < [0, 3, 6, 4, 4][m[at(i, k)]]) for (let q = k; q < e; q++) m[at(i, q)] = 0;
      k = e;
    }
  // nor is a strip shorter than three points (a gantry's shadow, one block of a kerb)
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      if (!m[at(i, k)] || m[at(i - 1, k)]) continue;
      let e = i;
      while (e - i < 3 && m[at(e, k)]) e++;
      if (e - i < 3) for (let q = i; q < e; q++) m[at(q, k)] = 0;
    }
  // patches of paint that belong to the track: they come up to the road's edge, or are wide greens beside it
  // (pit lanes, lorries and tyre walls stand further off)
  const seen = new Uint8Array(m.length);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const patch = [s];
    seen[s] = 1;
    let [nearest, green] = [Infinity, 0];
    for (let q = 0; q < patch.length; q++) {
      const [i, k] = [patch[q] % n, Math.floor(patch[q] / n)];
      nearest = Math.min(nearest, k);
      green += +(m[patch[q]] === 1);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = at(i + a, k + b);
        if (k + b >= 0 && k + b < rows && m[p] && !seen[p]) seen[p] = patch.push(p) && 1;
      }
    }
    const keep = patch.length >= 24 && (nearest < inner + 10 || (green > 250 && nearest < inner + 40));
    if (!keep) for (const p of patch) m[p] = 0;
  }
  // what is left open inside a patch is lettering
  if (!white) {
    seen.fill(0);
    for (let s = 0; s < m.length; s++) {
      if (m[s] || seen[s]) continue;
      const hole = [s];
      seen[s] = 1;
      let [open, colour] = [false, 0];
      for (let q = 0; q < hole.length; q++) {
        const [i, k] = [hole[q] % n, Math.floor(hole[q] / n)];
        open ||= k === 0 || k === rows - 1;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const p = at(i + a, k + b);
          if (k + b < 0 || k + b >= rows) continue;
          if (m[p]) colour = m[p];
          else if (!seen[p]) seen[p] = hole.push(p) && 1;
        }
      }
      if (!open && hole.length < 700) for (const p of hole) m[p] = colour;
    }
  }
  // the road drawn from the map can lie a metre or two off the photo's: the paint starts at its edge
  const start = Array.from({ length: n }, (_, i) => {
    let k = 0;
    while (k < inner + 5 && !m[at(i, k)]) k++;
    return k < inner + 5 ? k - inner : null;
  });
  const out = new Uint8Array(n * ROWS);
  for (let i = 0; i < n; i++) {
    const near = Array.from({ length: 7 }, (_, a) => start[(i + a - 3 + n) % n]).filter((v): v is number => v !== null).sort((a, b) => a - b);
    const shift = near.length ? near[near.length >> 1] : 0;
    for (let k = 0; k < ROWS; k++) {
      const from = k + inner + shift;
      out[k * n + i] = from >= 0 && from < rows ? m[at(i, from)] : 0;
    }
  }
  return out;
}

/** pairs of bytes: a paint number and how many times it repeats */
export function pack(m: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < m.length; ) {
    let e = i;
    while (e < m.length && e - i < 255 && m[e] === m[i]) e++;
    out.push(m[i], e - i);
    i = e;
  }
  return Uint8Array.from(out);
}
