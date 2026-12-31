import * as THREE from "three";
import { loadPicture } from "./textures";
import { DITHER, type TreeInstance, type TreeKind, kindsOf, treeTone } from "./treeImpostors";

/**
 * The trees standing next to the camera, on computers: Tevy's own models (CC0), their leaf cards thinned out
 * (dev/bakeTrees.ts, near()), in place of the impostors' photographs, which look painted up close. Each frame the
 * nearest ones in view are chosen; each fades in in a moment, dithered, as its photograph fades out.
 */
const FILES = import.meta.glob("./assets/near-trees/*", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const file = (name: string) => FILES[`./assets/near-trees/${name}`];

interface Part {
  leaves: boolean;
  colour: [number, number, number];
  geometry: THREE.BufferGeometry;
  map: THREE.Texture;
}
export type NearModels = Partial<Record<TreeKind, Part[]>>;

/** wood and leaves brought to the tone the photographs are shown in (treeImpostors.ts) */
const WOOD_TONE = new THREE.Color(0.6, 0.58, 0.53);
const LEAF_TONE = { sun: new THREE.Color(2.3, 2.0, 1.5), grey: new THREE.Color(1.1, 1.05, 0.75) };

/** how far the models reach at a normal field of view (m), and how many trees at most */
const REACH = 62;
const MOST = 30;
/** seconds a tree takes to change from photograph to model */
const FADE = 0.15;

/** One file a tree: a JSON header (its length first), then positions, normals, uv and index per part. */
function parse(buf: ArrayBuffer) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { leaves: boolean; colour: [number, number, number]; vertices: number; indices: number; box: [number, number][]; uvBox: [number, number][]; position: number; normal: number; uv: number; index: number; picture: string }[];
  const base = 4 + n;
  const open = (at: number, count: number, box: [number, number][]) => {
    const q = new Uint16Array(buf, base + at, count * box.length);
    return Float32Array.from(q, (v, i) => box[i % box.length][0] + (v / 65535) * box[i % box.length][1]);
  };
  return head.map((h) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(open(h.position, h.vertices, h.box), 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, base + h.normal, h.vertices * 4), 4, true));
    geometry.setAttribute("uv", new THREE.BufferAttribute(open(h.uv, h.vertices, h.uvBox), 2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, base + h.index, h.indices), 1));
    return { ...h, geometry };
  });
}

export async function loadNearTrees(trackId: string): Promise<NearModels> {
  const { broad, conifer } = kindsOf(trackId);
  const out: NearModels = {};
  await Promise.all(
    [...broad, ...(conifer ? [conifer] : [])].map(async (kind) => {
      const parts = parse(await (await fetch(file(`${kind}.bin`))).arrayBuffer());
      // the photographs are taken round the middle of the tree, so the model stands on its middle too
      const mid = (k: number) => (Math.min(...parts.map((p) => p.box[k][0])) + Math.max(...parts.map((p) => p.box[k][0] + p.box[k][1]))) / 2;
      out[kind] = await Promise.all(
        parts.map(async ({ leaves, colour, geometry, picture }) => {
          geometry.translate(-mid(0), 0, -mid(2));
          const map = await loadPicture(file(`${picture}.webp`));
          map.colorSpace = THREE.SRGBColorSpace;
          map.wrapS = map.wrapT = THREE.RepeatWrapping;
          map.anisotropy = 8;
          return { leaves, colour, geometry, map };
        }),
      );
    }),
  );
  return out;
}

export function buildNearTrees(trees: TreeInstance[], models: NearModels, hide: (t: TreeInstance, by: number) => void, scaleOf: (t: TreeInstance) => number, grade: [number, number, number], sun?: THREE.Vector3) {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const meshes: Partial<Record<TreeKind, THREE.InstancedMesh[]>> = {};
  const fades: Partial<Record<TreeKind, THREE.InstancedBufferAttribute>> = {};
  for (const kind of Object.keys(models) as TreeKind[]) {
    const parts = models[kind]!;
    const crown = parts.find((p) => p.leaves)!.geometry;
    crown.computeBoundingBox();
    const middle = crown.boundingBox!.getCenter(new THREE.Vector3());
    const half = crown.boundingBox!.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const shown = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 1).setUsage(THREE.DynamicDrawUsage);
    fades[kind] = shown;
    meshes[kind] = parts.map(({ leaves, colour, geometry, map }) => {
      const mat = new THREE.MeshLambertMaterial({ map, color: new THREE.Color(...colour).multiply(leaves ? LEAF_TONE[sun ? "sun" : "grey"] : WOOD_TONE), alphaTest: leaves ? 0.4 : 0, side: leaves ? THREE.DoubleSide : THREE.FrontSide });
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { uMiddle: { value: middle }, uHalf: { value: half }, uSun: { value: sun ?? new THREE.Vector3() } });
        s.vertexShader = s.vertexShader
          .replace("#include <common>", "#include <common>\nattribute float iShown;\nuniform vec3 uMiddle;\nuniform vec3 uHalf;\nvarying float vFade;\nvarying float vDeep;\nvarying vec3 vToEye;")
          .replace(
            "#include <beginnormal_vertex>",
            `#include <beginnormal_vertex>
  vec3 inCrown = (position - uMiddle) / uHalf;
  ${leaves ? "objectNormal = normalize(mix(objectNormal, normalize(inCrown + vec3(0.0, 0.25, 0.0)), 0.65));" : ""}
  // deep inside the crown it's dark, and darker underneath
  vDeep = ${leaves ? "mix(0.34, 1.0, smoothstep(0.25, 1.0, length(inCrown))) * mix(0.72, 1.0, smoothstep(-0.9, 0.5, inCrown.y))" : "mix(1.0, 0.4, smoothstep(-1.15, -0.7, inCrown.y))"};
  vFade = iShown;
  vToEye = cameraPosition - (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`,
          );
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", `#include <common>\nuniform vec3 uSun;\nvarying float vFade;\nvarying float vDeep;\nvarying vec3 vToEye;\n${DITHER}`)
          .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n  if (treeDither(gl_FragCoord.xy) >= vFade) discard;")
          .replace(
            "#include <map_fragment>",
            `#include <map_fragment>
  ${leaves ? `// smaller pictures of a leaf lose their edges: keep the crown as full further off
  vec2 px = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * 1024.0;
  diffuseColor.a *= 1.0 + 0.35 * max(0.0, log2(max(px.x, px.y)));` : ""}
  diffuseColor.rgb *= vDeep;`,
          )
          // the crown's own normal on both sides of a leaf
          .replace("#include <normal_fragment_begin>", leaves ? "vec3 normal = normalize(vNormal);\n  vec3 nonPerturbedNormal = normal;\n  float faceDirection = 1.0;" : "#include <normal_fragment_begin>")
          .replace(
            "#include <opaque_fragment>",
            `${leaves ? "// against the sun the leaves glow\n  outgoingLight += diffuseColor.rgb * vec3(1.9, 2.1, 0.7) * pow(max(dot(-normalize(vToEye), uSun), 0.0), 2.0);\n  outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, 0.62);" : ""}\n#include <opaque_fragment>`,
          );
      };
      mat.customProgramCacheKey = () => `near-tree-${leaves}`;
      const mesh = new THREE.InstancedMesh(geometry, mat, MOST * 2);
      geometry.setAttribute("iShown", shown);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 6), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      group.add(mesh);
      disposables.push(geometry, map, mat, mesh);
      return mesh;
    });
  }

  // the trees by 32 m squares, to look only at those around
  const CELL = 32;
  const cells = new Map<string, TreeInstance[]>();
  for (const t of trees) {
    if (!models[t.kind]) continue;
    const key = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    const list = cells.get(key);
    if (list) list.push(t);
    else cells.set(key, [t]);
  }
  const at = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const look = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const bark = new THREE.Color(1, 1, 1);
  /** the trees with a model now, and how much of it shows (0..1) */
  const shown = new Map<TreeInstance, number>();
  let clock = 0;
  const update = (t: number, camera: THREE.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    camera.getWorldPosition(at);
    camera.getWorldDirection(look);
    // a cut to another camera: no fading, everything in place at once
    const step = at.distanceTo(last) > 25 ? 1 : Math.min(1, Math.abs(t - clock) / FADE);
    clock = t;
    last.copy(at);
    // a long lens brings trees closer: the models reach further
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const reach = Math.min(REACH * (0.52 / half), 220);
    const wide = Math.cos(Math.min(1.5, Math.atan(half * Math.hypot(1, camera.aspect)) + 0.2));
    const flat = Math.hypot(look.x, look.z) || 1;
    const seen: { t: TreeInstance; d: number }[] = [];
    for (let x = Math.floor((at.x - reach) / CELL); x <= Math.floor((at.x + reach) / CELL); x++)
      for (let z = Math.floor((at.z - reach) / CELL); z <= Math.floor((at.z + reach) / CELL); z++)
        for (const t of cells.get(`${x},${z}`) ?? []) {
          const dx = t.x - at.x;
          const dz = t.z - at.z;
          const d = Math.hypot(dx, dz);
          if (d < reach && (d < 14 || (dx * look.x + dz * look.z) / (d * flat) > wide)) seen.push({ t, d });
        }
    seen.sort((a, b) => a.d - b.d);
    const want = new Set(seen.slice(0, MOST).map((s) => s.t));
    for (const t of want) if (!shown.has(t) && shown.size < MOST * 2) shown.set(t, 0);
    const count: Partial<Record<TreeKind, number>> = {};
    for (const [t, was] of shown) {
      const now = THREE.MathUtils.clamp(was + (want.has(t) ? step : -step), 0, 1);
      if (now !== was) hide(t, now);
      if (now === 0 && !want.has(t)) {
        shown.delete(t);
        continue;
      }
      shown.set(t, now);
      const k = (count[t.kind] = (count[t.kind] ?? 0) + 1) - 1;
      const s = scaleOf(t);
      m.makeScale(s, s, s).setPosition(t.x, t.y, t.z);
      const tone = treeTone(t.tint);
      c.setRGB(grade[0] * tone[0], grade[1] * tone[1], grade[2] * tone[2]);
      fades[t.kind]!.setX(k, now);
      meshes[t.kind]!.forEach((mesh, i) => {
        mesh.setMatrixAt(k, m);
        mesh.setColorAt(k, models[t.kind]![i].leaves ? c : bark);
      });
    }
    for (const kind of Object.keys(meshes) as TreeKind[]) {
      fades[kind]!.needsUpdate = true;
      for (const mesh of meshes[kind]!) {
        mesh.count = count[kind] ?? 0;
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
      }
    }
  };
  return { group, update, dispose: () => disposables.forEach((d) => d.dispose()) };
}
