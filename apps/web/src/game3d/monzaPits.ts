import type * as THREE from "three";
import { type V3, solids } from "./solids";
import type { SpielbergPart } from "./spielbergPits";

/**
 * Monza's pits: 243 m of garages under a floor of glass that leans out over the lane, a terrace on top under white
 * fabric, a round tower at each end; north of it the taller block at the start line; and near the Parabolica end the
 * podium, a disc on one column that the drivers reach over a bridge. The plan is traced from Italy's open aerial photo,
 * the shapes are from photographs, the heights estimated (half a metre either way). Its marks are ours.
 *
 * s runs the way the cars go, r back from the map's front line (m); heights are over the lane. The track is at r = -26.
 */
export const monzaAt = (s: number, r: number): [number, number] => [-427.2 + 0.10675 * s + 0.99429 * r, -801.1 + 0.99429 * s - 0.10675 * r];
/** the disc the podium stands on */
export const MONZA_PODIUM = { s: 30.6, r: -16.6, radius: 5, deck: 6.1 };

const [S0, BAY, BAYS] = [-3, 9.72, 25];
const S1 = S0 + BAY * BAYS;
/** the stair blocks at the back, one every five garages */
const STAIRS = [4.5, 9.5, 14.5, 19.5].map((k) => S0 + BAY * k);
const [F, B] = [-4, 25.6];

const SILVER = "#a3a9ae", WHITE = "#ecece8", INSIDE = "#cfd2d4", DARK = "#202327", CONCRETE = "#aaa69d", DECK = "#b0aca3", STEEL = "#767d83", LOUVRE = "#8d9296", RED = "#cf2a33", GREEN = "#2f7d4a";

export function monzaPits(groundAt: (x: number, y: number) => number, fine: boolean, put: (part: SpielbergPart, g: THREE.BufferGeometry) => void): void {
  const [g0, g1] = [groundAt(...monzaAt(0, -6)), groundAt(...monzaAt(335, -6))];
  const level = (s: number) => g0 + ((g1 - g0) * Math.max(0, Math.min(335, s))) / 335;
  const { face, wall, box, post, flat, skin, glazing: panes, flush } = solids<SpielbergPart>(([s, r, h]: V3): V3 => {
    const [x, y] = monzaAt(s, r);
    return [x, level(s) + h, -y];
  });
  const glazing = (s0: number, s1: number, a: [number, number], b: [number, number], pitch: number, rows: number[]) => panes("glass", SILVER, s0, s1, a, b, pitch * (fine ? 1 : 4), rows);
  const ring = (cs: number, cr: number, radius: number, n: number) => Array.from({ length: n + 1 }, (_, k): [number, number] => [cs + radius * Math.cos((k / n) * 2 * Math.PI), cr + radius * Math.sin((k / n) * 2 * Math.PI)]);
  const drum = (part: SpielbergPart, colour: string, edge: [number, number][], h0: number, h1: number, clad = false) => {
    for (let k = 0; k + 1 < edge.length; k++) face(part, colour, [[...edge[k], h0], [...edge[k + 1], h0], [...edge[k + 1], h1], [...edge[k], h1]], clad ? [[k / 4, h0 / 3], [(k + 1) / 4, h0 / 3], [(k + 1) / 4, h1 / 3], [k / 4, h1 / 3]] : undefined);
  };
  /** (a ring runs from +s to +r, clockwise from above: turned round to face up) */
  const lid = (colour: string, edge: [number, number][], h: number) => face("matt", colour, edge.slice(1).reverse().map(([s, r]): V3 => [s, r, h]));

  // ---- the garages: two doors to a bay, rolled up, a grey pier with the team's side door between bays
  const [T, R] = [3.7, 9];
  wall(INSIDE, [S0, R], [S1, R], 0, T);
  wall(CONCRETE, [S0, F], [S1, F], -3, 0.05);
  for (let n = 0; n <= BAYS; n++) {
    const s = S0 + n * BAY;
    box("matt", SILVER, s - 0.75, s + 0.75, F, F + 0.5, 0, T);
    wall(INSIDE, [s, F + 0.4], [s, R], 0, T);
    if (n === BAYS) break;
    if (fine) face("matt", STEEL, [[s - 0.45, F - 0.02, 0.05], [s + 0.45, F - 0.02, 0.05], [s + 0.45, F - 0.02, 2.1], [s - 0.45, F - 0.02, 2.1]]);
    post([s + BAY / 2, F + 0.15, 0], [s + BAY / 2, F + 0.15, T], 0.12, SILVER);
    face("matt", LOUVRE, [[s + 0.75, F + 0.2, T - 0.5], [s + BAY - 0.75, F + 0.2, T - 0.5], [s + BAY - 0.75, F + 0.2, T], [s + 0.75, F + 0.2, T]]);
    for (const d of fine ? [0.27, 0.73] : [0.5]) face("light", "", [[s + BAY * d - 0.15, F + 1, T - 0.06], [s + BAY * d + 0.15, F + 1, T - 0.06], [s + BAY * d + 0.15, R - 1, T - 0.06], [s + BAY * d - 0.15, R - 1, T - 0.06]]);
    for (const u of [0.2, 0.4, 0.6, 0.8]) face("light", "", [[s + BAY * u - 0.5, R - 0.05, 1.5], [s + BAY * u + 0.5, R - 0.05, 1.5], [s + BAY * u + 0.5, R - 0.05, 2.1], [s + BAY * u - 0.5, R - 0.05, 2.1]]);
    box("matt", STEEL, s + 1, s + BAY - 1, R - 1, R - 0.1, 0.05, 1.1);
  }

  // ---- the floor over them: a rounded silver sill, the glass leaning out, its top row the terrace's rail
  const sill: [number, number][] = [[F, T], [F - 0.55, T + 0.12], [F - 0.8, T + 0.55]];
  const G: [number, number][] = [sill[2], [-5.95, 8.5], [-6.25, 9.5]];
  for (let k = 0; k < 2; k++) skin("matt", SILVER, S0, S1, sill[k], sill[k + 1], true);
  skin("matt", DARK, S0, S1, [R, T], [F, T]);
  glazing(S0, S1, G[0], G[1], BAY / 4, [0.2, 0.58, 0.72]);
  skin("rail", "", S0, S1, G[1], G[2]);
  skin("matt", WHITE, S0, S1, [G[2][0] - 0.05, G[2][1] - 0.04], [G[2][0] - 0.05, G[2][1] + 0.06]);
  flat(DECK, S0, S1, G[1][0], B, 8.5);
  for (const s of [S0, S1]) face("matt", SILVER, [[s, F, 0], [s, B, 0], [s, B, 8.5], [s, G[1][0], 8.5], [s, ...sill[2]], [s, ...sill[1]], [s, F, T]]);
  // the back: doors to the paddock, two floors behind metal slats, the stair blocks with their extractors
  wall(CONCRETE, [S0, B], [S1, B], -3, 3.4);
  wall(DARK, [S0, B], [S1, B], 3.4, 8.5);
  for (let h = 3.5; h < 8.6; h += fine ? 0.42 : 1.26) skin("matt", LOUVRE, S0, S1, [B + 0.12, h], [B + 0.3, h + (fine ? 0.25 : 0.75)]);
  for (let n = 0; n < BAYS * 2; n++) {
    const s = S0 + (n + 0.5) * (BAY / 2);
    face("matt", STEEL, [[s - 1.7, B + 0.04, 0], [s + 1.7, B + 0.04, 0], [s + 1.7, B + 0.04, 3], [s - 1.7, B + 0.04, 3]]);
  }
  for (const s of STAIRS) {
    box("matt", CONCRETE, s - 5, s + 5, 14, B + 0.6, 0, 12.6);
    face("glass", "", [[s - 3.5, B + 0.66, 5], [s + 3.5, B + 0.66, 5], [s + 3.5, B + 0.66, 8.6], [s - 3.5, B + 0.66, 8.6]]);
    for (const [a, b] of fine ? [[-3, 17], [0, 17], [3, 17], [-1.5, 21], [1.5, 21]] : []) drum("matt", STEEL, ring(s + a, b, 1.1, 8), 12.6, 14.6);
  }
  // the white fabric over the terrace, bay by bay, on its posts
  const eave = (r: number) => 11.5 + 2.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, (r - 0.4) / 25.8)) ** 0.85);
  const cut = fine ? [0.4, 3, 7, 11.5, 16, 21, 26.2] : [0.4, 11.5, 26.2];
  const half = BAY / 2;
  for (let n = 0; n < BAYS * 2; n++) {
    const s = S0 + n * half;
    for (let j = 0; j + 1 < cut.length; j++)
      for (const [a, b, x, y] of [[s, s + half / 2, 0, 0.35], [s + half / 2, s + half, 0.35, 0]])
        face("matt", WHITE, [[a, cut[j], eave(cut[j]) + x], [a, cut[j + 1], eave(cut[j + 1]) + x], [b, cut[j + 1], eave(cut[j + 1]) + y], [b, cut[j], eave(cut[j]) + y]]);
  }
  for (let n = 0; n <= BAYS * 2; n += fine ? 1 : 2) {
    const s = S0 + n * half;
    post([s, 0.5, 8.5], [s, 0.5, 11.5], 0.13, WHITE);
    if (!STAIRS.some((c) => Math.abs(c - s) < 5)) post([s, 25, 8.5], [s, 25, 11.8], 0.13, WHITE);
    if (fine) post([s, 0.5, 10.9], [s, 11.5, 13.4], 0.06, WHITE);
  }
  for (const r of [0.4, 26.2]) skin("matt", SILVER, S0, S1, [r, 11.25], [r, 11.55]);
  // the round towers at its ends
  for (const s of [-8.7, 234]) {
    const edge = ring(s, 10.4, 5.5, fine ? 24 : 12);
    drum("matt", SILVER, edge, -3, 13.4, true);
    const hub = ring(s, 10.4, 1.4, fine ? 24 : 12);
    for (let k = 0; k + 1 < edge.length; k++) face("matt", LOUVRE, [[...edge[k + 1], 13.4], [...edge[k], 13.4], [...hub[k], 14.2], [...hub[k + 1], 14.2]]);
    lid(DARK, hub, 14.15);
  }

  // ---- the block at the start line: glass floors stepping out, a white parapet, a terrace under a flat dark roof
  {
    const [a, b, back] = [241, 332.5, 24.5];
    glazing(a, b, [-1, 0], [-1, 3.2], 3.8, []);
    for (const [h, r] of [[3.2, -1.7], [6.5, -2.1]]) {
      skin("matt", WHITE, a, b, [r - 0.05, h], [r - 0.05, h + 0.35]);
      skin("matt", DARK, a, b, [2, h], [r, h]);
      glazing(a, b, [r, h + 0.35], [r - 0.8, h + 3.1], 2.9, [0.5]);
    }
    skin("matt", DARK, a, b, [2, 9.7], [-3.9, 9.9]);
    skin("matt", WHITE, a, b, [-3.9, 9.9], [-4.1, 12.4], true);
    flat(DECK, a, b, -4.1, 4, 12);
    skin("rail", "", a, b, [-3.9, 12.4], [-3.9, 13.2]);
    skin("glass", "", a, b, [4, 12], [4, 15.2]);
    skin("matt", DARK, a, b, [4, 15.2], [-4.3, 15.4]);
    skin("matt", STEEL, a, b, [-4.3, 15.4], [-4.3, 15.8]);
    flat(LOUVRE, a, b, -4.3, 1.8, 15.8);
    flat(WHITE, a, b, 1.8, 20.5, 16);
    flat(LOUVRE, a, b, 20.5, back, 15.8);
    for (const s of [a, b]) {
      const o = s === a ? -0.05 : 0.05;
      face("matt", WHITE, [[s, -1, -3], [s, back, -3], [s, back, 12.4], [s, -4.1, 12.4], [s, -3.9, 9.9], [s, -1, 9.7]], [[0, 0], [4, 0], [4, 4], [0, 4], [0, 3.3], [0.2, 3.2]]);
      face("matt", WHITE, [[s, 4, 12], [s, back, 12], [s, back, 15.8], [s, 4, 15.8]], [[0, 0], [3.5, 0], [3.5, 1.2], [0, 1.2]]);
      for (const h of [3.55, 6.85]) face("glass", "", [[s + o, -1, h], [s + o, 7, h], [s + o, 7, h + 2.6], [s + o, -1, h + 2.6]]);
      for (let h = 12.6; fine && h < 15.6; h += 0.45) face("matt", LOUVRE, [[s + o, 5, h], [s + o, 20, h], [s + o, 20, h + 0.2], [s + o, 5, h + 0.2]]);
    }
    wall(WHITE, [a, back], [b, back], -3, 15.8, 15.8, true);
    for (const h of [1, 4.4, 7.7]) face("glass", "", [[a + 3, back + 0.05, h], [b - 3, back + 0.05, h], [b - 3, back + 0.05, h + 1.7], [a + 3, back + 0.05, h + 1.7]]);
  }

  // ---- the podium: a round deck with a red tube round it on one dark column, the bridge from the glass
  {
    const { s, r, radius, deck: D } = MONZA_PODIUM;
    const n = fine ? 32 : 16;
    const edge = ring(s, r, radius, n);
    lid(GREEN, edge, D);
    drum("matt", DARK, edge, D - 0.45, D + 0.02);
    face("matt", DARK, edge.slice(1).map(([a, b]): V3 => [a, b, D - 0.45]));
    const tube = [[5.1, -0.95], [5.45, -0.75], [5.45, -0.5], [5.1, -0.35]].map(([q, h]) => ring(s, r, q, n).map(([a, b]): V3 => [a, b, D + h]));
    for (let j = 0; j + 1 < tube.length; j++) for (let k = 0; k < n; k++) face("matt", RED, [tube[j][k], tube[j][k + 1], tube[j + 1][k + 1], tube[j + 1][k]]);
    drum("matt", DARK, ring(s, -13.9, 0.65, fine ? 14 : 8), -1, D - 0.4);
    // the rail, with flowers along its foot; open where the bridge comes in
    const inner = ring(s, r, radius - 0.12, n);
    for (let k = 0; k < n; k++) {
      const [p, q] = [inner[k], inner[k + 1]];
      if (p[1] > r + 4.4) continue;
      post([...p, D], [...p, D + 1.15], 0.03);
      for (const h of [0.45, 0.8, 1.15]) face("matt", STEEL, [[...p, D + h - 0.025], [...q, D + h - 0.025], [...q, D + h + 0.025], [...p, D + h + 0.025]]);
      if (p[0] > s - 2) face("matt", k % 2 ? RED : WHITE, [[...p, D], [...q, D], [...q, D + 0.32], [...p, D + 0.32]]);
    }
    // the backdrop in three leaves, looking up the straight at the crowd (its lettering reads from there); white behind
    const leaf = (a: [number, number], b: [number, number], u0: number, u1: number, h: number) => {
      face("sign", "", [[...a, D], [...b, D], [...b, D + h], [...a, D + h]], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
      const back = ([x, y]: [number, number]): [number, number] => [x - 0.12, y];
      wall(WHITE, back(a), back(b), D, D + h);
    };
    leaf([s - 1.2, r + 4], [s - 2.6, r + 1.9], 0, 0.22, 3.2);
    leaf([s - 2.6, r + 1.9], [s - 2.6, r - 1.9], 0.22, 0.78, 3.7);
    leaf([s - 2.6, r - 1.9], [s - 1.2, r - 4], 0.78, 1, 3.2);
    for (const [y, h] of [[0, 0.9], [1.35, 0.6], [-1.35, 0.4]]) box("matt", WHITE, s - 1.9, s - 0.7, r + y - 0.67, r + y + 0.67, D, D + h);
    for (const y of [-1.9, 0, 1.9]) {
      post([s - 2.9, r + y, D], [s - 2.9, r + y, D + 6.4], 0.05, WHITE);
      ["#2f8f4e", WHITE, RED].forEach((c, k) => face("matt", c, [[s - 2.9 - k * 0.5, r + y, D + 5.2], [s - 3.4 - k * 0.5, r + y, D + 5.2], [s - 3.4 - k * 0.5, r + y, D + 6.3], [s - 2.9 - k * 0.5, r + y, D + 6.3]]));
    }
    box("matt", DARK, s - 1.1, s + 1.1, r + 4.6, -5, D - 0.35, D);
    for (const e of [-1.1, 1.1]) {
      face("rail", "", [[s + e, r + 4.7, D], [s + e, -5.4, D], [s + e, -5.4, D + 1.1], [s + e, r + 4.7, D + 1.1]]);
      post([s + e, r + 4.7, D + 1.1], [s + e, -5.4, D + 1.1], 0.04);
    }
  }

  // ---- the lane, on the ground as it lies: concrete at the doors, the red strip between its white lines, the fast lane
  const on = (s: number, r: number, h: number): V3 => [s, r, groundAt(...monzaAt(s, r)) - level(s) + h];
  const lay = (part: SpielbergPart, colour: string, s0: number, s1: number, r0: number, r1: number, h: number) => {
    for (let s = s0; s < s1; s += 6) face(part, colour, [on(s, r0, h), on(s, r1, h), on(s + 6, r1, h), on(s + 6, r0, h)], part === "road" ? [[r0 / 12, s / 12], [r1 / 12, s / 12], [r1 / 12, (s + 6) / 12], [r0 / 12, (s + 6) / 12]] : undefined);
  };
  lay("matt", CONCRETE, -12, 240, -8.4, F, 0.05);
  for (const [r0, r1] of [[F, 0], [0, 4.5], [4.5, R]]) lay("matt", INSIDE, S0, S1 - 1, r0, r1, 0.06);
  lay("road", "", 240, 336, -8.4, -1, 0.05);
  for (const [r0, r1, colour] of [[-8.55, -8.4, WHITE], [-9.55, -8.55, RED], [-9.7, -9.55, WHITE]] as [number, number, string][]) lay("matt", colour, -12, 240, r0, r1, 0.055);
  lay("road", "", -12, 336, -12.8, -9.7, 0.05);
  lay("road", "", 240, 336, -9.7, -8.4, 0.05);
  flush(put);
}
