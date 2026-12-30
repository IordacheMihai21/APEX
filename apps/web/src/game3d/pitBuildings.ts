import { CONCRETE, DARK, INSIDE, type PitKit, type Put, type RH, STEEL, WHITE, pitKit } from "./pitKit";

/**
 * The pits of nine circuits, each as it is: the plan from the map and from open aerial photographs where there are any
 * (Austin USGS, Barcelona IGN/PNOA, Imola Emilia-Romagna, Zandvoort PDOK, Interlagos São Paulo), the shapes and
 * colours from photographs, heights estimated (about a metre either way). Every mark on them is ours.
 */
export interface PitPlan {
  /** where s = 0 of the front is, and the way it runs (track frame); without them the caller gives the line (a street, a bend) */
  o?: [number, number];
  u?: [number, number];
  knots: number[];
  /** nothing may be nearer the road than this (r) */
  clear: number;
  /** the pit lane, where the map has none or only a part (s from, to, r) */
  lane?: [number, number, number];
  /** a point in another building of the map that is drawn with this one */
  also?: [number, number];
  draw: (k: PitKit) => void;
}

const TAN = "#cbb893", ROOF = "#d6d5cf", GREY = "#8d9296", RED = "#c22c36";

/** Austin: limestone and white; two long balconies of seats broken by white blocks, under one roof leaning out over the lane */
function austin(k: PitKit) {
  const E = 365.9;
  k.lane(-8, E + 8, { fast: [-18.2, -13.6], apron: [16, "#c9c3b4"], strips: [[-18.1, -17.9, WHITE], [-13.7, -13.5, WHITE]] });
  k.garages(4, E - 4, { r: 5, back: 16, door: 3.7, head: 5, bay: 7.4, post: TAN, w: 1.1, header: TAN, shutter: "#a89a80", every: 3 });
  const BLOCKS = [72, 166, 262];
  const cuts = [0, ...BLOCKS.flatMap((s) => [s - 8, s + 8]), E];
  for (const [front, h] of [[1, 5], [1.8, 9]]) {
    k.slab(WHITE, 0, E, front, 6, h, h + 0.4);
    for (let n = 0; n < cuts.length; n += 2) {
      k.glassRail(cuts[n] + 0.3, cuts[n + 1], front + 0.08, h + 0.4);
      k.seats("#7b8085", cuts[n] + 1, cuts[n + 1] - 1, front + 0.9, h + 0.45, 3);
    }
    k.panes(0.4, E - 0.4, [5.6, h + 0.4], [5.6, h + 3.6], 1.5, [0.35]);
  }
  for (const [n, s] of BLOCKS.entries()) {
    k.box("matt", WHITE, s - 8, s + 8, 1.2, 5.8, 5.4, 12.4);
    if (n < 2) k.board(s, 1.15, 7, 8, 3.1);
    // the white wings its balconies run out from
    for (const e of [-1, 1]) for (const h of [5, 9]) k.face("matt", WHITE, [[s + e * 8, 1, h], [s + e * 19, 1, h + 0.4], [s + e * 19, 1, h + 0.5], [s + e * 8, 1, h + 2.1]]);
  }
  k.strip("matt", WHITE, -1.5, E + 1.5, [[5.6, 12.4], [-0.3, 13.6], [-0.3, 14.1], [1, 14.2]]);
  k.each(-1.5, E + 1.5, (a, b) => k.flat(ROOF, a, b, 1, 26, 14.2));
  if (k.fine) for (let s = 5; s < E; s += 7.4) k.face("light", "", [[s, 1.4, 13.2], [s + 0.3, 1.4, 13.2], [s + 0.3, 1.7, 13.14], [s, 1.7, 13.14]]);
  if (k.fine) for (const r of [5, 13]) k.plant(GREY, 8 + r, E - 8, r, r + 8, 14.2, 8.3);
  for (const s of [60, 170, 330]) k.box("matt", WHITE, s, s + 9, 14, 21, 14.2, 17);
  k.back(TAN, 0, 340.7, 25.8, 14.2, [5.8, 9.8]);
  k.back(TAN, 340.7, E, 31.3, 14.2, [5.8, 9.8]);
  k.each(340.7, E, (a, b) => k.flat("#4a4e52", a, b, 26, 31.3, 14.2));
  for (const [s, r] of [[0, 25.8], [340.7, 31.3], [E, 31.3]]) k.end("#ddd6c6", s, [[s === 340.7 ? 25.8 : 5.8, -2], [r, -2], [r, 14.2], [s === 340.7 ? 25.8 : 5.8, 14.2]]);
}

/** Barcelona: six white blocks over the garages, slats before their windows, a terrace under each roof, open decks between them */
function barcelona(k: PitKit) {
  k.lane(-14, 306, { fast: [-13.6, -8.7], apron: [13, "#a29d92"], strips: [[-13.6, -13.4, WHITE], [-8.7, -8.5, WHITE], [-8.5, -7, RED], [-7, -6.8, WHITE]] });
  const [LONG, PITCH, S0] = [40.6, 48.2, -3.4];
  k.garages(0, 278, { r: 1.2, back: 13, door: 3.8, head: 4.4, bay: 5.8, post: WHITE, w: 0.4, header: DARK, shutter: "#c23a30", every: 4 });
  k.slab(WHITE, -3, 278.5, -0.6, 19, 4.4, 4.8);
  k.strip("matt", "#2b3038", -3, 278.5, [[-0.65, 4.3], [-0.65, 5.7]]);
  for (let n = 0; n < 6; n++) {
    const [a, b] = [S0 + n * PITCH, S0 + n * PITCH + LONG];
    k.panes(a + 0.3, b - 0.3, [0.2, 5.7], [0.2, 9], 2.9, [0.5]);
    // the slats that shade the glass
    for (let s = a + 0.4; s < b; s += k.fine ? 0.72 : 2.9) k.face("matt", "#8a7355", [[s, -0.55, 5.7], [s, 0.1, 5.7], [s, 0.1, 9], [s, -0.55, 9]]);
    k.slab(WHITE, a, b, -0.8, 19.6, 9, 9.4);
    k.rail(a, b, -0.7, 9.4);
    k.panes(a + 1, b - 1, [3.4, 9.4], [3.4, 12.2], 2.4);
    for (let s = a + 0.4; s <= b; s += (LONG - 0.8) / 7) k.post([s, -0.4, 9.4], [s, -0.4, 12.3], 0.09, WHITE);
    k.slab(WHITE, a, b, -2, 22, 12.2, 12.6);
    for (let j = 0; j < 6; j++) k.flat("#4a3f45", a + 2.8, b - 3, 1.1 + j * 3 + (j > 2 ? 2.4 : 0), 3 + j * 3 + (j > 2 ? 2.4 : 0), 12.65);
    if (k.fine) for (let j = 0; j < 6; j++) k.box("matt", GREY, a + 4.3 + j * 6.1, a + 6.1 + j * 6.1, 10, 11.6, 12.6, 13.4);
    k.back(WHITE, a, b, 19.6, 12.2, [5.8, 9.8]);
    for (const s of [a, b]) k.end(WHITE, s, [[0.2, 4.4], [19.6, 4.4], [19.6, 9.2], [0.2, 9.2]]);
    for (const s of [a + 1, b - 1]) k.end(WHITE, s, [[3.4, 9.2], [19.6, 9.2], [19.6, 12.2], [3.4, 12.2]]);
    if (n === 5) break;
    // the open deck to the next block, its machines, the stairs' block behind
    k.flat("#c6b08a", b, b + PITCH - LONG, -0.5, 19, 4.85);
    k.rail(b, b + PITCH - LONG, -0.5, 4.8);
    if (k.fine) k.plant(STEEL, b + 0.4, b + 6.4, 6, 14, 4.85, 2.4);
    k.box("matt", "#b9ad92", b + 0.6, b + 6.6, 19, 32, -2, 8);
  }
  k.box("matt", WHITE, 279.4, 301.4, 0.4, 18.9, -2, 6.6);
  k.panes(281, 300, [0.35, 1], [0.35, 3.2], 2.4);
  k.panes(281, 300, [0.35, 4.2], [0.35, 6], 2.4);
  k.board(290, 0.3, 6.6, 9, 2.4);
}

/** Hungaroring: low and white, two solid parapets with a row of windows between, a sand-coloured block, tents along the roof */
function hungaroring(k: PitKit) {
  const E = 313.7;
  k.lane(-14, E + 14, { fast: [-12.9, -8.6], apron: [11, "#8f8c86"], strips: [[-12.9, -12.75, WHITE], [-8.6, -8.45, WHITE], [-8.45, -7, RED], [-7, -6.85, WHITE], [-0.9, -0.75, WHITE]] });
  k.garages(0, E, { r: 1.2, back: 11, door: 3.7, head: 4.2, bay: 5.6, post: WHITE, w: 0.6, header: WHITE, shutter: "#c9cac8", every: 5 });
  k.strip("matt", WHITE, 0, E, [[1.2, 4.2], [-0.1, 4.2], [-0.1, 5.6], [0.3, 5.6], [0.3, 4.5]], true);
  k.strip("matt", STEEL, 0, E, [[0.1, 5.75], [0.1, 5.85]]);
  k.panes(0, E, [2.2, 4.4], [2.2, 7.3], 1.9, [0.4]);
  k.each(0, E, (a, b) => k.flat(CONCRETE, a, b, 0, 2.3, 4.45));
  for (let s = 0; s <= E; s += 5.6) k.box("matt", WHITE, s - 0.15, s + 0.15, 0.3, 2.1, 4.4, 7.3);
  k.strip("matt", WHITE, 0, E, [[2.2, 7.3], [-0.1, 7.3], [-0.1, 9.3], [0.3, 9.3], [0.3, 8.3]], true);
  k.each(0, E, (a, b) => k.flat("#a5a6a3", a, b, 0, 13.8, 8.35));
  k.rail(0, 118, 0.1, 9.3);
  k.back("#dddcd6", 0, E, 13.8, 8.4, [4.8]);
  for (const s of [-0.08, E + 0.08]) k.end(WHITE, s, [[0, -2], [13.8, -2], [13.8, 9.3], [0, 9.3]]);
  k.box("matt", "#e2ded2", 27, 60, 13.8, 17.6, -2, 6);
  k.box("matt", "#cdbd9c", 160, 178, -0.3, 11, 4.2, 12.4);
  k.board(169, -0.35, 8.4, 9, 3.4);
  k.box("matt", WHITE, 122, 160, 2.4, 11.5, 8.35, 12.2);
  k.panes(123, 159, [2.35, 8.9], [2.35, 11.4], 2.1, [0.5]);
  k.rail(122, 160, 0.2, 9.3);
  // white tents over the terrace towards turn 1
  for (let s = 182; s + 10 <= 304; s += 10.2) {
    k.gable("#f0efeb", s, s + 10, 0.6, 12, 10.6, 12.8);
    for (const r of [0.8, 11.8]) k.post([s, r, 8.3], [s, r, 10.6], 0.06, WHITE);
  }
  if (k.fine) k.plant(GREY, 6, 116, 4, 12, 8.35, 9.1);
}

/** Imola: garages with a balcony of seats over them under white tents, glazed stair blocks in red bars, then the big glass block under its tilted grey roof */
function imola(k: PitKit) {
  const bend = (s: number) => 0.0015 * Math.max(0, s - 195) ** 2;
  k.lane(-15, 250, { fast: [-14, -9.9], apron: [13, "#b5ad9c"], strips: [[-13.9, -13.75, WHITE], [-9.9, -9.4, RED]], bend });
  const [BRICK, BLUSH] = ["#8a4038", "#c0563f"];
  k.garages(0, 238.8, { r: 1.4, back: 13, door: 3.6, head: 4.9, bay: 5.4, post: GREY, w: 0.55, header: "#c9c6bd", shutter: BRICK, every: 5 });
  // the plain old block at the near end
  k.box("matt", "#c9bfa8", -15, -2.4, -0.6, 18.4, -2, 8.6);
  k.panes(-14, -3.4, [-0.65, 5], [-0.65, 7.4], 1.7);
  k.panes(-14, -3.4, [-0.65, 0.9], [-0.65, 3.3], 1.7);
  k.slab(CONCRETE, 0, 177.8, -1.3, 18.5, 4.9, 5.2);
  k.strip("matt", "#39423f", 0, 177.8, [[-1.35, 4.9], [-1.35, 6.2]]);
  k.rail(0, 177.8, -1.3, 5.3);
  k.seats("#3a3f45", 0.5, 177.4, -0.4, 5.6, 4);
  k.strip("matt", "#d5d2c8", 0, 177.8, [[3.2, 5.2], [3.2, 7.2]]);
  for (const [a, b] of [[-1, 49.8], [58.7, 94.3], [107.9, 143.5], [152.8, 175.4]]) {
    k.gable("#f2f2ef", a, b, 2.5, 18.6, 8.7, 11.2);
    k.strip("matt", WHITE, a, b, [[2.5, 8.4], [2.5, 8.75]]);
    for (let s = a; s <= b + 0.1; s += (b - a) / Math.round((b - a) / 5.1)) for (const r of [2.6, 18.5]) k.post([s, r, 5.2], [s, r, 8.7], 0.07, WHITE);
    k.panes(a, b, [6.8, 5.2], [6.8, 8.7], 2.5);
    k.back("#cfccc2", Math.max(0, a), b, 18.5, 5.2, []);
  }
  for (const s of [50, 98, 144.3]) {
    // the stairs: blue glass in red bars between grey piers
    k.box("matt", "#cfc9b8", s + 0.3, s + 8.2, 1.6, 17, 0, 11.6);
    k.panes(s + 0.5, s + 8, [1.5, 5.6], [1.5, 11.2], 1.5, [0.02, 0.26, 0.5, 0.74, 0.98], BLUSH);
    for (const e of [0, 8]) k.box("matt", GREY, s + e, s + e + 0.6, 0.9, 1.9, -1, 12);
  }
  // the block by the start line
  const [A, B, RB] = [178.5, 238.8, 22];
  const top = (s: number) => 11 + ((s - A) / (B - A)) * 2.4;
  k.slab(CONCRETE, A, B, -1.6, 18, 4.9, 5.4);
  k.glassRail(A, B, -1.5, 5.4);
  for (let n = 0; n < 6; n++) {
    const [a, b] = [A + ((B - A) * n) / 6, A + ((B - A) * (n + 1)) / 6];
    k.face("glass", "", [[a, 3.4, 5.4], [b, 3.4, 5.4], [b, 3.4, top(b)], [a, 3.4, top(a)]]);
    for (const s of k.fine ? [a, a + 2, a + 4, a + 6, a + 8] : [a]) k.post([s, 3.35, 5.4], [s, 3.35, top(s)], 0.05, DARK);
    // legs in a V up to the roof's edge
    for (const e of [-1, 1]) k.post([(a + b) / 2, -0.9, 5.4], [(a + b) / 2 + e * 3.2, -0.6, top((a + b) / 2 + e * 3.2)], 0.17, "#d3d5d5");
    for (const [h, c] of [[0, DARK], [0.9, "#6d777d"]] as [number, string][]) k.face("matt", c, [[a, -2, top(a) + h], [a, RB, top(a) - 1.4 + h], [b, RB, top(b) - 1.4 + h], [b, -2, top(b) + h]]);
    k.face("matt", "#4b5257", [[a, -2, top(a)], [b, -2, top(b)], [b, -2, top(b) + 0.9], [a, -2, top(a) + 0.9]]);
    k.face("matt", "#c3c5c4", [[a, 18, -2], [b, 18, -2], [b, 18, top(b) - 1.1], [a, 18, top(a) - 1.1]]);
  }
  for (const s of [A, B]) {
    k.end("#5b6267", s, [[3.4, s === A ? 5.4 : -2], [18, s === A ? 5.4 : -2], [18, top(s)], [3.4, top(s)]]);
    k.end("#4b5257", s, [[-2, top(s)], [RB, top(s) - 1.4], [RB, top(s) - 0.5], [-2, top(s) + 0.9]]);
  }
  k.board(A + 14, 3.2, 7.2, 8, 3);
}

/** Interlagos: numbered garages in cream under concrete ribs with lamps, white panels over them; the tents on top are interlagos.ts's */
function interlagos(k: PitKit) {
  const E = 274;
  const CREAM = "#cdbf94", BLUE = "#1f5fae";
  k.lane(-6, E + 6, { fast: [-7.4, -4.6], apron: [12, "#bdb9ae"], strips: [[-4.6, -4.4, WHITE], [-4.4, -3.4, BLUE], [-3.4, -3.2, WHITE]] });
  k.garages(0, E, { r: 1.6, back: 13, door: 4, head: 5, bay: 6.1, post: CREAM, w: 0.6, header: CREAM, shutter: "#a9a48f", every: 5, ribbed: true });
  // the ribs of the floor that stands out, and a lamp and a number at each garage
  for (let s = 0; s <= E; s += k.fine ? 1.02 : 6.1) k.box("matt", "#d8d2bd", s - 0.09, s + 0.09, -1.4, 1.6, 4.55, 5);
  for (let n = 0; k.fine && n < 45; n++) {
    const s = (n * E) / 45;
    k.box("matt", BLUE, s - 0.1, s + 0.1, 0.1, 1.4, 2.9, 4.2);
    k.post([s + 3, 0.2, 4], [s + 3, 0.2, 4.6], 0.03);
    k.face("light", "", [[s + 2.7, -0.1, 3.95], [s + 3.3, -0.1, 3.95], [s + 3.3, 0.5, 3.95], [s + 2.7, 0.5, 3.95]]);
  }
  k.slab("#d8d2bd", 0, E, -1.5, 23, 5, 5.35);
  const n = 18;
  for (let j = 0; j < n; j++) {
    const [a, b] = [(j * E) / n, ((j + 1) * E) / n];
    k.box("matt", DARK, a - 0.3, a + 0.3, -1.75, -1.2, 5, 10.4);
    if (j % 3 === 1) {
      k.panes(a + 0.3, b - 0.3, [-1.4, 5.7], [-1.4, 9.6], 1.5, [0.33, 0.66], "#c9cccd");
      k.strip("matt", WHITE, a, b, [[-1.45, 9.6], [-1.45, 10.4]]);
      k.strip("matt", WHITE, a, b, [[-1.45, 5.3], [-1.45, 5.7]]);
    } else k.strip("matt", j % 3 ? "#dfe1e0" : WHITE, a, b, [[-1.45, 5.3], [-1.45, 10.4]], true);
  }
  k.each(0, E, (a, b) => k.flat(ROOF, a, b, -1.4, 23.5, 10.4));
  k.back("#d9d5c8", 0, E, 23.5, 10.4, [6]);
  for (const s of [-0.08, E + 0.08]) k.end(WHITE, s, [[1.6, -2], [23.5, -2], [23.5, 10.4], [1.6, 10.4]]), k.end(WHITE, s, [[-1.45, 5], [1.6, 5], [1.6, 10.4], [-1.45, 10.4]]);
  // the podium's balcony
  k.box("matt", WHITE, 118, 132, -2.6, -1.4, 5, 5.6);
  k.glassRail(118, 132, -2.55, 5.6);
  k.board(125, -1.8, 6, 8, 3.1);
}

/** Suzuka: white, seats in steps over the garages under a thin roof on columns, three screens on it, a rounded white shell at either end */
function suzuka(k: PitKit) {
  const E = 354;
  k.lane(-10, E + 14, { fast: [-15, -10.6], apron: [13, null], strips: [[-15, -14.85, WHITE], [-10.6, -10.45, WHITE], [-0.8, -0.65, WHITE]] });
  k.garages(8, 346, { r: 1.8, back: 13, door: 3.7, head: 4.2, bay: 6, post: "#dcdedd", w: 0.5, header: "#dcdedd", shutter: "#b9bdbf", every: 4 });
  k.slab("#e4e6e5", 6, 348, 0, 25, 4.2, 4.6);
  k.strip("matt", "#e9ebea", 6, 348, [[0, 3.9], [-0.1, 5.7]], true);
  k.rail(32, 340, 0, 5.7, 2);
  k.panes(32, 340, [3, 4.6], [3, 6.6], 2, []);
  k.seats("#5d646b", 32, 340, 3.2, 7, 6);
  k.strip("matt", "#d5d8d8", 32, 340, [[3, 6.5], [2.9, 7.2]]);
  k.strip("matt", "#e9ebea", 32, 340, [[9, 9], [9, 12.4]], true);
  // race control, by the last corner
  k.box("matt", "#e6e8e7", 10, 32, -0.3, 9, 4.6, 11);
  k.panes(12, 31, [-0.35, 5.8], [-0.35, 7.6], 1.9);
  k.panes(12, 31, [-0.35, 8.8], [-0.35, 10], 1.9);
  // the podium
  k.box("matt", "#e6e8e7", 247, 262, 0, 3.2, 4.6, 5.2);
  k.board(254, 2.6, 5.3, 9, 3.4);
  // the roof: a thin sheet, a little lower at the front
  const roof: RH[] = [[25, 12.9], [14, 13.5], [4, 13.3], [-1, 12.7], [-1, 12.45], [4, 12.95], [9, 13.1]];
  k.strip("matt", "#cfd1d0", 10, 344, roof);
  for (let s = 14; s < 344; s += 9) k.post([s, 5.4, 8.2], [s, 5.4, 13], 0.16, "#e4e6e5");
  if (k.fine) for (let s = 14; s < 344; s += 3) k.post([s, -0.8, 12.38], [s, 6, 12.8], 0.05, "#dcdedd");
  for (const [a, b] of [[21, 34], [131, 139], [222, 230], [313, 321]]) {
    k.box("matt", DARK, a, b, 6.5, 24, 13.4, 13.6);
    if (k.fine) k.plant(WHITE, a + 0.6, b, 8, 23, 13.6, 2.6);
  }
  for (const s of [85, 177, 268]) {
    for (const e of [-3, 3]) k.post([s + e, 11, 13], [s + e, 11, 15.4], 0.2, "#4a4f54");
    k.box("matt", "#26292d", s - 5.2, s + 5.2, 10, 12, 15.2, 22);
    k.board(s, 9.95, 16.2, 9.6, 4.6);
  }
  // the back, rounded into the roof
  k.strip("matt", "#eceeed", 8, 346, [[25, 12.9], [28, 12.4], [30.4, 10.4], [31, 7.6], [30, 4.4]], true);
  k.panes(10, 344, [31.02, 6.6], [30.95, 8.2], 5.6);
  k.back("#d5d8d8", 10, 344, 29.4, 4.6, []);
  k.box("matt", "#e4e6e5", 217.7, 225.2, 31, 56, 4.6, 7.4);
  // the shells: rounded in plan and in section, glass at the lane's side
  const plan: RH[] = [[7, 0], [2.4, 1.4], [-0.6, 4.4], [-1.7, 9], [-1.2, 15], [0.4, 21], [3.4, 27], [8, 31]];
  const rings: RH[] = [[2.6, 4.2], [0.6, 5.6], [0, 7.6], [0.7, 9.8], [2.6, 11.8], [5.6, 12.9], [13, 13.2]];
  for (const e of [1, -1]) {
    const p = (n: number, [inset, h]: RH): [number, number, number] => {
      const [s, r] = plan[n];
      const [ds, dr] = [22 - s, 15 - r];
      const l = Math.hypot(ds, dr);
      const x = s + (ds / l) * inset;
      return [e > 0 ? x : E - x, r + (dr / l) * inset, h];
    };
    for (let n = 0; n + 1 < plan.length; n++) {
      for (let j = 0; j + 1 < rings.length; j++) k.face(n < 2 && j > 0 && j < 4 ? "glass" : "matt", "#eef0ef", [p(n, rings[j]), p(n + 1, rings[j]), p(n + 1, rings[j + 1]), p(n, rings[j + 1])]);
      k.face("matt", "#c4c8c9", [p(n, rings[0]), p(n + 1, rings[0]), p(n + 1, [12, 4.2]), p(n, [12, 4.2])]);
      k.face("matt", "#9da2a5", [p(n, [7, -2]), p(n + 1, [7, -2]), p(n + 1, [7, 4.2]), p(n, [7, 4.2])]);
    }
  }
}

/** Yas Marina: sand-coloured stone at the garages, three long floors of dark glass behind broad white and glass balconies, stone stair towers */
function yasMarina(k: PitKit) {
  const E = 365.3;
  const STONE = "#cdb898", BLUE = "#2f8fc4", BAND = "#e3e5e2";
  k.lane(-14, E + 14, { fast: [-11.5, -6.9], apron: [14, "#b9b5aa"], strips: [[-11.5, -11.35, WHITE], [-6.9, -6.7, WHITE], [-6.7, -5.4, BLUE], [-5.4, -5.2, WHITE]] });
  k.garages(0, E, { r: 1.6, back: 14, door: 3.9, head: 4.7, bay: 5.9, post: STONE, w: 1.3, header: STONE, shutter: "#a7acae", every: 3 });
  // each run of balconies ends at a stone tower
  const TOWERS = [55.5, 123.6, 164.7, 214.1, 257.1, 298.5, 340.8];
  const ends = [0, ...TOWERS, E];
  for (let n = 0; n + 1 < ends.length; n++) {
    const [a, b] = [ends[n] + (n ? 1.8 : 0), ends[n + 1] - (n + 2 < ends.length ? 1.8 : 0)];
    const out = n % 2 ? -1.5 : -2.2;
    // the first floor: a rounded soffit, a glass front, steps to sit on
    k.strip("matt", "#c5c4bc", a, b, [[1.6, 4.5], [out + 1.2, 4.6], [out, 5.2], [out, 5.5]]);
    k.glassRail(a, b, out + 0.05, 5.5);
    k.seats("#c4a47c", a + 0.4, b - 0.4, out + 1.4, 5.5, 3);
    k.panes(a, b, [3.2, 5.5], [2.8, 9], 1.5, [0.75]);
    for (const h of [9, 13]) {
      // the floors above: a broad band, half white and half glass, standing out over the one below
      k.strip("matt", "#b9bab5", a, b, [[3.2, h], [out - 0.6, h]]);
      k.strip("matt", BAND, a, b, [[out - 0.6, h], [out - 0.8, h + 0.85]], true);
      k.strip("rail", "", a, b, [[out - 0.8, h + 0.85], [out - 0.85, h + 1.7]]);
      k.strip("matt", STEEL, a, b, [[out - 0.85, h + 1.7], [out - 0.85, h + 1.78]]);
      k.each(a, b, (x, y) => k.flat(CONCRETE, x, y, out - 0.6, 3.4, h + 0.35));
      if (h === 9) k.panes(a, b, [3.2, 9.35], [2.8, 13], 1.5, [0.75]);
      for (const s of [a, b]) k.end(BAND, s, [[3.2, h], [out - 0.6, h], [out - 0.8, h + 0.85], [3.2, h + 0.85]]);
    }
    k.panes(a + 1, b - 1, [6, 13.35], [6, 16.2], 2.2);
    k.slab(WHITE, a, b, 1.4, 26, 16.2, 16.6);
    // the shade at the roof's edge: blades on brackets
    for (let j = 0; j < (k.fine ? 6 : 2); j++) k.strip("matt", WHITE, a, b, [[0.8 - j * (k.fine ? 0.62 : 1.8), 16.45 + j * 0.08], [0.45 - j * (k.fine ? 0.62 : 1.8), 16.7 + j * 0.08]]);
    for (let s = a + 0.4; s < b; s += 5.4) k.post([s, 1.4, 16.4], [s, -2.7, 16.9], 0.07, WHITE);
    k.back("#d8cdb8", a, b, 26.4, 16.2, [5.6, 9.6, 13.2]);
    if (k.fine) k.plant(GREY, a + 3, b, 8, 24, 16.6, 9.7);
  }
  for (const s of TOWERS) {
    k.box("matt", STONE, s - 1.8, s + 1.8, 0.6, 5, 4.7, 17.8);
    k.box("matt", STONE, s - 3, s + 3, 24, 33, -2, 18.4);
    k.face("matt", "#2a9d8a", [[s - 1.2, 0.55, 14], [s + 1.2, 0.55, 14], [s + 1.2, 0.55, 17.2], [s - 1.2, 0.55, 17.2]]);
  }
  for (const s of [-0.08, E + 0.08]) k.end(STONE, s, [[1.8, -2], [26.4, -2], [26.4, 16.6], [1.8, 16.6]]);
  k.board((ends[3] + ends[4]) / 2, 0.4, 5.9, 8, 2.9);
}

/** Zandvoort: anthracite all over, a floor of windows leaning out over the garages, a terrace on the roof, the control tower at its near end */
function zandvoort(k: PitKit) {
  const COAL = "#454d54", FRAME = "#5d656c", BAND = "#272b30";
  k.lane(-20, 200, { fast: [-13.4, -9.1], apron: [12, "#a9a69e"], strips: [[-13.4, -13.25, WHITE], [-9.1, -8.75, RED], [-8.75, -7.95, "#2b4fa0"], [-7.95, -7.6, "#e9b53a"], [-7.6, -7.1, RED], [-0.9, -0.6, RED]] });
  k.garages(17.5, 160, { r: 0, back: 12, door: 3.4, head: 4.3, bay: 5.5, post: COAL, w: 0.55, header: BAND, shutter: COAL, every: 2 });
  k.panes(17.5, 160, [0, 4.3], [-1.3, 7.6], 1.4, [0.5], FRAME);
  k.strip("matt", FRAME, 17.5, 160, [[0, 4.25], [-0.15, 4.45]]);
  k.strip("matt", BAND, 17.5, 160, [[-1.3, 7.6], [-1.4, 7.6], [-1.4, 9.2], [-1.2, 9.2], [-1.2, 8.2]]);
  k.each(17.5, 181, (a, b) => k.flat("#9d9a92", a, b, -1.2, 12.2, 8.2));
  k.rail(17.5, 160, -1.25, 9.1, 2);
  // the long lettering on the band: our boards
  for (let s = 34; s < 160; s += 24) k.board(s, -1.45, 7.7, 3.6, 1.4);
  k.back(COAL, 27, 181, 12.2, 8.2, [5]);
  k.box("matt", "#8f8c85", 27, 181, 13, 24.3, -1.5, 3.8);
  k.rail(27, 181, 24.2, 3.8, 2);
  // the far end: plain cladding with doors, a terrace and a glass room over it, its corner rounded
  k.garages(160, 181, { r: 0, back: 10, door: 3, head: 5.6, bay: 5.2, post: COAL, w: 1.6, header: COAL, shutter: BAND, every: 2 });
  k.rail(160, 172, 0, 5.6, 2);
  k.box("matt", COAL, 160, 172, 3, 12, 5.6, 9.2);
  k.panes(172, 181, [-0.1, 5.6], [-0.1, 9.4], 1.3, [0.3, 0.7], FRAME);
  k.box("matt", BAND, 171.8, 182, -0.2, 12.2, 9.4, 10);
  const round: RH[] = [[181, 0], [184.6, 1.1], [186.8, 3.6], [187.3, 6.1], [186.8, 8.6], [184.6, 11.1], [181, 12.2]];
  round.slice(1).forEach((p, n) => {
    k.wall(COAL, round[n], p, -1.5, 5.6);
    k.face("glass", "", [[...round[n], 5.6], [...p, 5.6], [...p, 9.4], [...round[n], 9.4]]);
    k.wall(BAND, round[n], p, 9.4, 10);
  });
  k.face("matt", BAND, round.map(([s, r]) => [s, r, 10]));
  // the tower: dark floors, a glass room on top leaning out all round
  k.box("matt", COAL, 0, 11.6, -2.8, 7.6, -1.5, 11.4);
  for (const h of [4.8, 8]) k.panes(0.6, 11, [-2.85, h], [-2.85, h + 1.9], 1.7, [], FRAME);
  const [low, high]: RH[][] = [[[0.6, 11], [-2.4, 6]], [[-0.8, 12.4], [-3.8, 7.2]]] as unknown as RH[][];
  const ring = ([s, r]: RH[], h: number): [number, number, number][] => [[s[0], r[0], h], [s[1], r[0], h], [s[1], r[1], h], [s[0], r[1], h]];
  const [a, b] = [ring(low, 11.4), ring(high, 14.6)];
  for (let n = 0; n < 4; n++) {
    k.face("glass", "", [a[n], a[(n + 1) % 4], b[(n + 1) % 4], b[n]]);
    k.post(a[n], b[n], 0.1, FRAME);
  }
  k.box("matt", BAND, -1, 12.6, -4, 7.4, 14.6, 15.2);
  k.box("matt", COAL, 11.6, 17.5, 0, 12.8, -1.5, 5);
  k.rail(11.6, 17.5, 0.1, 5, 2);
}

/** Monaco: two floors on the harbour's side, white bands over the garages, windows leaning out between steel piers, a thin red eave */
function monaco(k: PitKit) {
  const E = 240, BAY = 10;
  k.garages(0, E, { r: 0, back: 10, door: 3.3, head: 4.5, bay: 5, post: "#8f9aa3", w: 0.35, header: "#f1f1ee", shutter: "#4a4f55", every: 7 });
  k.strip("matt", RED, 0, E, [[-0.12, 4.42], [-0.12, 4.55]]);
  k.strip("matt", "#dfe1df", 0, E, [[-0.05, 4.55], [-0.05, 5.6]], true);
  for (let n = 0; n < E / BAY; n++) {
    const [a, b] = [n * BAY, (n + 1) * BAY];
    k.post([a, -0.25, -1], [a, -0.25, 5.6], 0.2, "#8f9aa3");
    k.post([a, -0.25, 5.6], [a, -0.95, 8.3], 0.2, "#8f9aa3");
    const open = n % 4 === 3 ? 3 : 0;
    k.panes(a + 0.2, b - 0.2 - open, [-0.05, 5.6], [-0.75, 8.1], 1.6, [0.5], "#c4cacd");
    if (open) {
      // a loggia between two teams' rooms
      k.box("matt", DARK, b - open, b, 2, 2.2, 4.6, 8.1);
      k.rail(b - open, b, 0, 5.6, 2);
    }
  }
  k.strip("matt", "#7d2028", 0, E, [[-0.7, 8.1], [-1.5, 8.2], [-1.5, 8.5], [-1.2, 8.55]]);
  k.each(0, E, (a, b) => k.flat("#b9bbb8", a, b, -1.4, 11, 8.55));
  k.back("#e8e7e2", 0, E, 11, 8.5, [5.4]);
  for (const s of [-0.08, E + 0.08]) k.end("#e8e7e2", s, [[0, -1], [11, -1], [11, 8.5], [-0.7, 8.5]]);
  if (k.fine) k.plant(GREY, 6, E - 4, 3, 9, 8.55, 14);
}

const axis = (o: [number, number], u: [number, number]) => ({ o, u });
export const PIT_PLANS: Record<string, PitPlan> = {
  austin: { ...axis([-426.45, -389.44], [-0.78554, 0.61881]), knots: [0, 120, 240, 366], clear: -20, draw: austin },
  barcelona: { ...axis([365.2, 229.2], [-0.53176, -0.8469]), knots: [0, 100, 200, 301.5], clear: -15, draw: barcelona },
  hungaroring: { ...axis([-141.9, -436.9], [-0.784, 0.62076]), knots: [0, 60, 120, 178, 220, 265, 313.8], clear: -14, lane: [-30, 340, -10.7], draw: hungaroring },
  imola: { ...axis([521.48, 383.5], [-1, 0.00126]), knots: [0, 178, 238.9], clear: -15, also: [-8, 8], draw: imola },
  interlagos: { knots: [0, 90, 180, 274], clear: -8, draw: interlagos },
  suzuka: { ...axis([506.99, 40.31], [0.6403, -0.76813]), knots: [0, 50, 137, 230, 290, 354], clear: -16, draw: suzuka },
  "yas-marina": { ...axis([-161.2, 23.99], [0.98988, 0.14188]), knots: [0, 90, 180, 270, 375], clear: -12.5, draw: yasMarina },
  zandvoort: { ...axis([-299.98, 137.54], [0.37633, 0.92649]), knots: [0, 187], clear: -14.5, lane: [-20, 215, -10.4], draw: zandvoort },
  // (every 10 m: its street bends)
  monaco: { knots: Array.from({ length: 25 }, (_, n) => n * 10), clear: -8, draw: monaco },
};
/** from the building's axes to the track frame */
export const pitAt = ({ o, u }: PitPlan) => (s: number, r: number): [number, number] => [o![0] + u![0] * s + u![1] * r, o![1] + u![1] * s - u![0] * r];

export function drawPits(plan: PitPlan, at: (s: number, r: number) => [number, number], groundAt: (x: number, y: number) => number, fine: boolean, put: Put): void {
  const k = pitKit(at, plan.knots, groundAt, fine);
  plan.draw(k);
  k.flush(put);
}
