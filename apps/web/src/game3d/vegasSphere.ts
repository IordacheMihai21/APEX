import * as THREE from "three";

/** The Sphere beside the Las Vegas circuit, in the circuit's frame (its outline on OpenStreetMap): 157 m across, 112 m tall. */
export const SPHERE = { x: 330.2, y: 525.8, radius: 78.5, height: 112 };

const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
void main() {
  vN = normal;
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * p;
}`;
// our own picture: slow waves of colour, in rows of round lamps
const FRAG = /* glsl */ `
uniform float uTime;
uniform float uNight;
varying vec3 vN;
varying vec3 vView;
void main() {
  float lat = asin(clamp(vN.y, -1.0, 1.0));
  float lon = atan(vN.z, vN.x);
  float wave = sin(lat * 7.0 + sin(lon * 2.0 + uTime * 0.25) * 1.6 - uTime * 0.5);
  float fine = sin(lat * 16.0 - lon * 3.0 + uTime * 0.7);
  vec3 orange = vec3(1.0, 0.32, 0.04), violet = vec3(0.36, 0.08, 0.85), blue = vec3(0.05, 0.45, 1.0);
  vec3 c = mix(violet, orange, smoothstep(-0.5, 0.7, wave));
  c = mix(c, blue, smoothstep(0.35, 1.0, fine) * 0.7);
  // the lamps, seen only from close by
  vec2 cell = vec2(lon * 60.0 * max(cos(lat), 0.15), lat * 60.0);
  vec2 w = fwidth(cell);
  float dots = mix(1.0, smoothstep(0.5, 0.36, length(fract(cell) - 0.5)) * 1.6, clamp(1.0 - max(w.x, w.y) * 2.0, 0.0, 1.0));
  c *= dots * (0.55 + 0.45 * clamp(vView.z, 0.0, 1.0));
  gl_FragColor = vec4(mix(vec3(0.03) + c * 0.35, c * 1.5, uNight), 1.0);
}`;

export function buildVegasSphere(ground: (x: number, y: number) => number, night: boolean) {
  const base = ground(SPHERE.x, SPHERE.y);
  const geometry = new THREE.SphereGeometry(SPHERE.radius, 64, 40);
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 }, uNight: { value: night ? 1 : 0 } } });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(SPHERE.x, base + SPHERE.height - SPHERE.radius, -SPHERE.y);
  return {
    group: mesh,
    update: (t: number) => void (material.uniforms.uTime.value = t),
    dispose: () => (geometry.dispose(), material.dispose()),
  };
}
