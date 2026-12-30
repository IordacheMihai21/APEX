/**
 * What lies beside a circuit's road, read from open aerial photos (docs/DATA_SOURCES.md): the paint, how far out the tarmac
 * and the gravel reach, and where the fence stands. Writes apps/web/src/game/runoff/<id>.bin: the left side then the
 * right, ROWS rows PITCH apart outwards, FINE columns to a centre-line point (runoffSurface.ts), packed as pairs of kind
 * and run length. The photos stay in data/raw/ortho/. PEEK=<folder> also draws photo and result one under the other.
 *
 * Usage: npx tsx tools/track-builder/src/build-runoff.ts <id>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GameTrack } from "@apex/engine";
import sharp from "sharp";
import { FINE, INSIDE, KIND, PITCH, ROWS, SURFACES, bluePatches, wholeBeds, kindOf, plainKind, runoffSurface } from "./runoffSurface";
import { TILES, getPicture } from "./photoTiles";
import { PITCH as FINE_PITCH, ROWS as PAINT_ROWS, pack } from "./runoffPaint";
import { circuitFrame, loadFeatures } from "./import-geojson";
import { REAL_CIRCUITS } from "./real-circuits";

const ROOT = resolve(import.meta.dirname, "../../..");
const API = "https://planetarycomputer.microsoft.com/api/data/v1/item/bbox";
/** open photos on Planetary Computer: the scene, and how many metres a pixel; the other circuits' come as tiles (photoTiles.ts) */
const PHOTOS: Record<string, { query: string; mpp: number }> = {
  austin: { query: "collection=naip&item=tx_m_3009751_se_14_060_20240821&assets=image&asset_bidx=image%7C1,2,3", mpp: 0.5 },
  "yas-marina": { query: "collection=sentinel-2-l2a&item=S2A_MSIL2A_20261108T070311_R063_T40RBN_20261108T104208&assets=B04&assets=B03&assets=B02&rescale=0,5000", mpp: 10 },
};

const id = process.argv[2];
const rc = REAL_CIRCUITS.find((r) => r.id === id)!;
const t = JSON.parse(readFileSync(resolve(ROOT, `data/tracks/${id}.v1.json`), "utf8")) as GameTrack;
const frame = circuitFrame(loadFeatures(resolve(ROOT, "data/raw/bacinger/f1-circuits.geojson")).get(rc.sourceId)!, rc);
const P = PHOTOS[id];
const Z = 18;
/** the photo's colour at a point */
type Look = (lon: number, lat: number, c: number) => number;
async function fromScene(): Promise<Look> {
  const ll = t.centerline.map(([x, y]) => frame.toLonLat(x, y));
  const pad = 0.0009;
  const [lo0, lo1, la0, la1] = [Math.min(...ll.map((p) => p[0])) - pad, Math.max(...ll.map((p) => p[0])) + pad, Math.min(...ll.map((p) => p[1])) - pad, Math.max(...ll.map((p) => p[1])) + pad];
  const kx = 111320 * Math.cos((la0 * Math.PI) / 180), ky = 110860;
  const [W, H] = [Math.round(((lo1 - lo0) * kx) / P.mpp), Math.round(((la1 - la0) * ky) / P.mpp)];
  const [cols, rowsN] = [Math.ceil(W / 1400), Math.ceil(H / 1400)];
  const dir = resolve(ROOT, `data/raw/ortho/${id}-runoff`);
  mkdirSync(dir, { recursive: true });
  const photo = Buffer.alloc(W * H * 3);
  await Promise.all(Array.from({ length: cols * rowsN }, async (_, q) => {
    const [c, r] = [q % cols, Math.floor(q / cols)];
    const [x0, x1, y0, y1] = [Math.round((W * c) / cols), Math.round((W * (c + 1)) / cols), Math.round((H * r) / rowsN), Math.round((H * (r + 1)) / rowsN)];
    const file = `${dir}/${W}x${H}-${c}-${r}.png`;
    if (!existsSync(file)) {
      const bb = [lo0 + ((lo1 - lo0) * x0) / W, la1 - ((la1 - la0) * y1) / H, lo0 + ((lo1 - lo0) * x1) / W, la1 - ((la1 - la0) * y0) / H];
      const res = await fetch(`${API}/${bb.join(",")}/${x1 - x0}x${y1 - y0}.png?${P.query}`, { headers: { "user-agent": "track-builder/1.0" } });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    const raw = await sharp(file).removeAlpha().raw().toBuffer();
    for (let y = y0; y < y1; y++) raw.copy(photo, (y * W + x0) * 3, (y - y0) * (x1 - x0) * 3, (y - y0 + 1) * (x1 - x0) * 3);
  }));
  return (lon, lat, c) => {
    const [u, v] = [((lon - lo0) / (lo1 - lo0)) * W - 0.5, ((la1 - lat) / (la1 - la0)) * H - 0.5];
    const [x, y] = [Math.floor(u), Math.floor(v)];
    const s = (p: number, q: number) => photo[(Math.min(H - 1, Math.max(0, q)) * W + Math.min(W - 1, Math.max(0, p))) * 3 + c];
    return (s(x, y) * (1 - u + x) + s(x + 1, y) * (u - x)) * (1 - v + y) + (s(x, y + 1) * (1 - u + x) + s(x + 1, y + 1) * (u - x)) * (v - y);
  };
}
/** where a point lies on zoom Z's map, in pixels (about 0.4 m) */
const pixel = (lon: number, lat: number) => [((lon + 180) / 360) * 256 * 2 ** Z, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 256 * 2 ** Z];
async function fromTiles(): Promise<Look> {
  const dir = resolve(ROOT, `data/raw/ortho/${id}-runoff`);
  mkdirSync(dir, { recursive: true });
  const want = new Set<string>();
  for (const [x, y] of t.centerline) for (let a = -84; a <= 84; a += 28) for (let b = -84; b <= 84; b += 28) want.add(pixel(...frame.toLonLat(x + a, y + b)).map((v) => Math.floor(v / 256)).join("_"));
  const tiles = new Map<string, Buffer>();
  const todo = [...want];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let q = todo.pop(); q; q = todo.pop()) {
      const file = `${dir}/${Z}_${q}.jpg`;
      const [x, y] = q.split("_").map(Number);
      if (!existsSync(file)) writeFileSync(file, await getPicture(TILES[id](x, y, Z)));
      tiles.set(q, await sharp(file).removeAlpha().toColourspace("srgb").raw().toBuffer());
    }
  }));
  return (lon, lat, c) => {
    const [u, v] = pixel(lon, lat).map(Math.floor);
    return tiles.get(`${Math.floor(u / 256)}_${Math.floor(v / 256)}`)![((v % 256) * 256 + (u % 256)) * 3 + c];
  };
}
const look = P ? await fromScene() : await fromTiles();
const n = t.centerline.length, rows = INSIDE + ROWS;
const unroll = (side: 0 | 1) => {
  const [A, B] = side ? [t.rightBoundary, t.leftBoundary] : [t.leftBoundary, t.rightBoundary];
  const out = Buffer.alloc(n * FINE * rows * 3);
  for (let i = 0; i < n * FINE; i++) {
    const [a, f] = [Math.floor(i / FINE), (i % FINE) / FINE], j = (a + 1) % n;
    const m = (Q: readonly (readonly number[])[], c: number) => Q[a][c] + (Q[j][c] - Q[a][c]) * f;
    const [ax, ay, bx, by] = [m(A, 0), m(A, 1), m(B, 0), m(B, 1)], w = Math.hypot(ax - bx, ay - by);
    for (let k = 0; k < rows; k++) {
      const d = (k - INSIDE) * PITCH;
      const [lon, lat] = frame.toLonLat(ax + ((ax - bx) / w) * d, ay + ((ay - by) / w) * d);
      for (let c = 0; c < 3; c++) out[(k * n * FINE + i) * 3 + c] = look(lon, lat, c);
    }
  }
  return out;
};
const W3 = n * FINE;
// (Copernicus's pixels are 10 m: only the blue is told apart there)
const read = SURFACES[id] ? (r: number, g: number, b: number) => plainKind(r, g, b, SURFACES[id]) : id === "austin" ? kindOf : (r: number, g: number, b: number) => (b > r + 6 && b > g + 1 && r < 165 ? KIND.blue : 0);
/** lettering and logos, which are the circuit's own: columns a to b of that side, over tarmac */
const LETTERS: Record<string, { side: 0 | 1; a: number; b: number }> = { austin: { side: 0, a: 655, b: 840 } };
/** link roads as pale as gravel (Barcelona's from the straight to turn 5, at both ends, and the path by the pit exit), as shares of the lap */
const ROADS: Record<string, { side: 0 | 1; a: number; b: number }[]> = { barcelona: [{ side: 1, a: 0.06, b: 0.132 }, { side: 1, a: 0.474, b: 0.496 }] };
/** the paint read closer up by build-paint.ts, laid over what was read here */
function painted(cells: Uint8Array, side: 0 | 1) {
  const file = resolve(ROOT, `apps/web/src/game/paint/${id}.bin`);
  if (!existsSync(file)) return;
  const runs = readFileSync(file);
  const paint: number[] = [];
  for (let q = 0; q < runs.length; q += 2) for (let c = 0; c < runs[q + 1]; c++) paint.push(runs[q]);
  const per = PITCH / FINE_PITCH;
  for (let i = 0; i < W3; i++) {
    let far = -1;
    for (let k = 0; k * per < PAINT_ROWS; k++) {
      const c = paint[(side * PAINT_ROWS + k * per) * n + Math.floor(i / FINE)];
      if (c) [cells[k * W3 + i], far] = [c, k];
    }
    for (let k = 0; k < far; k++) if (!cells[k * W3 + i] || cells[k * W3 + i] === KIND.fence) cells[k * W3 + i] = KIND.tarmac;
  }
}
const done = ([0, 1] as const).map((side) => {
  const rgb = unroll(side);
  const kinds = new Uint8Array(W3 * rows);
  for (let p = 0; p < kinds.length; p++) kinds[p] = read(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);
  for (const r of ROADS[id] ?? [])
    if (r.side === side) for (let k = 0; k < INSIDE + ROWS; k++) for (let i = Math.round(r.a * W3); i < r.b * W3; i++) if (kinds[k * W3 + i] === KIND.gravel) kinds[k * W3 + i] = KIND.tarmac;
  if (SURFACES[id]) wholeBeds(kinds, W3);
  const z = LETTERS[id];
  if (z?.side === side) for (let k = INSIDE + 5; k < INSIDE + 35; k++) for (let i = z.a; i < z.b; i++) if (kinds[k * W3 + i] !== KIND.gravel) kinds[k * W3 + i] = KIND.tarmac;
  const cells = id === "yas-marina" ? bluePatches(kinds, W3) : runoffSurface(kinds, W3, SURFACES[id] ? 10 : undefined);
  if (SURFACES[id]) painted(cells, side);
  return { rgb, cells };
});
const out = resolve(ROOT, "apps/web/src/game/runoff");
mkdirSync(out, { recursive: true });
const bin = pack(Uint8Array.from([...done[0].cells, ...done[1].cells]));
writeFileSync(resolve(out, `${id}.bin`), bin);
console.log(`${id}: ${(bin.length / 1024).toFixed(1)} kB`);
const S = process.env.PEEK;
if (S) for (const side of [0, 1] as const) {
  const COL = [[90, 110, 60], [40, 180, 140], [220, 60, 60], [230, 200, 30], [255, 255, 255], [40, 70, 170], [150, 150, 150], [70, 70, 75], [215, 195, 150], [255, 0, 255]];
  const { cells, rgb } = done[side];
  const u = Buffer.alloc(W3 * ROWS * 3);
  for (let p = 0; p < cells.length; p++) u.set(COL[cells[p]], p * 3);
  const parts = 4, w = Math.floor(W3 / parts);
  const cut = (b: Buffer, h: number, q: number) => sharp(b, { raw: { width: W3, height: h, channels: 3 } }).extract({ left: q * w, top: h - ROWS, width: w, height: ROWS }).resize(2000, 135, { fit: "fill", kernel: "nearest" }).png().toBuffer();
  const strips = await Promise.all(Array.from({ length: parts * 2 }, (_, q) => (q % 2 ? cut(u, ROWS, q >> 1) : cut(Buffer.from(rgb), rows, q >> 1))));
  await sharp({ create: { width: 2000, height: parts * 280, channels: 3, background: "#f0f" } }).composite(strips.map((input, q) => ({ input, left: 0, top: q * 138 + (q >> 1) * 4 }))).png().toFile(`${S}/${id}-${side}.png`);
}
