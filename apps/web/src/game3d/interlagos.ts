import * as THREE from "three";

/**
 * Interlagos as the city's own aerial photo shows it (São Paulo's MDC orthophotos, CC0; measured by hand on our own
 * track frame, metres). The map (OpenStreetMap) has neither the pit lane beside the garages nor the town round it.
 */

/** the circuit's fence: the town begins outside it */
export const FENCE = [
  -349, 0, -314, 220, -230, 361, -175, 431, -63, 486, 146, 535, 494, 542, 563, 486, 556, 305, 508, 138, 473, 40, 438, -72,
  647, -155, 494, -447, 327, -614, 299, -691, -8, -726, -161, -670, -244, -587, -265, -364, -328, -57,
];

/** the pits on the left of the start straight (m along the lap; m out from the road's edge): lane, garages, the offices behind */
export const PITS = { from: -40, to: 262, wall: 1.7, laneTo: 9.6, garages: [-24, 250], front: 9.8, depth: 24, offices: [38, 51] } as const;

/** the building of the map that the garages and offices replace, and the terraces outside turn 1, which hold a stand */
export const isPitBlock = (cx: number, cy: number) => Math.hypot(cx + 118, cy + 410) < 45;
export const isTurn1Stand = (cx: number, cy: number) => Math.hypot(cx + 90, cy + 655) < 45;
/** the stands without a roof: those terraces and the long ones after the last corner */
export const isOpenStand = (cx: number, cy: number) => isTurn1Stand(cx, cy) || Math.hypot(cx + 243, cy - 198) < 45;

/** the white tents along the garages' roof: four-sided peaks, one every 11.4 m */
export function pitTents(at: (s: number, out: number) => [number, number], from: number, to: number, front: number, depth: number, base: (x: number, y: number) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = Math.round((to - from) / 11.4);
  for (let k = 0; k < n; k++) {
    const [s0, s1] = [from + ((to - from) * k) / n, from + ((to - from) * (k + 1)) / n];
    const h = base(...at(from + (to - from) / 2, front)) + 12.4;
    const rim = [at(s0, front), at(s1, front), at(s1, front + depth), at(s0, front + depth)];
    // a ridge across the roof, so the tent reads from the straight below
    const ridge = [at((s0 + s1) / 2, front + depth * 0.25), at((s0 + s1) / 2, front + depth * 0.75)];
    const tri = (...p: [number, number, number][]) => p.forEach(([x, y, z]) => pos.push(x, z, -y));
    const r = rim.map(([x, y]): [number, number, number] => [x, y, h]);
    const t = ridge.map(([x, y]): [number, number, number] => [x, y, h + 3.6]);
    tri(r[0], r[1], t[0]);
    tri(r[1], r[2], t[1], r[1], t[1], t[0]);
    tri(r[2], r[3], t[1]);
    tri(r[3], r[0], t[0], r[3], t[0], t[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

export interface TownHouse { p: number[]; h: number; roof: "tile" | "flat"; tower: boolean }

/**
 * One plot of the town (`size` m square): two rows of three houses wall to wall, most under tiles, some under a flat
 * slab or sheet metal; now and then a tower of flats, or a yard with nothing on it.
 */
export function townPlot(x: number, y: number, size: number, rnd: () => number): TownHouse[] {
  if (rnd() < 0.09) return [];
  // the streets of a neighbourhood run one way: the same turn for all the plots of a 300 m square
  const turn = Math.sin(Math.floor(x / 300) * 12.9898 + Math.floor(y / 300) * 78.233) * 43758.5453;
  const a = (turn - Math.floor(turn)) * Math.PI;
  const [ca, sa] = [Math.cos(a), Math.sin(a)];
  const box = (u0: number, u1: number, v0: number, v1: number) =>
    [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].flatMap(([u, v]) => [x + u * ca - v * sa, y + u * sa + v * ca]);
  if (rnd() < 0.012) return [{ p: box(-9, 9, -8, 8), h: 30 + rnd() * 28, roof: "flat", tower: true }];
  const half = size / 2 - 2;
  return [-1, 1].flatMap((row) =>
    [0, 1, 2].map((k) => {
      const [u0, u1] = [-half + (2 * half * k) / 3, -half + (2 * half * (k + 1)) / 3];
      const back = 9 + rnd() * 4;
      return { p: box(u0, u1, row < 0 ? -half : half - back, row < 0 ? -half + back : half), h: rnd() < 0.55 ? 3.2 + rnd() * 0.8 : 6 + rnd() * 1.4, roof: rnd() < 0.68 ? ("tile" as const) : ("flat" as const), tower: false };
    }),
  );
}
