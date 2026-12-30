/**
 * How fast a speed (m/s) feels, 0 to 1. The arcade racers feel quick long before the top speed: most of it is there by
 * 200 km/h (0.85), and the rest comes slowly up to 330. The lens, the camera's height, the blur and the wind follow it.
 */
export function rush(v: number): number {
  const t = Math.min(1, Math.max(0, (v - 15) / 50));
  return 0.8 * t * t * (3 - 2 * t) + 0.2 * Math.min(1, Math.max(0, v / 92));
}
