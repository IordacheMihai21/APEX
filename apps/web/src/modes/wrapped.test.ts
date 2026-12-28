import { beforeEach, describe, expect, it } from "vitest";
import { loadMystery, mysteryAnswer, recordGuess } from "./mystery";
import { wrapped } from "./wrapped";

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  } as Storage;
});
const play = (key: string) => recordGuess(loadMystery(key), mysteryAnswer(key));

describe("Lapdle Wrapped", () => {
  it("counts the year's days, its longest run and the game played most", () => {
    for (const d of ["2025-12-30", "2026-10-20", "2026-10-21", "2026-10-22", "2026-11-02", "2026-11-03"]) play(d);
    const w = wrapped(2026);
    expect(w.days).toBe(5);
    expect(w.bestStreak).toBe(3);
    expect(w.firstDay).toBe("2026-10-20");
    expect(w.playedOn).toHaveLength(5);
    expect([w.streakFrom, w.streakTo]).toEqual(["2026-10-20", "2026-10-22"]);
    expect(w.topGames).toEqual([{ name: "Mystery circuit", days: 5 }]);
    expect(w.favouriteGame).toBe("Mystery circuit");
    expect(w.persona.id).toBe("trivia");
  });

  it("is empty for a device that never played", () => {
    const w = wrapped(2026);
    expect(w.days).toBe(0);
    expect(w.topGames).toEqual([]);
    expect(w.persona.id).toBe("weekend");
  });
});
