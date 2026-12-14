import { describe, expect, it } from "vitest";
import { addFamilyRun, familyNames, familyPodium, familyShare, familyTurn, newFamily } from "./familyGp";

describe("Family GP", () => {
  it("takes the names typed in, tidied", () => {
    expect(familyNames([" Ana ", "", "Grandad with a long name", "B", "C", "D", "E", "F"])).toEqual(["Ana", "Grandad with a l", "B", "C", "D", "E"]);
  });

  it("goes round everyone twice, then makes the podium from each best run", () => {
    let f = newFamily(["Ana", "Dan", "Ion"]);
    const order: (number | null)[] = [];
    for (const pts of [500, 0, 700, 900, 650, 700]) {
      order.push(familyTurn(f));
      f = addFamilyRun(f, pts);
    }
    expect(order).toEqual([0, 1, 2, 0, 1, 2]);
    expect(familyTurn(f)).toBeNull();
    expect(addFamilyRun(f, 1000)).toBe(f);
    expect(familyPodium(f)).toEqual([
      { name: "Ana", best: 900 },
      { name: "Ion", best: 700 },
      { name: "Dan", best: 650 },
    ]);
    expect(familyShare(f, "Eau Rouge", "lapdle.com").split("\n")).toEqual(["Family GP 🎄 Eau Rouge", "🥇 Ana 900", "🥈 Ion 700", "🥉 Dan 650", "lapdle.com"]);
  });

  it("breaks a tie on the other run", () => {
    let f = newFamily(["Ana", "Dan"]);
    for (const pts of [800, 800, 100, 300]) f = addFamilyRun(f, pts);
    expect(familyPodium(f).map((p) => p.name)).toEqual(["Dan", "Ana"]);
  });
});
