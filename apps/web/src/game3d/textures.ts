import * as THREE from "three";
import { asphalt, concrete, grass, gravel } from "../game/materials";
import asphaltColor from "./assets/asphalt-color.webp?url";
import asphaltNormal from "./assets/asphalt-normal.webp?url";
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

export function surfaceTextures(wet: boolean) {
  return {
    grass: tile(grass(41, wet), 22),
    asphalt: tile(asphalt([58, 60, 64], 51, wet), 7),
    runoff: tile(asphalt([82, 85, 90], 57, wet), 9),
    gravel: tile(gravel(61, wet), 5),
    concrete: tile(concrete([150, 148, 140], 71, 64), 12),
    paving: tile(concrete([96, 95, 90], 73, 48), 16),
  };
}

/** Kerb blocks: red and white, 2.5 m each, with a worn, rubbered look and ridges across. */
export function kerbTexture(colours: [string, string] = ["#c8241c", "#d8d7d0"]): THREE.CanvasTexture {
  const c = draw(128, 64, (g) => {
    const r = rng(5);
    for (const [x, col] of [
      [0, colours[0]],
      [64, colours[1]],
    ] as const) {
      g.fillStyle = col;
      g.fillRect(x, 0, 64, 64);
    }
    // ridges across the kerb, and grime
    for (let x = 0; x < 128; x += 8) {
      g.fillStyle = "rgba(0,0,0,0.13)";
      g.fillRect(x, 0, 2, 64);
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(20,20,20,${r() * 0.12})`;
      g.fillRect(r() * 128, r() * 64, 1 + r() * 3, 1 + r() * 2);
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

/** Debris fence: a fine diamond wire mesh (alpha), tiling every 30 cm. */
export function fenceAlpha(): THREE.CanvasTexture {
  const c = draw(64, 64, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = "#fff";
    g.lineWidth = 2;
    g.beginPath();
    for (let i = -64; i <= 64; i += 32) {
      g.moveTo(i, 0);
      g.lineTo(i + 64, 64);
      g.moveTo(i + 64, 0);
      g.lineTo(i, 64);
    }
    g.stroke();
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 0.3, 1 / 0.3);
  return t;
}

/** A grandstand full of people: rows of seats, a dot of colour for each fan. */
export function crowdTexture(): THREE.CanvasTexture {
  // stepped rows (about 0.9 m each) of red seats, half of them taken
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
        g.fillStyle = "#a3221b";
        g.fillRect(x + 1, y + 2, 6, 7);
        g.fillStyle = "#c8352a";
        g.fillRect(x + 1, y + 2, 6, 2);
        if (r() < 0.5) {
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

/** Office and house walls: storeys of windows in a pale render, tinted per building by the material's colour. */
export function windowsTexture(): THREE.CanvasTexture {
  const c = draw(128, 128, (g) => {
    const r = rng(17);
    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, 128, 128);
    for (let y = 10; y < 128; y += 32)
      for (let x = 6; x < 128; x += 21) {
        g.fillStyle = r() < 0.3 ? "#6f7d88" : "#46525c";
        g.fillRect(x, y, 11, 15);
        g.fillStyle = "rgba(0,0,0,0.12)";
        g.fillRect(x - 1, y + 15, 13, 2);
      }
  });
  return tile(c, 12);
}

/** Printed vinyl panels with the small wear, rivets and border of a mounted trackside sponsor board. */
export function boardTextures(): THREE.CanvasTexture[] {
  const make = (bg: string, fg: string, text: string, tagline: string) => {
    const c = draw(1024, 192, (g) => {
      const r = rng(text.length * 1049);
      const shade = g.createLinearGradient(0, 0, 0, 192);
      shade.addColorStop(0, bg);
      shade.addColorStop(0.54, bg);
      shade.addColorStop(1, bg === "#f0f0eb" ? "#cfd0cc" : "#050708");
      g.fillStyle = shade;
      g.fillRect(0, 0, 1024, 192);
      g.fillStyle = fg;
      g.fillRect(0, 0, 12, 192);
      g.fillRect(1012, 0, 12, 192);
      g.fillStyle = bg === "#f0f0eb" ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.10)";
      for (let i = 0; i < 1300; i++) g.fillRect(r() * 1024, r() * 192, 1 + r() * 4, 1);
      g.strokeStyle = bg === "#f0f0eb" ? "#a8aba8" : "#596066";
      g.lineWidth = 3;
      g.strokeRect(17, 9, 990, 174);
      for (const x of [30, 994]) for (const y of [28, 164]) {
        g.fillStyle = "#8e9497";
        g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#454b4e";
        g.beginPath(); g.arc(x, y, 1.5, 0, Math.PI * 2); g.fill();
      }
      g.shadowColor = "rgba(0,0,0,0.28)";
      g.shadowBlur = 5;
      g.shadowOffsetY = 3;
      g.fillStyle = fg;
      g.font = "900 122px Archivo, Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 512, 83);
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      g.font = "700 29px Archivo, Arial, sans-serif";
      g.fillText(tagline, 512, 155);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  // the same boards stand at every circuit (Make the corner's corners too): Lapdle's own, nothing about one place
  return [make("#0a0d10", "#ff6a13", "LAPDLE", "DAILY F1 GAMES"), make("#f0f0eb", "#151a1e", "LAPDLE.COM", "PLAY TODAY'S DAILY QUALI"), make("#ff6a13", "#0a0d10", "LAPDLE", "EVERY LAP COUNTS")];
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
