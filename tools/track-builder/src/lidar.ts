/**
 * Bare-earth heights measured by laser from the air, where a country publishes them: dunes, cuttings and banked corners
 * to within a few centimetres, instead of the satellites' blurred treetops (./elevation.ts). Downloads are kept in
 * data/raw/terrain/. Sources and licences: docs/DATA_SOURCES.md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { elevation } from "./elevation";

type Box = [west: number, south: number, east: number, north: number];
const AHN = "https://service.pdok.nl/rws/ahn/wcs/v1_0?service=WCS&version=2.0.1&request=GetCoverage&coverageId=dtm_05m&format=image/tiff";
const CRS = "http://www.opengis.net/def/crs/EPSG/0/4326";
/** a GeoTIFF of heights over a lon/lat box, w x h pixels */
const netherlands = (b: Box, w: number, h: number) => `${AHN}&subsettingcrs=${CRS}&outputcrs=${CRS}&subset=x(${b[0]},${b[2]})&subset=y(${b[1]},${b[3]})&scalesize=x(${w}),y(${h})`;
const usa = (b: Box, w: number, h: number) =>
  `https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=${b}&bboxSR=4326&imageSR=4326&size=${w},${h}&adjustAspectRatio=false&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&compression=None&f=image`;

const uk = (b: Box, w: number, h: number) =>
  `https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m&format=image/tiff&subsettingcrs=${CRS}&outputcrs=${CRS}&subset=Long(${b[0]},${b[2]})&subset=Lat(${b[1]},${b[3]})&scalesize=E(${w}),N(${h})`;
const spain = (b: Box) => `https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage&coverageId=Elevacion4258_5&format=image/tiff&subset=lat(${b[1]},${b[3]})&subset=long(${b[0]},${b[2]})`;
const italy = (b: Box) =>
  `http://tinitaly.pi.ingv.it/TINItaly_1_1/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=TINItaly_1_1__tinitaly_dem&format=image/tiff&subsettingcrs=${CRS}&outputcrs=${CRS}&subset=Long(${b[0]},${b[2]})&subset=Lat(${b[1]},${b[3]})`;

/** fine: points a metre or two apart, enough to show how a road leans; the others (5 to 10 m) give the lie of the land */
const SOURCES: Record<string, { url: (b: Box, w: number, h: number) => string; fine: boolean }> = {
  zandvoort: { url: netherlands, fine: true },
  austin: { url: usa, fine: true },
  "las-vegas": { url: usa, fine: true },
  silverstone: { url: uk, fine: true },
  barcelona: { url: spain, fine: false },
  monza: { url: italy, fine: false },
  imola: { url: italy, fine: false },
};
/** the general height map (./elevation.ts) is already bare earth there: Austria's own laser survey, at 10 m */
const GOOD_TILES = ["red-bull-ring"];

const DIR = resolve(import.meta.dirname, "../../../data/raw/terrain");
const bad = (z: number) => !(z > -500 && z < 9000);
/** each unknown height takes the mean of its known neighbours, rim by rim */
function fillHoles(v: Float32Array, w: number): void {
  let holes: number[] = [];
  v.forEach((z, k) => bad(z) && holes.push(k));
  if (holes.length > v.length * 0.7) throw new Error(`${holes.length} of ${v.length} heights missing`);
  while (holes.length) {
    const fill: [number, number][] = [];
    const left: number[] = [];
    for (const k of holes) {
      const x = k % w;
      const near = [x > 0 ? v[k - 1] : NaN, x < w - 1 ? v[k + 1] : NaN, v[k - w] ?? NaN, v[k + w] ?? NaN].filter((z) => !bad(z));
      if (near.length) fill.push([k, near.reduce((a, b) => a + b, 0) / near.length]);
      else left.push(k);
    }
    for (const [k, z] of fill) v[k] = z;
    holes = left;
  }
}
function between(v: Float32Array, w: number, x: number, y: number): number {
  const fx = Math.min(w - 1.001, Math.max(0, x));
  const fy = Math.min(v.length / w - 1.001, Math.max(0, y));
  const [i, j] = [Math.floor(fx), Math.floor(fy)];
  const [a, b] = [fx - i, fy - j];
  return (v[j * w + i] * (1 - a) + v[j * w + i + 1] * a) * (1 - b) + (v[(j + 1) * w + i] * (1 - a) + v[(j + 1) * w + i + 1] * a) * b;
}

/** The first band of a TIFF as the height services send it: strips or tiles, plain or deflated, 32-bit float or whole metres. */
export function readTiff(f: Buffer): { w: number; h: number; v: Float32Array } {
  const le = f.toString("latin1", 0, 2) === "II";
  const u16 = (o: number) => (le ? f.readUInt16LE(o) : f.readUInt16BE(o));
  const u32 = (o: number) => (le ? f.readUInt32LE(o) : f.readUInt32BE(o));
  if (u16(2) !== 42) throw new Error(`not a TIFF: ${f.toString("latin1", 0, 200)}`);
  const tags = new Map<number, number[]>();
  const at = u32(4);
  for (let k = 0; k < u16(at); k++) {
    const e = at + 2 + k * 12;
    const [type, n] = [u16(e + 2), u32(e + 4)];
    const size = type === 3 ? 2 : type === 4 ? 4 : 0;
    if (!size) continue;
    const from = size * n <= 4 ? e + 8 : u32(e + 8);
    tags.set(u16(e), Array.from({ length: n }, (_, i) => (size === 2 ? u16(from + i * 2) : u32(from + i * 4))));
  }
  const tag = (id: number, or: number) => tags.get(id)?.[0] ?? or;
  const [w, h] = [tag(256, 0), tag(257, 0)];
  const whole = tag(258, 0) === 16;
  if (!(whole || (tag(258, 0) === 32 && tag(339, 1) === 3)) || tag(277, 1) !== 1 || ![1, 8, 32946].includes(tag(259, 1)) || ![1, 3].includes(tag(317, 1))) throw new Error(`unexpected kind of TIFF: ${[258, 339, 277, 259, 317].map((t) => tag(t, 1))}`);
  const tiled = tags.has(322);
  const [bw, bh] = tiled ? [tag(322, 0), tag(323, 0)] : [w, tag(278, h)];
  const [offs, lens] = tiled ? [tags.get(324)!, tags.get(325)!] : [tags.get(273)!, tags.get(279)!];
  const v = new Float32Array(w * h);
  const across = Math.ceil(w / bw);
  offs.forEach((o, k) => {
    const raw = f.subarray(o, o + lens[k]);
    const d = tag(259, 1) === 1 ? raw : inflateSync(raw);
    // the floating point predictor: each row's bytes as differences, all the first bytes, then all the second, ...
    const split = tag(317, 1) === 3;
    const row = bw * (whole ? 2 : 4);
    if (split) for (let q = 0; q < d.length; q++) if (q % row) d[q] = (d[q] + d[q - 1]) & 255;
    const word = Buffer.alloc(4);
    const read = (x: number, y: number) => {
      const o = y * row;
      if (whole) return le ? d.readInt16LE(o + x * 2) : d.readInt16BE(o + x * 2);
      if (!split) return le ? d.readFloatLE(o + x * 4) : d.readFloatBE(o + x * 4);
      for (let b = 0; b < 4; b++) word[b] = d[o + b * bw + x];
      return word.readFloatBE(0);
    };
    const [x0, y0] = [(k % across) * bw, Math.floor(k / across) * bh];
    for (let y = 0; y < bh && y0 + y < h; y++)
      for (let x = 0; x < bw && x0 + x < w; x++) v[(y0 + y) * w + x0 + x] = read(x, y);
  });
  return { w, h, v };
}

/**
 * The measured height at a lon/lat inside the box (buildings and water filled in from round them), or null where none
 * is published.
 */
export async function lidar(id: string, box: Box): Promise<{ at: (lon: number, lat: number) => number | Promise<number>; fine: boolean } | null> {
  if (GOOD_TILES.includes(id)) return { at: elevation, fine: false };
  mkdirSync(DIR, { recursive: true });
  const source = SOURCES[id];
  if (!source) return null;
  const mPerLon = 111320 * Math.cos((box[1] * Math.PI) / 180);
  // about 1.5 m a pixel, the largest one request may ask for being 2400
  const [W, H] = [Math.min(2400, Math.ceil(((box[2] - box[0]) * mPerLon) / 1.5)), Math.min(2400, Math.ceil(((box[3] - box[1]) * 111195) / 1.5))];
  const file = resolve(DIR, `lidar-${id}-${box.map((v) => v.toFixed(4)).join("_")}.tif`);
  if (!existsSync(file)) {
    const r = await fetch(source.url(box, W, H));
    const body = Buffer.from(await r.arrayBuffer());
    if (!r.ok) throw new Error(`${id}: heights ${r.status} ${body.toString("latin1", 0, 300)}`);
    readTiff(body);
    writeFileSync(file, body);
  }
  const { w, h, v } = readTiff(readFileSync(file));
  fillHoles(v, w);
  return { at: (lon, lat) => between(v, w, ((lon - box[0]) / (box[2] - box[0])) * w - 0.5, ((box[3] - lat) / (box[3] - box[1])) * h - 0.5), fine: source.fine };
}
