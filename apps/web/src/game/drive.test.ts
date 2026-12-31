import { APEX_FORMULA, carConstants } from "@apex/engine";
import { describe, expect, it } from "vitest";
import { wheelDriveState, pedals } from "./drive";

describe("3D steering wheel drive state", () => {
  it("fills and resets rev lights in the upper gears using the wheel's rev fraction", () => {
    expect(wheelDriveState(5, 0.54).leds).toBe(0);
    expect(wheelDriveState(5, 0.75).leds).toBeGreaterThan(0);
    expect(wheelDriveState(5, 0.96).leds).toBe(15);
    expect(wheelDriveState(6, 0.72).leds).toBeLessThan(wheelDriveState(5, 0.96).leds);
    expect(wheelDriveState(8, 0.98).shift).toBe(true);
  });
});

describe("pedals", () => {
  const c = carConstants(APEX_FORMULA);
  it("full throttle holds the top speed, and nothing is on the brake", () => {
    const p = pedals(c, c.topSpeed, 0);
    expect(p.throttle).toBeCloseTo(1, 5);
    expect(p.brake).toBe(0);
  });
  it("coasting, slowed by the drag alone, is neither pedal", () => {
    const p = pedals(c, 60, -c.kDrag * 60 * 60);
    expect(p.throttle).toBeCloseTo(0, 5);
    expect(p.brake).toBeCloseTo(0, 5);
  });
  it("a hard stop is all brake, never past 1", () => expect(pedals(c, 80, -200)).toEqual({ throttle: 0, brake: 1 }));
});
