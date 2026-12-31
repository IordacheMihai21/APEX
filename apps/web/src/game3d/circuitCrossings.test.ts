import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CROSSINGS, DECK, MARSHAL_POSTS, footbridge } from "./circuitCrossings";

const TRACKS = Object.fromEntries(
  Object.entries(import.meta.glob("../../../../data/tracks/*.v1.json", { eager: true, import: "default" })).map(([f, t]) => [f.split("/").pop()!.replace(".v1.json", ""), t]),
) as Record<string, { centerline: number[][]; widthMeters: number; lengthMeters: number }>;

describe("the bridges over the permanent circuits", () => {
  for (const [id, list] of Object.entries(CROSSINGS))
    for (const [k, c] of list.entries())
      it(`${id} ${k}: spans the track, its columns off the tarmac and the deck clear of the cars`, () => {
        const span = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
        const point = (x: number) => [c.a[0] + ((c.b[0] - c.a[0]) * x) / span, c.a[1] + ((c.b[1] - c.a[1]) * x) / span];
        const off = (x: number) => Math.min(...TRACKS[id].centerline.map((q) => Math.hypot(q[0] - point(x)[0], q[1] - point(x)[1])));
        expect(Math.min(...Array.from({ length: Math.ceil(span) }, (_, x) => off(x)))).toBeLessThan(2.5);
        for (const x of [0, span, ...c.legs]) expect(off(x)).toBeGreaterThan(TRACKS[id].widthMeters / 2 + 1.5);
        // nothing lower than the deck but the columns and the stairs, which stand off the track
        const low = Object.values(footbridge(c, () => 0)).flat().filter((g) => new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute).min.y < DECK - 0.4);
        for (const g of low) {
          const b = new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute);
          for (const x of [b.min.x, b.max.x]) expect(off(x)).toBeGreaterThan(TRACKS[id].widthMeters / 2 + 1);
        }
      });
  it("keeps every mapped marshal post on the lap", () => {
    for (const [id, posts] of Object.entries(MARSHAL_POSTS)) for (const [m] of posts) expect(m).toBeLessThan(TRACKS[id].lengthMeters);
  });
});
