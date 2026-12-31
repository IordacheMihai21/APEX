/**
 * What the ground round a circuit looks like from above: dry grass, lawns, car parks, roads, tracks, sand. One picture
 * per circuit, 1.6 m a pixel over the same box as its height grid (apps/web/src/game/circuit3d/<id>.json), north up:
 * apps/web/src/game/ground/<id>.webp, which the 3D lap's ground takes its colour from.
 *
 * From an openly licensed aerial photo where there is one (docs/DATA_SOURCES.md), some of them with their colours from a
 * Sentinel-2 picture of the race's season (Spa's was taken in winter, Zandvoort's is nearly grey); else a Sentinel-2 picture (10 m a
 * pixel: the fields' and the woods' colours) with OpenStreetMap's roads, paths and water drawn sharp over it; Yas
 * Marina and Las Vegas from OpenStreetMap alone. Monaco has none: its ground is the masonry and the gardens the game lays.
 * What it fetches is kept in data/raw/.
 *
 * Usage: npx tsx tools/track-builder/src/build-ground.ts <id...>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GameTrack, Vec2 } from "@apex/engine";
import sharp from "sharp";
import { joinChains, seaFromCoast } from "./coast";
import { TILES, getPicture } from "./photoTiles";
import { circuitFrame, loadFeatures } from "./import-geojson";
import { REAL_CIRCUITS } from "./real-circuits";

const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = resolve(ROOT, "apps/web/src/game/ground");
const MPP = 1.6;
const AGENT = { "user-agent": "track-builder/1.0" };

type Frame = ReturnType<typeof circuitFrame>;
interface Box { x0: number; y0: number; x1: number; y1: number; w: number; h: number }

/** web map tiles (256 px, zoom `z`) of a photo; `grade` brings its haze back to the ground's own colours */
type Grade = { saturation: number; contrast: number; brightness: number };
const PLAIN: Grade = { saturation: 1, contrast: 1, brightness: 1 };
const PHOTOS: Record<string, { z: number } & Grade> = {
  austin: { z: 16, saturation: 1.3, contrast: 1.35, brightness: 0.9 },
  barcelona: { z: 16, ...PLAIN },
  imola: { z: 16, ...PLAIN },
  spa: { z: 16, ...PLAIN },
  "red-bull-ring": { z: 16, ...PLAIN },
  zandvoort: { z: 16, ...PLAIN },
  interlagos: { z: 17, saturation: 1, contrast: 1, brightness: 1 },
};
/** a cloudless Sentinel-2 scene (Microsoft Planetary Computer) in the season of the race: the colours, with the photo's detail where there is a photo */
const SCENES: Record<string, { item: string } & Grade> = {
  silverstone: { item: "S2C_MSIL2A_20260525T110621_R137_T30UXC_20260525T144513", saturation: 1.15, contrast: 1, brightness: 1.12 },
  suzuka: { item: "S2A_MSIL2A_20240504T013651_R117_T53SPU_20240504T055003", saturation: 1.1, contrast: 1, brightness: 1.05 },
  hungaroring: { item: "S2A_MSIL2A_20250813T094041_R036_T34TCT_20250813T121913", saturation: 1.05, contrast: 1, brightness: 1.05 },
  monza: { item: "S2C_MSIL2A_20260927T101801_R065_T32TNR_20260927T153810", saturation: 1.2, contrast: 1, brightness: 1.2 },
  spa: { item: "S2A_MSIL2A_20240824T104021_R008_T31UGR_20240824T164750", saturation: 0.95, contrast: 1, brightness: 1.2 },
  zandvoort: { item: "S2A_MSIL2A_20240807T105031_R051_T31UEU_20240807T165407", saturation: 1.05, contrast: 1, brightness: 1.2 },
  "red-bull-ring": { item: "S2B_MSIL2A_20250613T100029_R122_T33TVN_20250613T135823", saturation: 1, contrast: 1, brightness: 1.15 },
  imola: { item: "S2B_MSIL2A_20260502T101019_R022_T32TQQ_20260502T140118", saturation: 1.05, contrast: 1, brightness: 1.05 },
  barcelona: { item: "S2B_MSIL2A_20260620T103619_R008_T31TDG_20260620T143623", saturation: 1.05, contrast: 1, brightness: 0.88 },
};
const graded = (img: sharp.Sharp, { saturation, contrast, brightness }: Grade) => img.modulate({ saturation }).linear(contrast * brightness, 118 * brightness * (1 - contrast));

/** The paint beside the lap, blurred at this scale, showed as red and blue stains round the game's own sharp paint: it takes the colour of the ground beside it. */
function unpainted(data: Buffer, b: Box, lap: Vec2[]) {
  const reach = 50 / MPP;
  const near = new Uint8Array(b.w * b.h);
  for (const [x, y] of lap) {
    const [cx, cy] = [(x - b.x0) / MPP, (b.y1 - y) / MPP];
    for (let j = Math.max(1, Math.floor(cy - reach)); j < Math.min(b.h - 1, cy + reach); j++)
      for (let i = Math.max(1, Math.floor(cx - reach)); i < Math.min(b.w - 1, cx + reach); i++) if (Math.hypot(i - cx, j - cy) < reach) near[j * b.w + i] = 1;
  }
  const paint = (k: number) => {
    const [r, g, bl] = [data[k * 3], data[k * 3 + 1], data[k * 3 + 2]];
    return r > g * 1.18 || bl > g * 1.08 || (r > 150 && Math.min(r, g) > bl * 1.7);
  };
  const round = [-1, 1, -b.w, b.w, -b.w - 1, -b.w + 1, b.w - 1, b.w + 1];
  const stained = [...near.keys()].filter((k) => near[k] && paint(k));
  let left = new Set(stained.flatMap((k) => [k, ...round.map((d) => k + d)]));
  while (left.size) {
    const next = new Set(left);
    for (const k of left) {
      const from = round.map((d) => k + d).filter((q) => q >= 0 && q < b.w * b.h && !left.has(q));
      if (!from.length) continue;
      for (let c = 0; c < 3; c++) data[k * 3 + c] = from.reduce((a, q) => a + data[q * 3 + c], 0) / from.length;
      next.delete(k);
    }
    left = next;
  }
}

async function fromPhoto(id: string, frame: Frame, b: Box, lap: Vec2[]): Promise<Buffer> {
  const { z } = PHOTOS[id];
  const url = TILES[id];
  const n = 2 ** z;
  const px = (x: number, y: number): [number, number] => {
    const [lon, lat] = frame.toLonLat(x, y);
    return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n];
  };
  const rim = [px(b.x0, b.y0), px(b.x1, b.y0), px(b.x0, b.y1), px(b.x1, b.y1)];
  const [tx0, ty0] = [Math.floor(Math.min(...rim.map((p) => p[0]))), Math.floor(Math.min(...rim.map((p) => p[1])))];
  const [tx1, ty1] = [Math.floor(Math.max(...rim.map((p) => p[0]))), Math.floor(Math.max(...rim.map((p) => p[1])))];
  const dir = resolve(ROOT, `data/raw/ortho/${id}-ground`);
  mkdirSync(dir, { recursive: true });
  const W = (tx1 - tx0 + 1) * 256;
  const src = Buffer.alloc(W * (ty1 - ty0 + 1) * 256 * 3);
  const all: [number, number][] = [];
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) all.push([x, y]);
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let t; (t = all.pop()); ) {
        const file = `${dir}/${z}_${t[0]}_${t[1]}.jpg`;
        if (!existsSync(file)) writeFileSync(file, await getPicture(url(...t, z)));
        const raw = await sharp(file).removeAlpha().toColourspace("srgb").raw().toBuffer();
        for (let k = 0; k < 256; k++) raw.copy(src, (((t[1] - ty0) * 256 + k) * W + (t[0] - tx0) * 256) * 3, k * 768, (k + 1) * 768);
      }
    }),
  );
  const out = Buffer.alloc(b.w * b.h * 3);
  for (let j = 0; j < b.h; j++)
    for (let i = 0; i < b.w; i++) {
      const [u, v] = px(b.x0 + (i + 0.5) * MPP, b.y1 - (j + 0.5) * MPP);
      const [fx, fy] = [Math.max(0, (u - tx0) * 256 - 0.5), Math.max(0, (v - ty0) * 256 - 0.5)];
      const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
      for (let c = 0; c < 3; c++) {
        const s = (x: number, y: number) => src[Math.min(src.length - 3 + c, (Math.min(y, src.length / 3 / W - 1) * W + Math.min(x, W - 1)) * 3 + c)];
        out[(j * b.w + i) * 3 + c] = (s(ix, iy) * (1 - fx + ix) + s(ix + 1, iy) * (fx - ix)) * (1 - fy + iy) + (s(ix, iy + 1) * (1 - fx + ix) + s(ix + 1, iy + 1) * (fx - ix)) * (fy - iy);
      }
    }
  const done = await graded(sharp(out, { raw: { width: b.w, height: b.h, channels: 3 } }), PHOTOS[id]).raw().toBuffer();
  // concrete and tarmac came out as sand: what is bright and nearly grey is taken most of the way there
  for (let k = 0; k < done.length; k += 3) {
    // (Interlagos's turquoise paint: the game lays its own, and the photo's showed again behind the fence; dry grass there)
    if (id === "interlagos" && Math.min(done[k + 1], done[k + 2]) > done[k] * 1.12) done.set([112, 106, 74], k);
    const [r, g, bl] = [done[k], done[k + 1], done[k + 2]];
    const grey = Math.min(1, Math.max(0, (0.36 - (Math.max(r, g, bl) - Math.min(r, g, bl)) / Math.max(r, g, bl, 1)) / 0.12)) * Math.min(1, Math.max(0, (g - 95) / 30)) * 0.65;
    for (let c = 0; c < 3; c++) done[k + c] += ((r + g + bl) / 3 - done[k + c]) * grey;
  }
  if (id === "austin") unpainted(done, b, lap);
  return sharp(done, { raw: { width: b.w, height: b.h, channels: 3 } }).png().toBuffer();
}

/**
 * The Sentinel-2 scene over the box. Its pixels on the lap are half tarmac, half grass, and would lay a grey smear over the
 * verges: they, and what isn't green within 40 m, take the colour of the land beside them, or of the grass there.
 */
async function fromScene(id: string, frame: Frame, b: Box, track: GameTrack): Promise<Buffer> {
  const { item } = SCENES[id];
  const file = resolve(ROOT, `data/raw/ortho/${id}-scene-${item.slice(11, 19)}.png`);
  const c = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => frame.toLonLat(x, y));
  const [w, e] = [Math.min(...c.map((p) => p[0])), Math.max(...c.map((p) => p[0]))];
  const [s, n] = [Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[1]))];
  if (!existsSync(file)) writeFileSync(file, await getPicture(`https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/${[w, s, e, n].join(",")}/${Math.round((b.x1 - b.x0) / 10)}x${Math.round((b.y1 - b.y0) / 10)}.png?collection=sentinel-2-l2a&item=${item}&assets=B04&assets=B03&assets=B02&rescale=1000,4000`));
  const { data, info } = await sharp(file).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const [W, H] = [info.width, info.height];
  // the satellite's numbers follow the light itself, a photo's the eye: its dark woods are lifted
  for (let k = 0; k < data.length; k++) data[k] = 255 * (data[k] / 255) ** 0.68;
  // tarmac and tents come out violet, which nothing on the ground is: grey
  for (let k = 0; k < data.length; k += 3) if (data[k] > data[k + 1] && data[k + 2] > data[k + 1] * 0.97) data.fill((data[k] + data[k + 1] + data[k + 2]) / 3, k, k + 3);
  const known = new Uint8Array(W * H).fill(1);
  const green = (k: number) => (data[k * 3 + 1] - data[k * 3 + 2]) / Math.max(data[k * 3 + 1], 1) > 0.2 && data[k * 3] < data[k * 3 + 1];
  const reach = 4;
  const lawns = new Set<number>();
  for (const [x, y] of track.centerline) {
    const [cx, cy] = [((x - b.x0) / (b.x1 - b.x0)) * W, ((b.y1 - y) / (b.y1 - b.y0)) * H];
    for (let j = Math.max(0, Math.floor(cy - reach)); j < Math.min(H, cy + reach); j++)
      for (let i = Math.max(0, Math.floor(cx - reach)); i < Math.min(W, cx + reach); i++) {
        const [k, d] = [j * W + i, Math.hypot(i + 0.5 - cx, j + 0.5 - cy)];
        // (further out the run-offs and the gravel, which the game lays itself)
        if (d <= 1.5 || (d <= reach && !green(k))) known[k] = 0;
      }
    for (let j = Math.max(0, Math.floor(cy - 25)); j < Math.min(H, cy + 25); j++) for (let i = Math.max(0, Math.floor(cx - 25)); i < Math.min(W, cx + 25); i++) if (green(j * W + i)) lawns.add(j * W + i);
  }
  // the grass of this place: the lighter half of the green within 250 m (the darker half is woods)
  const lit = [...lawns].sort((p, q) => data[q * 3 + 1] - data[p * 3 + 1]).slice(0, Math.ceil(lawns.size / 2));
  const grass = [0, 1, 2].map((c) => lit.reduce((a, k) => a + data[k * 3 + c], 0) / lit.length);
  const beside = known.map((v) => 1 - v);
  for (let more = true; more; ) {
    more = false;
    const was = known.slice();
    for (let k = 0; k < W * H; k++) {
      if (was[k]) continue;
      const near = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1].map((d) => k + d).filter((q) => q >= 0 && q < W * H && was[q]);
      if (!near.length) continue;
      for (let c = 0; c < 3; c++) data[k * 3 + c] = near.reduce((a, q) => a + data[q * 3 + c], 0) / near.length;
      known[k] = 1;
      more = true;
    }
  }
  // beside the road what came out brown is gravel mixed with grass: grass (the grey is the paddock's paving, and stays)
  for (let k = 0; k < W * H; k++) if (beside[k] && !green(k) && data[k * 3] - data[k * 3 + 2] > 0.14 * data[k * 3]) for (let c = 0; c < 3; c++) data[k * 3 + c] = grass[c];
  return graded(sharp(data, { raw: { width: W, height: H, channels: 3 } }).resize(b.w, b.h, { fit: "fill", kernel: "cubic" }), SCENES[id]).png().toBuffer();
}

/** the scene's colours with the photo's detail: how much lighter or darker each of its pixels is than the 10 m round it */
async function sharpened(scene: Buffer, photo: Buffer, b: Box): Promise<Buffer> {
  const light = await sharp(photo).greyscale().raw().toBuffer();
  const round = await sharp(photo).greyscale().blur(5).raw().toBuffer();
  const out = await sharp(scene).removeAlpha().raw().toBuffer();
  for (let k = 0; k < b.w * b.h; k++) {
    // (black: beyond the photo's edge)
    const f = light[k] < 4 ? 1 : Math.min(1.7, Math.max(0.55, light[k] / Math.max(round[k], 12)));
    for (let c = 0; c < 3; c++) out[k * 3 + c] = Math.min(255, out[k * 3 + c] * f);
  }
  return sharp(out, { raw: { width: b.w, height: b.h, channels: 3 } }).png().toBuffer();
}

// ------------------------------------------------------------------ from the map
type Pt = { lat: number; lon: number };
interface El { type: string; id: number; tags?: Record<string, string>; geometry?: Pt[]; members?: { role: string; geometry?: (Pt | null)[] }[] }

async function elements(id: string, frame: Frame, b: Box): Promise<El[]> {
  const file = resolve(ROOT, `data/raw/osm/${id}-ground.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const c = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => frame.toLonLat(x, y));
  const box = `(${Math.min(...c.map((p) => p[1]))},${Math.min(...c.map((p) => p[0]))},${Math.max(...c.map((p) => p[1]))},${Math.max(...c.map((p) => p[0]))})`;
  const q = `[out:json][timeout:120];(${["highway", "aeroway"].map((k) => `way["${k}"]${box};`).join("")}${["landuse", "leisure", "building", "golf"].map((k) => `wr["${k}"]${box};`).join("")}wr["natural"~"^(sand|beach|scrub|wood|grassland|water)$"]${box};way["natural"="coastline"]${box};wr["amenity"="parking"]${box};);out geom;`;
  const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", headers: { ...AGENT, "content-type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(q)}`, signal: AbortSignal.timeout(150_000) });
  if (!r.ok) throw new Error(`Overpass: ${r.status}`);
  const els = ((await r.json()) as { elements: El[] }).elements;
  mkdirSync(resolve(ROOT, "data/raw/osm"), { recursive: true });
  writeFileSync(file, JSON.stringify(els));
  return els;
}

/** the ground's colours on Yas Island: pale concrete round the circuit, irrigated lawns, sand where nothing is built */
const DESERT = { sand: "#c3b08c", paving: "#aca595", path: "#b9ad98", grass: "#4b6331", golf: "#4a6a30", scrub: "#7d7a4e", parking: "#8b8881", service: "#75736f", road: "#565658", race: "#4e4e51", roof: "#d6d0c2", water: "#1d4652", kerb: "#bdb5a4" };
/** Las Vegas is paved from kerb to kerb: concrete and car parks, gravel only on the empty plots; its photo is half towers and their shadows */
const TOWN: typeof DESERT = { ...DESERT, sand: "#989791", paving: "#898b8d", path: "#a3a4a3", scrub: "#8b8670", parking: "#666a6f", service: "#62666b", road: "#53585e", race: "#4b5056" };
const ROAD: Record<string, number> = { motorway: 11, trunk: 11, primary: 10, secondary: 10, tertiary: 8, residential: 7, unclassified: 7, service: 5.5, secondary_link: 6, primary_link: 6 };

async function fromMap(id: string, frame: Frame, b: Box, track: GameTrack): Promise<Buffer> {
  const C = id === "las-vegas" ? TOWN : DESERT;
  const els = await elements(id, frame, b);
  const at = (x: number, y: number) => `${((x - b.x0) / MPP).toFixed(1)} ${((b.y1 - y) / MPP).toFixed(1)}`;
  const line = (g: (Pt | null)[]) => g.filter((p) => p !== null).map((p, i) => `${i ? "L" : "M"}${at(...(frame.toTrack(p.lon, p.lat) as [number, number]))}`).join("");
  const flat = (p: number[]) => p.reduce((s, _, i) => (i % 2 ? s : `${s}${i ? "L" : "M"}${at(p[i], p[i + 1])}`), "") + "Z";
  const track2 = (g: (Pt | null)[]) => g.filter((p) => p !== null).map((p) => frame.toTrack(p.lon, p.lat) as Vec2);
  // a big area's outline comes in pieces: joined into rings before it's filled
  const rings = (e: El) => (e.geometry ? [track2(e.geometry)] : joinChains((e.members ?? []).flatMap((m) => (m.geometry ? [track2(m.geometry)] : []))));
  const area = (test: (t: Record<string, string>) => unknown, fill: string, grow = 0) =>
    els.filter((e) => e.tags && test(e.tags) && !(e.tags.highway && !e.tags.area)).map((e) => `<path d="${rings(e).map((r) => flat(r.flat())).join("")}" fill="${fill}" fill-rule="evenodd"${grow ? ` stroke="${fill}" stroke-width="${(grow * 2) / MPP}" stroke-linejoin="round"` : ""}/>`).join("");
  const way = (test: (t: Record<string, string>) => unknown, width: (t: Record<string, string>) => number, stroke: string) =>
    els.filter((e) => e.type === "way" && e.tags?.highway && !e.tags.tunnel && test(e.tags)).map((e) => `<path d="${line(e.geometry!)}" fill="none" stroke="${stroke}" stroke-width="${(width(e.tags!) / MPP).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
  const sea = seaFromCoast(joinChains(els.filter((e) => e.tags?.natural === "coastline").map((e) => track2(e.geometry!))), [b.x0, b.y0, b.x1, b.y1]);
  const lap = `${track.centerline.map((p, i) => `${i ? "L" : "M"}${at(p[0], p[1])}`).join("")}Z`;
  const wide = (t: Record<string, string>) => ROAD[t.highway];
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${b.w}" height="${b.h}">`;
  if (SCENES[id]) {
    // what is finer than the satellite sees
    const top = `${open}<g opacity="0.85">
      ${way((t) => /^(footway|path|pedestrian|cycleway|steps)$/.test(t.highway), () => 2, C.path)}
      ${way((t) => t.highway === "service", wide, C.service)}${way((t) => ROAD[t.highway] && t.highway !== "service", wide, C.road)}
      ${way((t) => t.highway === "raceway", () => 11, C.race)}${area((t) => t.natural === "water", C.water)}</g></svg>`;
    return sharp(await fromScene(id, frame, b, track)).composite([{ input: Buffer.from(top) }]).png().toBuffer();
  }
  const svg = `${open}<rect width="100%" height="100%" fill="${C.sand}"/>
    <path d="${lap}" fill="${C.paving}" stroke="${C.paving}" stroke-width="${190 / MPP}" stroke-linejoin="round"/>
    ${area((t) => t.building, C.paving, 14)}
    ${area((t) => t.leisure === "golf_course", C.golf)}${area((t) => t.natural === "scrub" || t.natural === "wood", C.scrub)}
    ${area((t) => ["grass", "meadow", "village_green", "recreation_ground", "greenery"].includes(t.landuse) || ["park", "garden", "pitch"].includes(t.leisure), C.grass)}
    ${area((t) => t.natural === "sand" || t.natural === "beach" || t.golf === "bunker", C.sand)}
    ${area((t) => t.amenity === "parking", C.parking)}
    ${way((t) => /^(footway|path|pedestrian|cycleway|steps)$/.test(t.highway), () => 3, C.path)}
    ${way((t) => ROAD[t.highway], (t) => wide(t) + 3, C.kerb)}${way((t) => t.highway === "service", wide, C.service)}${way((t) => ROAD[t.highway] && t.highway !== "service", wide, C.road)}
    ${way((t) => t.highway === "raceway", () => 12, C.race)}
    ${area((t) => t.building, C.roof)}
    ${area((t) => t.natural === "water", C.water)}<path d="${sea.map((r) => flat(r.flat())).join("")}" fill="${C.water}"/></svg>`;
  return sharp(Buffer.from(svg), { limitInputPixels: false }).png().toBuffer();
}

const features = loadFeatures(resolve(ROOT, "data/raw/bacinger/f1-circuits.geojson"));
mkdirSync(OUT, { recursive: true });
for (const id of process.argv.slice(2)) {
  const rc = REAL_CIRCUITS.find((r) => r.id === id);
  if (!rc) throw new Error(`no real circuit ${id}`);
  const track: GameTrack = JSON.parse(readFileSync(resolve(ROOT, `data/tracks/${id}.v1.json`), "utf8"));
  const g = JSON.parse(readFileSync(resolve(ROOT, `apps/web/src/game/circuit3d/${id}.json`), "utf8")) as { x0: number; y0: number; step: number; nx: number; ny: number };
  const [x1, y1] = [g.x0 + (g.nx - 1) * g.step, g.y0 + (g.ny - 1) * g.step];
  const b: Box = { x0: g.x0, y0: g.y0, x1, y1, w: Math.round((x1 - g.x0) / MPP), h: Math.round((y1 - g.y0) / MPP) };
  const frame = circuitFrame(features.get(rc.sourceId)!, rc);
  const picture = PHOTOS[id] && SCENES[id] ? await sharpened(await fromScene(id, frame, b, track), await fromPhoto(id, frame, b, track.centerline as Vec2[]), b) : PHOTOS[id] ? await fromPhoto(id, frame, b, track.centerline as Vec2[]) : await fromMap(id, frame, b, track);
  const info = await sharp(picture).webp({ quality: 62 }).toFile(resolve(OUT, `${id}.webp`));
  console.log(`${id}: ${b.w} x ${b.h}, ${PHOTOS[id] ? (SCENES[id] ? "photo and satellite" : "photo") : SCENES[id] ? "satellite and map" : "map"}, ${(info.size / 1024).toFixed(0)} kB`);
}
