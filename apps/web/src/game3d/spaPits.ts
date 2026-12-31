import * as THREE from "three";
import { type V3, solids } from "./solids";
import type { SpielbergPart } from "./spielbergPits";

/**
 * Spa's pits, 300 m along the start straight: garages under grey corrugated metal, a band of windows with a shade of
 * slats over it, orange brick at the stairs, the middle part standing out over the lane, terraces under a white roof;
 * at the Bus Stop end the taller block with the podium in its niche, and the box with five small windows. The plan is
 * traced from Wallonia's open aerial photo, the shapes are from photographs, the heights estimated (about a metre
 * either way). Its marks are ours.
 *
 * s runs the way the cars go, r back from the map's front line (m); heights are over the lane. The road's edge is at r = -17.4.
 */
export const spaAt = (s: number, r: number): [number, number] => [-153.7 - 0.4994 * s + 0.8664 * r, 938.6 + 0.8664 * s + 0.4994 * r];
export const SPA_PODIUM = { s0: 45, s1: 60.5, front: -1.9, deck: 5.6 };

/** the middles of the stairs, open to the paddock */
const STAIRS = [59.4, 101.7, 150.7, 193, 235.5, 278];
const END = 299;
/** the front of the floors over the garages, which stand out from s = 93 to 172 */
const frontAt = (s: number) => (s < 93 ? 1.3 : s < 172 ? -1.4 : 1.5);
const [WALL, BACK, TERRACE, ROOF] = [1.5, 23.8, 8.9, 12.2];
const BRICK = "#b9532f", WHITE = "#ecece8", INSIDE = "#cbc5b6", DARK = "#24272b", DECK = "#9a978f", STEEL = "#767d83", SHUTTER = "#9da1a4", RED = "#c8303a", TAN = "#d9c2a4", GREEN = "#2f7d4a";

/** corrugated sheet lying down: one rib, which the walls repeat every 0.24 m */
export function ribTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [4, 32];
  const g = c.getContext("2d")!;
  for (let y = 0; y < 32; y++) {
    const v = Math.round(146 + 36 * Math.cos((y / 32) * 2 * Math.PI));
    g.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    g.fillRect(0, y, 4, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function spaPits(groundAt: (x: number, y: number) => number, fine: boolean, put: (part: SpielbergPart | "ribs", g: THREE.BufferGeometry) => void): void {
  const [g0, g1] = [groundAt(...spaAt(0, -5)), groundAt(...spaAt(END, -5))];
  const level = (s: number) => g0 + ((g1 - g0) * Math.max(0, Math.min(END, s))) / END;
  const { face, wall, box, post, flat, skin, glazing, flush } = solids<SpielbergPart | "ribs">(([s, r, h]: V3): V3 => {
    const [x, y] = spaAt(s, r);
    return [x, level(s) + h, -y];
  });
  /** an upright sheet of ribbed metal from a to b (s, r) */
  const sheet = (a: [number, number], b: [number, number], h0: number, h1: number) => face("ribs", "", [[...a, h0], [...b, h0], [...b, h1], [...a, h1]], [[0, h0 / 0.24], [1, h0 / 0.24], [1, h1 / 0.24], [0, h1 / 0.24]]);
  const panes = (s0: number, s1: number, r: number, h0: number, h1: number, rows: number[] = []) => glazing("glass", DARK, s0, s1, [r, h0], [r, h1], fine ? 1.6 : 6.4, rows);
  const rail = (s0: number, s1: number, r: number, h: number) => {
    for (const y of fine ? [0.4, 0.75, 1.1] : [1.1]) skin("matt", STEEL, s0, s1, [r, h + y - 0.03], [r, h + y + 0.03]);
    for (let s = s0; s <= s1; s += 3.2) post([s, r, h], [s, r, h + 1.1], 0.03);
  };

  // ---- the garages between the stairs: white posts, a box for the shutter, one in six closed
  const DOOR = 3.3;
  let count = 0;
  const garages = (s0: number, s1: number) => {
    const n = Math.round((s1 - s0) / 6.2);
    const w = (s1 - s0) / n;
    wall(INSIDE, [s0, 12], [s1, 12], 0, DOOR);
    skin("matt", DARK, s0, s1, [12, DOOR], [WALL, DOOR]);
    for (let k = 0; k <= n; k++) {
      const s = s0 + k * w;
      box("matt", WHITE, s - 0.28, s + 0.28, WALL - 0.12, WALL + 0.4, -1, DOOR);
      wall(INSIDE, [s, WALL + 0.3], [s, 12], 0, DOOR);
      if (k === n) break;
      box("matt", SHUTTER, s + 0.3, s + w - 0.3, WALL - 0.25, WALL + 0.3, DOOR - 0.1, DOOR + 0.5);
      if (count++ % 6 === 4) sheet([s, WALL + 0.2], [s + w, WALL + 0.2], 0, DOOR);
      for (const u of fine ? [0.3, 0.7] : [0.5]) face("light", "", [[s + w * u - 0.12, WALL + 1, DOOR - 0.06], [s + w * u + 0.12, WALL + 1, DOOR - 0.06], [s + w * u + 0.12, 11, DOOR - 0.06], [s + w * u - 0.12, 11, DOOR - 0.06]]);
      if (fine) box("matt", STEEL, s + 0.8, s + w - 0.8, 10.8, 11.8, 0, 1.1);
    }
  };
  const starts = [15, ...STAIRS.map((s) => s + 2.8)];
  starts.forEach((s, k) => garages(s, STAIRS[k] ? STAIRS[k] - 2.8 : END));

  // ---- the floors over them, in stretches with one front
  for (const [a, b] of [[61, 93], [93, 172], [172, END]]) {
    const r = frontAt(a);
    if (r < WALL) skin("matt", DARK, a, b, [WALL, DOOR + 1], [r, DOOR + 1.1]);
    sheet([a, WALL], [b, WALL], DOOR, DOOR + 1.1);
    sheet([a, r], [b, r], DOOR + 1.1, a === 61 ? TERRACE + 0.5 : 5.3);
    if (a > 61) {
      panes(a + 0.6, b - 0.6, r + 0.15, 5.3, 7.8, [0.72]);
      sheet([a, r], [b, r], 7.8, TERRACE + 0.5);
      skin("matt", DARK, a, b, [r, 5.3], [r + 0.2, 5.3]);
      // the shade over the windows, between the brick
      const cuts = [a - 2.8, ...STAIRS.filter((s) => a === 172 && s > a), b + 2.8];
      for (let n = 0; n + 1 < cuts.length; n++) for (let k = 0; k < (fine ? 6 : 2); k++) skin("matt", SHUTTER, cuts[n] + 2.8, cuts[n + 1] - 2.8, [r - 0.1 - k * (fine ? 0.24 : 0.7), 7.9], [r - 0.2 - k * (fine ? 0.24 : 0.7), 8.02]);
      for (let s = a; fine && s <= b; s += 3.2) if (a < 172 || STAIRS.every((c) => Math.abs(c - s) > 2.8)) post([s, r, 7.88], [s, r - 1.45, 7.96], 0.04);
    }
    skin("matt", SHUTTER, a, b, [r - 0.06, TERRACE + 0.42], [r - 0.06, TERRACE + 0.55]);
    rail(a, b, r + 0.1, TERRACE + 0.5);
    flat(DECK, a, b, r, 10, TERRACE);
    panes(a, b, 8, TERRACE, ROOF);
    for (const s of [a, b]) sheet([s, r], [s, WALL + 0.2], DOOR + 1.1, TERRACE + 0.5);
  }
  sheet([END, WALL], [END, BACK], -2, ROOF);
  // brick at the stairs, from the lane past the windows; under the part that stands out only as far as its floor
  for (const s of STAIRS.slice(1)) {
    const under = s > 93 && s < 172;
    box("matt", BRICK, s - 2.8, s + 2.8, under ? 1 : 0.2, WALL + 0.6, -1, under ? DOOR + 1.1 : TERRACE - 0.4);
    if (fine) face("matt", DARK, [[s - 1.7, (under ? 1 : 0.2) - 0.03, 0], [s - 0.7, (under ? 1 : 0.2) - 0.03, 0], [s - 0.7, (under ? 1 : 0.2) - 0.03, 2.1], [s - 1.7, (under ? 1 : 0.2) - 0.03, 2.1]]);
  }

  // ---- the back, the stairs down to the paddock, and the white roof, sheet by sheet with its shallow folds
  const pieces: [number, number][] = STAIRS.map((s, k) => [s + 2, (STAIRS[k + 1] ?? END + 2) - 2]);
  for (const [a, b] of pieces) {
    sheet([a, BACK], [b, BACK], -2, TERRACE);
    flat(DECK, a, b, 10, BACK, TERRACE);
    rail(a, b, BACK - 0.1, TERRACE);
    for (const s of [a, b]) if (s < END) sheet([s, 10], [s, BACK], -1, ROOF - 0.1);
    const n = Math.round((b - a) / 6.36);
    for (let k = 0; k < n; k++) {
      const s = a + ((k + 0.5) * (b - a)) / n;
      face("matt", SHUTTER, [[s - 2.2, BACK + 0.05, 0], [s + 2.2, BACK + 0.05, 0], [s + 2.2, BACK + 0.05, 3], [s - 2.2, BACK + 0.05, 3]]);
      face("glass", "", [[s - 2.4, BACK + 0.05, 5.2], [s + 2.4, BACK + 0.05, 5.2], [s + 2.4, BACK + 0.05, 7.2], [s - 2.4, BACK + 0.05, 7.2]]);
    }
  }
  for (const s of STAIRS.slice(1)) {
    wall(DARK, [s - 2, 10], [s + 2, 10], -1, ROOF);
    face("matt", STEEL, [[s - 1.5, 10, 8.6], [s - 1.5, 30, 0], [s + 1.5, 30, 0], [s + 1.5, 10, 8.6]]);
    for (const e of [-1.5, 1.5]) face("matt", STEEL, [[s + e, 10, 8.3], [s + e, 30, -0.3], [s + e, 30, 1], [s + e, 10, 9.6]]);
  }
  const BAY = 6.36;
  const roof = (s0: number, s1: number, r0: number, r1: number) => {
    const n = Math.max(1, Math.round((s1 - s0) / BAY));
    const w = (s1 - s0) / n;
    const top = (r: number) => ROOF + 0.03 * r;
    for (let k = 0; k < n; k++)
      for (const [a, b, x, y] of [[0, 0.5, 0, 0.22], [0.5, 1, 0.22, 0]]) {
        const [p, q] = [s0 + (k + a) * w, s0 + (k + b) * w];
        face("matt", WHITE, [[p, r0, top(r0) + x], [p, r1, top(r1) + x], [q, r1, top(r1) + y], [q, r0, top(r0) + y]]);
      }
    skin("matt", WHITE, s0, s1, [r0, top(r0) - 0.35], [r0, top(r0) + 0.02]);
    for (let k = 0; k <= n; k++) if (r0 < 8) post([s0 + k * w, r0 + 0.25, TERRACE], [s0 + k * w, r0 + 0.25, top(r0)], 0.09, WHITE);
  };
  for (const [a, b] of [[61, 93], [93, 172], [172, END]]) roof(a, b, frontAt(a) - 0.1, 10);
  for (const [a, b] of pieces) roof(a, b, 10, BACK + 0.2);

  // ---- the box at the Bus Stop end: dark below, ribbed metal above, five windows, a terrace on top
  const TOP = 12.4;
  const [X0, X1, XB] = [1.5, 14.5, 22.7];
  for (const [a, b] of [[[X0, 1.3], [X1, 1.3]], [[X0, 1.3], [X0, XB]], [[X0, XB], [X1, XB]]] as [[number, number], [number, number]][]) {
    wall(DARK, a, b, -3, 4.1);
    sheet(a, b, 4.1, TOP + 0.6);
  }
  flat(DECK, X0, X1, 1.3, XB, TOP);
  for (let k = 0; k < 5; k++) {
    const r = 4.6 + k * 3.4;
    face("glass", "", [[X0 - 0.05, r, 7.8], [X0 - 0.05, r + 1.2, 7.8], [X0 - 0.05, r + 1.2, 9], [X0 - 0.05, r, 9]]);
  }
  rail(X0, X1, 1.4, TOP + 0.4);
  // ---- the taller block: windows behind the lane, a balcony of ribbed metal standing out, a glass floor under a flat roof
  const [B0, B1, P0] = [14.5, 61, SPA_PODIUM.s0 - 0.4];
  sheet([B0, 2.4], [B1, 2.4], DOOR, 5.6);
  panes(B0, P0, 2, 5.6, 9.9, [0.5]);
  sheet([B0, -1.4], [P0, -1.4], 9.9, TOP + 0.6);
  skin("matt", DARK, B0, P0, [2.4, 9.9], [-1.4, 9.9]);
  flat(DECK, B0, P0, -1.4, 2.4, TOP);
  for (const s of [B0, P0]) sheet([s, -1.4], [s, 2.4], 9.9, TOP + 0.6);
  rail(B0, P0, -1.3, TOP + 0.5);
  sheet([P0, 2.4], [B1, 2.4], 5.6, TOP + 0.6);
  flat(DECK, B0, B1, 2.4, XB, TOP);
  sheet([B0, XB], [B1, XB], -2, TOP);
  rail(B0, B1, XB - 0.1, TOP);
  sheet([B1, WALL], [B1, XB], DOOR, TOP + 0.5);
  const [HIGH, HB] = [16.6, 14.2];
  panes(B0 + 0.5, 57.5, 3.4, TOP, HIGH - 0.8);
  sheet([B0 + 0.5, HB], [57.5, HB], TOP, HIGH);
  for (const s of [B0 + 0.5, 57.5]) sheet([s, 3.4], [s, HB], TOP, HIGH);
  box("matt", DARK, B0, 58, 0.6, HB, HIGH - 0.8, HIGH);
  flat(STEEL, B0, 58, 0.6, HB, HIGH + 0.03);
  for (let n = 0; n < 5; n++) {
    // the tent on its terrace: five peaks
    const [a, b, m, q] = [20 + n * 7.4, 27.4 + n * 7.4, 23.7 + n * 7.4, 18.3];
    const c: [number, number][] = [[a, HB + 0.1], [b, HB + 0.1], [b, XB - 0.3], [a, XB - 0.3]];
    c.forEach((p, k) => {
      const z = c[(k + 1) % 4];
      face("matt", TAN, [[...z, 15], [...p, 15], [m, q, 16.8]]);
      post([...p, TOP], [...p, 15], 0.06, WHITE);
    });
  }

  // ---- the podium: a balcony in its niche, a curved white shell round the backdrop
  {
    const { s0, s1, front, deck: D } = SPA_PODIUM;
    box("matt", DARK, s0, s1, front, 2.4, D - 0.4, D - 0.02);
    flat(GREEN, s0, s1, front, 2.4, D);
    skin("matt", WHITE, s0, s1, [front - 0.04, D - 0.9], [front - 0.04, D + 0.05]);
    rail(s0, s1, front + 0.06, D);
    for (const s of [s0, s1]) post([s, front + 0.3, -1], [s, front + 0.3, D], 0.14, WHITE);
    const m = (s0 + s1) / 2;
    // (its lettering reads from the track: from the far end back)
    face("sign", "", [[m + 3.6, 1.9, D], [m - 3.6, 1.9, D], [m - 3.6, 1.9, D + 3.4], [m + 3.6, 1.9, D + 3.4]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const e of [-1, 1]) face("matt", WHITE, [[m + e * 3.6, 1.9, D], [m + e * 4.7, 0.5, D], [m + e * 5, 0.2, D + 5], [m + e * 3.6, 1.9, D + 5]]);
    face("matt", WHITE, [[m - 3.6, 1.85, D + 3.4], [m + 3.6, 1.85, D + 3.4], [m + 3.6, 1.6, D + 5], [m - 3.6, 1.6, D + 5]]);
    const arc = (k: number): [number, number] => [m - 5.6 + 1.4 * k, D + 5 + 0.95 * Math.sin((k / 8) * Math.PI)];
    for (let k = 0; k < 8; k++) {
      const [[a, h], [b, i]] = [arc(k), arc(k + 1)];
      face("matt", WHITE, [[a, -1.2, h], [a, 2.2, h + 0.3], [b, 2.2, i + 0.3], [b, -1.2, i]]);
      face("matt", WHITE, [[a, -1.2, h - 0.25], [b, -1.2, i - 0.25], [b, -1.2, i], [a, -1.2, h]]);
    }
    for (const [x, h] of [[0, 0.9], [1.4, 0.6], [-1.4, 0.4]]) box("matt", WHITE, m + x - 0.7, m + x + 0.7, -0.1, 1.2, D, D + h);
  }

  // ---- the lattice over the lane by the box, on a post at the pit wall
  for (const r of [8, 9.2]) {
    for (const h of [6, 7.4]) box("matt", STEEL, r - 0.07, r + 0.07, -14, 1.3, h - 0.07, h + 0.07);
    for (let k = 0; k < 10; k++) post([r, -14 + k * 1.53, k % 2 ? 6 : 7.4], [r, -12.47 + k * 1.53, k % 2 ? 7.4 : 6], 0.05);
    box("matt", STEEL, r - 0.12, r + 0.12, -14.2, -13.95, -1, 7.4);
  }

  // ---- the lane, on the ground as it lies: the fast lane, the red strip between white lines, the line the crews keep behind
  const on = (s: number, r: number, h: number): V3 => [s, r, groundAt(...spaAt(s, r)) - level(s) + h];
  const lay = (part: SpielbergPart, colour: string, s0: number, s1: number, r0: number, r1: number, h: number) => {
    for (let s = s0; s < s1; s += 6) face(part, colour, [on(s, r0, h), on(s, r1, h), on(s + 6, r1, h), on(s + 6, r0, h)], part === "road" ? [[r0 / 12, s / 12], [r1 / 12, s / 12], [r1 / 12, (s + 6) / 12], [r0 / 12, (s + 6) / 12]] : undefined);
  };
  for (const [r0, r1] of [[-14, -9.8], [-9.8, -5.8], [-5.8, -2.2], [-2.2, WALL]]) lay("road", "", 0, 306, r0, r1, 0.05);
  for (const [r0, r1, colour] of [[-9.95, -9.75, WHITE], [-9.75, -8.15, RED], [-8.15, -7.95, WHITE], [-2.35, -2.2, WHITE]] as [number, number, string][]) lay("matt", colour, 4, 304, r0, r1, 0.06);
  for (const [r0, r1] of [[WALL, 5], [5, 8.5], [8.5, 12]]) lay("matt", INSIDE, 15, END - 6, r0, r1, 0.06);
  flush(put);
}
