import * as THREE from "three";

/**
 * The hotel that straddles Yas Marina (W Abu Dhabi - Yas Island): two blocks of nine storeys either side of the track,
 * a bridge over it, and the gridshell that covers the lot, a lattice of thousands of diamond panels that light up in
 * slowly shifting colours after dark. Footprint from OpenStreetMap (© OpenStreetMap contributors, ODbL), in the
 * circuit's frame (x east, y north; three.js (x, height, -y)). Built for the 3D lap only.
 */
export const HOTEL_RING = [
  -85, -296, -79, -292, -77, -279, -69, -273, 38, -258, 46, -255, 57, -251, 70, -249, 75, -244, 76, -234, 92, -226, 109, -220, 115, -224, 119, -249, 120, -258, 124, -264, 129, -268, 136, -272, 143, -270, 146, -264, 148, -252, 148, -241, 148, -234, 147, -223, 146, -214, 144, -205, 143, -199, 142, -191, 140, -180, 139, -172, 137, -164, 135, -157, 132, -151, 129, -145, 123, -138, 115, -137, 108, -144, 108, -150, 109, -161, 110, -170, 111, -180, 112, -187, 107, -193, 90, -197, 81, -199, 73, -200, 66, -201, 58, -201, 43, -201, 37, -197, 31, -196, 21, -198, 5, -200, -1, -199, -9, -198, -17, -195, -30, -193, -36, -195, -41, -203, -49, -219, -54, -227, -59, -234, -70, -239, -107, -243, -120, -246, -125, -252, -119, -286, -116, -293, -95, -296, -87, -296,
];
const HEIGHT = 30;
const SHELL = 33;

function inside(x: number, y: number) {
  let hit = false;
  for (let i = 0, j = HOTEL_RING.length - 2; i < HOTEL_RING.length; j = i, i += 2)
    if (HOTEL_RING[i + 1] > y !== HOTEL_RING[j + 1] > y && x < ((HOTEL_RING[j] - HOTEL_RING[i]) * (y - HOTEL_RING[i + 1])) / (HOTEL_RING[j + 1] - HOTEL_RING[i + 1]) + HOTEL_RING[i]) hit = !hit;
  return hit;
}

const SHELL_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHELL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNight;
varying vec3 vWorld;
vec3 hsv(float h, float s, float v) { vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
void main() {
  // diamond panels 3.6 m across, their steel frame a thin line round each
  vec2 d = vec2(vWorld.x + vWorld.z, vWorld.x - vWorld.z) / 3.6;
  vec2 f = abs(fract(d) - 0.5);
  float frame = step(0.44, max(f.x, f.y));
  // after dark: colour waves rolling slowly across the shell
  float h = 0.62 + 0.18 * sin(uTime * 0.25 + vWorld.x * 0.018 - vWorld.z * 0.011) + 0.08 * sin(uTime * 0.6 + vWorld.z * 0.05);
  vec3 lit = hsv(fract(h), 0.75, 2.4);
  vec3 dayPanel = vec3(0.78, 0.8, 0.82);
  vec3 c = mix(mix(dayPanel, lit, uNight), vec3(0.32, 0.34, 0.37) * (1.0 - 0.7 * uNight), frame);
  gl_FragColor = vec4(c, mix(0.55, 0.85, uNight) + 0.3 * frame);
}`;

export function buildYasHotel(ground: (x: number, y: number) => number, track: [number, number][], night: boolean) {
  // grid of the centre line for the clearance round the track
  const local = track.filter((p) => p[0] > -160 && p[0] < 190 && p[1] > -340 && p[1] < -100);
  const near = (x: number, y: number, r: number) => {
    for (const p of local) if (Math.abs(p[0] - x) < r && Math.abs(p[1] - y) < r && Math.hypot(p[0] - x, p[1] - y) < r) return true;
    return false;
  };
  const CELL = 4;
  const blocks: THREE.BufferGeometry[] = [];
  const bridge: THREE.BufferGeometry[] = [];
  // rows of cells inside the footprint, joined into runs: one box per run
  for (let y = -298; y < -134; y += CELL) {
    let runFrom: number | null = null;
    let runKind = 0;
    const flush = (to: number) => {
      if (runFrom === null) return;
      const w = to - runFrom;
      const cx = runFrom + w / 2;
      const cy = y + CELL / 2;
      const g = ground(cx, cy);
      if (runKind === 1) blocks.push(new THREE.BoxGeometry(w, HEIGHT, CELL).translate(cx, g + HEIGHT / 2, -cy));
      else bridge.push(new THREE.BoxGeometry(w, 7, CELL).translate(cx, g + 11 + 3.5, -cy));
      runFrom = null;
    };
    for (let x = -128; x < 152; x += CELL) {
      const cx = x + CELL / 2;
      const cy = y + CELL / 2;
      // over the track only the bridge, high enough to drive under; elsewhere the block
      const kind = !inside(cx, cy) ? 0 : near(cx, cy, 13) ? (cx > 74 && cx < 116 ? 2 : 0) : 1;
      if (kind !== runKind) {
        flush(x);
        if (kind) runFrom = x;
        runKind = kind;
      }
    }
    flush(152);
  }

  const merge = (list: THREE.BufferGeometry[]) => {
    const pos: number[] = [];
    const nor: number[] = [];
    for (const g of list) {
      const ng = g.toNonIndexed();
      pos.push(...(ng.getAttribute("position").array as Float32Array));
      nor.push(...(ng.getAttribute("normal").array as Float32Array));
      ng.dispose();
      g.dispose();
    }
    // facade texture coordinates in metres: a bay every 3 m along the wall, a storey every 3.3 m up (the texture is 8 x 8 of them)
    const uv: number[] = [];
    for (let i = 0; i < pos.length; i += 3) {
      const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
      const [nx, ny] = [nor[i], nor[i + 1]];
      if (Math.abs(ny) > 0.5) uv.push(x / 24, z / 24);
      else uv.push((Math.abs(nx) > 0.5 ? z : x) / 24, y / 26.4);
    }
    return new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
      .setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
      .setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  };
  const blockGeo = merge(blocks);
  const bridgeGeo = merge(bridge);
  // glass, lit from inside at night
  const [facade, lit] = facadeTextures();
  const glass = new THREE.MeshStandardMaterial({ map: facade, color: "#ffffff", metalness: 0.45, roughness: 0.3, emissiveMap: lit, emissive: night ? "#ffd49a" : "#000000", emissiveIntensity: night ? 1.0 : 0 });
  const group = new THREE.Group();
  const blockMesh = new THREE.Mesh(blockGeo, glass);
  // no shadows from the hotel: under the real one the track is lit as brightly as anywhere (its own lights stand in for
  // the floodlights it hides)
  blockMesh.receiveShadow = true;
  const bridgeMesh = new THREE.Mesh(bridgeGeo, glass);
  group.add(blockMesh, bridgeMesh);

  // the gridshell: a gently domed lattice over the footprint (and the track between the blocks)
  const W = 290;
  const H = 175;
  const shellGeo = new THREE.PlaneGeometry(W, H, 96, 58).rotateX(-Math.PI / 2).translate(11, 0, 216);
  const p = shellGeo.getAttribute("position");
  const base = ground(11, -216);
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) - 11) / W + 0.5;
    const v = (p.getZ(i) - 216) / H + 0.5;
    p.setY(i, base + SHELL + 9 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
  }
  // keep the panels over the footprint (a few metres beyond its edge, like the real shell's overhang)
  const idx = shellGeo.getIndex()!;
  const keep: number[] = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
    const y = -(p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    if (inside(x, y) || inside(x + 4, y) || inside(x - 4, y) || inside(x, y + 4) || inside(x, y - 4)) keep.push(a, b, c);
  }
  shellGeo.setIndex(keep);
  shellGeo.computeVertexNormals();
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
      blockGeo.dispose();
      bridgeGeo.dispose();
      glass.dispose();
      facade.dispose();
      lit.dispose();
      shellGeo.dispose();
      shellMat.dispose();
    },
  };
}

/** 8 bays by 8 storeys of curtain wall (blue-grey glass, pale slab edges and mullions), and which of its rooms are lit */
function facadeTextures(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    return [c, c.getContext("2d")!] as const;
  };
  const [c1, g1] = mk();
  const [c2, g2] = mk();
  g1.fillStyle = "#c9ced2";
  g1.fillRect(0, 0, 512, 512);
  g2.fillStyle = "#000";
  g2.fillRect(0, 0, 512, 512);
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let f = 0; f < 8; f++)
    for (let b = 0; b < 8; b++) {
      const x = b * 64 + 9;
      const y = f * 64 + 14;
      const pane = g1.createLinearGradient(x, y, x + 46, y + 40);
      pane.addColorStop(0, "#5d7486");
      pane.addColorStop(1, "#22303b");
      g1.fillStyle = pane;
      g1.fillRect(x, y, 46, 40);
      if (rnd() < 0.45) {
        const v = 110 + Math.floor(rnd() * 120);
        g2.fillStyle = `rgb(${v},${Math.floor(v * 0.93)},${Math.floor(v * 0.8)})`;
        g2.fillRect(x, y, 46, 40);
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
