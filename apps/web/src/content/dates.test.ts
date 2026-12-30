import { describe, expect, it } from "vitest";
import { ARTICLES } from "./articles";
import { CORNER_TEXT } from "./cornerText";
import { GUIDE_CIRCUITS } from "../modes/circuits";
import { DATES } from "./dates";

describe("guide dates", () => {
  it("gives every guide a published and an updated date, updated not before published", () => {
    const keys = [...ARTICLES.map((a) => `learn/${a.slug}`), ...Object.values(CORNER_TEXT).map((c) => `corners/${c.slug}`), ...GUIDE_CIRCUITS.map((c) => `circuits/${c.id}`)];
    for (const k of keys) {
      const d = DATES[k];
      expect(d, k).toBeDefined();
      expect(d[0], k).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(d[1] >= d[0], k).toBe(true);
    }
  });
});
