import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMystery, mysteryAnswer, recordGuess } from "../modes/mystery";
import { BAUBLE_DESIGNS, BAUBLE_VOTES, BOXES, adventDays, boxesSeen, holidaySeason, liveriesOwned, markGiftLap, openNextBox } from "./holiday";

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  } as Storage;
});
afterEach(() => void vi.useRealTimers());
const play = (key: string) => recordGuess(loadMystery(key), mysteryAnswer(key));

describe("Winter Paddock", () => {
  it("runs from 15 to 30 December by the local calendar day", () => {
    expect(holidaySeason(new Date(2026, 11, 14, 23, 59))).toBe(false);
    expect(holidaySeason(new Date(2026, 11, 15, 0, 0))).toBe(true);
    expect(holidaySeason(new Date(2026, 11, 30, 23, 0))).toBe(true);
    expect(holidaySeason(new Date(2026, 11, 31))).toBe(false);
  });

  it("opens a box per day played from 18 to 31 December, missed days lose nothing", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22), toFake: ["Date"] });
    play("2026-12-17");
    play("2026-12-18");
    play("2026-12-21");
    play("2027-01-01");
    expect(adventDays()).toBe(2);
    expect(boxesSeen()).toBe(0);
    openNextBox();
    openNextBox();
    openNextBox();
    expect(boxesSeen()).toBe(2);
    expect(BOXES[0]).toEqual({ kind: "livery", id: "evergreen" });
    expect([...liveriesOwned()]).toEqual(["evergreen"]);
  });

  it("hands over the boxes left unopened once the season is over", () => {
    play("2026-12-18");
    vi.useFakeTimers({ now: new Date(2026, 11, 22), toFake: ["Date"] });
    expect(liveriesOwned().size).toBe(0);
    vi.setSystemTime(new Date(2026, 11, 31));
    expect([...liveriesOwned()]).toEqual(["evergreen"]);
  });

  it("gives Candy Cane for a gift lap in the season only", () => {
    markGiftLap(new Date(2026, 11, 10));
    expect(liveriesOwned().has("candy")).toBe(false);
    markGiftLap(new Date(2026, 11, 20));
    expect(liveriesOwned().has("candy")).toBe(true);
  });

  it("has the Christmas Special in box 10", () => {
    expect(BOXES[9]).toEqual({ kind: "livery", id: "special" });
  });

  it("only votes on baubles that exist, one vote a day", () => {
    for (const v of BAUBLE_VOTES) {
      for (const id of [...v.options, ...(v.won ? [v.won] : [])]) expect(BAUBLE_DESIGNS[id], id).toBeDefined();
      if (v.won) expect(v.options).toContain(v.won);
    }
    expect(new Set(BAUBLE_VOTES.map((v) => v.day)).size).toBe(BAUBLE_VOTES.length);
  });
});
