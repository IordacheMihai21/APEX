import { describe, expect, it } from "vitest";
import DATA from "../game/contexto.json";
import { band, barWidth, dailySecret, hintFor, ranking, type ContextoData } from "./contexto";

const data = DATA as unknown as ContextoData;
const id = (name: string) => data.drivers.findIndex((d) => d[0] === name);

describe("grid contexto", () => {
  it("ranks the secret driver P1 and their teammates and countrymen near the top", () => {
    const r = ranking(data.drivers, id("Ayrton Senna"));
    expect(r[id("Ayrton Senna")]).toBe(1);
    expect(r[id("Alain Prost")]).toBeLessThanOrEqual(10);
    expect(r[id("Gerhard Berger")]).toBeLessThanOrEqual(10);
    expect(r[id("Nelson Piquet")]).toBeLessThan(r[id("Max Verstappen")]);
    expect(r[id("Max Verstappen")]).toBeGreaterThan(100);
    expect(new Set(r).size).toBe(data.drivers.length);
  });

  it("gives a secret driver every day from the list, and hints that close in", () => {
    expect(data.secrets).toContain(dailySecret(data, "2026-12-01"));
    expect(dailySecret(data, "2026-12-01")).not.toBe(dailySecret(data, "2026-12-02"));
    const r = ranking(data.drivers, id("Ayrton Senna"));
    const h = hintFor(r, [id("Max Verstappen")])!;
    expect(r[h]).toBeLessThan(r[id("Max Verstappen")]);
    expect(r[h]).toBeGreaterThanOrEqual(Math.floor(r[id("Max Verstappen")] / 2));
    expect(hintFor(r, [id("Alain Prost"), r.indexOf(2)])).toBeNull();
  });

  it("colours and fills the bars by place", () => {
    expect([band(1), band(25), band(26), band(121)]).toEqual(["green", "green", "yellow", "red"]);
    expect(barWidth(1, 757)).toBe(100);
    expect(barWidth(757, 757)).toBe(4);
    expect(barWidth(10, 757)).toBeGreaterThan(barWidth(100, 757));
  });
});
