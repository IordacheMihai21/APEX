import { describe, expect, it } from "vitest";
import { DEFAULT_PARTS, validParts } from "./garage";

describe("validParts", () => {
  it("keeps saved parts that are on offer", () => {
    expect(validParts({ halo: false, wheels: 13, frontWing: "1990s", rearWing: "low" })).toEqual({ halo: false, wheels: 13, frontWing: "1990s", rearWing: "low" });
  });
  it("falls back to the 2026 car for anything missing or unknown", () => {
    expect(validParts(undefined)).toEqual(DEFAULT_PARTS);
    expect(validParts({ halo: "no", wheels: 15, frontWing: "1970s", rearWing: 3 })).toEqual(DEFAULT_PARTS);
  });
});
