import { expect, test } from "vitest";
import { strip } from "./geometry";

test("a strip that begins and ends in a point faces up all along, on either side of the road", () => {
  for (const s of [1, -1]) {
    const st = (x: number, w: number) => ({ a: [x, 0, 0], b: [x, w * s, 0], v: x }) as Parameters<typeof strip>[0][number];
    const n = strip([st(0, 0), st(1, 2), st(2, 2), st(3, 0)]).getAttribute("normal");
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThanOrEqual(0);
  }
});
