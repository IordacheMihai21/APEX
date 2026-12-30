import { expect, test } from "vitest";
import { INSIDE, KIND, ROWS, SURFACES, kindOf, plainKind, runoffSurface, wholeBeds } from "./runoffSurface";

const N = 60;
/** bands outwards from the road's edge, each [kind, up to which row] */
const lay = (bands: [number, number][]) => Uint8Array.from({ length: N * (INSIDE + ROWS) }, (_, p) => bands.find(([, to]) => Math.floor(p / N) - INSIDE < to)?.[0] ?? 0);

test("the colours of Austin's photo", () => {
  expect([[225, 110, 100], [85, 192, 166], [97, 121, 162], [243, 246, 245], [199, 198, 183], [116, 120, 120], [215, 206, 188], [129, 145, 97], [183, 165, 128]].map(([r, g, b]) => kindOf(r, g, b))).toEqual([KIND.red, KIND.green, KIND.blue, KIND.white, KIND.tarmac, KIND.fresh, KIND.gravel, 0, 0]);
});

test("strip, tarmac and gravel are kept up to the grass, and the road behind it is where the fence stands", () => {
  const kinds = lay([[KIND.tarmac, 0], [KIND.red, 4], [KIND.tarmac, 20], [KIND.gravel, 40], [0, 50], [KIND.tarmac, 60]]);
  // one column stopped by a shadow
  for (let k = 0; k < 6; k++) kinds[(INSIDE + 10 + k) * N + 30] = 0;
  const cells = runoffSurface(kinds, N);
  for (const i of [5, 30]) expect([2, 12, 30, 45, 50, 55].map((k) => cells[k * N + i])).toEqual([KIND.red, KIND.tarmac, KIND.gravel, 0, KIND.fence, 0]);
});

test("a photo that lies 1.5 m off the map is brought back to the road's edge", () => {
  const cells = runoffSurface(lay([[KIND.tarmac, 3], [KIND.red, 8], [KIND.tarmac, 20]]), N);
  expect([0, 4, 5].map((k) => cells[k * N + 9])).toEqual([KIND.red, KIND.red, KIND.tarmac]);
});

test("gravel, tarmac and grass in the other circuits' photos", () => {
  const seen = (id: string, rgb: number[][]) => rgb.map(([r, g, b]) => plainKind(r, g, b, SURFACES[id]));
  const [g, t] = [KIND.gravel, KIND.tarmac];
  expect(seen("barcelona", [[229, 212, 192], [239, 232, 214], [172, 165, 156], [201, 182, 144], [213, 180, 137]])).toEqual([g, g, t, 0, 0]);
  expect(seen("spa", [[217, 213, 204], [94, 115, 136], [63, 95, 91], [74, 91, 86]])).toEqual([g, t, 0, 0]);
  expect(seen("imola", [[205, 190, 169], [132, 130, 124], [90, 91, 80], [33, 46, 55]])).toEqual([g, t, 0, 0]);
  expect(seen("red-bull-ring", [[191, 187, 184], [114, 109, 116], [94, 98, 81]])).toEqual([g, t, 0]);
  expect(seen("zandvoort", [[213, 211, 198], [150, 153, 152], [119, 128, 110]])).toEqual([g, t, 0]);
  expect(seen("interlagos", [[60, 190, 190], [130, 128, 118], [120, 100, 70]])).toEqual([KIND.green, t, 0]);
});

test("a bed of gravel takes in the grass before it and ends at the rail behind it; a pale path is no bed", () => {
  const bed = lay([[KIND.tarmac, 2], [0, 8], [KIND.gravel, 40], [0, 43], [KIND.gravel, 60]]);
  wholeBeds(bed, N);
  const row = (kinds: Uint8Array, k: number) => kinds[(k + INSIDE) * N + 30];
  expect([5, 20, 39, 41, 44].map((k) => row(bed, k))).toEqual([KIND.gravel, KIND.gravel, KIND.gravel, 0, 0]);
  const path = lay([[KIND.tarmac, 2], [KIND.gravel, 12]]);
  for (let k = 0; k < INSIDE + ROWS; k++) path[k * N] = 0;
  wholeBeds(path, N);
  expect(row(path, 6)).toBe(0);
});
