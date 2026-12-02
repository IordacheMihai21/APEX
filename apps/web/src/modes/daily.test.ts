import { beforeEach, describe, expect, it } from "vitest";
import { LAUNCH, archiveDays, dailyCondition, dailyStats, dailyTrack, endDay, loadDaily, poleLap, qualifyingDay, raceWeek, recordLap } from "./daily";
import { medalFor, medalTimes, realPole } from "./medals";
import { PINNED_DAYS } from "./schedule";

/** Day n of the game, counting launch day as 0. */
const dayAt = (n: number) => {
  const d = new Date(`${LAUNCH}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
  } as Storage;
});

describe("race weekends", () => {
  it("move the Saturday daily to that circuit", () => {
    expect(dailyTrack("2026-10-24")).toBe("austin");
    expect(dailyTrack("2026-11-07")).toBe("interlagos");
    expect(qualifyingDay("2026-10-24")?.trackId).toBe("austin");
    expect(qualifyingDay("2026-10-23")).toBeNull();
  });

  it("announce themselves from the Monday of race week to the Sunday", () => {
    expect(raceWeek("2026-10-19")?.trackId).toBe("austin");
    expect(raceWeek("2026-10-25")?.trackId).toBe("austin");
    expect(raceWeek("2026-10-18")).toBeNull();
    expect(raceWeek("2026-10-26")).toBeNull();
  });

  it("leave other days on the rotation", () => {
    const days = Array.from({ length: 12 }, (_, i) => dailyTrack(dayAt(i)));
    expect(new Set(days).size).toBe(12);
  });
});

describe("the rotation", () => {
  it("keeps every day already played as it was", () => {
    // the first rotation let Spa through two days running; those days stay
    expect(dailyTrack("2026-10-29")).toBe("spa");
    expect(dailyTrack("2026-10-30")).toBe("spa");
  });

  it("never brings a circuit two days running from 3 November 2026", () => {
    const days = Array.from({ length: 3 * 365 }, (_, i) => dayAt(28 + i));
    for (let i = 1; i < days.length; i++) expect(dailyTrack(days[i]), days[i]).not.toBe(dailyTrack(days[i - 1]));
  });

  it("gives every circuit at most one day in a cycle, a race Saturday included", () => {
    for (let c = 3; c < 60; c++) {
      // a day pinned by hand (PINNED_DAYS) may repeat a circuit its cycle already had
      const keys = Array.from({ length: 12 }, (_, i) => dayAt(c * 12 + i));
      if (keys.some((k) => k in PINNED_DAYS)) continue;
      const cycle = keys.map((k) => dailyTrack(k));
      expect(new Set(cycle).size, `cycle ${c}`).toBeGreaterThanOrEqual(11);
      const counts = new Map<string, number>();
      for (const t of cycle) counts.set(t, (counts.get(t) ?? 0) + 1);
      expect(Math.max(...counts.values()), `cycle ${c}`).toBe(1);
    }
  });

  it("sends Interlagos only to its race Saturday", () => {
    expect(dailyTrack("2026-11-06")).not.toBe("interlagos");
    expect(dailyTrack("2026-11-07")).toBe("interlagos");
    expect(dailyTrack("2026-11-08")).not.toBe("interlagos");
  });
});

describe("archive", () => {
  it("lists every past day, newest first, never today", () => {
    const days = archiveDays(dayAt(3));
    expect(days.map((d) => d.number)).toEqual([3, 2, 1]);
    expect(days[0].key).toBe(dayAt(2));
    expect(days[0].trackId).toBe(dailyTrack(dayAt(2)));
    expect(archiveDays(LAUNCH)).toEqual([]);
  });

  it("keeps replays apart from the days played live", () => {
    const rec = loadDaily(dayAt(1), true);
    expect(rec.archive).toBe(true);
    recordLap(rec, { lapTimeMs: 90_000, grades: ["green"] }, [0]);
    expect(loadDaily(dayAt(1), true).laps).toHaveLength(1);
    expect(loadDaily(dayAt(1)).laps).toHaveLength(0);
    expect(dailyStats().played).toBe(0);
    const [, day2] = archiveDays(dayAt(3));
    expect(day2.replay?.laps).toHaveLength(1);
    expect(day2.live).toBeNull();
  });
});


describe("ending the day early", () => {
  it("closes the day on the laps driven, and only once there is a lap", () => {
    const day = dayAt(5);
    const fresh = loadDaily(day);
    expect(endDay(fresh)).toBe(fresh); // nothing driven yet: nothing to end
    const after1 = recordLap(fresh, { lapTimeMs: 90_000, grades: ["green"] }, [0]);
    const ended = endDay(after1);
    expect(ended.status).toBe("lost");
    expect(ended.ended).toBe(true);
    expect(ended.laps).toHaveLength(1);
    expect(loadDaily(day).ended).toBe(true); // saved
    expect(recordLap(ended, { lapTimeMs: 80_000, grades: ["purple"] }, [0])).toBe(ended); // no more laps after
    expect(endDay(ended)).toBe(ended);
  });
});

describe("pole", () => {
  it("is kept from the lap that took it, and the day goes on to the last lap", () => {
    let rec = loadDaily(dayAt(7));
    rec = recordLap(rec, { lapTimeMs: 75_000, grades: ["green", "purple"] }, [0]);
    rec = recordLap(rec, { lapTimeMs: 72_439, grades: ["purple", "purple"] }, [0]);
    expect(rec.status).toBe("playing"); // laps left to chase the perfect lap
    expect(poleLap(rec)).toBe(2);
    while (rec.laps.length < 6) rec = recordLap(rec, { lapTimeMs: 72_300, grades: ["purple", "green"] }, [0]);
    expect(rec.status).toBe("won");
    expect(poleLap(rec)).toBe(2);
  });

  it("ending the day after pole keeps it", () => {
    let rec = loadDaily(dayAt(8));
    rec = recordLap(rec, { lapTimeMs: 72_439, grades: ["purple"] }, [0]);
    expect(endDay(rec).status).toBe("won");
  });
});

describe("conditions", () => {
  it("move each circuit to a new condition every cycle", () => {
    const seen = new Map<string, string[]>();
    for (let n = 0; n < 36; n++) {
      const key = dayAt(n);
      if (qualifyingDay(key)) continue;
      const list = seen.get(dailyTrack(key)) ?? [];
      list.push(dailyCondition(key));
      seen.set(dailyTrack(key), list);
    }
    for (const list of seen.values()) for (let i = 1; i < list.length; i++) expect(list[i]).not.toBe(list[i - 1]);
  });

  it("give each cycle a mix of all three", () => {
    const cycle = Array.from({ length: 12 }, (_, n) => dayAt(n)).filter((k) => !qualifyingDay(k)).map((k) => dailyCondition(k));
    for (const c of ["dry", "wet", "lowdf"]) expect(cycle.filter((x) => x === c).length).toBeGreaterThanOrEqual(3);
  });

  it("use that condition's medals, and no real pole outside the dry", () => {
    const dry = medalTimes("spa")!;
    const wet = medalTimes("spa", "wet")!;
    expect(wet.gold).toBeGreaterThan(dry.gold + 5000);
    expect(medalFor("spa", dry.gold, [], "wet")).toBe("gold");
    expect(medalFor("spa", wet.gold, [], "dry")).toBeNull();
    expect(realPole("spa", "wet")).toBeNull();
    expect(realPole("spa")).not.toBeNull();
  });

  it("store the day's condition on new records", () => {
    expect(loadDaily(dayAt(5)).condition).toBe(dailyCondition(dayAt(5)));
  });
});
