import * as THREE from "three";
import { bridged } from "./flyover";

/**
 * The dynamic racing line of the F1 games: arrows on the road ahead of the car, coloured by how fast the car is going
 * now against how fast it may pass each point: green on the power, yellow ease off, red brake. A faster car sees the
 * red start earlier; slow down enough and it turns green.
 */

/** The red is a little early, as in the games (m): the line is a guide, and braking by eye can still beat it. */
const BRAKE_LEAD = 14;
/** The yellow comes before the red (m). */
const LIFT_LEAD = 45;
/** over the speed for a point by this much before it colours: the car sits right on its own speed all lap */
export const RED_FROM = 1.02;

export interface LinePoints {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** metres along, one per point */
  s: ArrayLike<number>;
  /** the speed for each point (m/s), braking for what comes after it included */
  v: ArrayLike<number>;
  /** the lap's length, when the line is a loop */
  length?: number;
}

/** The most the car may be doing at each point before the line turns yellow, then red: the slowest within the lead ahead. */
export function lineLimits({ s, v, length }: LinePoints): { lift: number[]; brake: number[] } {
  const n = s.length;
  const slowest = (lead: number) =>
    Array.from({ length: n }, (_, i) => {
      let min = v[i];
      for (let k = 1; k < n; k++) {
        const j = i + k;
        if (j >= n && !length) break;
        const d = s[j % n] + (j >= n ? length! : 0) - s[i];
        if (d > lead) break;
        min = Math.min(min, v[j % n]);
      }
      return min;
    });
  return { lift: slowest(LIFT_LEAD), brake: slowest(BRAKE_LEAD) };
}

const VERT = /* glsl */ `
attribute float aDist;
attribute float aSide;
attribute vec2 aLimit;
uniform float uCar;
uniform float uLength;
varying float vDist;
varying float vSide;
varying float vAhead;
varying vec2 vLimit;
void main() {
  vDist = aDist;
  vSide = aSide;
  vAhead = mod(aDist - uCar, uLength);
  vLimit = aLimit;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform float uSpeed;
varying float vDist;
varying float vSide;
varying float vAhead;
varying vec2 vLimit;
void main() {
  // arrows 4 m apart, pointing the way the car goes; far off they blend into a band
  float phase = (vDist - (1.0 - abs(vSide)) * 1.5) / 4.0;
  float w = fwidth(phase);
  float f = fract(phase);
  float arrow = smoothstep(0.0, w, f) * (1.0 - smoothstep(0.5, 0.5 + w, f));
  arrow = mix(arrow, 0.55, smoothstep(0.35, 0.9, w));
  float edge = 1.0 - smoothstep(0.9, 1.0, abs(vSide));
  float fade = smoothstep(2.5, 6.0, vAhead) * (1.0 - smoothstep(100.0, 160.0, vAhead));
  float alpha = arrow * edge * fade * 0.95;
  if (alpha < 0.01) discard;
  float yellow = smoothstep(1.005, 1.03, uSpeed / vLimit.x);
  float red = smoothstep(${(RED_FROM - 0.01).toFixed(3)}, ${(RED_FROM + 0.01).toFixed(3)}, uSpeed / vLimit.y);
  vec3 col = mix(mix(vec3(0.02, 0.75, 0.16), vec3(0.95, 0.62, 0.0), yellow), vec3(0.9, 0.02, 0.015), red);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The line as a ribbon 1.4 m wide on the ground; update() each frame with where the car is along it and its speed (m/s). */
export function buildRaceLine(p: LinePoints, ground: (x: number, y: number) => number) {
  const { lift, brake } = lineLimits(p);
  const n = p.s.length;
  const pos: number[] = [];
  const high: number[] = [];
  const dist: number[] = [];
  const side: number[] = [];
  const limit: number[] = [];
  const idx: number[] = [];
  let last = -Infinity;
  for (let i = 1; i < n - 1; i++) {
    if (p.s[i] - last < 1.2 && i < n - 2) continue;
    last = p.s[i];
    const dx = p.x[i + 1] - p.x[i - 1];
    const dy = p.y[i + 1] - p.y[i - 1];
    const len = Math.hypot(dx, dy) || 1;
    for (const k of [1, -1]) {
      const x = p.x[i] - (dy / len) * 0.7 * k;
      const y = p.y[i] + (dx / len) * 0.7 * k;
      pos.push(x, 0, -y);
      high.push(ground(x, y) + 0.05);
      dist.push(p.s[i]);
      side.push(k);
      limit.push(lift[i], brake[i]);
    }
  }
  bridged(high, dist, 2).forEach((h, k) => (pos[k * 3 + 1] = h));
  for (let k = 0; k + 3 < dist.length; k += 2) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aDist", new THREE.Float32BufferAttribute(dist, 1));
  geo.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
  geo.setAttribute("aLimit", new THREE.Float32BufferAttribute(limit, 2));
  geo.setIndex(idx);
  const uniforms = { uCar: { value: 0 }, uSpeed: { value: 0 }, uLength: { value: p.length ?? 1e6 } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  return {
    mesh,
    update(car: number, speed: number) {
      uniforms.uCar.value = car;
      uniforms.uSpeed.value = speed;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
