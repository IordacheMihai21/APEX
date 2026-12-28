import { expect, test } from "vitest";
import { seasonBandOn } from "./SeasonBand";

test("the season band takes over from New Year's Day", () => {
  expect(seasonBandOn("2026-12-31")).toBe(false);
  expect(seasonBandOn("2027-01-01")).toBe(true);
});
