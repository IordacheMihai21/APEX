import { describe, expect, it } from "vitest";
import { newYearGreeting, newYearStep } from "./newYear";

const at = (...a: [number, number, number, number, number, number, number?]) => new Date(...a).getTime();

describe("New Year on the home page", () => {
  it("counts the last ten seconds of 2026, then shows at midnight", () => {
    expect(newYearStep(at(2026, 11, 31, 23, 59, 49), "2026-12-31", null)).toEqual({ kind: "off" });
    expect(newYearStep(at(2026, 11, 31, 23, 59, 50), "2026-12-31", null)).toEqual({ kind: "count", n: 10 });
    expect(newYearStep(at(2026, 11, 31, 23, 59, 59, 900), "2026-12-31", null)).toEqual({ kind: "count", n: 1 });
    expect(newYearStep(at(2027, 0, 1, 0, 0, 0), "2027-01-01", null)).toEqual({ kind: "show" });
  });
  it("shows once a day on 1 and 2 January, then never again", () => {
    expect(newYearStep(at(2027, 0, 1, 9, 0, 0), "2027-01-01", "2027-01-01")).toEqual({ kind: "off" });
    expect(newYearStep(at(2027, 0, 2, 9, 0, 0), "2027-01-02", "2027-01-01")).toEqual({ kind: "show" });
    expect(newYearStep(at(2027, 0, 3, 9, 0, 0), "2027-01-03", null)).toEqual({ kind: "off" });
  });
  it("greets until the first game of 2027 is done", () => {
    expect(newYearGreeting("2026-12-31", [])).toBe(false);
    expect(newYearGreeting("2027-01-01", ["2026-12-31"])).toBe(true);
    expect(newYearGreeting("2027-01-02", ["2027-01-01"])).toBe(false);
    expect(newYearGreeting("2027-01-03", [])).toBe(false);
  });
});
