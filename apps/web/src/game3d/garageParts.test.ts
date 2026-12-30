import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_GARAGE, DEFAULT_PARTS, loadGarage, sharedLook, TEAM_LOOKS, validParts } from "./garage";

describe("validParts", () => {
  it("keeps saved parts that are on offer", () => {
    expect(validParts({ halo: false, wheels: 13, frontWing: "1990s", rearWing: "low" })).toEqual({ ...DEFAULT_PARTS, halo: false, wheels: 13, frontWing: "1990s", rearWing: "low" });
    const all = { ...DEFAULT_PARTS, cover: "fin", extra: "x", tyre: "grooved", rim: "mesh", sidewall: "wall", band: "#ffd12e", rimColour: "#c9a227" };
    expect(validParts(all)).toEqual(all);
  });
  it("falls back to the 2026 car for anything missing or unknown", () => {
    expect(validParts(undefined)).toEqual(DEFAULT_PARTS);
    expect(validParts({ halo: "no", wheels: 15, frontWing: "1970s", rearWing: 3, tyre: "square", rim: 7, band: "red", rimColour: "#12" })).toEqual(DEFAULT_PARTS);
  });
});

describe("sharedLook", () => {
  it("keeps the garage's own colours, and gives others the nearest one the standings know", () => {
    expect(sharedLook({ paint: "#1e5bc6", paint2: "#c9a227" })).toEqual({ paint: "#1e5bc6", paint2: "#c9a227" });
    expect(sharedLook({ paint: "#f4f4f0", paint2: "#000000" })).toEqual({ paint: "#f2f2ee", paint2: "#141518" });
    expect(sharedLook({ paint: "#6945ff", paint2: "#b8ff3b" })).toEqual({ paint: "#6945ff", paint2: "#b8ff3b" });
    expect(sharedLook({ paint: "#6945fe", paint2: "#b8ff3c" }).paint).toBe("#7a3cff");
  });
});

describe("loadGarage", () => {
  const load = (saved: unknown) => {
    vi.stubGlobal("localStorage", { getItem: () => (saved === undefined ? null : JSON.stringify(saved)) });
    return loadGarage();
  };
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a garage saved before the colours and tyres came", () => {
    const g = load({ paint: "#1e5bc6", paint2: "#c9a227", number: 44, useOne: true, model: "1992", parts: { halo: true, wheels: 18, frontWing: "2026", rearWing: "2026" } });
    expect(g).toMatchObject({ paint: "#1e5bc6", number: 44, model: "1992", parts: DEFAULT_PARTS, colours: {}, finish: "gloss", numberStyle: "plain" });
  });
  it("keeps every livery of the 2026 grid", () => {
    for (const { paint, paint2, pattern } of TEAM_LOOKS) expect(load({ paint, paint2, pattern })).toMatchObject({ paint, paint2, pattern });
  });
  it("drops what isn't on offer", () => {
    const g = load({ paint: "url(x)", colours: { helmet: "#ffffff", wings: "blue", boot: "#ffffff" }, finish: "wood", pattern: 40, name: "x".repeat(40) });
    expect(g.paint).toBe(DEFAULT_GARAGE.paint);
    expect(g.colours).toEqual({ helmet: "#ffffff" });
    expect([g.finish, g.pattern, g.name?.length]).toEqual(["gloss", undefined, 16]);
  });
  it("reads the untouched garage back as the default one", () => {
    expect(JSON.stringify(load(DEFAULT_GARAGE))).toBe(JSON.stringify(DEFAULT_GARAGE));
    expect(JSON.stringify(load(undefined))).toBe(JSON.stringify(DEFAULT_GARAGE));
  });
});
