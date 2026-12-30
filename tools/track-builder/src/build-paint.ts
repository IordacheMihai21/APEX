/**
 * The paint beside a circuit (green, red, yellow and white run-off), read from official open aerial photos
 * (docs/DATA_SOURCES.md). Writes apps/web/src/game/paint/<id>.bin: the left side then the right, ROWS rows 0.25 m apart
 * outwards from the road's edge, one column per centre-line point, packed as pairs of paint number and run length. The
 * photos themselves stay in data/raw/ortho/.
 *
 * Usage: npx tsx tools/track-builder/src/build-paint.ts <id...>
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GameTrack } from "@apex/engine";
import { circuitFrame, loadFeatures } from "./import-geojson";
import { REAL_CIRCUITS } from "./real-circuits";
import { INSIDE, PITCH, ROWS, type Paint, pack, runoffPaint } from "./runoffPaint";

const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = resolve(ROOT, "apps/web/src/game/paint");
const E = 20037508.342789244;
/** squares of zoom 18, 512 pixels each: about 0.2 m a pixel on the ground */
const SQUARE = (2 * E) / 2 ** 18;
const wms = (base: string, layer: string) => (u: number, v: number) =>
  `${base}service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&crs=EPSG:3857&bbox=${[u * SQUARE - E, E - (v + 1) * SQUARE, (u + 1) * SQUARE - E, E - v * SQUARE].join(",")}&width=512&height=512&format=image/jpeg`;

/** each circuit's photo, the paint it has, and stretches to clear beyond `from` metres (centre-line points): covers laid over the gravel that day, and what only looks like paint */
const CIRCUITS: Record<string, { photo: (u: number, v: number) => string; paints: Paint[]; fade?: number; clear?: { side: 0 | 1; a: number; b: number; from: number }[] }> = {
  barcelona: { photo: wms("https://www.ign.es/wms-inspire/pnoa-ma?", "OI.OrthoimageCoverage"), paints: ["green", "red"] },
  spa: { photo: wms("https://geoservices.wallonie.be/arcgis/services/IMAGERIE/ORTHO_LAST/MapServer/WMSServer?", "0"), paints: ["green", "red", "yellow", "white"], fade: 0.42, clear: [
    // (its grass is as blue as the paint in places; and the kerbs' red blocks on the Bruxelles run)
    { side: 0, a: 255, b: 370, from: 0 }, { side: 1, a: 0, b: 45, from: 0 }, { side: 1, a: 1910, b: 1980, from: 1 }, { side: 0, a: 2255, b: 2450, from: 0 }, { side: 1, a: 2725, b: 2802, from: 0 }, { side: 0, a: 1840, b: 1915, from: 0 }, { side: 0, a: 1110, b: 1130, from: 0 },
  ] },
  imola: { photo: wms("https://servizigis.regione.emilia-romagna.it/wms/rer2022_rgb?", "RER2022_RGB"), paints: ["green"], clear: [{ side: 1, a: 925, b: 990, from: 2 }] },
  "red-bull-ring": { photo: (u, v) => `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/19/${v}/${u}.jpeg`, paints: ["green", "red", "white"], fade: 0.5 },
};

async function get(url: string): Promise<Buffer> {
  for (let n = 0; ; n++) {
    const r = await fetch(url, { headers: { "user-agent": "track-builder/1.0" } });
    const body = Buffer.from(await r.arrayBuffer());
    if (body[0] === 0xff && body[1] === 0xd8) return body;
    if (n === 3) throw new Error(`${url}: ${r.status} ${body.toString("latin1", 0, 200)}`);
    await new Promise((ok) => setTimeout(ok, 1500 * (n + 1)));
  }
}

const feats = loadFeatures(resolve(ROOT, "data/raw/bacinger/f1-circuits.geojson"));
for (const id of process.argv.slice(2)) {
  const src = CIRCUITS[id];
  const rc = REAL_CIRCUITS.find((r) => r.id === id);
  if (!src || !rc) throw new Error(`no photo for ${id}`);
  const t = JSON.parse(readFileSync(resolve(ROOT, `data/tracks/${id}.v1.json`), "utf8")) as GameTrack;
  const frame = circuitFrame(feats.get(rc.sourceId)!, rc);
  const dir = resolve(ROOT, `data/raw/ortho/${id}`);
  mkdirSync(dir, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  // basemap.at serves plain tiles, 256 pixels each: a square is one of zoom 19's quarters
  const tiles = id === "red-bull-ring" ? 2 : 1;
  const at = (x: number, y: number): [number, number] => {
    const [lon, lat] = frame.toLonLat(x, y);
    return [(((lon * E) / 180 + E) / SQUARE) * tiles, ((E - (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * E) / Math.PI) / SQUARE) * tiles];
  };
  const px = 512 / tiles;
  const n = t.centerline.length;
  const rows = INSIDE / PITCH + ROWS;
  // five lines across for every centre-line point, averaged
  const LINES = 5;
  const spots = [t.leftBoundary, t.rightBoundary].map((A, s) => {
    const B = s ? t.leftBoundary : t.rightBoundary;
    const all: [number, number][] = [];
    for (let k = 0; k < rows; k++)
      for (let i = 0; i < n; i++)
        for (let l = 0; l < LINES; l++) {
          const f = (l - 2) / LINES;
          const j = (i + (f < 0 ? n - 1 : 1)) % n;
          const mix = (P: number[][], c: number) => P[i][c] + (P[j][c] - P[i][c]) * Math.abs(f);
          const [ax, ay, bx, by] = [mix(A, 0), mix(A, 1), mix(B, 0), mix(B, 1)];
          const w = Math.hypot(ax - bx, ay - by) || 1;
          const d = k * PITCH - INSIDE;
          all.push(at(ax + ((ax - bx) / w) * d, ay + ((ay - by) / w) * d));
        }
    return all;
  });
  const need = [...new Set(spots.flat().map(([u, v]) => `${Math.floor(u)}_${Math.floor(v)}`))];
  const left = [...need];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let k; (k = left.pop()); ) {
        const file = `${dir}/${k}.jpg`;
        if (!existsSync(file)) writeFileSync(file, await get(src.photo(...(k.split("_").map(Number) as [number, number]))));
      }
    }),
  );
  const pictures = new Map(need.map((k) => [k, execFileSync("ffmpeg", ["-v", "error", "-i", `${dir}/${k}.jpg`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e7 })]));
  const both = spots.map((all, s) => {
    const rgb = new Uint8Array(n * rows * 3);
    for (let p = 0; p < n * rows; p++) {
      const sum = [0, 0, 0];
      for (let l = 0; l < LINES; l++) {
        const [u, v] = all[p * LINES + l];
        const [a, b] = [Math.floor(u), Math.floor(v)];
        const o = (Math.floor((v - b) * px) * px + Math.floor((u - a) * px)) * 3;
        const picture = pictures.get(`${a}_${b}`)!;
        for (let c = 0; c < 3; c++) sum[c] += picture[o + c];
      }
      for (let c = 0; c < 3; c++) rgb[p * 3 + c] = sum[c] / LINES;
    }
    const m = runoffPaint(rgb, n, src.paints, src.fade);
    for (const z of src.clear ?? []) if (z.side === s) for (let k = Math.ceil(z.from / PITCH); k < ROWS; k++) m.fill(0, k * n + z.a, k * n + z.b);
    return m;
  });
  const bin = pack(Uint8Array.from([...both[0], ...both[1]]));
  writeFileSync(resolve(OUT, `${id}.bin`), bin);
  console.log(`${id}: ${need.length} pictures, ${both.map((m) => m.filter(Boolean).length).join(" + ")} painted cells, ${(bin.length / 1024).toFixed(1)} kB`);
}
