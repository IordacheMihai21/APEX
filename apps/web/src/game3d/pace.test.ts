import { expect, test } from "vitest";
import { newPace, pace } from "./pace";

const run = (a: ReturnType<typeof newPace>, seconds: number, ms: (ratio: number) => number) => {
  for (let t = 0; t < seconds * 1000; ) {
    const f = ms(a.ratio);
    pace(a, f);
    t += f;
  }
  return a.ratio;
};

test("a browser saving battery gets its full resolution back at a steady 30 fps", () => {
  const a = { ...newPace(), max: 1.5, ratio: 1.5 };
  expect(run(a, 20, () => 33.3)).toBe(1.5);
});

test("a heavy stretch at 30 fps isn't taken for a battery saver: the resolution stays down while frames are slow", () => {
  const a = { ...newPace(), max: 1.5, ratio: 1.5 };
  run(a, 5, () => 33.3);
  // the stretch eases, but the phone is still short of 60 fps above the lowest resolution
  run(a, 10, (r) => (r > 1 ? 25 : 18));
  expect(a.ratio).toBe(1);
  // and once it runs freely again, all of it comes back
  expect(run(a, 20, () => 16.7)).toBe(1.5);
});

test("a machine too slow for the usual lowest resolution goes one step under it, and a merely slowish one doesn't", () => {
  const slow = { ...newPace(), max: 2, ratio: 2 };
  expect(run(slow, 10, (r) => (r >= 1 ? 60 : 45))).toBe(0.75);
  const slowish = { ...newPace(), max: 2, ratio: 2 };
  expect(run(slowish, 10, () => 25)).toBe(1);
  // the heavy stretch over, it comes back
  expect(run(slow, 30, () => 16.7)).toBe(2);
});
