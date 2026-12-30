import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { mainStand, spielbergWing } from "./spielbergWing";

describe("the Wing over Spielberg's main stand", () => {
  const across = (x: number, y: number) => (x - 91.7) * -0.263 + (y + 397.6) * 0.9648;
  it("hangs behind the stand's front line, over its roof, and is lighter for phones", () => {
    const build = (fine: boolean) => {
      const parts: Record<string, THREE.BufferGeometry> = {};
      spielbergWing(() => 680, fine, (part, g) => (parts[part] = g));
      return parts;
    };
    const [full, lite] = [build(true), build(false)];
    let top = 0;
    for (const g of Object.values(full)) {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        expect(across(p.getX(i), -p.getZ(i))).toBeLessThan(-41.3); // (the road's edge is at -28.5)
        top = Math.max(top, p.getY(i) - 680);
      }
    }
    expect(top).toBeCloseTo(22.3, 1);
    expect(lite.matt.getAttribute("position").count).toBeLessThan(full.matt.getAttribute("position").count);
  });
  it("steps the seats down with the ground, level under the Wing", () => {
    const stand = mainStand((x) => 680 + x / 100);
    expect(stand).toHaveLength(7);
    for (let k = 1; k < 7; k++) expect(stand[k].base).toBeGreaterThan(stand[k - 1].base);
    for (const { flat } of stand) for (let i = 0; i < 8; i += 2) expect(across(flat[i], flat[i + 1])).toBeLessThan(-41.9);
  });
});
