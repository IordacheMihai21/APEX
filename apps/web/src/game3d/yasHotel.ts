import * as THREE from "three";

/**
 * The hotel that straddles Yas Marina (W Abu Dhabi - Yas Island): two blocks of nine storeys either side of the track,
 * a bridge over it, and the gridshell that covers the lot, a lattice of thousands of diamond panels that light up in
 * slowly shifting colours after dark. The shell's outline measured from aerial photos, in the
 * circuit's frame (x east, y north; three.js (x, height, -y)). Built for the 3D lap only.
 */
export const HOTEL_RING = [
  -73, -220, -66, -209, -51, -202, -32, -198.5, 25, -197, 72, -195, 88, -192, 94, -183, 95.5, -162, 98, -145, 103, -131, 109, -124, 116, -122, 123, -127, 130, -139, 137, -154, 146, -172, 152.5, -189, 157, -206, 158, -223, 157, -240, 153, -258,
  147, -272, 141, -275, 131, -272, 118, -262, 110, -249, 104.5, -235, 100, -222, 94, -217, 79, -218, 56, -227, 25, -239, 5, -244, -13, -247, -32, -247, -48, -245, -60, -239, -68, -231,
];
/** storeys, and their height (m) */
const STOREYS = 9;
const STOREY = 3.4;
const SHELL = STOREYS * STOREY + 3;
/** the field the walls and the shell are drawn from: a point every CELL metres */
const CELL = 2;
const [X0, Y0, NX, NY] = [-150, -322, 164, 106];

function inside(x: number, y: number) {
  let hit = false;
  for (let i = 0, j = HOTEL_RING.length - 2; i < HOTEL_RING.length; j = i, i += 2)
    if (HOTEL_RING[i + 1] > y !== HOTEL_RING[j + 1] > y && x < ((HOTEL_RING[j] - HOTEL_RING[i]) * (y - HOTEL_RING[i + 1])) / (HOTEL_RING[j + 1] - HOTEL_RING[i + 1]) + HOTEL_RING[i]) hit = !hit;
  return hit;
}

/** the two openings in the shell over the roof terraces (from aerial photos): middle, half its length and width, the way it runs */
const OPENINGS = [
  { x: -8.5, y: -217, a: 47, b: 14.5, turn: 0.129 },
  { x: 118.5, y: -198.5, a: 58, b: 13.5, turn: -1.424 },
];
/** m inside the nearest opening, about (negative outside) */
export function openAt(x: number, y: number) {
  return Math.max(...OPENINGS.map((o) => {
    const [c, s] = [Math.cos(o.turn), Math.sin(o.turn)];
    const [u, v] = [(x - o.x) * c + (y - o.y) * s, (y - o.y) * c - (x - o.x) * s];
    return o.b * (1 - ((Math.abs(u) / o.a) ** 2.3 + (Math.abs(v) / o.b) ** 2.3) ** (1 / 2.3));
  }));
}
/** what stands on the terraces: outline, height over the deck (m), colour */
const TERRACES: { p: [number, number][]; h: number; colour: string }[] = [
  { h: 3.4, colour: "#eceae4", p: [[-32, -222], [-30, -227], [-25, -229.5], [-15, -229.5], [2, -227.5], [18, -224], [30, -219], [36, -213], [35, -208], [29, -205], [18, -205], [2, -206], [-16, -209], [-27, -211], [-31, -215]] },
  { h: 0.12, colour: "#1c7ea6", p: [[-43.5, -230], [-49, -228], [-53, -223.5], [-53, -219.5], [-49, -216.5], [-44, -217.5]] },
  { h: 3.4, colour: "#eceae4", p: [[104.5, -149], [109, -151], [111, -165], [112, -178], [120, -188], [123, -205], [124, -230], [124, -253], [119, -245], [112, -229], [106.5, -207], [104.5, -180]] },
  { h: 0.12, colour: "#1c7ea6", p: [[117, -159], [120, -157.5], [124, -166], [129, -182.5], [125, -186], [116.5, -177.5]] },
];

const SHELL_VERT = /* glsl */ `
attribute float edge;
attribute float open;
varying vec3 vWorld;
varying float vEdge;
varying float vOpen;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vEdge = edge;
  vOpen = open;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHELL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNight;
varying vec3 vWorld;
varying float vEdge;
varying float vOpen;
vec3 hsv(float h, float s, float v) { vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
void main() {
  // the shell ends in a smooth curve a few metres outside the walls
  if (vEdge < -8.0 || vOpen > 0.0) discard;
  // diamond panels of glass 3.6 m across in a steel net, a lamp at every knot (far off, where the net is finer than a
  // pixel, its average)
  vec2 d = vec2(vWorld.x + vWorld.z, vWorld.x - vWorld.z) / 3.6;
  vec2 f = abs(fract(d) - 0.5);
  float px = max(fwidth(d.x), fwidth(d.y));
  float fine = 1.0 - smoothstep(0.25, 0.7, px);
  float net = max(smoothstep(0.455 - px, 0.455 + px * 0.5, max(f.x, f.y)) * fine, 0.2 * (1.0 - fine));
  net = max(net, max(step(vEdge, -7.3), step(-1.0, vOpen)));
  float lamp = smoothstep(0.17 + px, 0.05, length(f - 0.5)) * fine;
  // after dark: colour waves rolling slowly across the shell
  float h = 0.68 + 0.13 * sin(uTime * 0.25 + vWorld.x * 0.018 - vWorld.z * 0.011) + 0.06 * sin(uTime * 0.6 + vWorld.z * 0.05);
  vec3 lit = hsv(fract(h), 0.72, 1.0);
  vec3 night = lit * (0.3 + 1.1 * net) + (lit * 0.6 + 0.6) * 2.4 * lamp;
  vec3 day = mix(vec3(0.74, 0.78, 0.82), vec3(0.62, 0.64, 0.67), net);
  gl_FragColor = vec4(mix(day, night, uNight), mix(0.4, 0.42, uNight) + 0.55 * max(net, lamp));
}`;

/** The outline of field > 0, as closed loops of points (marching squares), counter-clockwise round what is inside. */
export function outlines(field: (i: number, j: number) => number, nx: number, ny: number): [number, number][][] {
  const next = new Map<string, { to: string; p: [number, number] }>();
  const key = (p: [number, number]) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
  const link = (p: [number, number], q: [number, number]) => key(p) !== key(q) && next.set(key(p), { to: key(q), p });
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const c: [number, number, number][] = [[i, j, field(i, j)], [i + 1, j, field(i + 1, j)], [i + 1, j + 1, field(i + 1, j + 1)], [i, j + 1, field(i, j + 1)]];
      // walking round the cell counter-clockwise: the outline comes in where it leaves the inside, and goes back at the next way in
      const out: [number, number][] = [];
      const back: [number, number][] = [];
      c.forEach((a, k) => {
        const b = c[(k + 1) % 4];
        if (a[2] > 0 === b[2] > 0) return;
        const t = a[2] / (a[2] - b[2]);
        (a[2] > 0 ? out : back).push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      });
      if (out.length === 1) link(out[0], back[0]);
      else if (out.length === 2) for (const o of out) link(o, back.reduce((a, b) => (Math.hypot(a[0] - o[0], a[1] - o[1]) < Math.hypot(b[0] - o[0], b[1] - o[1]) ? a : b)));
    }
  const loops: [number, number][][] = [];
  while (next.size) {
    const loop: [number, number][] = [];
    let k = next.keys().next().value as string;
    for (let e = next.get(k); e; e = next.get(k)) {
      loop.push(e.p);
      next.delete(k);
      k = e.to;
    }
    if (loop.length > 8) loops.push(loop);
  }
  return loops;
}

export function buildYasHotel(ground: (x: number, y: number) => number, track: [number, number][], night: boolean) {
  const local = track.filter((p) => p[0] > -190 && p[0] < 220 && p[1] > -370 && p[1] < -70);
  const n = HOTEL_RING.length;
  /** m inside the footprint (negative outside), and m from the centre line, at every point of the field */
  const depth = new Float32Array(NX * NY);
  const clear = new Float32Array(NX * NY);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const [x, y] = [X0 + i * CELL, Y0 + j * CELL];
      let d = Infinity;
      for (let a = 0, b = n - 2; a < n; b = a, a += 2) {
        const [ax, ay] = [HOTEL_RING[b], HOTEL_RING[b + 1]];
        const [ux, uy] = [HOTEL_RING[a] - ax, HOTEL_RING[a + 1] - ay];
        const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)));
        d = Math.min(d, Math.hypot(x - ax - ux * t, y - ay - uy * t));
      }
      depth[j * NX + i] = (inside(x, y) ? d : -d) - 7; // (the walls stand 7 m inside the shell's edge)
      clear[j * NX + i] = local.reduce((m, p) => Math.min(m, Math.hypot(p[0] - x, p[1] - y)), Infinity);
    }
  // both blocks are drawn with a compass, not a set square: the field evened out rounds every corner
  const even = (v: Float32Array) => {
    const R = 3;
    const g = Array.from({ length: 2 * R + 1 }, (_, k) => Math.exp(-((k - R) ** 2) / 4.5));
    const sum = g.reduce((a, b) => a + b, 0);
    const pass = (src: Float32Array, di: number, dj: number) =>
      src.map((_, k) => g.reduce((a, w, q) => {
        const [i, j] = [Math.min(NX - 1, Math.max(0, (k % NX) + (q - R) * di)), Math.min(NY - 1, Math.max(0, Math.floor(k / NX) + (q - R) * dj))];
        return a + w * src[j * NX + i];
      }, 0) / sum);
    return pass(pass(v, 1, 0), 0, 1);
  };
  const block = even(depth.map((d, k) => Math.min(d, clear[k] - 15.5)));
  const span = even(depth.map((d, k) => Math.min(d, 18 - clear[k], Math.abs(X0 + (k % NX) * CELL - 95) < 40 ? 9 - Math.abs(X0 + (k % NX) * CELL - 95) * 0.45 : -9)));
  const edge = even(depth);

  const slab: number[] = [];
  const pane: number[] = [];
  const paneUv: number[] = [];
  const caps: THREE.BufferGeometry[] = [];
  /** storeys of white slab edges with a band of windows set back between them, round one outline */
  const storeys = (field: Float32Array, from: number, count: number) => {
    for (const loop of outlines((i, j) => field[j * NX + i], NX, NY)) {
      const pts = loop.map(([i, j]) => [X0 + i * CELL, Y0 + j * CELL]);
      const m = pts.length;
      const out = pts.map((_, k) => {
        const [a, b] = [pts[(k + m - 1) % m], pts[(k + 1) % m]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      });
      const at = (k: number, o: number, h: number) => [pts[k % m][0] + out[k % m][0] * o, h, -(pts[k % m][1] + out[k % m][1] * o)];
      const quad = (into: number[], k: number, o0: number, h0: number, o1: number, h1: number) => {
        const [a, b, c, d] = [at(k, o0, h0), at(k + 1, o0, h0), at(k + 1, o1, h1), at(k, o1, h1)];
        into.push(...a, ...b, ...c, ...a, ...c, ...d);
      };
      let run = 0;
      for (let k = 0; k < m; k++) {
        const next = run + Math.hypot(pts[(k + 1) % m][0] - pts[k][0], pts[(k + 1) % m][1] - pts[k][1]);
        for (let f = 0; f <= count; f++) {
          const h = from + f * STOREY;
          quad(slab, k, -1, h - 0.45, 0.35, h - 0.45);
          quad(slab, k, 0.35, h - 0.45, 0.35, h + 0.45);
          quad(slab, k, 0.35, h + 0.45, -1, h + 0.45);
          if (f === count) continue;
          quad(pane, k, -0.7, h + 0.45, -0.7, h + STOREY - 0.45);
          // a room every 4 m along, 16 rooms by 9 storeys to the texture
          const [u0, u1, v0, v1] = [run / 64, next / 64, f / STOREYS, (f + 1) / STOREYS];
          paneUv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
        }
        run = next;
      }
      for (const h of from > base + 3 ? [from - 0.44, from + count * STOREY + 0.44] : [from + count * STOREY + 0.44])
        caps.push(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2).translate(0, h, 0));
    }
  };
  const base = ground(11, -216);
  storeys(block, base - 0.4, STOREYS);
  // the bridge between the blocks: two storeys, high enough to drive under
  storeys(span, base + 12, 2);
  const solid = (pos: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    if (uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const slabGeo = solid(slab);
  const paneGeo = solid(pane, paneUv);
  const white = new THREE.MeshStandardMaterial({ color: "#e6e8ea", roughness: 0.55, side: THREE.DoubleSide, emissive: night ? "#8f86c8" : "#000000", emissiveIntensity: 0.2 });
  const [facade, lit] = facadeTextures();
  const glass = new THREE.MeshStandardMaterial({ map: facade, metalness: 0.5, roughness: 0.15, side: THREE.DoubleSide, emissiveMap: lit, emissive: night ? "#ffd49a" : "#000000", emissiveIntensity: night ? 0.9 : 0 });
  const group = new THREE.Group();
  // no shadows from the hotel: under the real one the track is lit as brightly as anywhere (its own lights stand in for
  // the floodlights it hides)
  group.add(new THREE.Mesh(slabGeo, white), new THREE.Mesh(paneGeo, glass), ...caps.map((g) => new THREE.Mesh(g, white)));

  // the gridshell: a gently domed net over the footprint (and the track between the blocks), drawn down round its edge
  const shellGeo = new THREE.PlaneGeometry((NX - 1) * CELL, (NY - 1) * CELL, NX - 1, NY - 1).rotateX(-Math.PI / 2);
  const p = shellGeo.getAttribute("position");
  const edges = new Float32Array(p.count);
  const open = new Float32Array(p.count);
  for (let k = 0; k < p.count; k++) {
    const [i, row] = [k % NX, Math.floor(k / NX)];
    const j = NY - 1 - row;
    const e = (edges[k] = edge[j * NX + i]);
    open[k] = openAt(X0 + i * CELL, Y0 + j * CELL);
    const drop = Math.min(1.4, Math.max(0, (10 - e) / 18));
    p.setXYZ(k, X0 + i * CELL, base + SHELL + 0.32 * Math.min(26, Math.max(0, e)) - 13 * drop ** 1.8, -(Y0 + j * CELL));
  }
  shellGeo.setAttribute("edge", new THREE.BufferAttribute(edges, 1));
  shellGeo.setAttribute("open", new THREE.BufferAttribute(open, 1));
  // the terraces under its openings: a deck with a pool and the white plant rooms
  const roof = base - 0.4 + STOREYS * STOREY + 0.46;
  const terraces = [
    ...OPENINGS.map((o) => {
      const rim = Array.from({ length: 48 }, (_, k) => {
        const [c, s] = [Math.cos((k * Math.PI) / 24), Math.sin((k * Math.PI) / 24)];
        const [u, v] = [Math.sign(c) * Math.abs(c) ** 0.87 * (o.a + 3), Math.sign(s) * Math.abs(s) ** 0.87 * (o.b + 3)];
        return [o.x + u * Math.cos(o.turn) - v * Math.sin(o.turn), o.y + u * Math.sin(o.turn) + v * Math.cos(o.turn)] as [number, number];
      });
      return { p: rim, h: 0.05, colour: "#a8948a" };
    }),
    ...TERRACES,
  ].map((t) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(t.p.map(([x, y]) => new THREE.Vector2(x, y))), { depth: t.h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, roof, 0);
    const m = new THREE.MeshStandardMaterial({ color: t.colour, roughness: t.colour === "#1c7ea6" ? 0.08 : 0.7, emissive: night ? t.colour : "#000000", emissiveIntensity: 0.25 });
    group.add(new THREE.Mesh(g, m));
    return [g, m];
  }).flat();
  const shellMat = new THREE.ShaderMaterial({
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: night ? 1 : 0 } },
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  group.add(shell);

  return {
    group,
    update(time: number) {
      shellMat.uniforms.uTime.value = time;
    },
    dispose() {
      for (const g of [slabGeo, paneGeo, ...caps, ...terraces]) g.dispose();
      white.dispose();
      glass.dispose();
      facade.dispose();
      lit.dispose();
      shellGeo.dispose();
      shellMat.dispose();
    },
  };
}

/** 16 rooms by 9 storeys of floor-to-ceiling windows (blue-grey glass, thin frames), and which of them are lit */
function facadeTextures(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const [W, H] = [64, 56];
  const mk = () => {
    const c = document.createElement("canvas");
    [c.width, c.height] = [16 * W, STOREYS * H];
    return [c, c.getContext("2d")!] as const;
  };
  const [c1, g1] = mk();
  const [c2, g2] = mk();
  g2.fillStyle = "#06080b";
  g2.fillRect(0, 0, c2.width, c2.height);
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let f = 0; f < STOREYS; f++)
    for (let b = 0; b < 16; b++) {
      const [x, y] = [b * W, f * H];
      const pane = g1.createLinearGradient(x, y, x, y + H);
      pane.addColorStop(0, "#6b8294");
      pane.addColorStop(1, "#25323c");
      g1.fillStyle = pane;
      g1.fillRect(x, y, W, H);
      g1.fillStyle = "#1a2127";
      for (const m of [0, W / 2]) g1.fillRect(x + m, y, 2, H);
      if (rnd() < 0.38) {
        // a lamp somewhere in the room, brightest near it, often a curtain drawn across part of the window
        const v = 0.3 + rnd() * 0.7;
        const glow = g2.createRadialGradient(x + W * rnd(), y + H * 0.35, 2, x + W / 2, y + H / 2, W * 0.75);
        glow.addColorStop(0, `rgba(255,236,204,${v})`);
        glow.addColorStop(1, `rgba(150,112,70,${v * 0.7})`);
        g2.fillStyle = glow;
        g2.fillRect(x + 2, y, (rnd() < 0.4 ? W * (0.35 + rnd() * 0.4) : W) - 2, H);
        g2.fillStyle = "#06080b";
        g2.fillRect(x + W / 2, y, 2, H);
      }
    }
  return [c1, c2].map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }) as [THREE.CanvasTexture, THREE.CanvasTexture];
}
