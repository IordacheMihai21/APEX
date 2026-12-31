import * as THREE from "three";

/**
 * A grandstand built as the real ones are, from its OpenStreetMap footprint: the rectangle of the footprint turned to
 * the track, concrete tiers stepping up row by row from a front wall, a row of seats on each tier, aisles of steps
 * every 12 m, and, on a deep stand, a roof cantilevered from columns at the back high over the seats (as at Spa's new
 * Raidillon stand). The people in the seats come back as a list of places for the crowd (instanced in buildCrowd).
 * Coordinates are track metres (x east, y north); three's (x, -y).
 */
export interface StandParts {
  concrete: THREE.BufferGeometry[];
  seats: THREE.BufferGeometry[];
  steel: THREE.BufferGeometry[];
  roof: THREE.BufferGeometry[];
  /** where people sit (track metres, height) and which way they face (radians, three's y rotation) */
  people: { x: number; y: number; h: number; face: number; pose?: "stand" | "sit" }[];
}

/** a box in the stand's frame: centred at (t along the stand, f away from the track), from h0 to h1 up */
function boxAt(parts: THREE.BufferGeometry[], o: Frame, t: number, f: number, len: number, depth: number, h0: number, h1: number) {
  if (h1 - h0 < 0.01 || len < 0.01 || depth < 0.01) return;
  const g = new THREE.BoxGeometry(len, h1 - h0, depth);
  g.rotateY(o.angle);
  const x = o.ox + o.tx * t + o.fx * f;
  const y = o.oy + o.ty * t + o.fy * f;
  g.translate(x, o.base + (h0 + h1) / 2, -y);
  parts.push(g);
}

interface Frame {
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  fx: number;
  fy: number;
  angle: number;
  base: number;
}

/**
 * A grandstand is built as one rectangle turned to the track, which is right for a straight one but not for one curved
 * round a hairpin (Yas Marina's): its rectangle covers the corner it wraps, track and all. Such a stand comes back in
 * pieces about 30 m of track long, each the part of the footprint beside that stretch, turned to it.
 * @param near the track point nearest a place and how far along the lap it is (m), or null
 */
export function standPieces(flat: number[], near: (x: number, y: number) => { x: number; y: number; s: number } | null): { flat: number[]; away: [number, number] }[] {
  const n = flat.length / 2;
  let cx = 0, cy = 0, area2 = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    cx += flat[2 * i] / n;
    cy += flat[2 * i + 1] / n;
    area2 += flat[2 * j] * flat[2 * i + 1] - flat[2 * i] * flat[2 * j + 1];
  }
  const awayOf = (x: number, y: number, q: { x: number; y: number }): [number, number] => {
    const d = Math.hypot(x - q.x, y - q.y) || 1;
    return [(x - q.x) / d, (y - q.y) / d];
  };
  const q0 = near(cx, cy);
  const away = q0 ? awayOf(cx, cy, q0) : ([0, -1] as [number, number]);
  // how much of its rectangle, turned so, the footprint fills: a straight stand nearly all of it
  const filled = ([ax, ay]: [number, number]) => {
    let fLo = Infinity, fHi = -Infinity, tLo = Infinity, tHi = -Infinity;
    for (let i = 0; i < n; i++) {
      const f = flat[2 * i] * ax + flat[2 * i + 1] * ay;
      const t = -flat[2 * i] * ay + flat[2 * i + 1] * ax;
      [fLo, fHi, tLo, tHi] = [Math.min(fLo, f), Math.max(fHi, f), Math.min(tLo, t), Math.max(tHi, t)];
    }
    return Math.abs(area2) / 2 / ((fHi - fLo) * (tHi - tLo));
  };
  if (filled(away) >= 0.6) return [{ flat, away }];
  // a straight one that stands askew to the nearest bit of track keeps its own line (the Hungaroring's, by the chicane)
  let longest = 0;
  let square = away;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ex, ey] = [flat[2 * i] - flat[2 * j], flat[2 * i + 1] - flat[2 * j + 1]];
    const l = Math.hypot(ex, ey);
    if (l <= longest) continue;
    longest = l;
    square = ex * away[1] - ey * away[0] > 0 ? [-ey / l, ex / l] : [ey / l, -ex / l];
  }
  if (filled(square) >= 0.85) return [{ flat, away: square }];
  // the footprint's corners and a 2 m grid inside it, sorted by the stretch of track each is beside
  const inside = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [xi, yi, xj, yj] = [flat[2 * i], flat[2 * i + 1], flat[2 * j], flat[2 * j + 1]];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    pts.push([flat[2 * i], flat[2 * i + 1]]);
    [x0, x1, y0, y1] = [Math.min(x0, flat[2 * i]), Math.max(x1, flat[2 * i]), Math.min(y0, flat[2 * i + 1]), Math.max(y1, flat[2 * i + 1])];
  }
  for (let x = x0; x <= x1; x += 2) for (let y = y0; y <= y1; y += 2) if (inside(x, y)) pts.push([x, y]);
  const bins = new Map<number, { pts: number[]; ax: number; ay: number }>();
  for (const [x, y] of pts) {
    const q = near(x, y);
    if (!q) continue;
    const k = Math.floor(q.s / 30);
    const bin = bins.get(k) ?? { pts: [], ax: 0, ay: 0 };
    const [ax, ay] = awayOf(x, y, q);
    bin.pts.push(x, y);
    bin.ax += ax;
    bin.ay += ay;
    bins.set(k, bin);
  }
  return [...bins.values()].filter((b) => b.pts.length >= 8).map((b) => {
    const l = Math.hypot(b.ax, b.ay) || 1;
    return { flat: b.pts, away: [b.ax / l, b.ay / l] as [number, number] };
  });
}

/**
 * @param flat the footprint (x, y pairs)
 * @param away the unit direction from the track towards the back of the stand (track metres)
 * @param height the stand's height (m)
 * @param base the ground under it (m)
 * @param rnd a seeded random number
 * @param occupancy the share of seats taken
 * @param scaffold put up for the weekend: decks on a frame of steel tubes, open underneath, instead of solid concrete
 * @param cover its roof: a flat canopy, a row of white tents drawn up into ridges (Yas Marina), or none (it stands open, or something else covers it)
 */
/** Moves a stand's front back, a metre at a time, until none of its length is over the road (a footprint not quite square to the track is built as its whole rectangle). */
export function clearRoad(piece: { flat: number[]; away: [number, number] }, onRoad: (x: number, y: number) => boolean): void {
  const [fx, fy] = piece.away;
  const along = piece.flat.flatMap((_, i) => (i % 2 ? [] : piece.flat[i + 1] * fx - piece.flat[i] * fy));
  const [t0, t1] = [Math.min(...along), Math.max(...along)];
  for (let n = 0; n < 15; n++) {
    let front = Infinity;
    for (let i = 0; i < piece.flat.length; i += 2) front = Math.min(front, piece.flat[i] * fx + piece.flat[i + 1] * fy);
    let hit = false;
    for (let t = t0; t <= t1 + 0.01 && !hit; t += Math.max(0.5, (t1 - t0) / 40)) hit = onRoad(fx * front - fy * t, fy * front + fx * t);
    if (!hit) return;
    piece.flat = piece.flat.slice();
    for (let i = 0; i < piece.flat.length; i += 2) {
      const f = piece.flat[i] * fx + piece.flat[i + 1] * fy;
      if (f < front + 1) {
        piece.flat[i] += fx * (front + 1 - f);
        piece.flat[i + 1] += fy * (front + 1 - f);
      }
    }
  }
}
export function buildGrandstand(flat: number[], away: [number, number], height: number, base: number, rnd: () => number, occupancy = 0.72, scaffold?: { roof: boolean; fine: boolean }, cover: "flat" | "tents" | "none" = "flat"): StandParts | null {
  const [fx, fy] = away;
  const tx = -fy;
  const ty = fx;
  let fLo = Infinity;
  let fHi = -Infinity;
  let tLo = Infinity;
  let tHi = -Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const f = flat[i] * fx + flat[i + 1] * fy;
    const t = flat[i] * tx + flat[i + 1] * ty;
    fLo = Math.min(fLo, f);
    fHi = Math.max(fHi, f);
    tLo = Math.min(tLo, t);
    tHi = Math.max(tHi, t);
  }
  const depth = fHi - fLo;
  const len = tHi - tLo;
  if (depth < 3 || len < 6) return null;
  // the frame: origin at the front-left corner (track metres), t along the front, f back from the track
  const o: Frame = { ox: tx * tLo + fx * fLo, oy: ty * tLo + fy * fLo, tx, ty, fx, fy, angle: Math.atan2(ty, tx), base };
  const parts: StandParts = { concrete: [], seats: [], steel: [], roof: [], people: [] };

  // the tiers: a 1.4 m front wall, then rows 0.85 m deep rising to the stand's height at the back
  const front = 1.0;
  const rowDepth = 0.85;
  const rows = Math.max(3, Math.floor((depth - front - 0.6) / rowDepth));
  const top = Math.max(5, Math.min(30, height));
  const rise = Math.min(0.55, Math.max(0.3, (top - 1.4) / rows));
  boxAt(parts.concrete, o, len / 2, front / 2, len, front, 0, 1.4);
  // aisles every 12 m: the seats stop for a metre of steps
  const aisle = (t: number) => {
    const k = (t - 6) / 12;
    return Math.abs(k - Math.round(k)) * 12 < 0.6;
  };
  const face = Math.atan2(-fx, fy); // the seats face the track: three's y rotation that turns +z towards -f
  for (let r = 0; r < rows; r++) {
    const f0 = front + r * rowDepth;
    const h = 1.4 + (r + 1) * rise;
    // the tier: solid concrete down to the ground, its tread at h
    boxAt(scaffold ? parts.steel : parts.concrete, o, len / 2, f0 + rowDepth / 2, len, rowDepth, scaffold ? h - 0.08 : 0, h);
    // the seat row: a blue bench with a low back at the front of the tread, broken by the aisles
    let t = 0.4;
    while (t < len - 0.4) {
      const start = t;
      while (t < len - 0.4 && !aisle(t)) t += 0.5;
      const runLen = t - start;
      if (runLen > 0.6) {
        boxAt(parts.seats, o, start + runLen / 2, f0 + 0.32, runLen, 0.42, h, h + 0.42);
        boxAt(parts.seats, o, start + runLen / 2, f0 + 0.55, runLen, 0.06, h + 0.42, h + 0.72);
        // which of the broad diagonal bands of seats it is in, for stands in two colours (Spielberg's)
        for (const g of parts.seats.slice(-2)) g.userData.block = Math.floor((Math.round(start / 12) + r / 6) / 3);
        for (let p = start + 0.25; p < t - 0.2; p += 0.52) {
          if (rnd() > occupancy) continue;
          const x = o.ox + tx * p + fx * (f0 + 0.36);
          const y = o.oy + ty * p + fy * (f0 + 0.36);
          parts.people.push({ x, y, h: base + h + 0.42, face });
        }
      }
      while (t < len - 0.4 && aisle(t)) t += 0.5;
    }
  }
  const backH = 1.4 + rows * rise;
  const fBack = front + rows * rowDepth;
  if (scaffold) {
    // standards every 2.5 m along and up the stand, ledgers tying them every 2 m of height, a brace in every other bay of
    // the back and the ends, a guard rail round the top; the legs go on down, to the harbour bed where it stands in it
    const bay = scaffold.fine ? 2.5 : 5;
    const across = Math.max(1, Math.round(fBack / bay));
    const along = Math.max(1, Math.round(len / bay));
    const deckAt = (f: number) => Math.min(backH, 1.4 + Math.max(0, (f - front) / rowDepth) * rise);
    const W = 0.07;
    const tube = (t0: number, f0: number, h0: number, t1: number, f1: number, h1: number) => {
      const p = (t: number, f: number, h: number) => new THREE.Vector3(o.ox + tx * t + fx * f, base + h, -(o.oy + ty * t + fy * f));
      const [a, b] = [p(t0, f0, h0), p(t1, f1, h1)];
      const g = new THREE.BoxGeometry(W, a.distanceTo(b), W);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      parts.steel.push(g);
    };
    for (let j = 0; j <= across; j++) {
      const f = (fBack * j) / across;
      const deck = deckAt(f);
      for (let i = 0; i <= along; i++) {
        const t = (len * i) / along;
        const outer = i === 0 || i === along || j === across;
        tube(t, f, -5, t, f, deck + (outer && j ? 1.1 : 0));
      }
      for (let h = 2; h < deck; h += 2) tube(0, f, h, len, f, h);
    }
    for (let i = 0; i <= along; i++) {
      const t = (len * i) / along;
      const end = i === 0 || i === along;
      for (let h = 2; h < backH; h += 2) tube(t, front + (Math.max(0, h - 1.4) / rise) * rowDepth, h, t, fBack, h);
      if (end) for (const up of [0.55, 1.1]) tube(t, front, 1.4 + up, t, fBack, backH + up);
      if (i < along && i % 2 === 0) for (let h = 0; h + 2 <= backH; h += 2) tube(t, fBack, h, (len * (i + 1)) / along, fBack, h + 2);
    }
    for (const up of [0.55, 1.1]) tube(0, fBack, backH + up, len, fBack, backH + up);
  } else {
    // the back wall, a parapet with a rail at the top, and the end walls
    boxAt(parts.concrete, o, len / 2, fBack + 0.15, len, 0.3, 0, backH + 1.1);
    for (const t of [0.15, len - 0.15]) {
      const g = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(fBack + 0.3, 0), new THREE.Vector2(fBack + 0.3, backH + 1.1), new THREE.Vector2(front, 1.4 + rise), new THREE.Vector2(0, 1.4)]);
      const side = new THREE.ExtrudeGeometry(g, { depth: 0.3, bevelEnabled: false });
      // the shape's x is back from the track, its y up, the extrusion 0.3 m across: laid into the stand's frame at t
      const pos = side.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const fLocal = pos.getX(i);
        const tLocal = t - 0.15 + pos.getZ(i);
        const x = o.ox + tx * tLocal + fx * fLocal;
        const y = o.oy + ty * tLocal + fy * fLocal;
        pos.setXYZ(i, x, base + pos.getY(i), -y);
      }
      side.computeVertexNormals();
      parts.concrete.push(side);
    }
  }
  // a front rail
  boxAt(parts.steel, o, len / 2, 0.05, len, 0.05, 1.4, 2.4);

  // the roof: on a stand deep enough, a thin canopy cantilevered forward from columns at the back, high over the seats,
  // tilted up a little at the front, with a fascia along its edge
  if (cover !== "none" && (scaffold ? scaffold.roof : depth > 9)) {
    const roofH = backH + 4.2;
    const reach = Math.min(fBack - 1, 0.8 * fBack + 3);
    const fFront = fBack - reach;
    if (cover === "tents") parts.roof.push(tentRoof(o, len, fFront, fBack, roofH));
    const g = new THREE.BoxGeometry(len + 1, 0.25, reach + 0.6);
    g.rotateX(-0.06);
    g.rotateY(o.angle);
    const cf = (fFront + fBack) / 2;
    g.translate(o.ox + tx * (len / 2) + fx * cf, base + roofH + 0.3, -(o.oy + ty * (len / 2) + fy * cf));
    if (cover === "tents") g.dispose();
    else {
      parts.roof.push(g);
      boxAt(parts.steel, o, len / 2, fFront, len + 1, 0.15, roofH, roofH + 0.9);
    }
    for (let t = 0.5; t <= len - 0.5 + 1e-6; t += Math.max(6, len / Math.max(1, Math.round(len / 9)))) {
      boxAt(parts.steel, o, t, fBack + 0.5, 0.45, 0.45, 0, roofH + 0.3);
      // a rafter from the column forward under the roof
      boxAt(parts.steel, o, t, (fFront + fBack + 0.5) / 2, 0.25, reach + 0.5, roofH - 0.35, roofH + 0.15);
    }
  }
  return parts;
}

/** Cloth over a stand: every 9 m a ridge from back to front, higher and further out than the valleys between, the front edge cut in curves. */
function tentRoof(o: Frame, len: number, fFront: number, fBack: number, h: number): THREE.BufferGeometry {
  const bays = Math.max(1, Math.round(len / 9));
  const [across, deep] = [bays * 8, 5];
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= across; i++) {
    // 1 on the ridge, 0 in the valley: straight cloth that hangs a little
    const ridge = (1 - Math.abs(((i / 8) % 1) * 2 - 1)) ** 1.35;
    const t = -0.5 + ((len + 1) * i) / across;
    for (let k = 0; k <= deep; k++) {
      const v = k / deep;
      const f = fBack + 0.6 + (fFront - 2.2 * ridge - fBack - 0.6) * v;
      at.push(o.ox + o.tx * t + o.fx * f, o.base + h + 0.2 + ridge * (1.1 + 2.1 * v) + 0.5 * v, -(o.oy + o.ty * t + o.fy * f));
      if (i && k) {
        const c = i * (deep + 1) + k;
        index.push(c, c - 1, c - deep - 2, c, c - deep - 2, c - deep - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(at.flatMap((_, k) => (k % 3 ? [] : [at[k] / 6, at[k + 2] / 6])), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  if (g.getAttribute("normal").getY(0) < 0) {
    g.setIndex(index.map((_, k) => index[k - (k % 3) + 2 - (k % 3)]));
    g.computeVertexNormals();
  }
  return g;
}

/**
 * The crowd: a person per place, sitting (torso and head), a few standing, shirts in every colour and a few in the
 * teams' colours, as two instanced meshes. `fans`: the colours this circuit's crowd wears more than others, and how often. `lit`: under the lamps of a stand at night.
 */
export function buildCrowd(people: StandParts["people"], rnd: () => number, detail: "full" | "lite" = "full", origin = new THREE.Vector3(), fans: [string, number][] = [], lit = false): { group: THREE.Group; distant: THREE.InstancedMesh; dispose(): void } {
  // faces per person: about 190 on a computer, 70 on a phone (tens of thousands of people)
  const fine = detail === "full";
  const group = new THREE.Group();
  // a seated person: a rounded torso a little flattened front to back, shoulders, a head with hair or a cap, forearms on
  // the lap; all soft shapes (boxes read as toy bricks up close)
  const torsoGeo = new THREE.CapsuleGeometry(0.17, 0.28, fine ? 2 : 1, fine ? 8 : 5);
  torsoGeo.scale(1.15, 1, 0.72);
  torsoGeo.translate(0, 0.32, 0);
  const headGeo = new THREE.SphereGeometry(0.105, fine ? 8 : 5, fine ? 6 : 4);
  headGeo.scale(0.92, 1.08, 1);
  const hairGeo = new THREE.SphereGeometry(0.11, fine ? 8 : 5, fine ? 3 : 2, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const armsGeo = new THREE.CapsuleGeometry(0.05, 0.36, 1, 4);
  armsGeo.rotateZ(Math.PI / 2);
  armsGeo.translate(0, 0, 0.12);
  const torsoMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  const headMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  if (lit)
    for (const mat of [torsoMat, headMat]) {
      mat.onBeforeCompile = (sh) => (sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.34, 0.33, 0.3);"));
      mat.customProgramCacheKey = () => "lapdle-crowd-lit";
    }
  const n = people.length;
  const torsos = new THREE.InstancedMesh(torsoGeo, torsoMat, n);
  const heads = new THREE.InstancedMesh(headGeo, headMat, n);
  const hair = new THREE.InstancedMesh(hairGeo, torsoMat, n);
  const arms = new THREE.InstancedMesh(armsGeo, torsoMat, n);
  // a real crowd is mostly dark, white, grey and navy, with patches of colour: at Spa, a lot of orange (the Dutch
  // fans), the red of Ferrari, team shirts (weights: how often each turns up)
  const palette: [string, number][] = [
    ["#24262b", 11], ["#3a3e45", 9], ["#e9e7e1", 19], ["#c9cbcd", 12], ["#8b9097", 9], ["#2c3650", 8], ["#5b7196", 6], ["#a9bccd", 5],
    ["#7d6a55", 4], ["#c9b698", 4], ["#5c7355", 2], ["#e0702c", 6], ["#b5383a", 6], ["#d9b548", 2], ["#3b918d", 1], ["#3f68b8", 3],
    ...fans,
  ];
  const total = palette.reduce((a, [, w]) => a + w, 0);
  const pick = () => {
    let r = rnd() * total;
    for (const [c, w] of palette) if ((r -= w) <= 0) return c;
    return palette[0][0];
  };
  const skins = ["#f1c7a5", "#e0ac83", "#c68b62", "#a86b45", "#7a4a2c", "#f5d6bd"];
  const hairs = ["#1c1712", "#3b2a1c", "#5e4128", "#8a6a45", "#b9a07a", "#2a2a2a", "#d8d3c8"];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  people.forEach((p, k) => {
    const standing = p.pose ? p.pose === "stand" : rnd() < 0.08;
    const lift = standing ? 0.42 : 0;
    q.setFromAxisAngle(up, p.face + (rnd() - 0.5) * 0.35);
    const sc = 0.9 + rnd() * 0.18;
    const scale = new THREE.Vector3(sc, sc, sc);
    m.compose(new THREE.Vector3(p.x - origin.x, p.h + lift - 0.04 - origin.y, -p.y - origin.z), q, scale);
    torsos.setMatrixAt(k, m);
    const shirt = pick();
    torsos.setColorAt(k, col.set(shirt));
    const cheer = rnd() < 0.05;
    m.compose(new THREE.Vector3(p.x - origin.x, p.h + lift + (cheer ? 0.85 : 0.2) * sc - origin.y, -p.y - origin.z), q, scale);
    arms.setMatrixAt(k, m);
    arms.setColorAt(k, col.set(cheer ? skins[Math.floor(rnd() * skins.length)] : shirt));
    const headY = p.h + lift + 0.76 * sc;
    m.compose(new THREE.Vector3(p.x - origin.x, headY - origin.y, -p.y - origin.z), q, scale);
    heads.setMatrixAt(k, m);
    heads.setColorAt(k, col.set(skins[Math.floor(rnd() * skins.length)]));
    // hair, or a cap in a team's colour
    const cap = rnd() < 0.3;
    m.compose(new THREE.Vector3(p.x - origin.x, headY + 0.01 - origin.y, -p.y - origin.z), q, scale);
    hair.setMatrixAt(k, m);
    hair.setColorAt(k, col.set(cap ? pick() : hairs[Math.floor(rnd() * hairs.length)]));
  });
  for (const mesh of [torsos, heads, hair, arms]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    // culled with the stand's own bounds, not the whole circuit's
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  // far away the heads, hair and arms are less than a pixel: the bodies alone, one draw per stand instead of four
  const distant = new THREE.InstancedMesh(torsoGeo, torsoMat, 0);
  distant.count = n;
  distant.instanceMatrix = torsos.instanceMatrix;
  distant.instanceColor = torsos.instanceColor;
  distant.boundingSphere = torsos.boundingSphere;
  distant.receiveShadow = true;
  return {
    group,
    distant,
    dispose() {
      torsoGeo.dispose();
      headGeo.dispose();
      hairGeo.dispose();
      armsGeo.dispose();
      torsoMat.dispose();
      headMat.dispose();
    },
  };
}
