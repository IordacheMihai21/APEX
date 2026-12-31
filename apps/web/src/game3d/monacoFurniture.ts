import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * What a race weekend puts up beside Monaco's streets: mobile cranes that lift a stopped car off the road, big screens
 * facing the grandstands, the FIA's light panels on the fence, and white marquees on the squares. Each thing is built in
 * its own frame (metres; x along the road, y up, +z towards the road) as geometry by material.
 */
export type Part = "yellow" | "dark" | "steel" | "glass" | "tyre" | "white" | "screen" | "led" | "canvas" | "red" | "concrete" | "bank" | "banner" | "mesh";
export type Parts = Partial<Record<Part, THREE.BufferGeometry[]>>;

/** The lap as the site finder needs it. `at` is `out` metres behind the barrier on a side of centre-line point i. */
export interface Roadside {
  count: number;
  at: (i: number, side: 0 | 1, out: number) => [number, number];
  normal: (i: number, side: 0 | 1) => [number, number];
  free: (x: number, y: number) => boolean;
}
export interface Site {
  i: number;
  side: 0 | 1;
  x: number;
  y: number;
  /** away from the road */
  nx: number;
  ny: number;
}

/** The nearest free `len` x `deep` rectangle behind the barrier to centre-line point `near`, on one of `sides`, or null. */
export function freeSite(road: Roadside, near: number, sides: (0 | 1)[], len: number, deep: number, reach: number, backs = [0.5, 1.5, 3, 5]): Site | null {
  for (let r = 0; r <= reach; r++)
    for (const d of r ? [-r, r] : [0])
      for (const side of sides)
        for (const back of backs) {
          const i = (near + d + road.count) % road.count;
          const [x, y] = road.at(i, side, back + deep / 2);
          const [nx, ny] = road.normal(i, side);
          let ok = true;
          for (let u = -len / 2; ok && u <= len / 2 + 0.01; u += len / Math.ceil(len))
            for (let v = -deep / 2; ok && v <= deep / 2 + 0.01; v += deep / Math.ceil(deep)) ok = road.free(x + ny * u + nx * v, y - nx * u + ny * v);
          if (ok) return { i, side, x, y, nx, ny };
        }
  return null;
}

export const push = (p: Parts, part: Part, ...g: THREE.BufferGeometry[]) => (p[part] ??= []).push(...g);
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z);
/** a round bar from a to b */
export function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 8): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** a side view (x, y) given a width across z */
function profile(pts: [number, number][], width: number, z = 0, bevel = 0.05): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).translate(0, 0, z - width / 2 + bevel);
}

/** A four-axle telescopic crane on its outriggers, the boom raised along the road with the hook hanging. */
export function mobileCrane(): Parts {
  const p: Parts = {};
  // the carrier
  push(p, "dark", box(10.2, 0.5, 1.5, 0, 0.95, 0, 0.05));
  push(p, "yellow", box(7.6, 0.28, 2.5, -1.2, 1.34, 0, 0.06), box(0.35, 0.55, 2.5, -5.1, 1.15, 0, 0.05));
  for (const x of [-4, -2.65, 1.7, 3.05]) {
    for (const z of [-1, 1]) {
      push(p, "tyre", new THREE.TorusGeometry(0.42, 0.2, 12, 28).scale(1, 1, 1.05).translate(x, 0.62, z));
      push(p, "steel", new THREE.CylinderGeometry(0.34, 0.3, 0.26, 20).rotateX(Math.PI / 2).translate(x, 0.62, z), new THREE.CylinderGeometry(0.13, 0.13, 0.42, 14).rotateX(Math.PI / 2).translate(x, 0.62, z));
      push(p, "yellow", new THREE.CylinderGeometry(0.72, 0.72, 0.52, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76).rotateX(Math.PI / 2).translate(x, 0.66, z));
    }
  }
  // the driver's cab, low and long-nosed
  push(p, "yellow", profile([[3.75, 0.75], [5.65, 0.75], [5.75, 1.35], [5.35, 2.3], [3.75, 2.35]], 2.45));
  push(p, "glass", profile([[5.42, 1.48], [5.73, 1.45], [5.42, 2.2], [5.3, 2.22]], 2.1, 0, 0.02));
  push(p, "glass", box(1.05, 0.68, 2.49, 4.72, 1.83, 0, 0.04));
  push(p, "dark", box(0.12, 0.32, 2.3, 5.78, 0.92, 0, 0.04));
  for (const z of [-0.9, 0.9]) push(p, "white", box(0.06, 0.16, 0.34, 5.85, 1.12, z, 0.02));
  for (const z of [-1.4, 1.4]) push(p, "dark", box(0.1, 0.42, 0.2, 5.4, 2.0, z, 0.03));
  // the outriggers, their pads on timber
  for (const x of [-4.75, 0.35])
    for (const z of [-1, 1]) {
      push(p, "yellow", box(0.3, 0.3, 0.7, x, 0.98, z * 1.45, 0.03));
      push(p, "steel", new THREE.CylinderGeometry(0.08, 0.08, 0.85, 12).translate(x, 0.55, z * 1.65), new THREE.CylinderGeometry(0.26, 0.26, 0.06, 18).translate(x, 0.12, z * 1.65));
      push(p, "dark", box(0.75, 0.1, 0.6, x, 0.05, z * 1.6));
    }
  // handrails along the deck, steps up to it, hazard stripes on the tail, the cab's door seams and its beacon
  for (const z of [-1.18, 1.18]) {
    for (let x = -0.2; x <= 2.7; x += 0.72) push(p, "steel", bar(v(x, 1.48, z), v(x, 2.25, z), 0.018, 6));
    for (const y of [1.87, 2.25]) push(p, "steel", bar(v(-0.2, y, z), v(2.68, y, z), 0.018, 6));
    for (const y of [0.5, 0.8, 1.1]) push(p, "dark", box(0.5, 0.04, 0.2, 0.95, y, z * 1.02));
    for (const x of [4.15, 5.28]) push(p, "dark", box(0.018, 1.25, 0.012, x, 1.52, z * 1.04));
    push(p, "dark", box(0.18, 0.04, 0.03, 4.32, 1.36, z * 1.05), box(7.4, 0.07, 0.02, -1.2, 1.3, z * 1.064));
  }
  for (let k = 0; k < 6; k++) push(p, k % 2 ? "white" : "red", box(0.02, 0.3, 0.4, -5.29, 1.15, -1 + k * 0.4));
  push(p, "red", new THREE.CylinderGeometry(0.09, 0.1, 0.18, 12).translate(4.4, 2.46, 0.6));
  // the turning body: counterweight, engine cover with its louvres, the operator's cab
  push(p, "steel", new THREE.CylinderGeometry(0.85, 0.95, 0.24, 28).translate(-1.2, 1.6, 0));
  push(p, "yellow", box(3.5, 0.85, 1.1, -2, 2.15, -0.55, 0.08), box(1.1, 0.5, 2.3, -1.1, 1.95, 0, 0.06));
  push(p, "dark", box(0.85, 1.15, 2.4, -4.1, 2.2, 0, 0.12));
  for (let k = 0; k < 7; k++) push(p, "dark", box(0.05, 0.5, 0.03, -3.2 + k * 0.16, 2.2, -1.11));
  push(p, "yellow", profile([[-0.55, 1.75], [1.15, 1.75], [1.25, 2.3], [0.85, 3.35], [-0.55, 3.4]], 0.95, 0.75));
  push(p, "glass", profile([[1.02, 1.95], [1.27, 2.3], [0.9, 3.25], [0.75, 3.25]], 0.78, 0.75, 0.02), box(0.95, 0.85, 0.99, 0.12, 2.82, 0.75, 0.04));
  // the boom: a box section in four stages about its pivot, raised 60 degrees
  const pivot = v(-3.1, 2.75, 0);
  const a = (60 * Math.PI) / 180;
  const along = (d: number, up = 0) => v(pivot.x + Math.cos(a) * d - Math.sin(a) * up, pivot.y + Math.sin(a) * d + Math.cos(a) * up, 0);
  const stage = (d0: number, d1: number, w: number, h: number, part: Part) => {
    const c = along((d0 + d1) / 2);
    push(p, part, new RoundedBoxGeometry(d1 - d0, h, w, 2, 0.07).rotateZ(a).translate(c.x, c.y, 0));
  };
  stage(-0.6, 7.4, 0.68, 0.86, "yellow");
  stage(7.2, 11.6, 0.56, 0.72, "yellow");
  stage(11.4, 15.2, 0.45, 0.6, "yellow");
  stage(15, 18.2, 0.35, 0.48, "yellow");
  for (const [d, w, h] of [[7.4, 0.76, 0.94], [11.6, 0.63, 0.79], [15.2, 0.51, 0.66]] as const) stage(d - 0.12, d + 0.04, w, h, "dark");
  push(p, "steel", bar(v(-0.7, 2.0, 0), along(2.2, -0.45).lerp(along(4.2, -0.45), 0.6), 0.1, 12), bar(v(-0.7, 2.0, 0), v(-0.7, 2.0, 0).lerp(along(3.4, -0.45), 0.55), 0.16, 14));
  // the head, its sheaves, the falls and the hook block
  const head = along(18.3, -0.1);
  push(p, "dark", box(0.5, 0.75, 0.5, head.x, head.y, 0, 0.05));
  for (const z of [-0.12, 0.12]) push(p, "steel", new THREE.CylinderGeometry(0.26, 0.26, 0.06, 20).rotateX(Math.PI / 2).translate(head.x + 0.25, head.y - 0.1, z));
  const hookY = 9;
  for (const z of [-0.12, 0.12]) push(p, "dark", bar(v(head.x + 0.45, head.y - 0.1, z), v(head.x + 0.45, hookY + 0.4, z), 0.018, 5));
  push(p, "red", box(0.42, 0.62, 0.34, head.x + 0.45, hookY + 0.15, 0, 0.08));
  push(p, "steel", new THREE.TorusGeometry(0.16, 0.045, 8, 18, Math.PI * 1.45).rotateZ(-Math.PI * 0.95).translate(head.x + 0.45, hookY - 0.35, 0));
  push(p, "dark", bar(along(-0.4, 0.52), along(18.2, 0.42), 0.02, 5));
  return p;
}

/** The recovery vehicle of a permanent circuit: a red telescopic handler, its boom out low over the front with a hook. */
export function telehandler(): Parts {
  const p: Parts = {};
  push(p, "dark", box(4.9, 0.45, 1.15, 0, 0.95, 0, 0.05));
  push(p, "red", profile([[-2.75, 0.85], [-1.1, 0.85], [-1.1, 1.75], [-2.35, 1.85], [-2.75, 1.5]], 1.1), box(2.3, 0.75, 0.62, 0.05, 1.35, -0.86, 0.08));
  for (const x of [-1.65, 1.65])
    for (const z of [-0.98, 0.98]) {
      push(p, "tyre", new THREE.TorusGeometry(0.42, 0.21, 12, 26).scale(1, 1, 1.05).translate(x, 0.63, z));
      for (let k = 0; k < 16; k++) push(p, "tyre", box(0.1, 0.06, 0.42, 0, 0.63, 0).rotateZ((k / 16) * Math.PI * 2).translate(x, 0.63, z));
      push(p, "white", new THREE.CylinderGeometry(0.34, 0.3, 0.28, 18).rotateX(Math.PI / 2).translate(x, 0.63, z));
      push(p, "steel", new THREE.CylinderGeometry(0.13, 0.13, 0.42, 12).rotateX(Math.PI / 2).translate(x, 0.63, z));
      push(p, "dark", new THREE.CylinderGeometry(0.74, 0.74, 0.5, 18, 1, true, Math.PI * 0.62, Math.PI * 0.76).rotateX(Math.PI / 2).translate(x, 0.68, z));
    }
  // the cab: glass in a dark frame under a red roof, its door on the near side
  push(p, "dark", profile([[-0.75, 0.95], [0.95, 0.95], [1.05, 1.35], [-0.75, 1.35]], 0.86, 0.74));
  push(p, "glass", profile([[-0.68, 1.35], [0.98, 1.35], [0.72, 2.42], [-0.62, 2.42]], 0.78, 0.74, 0.02));
  for (const z of [0.33, 1.15]) {
    push(p, "dark", bar(v(1.02, 1.33, z), v(0.74, 2.45, z), 0.035, 6), bar(v(-0.72, 1.33, z), v(-0.64, 2.45, z), 0.035, 6), bar(v(0.12, 1.33, z), v(0.12, 2.45, z), 0.025, 6));
  }
  push(p, "red", box(1.6, 0.1, 0.95, 0.05, 2.48, 0.74, 0.03));
  push(p, "yellow", new THREE.CylinderGeometry(0.07, 0.08, 0.16, 12).translate(-0.4, 2.6, 0.74));
  // the boom, two stages from a pivot at the back, 24 degrees up, on its ram
  const a = (24 * Math.PI) / 180;
  const along = (d: number, up = 0) => v(-2.1 + Math.cos(a) * d - Math.sin(a) * up, 1.9 + Math.sin(a) * d + Math.cos(a) * up, -0.12);
  const stage = (d0: number, d1: number, w: number, h: number, part: Part) => push(p, part, new RoundedBoxGeometry(d1 - d0, h, w, 2, 0.04).rotateZ(a).translate(along((d0 + d1) / 2).x, along((d0 + d1) / 2).y, -0.12));
  stage(-0.3, 3.9, 0.36, 0.42, "red");
  stage(3.8, 6.4, 0.27, 0.32, "steel");
  stage(3.82, 3.98, 0.42, 0.48, "dark");
  push(p, "dark", box(0.5, 0.8, 0.5, -2.1, 1.75, -0.12, 0.05));
  push(p, "steel", bar(v(-0.6, 1.25, -0.12), along(2.2, -0.2), 0.07, 10));
  const head = along(6.4);
  push(p, "dark", box(0.22, 0.75, 0.7, head.x + 0.05, head.y - 0.2, -0.12, 0.03), bar(v(head.x + 0.2, head.y - 0.4, -0.12), v(head.x + 0.2, head.y - 1.2, -0.12), 0.02, 5));
  push(p, "steel", new THREE.TorusGeometry(0.13, 0.035, 8, 16, Math.PI * 1.45).rotateZ(-Math.PI * 0.95).translate(head.x + 0.2, head.y - 1.33, -0.12));
  return p;
}

const SCREEN = { w: 8.4, h: 4.7, foot: 4.9 };
/** An LED wall between two lattice towers, high enough to be seen over the catch fence. */
export function bigScreen(): Parts {
  const p: Parts = {};
  const { w, h, foot } = SCREEN;
  const mid = foot + h / 2;
  push(p, "dark", box(w + 0.3, h + 0.3, 0.28, 0, mid, 0, 0.04));
  push(p, "screen", new THREE.PlaneGeometry(w, h).translate(0, mid, 0.146));
  // the cabinets' backs: eight across, five up
  for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) push(p, "steel", box(w / 8 - 0.12, h / 5 - 0.12, 0.05, -w / 2 + (w / 8) * (i + 0.5), foot + (h / 5) * (j + 0.5), -0.16));
  const top = foot + h + 0.6;
  for (const sx of [-1, 1]) {
    const cx = sx * (w / 2 - 0.9);
    const r = 0.2;
    const c = (kx: number, kz: number, y: number) => v(cx + kx * r, y, -0.62 + kz * r);
    for (const [kx, kz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) push(p, "steel", bar(c(kx, kz, 0.2), c(kx, kz, top), 0.028, 6));
    for (let y = 0.4, n = 0; y < top - 0.5; y += 0.5, n++)
      for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
        const [q, s] = n % 2 ? [a, b] : [b, a];
        push(p, "steel", bar(c(q[0], q[1], y), c(s[0], s[1], y + 0.5), 0.014, 4));
      }
    // the feet, weighted with concrete, and a brace back to them
    push(p, "white", box(1.5, 0.55, 1.4, cx, 0.27, -0.85, 0.04));
    push(p, "steel", bar(v(cx, foot, -0.8), v(cx, 0.55, -1.45), 0.045, 8));
  }
  for (const y of [foot - 0.25, top - 0.2]) push(p, "steel", bar(v(-w / 2 + 0.9, y, -0.62), v(w / 2 - 0.9, y, -0.62), 0.05, 8));
  return p;
}

/** The FIA's light panel on its pole, over the top of the fence. */
export function lightPanel(): Parts {
  const p: Parts = {};
  push(p, "steel", bar(v(0, 0, 0), v(0, 4.9, 0), 0.045, 10));
  push(p, "dark", box(1.15, 0.85, 0.16, 0, 4.75, 0.06, 0.03), box(1.25, 0.05, 0.42, 0, 5.2, 0.2));
  push(p, "led", new THREE.PlaneGeometry(1.02, 0.72).translate(0, 4.75, 0.145));
  return p;
}

/** A 5 m white marquee with a peaked roof, open in front, a bar inside. */
export function marquee(): Parts {
  const p: Parts = {};
  const half = 2.5;
  for (const x of [-1, 1]) for (const z of [-1, 1]) push(p, "steel", bar(v(x * (half - 0.06), 0, z * (half - 0.06)), v(x * (half - 0.06), 2.6, z * (half - 0.06)), 0.045, 8));
  // cloth pulled up to a point: each side sags from the peak to the eaves
  const n = 10;
  for (let side = 0; side < 4; side++) {
    const roof = new THREE.PlaneGeometry(2, 1, 1, n);
    const at = roof.getAttribute("position");
    for (let k = 0; k < at.count; k++) {
      const up = at.getY(k) + 0.5;
      const r = half * (1 - up) + 0.07 * up;
      at.setXYZ(k, at.getX(k) * r, 2.6 + 2.1 * up ** 1.9, r);
    }
    roof.computeVertexNormals();
    push(p, "canvas", roof.rotateY((side * Math.PI) / 2));
  }
  for (const [w, d, x, z] of [[5, 0.03, 0, half], [5, 0.03, 0, -half], [0.03, 5, half, 0], [0.03, 5, -half, 0]]) push(p, "canvas", box(w, 0.36, d, x, 2.44, z));
  push(p, "canvas", box(4.9, 2.3, 0.03, 0, 1.15, -half + 0.05));
  push(p, "dark", box(3.6, 0.06, 0.7, 0, 1.1, -1.4));
  push(p, "white", box(3.4, 1.05, 0.55, 0, 0.54, -1.4, 0.03));
  return p;
}

const canvas = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/** What the big screens show: the timing, and the circuit drawn from its own centre line. */
export function screenPicture(line: [number, number][]): THREE.CanvasTexture {
  return canvas(1024, 572, (g) => {
    g.fillStyle = "#0c1116";
    g.fillRect(0, 0, 1024, 572);
    g.fillStyle = "#ff6a13";
    g.fillRect(0, 0, 1024, 78);
    g.fillStyle = "#0a0d10";
    g.font = "italic 900 56px Archivo, Arial, sans-serif";
    g.textBaseline = "middle";
    g.fillText("LAPDLE", 28, 43);
    g.font = "800 38px Archivo, Arial, sans-serif";
    g.textAlign = "right";
    g.fillText("DAILY QUALI", 996, 42);
    const chips = ["#ff6a13", "#1d6fd6", "#d6261d", "#14a89a", "#f2c500", "#e9e6df", "#7a3cd0", "#2f9a48"];
    chips.forEach((colour, k) => {
      const y = 116 + k * 57;
      g.fillStyle = k % 2 ? "#151c23" : "#1b242d";
      g.fillRect(28, y - 25, 400, 51);
      g.fillStyle = colour;
      g.fillRect(28, y - 25, 9, 51);
      g.fillStyle = "#f4f3ef";
      g.font = "800 34px Archivo, Arial, sans-serif";
      g.textAlign = "left";
      g.fillText(`P${k + 1}`, 56, y + 2);
      g.textAlign = "right";
      g.fillText(k ? `+0.${String(87 + k * 113).padStart(3, "0")}` : "1:10.970", 412, y + 2);
    });
    const xs = line.map((p) => p[0]);
    const ys = line.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min(500 / (x1 - x0), 410 / (y1 - y0));
    g.lineJoin = "round";
    for (const [w, c] of [[17, "#f4f3ef"], [8, "#0c1116"]] as const) {
      g.beginPath();
      for (const [x, y] of line) g.lineTo(728 + (x - (x0 + x1) / 2) * k, 325 - (y - (y0 + y1) / 2) * k);
      g.closePath();
      g.lineWidth = w;
      g.strokeStyle = c;
      g.stroke();
    }
  });
}

/** The light panel's face: rows of green diodes, the track is clear. */
export const ledPicture = () =>
  canvas(256, 180, (g) => {
    g.fillStyle = "#04100a";
    g.fillRect(0, 0, 256, 180);
    g.fillStyle = "#35ff78";
    for (let x = 8; x < 256; x += 12) for (let y = 8; y < 180; y += 12) g.fillRect(x - 4, y - 4, 8, 8);
  });

/** three's transform for a thing at a site, turned by `turn` towards the traffic coming at it (`way`: the lap's direction there) */
export function siteMatrix(s: Site, ground: number, turn: number, way: [number, number], out = new THREE.Matrix4()): THREE.Matrix4 {
  const withX = Math.sign(way[0] * s.ny - way[1] * s.nx) || 1;
  return out.makeRotationY(Math.atan2(-s.nx, s.ny) - withX * turn).setPosition(s.x, ground, -s.y);
}
