import { describe, expect, it } from "vitest";
import { type CornerData, idealCalls } from "../modes/makeCorner";
import { RED_FROM, lineLimits } from "./raceLine";

const files = import.meta.glob<CornerData>(["../game/corners/*.json", "!../game/corners/index.json"], { eager: true, import: "default" });

describe("the dynamic racing line", () => {
  it("turns red a little before the ideal braking point in every corner", () => {
    for (const c of Object.values(files))
      for (const cond of ["dry", "wet", "lowdf"] as const) {
        const v = c.conditions[cond].speed;
        const { brake } = lineLimits({ x: c.x, y: c.y, s: c.s, v });
        const ideal = idealCalls(c, cond).brakeS;
        const at = c.s.findIndex((s, i) => s > ideal - 40 && v[i] > brake[i] * RED_FROM);
        const early = ideal - c.s[at];
        expect(early, `${c.id} ${cond}`).toBeGreaterThanOrEqual(0);
        expect(early, `${c.id} ${cond}`).toBeLessThanOrEqual(20);
      }
  });
  it("shows a faster car the red earlier, and a slow one none", () => {
    const s = Array.from({ length: 100 }, (_, i) => i * 5);
    const v = s.map((d) => (d < 250 ? 80 : Math.max(20, Math.sqrt(6400 - 80 * (d - 250)))));
    const { brake } = lineLimits({ x: s, y: s, s, v });
    const redFrom = (speed: number) => brake.findIndex((b) => speed > b * RED_FROM);
    expect(redFrom(80)).toBeLessThan(redFrom(50));
    expect(redFrom(15)).toBe(-1);
  });
  it("looks past the line into the next lap", () => {
    const s = [0, 10, 20, 30];
    expect(lineLimits({ x: s, y: s, s, v: [20, 60, 60, 60], length: 40 }).brake[3]).toBe(20);
  });
});
