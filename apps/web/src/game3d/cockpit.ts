/**
 * What the driver sees of themselves: the steering wheel of the car's own time, two gloved hands holding it and the
 * arms behind them, which follow the wheel as it turns. All of it is made here in code (no model, no maker's name).
 *
 * Frame: metres from the driver's eyes, x to the right, y up, the nose along -z. The whole rig is scaled about the eyes
 * to fit each car's cockpit, so from the driver's seat it looks the same size in a narrow tub as in a wide one.
 */
import * as THREE from "three";
import { yieldIfLong } from "./quiet";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CarModel } from "./garage";

/** the wheel's middle, and how far it leans back towards the driver */
const WHEEL_AT = new THREE.Vector3(0, -0.168, -0.445);
const GRIP_X = 0.129;
const SHOULDER = new THREE.Vector3(0.172, -0.24, 0.075);
/** the forearm (wrist to elbow) and the upper arm */
const FOREARM = 0.27;
const UPPER = 0.29;
/** where the arm starts, in the hand's own frame (the hand's origin is the middle of the grip) */
const WRIST = new THREE.Vector3(0.03, -0.043, 0.098);

export interface DashData {
  gear: number;
  kmh: number;
  rpm: number;
  lapMs: number;
  deltaMs: number | null;
  ers: number;
}

/**
 * How far the steering wheel is shown turned for `rad` of steering (12 to 1): true up to 25 degrees, then ever less, to
 * 70 at most. The full half-turn of a hairpin would tie the arms in a knot and hide the screen behind an elbow.
 */
export function shownTurn(rad: number) {
  const a = Math.abs(rad);
  const soft = 0.44;
  const room = 0.78;
  return Math.sign(rad) * (a < soft ? a : soft + room * (1 - Math.exp(-(a - soft) / room)));
}

/** the elbow for a shoulder and a wrist: the arm's two bones meet there, bent towards `pole` */
export function elbowAt(shoulder: THREE.Vector3, wrist: THREE.Vector3, pole: THREE.Vector3, upper = UPPER, fore = FOREARM) {
  const d = wrist.clone().sub(shoulder);
  const len = d.length();
  d.normalize();
  const along = Math.min(len, Math.max(0, (upper * upper - fore * fore + len * len) / (2 * len)));
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return shoulder.clone().addScaledVector(d, along).addScaledVector(side, out);
}

// ---- soft shapes: rounded bones melted together, then skinned (surface nets), so a hand has no seams between fingers

type Bone = [ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number];

/** the distance to a set of round-ended bones, blended where they meet over `k` metres */
function boneField(bones: Bone[], k: number) {
  const b = Float64Array.from(bones.flatMap(([ax, ay, az, bx, by, bz, ra, rb]) => {
    const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
    return [ax, ay, az, ux, uy, uz, ra, rb - ra, ux * ux + uy * uy + uz * uz || 1];
  }));
  return (x: number, y: number, z: number) => {
    let d = 1;
    // (by index and without hypot: this runs some hundred thousand times while the car loads)
    for (let n = 0; n < b.length; n += 9) {
      const ux = b[n + 3], uy = b[n + 4], uz = b[n + 5];
      const px = x - b[n], py = y - b[n + 1], pz = z - b[n + 2];
      const t = Math.min(1, Math.max(0, (px * ux + py * uy + pz * uz) / b[n + 8]));
      const ex = px - ux * t, ey = py - uy * t, ez = pz - uz * t;
      const e = Math.sqrt(ex * ex + ey * ey + ez * ez) - (b[n + 6] + b[n + 7] * t);
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

/** the skin of a field (where it is 0) in a box, on cells of `step` metres */
function* skinSteps(field: (x: number, y: number, z: number) => number, min: [number, number, number], max: [number, number, number], step: number): Generator<void, THREE.BufferGeometry> {
  const n = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / step) + 1);
  const [nx, ny, nz] = n;
  const f = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++, yield) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const d = (f[id(i, j, k)] = field(min[0] + i * step, min[1] + j * step, min[2] + k * step));
    // far from the surface only the side of it matters: no need to ask again before it can be near
    for (let far = Math.floor((Math.abs(d) * 0.9) / step - 2); far > 0 && i + 1 < nx; far--) f[id(++i, j, k)] = d;
  }
  const at = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const nrm: number[] = [];
  const e = step * 0.5;
  // one point per cell the surface passes through, at the mean of its crossings of the cell's edges
  for (let k = 0; k < nz - 1; k++, yield) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) {
      if (a & (1 << b)) continue;
      const q = a | (1 << b);
      const fa = f[id(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))];
      const fb = f[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
      if (fa < 0 === fb < 0) continue;
      const t = fa / (fa - fb);
      sx += (a & 1) + (b === 0 ? t : 0);
      sy += ((a >> 1) & 1) + (b === 1 ? t : 0);
      sz += (a >> 2) + (b === 2 ? t : 0);
      c++;
    }
    if (!c) continue;
    at[id(i, j, k)] = pos.length / 3;
    const x = min[0] + (i + sx / c) * step, y = min[1] + (j + sy / c) * step, z = min[2] + (k + sz / c) * step;
    pos.push(x, y, z);
    const g = new THREE.Vector3(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)).normalize();
    nrm.push(g.x, g.y, g.z);
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => (flip ? index.push(a, c, b, a, d, c) : index.push(a, b, c, a, c, d));
  for (let k = 1; k < nz - 1; k++, yield) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[id(i, j, k)] < 0;
    if (s !== f[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s);
    if (s !== f[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s);
    if (s !== f[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(index);
  return g;
}

/** the skin at once */
export function skin(...a: Parameters<typeof skinSteps>) {
  const steps = skinSteps(...a);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** the skin a slice at a time, the page free in between */
async function skinInSlices(...a: Parameters<typeof skinSteps>) {
  const steps = skinSteps(...a);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
    await yieldIfLong(false);
  }
}

/** a right hand closed round an upright grip at the origin (the driver at +z): the fingers go round the far side, the thumb over the near one */
export function handBones(): Bone[] {
  const b: Bone[] = [];
  // index to little finger: height on the grip, thickness, how far the knuckles stand out
  for (const [y, r, o] of [[0.036, 0.0112, 0], [0.013, 0.0116, 0.003], [-0.0105, 0.0112, 0.002], [-0.032, 0.0098, -0.002]]) {
    b.push([0.031, -0.03 + y * 0.45, 0.068, 0.038 + o, y, -0.006, 0.0165, 0.0135]);
    b.push([0.038 + o, y, -0.006, 0.017 + o, y + 0.001, -0.039 - o, r + 0.001, r]);
    b.push([0.017 + o, y + 0.001, -0.039 - o, -0.014, y, -0.033, r, r * 0.94]);
    b.push([-0.014, y, -0.033, -0.026, y - 0.001, -0.014, r * 0.94, r * 0.84]);
  }
  // the thumb, up the near side of the grip
  b.push([0.026, -0.018, 0.058, 0.012, 0.006, 0.037, 0.0175, 0.0145]);
  b.push([0.012, 0.006, 0.037, -0.004, 0.034, 0.03, 0.0135, 0.012]);
  b.push([-0.004, 0.034, 0.03, -0.012, 0.058, 0.024, 0.012, 0.0098]);
  // the wrist and the glove's cuff
  b.push([0.031, -0.03, 0.066, WRIST.x, WRIST.y, WRIST.z, 0.0245, 0.0285]);
  return b;
}

/** a sleeve from y = 0 to 1 (scaled to the bone's length), thicker from `r0` to `r1`, creased where it bends */
function sleeve(r0: number, r1: number, creaseAt: number, seed: number) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 28, 44, true).translate(0, 0.5, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const belly = 0.006 * Math.sin(Math.PI * Math.min(1, y * 1.15));
    const crease = Math.exp(-(((y - creaseAt) / 0.3) ** 2));
    const fold = Math.sin(y * 46 + 1.7 * Math.sin(a + seed) + seed) * 0.0034 * crease + Math.sin(y * 21 + 2.2 * Math.sin(a * 2 + seed)) * 0.0021;
    // the open end drawn in snug over the cuff
    const r = (r0 + (r1 - r0) * y + belly + fold) * (0.84 + 0.16 * Math.min(1, y / 0.07));
    p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r * 0.94);
  }
  g.computeVertexNormals();
  return g;
}

// ---- the wheels, by the car's time (millimetres on the wheel's face, from its middle)

type Knob = [kind: "button" | "dial" | "switch", x: number, y: number, r: number, colour: string, label: string];
interface WheelSpec {
  /** a round rim with spokes, or a plate with a grip either side */
  shape: "round" | "plate";
  /** the plate's outline: right half, from the top middle to the bottom middle */
  half?: [number, number][];
  /** the screen (x, y, width, height), the lights over it (y, width) */
  screen: [number, number, number, number];
  lights?: [number, number];
  knobs: Knob[];
  paddles: boolean;
  dash: "analogue" | "lcd" | "colour";
}

const WIDE: [number, number][] = [[0, 74], [70, 73], [104, 66], [112, 40], [108, -6], [111, -44], [96, -62], [66, -74], [30, -80], [0, -80]];
const BUTTERFLY: [number, number][] = [[0, 56], [46, 56], [66, 62], [104, 62], [111, 38], [104, 4], [108, -40], [92, -58], [58, -62], [36, -74], [0, -74]];
const NARROW: [number, number][] = [[0, 46], [40, 47], [72, 58], [106, 56], [110, 30], [98, 2], [106, -36], [94, -56], [60, -56], [40, -66], [0, -66]];

const MODERN = (first: string, last: string): Knob[] => [
    ["button", -95, 45, 8.2, "#1f7bd8", first], ["button", -73, 47, 8.2, "#d8322a", "N"],
    ["button", -94, 21, 8.2, "#29a35a", "BB+"], ["button", -72, 23, 8.2, "#e9bf1e", "PIT"],
    ["button", 95, 45, 8.2, "#e9bf1e", "+"], ["button", 73, 47, 8.2, "#29a35a", "-"],
    ["button", 94, 21, 8.2, "#d8322a", "RAD"], ["button", 72, 23, 8.2, "#6b4bd6", last],
    ["switch", -83, -3, 9, "#e8602a", "DIF"], ["switch", 83, -3, 9, "#3aa0d8", "ENT"],
    ["dial", -60, -42, 16.5, "#2f8fd0", "STRAT"], ["dial", 0, -46, 18, "#e08a1e", "MODE"], ["dial", 60, -42, 16.5, "#cf3a34", "TYRE"],
    ["button", -30, -23, 5.4, "#e8e8e4", "OK"], ["button", 30, -23, 5.4, "#e8e8e4", "MK"],
];

export const WHEELS: Record<CarModel, WheelSpec> = {
  "1988": {
    shape: "round", screen: [0, 0, 0, 0], paddles: false, dash: "analogue",
    knobs: [["button", -40, 6, 7, "#d8322a", "RAD"], ["button", 40, 6, 7, "#e9bf1e", "+"]],
  },
  "1992": {
    shape: "round", screen: [0, 0, 0, 0], paddles: true, dash: "analogue",
    knobs: [["button", -44, 14, 6.5, "#d8322a", "N"], ["button", 44, 14, 6.5, "#29a35a", "RAD"], ["button", -34, -8, 6.5, "#e9bf1e", "H+"], ["button", 34, -8, 6.5, "#1f7bd8", "H-"]],
  },
  "2004": {
    shape: "plate", half: NARROW, screen: [0, 26, 46, 22], lights: [42, 62], paddles: true, dash: "lcd",
    knobs: [
      ["button", -88, 42, 7.6, "#d8322a", "N"], ["button", -66, 40, 7.6, "#e9bf1e", "PIT"], ["button", -84, 20, 7.6, "#29a35a", "RAD"], ["button", -60, 18, 7.6, "#1f7bd8", "BB"],
      ["button", 88, 42, 7.6, "#29a35a", "L"], ["button", 66, 40, 7.6, "#1f7bd8", "D"], ["button", 84, 20, 7.6, "#e9bf1e", "+"], ["button", 60, 18, 7.6, "#d8322a", "-"],
      ["dial", -62, -24, 14, "#cf3a34", "TC"], ["dial", 0, -14, 14, "#e9bf1e", "DIF"], ["dial", 62, -24, 14, "#2f8fd0", "FUEL"], ["dial", 0, -46, 11, "#e8e8e4", "REV"],
    ],
  },
  "2009": {
    shape: "plate", half: BUTTERFLY, screen: [0, 28, 66, 32], lights: [51, 78], paddles: true, dash: "lcd",
    knobs: [
      ["button", -91, 44, 7.8, "#d8f000", "KERS"], ["button", -69, 46, 7.8, "#d8322a", "N"], ["button", -87, 20, 7.8, "#29a35a", "RAD"], ["button", -62, 20, 7.8, "#1f7bd8", "WING"],
      ["button", 91, 44, 7.8, "#e9bf1e", "PIT"], ["button", 69, 46, 7.8, "#e8602a", "+"], ["button", 87, 20, 7.8, "#29a35a", "-"], ["button", 62, 20, 7.8, "#e8e8e4", "OK"],
      ["dial", -62, -28, 15, "#cf3a34", "DIF"], ["dial", -20, -22, 12, "#e9bf1e", "PED"], ["dial", 20, -22, 12, "#29a35a", "FUEL"], ["dial", 62, -28, 15, "#2f8fd0", "TYRE"], ["dial", 0, -54, 12, "#e8e8e4", "MULTI"],
    ],
  },
  "2020": { shape: "plate", half: WIDE, screen: [0, 23, 108, 60], lights: [62, 116], paddles: true, dash: "colour", knobs: MODERN("DRS", "DAS") },
  "2023": { shape: "plate", half: WIDE, screen: [0, 23, 110, 62], lights: [63, 118], paddles: true, dash: "colour", knobs: MODERN("DRS", "SOC") },
  "2026": { shape: "plate", half: WIDE, screen: [0, 23, 112, 63], lights: [63.5, 120], paddles: true, dash: "colour", knobs: MODERN("OT", "AERO") },
};

/** each car's cockpit: the rig's scale (the tub's width), and the old wheel moulded into the model to take out (z, and its lowest point, from the eyes), and whether it needs a tub of ours (the model's stops at the elbows) */
const FIT: Record<CarModel, { scale: number; old?: [z0: number, z1: number, low: number]; tub?: true }> = {
  "1988": { scale: 1, old: [-0.79, -0.7, -0.36] },
  "1992": { scale: 1, old: [-0.6, -0.43, -0.42] },
  "2004": { scale: 0.88 },
  "2009": { scale: 0.97, old: [-0.62, -0.47, -0.38] },
  "2020": { scale: 0.68 },
  "2023": { scale: 0.8, old: [-0.7, -0.59, -0.355] },
  "2026": { scale: 0.84, tub: true },
};

const MM = 0.001;
/** the texture's plate: this many millimetres across and down, each half of the canvas */
const ART = { w: 240, h: 170, px: 4.26 };
const FONT = (w: number, px: number) => `${w} ${px}px Archivo, 'Arial Narrow', Arial, sans-serif`;

/** the plate as a shape (metres) */
function outline(half: [number, number][]) {
  const pts = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
  const s = new THREE.Shape();
  // corners rounded: from the middle of each side to the middle of the next, round the corner
  pts.forEach(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % pts.length];
    const [px, py] = pts[(i + pts.length - 1) % pts.length];
    if (i === 0) s.moveTo(((px + x) / 2) * MM, ((py + y) / 2) * MM);
    s.quadraticCurveTo(x * MM, y * MM, ((x + nx) / 2) * MM, ((y + ny) / 2) * MM);
  });
  return s;
}

/** the wheel's face and its buttons' lettering, one above the other on one canvas */
function faceArt(spec: WheelSpec) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1448;
  const g = c.getContext("2d")!;
  const X = (x: number) => 512 + x * ART.px;
  const Y = (y: number) => 362 - y * ART.px;
  const s = ART.px;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (spec.half) {
    // carbon, in a 2 by 2 twill
    g.save();
    g.beginPath();
    const pts = [...spec.half, ...spec.half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
    pts.forEach(([x, y], i) => {
      const [nx, ny] = pts[(i + 1) % pts.length];
      const [px, py] = pts[(i + pts.length - 1) % pts.length];
      if (i === 0) g.moveTo(X((px + x) / 2), Y((py + y) / 2));
      g.quadraticCurveTo(X(x), Y(y), X((x + nx) / 2), Y((y + ny) / 2));
    });
    g.closePath();
    g.clip();
    g.fillStyle = "#2e3136";
    g.fillRect(0, 0, 1024, 724);
    for (let y = 0; y < 724; y += 6) for (let x = 0; x < 1024; x += 6) {
      const k = (((x - y) / 6) % 4 + 4) % 4;
      g.fillStyle = k < 2 ? "#40444a" : "#24272b";
      g.fillRect(x, y, 6, 6);
    }
    g.lineWidth = 5;
    g.strokeStyle = "rgba(255,255,255,0.13)";
    g.stroke();
    g.restore();
    // the screen's bezel
    const [sx, sy, sw, sh] = spec.screen;
    g.fillStyle = "#08090a";
    g.strokeStyle = "#50555c";
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(X(sx - sw / 2 - 3.5), Y(sy + sh / 2 + 3), (sw + 7) * s, (sh + 6) * s, 10);
    g.fill();
    g.stroke();
    // screws
    for (const [x, y] of [[-sw / 2 - 7, sy + sh / 2 + 7], [sw / 2 + 7, sy + sh / 2 + 7], [-40, -63], [40, -63]]) {
      g.fillStyle = "#8d939b";
      g.beginPath();
      g.arc(X(x), Y(y), 2 * s, 0, 7);
      g.fill();
      g.fillStyle = "#1a1c1f";
      g.beginPath();
      g.arc(X(x), Y(y), 0.9 * s, 0, 7);
      g.fill();
    }
  }
  for (const [kind, x, y, r, colour, label] of spec.knobs) {
    if (kind === "dial") {
      // the scale round a rotary switch, and its name under it
      for (let k = 0; k < 12; k++) {
        const a = -Math.PI * 1.25 + (k / 11) * Math.PI * 1.5;
        g.strokeStyle = k > 8 ? "#ff5a3c" : k < 3 ? "#59d2ff" : "#f0f0ec";
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(X(x) + Math.cos(a) * (r + 1.2) * s, Y(y) + Math.sin(a) * (r + 1.2) * s);
        g.lineTo(X(x) + Math.cos(a) * (r + 4) * s, Y(y) + Math.sin(a) * (r + 4) * s);
        g.stroke();
      }
      g.fillStyle = colour;
      g.font = FONT(800, 5.6 * s);
      g.fillText(label, X(x), Y(y - r - 4.4));
      // on the knob (the lower half of the canvas): its pointer
      g.save();
      g.translate(X(x), 724 + Y(y));
      g.rotate(((x * 7 + 31) % 100) / 60 - 0.8);
      g.fillStyle = "#f4f4f0";
      g.fillRect(-0.9 * s, -r * 0.78 * s, 1.8 * s, r * 0.72 * s);
      g.restore();
    } else if (kind === "button") {
      g.fillStyle = ["#e9bf1e", "#e8e8e4", "#d8f000"].includes(colour) ? "#101113" : "#ffffff";
      const px = label.length > 2 ? r * (label.length > 3 ? 0.62 : 0.78) : r * 1.15;
      g.font = FONT(900, px * s);
      g.fillText(label, X(x), 724 + Y(y) + 1);
    } else {
      g.fillStyle = "#e8e8e4";
      g.font = FONT(800, 4.6 * s);
      g.fillText(label, X(x), Y(y - 10));
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** a part in one colour, ready to merge */
function part(g: THREE.BufferGeometry, colour: string) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const n of Object.keys(out.attributes)) if (n !== "position" && n !== "normal") out.deleteAttribute(n);
  const c = new THREE.Color(colour);
  const a = new Float32Array(out.getAttribute("position").count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  out.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return out;
}

/** a flat piece of a texture: x, y, width, height (metres), its height off the wheel, and its place on the canvas (0-1, from the bottom) */
function card(x: number, y: number, w: number, h: number, z: number, v0: number, v1: number) {
  const g = new THREE.PlaneGeometry(w, h).translate(x, y, z);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
  return g;
}

/** the thickness of the plate, and how far the buttons and dials stand off it */
const PLATE = 0.018;
const CAP = 0.0052;

function wheelParts(model: CarModel) {
  const spec = WHEELS[model];
  const parts: THREE.BufferGeometry[] = [];
  const cyl = (r0: number, r1: number, h: number, n = 24) => new THREE.CylinderGeometry(r0, r1, h, n).rotateX(Math.PI / 2);
  const face = spec.shape === "round" ? 0.004 : PLATE / 2 + 0.002;
  if (spec.shape === "round") {
    // a suede rim a little thicker where it's held, three drilled aluminium spokes and a padded boss
    const rim = new THREE.TorusGeometry(0.129, 0.0148, 18, 72);
    parts.push(part(rim, "#191a1c"));
    // the stitching round the inside of the rim, and the mark at the top
    for (let k = 0; k < 72; k++) parts.push(part(new THREE.BoxGeometry(0.0012, 0.0052, 0.0012).translate(0, 0.1163, 0.0072).rotateZ((k / 72) * Math.PI * 2), "#8f8a80"));
    parts.push(part(new THREE.TorusGeometry(0.129, 0.0151, 14, 8, 0.12).rotateZ(Math.PI / 2 - 0.06), "#e9bf1e"));
    for (const a of [0, Math.PI, -Math.PI / 2]) {
      const spoke = new THREE.Shape();
      spoke.moveTo(0.02, -0.019);
      spoke.lineTo(0.121, -0.0125);
      spoke.lineTo(0.121, 0.0125);
      spoke.lineTo(0.02, 0.019);
      for (const [x, r] of [[0.066, 0.0075], [0.086, 0.0062], [0.103, 0.005]]) spoke.holes.push(new THREE.Path().absarc(x, 0, r, 0, Math.PI * 2, true));
      parts.push(part(new THREE.ExtrudeGeometry(spoke, { depth: 0.0035, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 1, curveSegments: 14 }).rotateZ(a), "#6d7278"));
    }
    parts.push(part(cyl(0.029, 0.032, 0.02, 40), "#17181a"));
    for (let k = 0; k < 6; k++) parts.push(part(cyl(0.0024, 0.0024, 0.003, 6).translate(0, 0.024, 0.011).rotateZ((k / 6) * Math.PI * 2), "#a4aab1"));
  } else {
    const plate = new THREE.ExtrudeGeometry(outline(spec.half!), { depth: PLATE - 0.004, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 3, curveSegments: 8 }).translate(0, 0, -PLATE / 2 + 0.002);
    parts.push(part(plate, "#2c2f35"));
    for (const side of [-1, 1]) {
      // the grip: a moulded rubber handle, fuller in the palm, joined to the plate top and bottom
      const g = new THREE.CapsuleGeometry(0.0165, 0.108, 10, 22, 30);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const w = 1 + 0.12 * Math.cos(y * 52) - 0.06 * Math.cos(y * 150);
        p.setXYZ(i, p.getX(i) * w + side * (0.006 - 12 * (y - 0.004) ** 2 * 0.35), y, p.getZ(i) * w * 0.95);
      }
      g.computeVertexNormals();
      parts.push(part(g.translate(side * 0.1225, 0, -0.001), "#2c2f34"));
      for (const y of [0.05, -0.052]) parts.push(part(new THREE.CapsuleGeometry(0.0085, 0.02, 4, 10).rotateZ(Math.PI / 2).translate(side * 0.107, y, 0), "#2c2f35"));
    }
  }
  for (const [kind, x, y, r, colour] of spec.knobs) {
    const [px, py, pr] = [x * MM, y * MM, r * MM];
    const put = (g: THREE.BufferGeometry, z: number, c: string) => parts.push(part(g.translate(px, py, face + z), c));
    if (kind === "button") {
      // a guard ring, then the coloured cap
      put(new THREE.TorusGeometry(pr + 0.0014, 0.0013, 8, 26), 0.001, "#0c0d0f");
      put(cyl(pr * 0.94, pr, CAP, 26), CAP / 2, colour);
    } else if (kind === "dial") {
      put(cyl(pr * 1.02, pr * 1.04, 0.0026, 36), 0.0013, colour);
      // the knurled knob: a ring of ribs round a barrel
      put(cyl(pr * 0.78, pr * 0.84, CAP, 30), CAP / 2, "#17181b");
      for (let k = 0; k < 18; k++) parts.push(part(new THREE.BoxGeometry(0.0013, 0.0022, CAP).translate(0, pr * 0.82, 0).rotateZ((k / 18) * Math.PI * 2).translate(px, py, face + CAP / 2 - 0.0002), "#34373c"));
    } else {
      // two thumb rollers, side by side
      for (const d of [-0.0062, 0.0062]) {
        parts.push(part(new THREE.BoxGeometry(0.0108, 0.0125, 0.0014).translate(px + d, py, face + 0.0004), "#0b0c0d"));
        parts.push(part(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0075, 16).rotateZ(Math.PI / 2).translate(px + d, py, face + 0.0004), colour));
        for (let k = 0; k < 7; k++) parts.push(part(new THREE.BoxGeometry(0.0077, 0.0006, 0.0006).translate(0, 0, 0.0049).rotateX(-1.2 + k * 0.4).translate(px + d, py, face + 0.0004), "#101113"));
      }
    }
  }
  if (spec.paddles)
    for (const side of [-1, 1]) {
      const s = new THREE.Shape();
      s.moveTo(0.05, 0.008);
      s.quadraticCurveTo(0.075, 0.05, 0.101, 0.045);
      s.quadraticCurveTo(0.112, 0.02, 0.099, -0.012);
      s.quadraticCurveTo(0.07, -0.02, 0.05, 0.008);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 1 }).translate(0, 0, -0.031);
      if (side < 0) {
        // mirrored: its faces turned the right way round again
        g.scale(-1, 1, 1);
        const p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = g.getAttribute("uv");
        for (const a of [p, n, uv]) for (let i = 0; i < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
          const t = a.getComponent(i + 1, c);
          a.setComponent(i + 1, c, a.getComponent(i + 2, c));
          a.setComponent(i + 2, c, t);
        }
      }
      parts.push(part(g, "#3b3f45"));
    }
  // the column
  parts.push(part(cyl(0.021, 0.024, 0.05, 24).translate(0, 0, -0.036), "#4b4f55"));
  const body = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  const cards = [
    ...(spec.half ? [card(0, 0, ART.w * MM, ART.h * MM, face + 0.0003, 0.5, 1)] : []),
    card(0, 0, ART.w * MM, ART.h * MM, face + CAP + 0.0003, 0, 0.5),
  ];
  const art = mergeGeometries(cards)!;
  for (const c of cards) c.dispose();
  return { spec, body, art, face };
}

// ---- the instruments, drawn as the lap goes: 512 by 384, the top 64 the rev lights

const LIGHTS = 64;
export function drawInstruments(c: HTMLCanvasElement, d: DashData, kind: WheelSpec["dash"]) {
  const g = c.getContext("2d")!;
  const W = c.width;
  g.textBaseline = "middle";
  g.fillStyle = "#08090b";
  g.fillRect(0, 0, W, c.height);
  const gear = d.kmh < 2 ? "N" : String(d.gear);
  const time = `${Math.floor(d.lapMs / 60000)}:${((d.lapMs % 60000) / 1000).toFixed(3).padStart(6, "0")}`;
  const text = (s: string, x: number, y: number, w: number, px: number, col: string, align: CanvasTextAlign = "left") => {
    g.textAlign = align;
    g.fillStyle = col;
    g.font = FONT(w, px);
    g.fillText(s, x, y);
  };
  const delta = d.deltaMs == null ? "" : `${d.deltaMs < 0 ? "-" : "+"}${(Math.abs(d.deltaMs) / 1000).toFixed(2)}`;
  if (kind === "analogue") {
    // a black-faced rev counter in the middle, small gauges either side, the lap time in a red LED window
    const dial = (x: number, y: number, r: number, k: number, red: number, n: number, name: string) => {
      g.fillStyle = "#121316";
      g.strokeStyle = "#9aa0a8";
      g.lineWidth = r * 0.06;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      g.stroke();
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (0.75 + (1.5 * i) / n);
        g.strokeStyle = i / n >= red ? "#ff4a36" : "#f2f2ee";
        g.lineWidth = r * (i % 2 ? 0.025 : 0.05);
        g.beginPath();
        g.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
        g.lineTo(x + Math.cos(a) * r * (i % 2 ? 0.8 : 0.72), y + Math.sin(a) * r * (i % 2 ? 0.8 : 0.72));
        g.stroke();
        if (r > 100 && i % 2 === 0) text(String(i), x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, 700, r * 0.17, "#f2f2ee", "center");
      }
      text(name, x, y + r * 0.45, 700, r * 0.15, "#aab0b8", "center");
      const a = Math.PI * (0.75 + 1.5 * Math.min(1, Math.max(0, k)));
      g.strokeStyle = "#ff8a1e";
      g.lineWidth = r * 0.055;
      g.beginPath();
      g.moveTo(x - Math.cos(a) * r * 0.15, y - Math.sin(a) * r * 0.15);
      g.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
      g.stroke();
      g.fillStyle = "#2a2d32";
      g.beginPath();
      g.arc(x, y, r * 0.1, 0, 7);
      g.fill();
    };
    dial(256, 192, 158, d.rpm, 0.86, 14, "RPM x1000");
    dial(56, 122, 50, 0.62, 0.9, 6, "OIL");
    dial(56, 252, 50, 0.48, 0.85, 6, "WATER");
    text(gear, 456, 116, 900, 92, "#ff5a3c", "center");
    text(String(Math.round(d.kmh)), 456, 202, 800, 50, "#ffb03a", "center");
    text("KM/H", 456, 238, 700, 20, "#8b9199", "center");
    text(time, 256, 368, 800, 30, "#ff5a3c", "center");
    return;
  }
  // the rev lights: green, red, blue; all flash at the limit
  const n = 15;
  const limit = d.rpm > 0.97 && d.lapMs % 160 < 80;
  for (let i = 0; i < n; i++) {
    const on = limit || d.rpm > 0.55 + (i / n) * 0.42;
    g.fillStyle = on ? (limit ? "#5a9bff" : i < 5 ? "#2bf06a" : i < 10 ? "#ff3428" : "#4a86ff") : "#1d2024";
    g.beginPath();
    g.roundRect(8 + i * ((W - 16) / n), 12, (W - 16) / n - 8, LIGHTS - 24, 8);
    g.fill();
  }
  if (kind === "lcd") {
    // a lit monochrome display, as the wheels of the 2000s
    g.fillStyle = "#c9d6a4";
    g.fillRect(0, LIGHTS, W, 320);
    const ink = "#1c2415";
    text(gear, 256, 200, 900, 230, ink, "center");
    text(String(Math.round(d.kmh)), 20, 150, 800, 88, ink);
    text("KM/H", 22, 212, 700, 28, ink);
    text(delta, W - 16, 150, 800, 66, ink, "right");
    text(time, 20, 336, 800, 58, ink);
    g.strokeStyle = ink;
    g.lineWidth = 5;
    g.strokeRect(W - 160, 312, 144, 44);
    g.fillStyle = ink;
    g.fillRect(W - 154, 318, 132 * Math.min(1, Math.max(0, d.rpm)), 32);
    return;
  }
  const box = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(x, y, w, h, 10);
    g.fill();
  };
  box(6, 72, 158, 116, "#15181d");
  text(String(Math.round(d.kmh)), 85, 122, 900, 74, "#ffffff", "center");
  text("KM/H", 85, 170, 700, 22, "#8f98a4", "center");
  box(174, 72, 164, 184, d.rpm > 0.94 ? "#ff3428" : "#f2f2ee");
  text(gear, 256, 170, 900, 186, d.rpm > 0.94 ? "#ffffff" : "#0b0c0e", "center");
  box(348, 72, 158, 116, d.deltaMs == null ? "#15181d" : d.deltaMs < 0 ? "#0d5c33" : "#7a1a17");
  text(delta || "--", 427, 122, 900, 58, "#ffffff", "center");
  text("DELTA", 427, 170, 700, 22, "#d5dae0", "center");
  text("RPM", 14, 226, 700, 24, "#8f98a4");
  text(String(Math.round((d.rpm * 12500) / 10) * 10), 160, 226, 800, 36, "#59d2ff", "right");
  text("ERS", 352, 226, 700, 24, "#8f98a4");
  text(`${Math.round(d.ers * 100)}%`, 502, 226, 800, 36, "#ffd23a", "right");
  // the battery, in blocks
  for (let i = 0; i < 12; i++) {
    g.fillStyle = d.ers > i / 12 ? "#ffd23a" : "#23262b";
    g.fillRect(8 + i * 41.6, 268, 37, 22);
  }
  box(6, 302, 500, 74, "#12343a");
  text("LAP", 22, 340, 800, 32, "#6fe3ea");
  text(time, 490, 341, 900, 60, "#ffffff", "right");
}

// ---- the driver's suit

/** the glove's and the sleeve's colours, drawn per pixel on the shape at rest (`rest`, the same for both hands) */
/** LAPDLE in white on nothing, four times as wide as high */
export function wordmarkTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.font = "italic 900 210px Archivo, 'Arial Black', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.fillText("LAPDLE", 512, 138, 960);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const SUIT_GLSL = /* glsl */ `
uniform vec3 uSuit;
uniform vec3 uTrim;
uniform float uKind;
uniform sampler2D uMark;
varying vec3 vRest;
float line(float d, float w) { float a = fwidth(d); return 1.0 - smoothstep(w - a, w + a, abs(d)); }
float over(float d) { float a = fwidth(d); return smoothstep(-a, a, d); }
vec3 suitColour() {
  vec3 p = vRest;
  vec3 pale = vec3(0.78);
  vec3 c;
  float knit;
  if (uKind < 0.5) {
    c = vec3(0.05, 0.053, 0.06);
    // the back of the hand, the cuff, the seams between the fingers' panels
    float back = over(p.x - 0.036) * over(p.z - 0.004) * (1.0 - over(p.z - 0.052));
    c = mix(c, uTrim, back * 0.92);
    // the first joint of each finger in the trim's colour, a pale seam behind the knuckles
    c = mix(c, uTrim, over(-0.012 - p.z) * over(p.x - 0.012) * 0.85);
    c = mix(c, pale, line(p.z - 0.002, 0.0011) * over(p.x - 0.03));
    c = mix(c, uSuit, over(p.z - 0.079));
    c = mix(c, uTrim, line(p.z - 0.0835, 0.0032));
    float thumb = over(0.012 - p.x) * over(p.z - 0.02);
    c = mix(c, uTrim * 0.75, thumb * line(p.y - 0.036, 0.0022));
    knit = sin(p.y * 2600.0) * sin((p.z + p.x) * 2600.0);
    knit *= 1.0 - smoothstep(0.3, 1.2, fwidth(p.y * 2600.0) + fwidth(p.z * 2600.0));
  } else if (uKind < 1.5) {
    c = uSuit;
    float a = atan(p.z, p.x);
    c = mix(c, uTrim, over(0.42 - abs(a)));
    c = mix(c, pale, line(abs(a) - 0.5, 0.045));
    c = mix(c, uTrim, line(p.y - 0.09, 0.028));
    c = mix(c, pale, line(p.y - 0.135, 0.007));
    // the name along the forearm, on the side the driver sees
    vec2 mk = vec2((p.y - 0.155) / 0.2, 0.5 + (a + 1.25) / 0.6);
    if (uKind > 1.1) mk.x = 1.0 - mk.x;
    c = mix(c, dot(c, vec3(0.333)) > 0.4 ? vec3(0.04) : pale, texture2D(uMark, mk).a);
    knit = sin(p.y * 520.0) * sin(a * 70.0);
    knit *= 1.0 - smoothstep(0.3, 1.2, fwidth(p.y * 520.0) + fwidth(p.x * 2000.0));
  } else {
    c = uSuit;
    float strap = line(abs(p.x) - 0.075, 0.021);
    c = mix(c, uTrim, over(abs(p.x) - 0.15));
    c = mix(c, vec3(0.03), strap);
    knit = 0.0;
  }
  return c * (1.0 + 0.16 * knit);
}
`;

type Detail = "full" | "lite";
/** the gloves and the chest, the same in every car: made once */
const bodies: Partial<Record<Detail, Promise<{ gloveShape: THREE.BufferGeometry; torsoShape: THREE.BufferGeometry }>>> = {};
const driverBody = (detail: Detail) =>
  (bodies[detail] ??= (async () => ({
    gloveShape: await skinInSlices(boneField(handBones(), 0.007), [-0.045, -0.085, -0.062], [0.07, 0.078, 0.14], detail === "full" ? 0.0028 : 0.0042),
    torsoShape: await skinInSlices(boneField([[-0.168, -0.248, 0.082, 0.168, -0.248, 0.082, 0.078, 0.078], [0, -0.3, 0.02, 0, -0.52, -0.02, 0.14, 0.13], [0, -0.26, 0.03, 0, -0.18, 0.03, 0.06, 0.05]], 0.06), [-0.28, -0.7, -0.2], [0.28, -0.1, 0.22], 0.016),
  }))());

/** the slow half of buildCockpit, ahead of it and in slices */
export async function cockpitParts(model: CarModel, detail: Detail) {
  const body = await driverBody(detail);
  await yieldIfLong(false);
  const wheel = wheelParts(model);
  await yieldIfLong(false);
  return { ...body, wheel };
}
type CockpitParts = Awaited<ReturnType<typeof cockpitParts>>;

export function buildCockpit(model: CarModel, eye: [number, number, number], suit: { value: THREE.Color }, trim: { value: THREE.Color }, { gloveShape, torsoShape, wheel: { spec, body, art, face } }: CockpitParts) {
  const group = new THREE.Group();
  group.name = "driver";
  group.position.set(...eye);
  group.scale.setScalar(FIT[model].scale);
  const own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(o: T) => (own.push(o), o);

  const wheel = new THREE.Group();
  const lean = new THREE.Group();
  lean.position.copy(WHEEL_AT);
  lean.rotation.x = -0.36;
  lean.add(wheel);
  group.add(lean);
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(keep(g), m);
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  // a low glow of its own: in the depth of the tub the sky's light doesn't reach it, and it read as a black shape
  const bodyMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.1, envMapIntensity: 1.2 }));
  add(wheel, body, bodyMat);
  const artTex = keep(faceArt(spec));
  const artMat = keep(new THREE.MeshStandardMaterial({ map: artTex, transparent: true, roughness: 0.42, envMapIntensity: 1.1, polygonOffset: true, polygonOffsetFactor: -1 }));
  add(wheel, art, artMat).renderOrder = 1;

  // the screen and the rev lights on the wheel, or the instruments on the bulkhead behind a round one
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const tex = keep(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // pulled forward of its bezel: seen from the T-cam the two are too close to tell apart by depth
  const screenMat = keep(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  drawInstruments(canvas, { gear: 1, kmh: 0, rpm: 0, lapMs: 0, deltaMs: null, ers: 1 }, spec.dash);
  if (spec.dash === "analogue") {
    const panel = new THREE.Group();
    panel.position.set(0, -0.125, -0.525);
    panel.rotation.x = -0.2;
    group.add(panel);
    add(panel, new THREE.PlaneGeometry(0.168, 0.126), screenMat);
    add(panel, part(new THREE.BoxGeometry(0.2, 0.142, 0.03).translate(0, 0, -0.0165), "#141518"), bodyMat);
  } else {
    const [x, y, w, h] = spec.screen;
    const [ly, lw] = spec.lights!;
    const split = 1 - LIGHTS / canvas.height;
    const cards = [card(x * MM, y * MM, w * MM, h * MM, face + 0.0009, 0, split), card(0, ly * MM, lw * MM, 0.0065, face + 0.0009, split, 1)];
    add(wheel, mergeGeometries(cards)!, screenMat).renderOrder = 2;
    for (const c of cards) c.dispose();
  }

  if (FIT[model].tub) {
    // the monocoque round the driver's lap: a trough with rounded lower corners, closed at the front
    const s = new THREE.Shape();
    const [w, top, low, c] = [0.198, -0.19, -0.56, 0.09];
    s.moveTo(-w, top);
    s.lineTo(-w, low + c);
    s.quadraticCurveTo(-w, low, -w + c, low);
    s.lineTo(w - c, low);
    s.quadraticCurveTo(w, low, w, low + c);
    s.lineTo(w, top);
    add(group, part(new THREE.ExtrudeGeometry(s, { depth: 0.78, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.68), "#1a1b1e"), keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.BackSide })));
  }

  const mark = keep(wordmarkTexture());
  /** 0 a glove, 1 a sleeve (1.2 the left one, whose shape is mirrored), 2 the chest */
  const cloth = (kind: number) => {
    const m = keep(new THREE.MeshStandardMaterial({ roughness: 0.82, envMapIntensity: 1.1 }));
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uSuit: suit, uTrim: trim, uKind: { value: kind }, uMark: { value: mark } });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 rest;\nvarying vec3 vRest;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = rest;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${SUIT_GLSL}`).replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = suitColour();");
    };
    m.customProgramCacheKey = () => "lapdle-suit";
    return m;
  };
  /** the shape at rest, kept for the shader; the left side is the right one mirrored */
  const sided = (g: THREE.BufferGeometry, side: number) => {
    const o = g.clone();
    o.setAttribute("rest", g.getAttribute("position").clone());
    if (side < 0) {
      o.scale(-1, 1, 1);
      const ix = o.index!;
      for (let i = 0; i < ix.count; i += 3) {
        const t = ix.getX(i + 1);
        ix.setX(i + 1, ix.getX(i + 2));
        ix.setX(i + 2, t);
      }
    }
    return o;
  };
  const gloveMat = cloth(0);
  const sleeveMats = { [1]: cloth(1), [-1]: cloth(1.2) };
  const foreShape = sleeve(0.0305, 0.045, 0.95, 1.3);
  const upperShape = sleeve(0.046, 0.062, 0.1, 4.1);
  const elbowShape = new THREE.SphereGeometry(0.0455, 20, 14);
  const arms = [1, -1].map((side) => {
    const hand = new THREE.Group();
    hand.position.set(side * GRIP_X, 0.002, 0);
    wheel.add(hand);
    add(hand, sided(gloveShape, side), gloveMat);
    const sleeveMat = sleeveMats[side as 1 | -1];
    return { side, hand, fore: add(group, sided(foreShape, side), sleeveMat), upper: add(group, sided(upperShape, side), sleeveMat), elbow: add(group, sided(elbowShape, side), sleeveMat) };
  });
  for (const g of [foreShape, upperShape, elbowShape]) g.dispose();
  // the cuff's bands are the forearm's alone
  for (const a of arms) for (const o of [a.elbow, a.upper]) {
    const rest = o.geometry.getAttribute("rest");
    for (let i = 0; i < rest.count; i++) rest.setY(i, 0.93);
  }

  // the shoulders and chest with the belts over them, seen from outside the car
  const torso = add(group, sided(torsoShape, 1), cloth(2));

  const place = (o: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, side: number) => {
    const d = to.clone().sub(from);
    const len = d.length();
    o.position.copy(from);
    // the sleeve's stripe (its x) kept on the outside of the arm
    const y = d.normalize();
    const x = new THREE.Vector3(side, 0.55, 0).addScaledVector(y, -new THREE.Vector3(side, 0.55, 0).dot(y)).normalize().multiplyScalar(side);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    o.scale.set(1, len, 1);
  };

  return {
    group,
    torso,
    /** turn the steering wheel by `rad` (positive to the left), the hands with it and the arms after them */
    turn(rad: number) {
      const a = shownTurn(rad);
      wheel.rotation.z = a;
      lean.updateMatrix();
      wheel.updateMatrix();
      for (const arm of arms) {
        // the grip rolls a little in the palm, so the wrist doesn't take the whole turn
        arm.hand.rotation.set(0, 0, arm.side * 0.05 - a * 0.3);
        arm.hand.updateMatrix();
        const wrist = new THREE.Vector3(arm.side * WRIST.x, WRIST.y, WRIST.z).applyMatrix4(arm.hand.matrix).applyMatrix4(wheel.matrix).applyMatrix4(lean.matrix);
        const shoulder = new THREE.Vector3(arm.side * SHOULDER.x, SHOULDER.y, SHOULDER.z);
        const elbow = elbowAt(shoulder, wrist, new THREE.Vector3(arm.side * (0.35 + Math.max(0, wrist.y + 0.2) * 5), -1, 0.1));
        elbow.x = THREE.MathUtils.clamp(elbow.x, -0.2, 0.2);
        place(arm.fore, wrist, elbow, arm.side);
        place(arm.upper, elbow, shoulder, arm.side);
        arm.elbow.position.copy(elbow);
      }
    },
    setDash(d: DashData) {
      drawInstruments(canvas, d, spec.dash);
      tex.needsUpdate = true;
    },
    dispose() {
      for (const o of own) o.dispose();
    },
  };
}

/** take the steering wheel moulded into a car's own model out of a mesh (its triangles in the wheel's place), so ours can turn */
export function cutOldWheel(mesh: THREE.Mesh, model: CarModel, eye: [number, number, number], toCar: THREE.Matrix4) {
  const old = FIT[model].old;
  const ix = mesh.geometry.index;
  if (!old || !ix) return;
  const p = mesh.geometry.getAttribute("position");
  const v = new THREE.Vector3();
  const inside = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(toCar);
    const z = v.z - eye[2];
    const y = v.y - eye[1];
    inside[i] = Math.abs(v.x) < 0.145 && z > old[0] && z < old[1] && y > old[2] && y < -0.08 ? 1 : 0;
  }
  const out: number[] = [];
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2);
    if (!(inside[a] && inside[b] && inside[c])) out.push(a, b, c);
  }
  mesh.geometry.setIndex(out);
}
