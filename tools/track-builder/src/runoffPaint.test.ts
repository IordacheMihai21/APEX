import { expect, test } from "vitest";
import { INSIDE, PITCH, ROWS, pack, runoffPaint } from "./runoffPaint";
import { unpackPaint } from "../../../apps/web/src/game3d/circuitWorld";

const [N, IN] = [60, INSIDE / PITCH];
const [TARMAC, GRASS, GREEN, RED, WHITE] = [[120, 120, 122], [90, 110, 60], [60, 180, 120], [200, 60, 60], [240, 240, 238]];
/** a photo: tarmac to the edge, then grass, with patches of colour (columns a..b, rows from the edge k0..k1) */
function photo(...patches: { c: number[]; a: number; b: number; k0: number; k1: number }[]) {
  const rgb = new Uint8Array(N * (IN + ROWS) * 3);
  for (let k = 0; k < IN + ROWS; k++)
    for (let i = 0; i < N; i++) {
      const p = patches.findLast((q) => i >= q.a && i < q.b && k - IN >= q.k0 && k - IN < q.k1);
      rgb.set(p?.c ?? (k < IN ? TARMAC : GRASS), (k * N + i) * 3);
    }
  return rgb;
}

test("a painted strip is read from the photo, its lettering painted over, from the road's edge", () => {
  const m = runoffPaint(photo({ c: RED, a: 10, b: 40, k0: 2, k1: 24 }, { c: WHITE, a: 20, b: 23, k0: 8, k1: 16 }), N, ["green", "red"]);
  for (let i = 12; i < 38; i++) for (let k = 0; k < 20; k++) expect(m[k * N + i]).toBe(2);
  expect(m[2 * N + 50]).toBe(0);
});

test("grass, a kerb's blocks and a lorry further off are not paint", () => {
  const m = runoffPaint(photo({ c: RED, a: 5, b: 9, k0: 0, k1: 4 }, { c: RED, a: 30, b: 36, k0: 40, k1: 52 }), N, ["green", "red"]);
  expect(m.some(Boolean)).toBe(false);
});

test("white counts only between two stripes, and the packed map opens to the same", () => {
  const m = runoffPaint(photo({ c: RED, a: 5, b: 50, k0: 0, k1: 30 }, { c: WHITE, a: 5, b: 50, k0: 10, k1: 20 }, { c: GREEN, a: 52, b: 58, k0: 0, k1: 12 }), N, ["green", "red", "white"]);
  expect([m[5 * N + 20], m[15 * N + 20], m[25 * N + 20]]).toEqual([2, 4, 2]);
  expect(m[4 * N + 55]).toBe(1);
  expect(unpackPaint(pack(m))).toEqual(m);
});
