import { describe, expect, it } from "vitest";
import { LOCK_AT, predictionsOpen, toTally } from "./predictions";

describe("2027 predictions", () => {
  it("close at the first practice", () => {
    expect(predictionsOpen(LOCK_AT - 1)).toBe(true);
    expect(predictionsOpen(LOCK_AT)).toBe(false);
  });

  it("show each question's three most picked, with their share", () => {
    const t = toTally([
      { question: "champion", pick: "norris", n: 5 },
      { question: "champion", pick: "russell", n: 3 },
      { question: "champion", pick: "leclerc", n: 1 },
      { question: "champion", pick: "alonso", n: 1 },
      { question: "team", pick: "mercedes", n: 10 },
    ]);
    expect(t.champion).toEqual([
      { pick: "norris", share: 50 },
      { pick: "russell", share: 30 },
      { pick: "alonso", share: 10 },
    ]);
    expect(t.team).toEqual([{ pick: "mercedes", share: 100 }]);
    expect(t.first).toEqual([]);
  });
});
