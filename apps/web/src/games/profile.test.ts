import { beforeEach, describe, expect, it } from "vitest";
import { recordDailyCall } from "../modes/higherLower";
import { STOPS_PER_DAY, recordStop } from "../modes/braking";
import { RUNS_PER_DAY, recordRun } from "../modes/makeCornerDay";
import { loadMystery, mysteryAnswer, recordGuess } from "../modes/mystery";
import { fullSet, monthGps, playStreak } from "./profile";
import { todayProgress } from "./registry";

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  } as Storage;
});

const TODAY = "2026-10-20";
const day = (n: number) => {
  const d = new Date(`${TODAY}T12:00:00`);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// finish one game on a given day, the way each game stores it
const solveMystery = (key: string) => recordGuess(loadMystery(key), mysteryAnswer(key));
const pitStop = (key: string) => {
  const rec = JSON.parse(store["apex.pitstop.v1"] ?? '{"best":null,"recent":[],"stops":0,"days":{}}');
  rec.days[key] = { totalMs: 2400, splits: [], wrongKeys: 0, earlyRelease: false };
  store["apex.pitstop.v1"] = JSON.stringify(rec);
};
const quali = (key: string) => {
  const rec = JSON.parse(store["apex.daily.v1"] ?? "{}");
  rec[key] = { key, trackId: "monza", laps: [{ lapTimeMs: 80_000, grades: ["green"] }], status: "lost" };
  store["apex.daily.v1"] = JSON.stringify(rec);
};

describe("play streak", () => {
  it("starts at nothing", () => {
    expect(playStreak(TODAY)).toEqual({ current: 0, best: 0, playedToday: false, daysPlayed: 0, perfectDays: 0 });
  });

  it("counts any daily game, and stays alive until today is over", () => {
    solveMystery(day(2));
    pitStop(day(1));
    expect(playStreak(TODAY)).toMatchObject({ current: 2, playedToday: false });
    quali(TODAY);
    expect(playStreak(TODAY)).toMatchObject({ current: 3, best: 3, playedToday: true, daysPlayed: 3 });
  });

  it("breaks on a missed day but keeps the best run", () => {
    for (const n of [6, 5, 4]) pitStop(day(n));
    solveMystery(day(1));
    expect(playStreak(TODAY)).toMatchObject({ current: 1, best: 3 });
  });

  it("counts a perfect day when the whole daily set is done", () => {
    quali(TODAY);
    solveMystery(TODAY);
    expect(todayProgress(TODAY).done).toBe(2);
    expect(playStreak(TODAY).perfectDays).toBe(0);
    pitStop(TODAY);
    expect(todayProgress(TODAY).done).toBe(3);
    expect(playStreak(TODAY).perfectDays).toBe(0);
    for (let i = 0; i < 10; i++) recordDailyCall(true, TODAY);
    expect(todayProgress(TODAY)).toMatchObject({ done: 4, total: 5 });
    expect(playStreak(TODAY).perfectDays).toBe(0);
    for (let i = 0; i < RUNS_PER_DAY; i++) recordRun({ points: 800, outcome: "done", lost: 0.4, brakeM: -2, speedKmh: 1, throttleM: 3 }, TODAY);
    expect(todayProgress(TODAY)).toMatchObject({ done: 5, total: 5 });
    expect(playStreak(TODAY).perfectDays).toBe(1);
  });

  it("still counts Braking point days from before it left the daily set, but not after", () => {
    for (let i = 0; i < STOPS_PER_DAY; i++) recordStop({ metres: -3, cornerV: 20, off: false, lost: 0.05, points: 90 }, "2026-10-15");
    for (let i = 0; i < STOPS_PER_DAY; i++) recordStop({ metres: -3, cornerV: 20, off: false, lost: 0.05, points: 90 }, "2026-10-16");
    expect(playStreak("2026-10-16")).toMatchObject({ current: 2, daysPlayed: 2 });
    for (let i = 0; i < STOPS_PER_DAY; i++) recordStop({ metres: -3, cornerV: 20, off: false, lost: 0.05, points: 90 }, TODAY);
    expect(playStreak(TODAY).playedToday).toBe(false);
  });

  it("asks for that day's own set: Pit stop until 31 December, The Speed Detective from 1 January", () => {
    const rest = ["quali", "mystery", "higher-lower", "make-the-corner"] as const;
    expect(fullSet("2026-12-31", [...rest, "pit-stop"])).toBe(true);
    expect(fullSet("2026-12-31", [...rest, "speed-detective"])).toBe(false);
    expect(fullSet("2027-01-01", [...rest, "pit-stop"])).toBe(false);
    expect(fullSet("2027-01-01", [...rest, "speed-detective"])).toBe(true);
    expect(fullSet("2026-10-15", ["quali", "mystery", "higher-lower", "pit-stop", "braking-point"])).toBe(true);
    // Pit stop alone still makes a Grand Prix and keeps the run going, as on the server
    pitStop("2027-01-02");
    expect(monthGps("2027-01-02")).toBe(1);
    expect(playStreak("2027-01-02").playedToday).toBe(true);
  });
});
