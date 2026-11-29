import { describe, expect, it } from "vitest";
import DATA from "../game/deepcut.json";
import { ROUNDS, answerShare, dailyQuestions, deepGrade, deepScore, fold, roundPoints, suggest, type DeepCutData } from "./deepcut";

const data = DATA as unknown as DeepCutData;

describe("deep cut", () => {
  it("has questions whose answers are all in their pool, with guesses that add up", () => {
    expect(data.questions.length).toBeGreaterThanOrEqual(ROUNDS * 14);
    for (const q of data.questions) {
      const pool = data.pools[q.pool];
      expect(q.answers.length, q.text).toBeGreaterThanOrEqual(3);
      for (const [i] of q.answers) expect(pool[i], q.text).toBeTypeOf("string");
      expect(new Set(q.answers.map(([i]) => i)).size, q.text).toBe(q.answers.length);
      expect(q.answers.reduce((a, [, w]) => a + w, 0), q.text).toBeCloseTo(1, 1);
    }
  });

  it("gives five different questions a day and new ones the next day", () => {
    const a = dailyQuestions(data.questions.length, "2026-12-01");
    const b = dailyQuestions(data.questions.length, "2026-12-02");
    expect(new Set(a).size).toBe(ROUNDS);
    expect(a.some((i) => b.includes(i))).toBe(false);
  });

  it("finds names by any word, without accents", () => {
    const pool = ["Kimi Räikkönen", "Lewis Hamilton", "Kimi Antonelli", "Carlos Sainz Jr."];
    expect(suggest(pool, "raik")).toEqual([0]);
    expect(suggest(pool, "kimi")).toEqual([0, 2]);
    expect(suggest(pool, "sainz")).toEqual([3]);
    expect(suggest(pool, "")).toEqual([]);
    expect(fold("Pérez")).toBe("perez");
  });

  it("scores rare answers high and lets real counts take over from the guess", () => {
    expect(roundPoints(0)).toBe(100);
    expect(roundPoints(1)).toBe(0);
    expect(roundPoints(0.5)).toBe(29);
    expect(answerShare(0.2)).toBeCloseTo(0.2);
    // 90 players, none of them gave the "popular" answer: it is rare after all
    expect(answerShare(0.5, 0, 90)).toBeCloseTo(0.05);
    const rounds = [
      { answer: "a", right: true, points: 90, share: 0.01 },
      { answer: null, right: false, points: 0, share: 0 },
    ];
    expect(deepScore(rounds)).toBe(90);
    expect(rounds.map(deepGrade)).toEqual(["purple", "miss"]);
  });
});
