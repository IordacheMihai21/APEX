import type * as THREE from "three";
import { type V3, solids } from "./solids";
import type { SpielbergPart } from "./spielbergPits";

export type PitPart = SpielbergPart | "ribs";
export type RH = [number, number];
export const DARK = "#24272b", WHITE = "#ecece8", INSIDE = "#96928a", STEEL = "#767d83", CONCRETE = "#b3afa5";

/**
 * What pit buildings are put together from, in their own axes: s along the front, r from the front into the building
 * (always to the right of s, so the track is at negative r), heights over the lane (m). `knots`: where the building
 * takes the ground's height; between them it runs straight, so long pieces are drawn from knot to knot (`each`).
 */
export function pitKit(at: (s: number, r: number) => [number, number], knots: number[], groundAt: (x: number, y: number) => number, fine: boolean) {
  const heights = knots.map((s) => groundAt(...at(s, -4)));
  const level = (s: number) => {
    const k = Math.max(1, Math.min(knots.length - 1, knots.findIndex((x) => x >= s) === -1 ? knots.length : knots.findIndex((x) => x >= s)));
    const t = Math.max(0, Math.min(1, (s - knots[k - 1]) / (knots[k] - knots[k - 1])));
    return heights[k - 1] + (heights[k] - heights[k - 1]) * t;
  };
  const draw = solids<PitPart>(([s, r, h]: V3): V3 => {
    const [x, y] = at(s, r);
    return [x, level(s) + h, -y];
  });
  const { face, wall, box, post, skin, glazing } = draw;
  const each = (a: number, b: number, fn: (a: number, b: number) => void) => {
    const cuts = [a, ...knots.filter((s) => s > a + 0.1 && s < b - 0.1), b];
    for (let k = 0; k + 1 < cuts.length; k++) fn(cuts[k], cuts[k + 1]);
  };
  /** a strip along s through the points of a section [r, h] */
  const strip = (part: PitPart | "matt", colour: string, s0: number, s1: number, section: RH[], clad = false) =>
    each(s0, s1, (a, b) => section.slice(1).forEach((p, k) => skin(part, colour, a, b, section[k], p, clad)));
  /** a floor or beam: a box along s */
  const slab = (colour: string, s0: number, s1: number, r0: number, r1: number, h0: number, h1: number) => each(s0, s1, (a, b) => box("matt", colour, a, b, r0, r1, h0, h1));
  /** an end: the section filled in */
  const end = (colour: string, s: number, section: RH[]) => face("matt", colour, section.map((p): V3 => [s, ...p]));
  const panes = (s0: number, s1: number, a: RH, b: RH, pitch = 1.6, rows: number[] = [], bars = DARK) => each(s0, s1, (x, y) => glazing("glass", bars, x, y, a, b, fine ? pitch : pitch * 4, rows));
  const rail = (s0: number, s1: number, r: number, h: number, bars = 3) => {
    for (let k = fine ? 1 : bars; k <= bars; k++) strip("matt", STEEL, s0, s1, [[r, h + (1.1 * k) / bars - 0.03], [r, h + (1.1 * k) / bars + 0.03]]);
    for (let s = s0; s <= s1; s += fine ? 2.4 : 7.2) post([s, r, h], [s, r, h + 1.1], 0.03);
  };
  const glassRail = (s0: number, s1: number, r: number, h: number) => {
    strip("rail", "", s0, s1, [[r, h], [r, h + 1.05]]);
    strip("matt", STEEL, s0, s1, [[r, h + 1.05], [r, h + 1.13]]);
  };
  /** rows of seats stepping up and back from r */
  const seats = (colour: string, s0: number, s1: number, r: number, h: number, rows: number) => {
    for (let k = 0; k < rows; k++) {
      const [x, y] = [r + k * 0.85, h + k * 0.38];
      strip("matt", CONCRETE, s0, s1, [[x, y - 0.38], [x, y], [x + 0.85, y]]);
      if (fine) strip("matt", colour, s0, s1, [[x + 0.2, y + 0.4], [x + 0.6, y + 0.42], [x + 0.68, y + 0.8]]);
    }
  };
  /** a ridged roof from r0 to r1, its gables closed */
  const gable = (colour: string, s0: number, s1: number, r0: number, r1: number, eaves: number, ridge: number) => {
    const section: RH[] = [[r0, eaves], [(r0 + r1) / 2, ridge], [r1, eaves]];
    strip("matt", colour, s0, s1, section);
    for (const s of [s0, s1]) end(colour, s, section);
  };
  let count = 0;
  /** garages open to the lane: posts, a header up to `head`, lit ceilings, one in `every` shut */
  const garages = (s0: number, s1: number, o: { r: number; back: number; door: number; head: number; bay: number; post: string; w?: number; header: string; shutter: string; every?: number; ribbed?: boolean; lights?: boolean }) => {
    const n = Math.max(1, Math.round((s1 - s0) / o.bay));
    const w = (s1 - s0) / n;
    const half = (o.w ?? 0.5) / 2;
    for (let k = 0; k <= n; k++) {
      const s = s0 + k * w;
      box("matt", o.post, s - half, s + half, o.r - 0.1, o.r + 0.5, -1.5, o.door);
      if (k === n) break;
      wall(INSIDE, [s, o.r + 0.4], [s, o.back], 0, o.door);
      wall(INSIDE, [s, o.back], [s + w, o.back], 0, o.door);
      face("matt", DARK, [[s, o.r, o.door], [s + w, o.r, o.door], [s + w, o.back, o.door], [s, o.back, o.door]]);
      box("matt", o.header, s, s + w, o.r - 0.05, o.r + 0.35, o.door, o.head);
      if (count++ % (o.every ?? 6) === 1) {
        const [a, b, r] = [s + half, s + w - half, o.r + 0.2];
        if (o.ribbed) face("ribs", "", [[a, r, 0], [b, r, 0], [b, r, o.door], [a, r, o.door]], [[0, 0], [1, 0], [1, o.door / 0.24], [0, o.door / 0.24]]);
        else {
          face("matt", o.shutter, [[a, r, 0], [b, r, 0], [b, r, o.door], [a, r, o.door]]);
          // a row of small windows in it
          if (fine) for (let q = 0; q < 4; q++) face("glass", "", [[a + ((b - a) * (q + 0.2)) / 4, r - 0.03, 1.5], [a + ((b - a) * (q + 0.8)) / 4, r - 0.03, 1.5], [a + ((b - a) * (q + 0.8)) / 4, r - 0.03, 2], [a + ((b - a) * (q + 0.2)) / 4, r - 0.03, 2]]);
        }
      }
      for (const u of fine ? [0.3, 0.7] : [0.5]) face("light", "", [[s + w * u - 0.12, o.r + 1, o.door - 0.06], [s + w * u + 0.12, o.r + 1, o.door - 0.06], [s + w * u + 0.12, o.back - 1, o.door - 0.06], [s + w * u - 0.12, o.back - 1, o.door - 0.06]]);
      if (fine) box("matt", STEEL, s + 0.8, s + w - 0.8, o.back - 1.2, o.back - 0.2, 0, 1.1);
    }
  };
  /** the back wall on the paddock: doors below, windows on the floors above */
  const back = (colour: string, s0: number, s1: number, r: number, top: number, floors: number[]) => {
    strip("matt", colour, s0, s1, [[r, -1.5], [r, top]], true);
    const n = Math.round((s1 - s0) / 6.5);
    for (let k = 0; k < n; k++) {
      const s = s0 + ((k + 0.5) * (s1 - s0)) / n;
      face("matt", STEEL, [[s - 2, r + 0.04, 0], [s + 2, r + 0.04, 0], [s + 2, r + 0.04, 3], [s - 2, r + 0.04, 3]]);
      for (const h of floors) face("glass", "", [[s - 2.5, r + 0.04, h], [s + 2.5, r + 0.04, h], [s + 2.5, r + 0.04, h + 1.7], [s - 2.5, r + 0.04, h + 1.7]]);
    }
  };
  /** machines on a roof, sizes and places as they come */
  const plant = (colour: string, s0: number, s1: number, r0: number, r1: number, h: number, step: number) => {
    for (let s = s0, k = 0; s < s1 - 3; s += step, k++) {
      const [w, d, t] = [1.8 + ((k * 7) % 5) * 0.5, 1.5 + ((k * 5) % 4) * 0.5, 0.9 + ((k * 3) % 4) * 0.35];
      const r = r0 + ((k * 11) % 7) * ((r1 - r0 - d) / 6);
      box("matt", colour, s, s + w, r, r + d, h, h + t);
    }
  };
  /** our board, reading from the track (from the far end back) */
  const board = (s: number, r: number, h: number, wide: number, tall: number) => face("sign", "", [[s + wide / 2, r, h], [s - wide / 2, r, h], [s - wide / 2, r, h + tall], [s + wide / 2, r, h + tall]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  /** a strip of the lane, on the ground as it lies; `bend` moves it across where the lane curves */
  const lay = (part: "road" | "matt", colour: string, s0: number, s1: number, r0: number, r1: number, h: number, bend = (_: number) => 0) => {
    const n = Math.ceil((s1 - s0) / 4);
    const on = (s: number, r: number): V3 => [s, r + bend(s), groundAt(...at(s, r + bend(s))) - level(s) + h];
    for (let k = 0; k < n; k++) {
      const [a, b] = [s0 + ((s1 - s0) * k) / n, s0 + ((s1 - s0) * (k + 1)) / n];
      face(part, colour, [on(a, r0), on(a, r1), on(b, r1), on(b, r0)], part === "road" ? [[r0 / 12, a / 12], [r1 / 12, a / 12], [r1 / 12, b / 12], [r0 / 12, b / 12]] : undefined);
    }
  };
  /** the lane: asphalt from `fast` to the apron, the apron (asphalt if it has no colour) to the garages' back, painted strips */
  const lane = (s0: number, s1: number, o: { fast: RH; apron: [number, string | null]; strips: [number, number, string][]; bend?: (s: number) => number }) => {
    const across = (part: "road" | "matt", colour: string, r0: number, r1: number, h: number, bend?: (s: number) => number) => {
      const n = Math.ceil((r1 - r0) / 3);
      for (let k = 0; k < n; k++) lay(part, colour, s0, s1, r0 + ((r1 - r0) * k) / n, r0 + ((r1 - r0) * (k + 1)) / n, h, bend);
    };
    across("road", "", o.fast[0], o.fast[1], 0.14, o.bend);
    across(o.apron[1] ? "matt" : "road", o.apron[1] ?? "", o.fast[1], o.apron[0], 0.14);
    for (const [a, b, colour] of o.strips) lay("matt", colour, s0, s1, a, b, 0.16, o.bend);
  };
  return { ...draw, level, fine, each, strip, slab, end, panes, rail, glassRail, seats, gable, garages, back, plant, board, lane };
}
export type PitKit = ReturnType<typeof pitKit>;
export type Put = (part: PitPart | "matt", g: THREE.BufferGeometry) => void;
