import * as THREE from "three";

/**
 * The hills and mountains on the horizon, from the real skyline round the corner (game/skyline, built by
 * tools/track-builder/src/build-skyline.ts): two rings, the nearer hills in front of the far mountains, each a
 * silhouette at the right height in every direction. They stand far off, so they move with the camera like the sky,
 * lit by the sun from the side it shines on, and fade into the haze towards their foot and with distance, the far
 * ring more than the near one.
 */
export type SkylineData = { near: number[]; far: number[] };

const files = import.meta.glob<SkylineData>("../game/skyline/*.json", { import: "default" });
/** A circuit's skyline for the whole lap: its first corner's, or any corner's it has one for (null: none). */
export async function loadTrackSkyline(trackId: string): Promise<SkylineData | null> {
  const keys = Object.keys(files).filter((k) => new RegExp(`/${trackId}-\\d+\\.json$`).test(k)).sort((a, b) => Number(a.match(/-(\d+)\.json$/)![1]) - Number(b.match(/-(\d+)\.json$/)![1]));
  return keys.length ? files[keys[0]]() : null;
}

export async function loadSkyline(cornerId: string): Promise<SkylineData | null> {
  const load = files[`../game/skyline/${cornerId}.json`];
  return load ? load() : null;
}

/** where each ring stands (m): inside the sky (2000 m) and far beyond the ground the scene builds */
const RADIUS = { near: 1700, far: 1900 };
/** columns per degree of bearing, and how deep each column reaches below the horizon (hidden by the ground) */
const PER_DEG = 2;
const FOOT = -260;

type Tone = { base: string; haze: number };
const TONES: Record<"golden" | "wet", Record<"near" | "far", Tone>> = {
  golden: { near: { base: "#3f4b26", haze: 0.12 }, far: { base: "#6b6c58", haze: 0.42 } },
  wet: { near: { base: "#3f4a41", haze: 0.45 }, far: { base: "#717a83", haze: 0.7 } },
};

export function buildSkyline(data: SkylineData, opts: { wet: boolean; horizon: string; sunDir: THREE.Vector3; /** spurs, gullies, woods and bare rock on the slopes, instead of one tone per bearing */ relief?: boolean; /** hills under a night sky, barely lit */ night?: boolean }): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  // the far ring first, so the near hills draw over it
  for (const layer of ["far", "near"] as const) {
    const deg = data[layer].map((a) => a / 100);
    // nothing to see: a flat horizon (a few hundredths of a degree is the ground's own haze)
    if (Math.max(...deg) < 0.15) continue;
    const r = RADIUS[layer];
    const n = 360 * PER_DEG;
    // the angle at every column, between the measured degrees, with a little roughness on the near hills (woods on the
    // ridges) where there is a hill at all
    const angle = (k: number) => {
      const b = k / PER_DEG;
      const i = Math.floor(b);
      const f = b - i;
      const a = deg[i % 360] * (1 - f) + deg[(i + 1) % 360] * f;
      const rough = layer === "near" && a > 0.25 ? 0.035 * (Math.sin(k * 2.7) + 0.6 * Math.sin(k * 7.3 + 1.1)) : 0;
      return Math.max(-0.5, a + rough);
    };
    const pos: number[] = [];
    const normal: number[] = [];
    const crest: number[] = [];
    const index: number[] = [];
    for (let k = 0; k <= n; k++) {
      const b = (k / n) * Math.PI * 2;
      const out = new THREE.Vector3(Math.sin(b), 0, -Math.cos(b));
      const along = new THREE.Vector3(Math.cos(b), 0, Math.sin(b));
      const top = r * Math.tan((angle(k) * Math.PI) / 180);
      // the face looks back towards the camera, turned along the ridge by its slope (a peak's two sides catch the sun
      // differently) and tipped up a little
      // (with relief the slope is taken over 12 degrees: the one-degree steps of the data showed as upright stripes)
      const w = opts.relief ? 12 : 1;
      const slope = ((angle((k + w) % n) - angle((k - w + n) % n)) * Math.PI) / 180 / ((2 * Math.PI * w) / n);
      const nv = out.clone().negate().addScaledVector(along, -slope * 4).add(new THREE.Vector3(0, 0.7, 0)).normalize();
      for (const y of [top, FOOT]) {
        pos.push(out.x * r, y, out.z * r);
        normal.push(nv.x, nv.y, nv.z);
        crest.push(Math.max(top, 1));
      }
      if (k < n) {
        const a = k * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geo.setAttribute("crest", new THREE.Float32BufferAttribute(crest, 1));
    geo.setIndex(index);
    const tone = TONES[opts.wet ? "wet" : "golden"][layer];
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        base: { value: new THREE.Color(tone.base) },
        relief: { value: opts.relief ? 1 : 0 },
        ring: { value: r },
        dim: { value: opts.night ? 0.1 : 1 },
        horizon: { value: new THREE.Color(opts.horizon) },
        haze: { value: tone.haze },
        sun: { value: opts.sunDir.clone().normalize() },
        lit: { value: opts.wet ? 0.25 : 0.75 },
      },
      // the scene's depth buffer is logarithmic: the rings write the same kind of depth, or the sky draws over them
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float crest;
        varying vec3 vNormal;
        varying float vUp;
        varying vec3 vPos;
        void main() {
          vPos = position;
          vNormal = normal;
          vUp = clamp(position.y / crest, 0.0, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `
        #include <logdepthbuf_pars_fragment>
        uniform vec3 base; uniform vec3 horizon; uniform float haze; uniform vec3 sun; uniform float lit; uniform float relief; uniform float ring; uniform float dim;
        varying vec3 vNormal;
        varying float vUp;
        varying vec3 vPos;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // noise that closes on itself after per cells across: once round the horizon
        float noise(vec2 p, float per) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float x0 = mod(i.x, per);
          float x1 = mod(i.x + 1.0, per);
          return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), u.x), mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), u.x), u.y);
        }
        // the slope's bulges: spurs and gullies running down it, broken up smaller
        float bulge(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          float per = 72.0;
          for (int o = 0; o < 4; o++) {
            v += a * (1.0 - abs(2.0 * noise(p, per) - 1.0));
            p = p * 2.0 + vec2(0.0, 7.3);
            per *= 2.0;
            a *= 0.5;
          }
          return v;
        }
        void main() {
          #include <logdepthbuf_fragment>
          vec3 n = normalize(vNormal);
          vec3 tone = base;
          if (relief > 0.5) {
            float turn = atan(vPos.x, -vPos.z) / 6.2831853 + 0.5;
            float cell = ring * 6.2831853 / 72.0;
            // the spurs lean one way and the other as they come down
            vec2 p = vec2(turn * 72.0, vPos.y / (cell * 1.6));
            p.x += 0.5 * sin(p.y * 3.0 + sin(turn * 6.2831853 * 5.0) * 3.0);
            float b = bulge(p);
            float bx = bulge(p + vec2(0.05, 0.0)) - b;
            float by = bulge(p + vec2(0.0, 0.05)) - b;
            vec3 right = normalize(vec3(-n.z, 0.0, n.x));
            n = normalize(n + right * bx * 5.0 - vec3(0.0, 1.0, 0.0) * by * 3.0);
            // woods in the gullies, dry grass between; bare pale rock on the spurs of high ground (from about 200 m)
            float wood = noise(p * 14.0, 1008.0);
            tone *= 0.7 + 0.45 * b + 0.3 * wood;
            float rock = smoothstep(120.0, 330.0, vPos.y) * smoothstep(0.45, 0.72, b + 0.25 * (wood - 0.5));
            tone = mix(tone, vec3(0.36, 0.34, 0.3) * (0.8 + 0.4 * wood), rock * 0.75);
          }
          float light = 0.62 + lit * max(dot(n, sun), 0.0);
          vec3 c = tone * light * dim;
          // thicker haze towards the foot of the hills, where the air between is deepest
          float h = mix(min(1.0, haze + 0.5), haze, smoothstep(0.0, 0.45, vUp));
          gl_FragColor = vec4(mix(c, horizon, h), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    group.add(mesh);
    disposables.push(geo, mat);
  }
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) };
}
