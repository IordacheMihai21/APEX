/**
 * The real trees beside a circuit: where each crown stands and how tall it is, from Meta and the World Resources
 * Institute's 1 m map of canopy height (CC BY 4.0; docs/DATA_SOURCES.md), which has the parks, avenues and hedges that
 * OpenStreetMap leaves out. Writes apps/web/src/game/canopy/<id>.bin: per tree x and y (Int16, 0.1 m, track frame) and
 * the height (Uint16, 0.1 m). Only the map's rows beside the circuit are fetched (kept in data/raw/terrain/).
 *
 * Usage: npx tsx tools/track-builder/src/build-canopy.ts <id...>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import type { GameTrack } from "@apex/engine";
import { crowns } from "./canopy";
import { circuitFrame, loadFeatures } from "./import-geojson";
import { REAL_CIRCUITS } from "./real-circuits";

/** metres from the centre line */
const REACH = 450;
const ROOT = resolve(import.meta.dirname, "../../..");
const RAW = resolve(ROOT, "data/raw/terrain");
const OUT = resolve(ROOT, "apps/web/src/game/canopy");
const URL = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm";
/** a tile of the map covers one of zoom 9's squares */
const [TILES, SIZE] = [512, 65536];

const mapX = (lon: number) => ((lon + 180) / 360) * TILES * SIZE;
const mapY = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * TILES * SIZE;

async function bytes(url: string, from: number, length: number): Promise<Buffer> {
  const r = await fetch(url, { headers: { range: `bytes=${from}-${from + length - 1}`, "user-agent": "track-builder/1.0" } });
  if (r.status !== 206) throw new Error(`${url}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** heights (m, 0 where there are no trees) of the map's pixels x0..x1, y0..y1, which must lie in one tile */
async function window(id: string, x0: number, y0: number, x1: number, y1: number): Promise<Uint8Array> {
  const [tx, ty] = [Math.floor(x0 / SIZE), Math.floor(y0 / SIZE)];
  if (Math.floor(x1 / SIZE) !== tx || Math.floor(y1 / SIZE) !== ty) throw new Error(`${id} lies across two tiles of the map`);
  const file = resolve(RAW, `canopy-${id}-${x0}_${y0}_${x1}_${y1}.bin`);
  if (existsSync(file)) return readFileSync(file);
  let key = "";
  for (let b = 8; b >= 0; b--) key += ((tx >> b) & 1) + 2 * ((ty >> b) & 1);
  const url = `${URL}/${key}.tif`;
  const head = await bytes(url, 0, 4096);
  if (head.readUInt16LE(2) !== 43) throw new Error("not the BigTIFF expected");
  const at = Number(head.readBigUInt64LE(8));
  const tag = new Map<number, number>();
  for (let k = 0; k < Number(head.readBigUInt64LE(at)); k++) tag.set(head.readUInt16LE(at + 8 + k * 20), Number(head.readBigUInt64LE(at + 20 + k * 20)));
  const small = (t: number) => (tag.get(t) ?? 0) & 0xffff;
  if (small(258) !== 8 || small(259) !== 8 || small(278) !== 1 || small(317) !== 2) throw new Error("unexpected kind of TIFF");
  const rows = y1 - y0;
  const first = y0 - ty * SIZE;
  const offs = await bytes(url, tag.get(273)! + first * 8, rows * 8);
  const lens = await bytes(url, tag.get(279)! + first * 8, rows * 8);
  const off = (k: number) => Number(offs.readBigUInt64LE(k * 8));
  const len = (k: number) => Number(lens.readBigUInt64LE(k * 8));
  const w = x1 - x0;
  const out = new Uint8Array(w * rows);
  const left = x0 - tx * SIZE;
  const CHUNK = 256;
  for (let k = 0; k < rows; k += CHUNK) {
    const end = Math.min(rows, k + CHUNK) - 1;
    const data = await bytes(url, off(k), off(end) + len(end) - off(k));
    for (let y = k; y <= end; y++) {
      const row = inflateSync(data.subarray(off(y) - off(k), off(y) - off(k) + len(y)));
      let v = 0;
      for (let x = 0; x < left + w; x++) {
        v = (v + row[x]) & 255;
        if (x >= left) out[y * w + x - left] = v === 255 ? 0 : v;
      }
    }
  }
  mkdirSync(RAW, { recursive: true });
  writeFileSync(file, out);
  return out;
}

const features = loadFeatures(resolve(ROOT, "data/raw/bacinger/f1-circuits.geojson"));
mkdirSync(OUT, { recursive: true });
for (const id of process.argv.slice(2)) {
  const rc = REAL_CIRCUITS.find((r) => r.id === id);
  if (!rc) throw new Error(`no real circuit ${id}`);
  const track: GameTrack = JSON.parse(readFileSync(resolve(ROOT, `data/tracks/${id}.v1.json`), "utf8"));
  const frame = circuitFrame(features.get(rc.sourceId)!, rc);
  const xs = track.centerline.map((p) => p[0]);
  const ys = track.centerline.map((p) => p[1]);
  const [bx0, by0, bx1, by1] = [Math.min(...xs) - REACH, Math.min(...ys) - REACH, Math.max(...xs) + REACH, Math.max(...ys) + REACH];
  const rim = [[bx0, by0], [bx1, by0], [bx0, by1], [bx1, by1]].map(([x, y]) => frame.toLonLat(x, y));
  const x0 = Math.floor(Math.min(...rim.map((p) => mapX(p[0]))));
  const x1 = Math.ceil(Math.max(...rim.map((p) => mapX(p[0]))));
  const y0 = Math.floor(Math.min(...rim.map((p) => mapY(p[1]))));
  const y1 = Math.ceil(Math.max(...rim.map((p) => mapY(p[1]))));
  const v = await window(id, x0, y0, x1, y1);
  const height = (x: number, y: number) => {
    const [lon, lat] = frame.toLonLat(x, y);
    return v[Math.floor(mapY(lat) - y0) * (x1 - x0) + Math.floor(mapX(lon) - x0)] ?? 0;
  };
  const trees = crowns(height, [bx0, by0, bx1, by1], track.centerline as [number, number][], REACH);
  const out = new Int16Array(trees.length * 3);
  trees.forEach((t, k) => out.set([Math.round(t[0] * 10), Math.round(t[1] * 10), Math.round(t[2] * 10)], k * 3));
  writeFileSync(resolve(OUT, `${id}.bin`), Buffer.from(out.buffer));
  console.log(`${id}: ${x1 - x0} x ${y1 - y0} pixels, ${trees.length} trees (${trees.filter((t) => t[3] < 120).length} within 120 m), ${(out.byteLength / 1024).toFixed(0)} kB`);
}
