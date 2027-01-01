import * as THREE from "three";
import { type CarLook, type buildCarF1, DEEP_GLSL, FINISH, FLIPPED, type Sample } from "./carF1";
import type { CarParts, Finish } from "./garage";

/**
 * The rack: what can be picked in the garage, as real things standing on a ledge in front of the camera. Paint on the
 * speed shapes a paint shop sprays its samples on, liveries on scale models, tyres and rims as whole wheels, wings as
 * themselves. The page's own buttons lie over them, unseen: they do the sliding, the focus and the names, and each
 * thing here stands wherever its button is. One that is picked flies to its place on the car.
 */
export type RackItem =
  | { kind: "paint"; colour: string; finish: Finish }
  | { kind: "car"; look: CarLook }
  | { kind: "wheel"; parts: CarParts }
  /** a pack's piece, drawn beforehand (dev/bake-garage.html): 480 x 300 */
  | { kind: "picture"; src: string; at: "frontWing" | "rearWing" }
  | { kind: "part"; part: "frontWing" | "rearWing" | "halo" | "cover" | "extra"; style: string };
/** where the buttons are now (px on the canvas): the strip, the ledge's height on it, where the dark behind the names starts, and the first button and its width */
export interface RackPlace {
  left: number;
  right: number;
  top: number;
  ledge: number;
  shade: number;
  first: number;
  each: number;
}
type Car = ReturnType<typeof buildCarF1>;

/** how each kind stands: turned about the upright, then leant towards the camera */
const POSE: Record<string, [turn: number, lean: number]> = {
  paint: [-0.42, 0.8],
  // (the nose to the right and a little towards the camera)
  car: [-Math.PI / 2 - 0.35, 0.22],
  wheel: [Math.PI / 2 - 0.42, 0.06],
  picture: [0, 0],
  frontWing: [Math.PI + 0.45, 0.35],
  rearWing: [0.5, 0.2],
  halo: [Math.PI + 0.7, 0.35],
  cover: [-Math.PI / 2 - 0.4, 0.15],
  extra: [Math.PI + 0.7, 0.2],
};
/** the box round what is drawn of a thing, in the world (a part cut from a bigger mesh keeps the whole one's points) */
const drawn = (o: THREE.Object3D) => {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  o.updateWorldMatrix(true, true);
  o.traverseVisible((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const at = m.geometry.getAttribute("position");
    const idx = m.geometry.index;
    for (let i = 0, n = idx ? idx.count : at.count; i < n; i++) box.expandByPoint(p.fromBufferAttribute(at, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld));
  });
  return box;
};
/** how far in front of the camera (m): nearer than anything of the garage's */
const NEAR = 0.6;

export function buildRack(scene: THREE.Scene, camera: THREE.PerspectiveCamera, still: boolean) {
  // (a layer of its own: the floor doesn't mirror it, and pictures leave it out)
  const LAYER = 1;
  camera.layers.enable(LAYER);
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  scene.add(root);
  const own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (own.push(x), x);

  // a speed shape: a smooth drop, blunt at one end, with a crease along its back to break the light
  const drop = keep(new THREE.SphereGeometry(1, 72, 48));
  {
    const p = drop.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const wide = 0.5 * (1 - 0.3 * x);
      const crease = 1 + 0.16 * Math.exp(-((z * 5) ** 2)) * (1 - x) * 0.5;
      p.setXYZ(i, x, y > 0 ? y * 0.46 * (1 - 0.22 * x) * crease : y * 0.05, z * wide);
    }
    drop.computeVertexNormals();
  }
  const flip = { value: 1 };
  const paintOf = (colour: string, finish: Finish) => {
    const [metalness, roughness, clearcoat, clearcoatRoughness] = FINISH[finish];
    const m = new THREE.MeshPhysicalMaterial({ color: colour, metalness, roughness, clearcoat, clearcoatRoughness, specularIntensity: 0.45, envMapIntensity: 0.9 });
    if (finish === "flip") {
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uFlip: flip });
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${DEEP_GLSL}`).replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb = ${FLIPPED("uFlip")};`);
      };
      m.customProgramCacheKey = () => "lapdle-sample-flip";
    }
    return m;
  };
  const ring = keep(new THREE.TorusGeometry(0.5, 0.022, 10, 56).rotateX(Math.PI / 2));
  const ringMat = keep(new THREE.MeshStandardMaterial({ color: "#8d939b", metalness: 0.6, roughness: 0.35 }));

  // ---- the ledge, and the dark behind it that keeps the car off the names
  const ledge = new THREE.Mesh(keep(new THREE.BoxGeometry(1, 1, 1)), keep(new THREE.MeshPhysicalMaterial({ color: "#1a1d22", roughness: 0.32, metalness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2 })));
  const lip = new THREE.Mesh(ledge.geometry, keep(new THREE.MeshBasicMaterial({ color: "#ffffff" })));
  const dark = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(1, 1)),
    keep(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "varying vec2 vUv; void main() { gl_FragColor = vec4(0.031, 0.035, 0.043, 0.96 * smoothstep(1.0, 0.72, vUv.y)); }",
      }),
    ),
  );
  const shade = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const shadeMat = keep(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec2 vUv; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.75 * smoothstep(0.5, 0.1, length(vUv - 0.5))); }",
    }),
  );
  root.add(dark, ledge, lip);

  /** a thing on the ledge: `turner` turns it where it stands, `inner` holds it in its own frame, brought to its middle */
  interface Thing {
    key: string;
    item: RackItem;
    sample: Sample | null;
    holder: THREE.Group;
    turner: THREE.Group;
    inner: THREE.Group;
    size: THREE.Vector3;
    lean: number;
    shadow: THREE.Mesh;
    /** where it is now: 0 to 1 as it comes up, how far it is lifted, how far it has turned */
    up: number;
    lift: number;
    turn: number;
  }
  let car: Car | null = null;
  let things: (Thing | null)[] = [];
  let items: RackItem[] = [];
  let selected = -1;
  let hover = -1;
  let place: (() => RackPlace | null) | null = null;
  let held: { i: number; x: number; y: number } | null = null;
  const flights: { o: THREE.Object3D; from: THREE.Matrix4; to: THREE.Matrix4; t: number; long: number; roll: boolean; shrink: boolean; land(): void }[] = [];
  const trash: Thing[] = [];
  const throwAway = (x: Thing | null) => {
    if (!x) return;
    root.remove(x.holder, x.shadow);
    trash.push(x);
  };

  const make = (item: RackItem): Thing => {
    let sample: Sample | null = null;
    if (item.kind === "paint") {
      const m = paintOf(item.colour, item.finish);
      sample = { object: new THREE.Mesh(drop, m), dispose: () => m.dispose() };
    } else if (item.kind === "car") sample = car!.miniature(item.look);
    else if (item.kind === "wheel") sample = car!.wheelSample(item.parts);
    else if (item.kind === "picture") {
      const map = new THREE.TextureLoader().load(item.src);
      map.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, toneMapped: false });
      const plane = new THREE.PlaneGeometry(1.6, 1);
      sample = { object: new THREE.Mesh(plane, m), dispose: () => [map, m, plane].forEach((x) => x.dispose()) };
    } else sample = car!.partSample(item.part, item.style);
    const holder = new THREE.Group();
    const turner = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(sample?.object ?? new THREE.Mesh(ring, ringMat));
    turner.add(inner);
    holder.add(turner);
    const [turn, lean] = sample ? POSE[item.kind === "part" ? item.part : item.kind] : [0, 0.12];
    drawn(holder).getCenter(inner.position).negate();
    holder.rotation.x = lean;
    turner.rotation.y = turn;
    // (its middle as it stands, so it stays on the ledge)
    const stood = drawn(holder);
    const size = stood.getSize(new THREE.Vector3());
    const shadow = new THREE.Mesh(shade, shadeMat);
    holder.traverse((o) => o.layers.set(LAYER));
    shadow.layers.set(LAYER);
    root.add(holder, shadow);
    return { key: JSON.stringify(item), item, sample, holder, turner, inner, size, lean, shadow, up: still ? 1 : 0, lift: 0, turn: 0 };
  };

  const v = new THREE.Vector3();
  /** a point of the picture (px) in the camera's frame, `d` metres ahead */
  const ahead = (x: number, y: number, w: number, h: number, d: number, out: THREE.Vector3) => {
    out.set((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).applyMatrix4(camera.projectionMatrixInverse);
    return out.multiplyScalar(-d / out.z);
  };
  for (const o of [root, dark, ledge, lip]) o.layers.set(LAYER);

  const pos = [new THREE.Vector3(), new THREE.Vector3()];
  const quat = [new THREE.Quaternion(), new THREE.Quaternion()];
  const size = [new THREE.Vector3(), new THREE.Vector3()];
  const spun = new THREE.Quaternion();
  const spot = new THREE.Vector3();
  const AWAY = new THREE.Vector3(0, 0, -1);
  const AXLE = new THREE.Vector3(1, 0, 0);

  return {
    /** the car whose parts these are: everything on the rack is made again */
    setCar(next: Car | null) {
      things.forEach(throwAway);
      things = items.map(() => null);
      car = next;
    },
    /** what stands on it (none: put away); what is the same stays where it is */
    show(next: RackItem[], where: (() => RackPlace | null) | null) {
      const old = things;
      items = next;
      place = next.length ? where : null;
      held = null;
      hover = -1;
      things = next.map((item) => {
        const key = JSON.stringify(item);
        const k = old.findIndex((x) => x?.key === key);
        const x = k < 0 ? null : old[k];
        if (x) old[k] = null;
        return x;
      });
      old.forEach(throwAway);
    },
    select(i: number) {
      selected = i;
    },
    hover(i: number) {
      hover = i;
    },
    /** picked up and carried by the pointer (px on the canvas), or put down (null) */
    hold(at: typeof held) {
      held = at;
    },
    tint(c: THREE.Color) {
      (lip.material as THREE.MeshBasicMaterial).color.copy(c);
    },
    /** off to its place on the car: `to` in the world, `shrink` for a sample that ends as paint; `land` when it's there */
    fly(i: number, to: THREE.Matrix4, how: { roll?: boolean; shrink?: boolean }, land: () => void) {
      const x = things[i];
      held = null;
      // the one still on its way is there now
      for (const f of flights.splice(0)) {
        scene.remove(f.o);
        f.land();
      }
      if (!x?.sample || still) return land();
      const o = x.inner.clone();
      o.position.set(0, 0, 0);
      o.matrixAutoUpdate = false;
      o.traverse((c) => c.layers.set(0));
      x.inner.updateWorldMatrix(true, false);
      const from = x.inner.matrixWorld.clone();
      scene.add(o);
      flights.push({ o, from, to, t: 0, long: x.item.kind === "car" ? 0.8 : 0.6, roll: !!how.roll, shrink: !!how.shrink, land });
      x.up = -0.6;
    },
    flying: () => flights.length > 0,
    frame(t: number, dt: number, w: number, h: number) {
      for (const f of [...flights]) {
        f.t = Math.min(1, f.t + dt / f.long);
        const k = f.t * f.t * (3 - 2 * f.t);
        f.from.decompose(pos[0], quat[0], size[0]);
        f.to.decompose(pos[1], quat[1], size[1]);
        const near = v.copy(pos[0]).sub(camera.position).length();
        const far = pos[1].distanceTo(camera.position);
        // steady as the eye sees it: its distance and its size grow by the same share every moment
        const along = (near * (far / near) ** k - near) / (far - near || 1);
        pos[0].lerp(pos[1], along);
        pos[0].y += Math.sin(Math.PI * k) * 0.35 * along;
        quat[0].slerp(quat[1], k);
        if (f.roll) quat[0].multiply(spun.setFromAxisAngle(AXLE, (1 - k) * 9));
        const s = size[0].x * (size[1].x / size[0].x) ** along * (f.shrink ? 1 - f.t ** 6 : 1);
        f.o.matrix.compose(pos[0], quat[0], size[0].setScalar(Math.max(1e-4, s)));
        if (f.t < 1) continue;
        flights.splice(flights.indexOf(f), 1);
        scene.remove(f.o);
        f.land();
      }
      if (!flights.length) for (const x of trash.splice(0)) x.sample?.dispose();

      const at = car && place?.();
      root.visible = !!at;
      if (!at) return;
      root.matrix.copy(camera.matrixWorld);
      root.matrixWorldNeedsUpdate = true;
      const px = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * NEAR) / h;
      const high = at.ledge - at.top;
      // (behind everything on the ledge)
      const back = NEAR * 1.35;
      ahead(w / 2, (at.shade + h) / 2, w, h, back, dark.position);
      dark.scale.set(w * px * 1.35 * 1.02, (h - at.shade) * px * 1.35, 1);
      // (its front edge just above the names, and what stands on it in the middle)
      const front = NEAR - 14 * px;
      ahead(w / 2, at.ledge + 8, w, h, front, ledge.position);
      ledge.scale.set(w * px * 1.4, 5 * px, 60 * px);
      ledge.position.z -= 30 * px;
      ahead(w / 2, at.ledge + 7, w, h, front, lip.position);
      lip.position.z += px;
      lip.scale.set(w * px * 1.4, 1.5 * px, px);

      let made = 0;
      const ease = 1 - Math.exp(-dt * 11);
      for (let i = 0; i < items.length; i++) {
        const x0 = at.first + at.each * (i + 0.5);
        const seen = x0 > at.left - at.each && x0 < at.right + at.each;
        let x = things[i];
        // (one new thing a frame, or opening a rack would stop the picture)
        if (!x && seen && !made++) x = things[i] = make(items[i]);
        if (!x) continue;
        x.holder.visible = x.shadow.visible = seen;
        if (!seen) continue;
        const mine = held?.i === i;
        const live = mine || i === hover || i === selected;
        x.up = Math.min(1, x.up + dt / 0.34);
        x.lift += ((mine ? 1 : i === hover ? 0.6 : i === selected ? 0.35 : 0) - x.lift) * ease;
        // things further along the ledge are seen a little from the side, and the picked one sways to show itself
        const aside = ((x0 - w / 2) / w) * 0.3;
        const sway = live && !still ? 0.22 * Math.sin(t / 900) : 0;
        x.turn += (aside + sway - x.turn) * (still ? 1 : ease * 0.5);
        const [turn] = x.sample ? POSE[x.item.kind === "part" ? x.item.part : x.item.kind] : [0];
        x.turner.rotation.y = turn + x.turn;
        const grow = x.up <= 0 ? 0 : 1 - (1 - x.up) ** 3 * Math.cos(x.up * 7);
        const fit = Math.min((at.each * 0.86) / x.size.x, (high * 0.84) / x.size.y) * px * (x.sample ? 1 : 0.8);
        const s = fit * (1 + 0.1 * x.lift);
        x.holder.scale.setScalar(Math.max(1e-6, s * grow));
        const y = at.ledge - (x.size.y * s) / px / 2 - 7 * x.lift;
        ahead(mine ? held!.x : x0, mine ? held!.y : y, w, h, NEAR, v);
        // every one faces the eye, or those at the edges would be drawn out by the wide view
        x.holder.quaternion.setFromUnitVectors(AWAY, spot.copy(v).normalize()).multiply(spun.setFromAxisAngle(AXLE, x.lean));
        // (carried, it hangs a little behind the pointer)
        if (mine || x.holder.position.distanceTo(v) > 1.5 * at.each * px || !x.holder.userData.away) x.holder.position.lerp(v, mine ? Math.min(1, dt * 22) : 1);
        else x.holder.position.lerp(v, Math.min(1, dt * 14));
        if (mine) x.holder.userData.away = true;
        else if (x.holder.position.distanceTo(v) < px) x.holder.userData.away = false;
        ahead(x0, at.ledge + 1, w, h, NEAR, x.shadow.position);
        x.shadow.scale.set(Math.max(1e-6, x.size.x * fit * 1.15 * grow), 1, Math.min(70 * px, x.size.z * fit * 1.1 + 1e-6));
        if (mine) x.shadow.visible = false;
      }
    },
    dispose() {
      things.forEach(throwAway);
      for (const x of trash) x.sample?.dispose();
      for (const d of own) d.dispose();
    },
  };
}
