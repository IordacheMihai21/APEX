import * as THREE from "three";
import { yieldIfLong } from "./quiet";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type StandParts, buildCrowd } from "./grandstand";

/** the noise and the meadow's colour, shared by the ground and the blades standing on it so the two match */
export function grassShader(sh: { vertexShader: string; fragmentShader: string }, sunny: boolean, dunes = false) {
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nattribute float trackDist;\nvarying float vTrackDist;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTrackDist = trackDist;");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vTrackDist;\nfloat gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat gNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y); }")
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
        float band = vTrackDist / 7.5;
        float stripe = smoothstep(0.42, 0.58, abs(fract(band) - 0.5) * 2.0);
        float near = 1.0 - smoothstep(60.0, 95.0, vTrackDist);
        diffuseColor.rgb *= mix(1.0, 0.9 + 0.17 * stripe, near * step(9.0, vTrackDist));
        // a meadow isn't one colour: drier and lusher patches over tens of metres, and greyer, duller with distance
        vec2 gp = vMapUv;
        float lush = gNoise(gp * 0.035) * 0.65 + gNoise(gp * 0.11) * 0.35;
        diffuseColor.rgb *= 0.7 + 0.45 * lush;
        // clumps a metre or two across, and tufts within them
        float clump = gNoise(gp * 1.7) * 0.6 + gNoise(gp * 5.3) * 0.4;
        diffuseColor.rgb *= 0.74 + 0.52 * clump;
        float dry = smoothstep(0.45, 0.8, gNoise(gp * 0.31 + 7.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), 0.3 + 0.14 * smoothstep(80.0, 400.0, vTrackDist));
        ${sunny ? "diffuseColor.rgb *= mix(vec3(0.97, 0.92, 0.88), vec3(1.16, 1.0, 0.84), dry);" : ""}
        ${
          // the dunes: past the mown verge, bare sand breaks through the marram grass in patches
          dunes
            ? `float bare = gNoise(gp * 0.042 + 3.0) * 0.55 + gNoise(gp * 0.17) * 0.3 + gNoise(gp * 1.1) * 0.15;
        float sandy = smoothstep(0.52, 0.66, bare) * smoothstep(12.0, 30.0, vTrackDist);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.37, 0.235) * (0.82 + 0.3 * gNoise(gp * 2.3)), sandy * 0.9);`
            : ""
        }`,
    );
}

/**
 * Blades of grass let the sun through: seen against it they shine yellow-green. It follows the direct light, so grass in
 * the shade stays dark. `share`: how much of a point is grass, and how thin (a shader expression).
 */
export function sunThroughGrass(sh: { uniforms: Record<string, { value: unknown }>; fragmentShader: string }, sun: THREE.Vector3, share: string) {
  sh.uniforms.uGrassSun = { value: sun };
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform vec3 uGrassSun;")
    .replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
        float through = pow(max(dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(uGrassSun, 0.0)).xyz)), 0.0), 3.0) * (${share});
        reflectedLight.directDiffuse *= 1.0 + through * vec3(1.35, 1.5, 0.35);`,
    );
}

const BLADES = 14;
const RADIUS = 0.3;
/** how far from the camera blades are drawn (m) */
const FAR = 70;

/** A tuft of mown grass: single-triangle blades round a point, `position` their shape and `uv.y` how far up each vertex is. */
function tuft(): THREE.BufferGeometry {
  let seed = 4177;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let b = 0; b < BLADES; b++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * RADIUS;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const face = rnd() * Math.PI;
    const w = 0.009 + rnd() * 0.008;
    const h = 0.09 + rnd() * 0.1;
    const lean = rnd() * Math.PI * 2;
    const bend = h * (0.2 + rnd() * 0.5);
    pos.push(x - Math.cos(face) * w, 0, z - Math.sin(face) * w, x + Math.cos(face) * w, 0, z + Math.sin(face) * w, x + Math.cos(lean) * bend, h, z + Math.sin(lean) * bend);
    uv.push(0, 0, 1, 0, 0.5, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** where one tuft stands (three's world), the ground's own tint there and its distance from the track */
export type Tuft = { x: number; y: number; z: number; tint: [number, number, number]; dist: number };

/**
 * The verges' grass as blades: one instanced mesh per stretch, drawn only near the camera (THREE.LOD) and shrinking into
 * the ground before it goes, over the grass photo in the same colours.
 */
export async function buildVerge(chunks: Tuft[][], ground: THREE.MeshStandardMaterial, sun?: THREE.Vector3, dunes = false): Promise<{ group: THREE.Group; dispose(): void }> {
  const base = tuft();
  const sunny = !!sun;
  const mat = new THREE.MeshStandardMaterial({ map: ground.map, color: ground.color, roughness: 1, vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    grassShader(sh, sunny, dunes);
    if (sun) sunThroughGrass(sh, sun, "0.3 + 0.9 * vUp");
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 iPos;\nvarying float vUp;")
      .replace(
        "#include <begin_vertex>",
        `vec3 root = (modelMatrix * vec4(iPos, 1.0)).xyz;
        vMapUv = (mapTransform * vec3(root.x, -root.z, 1.0)).xy;
        vUp = uv.y;
        float turn = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
        vec3 blade = position * (0.75 + 0.5 * fract(turn * 7.0));
        blade.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * blade.xz;
        blade.y *= 1.0 - smoothstep(${(FAR * 0.45).toFixed(1)}, ${(FAR * 0.85).toFixed(1)}, distance(root, cameraPosition));
        vec3 transformed = iPos + blade;
        vTrackDist = trackDist;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vUp;")
      // dark at the root, where the blades shade each other, light at the tip
      .replace("#include <map_fragment>", "diffuseColor.rgb *= textureLod(map, vMapUv, 5.0).rgb * (0.55 + 0.95 * vUp);")
      // lit as the ground is, whichever way a blade faces
      .replace("#include <normal_fragment_maps>", "normal = normalize(vNormal);");
  };
  mat.customProgramCacheKey = () => `lapdle-verge-${sunny}-${dunes}`;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [base];
  for (const list of chunks) {
    if (!list.length) continue;
    await yieldIfLong();
    const c = list.reduce((a, t) => a.add(new THREE.Vector3(t.x, t.y, t.z)), new THREE.Vector3()).divideScalar(list.length);
    const g = new THREE.InstancedBufferGeometry();
    for (const k of ["position", "uv", "normal"]) g.setAttribute(k, base.getAttribute(k));
    g.instanceCount = list.length;
    const p = new Float32Array(list.length * 3);
    const col = new Float32Array(list.length * 3);
    const d = new Float32Array(list.length);
    let r = 0;
    list.forEach((t, i) => {
      p.set([t.x - c.x, t.y - c.y, t.z - c.z], i * 3);
      col.set(t.tint, i * 3);
      d[i] = t.dist;
      r = Math.max(r, Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z));
    });
    g.setAttribute("iPos", new THREE.InstancedBufferAttribute(p, 3));
    g.setAttribute("color", new THREE.InstancedBufferAttribute(col, 3));
    g.setAttribute("trackDist", new THREE.InstancedBufferAttribute(d, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r + 0.5);
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    const lod = new THREE.LOD();
    lod.position.copy(c);
    lod.addLevel(m, 0);
    lod.addLevel(new THREE.Object3D(), FAR + r);
    group.add(lod);
  }
  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      mat.dispose();
    },
  };
}

export type Spectator = { x: number; y: number; h: number; face: number; pose: "stand" | "sit" };

/** People watching from the grass: the stands' crowd with legs under it, `h` the ground they are on. */
export function buildSpectators(list: Spectator[], rnd: () => number, detail: "full" | "lite", origin: THREE.Vector3, fans?: [string, number][]): { group: THREE.Group; dispose(): void } {
  const people: StandParts["people"] = list.map((p) => ({ ...p, h: p.h + (p.pose === "stand" ? 0.44 : 0.1) }));
  const crowd = buildCrowd(people, rnd, detail, origin, fans);
  const leg = (x: number) => new THREE.CapsuleGeometry(0.075, 0.66, 1, detail === "full" ? 7 : 4).translate(x, -0.4, 0);
  const geo = mergeGeometries([leg(-0.09), leg(0.09)]);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const legs = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  list.forEach((p, i) => {
    const stand = p.pose === "stand";
    // sitting, the legs lie out in front
    q.setFromEuler(e.set(stand ? 0 : -1.45, p.face, 0, "YXZ"));
    m.compose(new THREE.Vector3(p.x - origin.x, p.h + (stand ? 0.84 : 0.14) - origin.y, -p.y - origin.z), q, one);
    legs.setMatrixAt(i, m);
    legs.setColorAt(i, col.set(["#22252c", "#2d3a52", "#3f4a5c", "#6f6656", "#17181b"][Math.floor(rnd() * 5)]));
  });
  legs.computeBoundingSphere();
  legs.receiveShadow = true;
  crowd.group.add(legs);
  return {
    group: crowd.group,
    dispose() {
      crowd.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
