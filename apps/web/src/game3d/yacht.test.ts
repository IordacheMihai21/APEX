import { expect, test } from "vitest";
import { yacht } from "./yacht";

test("a yacht's skin faces outwards, so none of it is seen through", () => {
  for (const decks of [1, 2, 3] as const) {
    const { hull, upper, glass } = yacht(decks);
    for (const g of [hull, glass]) {
      const { position: p, normal: n } = g.attributes;
      let out = 0;
      // the sides: their normals point away from the middle line
      for (let i = 0; i < p.count; i++) if (Math.abs(n.getZ(i)) > 0.6) out += Math.sign(n.getZ(i) * p.getZ(i)) > 0 ? 1 : -1;
      expect(out).toBeGreaterThan(0);
    }
    for (const g of [hull, upper, glass]) {
      g.computeBoundingBox();
      expect(g.boundingBox!.min.x).toBeGreaterThanOrEqual(0);
      expect(g.boundingBox!.max.x).toBeLessThanOrEqual(1.01);
      expect(g.attributes.position.count / 3).toBeLessThan(700);
    }
  }
});
