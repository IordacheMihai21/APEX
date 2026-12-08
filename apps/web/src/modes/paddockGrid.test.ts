import { beforeEach, describe, expect, it } from "vitest";
import { CELLS, DRIVERS, cellPoints, revealed, dailyGrid, fits, gridShare, gridState, recordGridGuess } from "./paddockGrid";

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v), removeItem: (k: string) => void delete store[k] } as Storage;
});

const day = (i: number) => new Date(Date.UTC(2026, 11, 1) + i * 86_400_000).toISOString().slice(0, 10);

describe("Paddock Grid", () => {
  it("builds a fair grid every day for a year: six different categories, three or more drivers per cell", () => {
    for (let i = 0; i < 365; i++) {
      const p = dailyGrid(day(i));
      expect(new Set([...p.rows, ...p.cols].map((c) => c.id)).size).toBe(6);
      for (let c = 0; c < CELLS; c++) expect(fits(p, c).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("reveals nine different drivers at the end, keeping the player's own", () => {
    const p = dailyGrid("2026-12-08");
    const mine = fits(p, 6)[0];
    const r = revealed(p, new Map([[6, { driver: mine }]]));
    expect(r.size).toBe(CELLS);
    expect(new Set(r.values()).size).toBe(CELLS);
    expect(r.get(6)).toBe(mine);
  });

  it("is the same grid for everyone on a day", () => {
    expect(dailyGrid("2026-12-10")).toEqual(dailyGrid("2026-12-10"));
  });

  it("scores rare answers higher, takes each driver once, and ends after nine guesses", () => {
    const key = "2026-12-10";
    const p = dailyGrid(key);
    const all = fits(p, 0);
    expect(cellPoints(p, 0, all[all.length - 1])).toBeGreaterThan(cellPoints(p, 0, all[0]));
    let g = recordGridGuess(p, { cell: 0, driver: all[0] }, key);
    expect(gridState(p, g).filled.size).toBe(1);
    // the same driver again in another cell is refused
    g = recordGridGuess(p, { cell: 1, driver: all[0] }, key);
    expect(g.length).toBe(1);
    // a wrong driver uses a guess
    const wrong = DRIVERS.findIndex((_, d) => !fits(p, 4).includes(d));
    for (let i = 0; i < 8; i++) g = recordGridGuess(p, { cell: 4, driver: wrong }, key);
    const s = gridState(p, g);
    expect(s.over).toBe(true);
    expect(gridShare(p, g, "lapdle.com", key)).toContain("1/9");
  });
});
