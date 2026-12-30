import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { SceneryData } from "../game/surroundings";
import { inside } from "./geometry";
import { clearRoad } from "./grandstand";
import { fairmont } from "./monacoWaterfront";

const scenery = import.meta.glob<SceneryData>("../../../../data/scenery/*.json", { import: "default" });
const tracks = import.meta.glob<{ centerline: number[][] }>("../../../../data/tracks/*.v1.json", { import: "default" });

describe("nothing stands on the road", () => {
  it("every building the road runs through is one carried over it", async () => {
    const hit: string[] = [];
    for (const [path, load] of Object.entries(scenery)) {
      const id = path.match(/([^/]+)\.json$/)![1];
      const track = tracks[`../../../../data/tracks/${id}.v1.json`];
      if (!track) continue;
      const [{ buildings }, { centerline }] = [await load(), await track()];
      buildings.forEach((b, n) => {
        if (b.y === undefined && centerline.some(([x, y]) => inside(b.p, x, y))) hit.push(`${id} ${n}`);
        if (b.y !== undefined) expect(b.y, `${id} ${n}`).toBeGreaterThan(4.5);
      });
    }
    expect(hit).toEqual([]);
  });

  it("the Fairmont stays above the tunnel's roof wherever it is over the road", () => {
    // a straight road along x, 10 m wide between the tunnel's walls, the sea on the negative side
    let low = Infinity;
    fairmont({ from: 0, to: 66, at: (i, out) => [i * 2.5, 5 + out], sea: () => -10, level: () => 0, foot: () => 0, roof: 7.8 }, (_, g) => {
      const p = g.getAttribute("position");
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) if (Math.abs(v.fromBufferAttribute(p, i).z) < 4.9) low = Math.min(low, v.y);
    });
    expect(low).toBeGreaterThan(6);
  });

  it("a stand not square to the track gives way instead of leaning over it", () => {
    const piece = { flat: [0, 1, 40, 6, 40, 20, 0, 20], away: [0, 1] as [number, number] };
    clearRoad(piece, (_, y) => y < 5);
    expect(Math.min(...piece.flat.filter((_, i) => i % 2))).toBeGreaterThanOrEqual(5);
  });
});
