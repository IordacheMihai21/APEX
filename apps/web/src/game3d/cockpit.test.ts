import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { WHEELS, elbowAt, handBones, shownTurn, skin } from "./cockpit";
import { CAR_MODELS } from "./garage";

describe("the driver in the cockpit", () => {
  it("shows small turns of the wheel as they are and never ties the arms in a knot", () => {
    expect(shownTurn(0.3)).toBeCloseTo(0.3);
    expect(shownTurn(-0.3)).toBeCloseTo(-0.3);
    let last = 0;
    for (let a = 0.05; a < 4.3; a += 0.05) {
      expect(shownTurn(a)).toBeGreaterThan(last);
      last = shownTurn(a);
    }
    expect(last).toBeLessThan(1.25);
  });

  it("bends the arm at an elbow that keeps both bones' lengths, below the hand", () => {
    const s = new THREE.Vector3(0.17, -0.24, 0.07);
    const w = new THREE.Vector3(0.16, -0.21, -0.35);
    const e = elbowAt(s, w, new THREE.Vector3(0.35, -1, 0.1), 0.29, 0.27);
    expect(e.distanceTo(s)).toBeCloseTo(0.29);
    expect(e.distanceTo(w)).toBeCloseTo(0.27);
    expect(e.y).toBeLessThan(w.y);
  });

  it("skins a shape closed, its faces outwards", () => {
    const g = skin((x, y, z) => Math.hypot(x, y, z) - 0.05, [-0.07, -0.07, -0.07], [0.07, 0.07, 0.07], 0.005);
    const p = g.getAttribute("position");
    const ix = g.index!;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let volume = 0;
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i));
      b.fromBufferAttribute(p, ix.getX(i + 1));
      c.fromBufferAttribute(p, ix.getX(i + 2));
      volume += a.dot(b.cross(c)) / 6;
    }
    // positive: outwards; the sphere's own volume: nothing missing
    expect(volume / ((4 / 3) * Math.PI * 0.05 ** 3)).toBeCloseTo(1, 1);
  });

  it("closes the fingers round the grip, not through it", () => {
    for (const [ax, , az, bx, , bz, ra] of handBones().slice(0, 16)) {
      // the bone's nearest point to the grip's axis, less its thickness: near the grip's 16.5 mm, a glove's softness inside it at most
      let near = 1;
      for (let t = 0; t <= 1; t += 0.05) near = Math.min(near, Math.hypot(ax + (bx - ax) * t, az + (bz - az) * t));
      expect(near - ra).toBeGreaterThan(0.009);
    }
  });

  it("gives every car a wheel whose buttons don't overlap", () => {
    for (const m of CAR_MODELS) {
      const k = WHEELS[m].knobs;
      expect(k.length).toBeGreaterThan(0);
      k.forEach(([, x, y, r], i) => {
        for (const [, x2, y2, r2] of k.slice(i + 1)) expect(Math.hypot(x - x2, y - y2), `${m} ${x},${y} / ${x2},${y2}`).toBeGreaterThan(r + r2);
      });
    }
  });
});
