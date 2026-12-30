/**
 * Austin's painted run-offs: the red outside turn 1, the stars and stripes after it and outside turns 16 to 18. Read off the photo at half a
 * metre their edges came out wavy, so here they are drawn from their measured shapes (track metres, from aerial photos).
 */
type P = [number, number];
type Ink = "red" | "white" | "navy" | "tar";
export interface PaintZone {
  /** the side of the road, as in the world's `sides`, and the centre-line points it runs between */
  sign: 1 | -1;
  from: number;
  to: number;
  /** shapes in the road's own terms: centre-line point, metres out from the road's edge */
  bands: { ink: Ink; p: P[] }[];
  /** shapes on the map (m) */
  fields: { ink: Ink; p: P[] }[];
  /** bare tarmac again, on the map and in the road's terms; the stars go over it */
  bare: P[][];
  bareBands: P[][];
  /** centre x, y, one tip x, y, colour, and whether a thin white line runs round it */
  stars: [number, number, number, number, Ink, boolean][];
  /** what the fence stands round, on the map: tarmac out to the end of the first field, gravel from there to the fence */
  yard?: P[];
}
/** the first metres are the kerb's own strip, left as it was read */
export const STRIP = 3;
/** how far out the picture reaches (m), and its dots per metre */
export const REACH = 48;
export const DOTS = 8;

const band = (ink: Ink, from: number, to: number, a: number, b: number) => ({ ink, p: [[from, a], [to, a], [to, b], [from, b]] as P[] });

export const AUSTIN_PAINT: PaintZone[] = [
  // outside turn 1: red round a band of fresh black tarmac
  {
    sign: -1, from: 118, to: 146,
    bands: [],
    fields: [{ ink: "red", p: [[-237.0, -590.9], [-240.9, -596.9], [-195.0, -631.1], [-184.3, -619.7], [-172.3, -602.9], [-169.1, -595.7], [-169.6, -579.0], [-171.4, -572.4], [-178.3, -564.6], [-184.3, -558.6], [-186.7, -565.8], [-190.9, -577.8], [-202.2, -588.5], [-215.4, -594.5], [-227.4, -594.5]] }, { ink: "tar", p: [[-232.8, -593.3], [-214.2, -608.3], [-204.6, -607.1], [-193.8, -602.9], [-184.3, -594.5], [-177.3, -582.6], [-184.3, -561.0], [-186.7, -565.8], [-190.9, -577.8], [-202.2, -588.5], [-215.4, -594.5], [-227.4, -594.5]] }],
    bare: [],
    bareBands: [],
    stars: [],
    yard: [[-255.0, -587.4], [-237.0, -601.7], [-183.1, -643.1], [-177.7, -637.1], [-171.1, -624.5], [-166.9, -608.9], [-166.5, -583.8], [-159.7, -565.8], [-163.9, -552.6], [-183.1, -543.0], [-207.0, -561.0], [-255.0, -564.6]],
  },
  {
    sign: -1, from: 346, to: 484,
    bands: [
      band("navy", 346, 480, 3.2, 9),
      band("white", 346, 478, 9, 16.5),
      { ink: "red", p: [[417, 16.5], [429, 21.8], [458, 21.8], [469, 16.5]] },
    ],
    fields: [{ ink: "red", p: [[5, -155.5], [25.2, -150.6], [29.8, -140.6], [36.8, -126.3], [46, -116.6], [49.9, -110.6], [56.6, -106.9], [95.8, -71.4], [82, -79.5], [61, -90], [35, -101.5], [24, -112], [16.5, -124.5]] }],
    bare: [[[-14, -160.6], [5, -155.5], [25.2, -150.6], [40, -147], [40, -180], [-24, -180], [-24, -163.2]]],
    bareBands: [],
    stars: [
      [53.1, -86.5, 54.4, -80.9, "navy", true], [66.9, -89.3, 68.6, -85.7, "red", true], [59.2, -95.1, 62, -96.6, "white", false], [42.2, -97, 43.1, -93.3, "red", true],
      [52.9, -107.3, 59.7, -103.2, "white", false], [41.8, -121.1, 40.9, -125.8, "red", true], [49.6, -118.6, 49.1, -121.5, "navy", true], [31.9, -134.1, 36.1, -134.6, "white", false],
      [29.6, -113.7, 48.3, -112.2, "navy", true], [17.2, -138.9, 17.9, -129.5, "navy", true], [7.5, -124.4, 8.5, -117.8, "red", true], [1.4, -149.7, 4.8, -150.1, "red", false], [11.7, -151, 11.1, -154.5, "white", false],
    ],
  },
  {
    sign: 1, from: 1672, to: 1886,
    bands: [
      band("white", 1672, 1886, 3, 7),
      band("navy", 1672, 1886, 7, 11.6),
      band("white", 1672, 1886, 11.6, 12.5),
      band("navy", 1672, 1886, 12.5, 17.1),
      band("white", 1672, 1886, 17.1, 18.2),
      band("red", 1672, 1886, 18.2, 22.6),
      { ink: "white", p: [[1813, 22.6], [1822, 23.8], [1886, 23.8], [1886, 22.6]] },
    ],
    fields: [],
    bare: [[[-552.5, 0], [-547.5, -16], [-542, -35], [-537.6, -49.3], [-548, -58], [-575, -20], [-575, 25], [-557, 12]]],
    bareBands: [[[1672, 0], [1674.5, 3], [1684, 23], [1684, 48], [1672, 48]]],
    stars: [
      [-537.1, -28.8, -538.2, -22, "red", true], [-533.4, -41.9, -528.4, -38.4, "white", false], [-522, -43, -522.6, -39.5, "red", true], [-518.2, -61.6, -502.3, -64.7, "red", true],
      [-505.5, -79.9, -497.2, -76.5, "navy", true], [-494.5, -85.1, -497, -85.4, "navy", true], [-500.9, -96, -502.3, -89.5, "white", false], [-485.8, -96.5, -479.5, -96.8, "red", true],
      [-491.2, -109.6, -492.3, -103, "red", true], [-478, -113.2, -473.6, -114.3, "white", false], [-483.3, -123.4, -478.5, -122.9, "navy", true], [-472.7, -124.7, -473.4, -120.8, "red", true],
      [-466.2, -132.4, -465.6, -129.6, "navy", true], [-474.4, -132.9, -471.8, -133.5, "white", false], [-468, -140.6, -466.1, -138.9, "navy", true], [-458.5, -142.8, -456.6, -143.5, "white", false],
    ],
  },
];

/** the ten corners of a five-pointed star */
export function starPoints([x, y, tx, ty]: readonly [number, number, number, number, ...unknown[]]): P[] {
  const r = Math.hypot(tx - x, ty - y);
  const a = Math.atan2(ty - y, tx - x);
  return Array.from({ length: 10 }, (_, k) => {
    const q = k % 2 ? r * 0.4 : r;
    return [x + q * Math.cos(a + (k * Math.PI) / 5), y + q * Math.sin(a + (k * Math.PI) / 5)];
  });
}

/** Where a point of the map lies in the road's terms (centre-line point with its fraction, metres out), or null; `at(i, d)` gives the map point. */
export function toRoad(x: number, y: number, from: number, to: number, at: (i: number, d: number) => P): P | null {
  let best: P | null = null;
  let last = 0;
  for (let i = from; i <= to; i++) {
    const [ex, ey] = at(i, 0);
    const [fx, fy] = at(i, 1);
    const [nx, ny] = [fx - ex, fy - ey];
    // which side of this point's line across the road it is on; between two that differ, it lies
    const c = nx * (y - ey) - ny * (x - ex);
    const d = nx * (x - ex) + ny * (y - ey);
    if (i > from && c * last <= 0 && c !== last && d > -20 && (!best || Math.abs(d) < Math.abs(best[1]))) best = [i - 1 + last / (last - c), d];
    last = c;
  }
  return best;
}

/** One zone as a picture: along the lap across it, the road's edge at its top. */
export function drawPaint(z: PaintZone, metres: number, at: (i: number, d: number) => P, inks: Record<Ink, string>, dots: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  [c.width, c.height] = [Math.round(metres * dots), REACH * dots];
  const g = c.getContext("2d")!;
  const px = ([i, d]: P): P => [((i - z.from) / (z.to - z.from)) * c.width, d * dots];
  const path = (pts: (P | null)[]) => {
    g.beginPath();
    for (const p of pts) if (p) g.lineTo(...px(p));
    g.closePath();
  };
  // (a straight edge on the map bends in the road's terms: a point every metre)
  const onMap = (pts: P[]) => pts.flatMap(([x, y], k) => {
    const [u, v] = pts[(k + 1) % pts.length];
    const n = Math.ceil(Math.hypot(u - x, v - y));
    return Array.from({ length: n }, (_, m) => toRoad(x + ((u - x) * m) / n, y + ((v - y) * m) / n, z.from, z.to, at));
  });
  const fill = (ink: Ink, pts: (P | null)[]) => {
    path(pts);
    g.fillStyle = inks[ink];
    g.fill();
  };
  for (const f of z.fields) fill(f.ink, onMap(f.p));
  for (const b of z.bands) fill(b.ink, b.p);
  g.globalCompositeOperation = "destination-out";
  for (const p of z.bare) fill("white", onMap(p));
  for (const p of z.bareBands) fill("white", p);
  g.clearRect(0, 0, c.width, STRIP * dots);
  g.globalCompositeOperation = "source-over";
  g.lineJoin = "miter";
  for (const s of z.stars) {
    fill(s[4], onMap(starPoints(s)));
    if (!s[5]) continue;
    g.strokeStyle = inks.white;
    g.lineWidth = 0.28 * dots;
    g.stroke();
  }
  return c;
}
