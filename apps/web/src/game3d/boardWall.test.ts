import { expect, it } from "vitest";
import { boardWall } from "./geometry";

it("prints a whole number of boards on each stretch of wall", () => {
  const uv = boardWall([[[0, 0], [20, 0], [37, 0]], [[0, 9], [4, 9]]]).getAttribute("uv");
  expect(uv.getX(4)).toBeCloseTo(36);
  expect(uv.getX(6)).toBeCloseTo(0);
  expect(uv.getX(8)).toBeCloseTo(6);
});
