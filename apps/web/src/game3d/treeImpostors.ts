import * as THREE from "three";
import { loadPicture } from "./textures";
import meta from "./assets/impostors/trees.json";
import plane from "./assets/impostors/plane.webp?url";
import maple from "./assets/impostors/maple.webp?url";
import spruce from "./assets/impostors/spruce.webp?url";
import olive from "./assets/impostors/olive.webp?url";
import cypress from "./assets/impostors/cypress.webp?url";
import { FLORA_BY_TRACK, type Flora } from "../game/trees";

/**
 * Trees from Tevy's CC0 models (tevy.dev: plane tree, sugar maple, Norway spruce, olive, Italian cypress), baked by
 * dev/bake-trees.html into impostor atlases: each tree lit as the circuit lights it and photographed from 12 x 12
 * directions over the upper hemisphere. Here each tree is a single quad turned to
 * the camera; its fragment shader finds where the camera stands on the hemi-octahedral grid, takes the four nearest
 * photographs, projects the quad's point into each of them and blends them by how near they are. From any side and
 * any height the tree looks like the model, for two triangles.
 */
const URLS = { plane, maple, spruce, olive, cypress };
export type TreeKind = keyof typeof URLS;
/** what grows round a circuit: two broadleaf trees at most and one conifer (three atlases, for the graphics memory) */
const KINDS: Record<Flora, { broad: TreeKind[]; conifer?: TreeKind }> = {
  temperate: { broad: ["plane", "maple"], conifer: "spruce" },
  conifer: { broad: ["plane", "maple"], conifer: "spruce" },
  mixed: { broad: ["plane", "maple"], conifer: "spruce" },
  mediterranean: { broad: ["olive", "plane"], conifer: "cypress" },
  tropical: { broad: ["plane", "maple"] },
  // sea buckthorn and hawthorn (the olive's grey-green, low), and the odd wind-shorn maple
  dunes: { broad: ["olive", "maple"] },
  // central Texas: live oaks and juniper, low and spreading
  oaks: { broad: ["olive", "plane"] },
  // palms (see palms.ts)
  desert: { broad: [] },
};
/** Imola's park and hills: cypresses and columnar poplars among the planes, where the north has spruce */
const OWN: Record<string, (typeof KINDS)[Flora]> = { imola: { broad: ["plane", "maple"], conifer: "cypress" } };
export const kindsOf = (trackId: string) => OWN[trackId] ?? KINDS[FLORA_BY_TRACK[trackId] ?? "temperate"];
/** The kind of tree to stand for one of the map's, `pick` 0..1. */
export function treeKind(trackId: string, conifer: boolean, pick: number): TreeKind {
  const k = kindsOf(trackId);
  return (conifer && k.conifer) || k.broad[pick < (FLORA_BY_TRACK[trackId] === "dunes" ? 0.94 : 0.5) ? 0 : 1];
}
type Meta = { frames: number; height: number; centreY: number; radius: number };
const META = meta as Record<string, Meta>;

export interface TreeInstance {
  kind: TreeKind;
  /** the foot of the trunk (three's world coordinates) */
  x: number;
  y: number;
  z: number;
  /** the tree's height (m) */
  height: number;
  /** 0..1, for a little variety in tone */
  tint: number;
}

/** A tree's size against its model's. */
export const treeScale = (t: TreeInstance) => t.height / META[t.kind].height;

/** Half a tree's width (m), about, from its kind and height. */
export const treeWidth = (t: TreeInstance) => t.height * (t.kind === "cypress" ? 0.1 : t.kind === "spruce" ? 0.2 : 0.38);

export async function loadTreeAtlases(trackId: string): Promise<Partial<Record<TreeKind, THREE.Texture>>> {
  const { broad, conifer } = kindsOf(trackId);
  const kinds = conifer ? [...broad, conifer] : broad;
  const out: Partial<Record<TreeKind, THREE.Texture>> = {};
  await Promise.all(
    kinds.map(async (k) => {
      const t = await loadPicture(URLS[k]);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      out[k] = t;
    }),
  );
  return out;
}

/** no two trees in a wood are the same green: from a deep one to a yellow olive (`tint` 0..1), and from dark to light */
const DEEP = [0.8, 0.86, 0.8] as const;
const OLIVE = [1.4, 1.16, 0.66] as const;
export const treeTone = (tint: number) => DEEP.map((v, i) => v + (OLIVE[i] - v) * tint) as [number, number, number];

/** a fixed noise over the screen, the same for the models and the photographs, so one starts where the other ends */
export const DITHER = /* glsl */ `float treeDither(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(0.06711056, 0.00583715)))); }`;
const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 iPos;
attribute float iScale;
attribute float iTint;
attribute float iHide;
uniform float uCentreY;
uniform float uRadius;
#ifdef SHADE
uniform vec3 uSun;
#endif
varying float vFade;
varying vec3 vWorld;
varying vec3 vCentre;
varying float vR;
varying vec3 vDir;
varying float vTint;
void main() {
  vec3 centre = iPos + vec3(0.0, uCentreY * iScale, 0.0);
  vFade = iHide;
  float r = uRadius * iScale;
  vec3 d = cameraPosition - centre;
  d.y = max(d.y, 0.0);
  d = normalize(d + vec3(0.0, 1e-4, 0.0));
#ifdef SHADE
  d = uSun; // the shadow is the tree as the sun sees it
#endif
  vec3 fwd = -d;
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0));
  vec3 up = cross(right, fwd);
  vec3 world = centre + (position.x * right + position.y * up) * r;
  vWorld = world;
  vCentre = centre;
  vR = r;
  vDir = d;
  vTint = iTint;
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uMap;
uniform float uFrames;
uniform vec3 uGrade;
uniform vec3 uSun;
varying float vFade;
${DITHER}
varying vec3 vWorld;
varying vec3 vCentre;
varying float vR;
varying vec3 vDir;
varying float vTint;

vec3 hemiOctDir(vec2 uv) {
  float x = uv.x * 2.0 - 1.0;
  float z = uv.y * 2.0 - 1.0;
  float px = (x + z) * 0.5;
  float pz = (x - z) * 0.5;
  return normalize(vec3(px, 1.0 - abs(px) - abs(pz), pz));
}
vec2 hemiOctUV(vec3 d) {
  vec2 p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  return vec2(p.x + p.y, p.x - p.y) * 0.5 + 0.5;
}
vec4 frameSample(vec2 cell) {
  vec3 d = hemiOctDir(cell / (uFrames - 1.0));
  vec3 fwd = -d;
  vec3 up0 = abs(d.y) > 0.999 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
  vec3 right = normalize(cross(fwd, up0));
  vec3 up = cross(right, fwd);
  vec3 rel = vWorld - vCentre;
  vec2 local = vec2(dot(rel, right), dot(rel, up)) / vR * 0.5 + 0.5;
  // taken before the early return: past it the neighbouring pixels have none, and the frame's edge drew dashes on the sky
  vec2 gx = dFdx(local) / uFrames;
  vec2 gy = dFdy(local) / uFrames;
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) return vec4(0.0);
  vec2 atlas = vec2((cell.x + local.x) / uFrames, 1.0 - (cell.y + 1.0 - local.y) / uFrames);
  vec4 s = textureGrad(uMap, atlas, gx, gy);
  // premultiplied, so blending a frame's edge with an empty neighbour keeps the colour
  return vec4(s.rgb * s.a, s.a);
}
// value noise in the tree's own space: its leaves
float leafHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float leaves(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec4 x = vec4(leafHash(i), leafHash(i + vec3(0, 1, 0)), leafHash(i + vec3(0, 0, 1)), leafHash(i + vec3(0, 1, 1)));
  vec4 y = vec4(leafHash(i + vec3(1, 0, 0)), leafHash(i + vec3(1, 1, 0)), leafHash(i + vec3(1, 0, 1)), leafHash(i + vec3(1, 1, 1)));
  x = mix(x, y, f.x);
  return mix(mix(x.x, x.y, f.y), mix(x.z, x.w, f.y), f.z);
}
void main() {
  vec2 g = clamp(hemiOctUV(vDir), 0.0, 1.0) * (uFrames - 1.0);
  vec2 c0 = floor(g);
  vec2 c1 = min(c0 + 1.0, vec2(uFrames - 1.0));
  vec2 f = g - c0;
#ifdef SHADE
  // the sun stands still, so the nearest photograph does
  if (frameSample(c0 + step(0.5, f) * (c1 - c0)).a < 0.34) discard;
  gl_FragColor = vec4(1.0);
  return;
#endif
  vec4 a = frameSample(c0);
  vec4 b = frameSample(vec2(c1.x, c0.y));
  vec4 c = frameSample(vec2(c0.x, c1.y));
  vec4 e = frameSample(c1);
  vec4 col = mix(mix(a, b, f.x), mix(c, e, f.x), f.y);
  // the photographs are soft from close by, and four of them blended softer still: sprays of leaves drawn over them, as
  // fine as the screen can show, that also break up the crown's edge
  vec3 at = vWorld - vCentre;
  float px = length(fwidth(at));
  float crisp = 1.0 - smoothstep(0.12, 0.5, px);
  float spray = crisp > 0.0 ? (leaves(at * 4.6) * 0.6 + leaves(at * 9.7 + 5.0) * 0.4 - 0.5) * crisp : 0.0;
  if (col.a < 0.36 + spray * 0.9 || treeDither(gl_FragCoord.xy) < vFade) discard;
  // back to straight colour; a little variety from tree to tree
  vec3 rgb = col.rgb / max(col.a, 1e-3) * uGrade;
  // (the trunk keeps its bark)
  float leafy = smoothstep(0.0, 0.25, rgb.g / max(rgb.r, 1e-3) - 1.0);
  rgb *= mix(vec3(1.0), mix(vec3(${DEEP}), vec3(${OLIVE}), vTint) * max(0.2, 1.0 + 1.5 * spray), leafy);
  // a trunk stands in the shade of its own crown, and of the wood behind it
  rgb *= mix(vec3(1.0), vec3(0.4, 0.38, 0.34), (1.0 - leafy) * (1.0 - smoothstep(-0.45, 0.0, at.y / vR)));
  // a sunny day: the photographs are lit from one fixed side, so the crown is lit again as a dome by the real
  // sun, and against the light its leaves glow through instead of standing black on the sky
  if (dot(uSun, uSun) > 0.0) {
    vec3 n = normalize((vWorld - vCentre) / vR + vDir * 0.6 + vec3(0.0, 0.2, 0.0));
    float against = pow(max(dot(-vDir, uSun), 0.0), 2.0);
    vec3 leaf = rgb * vec3(2.9, 2.5, 2.1) + vec3(0.012, 0.014, 0.007);
    rgb = leaf * (0.6 + 0.8 * max(dot(n, uSun), 0.0)) + leaf * vec3(0.95, 1.1, 0.4) * against * 0.8;
  } else {
    // under cloud the light comes from the whole sky: the crown's top is lighter than its underside
    vec3 n = normalize((vWorld - vCentre) / vR + vDir * 0.5);
    rgb *= mix(1.0, 0.62 + 0.72 * smoothstep(-0.6, 0.95, n.y), leafy);
  }
  // leaves photograph greyer than their paint (nearTrees.ts takes the same)
  rgb = mix(vec3(dot(rgb, vec3(0.2126, 0.7152, 0.0722))), rgb, 0.62);
  gl_FragColor = vec4(rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** One instanced mesh per kind of tree: a quad each, turned to the camera in the shader. `sun`: its direction on a sunny day; `cast`: they throw shadows. */
export function buildTreeImpostors(trees: TreeInstance[], atlases: Partial<Record<TreeKind, THREE.Texture>>, grade: [number, number, number] = [1, 1, 1], sun?: THREE.Vector3, cast = false): { group: THREE.Group; hide(t: TreeInstance, by: number): void; dispose(): void } {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const place = new Map<TreeInstance, { hidden: THREE.InstancedBufferAttribute; k: number }>();
  for (const kind of Object.keys(atlases) as TreeKind[]) {
    const mine = trees.filter((t) => t.kind === kind);
    if (!mine.length) continue;
    const m = META[kind];
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    geo.index = quad.index;
    geo.setAttribute("position", quad.getAttribute("position"));
    const pos = new Float32Array(mine.length * 3);
    const scale = new Float32Array(mine.length);
    const tint = new Float32Array(mine.length);
    mine.forEach((t, k) => {
      pos.set([t.x, t.y, t.z], k * 3);
      scale[k] = treeScale(t);
      tint[k] = t.tint;
    });
    geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute("iScale", new THREE.InstancedBufferAttribute(scale, 1));
    geo.setAttribute("iTint", new THREE.InstancedBufferAttribute(tint, 1));
    const hidden = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iHide", hidden);
    mine.forEach((t, k) => place.set(t, { hidden, k }));
    geo.instanceCount = mine.length;
    // the bounds of the whole forest, for culling
    geo.boundingSphere = new THREE.Sphere();
    const box = new THREE.Box3();
    for (const t of mine) box.expandByPoint(new THREE.Vector3(t.x, t.y, t.z));
    box.expandByScalar(m.radius * 3);
    box.getBoundingSphere(geo.boundingSphere);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null }, uFrames: { value: m.frames }, uCentreY: { value: m.centreY }, uRadius: { value: m.radius }, uGrade: { value: new THREE.Vector3(...grade) }, uSun: { value: sun ?? new THREE.Vector3() } }]),
      fog: true,
      side: THREE.DoubleSide,
    });
    mat.uniforms.uMap.value = atlases[kind]!;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    if (sun && cast) {
      // (a tree keeps its photograph's shadow when its model stands in for it)
      const shade = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: { SHADE: "" }, uniforms: { ...mat.uniforms }, side: THREE.DoubleSide });
      mesh.castShadow = true;
      mesh.customDepthMaterial = shade;
      disposables.push(shade);
    }
    group.add(mesh);
    disposables.push(geo, quad, mat);
  }
  return {
    group,
    /** leaves a tree's photograph out, from 0 (all there) to 1 (gone): its 3D model stands there instead (nearTrees.ts) */
    hide(t, by) {
      const { hidden, k } = place.get(t)!;
      hidden.setX(k, by);
      hidden.addUpdateRange(k, 1);
      hidden.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
