import { beforeEach, expect, test } from "vitest";
import { extraLives, grantExtraLife } from "./extraLife";
import { cornerDone, recordRun } from "../modes/makeCornerDay";

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  } as Storage;
});

test("one extra life per game per day", () => {
  expect(extraLives("make-the-corner", "2026-12-22")).toBe(0);
  grantExtraLife("make-the-corner", "2026-12-22");
  grantExtraLife("make-the-corner", "2026-12-22");
  expect(extraLives("make-the-corner", "2026-12-22")).toBe(1);
  expect(extraLives("make-the-corner", "2026-12-23")).toBe(0);
  expect(extraLives("pit-stop", "2026-12-22")).toBe(0);
});

test("an extra life gives Make the corner a fourth run", () => {
  const day = "2026-12-22";
  const zero = { points: 0, outcome: "off" as const, lost: null, brakeM: null, speedKmh: null, throttleM: null };
  let runs = [zero, zero, zero].reduce((_, s) => recordRun(s, day), [] as ReturnType<typeof recordRun>);
  expect(cornerDone(runs, day)).toBe(true);
  expect(recordRun(zero, day)).toHaveLength(3);
  grantExtraLife("make-the-corner", day);
  expect(cornerDone(runs, day)).toBe(false);
  runs = recordRun({ ...zero, points: 640, outcome: "done" }, day);
  expect(runs).toHaveLength(4);
  expect(cornerDone(runs, day)).toBe(true);
});

test("an extra life lets a penalised daily pit stop go again, the faster one counts", async () => {
  const { canRetryStop, loadPitStop, recordStop } = await import("../modes/pitstop");
  const day = "2026-12-22";
  const slow = { totalMs: 4200, splits: [600, 600, 600, 600, 300], wrongKeys: 2, earlyRelease: false };
  let rec = recordStop(loadPitStop(), slow, day);
  expect(canRetryStop(rec, day)).toBe(false);
  grantExtraLife("pit-stop", day);
  expect(canRetryStop(rec, day)).toBe(true);
  rec = recordStop(rec, { ...slow, totalMs: 2900, wrongKeys: 0 }, day);
  expect(rec.days[day]).toMatchObject({ totalMs: 2900, retry: true });
  expect(canRetryStop(rec, day)).toBe(false);
  expect(recordStop(rec, { ...slow, totalMs: 2000 }, day).days[day].totalMs).toBe(2900);
});
