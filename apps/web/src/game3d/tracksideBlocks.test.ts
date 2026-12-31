import * as THREE from "three";
import { expect, test } from "vitest";
import { type Block, type BlockPart, glassBlock, hallBlock } from "./tracksideBlocks";

/** an L of a building, closed as the map gives it, and a plain one wound the other way */
const L = [0, 0, 40, 0, 40, 12, 14, 12, 14, 30, 0, 30, 0, 0];
const PLAIN = [0, 0, 0, 15, 45, 15, 45, 0];

for (const flat of [L, PLAIN])
  for (const pick of [0.1, 0.6, 0.9])
    test(`a block of ${flat.length / 2} corners (${pick}) stands on its footprint, windows to the outside`, () => {
      const parts: [BlockPart, THREE.BufferGeometry][] = [];
      const block: Block = { flat, base: 5, h: 7, pick, fine: true };
      glassBlock(block, (p, g) => parts.push([p, g]));
      hallBlock(block, pick > 0.5, (p, g) => parts.push([p, g]));
      const box = new THREE.Box3();
      for (const [part, g] of parts) {
        const at = g.getAttribute("position").array;
        expect(at.length, part).toBeGreaterThan(0);
        expect(Array.from(at).every(Number.isFinite), part).toBe(true);
        g.computeBoundingBox();
        box.union(g.boundingBox!);
      }
      // nothing reaches further than a terrace's roof does
      const [xs, ys] = [flat.filter((_, i) => i % 2 === 0), flat.filter((_, i) => i % 2 === 1)];
      expect(box.min.x).toBeGreaterThan(Math.min(...xs) - 2);
      expect(box.max.x).toBeLessThan(Math.max(...xs) + 2);
      expect(-box.max.z).toBeGreaterThan(Math.min(...ys) - 2);
      expect(-box.min.z).toBeLessThan(Math.max(...ys) + 2);
      expect(box.max.y).toBeLessThan(5 + 7 + 2);
      // the window bars stand out from the wall, so the outside is where they are
      const bars = parts.find(([p]) => p === "frame")![1];
      bars.computeBoundingBox();
      expect(bars.boundingBox!.max.x).toBeGreaterThan(Math.max(...xs) + 0.05);
    });
