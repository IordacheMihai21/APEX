import * as THREE from "three";
import { concrete } from "../game/materials";
import asphaltColor from "./assets/asphalt-color.webp?url";
import asphaltNormal from "./assets/asphalt-normal.webp?url";
import cleanAsphaltColor from "./assets/clean-asphalt-polyhaven-color.webp?url";
import cleanAsphaltNormal from "./assets/clean-asphalt-polyhaven-normal.webp?url";
import grassColor from "./assets/grass-color.webp?url";
import grassNormal from "./assets/grass-normal.webp?url";
import gravelColor from "./assets/gravel-color.webp?url";
import gravelNormal from "./assets/gravel-normal.webp?url";
import concreteWall from "./assets/concrete-wall-polyhaven.webp?url";
import corrugatedRoof from "./assets/corrugated-roof-polyhaven.webp?url";
import broadA from "./assets/trees/broad-a.webp?url";
import broadB from "./assets/trees/broad-b.webp?url";
import broadC from "./assets/trees/broad-c.webp?url";
import coniferA from "./assets/trees/conifer-a.webp?url";
import palmA from "./assets/trees/palm-a.webp?url";
import palmB from "./assets/trees/palm-b.webp?url";

/**
 * Textures for the 3D corner. The surfaces reuse the satellite view's
 * procedural materials (tileable fractal noise, game/materials.ts); the rest
 * (kerbs, crowd, fence mesh, boards, windows) are small canvases drawn here.
 * Geometry carries UVs in metres, so `metres` is how much ground one tile covers.
 */
const tile = (c: HTMLCanvasElement, metres: number, srgb = true): THREE.CanvasTexture => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metres, 1 / metres);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const draw = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  return c;
};

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function masonryTextures() {
  return {
    concrete: tile(concrete([150, 148, 140], 71, 64), 12),
    paving: tile(concrete([96, 95, 90], 73, 48), 16),
  };
}

/**
 * the photo repeats every 2.5 m, and a car at speed covers about that in a frame, so the road seemed to crawl: patches
 * of older and newer tarmac over tens of metres (a non-repeating pattern) give the eye real ground to see go by.
 * `roof`: the stretch of the lap under cover (m), where no rain falls: only damp from the tyres.
 * `sunny`: under a low warm sun, whose colour a cooler surface brings back to grey
 */
export function patchyTarmac(mat: THREE.MeshStandardMaterial, wet: boolean, sunny = true, roof?: [number, number], mirrors = false) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        float aHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float aNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), u.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 mUv = vMapUv / 0.4;
        float patchy = aNoise(mUv * vec2(0.9, 0.035)) * 0.6 + aNoise(mUv * vec2(0.25, 0.11)) * 0.4;
        float fine = aNoise(mUv * vec2(3.0, 0.6));
        diffuseColor.rgb *= 0.82 + 0.3 * patchy + 0.06 * fine;${
          wet
            ? `
        // the water: a film all over, thinner where the grain and the crown of the road shed it, and puddles in the hollows
        float hollow = aNoise(mUv * vec2(0.55, 0.13) + 5.0) * 0.62 + aNoise(mUv * vec2(1.7, 0.42) + 17.0) * 0.38;
        float puddle = smoothstep(0.56, 0.7, hollow);
        ${roof ? `float open = 1.0 - smoothstep(${roof[0].toFixed(1)}, ${(roof[0] + 40).toFixed(1)}, mUv.y) * (1.0 - smoothstep(${(roof[1] - 40).toFixed(1)}, ${roof[1].toFixed(1)}, mUv.y));` : "const float open = 1.0;"}
        puddle *= open;
        float water = mix(0.42 + 0.3 * patchy, 1.0, puddle) * mix(0.4, 1.0, open);
        diffuseColor.rgb *= mix(${sunny ? "1.25" : "2.6"}, ${sunny ? "0.6" : "1.1"}, puddle);`
            : `
        // the photo's brown cast taken down to a neutral grey, its grain softened, and the marks of every car that has
        // been round: fine streaks tens of metres long, along the road
        // (the material's own tint is left out of that: each circuit's tarmac keeps its colour)
        float grey = dot(diffuseColor.rgb / diffuse, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * grey * ${sunny ? "vec3(0.955, 1.0, 1.05)" : "vec3(1.0, 1.0, 0.97)"}, 0.95);
        float streak = aNoise(mUv * vec2(7.0, 0.03)) * 0.55 + aNoise(mUv * vec2(2.3, 0.016) + 31.0) * 0.45;
        // (faint: any stronger, they read as speed lines and not as tarmac)
        diffuseColor.rgb *= 1.02 + 0.18 * streak;
        // the stones in it, in two sizes, each gone before it is smaller than a pixel and starts to shimmer
        vec2 px = fwidth(mUv);
        float near = 1.0 - smoothstep(0.007, 0.024, max(px.x, px.y * 0.4));
        float mid = 1.0 - smoothstep(0.1, 0.4, max(px.x, px.y * 0.25));
        if (near > 0.0) diffuseColor.rgb *= 1.0 + 0.62 * (aNoise(mUv * vec2(95.0, 42.0)) - 0.5) * near;
        if (mid > 0.0) diffuseColor.rgb *= 1.0 + 0.34 * (aNoise(mUv * vec2(9.0, 0.9) + 7.0) - 0.5) * mid;
        // laid a strip at a time: each strip and length its own shade, a relaid piece here and there, tar in the joints
        vec2 slab = vec2(mUv.x / 3.8, mUv.y / 47.0 + aHash(vec2(floor(mUv.x / 3.8), 3.0)));
        float laid = aHash(floor(slab));
        diffuseColor.rgb *= 0.95 + 0.1 * laid - 0.13 * step(0.86, laid);
        vec2 joint = (0.5 - abs(fract(slab) - 0.5)) * vec2(3.8, 47.0);
        vec2 tar = (1.0 - smoothstep(vec2(0.018), vec2(0.018) + px, joint)) * min(vec2(1.0), 0.036 / px);
        diffuseColor.rgb *= 1.0 - 0.5 * max(tar.x * (0.35 + 0.65 * patchy), tar.y);`
        }`,
      )
      // older tarmac is polished smoother than new: a dull sheen in the worn patches, matt where it's fresh, and the tar in the joints shines
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n        roughnessFactor *= ${wet ? "mix(1.0, 0.18, puddle)" : "(0.7 + 0.26 * patchy + 0.24 * streak) * (1.0 - 0.45 * max(tar.x, tar.y)) * (0.92 + 0.16 * laid)"};`);
    if (!wet) return;
    // the sky in the water; and how much water there is, for the reflections (wetRoad.ts), in the image's alpha: only where
    // that effect runs, which makes the picture solid again (on phones the page behind the lap showed through the road)
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <normal_fragment_maps>", "vec3 level = normal;\n        #include <normal_fragment_maps>\n        normal = normalize(mix(normal, level, 0.35 + 0.63 * puddle));")
      .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n        radiance *= 2.2 * water;")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${mirrors ? "\n        gl_FragColor.a = 1.0 - water;" : ""}`);
  };
  mat.customProgramCacheKey = () => `lapdle-asphalt-own${wet ? (sunny ? "-water" : "-water-lap") + (roof ? `-roof${roof}` : "") + (mirrors ? "-mirrors" : "") : sunny ? "" : "-grey"}`;
}

/** The white line at the road's edge: scuffed and greyed by tyres, the tarmac showing through where it has worn. */
export function wornPaint(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n        varying vec3 vPaintAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n        vPaintAt = (modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPaintAt;
        float pHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float pNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 u = smoothstep(0.0, 1.0, fract(p));
          return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float px = max(fwidth(vPaintAt.x), fwidth(vPaintAt.z));
        diffuseColor.rgb *= 0.78 + 0.22 * pNoise(vPaintAt.xz * 0.35);
        diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.55, 0.9, pNoise(vPaintAt.xz * 45.0)) * (1.0 - smoothstep(0.01, 0.05, px));`,
      );
  };
  mat.customProgramCacheKey = () => "lapdle-worn-paint";
}

/**
 * Worn paint of up to four colours, whose map says how much of each is where (paintPicture), coarsely: every point takes the
 * one there is most of, or none, so the edges are sharp and curved up close.
 */
export function paintedShapes(mat: THREE.MeshStandardMaterial, colours: string[]) {
  wornPaint(mat);
  const worn = mat.onBeforeCompile;
  const paints = { value: [0, 1, 2, 3].map((k) => new THREE.Color(colours[k] ?? "#000000")) };
  mat.onBeforeCompile = (sh, renderer) => {
    worn.call(mat, sh, renderer);
    sh.uniforms.paints = paints;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n        uniform vec3 paints[4];").replace(
      "#include <map_fragment>",
      `vec4 much = texture2D(map, vMapUv);
        float bare = 1.0 - min(1.0, much.r + much.g + much.b + much.a);
        float most = max(bare, max(max(much.r, much.g), max(much.b, much.a)));
        // (each within a pixel of the most, blended there)
        vec4 blur = clamp(fwidth(much), 0.03, 0.5);
        float soft = max(max(blur.r, blur.g), max(blur.b, blur.a));
        vec4 share = smoothstep(most - soft, most, much);
        float none = smoothstep(most - soft, most, bare);
        float sum = share.r + share.g + share.b + share.a;
        diffuseColor.rgb = (paints[0] * share.r + paints[1] * share.g + paints[2] * share.b + paints[3] * share.a) / max(sum, 0.001);
        diffuseColor.a *= sum / (sum + none);`,
    );
  };
  mat.customProgramCacheKey = () => "lapdle-painted-shapes";
}

/** The road: a scan of clean race asphalt, 2.5 m across. */
export async function loadRoad() {
  const [map, normal] = await Promise.all([cleanAsphaltColor, cleanAsphaltNormal].map(async (url) => {
    const t = await loadPicture(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 2.5, 1 / 2.5);
    t.anisotropy = 16;
    return t;
  }));
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal };
}

/**
 * Kerb blocks: red and white, 2.5 m each, with a worn look and ridges across; `pairs` of them in the picture, 5 m a
 * pair. More than one pair is a raced-on kerb: tyres have dragged black streaks along it, most on the track's side.
 */
export function kerbTexture(colours: [string, string] = ["#c8241c", "#d8d7d0"], pairs = 1): THREE.CanvasTexture {
  const w = 128 * pairs;
  // a raced-on kerb fills the bottom of the picture as the car runs over it: drawn four times as fine
  const q = pairs > 1 ? 4 : 1;
  const c = draw(w * q, 64 * q, (g) => {
    g.scale(q, q);
    const r = rng(5);
    for (let x = 0; x < w; x += 64) {
      g.fillStyle = colours[(x / 64) % 2];
      g.fillRect(x, 0, 64, 64);
    }
    // ridges across the kerb, and grime
    for (let x = 0; x < w; x += 8) {
      g.fillStyle = "rgba(0,0,0,0.13)";
      g.fillRect(x, 0, 2, 64);
    }
    for (let i = 0; i < 900 * pairs; i++) {
      g.fillStyle = `rgba(20,20,20,${r() * 0.12})`;
      g.fillRect(r() * w, r() * 64, 1 + r() * 3, 1 + r() * 2);
    }
    if (pairs === 1) return;
    // the paint is worn through to the concrete along the blocks' edges and where the floors scrape
    for (let i = 0; i < 260 * pairs; i++) {
      const edge = r() < 0.5;
      g.fillStyle = `rgba(118,114,108,${0.15 + r() * 0.4})`;
      g.fillRect(edge ? Math.floor(r() * 2 * pairs) * 64 + (r() - 0.5) * 7 : r() * w, 64 * (1 - r() ** 1.5), 0.6 + r() * 3.5, 0.5 + r() * 1.6);
    }
    // where every car runs over it the rubber lies in broad smears, block after block
    for (let i = 0; i < 9 * pairs; i++) {
      const x = r() * w;
      const y = 64 * (1 - r() ** 1.5);
      const len = 60 + r() * 200;
      const lean = (r() - 0.5) * 26;
      const grad = g.createLinearGradient(x, 0, x + len, 0);
      grad.addColorStop(0, "rgba(20,19,19,0)");
      grad.addColorStop(0.5, `rgba(20,19,19,${0.16 + r() * 0.26})`);
      grad.addColorStop(1, "rgba(20,19,19,0)");
      g.fillStyle = grad;
      const wide = 5 + r() * 9;
      for (const at of [x, x - w]) {
        g.setTransform(q, (lean / len) * q, 0, q, at * q, y * q);
        g.translate(-x, 0);
        for (let k = 0; k < 5; k++) g.fillRect(x, (r() - 0.5) * wide, len, wide * 0.3);
      }
      g.setTransform(q, 0, 0, q, 0, 0);
    }
    for (let i = 0; i < 46 * pairs; i++) {
      // v runs up the canvas from the track's edge, so the streaks crowd towards the bottom
      const y = 64 * (1 - r() ** 1.7);
      const len = 30 + r() * 230;
      const x = r() * w;
      const grad = g.createLinearGradient(x, 0, x + len, 0);
      grad.addColorStop(0, "rgba(16,15,15,0)");
      grad.addColorStop(0.4, `rgba(16,15,15,${0.12 + r() * 0.4})`);
      grad.addColorStop(1, "rgba(16,15,15,0)");
      g.fillStyle = grad;
      const h = 0.8 + r() * 3;
      // drawn again a picture back, so the end joins the start
      g.fillRect(x, y, len, h);
      g.translate(-w, 0);
      g.fillRect(x, y, len, h);
      g.translate(w, 0);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A soft band across (u 0..1): the rubbered racing line and tyre marks, darkest in the middle. */
export function bandAlpha(): THREE.CanvasTexture {
  const c = draw(64, 4, (g) => {
    const grad = g.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, "#000");
    grad.addColorStop(0.3, "#9a9a9a");
    grad.addColorStop(0.5, "#fff");
    grad.addColorStop(0.7, "#9a9a9a");
    grad.addColorStop(1, "#000");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 4);
  });
  return new THREE.CanvasTexture(c);
}

/**
 * Rubber laid by many cars (alpha), `width` m across and 60 m long: fine streaks along the road that start and fade,
 * thickest in the middle, nothing at the sides.
 */
export function rubberAlpha(width: number): THREE.CanvasTexture {
  const c = draw(128, 1024, (g) => {
    const r = rng(17);
    g.fillStyle = "#000";
    g.fillRect(0, 0, 128, 1024);
    const base = g.createLinearGradient(0, 0, 128, 0);
    for (const [at, v] of [[0, 0], [0.25, 62], [0.5, 120], [0.75, 62], [1, 0]]) base.addColorStop(at, `rgb(${v},${v},${v})`);
    g.fillStyle = base;
    g.fillRect(0, 0, 128, 1024);
    for (let i = 0; i < 420; i++) {
      const x = 128 * (0.5 + (r() + r() - 1) * 0.44);
      const len = 120 + r() * 520;
      const y = r() * 1024;
      const light = r() < 0.35 ? 0 : 255;
      const strong = (0.08 + r() * 0.3) * (1 - Math.abs(x / 64 - 1));
      const w = 0.7 + r() * 2.6;
      const grad = g.createLinearGradient(0, y, 0, y + len);
      grad.addColorStop(0, `rgba(${light},${light},${light},0)`);
      grad.addColorStop(0.5, `rgba(${light},${light},${light},${strong})`);
      grad.addColorStop(1, `rgba(${light},${light},${light},0)`);
      g.fillStyle = grad;
      g.fillRect(x, y, w, len);
      g.translate(0, -1024);
      g.fillRect(x, y, w, len);
      g.translate(0, 1024);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / width, 1 / 60);
  t.anisotropy = 16;
  return t;
}

/** Debris fence: a fine diamond wire mesh (alpha), tiling every 30 cm. */
export function fenceAlpha(): THREE.CanvasTexture {
  // blended, not cut out: far off the wires average to a thin grey veil instead of breaking up into dots
  const c = draw(256, 256, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#fff";
    g.lineWidth = 5;
    g.beginPath();
    for (let i = -256; i <= 256; i += 64) {
      g.moveTo(i, 0);
      g.lineTo(i + 256, 256);
      g.moveTo(i + 256, 0);
      g.lineTo(i, 256);
    }
    g.stroke();
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 0.3, 1 / 0.3);
  t.anisotropy = 8;
  return t;
}

/** A grandstand full of people: rows of seats, a dot of colour for each fan. */
export function crowdTexture(): THREE.CanvasTexture {
  // stepped rows (about 0.9 m each) of dark seats, most of them taken
  const c = draw(256, 256, (g) => {
    const r = rng(11);
    const shirts = ["#e9e6df", "#c8241c", "#1d3f86", "#f2c500", "#ff6a13", "#1b1b1b", "#3f8a3c", "#8a8f99", "#d8d2c4", "#7a1f1f"];
    for (let y = 0; y < 256; y += 16) {
      // the tread, then the riser in shadow
      g.fillStyle = "#8d8f92";
      g.fillRect(0, y, 256, 11);
      g.fillStyle = "#4b4d52";
      g.fillRect(0, y + 11, 256, 5);
      for (let x = 0; x < 256; x += 8) {
        // a seat: back and pan
        g.fillStyle = "#3a424c";
        g.fillRect(x + 1, y + 2, 6, 7);
        g.fillStyle = "#525c68";
        g.fillRect(x + 1, y + 2, 6, 2);
        if (r() < 0.8) {
          g.fillStyle = shirts[Math.floor(r() * shirts.length)];
          g.fillRect(x + 1.5 + r(), y + 3, 5, 6);
          g.fillStyle = r() < 0.5 ? "#e0b48f" : "#8a5a3c";
          g.fillRect(x + 2.5, y, 3, 3);
        }
      }
    }
  });
  return tile(c, 14);
}

/** Printed vinyl panels with the small wear, rivets and border of a mounted trackside sponsor board. */
export function boardTextures(): THREE.CanvasTexture[] {
  const make = (bg: string, fg: string, text: string) => {
    const c = draw(1024, 160, (g) => {
      const r = rng(text.length * 1049);
      g.fillStyle = bg;
      g.fillRect(0, 0, 1024, 160);
      // the slashes between one print and the next
      g.fillStyle = fg;
      for (const x of [-26, 14, 1010]) {
        g.beginPath();
        g.moveTo(x, 160);
        g.lineTo(x + 40, 0);
        g.lineTo(x + 60, 0);
        g.lineTo(x + 20, 160);
        g.fill();
      }
      g.font = "900 124px Archivo, Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 524, 86, 860);
      // road dirt, thicker at the foot
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = `rgba(40,36,32,${r() * 0.16})`;
        g.fillRect(r() * 1024, 160 * (1 - r() ** 2.2), 1 + r() * 5, 1 + r() * 2);
      }
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  // the same boards stand at every circuit (Make the corner's corners too): Lapdle's own, nothing about one place
  return [
    make("#0a0d10", "#ff6a13", "LAPDLE"),
    make("#ecebe6", "#151a1e", "DAILY QUALI"),
    make("#ff6a13", "#0a0d10", "LAPDLE.COM"),
    make("#b3201b", "#f2f1ec", "MAKE THE CORNER"),
    make("#14294d", "#f2f1ec", "PIT STOP"),
  ];
}

/** A braking board: the distance in big black numbers on white, with a red border. */
export function distanceBoard(label: string): THREE.CanvasTexture {
  const c = draw(256, 160, (g) => {
    g.fillStyle = "#f4f4f2";
    g.fillRect(0, 0, 256, 160);
    g.strokeStyle = "#d22";
    g.lineWidth = 14;
    g.strokeRect(7, 7, 242, 146);
    g.fillStyle = "#111";
    g.font = "900 96px Archivo, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, 128, 84);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The leaves of a tree crown: dappled greens, lit at the top. */
export function leavesTexture(hue: "broad" | "conifer" | "palm", wet: boolean): THREE.CanvasTexture {
  const base = { broad: [62, 96, 44], conifer: [38, 66, 40], palm: [78, 108, 52] }[hue];
  const k = wet ? 0.8 : 1;
  const c = draw(128, 128, (g) => {
    const r = rng(hue.length * 31);
    g.fillStyle = `rgb(${base.map((v) => v * k).join(",")})`;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1400; i++) {
      const l = (r() - 0.45) * 46;
      g.fillStyle = `rgb(${base.map((v) => Math.max(0, (v + l) * k)).join(",")})`;
      g.beginPath();
      g.arc(r() * 128, r() * 128, 1.5 + r() * 3.5, 0, Math.PI * 2);
      g.fill();
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A photographed surface: colour and relief (normal map), tiling every `metres`. */
export interface Photo {
  map: THREE.Texture;
  normal: THREE.Texture;
}
/** A tree as a picture with see-through background (width / height of the picture, for the quads). */
export interface TreePicture {
  map: THREE.Texture;
  aspect: number;
}
export interface Surfaces {
  asphalt: Photo;
  grass: Photo;
  gravel: Photo;
  architecture: { concrete: THREE.Texture; roof: THREE.Texture };
  /** photographs of whole trees, cut out (generated for us), by kind */
  trees: Record<"broad" | "conifer" | "palm", TreePicture[]>;
  dispose(): void;
}

/**
 * The photographed surfaces (CC0: asphalt_track from Poly Haven, Grass005 and Gravel023 from ambientCG), 1K and
 * WebP: the road, grass, gravel, concrete and corrugated metal. Geometry UVs are in metres. And the trees:
 * photographs of whole trees on white (generated with Gemini on our Google Cloud project), cut out to see-through
 * WebP, about 440 KB.
 */
/**
 * A picture as a texture, decoded off the main thread (an ImageBitmap) where the browser can: an <img> is decoded only
 * when it's first uploaded, on the main thread, one after another, which held a phone for seconds at the first frame.
 */
export async function loadPicture(url: string): Promise<THREE.Texture> {
  if (typeof createImageBitmap !== "function") return new THREE.TextureLoader().loadAsync(url);
  try {
    const bitmap = await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none" }).loadAsync(url);
    const t = new THREE.Texture(bitmap);
    // the bitmap is already the right way up (an ImageBitmap ignores flipY)
    t.flipY = false;
    t.needsUpdate = true;
    return t;
  } catch {
    return new THREE.TextureLoader().loadAsync(url);
  }
}

export async function loadSurfaces(): Promise<Surfaces> {
  const load = async (url: string, metres: number, colour: boolean) => {
    const t = await loadPicture(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres, 1 / metres);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const [ac, an, gc, gn, vc, vn, concrete, roof] = await Promise.all([
    load(asphaltColor, 2.5, true),
    load(asphaltNormal, 2.5, false),
    load(grassColor, 3, true),
    load(grassNormal, 3, false),
    load(gravelColor, 2, true),
    load(gravelNormal, 2, false),
    load(concreteWall, 5, true),
    load(corrugatedRoof, 5, true),
  ]);
  const tree = async (url: string): Promise<TreePicture> => {
    const t = await loadPicture(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const img = t.image as { width: number; height: number };
    return { map: t, aspect: img.width / img.height };
  };
  const [ba, bb, bc, ca, pa, pb] = await Promise.all([broadA, broadB, broadC, coniferA, palmA, palmB].map(tree));
  return {
    asphalt: { map: ac, normal: an },
    grass: { map: gc, normal: gn },
    gravel: { map: vc, normal: vn },
    architecture: { concrete, roof },
    trees: { broad: [ba, bb, bc], conifer: [ca], palm: [pa, pb] },
    dispose() {
      for (const t of [ac, an, gc, gn, vc, vn, concrete, roof, ba.map, bb.map, bc.map, ca.map, pa.map, pb.map]) t.dispose();
    },
  };
}

/** The painted run-off behind a kerb, 10 m along by its width: scuffed paint, white blocks along the outer edge. */
export function apronTexture(paint: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  let seed = 5501;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = paint;
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = "#e4e3dd";
  for (const x of [0, 512]) g.fillRect(x, 0, 230, 62);
  // sun-bleached and dusty
  g.fillStyle = "rgba(96,98,88,0.34)";
  g.fillRect(0, 0, 1024, 256);
  // the tarmac shows through the wear; tyres drag rubber along it
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(40,40,42,${rnd() * 0.3})`;
    g.fillRect(rnd() * 1024, rnd() * 256, 1 + rnd() * 4, 1 + rnd() * 2);
  }
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(18,18,20,${0.05 + rnd() * 0.16})`;
    g.fillRect(rnd() * 1024 - 200, 40 + rnd() * 216, 150 + rnd() * 500, 1 + rnd() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(1 / 10, 1);
  t.anisotropy = 16;
  return t;
}
