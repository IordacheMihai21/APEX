import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readTiff } from "./lidar";

/** a small one-strip TIFF of 32-bit floats, little-endian */
function tiff(w: number, h: number, data: Buffer, compression: number, predictor: number): Buffer {
  const tags = [[256, w], [257, h], [258, 32], [259, compression], [273, 0], [277, 1], [278, h], [279, data.length], [317, predictor], [339, 3]];
  const head = Buffer.alloc(8 + 2 + tags.length * 12 + 4);
  head.write("II", 0, "latin1");
  head.writeUInt16LE(42, 2);
  head.writeUInt32LE(8, 4);
  head.writeUInt16LE(tags.length, 8);
  tags.forEach(([id, v], k) => {
    const o = 10 + k * 12;
    head.writeUInt16LE(id, o);
    head.writeUInt16LE(4, o + 2);
    head.writeUInt32LE(1, o + 4);
    head.writeUInt32LE(id === 273 ? head.length : v, o + 8);
  });
  return Buffer.concat([head, data]);
}

describe("readTiff", () => {
  const heights = [1.5, 2.25, -3, 100.125, 7, 8.5];
  it("reads plain floats", () => {
    expect([...readTiff(tiff(3, 2, Buffer.from(Float32Array.from(heights).buffer), 1, 1)).v]).toEqual(heights);
  });
  it("reads deflated floats with the floating point predictor", () => {
    const rows = [0, 1].map((y) => {
      const row = Buffer.alloc(12);
      for (let x = 0; x < 3; x++) {
        const be = Buffer.alloc(4);
        be.writeFloatBE(heights[y * 3 + x]);
        for (let b = 0; b < 4; b++) row[b * 3 + x] = be[b];
      }
      for (let k = 11; k > 0; k--) row[k] = (row[k] - row[k - 1]) & 255;
      return row;
    });
    expect([...readTiff(tiff(3, 2, deflateSync(Buffer.concat(rows)), 8, 3)).v]).toEqual(heights);
  });
});
