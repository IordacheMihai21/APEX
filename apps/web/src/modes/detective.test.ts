import { beforeEach, describe, expect, it } from "vitest";
import { MAX_SPEED, MIN_SPEED, NEW_CASE, ROOM, TOLERANCE, TRIES, band, caseOver, casePoints, caseShare, dailyCase, dayCase, detectiveDoneDays, drive, gapOf, layOut, saveCase, tryOut } from "./detective";
import type { CornerData } from "./makeCorner";
import { dailyCorner } from "./makeCornerDay";

const files = import.meta.glob<CornerData>("../game/corners/*-*.json", { import: "default", eager: true });
const data = (id: string) => files[`../game/corners/${id}.json`];
const days = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
});

describe("the daily case", () => {
  it("is the same for everyone, never Make the corner's corner of the day, and always has room to stop in", () => {
    for (const day of days) {
      const k = dailyCase(day);
      expect(dailyCase(day)).toEqual(k);
      expect(k.corner.id).not.toBe(dailyCorner(day).corner.id);
      const z = layOut(data(k.corner.id), k);
      const off = z.stopS - z.way.turnS - z.way.edge;
      expect(off, day).toBeGreaterThan(4);
      expect(off, day).toBeLessThan(ROOM[k.corner.id]);
      expect(z.speed).toBeGreaterThan(MIN_SPEED + 5);
      expect(z.speed).toBeLessThan(MAX_SPEED - 5);
      expect(z.brakeS).toBeGreaterThan(200);
    }
  });

  it("shows the miss: faster always stops further on, and a wrong speed never looks right", () => {
    for (const day of days) {
      const k = dailyCase(day);
      const z = layOut(data(k.corner.id), k);
      const gaps = [];
      for (let v = MIN_SPEED; v <= MAX_SPEED; v += 5) gaps.push(gapOf(k, z, v));
      expect([...gaps].sort((a, b) => a - b)).toEqual(gaps);
      expect(gapOf(k, z, z.speed)).toBe(0);
      expect(gapOf(k, z, z.speed + TOLERANCE + 1)).toBeGreaterThan(0);
      expect(gapOf(k, z, z.speed - TOLERANCE - 1)).toBeLessThan(0);
      for (const width of [30, 14]) {
        const [from, to] = band(z, width);
        expect(z.speed > from && z.speed < to, `${day} ${from} ${z.speed} ${to}`).toBe(true);
      }
    }
  });

  it("can be worked out: a player who reads the gaps solves it, almost never first time", () => {
    const need = days.map((day) => {
      const k = dailyCase(day);
      const z = layOut(data(k.corner.id), k);
      // starts from a common top speed, then moves by the gap at a guessed rate, then by the rate it has seen
      let v = 300;
      let r = NEW_CASE;
      let rate = 0.5;
      while (!caseOver(r)) {
        r = tryOut(r, v, z.speed);
        const gap = gapOf(k, z, v);
        const [a, b] = r.tries.slice(-2);
        if (b !== undefined && a !== b) rate = Math.max(0.1, (gapOf(k, z, b) - gapOf(k, z, a)) / (b - a));
        v = Math.round(Math.min(MAX_SPEED, Math.max(MIN_SPEED, v - gap / rate)));
      }
      return r.solved ? r.tries.length : 9;
    });
    expect(need.filter((n) => n <= TRIES).length / need.length).toBeGreaterThan(0.95);
    expect(need.filter((n) => n === 1).length / need.length).toBeLessThan(0.2);
  });

  it("brakes both cars at the same moment, and ends the run where the gap says", () => {
    const k = dailyCase("2026-12-29");
    const z = layOut(data(k.corner.id), k);
    const a = drive(k, z, z.speed, true);
    const b = drive(k, z, z.speed + 30);
    expect(a.findIndex((f) => f.braking)).toBe(b.findIndex((f) => f.braking));
    const [p, q] = [a[a.length - 1], b[b.length - 1]];
    const along = (q.x - p.x) * Math.cos(q.heading) + (q.y - p.y) * Math.sin(q.heading);
    expect(Math.round(along)).toBe(gapOf(k, z, z.speed + 30));
    expect(p.v).toBe(0);
  });
});

describe("the tries", () => {
  it("ends on the right speed or on the last try, and pays more for an early one", () => {
    let r = tryOut(NEW_CASE, 250, 300);
    expect(caseOver(r)).toBe(false);
    r = tryOut(r, 296, 300);
    expect(r).toEqual({ tries: [250, 296], solved: true });
    expect(casePoints(r)).toBe(800);
    expect(tryOut(r, 200, 300)).toBe(r);
    let lost = NEW_CASE;
    for (let i = 0; i < 9; i++) lost = tryOut(lost, 200, 300);
    expect(lost.tries).toHaveLength(TRIES);
    expect(lost.solved).toBe(false);
    expect(casePoints(lost)).toBe(0);
  });

  it("keeps the day's case, and shares it without the answer", () => {
    const r = { tries: [250, 330, 301], solved: true };
    saveCase(r, "2026-12-28");
    expect(dayCase("2026-12-28")).toEqual(r);
    expect(caseOver(dayCase("2026-12-29"))).toBe(false);
    expect(detectiveDoneDays()).toEqual(["2026-12-28"]);
    const text = caseShare(r, 300, "https://lapdle.com/speed-detective", "2026-12-28");
    expect(text).toContain("🔼🔽✅ 3/5, 600/1000");
    expect(text).not.toMatch(/250|330|301|km/);
  });
});
