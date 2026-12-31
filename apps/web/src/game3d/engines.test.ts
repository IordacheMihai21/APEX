import { describe, expect, it } from "vitest";
import { DEFAULT_GARAGE, engineOf } from "./garage";
import { ENGINES, ENGINE_CREDIT, ENGINE_SPECS } from "./engines";

const files = Object.keys(import.meta.glob("./assets/engine/**/*.wav", { query: "?url" }));

describe("engines", () => {
  it("each has its loops, never sped up into a whine, and names who recorded them", () => {
    for (const kind of ENGINES) {
      const own = files.filter((f) => (kind === "hybrid" ? /engine\/on-/.test(f) : f.includes(`/engine/${kind}/on-`))).map((f) => Number(/(\d+)\.wav$/.exec(f)![1]));
      expect(own.length, kind).toBeGreaterThan(0);
      expect(ENGINE_SPECS[kind].max / Math.max(...own), kind).toBeLessThan(1.4);
      if (kind !== "hybrid") expect(ENGINE_CREDIT[kind]?.url).toMatch(/^https:/);
    }
  });

  it("the old cars start with their own engine, and the garage's choice comes first", () => {
    expect(engineOf({ ...DEFAULT_GARAGE, model: "2004" })).toBe("v10");
    expect(engineOf({ ...DEFAULT_GARAGE, model: "1988" })).toBe("turbo");
    expect(engineOf({ ...DEFAULT_GARAGE, model: "2026" })).toBe("hybrid");
    expect(engineOf({ ...DEFAULT_GARAGE, model: "2004", engine: "v8" })).toBe("v8");
  });
});
