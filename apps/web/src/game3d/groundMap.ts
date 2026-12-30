import * as THREE from "three";
import { loadPicture } from "./textures";

/**
 * The colour of the real ground round a circuit, seen from above (tools/track-builder/src/build-ground.ts): lawns, dry
 * grass, car parks, roads, sand. The ground's own photo gives the blades and the grit, this gives the colour.
 */
const maps = import.meta.glob<string>("../game/ground/*.webp", { query: "?url", import: "default" });

export interface GroundMap {
  texture: THREE.Texture;
  /** west, south, width and height (track metres) of the ground it covers: the height grid's own box */
  box: [number, number, number, number];
  /** its colour at a point (sRGB, 0..1) */
  at(x: number, y: number): [number, number, number];
  /** the colour along its edge (linear), where the land beyond it goes on */
  rim: THREE.Color;
  dispose(): void;
}

/** how much of a colour is plants, not paving or sand: greener than it is blue, and not redder than it is green */
export function plants([r, g, b]: [number, number, number]): number {
  const step = (a: number, z: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (z - a))); return t * t * (3 - 2 * t); };
  return step(0.1, 0.22, (g - b) / Math.max(g, 0.01)) * (1 - step(0.03, 0.07, r - g));
}

/** what a green lawn is multiplied by: a picture from the air sees it through haze, browner than from the road (straw stays straw); `share` of it, less where no warm sun takes the green back */
const LUSH: [number, number, number] = [0.62, 1.0, 0.6];
export function lush(c: [number, number, number], share = 1): number[] {
  const t = Math.min(1, Math.max(0, (c[1] - c[0]) / 0.05)) * plants(c) * share;
  return LUSH.map((k) => 1 + (k - 1) * t);
}

/** @param small a phone: a quarter of the picture's pixels */
export async function loadGroundMap(trackId: string, ground: { box: [number, number, number, number] } | null, small: boolean): Promise<GroundMap | null> {
  const load = maps[`../game/ground/${trackId}.webp`];
  if (!load || !ground) return null;
  try {
    const picture = await loadPicture(await load());
    const img = picture.image as ImageBitmap;
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width >> 1, img.height >> 1];
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let texture = picture;
    if (small) {
      picture.dispose();
      texture = new THREE.CanvasTexture(c);
      texture.flipY = picture.flipY;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const [x0, y0, x1, y1] = ground.box;
    return { texture, box: [x0, y0, x1 - x0, y1 - y0], ...reader(px, c.width, c.height, ground.box, picture.flipY), dispose: () => texture.dispose() };
  } catch {
    return null; // (the plain grass of the circuits without a map)
  }
}

/** @param northFirst whether the picture's first row is the north edge */
export function reader(px: Uint8ClampedArray, w: number, h: number, [x0, y0, x1, y1]: [number, number, number, number], northFirst: boolean): Pick<GroundMap, "at" | "rim"> {
  const pixel = (i: number, j: number): [number, number, number] => {
    const k = (Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))) * 4;
    return [px[k] / 255, px[k + 1] / 255, px[k + 2] / 255];
  };
  const rim = new THREE.Color(0, 0, 0);
  const one = new THREE.Color();
  for (let k = 0; k < 400; k++) {
    const t = Math.floor(k / 4) / 100;
    rim.add(one.setRGB(...(k % 4 < 2 ? pixel(Math.floor(t * w), k % 4 ? h - 1 : 0) : pixel(k % 4 === 2 ? 0 : w - 1, Math.floor(t * h))), THREE.SRGBColorSpace));
  }
  return {
    rim: rim.multiplyScalar(1 / 400),
    at(x, y) {
      const v = (y - y0) / (y1 - y0);
      return pixel(Math.floor(((x - x0) / (x1 - x0)) * w), Math.floor((northFirst ? 1 - v : v) * h));
    },
  };
}

/** The ground's colour from its map, with the grass photo's blades where it's green and the grit of tarmac or sand elsewhere. */
export function groundShader(sh: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }, m: GroundMap, share = 1) {
  sh.uniforms.groundMap = { value: m.texture };
  sh.uniforms.groundBox = { value: new THREE.Vector4(...m.box) };
  sh.uniforms.groundRim = { value: m.rim };
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nattribute float trackDist;\nvarying float vTrackDist;\nvarying vec2 vGround;\nvarying vec4 vSteep;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTrackDist = trackDist;\nvGround = vec2(position.x, -position.z);\nvSteep = vec4(normal, position.y);");
  sh.fragmentShader = sh.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
      varying float vTrackDist;
      varying vec2 vGround;
      varying vec4 vSteep;
      uniform mat3 mapTransform;
      uniform sampler2D groundMap;
      uniform vec4 groundBox;
      uniform vec3 groundRim;
      float gPlants;
      float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y); }`,
    )
    .replace(
      "#include <map_fragment>",
      `// a pixel is 1.6 m: its edges are frayed by a noise finer than that, so a lawn's border isn't a blur up close
      vec2 gFray = vec2(gNoise(vGround * 1.9), gNoise(vGround * 1.9 + 41.0)) - 0.5 + 0.5 * (vec2(gNoise(vGround * 6.7), gNoise(vGround * 6.7 + 17.0)) - 0.5);
      vec2 gUv = (vGround - groundBox.xy) / groundBox.zw;
      // seen from above a steep bank is a few pixels wide, drawn out into streaks down its face: there the colour is
      // the mean of the land round it, and the blades are laid along the face
      vec3 gN = normalize(vSteep.xyz);
      float gSteep = smoothstep(0.35, 0.65, 1.0 - gN.y * gN.y);
      vec3 gCol = mix(texture2D(groundMap, gUv + gFray * 1.5 / groundBox.zw).rgb, textureLod(groundMap, gUv, 4.0).rgb, gSteep);
      vec2 gIn = min(gUv, 1.0 - gUv) * groundBox.zw;
      gCol = mix(groundRim, gCol, smoothstep(0.0, 160.0, min(gIn.x, gIn.y)));
      vec3 gs = sqrt(gCol);
      gPlants = smoothstep(0.1, 0.22, (gs.g - gs.b) / max(gs.g, 0.01)) * (1.0 - smoothstep(0.03, 0.07, gs.r - gs.g));
      gCol *= mix(vec3(1.0), vec3(${LUSH.map((v) => v.toFixed(2)).join(", ")}), clamp((gs.g - gs.r) / 0.05, 0.0, 1.0) * gPlants * ${share.toFixed(2)});
      // (paddocks and car parks: the warm light would turn their grey tarmac to earth, while sand and straw keep their colour)
      float gGrey = (1.0 - gPlants) * (1.0 - smoothstep(0.1, 0.24, (max(gs.r, max(gs.g, gs.b)) - min(gs.r, min(gs.g, gs.b))) / max(gs.r, 0.01)));
      gCol = mix(gCol, dot(gCol, vec3(0.3, 0.55, 0.15)) * vec3(0.9, 1.0, 1.14), gGrey * 0.85);
      vec2 gFace = vec2(abs(gN.x) > abs(gN.z) ? vGround.y : vGround.x, vSteep.w);
      vec3 gTex = mix(texture2D(map, vMapUv).rgb, texture2D(map, (mapTransform * vec3(gFace, 1.0)).xy).rgb, gSteep);
      float gBlade = dot(gTex, vec3(0.3, 0.55, 0.15)) / max(dot(textureLod(map, vMapUv, 9.0).rgb, vec3(0.3, 0.55, 0.15)), 0.01);
      // (noise finer than a pixel of the screen would only shimmer)
      float gSize = length(fwidth(vGround));
      float gGrit = 1.0 + (gNoise(vGround * 23.0) - 0.5) * 0.34 * (1.0 - smoothstep(0.02, 0.06, gSize)) + (gNoise(vGround * 5.0) - 0.5) * 0.16 * (1.0 - smoothstep(0.1, 0.3, gSize)) + (gNoise(vGround * 0.23) - 0.5) * 0.16;
      float gClump = 0.72 + 0.56 * (gNoise(vGround * 0.6) * 0.45 + gNoise(vGround * 1.9) * 0.35 + gNoise(vGround * 0.09) * 0.2);
      float gStripe = smoothstep(0.42, 0.58, abs(fract(vTrackDist / 7.5) - 0.5) * 2.0);
      gClump *= mix(1.0, 0.93 + 0.13 * gStripe, (1.0 - smoothstep(50.0, 80.0, vTrackDist)) * step(9.0, vTrackDist));
      diffuseColor.rgb *= gCol * mix(gGrit, gBlade * gClump * 1.3, gPlants);`,
    )
    // (no blades' bumps on tarmac)
    .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * (0.2 + 0.8 * gPlants);"));
}
