/**
 * Where a lap crosses over itself: Suzuka's figure of eight. The height map holds one height per place, so there the
 * ground is the lower road's; the upper road, with its rails and fences, is lifted off it onto a bridge.
 */
export interface Flyover {
  /** the centre-line index of the crossing on the lower road and on the upper one */
  under: number;
  over: number;
  /** how far the two roads are moved apart from the heights as measured (m): the satellite saw the bridge from above */
  up: number;
  down: number;
}
export const FLYOVERS: Record<string, Flyover> = { suzuka: { under: 928, over: 1877, up: 2.6, down: 1.9 } };

/** The upper road stands clear of the ground this many points either side of the crossing. */
export const DECK = 14;
/** The ground stays at the lower road's level this far from its centre line (m): the 5 m mesh climbs from there. */
export const CUTTING = 14;
/** The top of the upper road's embankment, either side of its centre line (m). */
export const CREST = 10.5;

/** The two roads eased apart over 150 m each way; the deck itself is straight. */
export function separate(profile: Float64Array, step: number, f: Flyover) {
  const N = profile.length;
  const reach = Math.floor(150 / step);
  for (let k = -reach; k <= reach; k++) {
    const ease = 0.5 + 0.5 * Math.cos((Math.PI * k) / reach);
    profile[(f.over + k + N) % N] += f.up * ease;
    profile[(f.under + k + N) % N] -= f.down * ease;
  }
  const [a, b] = [profile[f.over - DECK], profile[f.over + DECK]];
  for (let k = -DECK; k <= DECK; k++) profile[f.over + k] = a + ((b - a) * (k + DECK)) / (2 * DECK);
}

/**
 * Heights read off the ground along a lap, put back on the bridge: a drop of over 0.8 m from one sample to the next with
 * the rise back within 60 m is the road below, seen through the deck. `every` steps over interleaved rows.
 */
export function bridged<T extends { [i: number]: number; length: number }>(h: T, s: ArrayLike<number>, every = 1): T {
  for (let row = 0; row < every; row++)
    for (let i = row + every; i < h.length; i += every) {
      const from = i - every;
      if (h[i] > h[from] - 0.8) continue;
      let to = i + every;
      while (to < h.length && h[to] < h[to - every] + 0.8 && s[to] - s[from] < 60) to += every;
      if (to >= h.length || s[to] - s[from] >= 60) continue;
      for (let k = i; k < to; k += every) h[k] = h[from] + ((h[to] - h[from]) * (s[k] - s[from])) / (s[to] - s[from]);
    }
  return h;
}
