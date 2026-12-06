import * as THREE from "three";

/**
 * The circuits' famous landmarks, from the map's points (track metres; three's world is (x, h, -y)): Suzuka's big wheel,
 * and Austin's observation tower with its red veil. Each returns a group stood at (x, base, -y).
 */

type Keep = <T extends { dispose(): void }>(t: T) => T;

const place = (g: THREE.Group, x: number, y: number, base: number, rot = 0) => {
  g.position.set(x, base, -y);
  g.rotation.y = rot;
  g.traverse((m) => {
    if (m instanceof THREE.Mesh) m.castShadow = m.receiveShadow = true;
  });
  return g;
};

/** a Ferris wheel `d` metres across: two white rims with spokes, an A-frame each side, coloured gondolas */
export function ferrisWheel(x: number, y: number, base: number, d: number, facing: number, keep: Keep): THREE.Group {
  const g = new THREE.Group();
  const white = keep(new THREE.MeshStandardMaterial({ color: "#eef0f2", roughness: 0.45, metalness: 0.4 }));
  const R = d / 2;
  const hub = R + 4;
  const wheel = new THREE.Group();
  wheel.position.y = hub;
  for (const z of [-2.2, 2.2]) {
    const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(R, 0.35, 6, 96)), white);
    rim.position.z = z;
    wheel.add(rim);
    const inner = new THREE.Mesh(keep(new THREE.TorusGeometry(R * 0.92, 0.18, 5, 96)), white);
    inner.position.z = z;
    wheel.add(inner);
  }
  const spokes = 32;
  const spoke = keep(new THREE.CylinderGeometry(0.09, 0.09, R, 4));
  const cross = keep(new THREE.CylinderGeometry(0.12, 0.12, 4.4, 4));
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * Math.PI * 2;
    for (const z of [-2.2, 2.2]) {
      const s = new THREE.Mesh(spoke, white);
      s.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, z * 0.6);
      s.rotation.z = a - Math.PI / 2;
      s.rotation.x = z > 0 ? -0.08 : 0.08; // spokes lean in from the rims to the narrower hub
      wheel.add(s);
    }
    const c = new THREE.Mesh(cross, white);
    c.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    c.rotation.x = Math.PI / 2;
    wheel.add(c);
  }
  const hubMesh = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.4, 1.4, 3.2, 16)), white);
  hubMesh.rotation.x = Math.PI / 2;
  wheel.add(hubMesh);
  // gondolas hang from every other cross bar, the colours of a funfair
  const colours = ["#d8352a", "#f2b632", "#2f7fc4", "#3e9e57", "#e8e6df", "#c94f9a"].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.2 })));
  const cab = keep(new THREE.CylinderGeometry(1.1, 1.1, 2.0, 10));
  const glass = keep(new THREE.MeshStandardMaterial({ color: "#2a3a44", roughness: 0.1, metalness: 0.5 }));
  const pane = keep(new THREE.CylinderGeometry(1.13, 1.13, 0.8, 10, 1, true));
  for (let k = 0; k < spokes; k += 2) {
    const a = (k / spokes) * Math.PI * 2;
    const c = new THREE.Mesh(cab, colours[(k / 2) % colours.length]);
    c.position.set(Math.cos(a) * R, Math.sin(a) * R - 1.6, 0);
    wheel.add(c);
    const p = new THREE.Mesh(pane, glass);
    p.position.copy(c.position).add(new THREE.Vector3(0, 0.2, 0));
    wheel.add(p);
  }
  wheel.rotation.z = 0.13;
  g.add(wheel);
  // the A-frame legs, splayed out each side to a base 0.6 of the wheel wide
  const leg = keep(new THREE.CylinderGeometry(0.45, 0.7, 1, 8));
  for (const z of [-4.2, 4.2])
    for (const sx of [-1, 1]) {
      const fx = sx * R * 0.3;
      const fz = z * 1.6;
      const len = Math.hypot(fx, hub, fz - z);
      const l = new THREE.Mesh(leg, white);
      l.scale.y = len;
      l.position.set(fx / 2, hub / 2, (fz + z) / 2);
      l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-fx, hub, z - fz).normalize());
      g.add(l);
    }
  // the boarding station under it
  const station = new THREE.Mesh(keep(new THREE.BoxGeometry(14, 3.2, 12)), keep(new THREE.MeshStandardMaterial({ color: "#d9d4ca", roughness: 0.8 })));
  station.position.y = 1.6;
  g.add(station);
  return place(g, x, y, base, facing);
}

/**
 * Austin's observation tower: a slim concrete core, the round deck 70 m up and the red steel tubes of the veil sweeping
 * from the deck's rim down to a wide ring on the ground.
 */
export function observationTower(x: number, y: number, base: number, keep: Keep): THREE.Group {
  const g = new THREE.Group();
  const concrete = keep(new THREE.MeshStandardMaterial({ color: "#d8d6d0", roughness: 0.85 }));
  const red = keep(new THREE.MeshStandardMaterial({ color: "#c41f26", roughness: 0.45, metalness: 0.35 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: "#4d5f6a", roughness: 0.08, metalness: 0.6 }));
  const H = 70;
  const core = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.6, 3.4, H, 20)), concrete);
  core.position.y = H / 2;
  g.add(core);
  // the deck: a glass band between a floor and a roof slab, 10 m across
  const floor = new THREE.Mesh(keep(new THREE.CylinderGeometry(5.6, 5.0, 1.0, 32)), concrete);
  floor.position.y = H;
  const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(5.3, 5.3, 3.0, 32)), glass);
  band.position.y = H + 2;
  const roof = new THREE.Mesh(keep(new THREE.CylinderGeometry(6.2, 5.6, 0.8, 32)), concrete);
  roof.position.y = H + 3.9;
  g.add(floor, band, roof);
  // the veil: 17 tubes, each a curve from the deck's rim out and down to a ring 26 m wide, bowed outwards like a tent
  const tubes = 17;
  for (let k = 0; k < tubes; k++) {
    const a = (k / tubes) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 24; s++) {
      const t = s / 24;
      const r = 5.8 + (13 - 5.8) * t + Math.sin(t * Math.PI) * 3.5;
      // the tubes twist a little round the tower on the way down
      const tw = a + t * 0.35;
      pts.push(new THREE.Vector3(Math.cos(tw) * r, H + 1 - (H + 1) * Math.pow(t, 0.85), Math.sin(tw) * r));
    }
    g.add(new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.42, 6)), red));
  }
  // the pavilion at its foot
  const foot = new THREE.Mesh(keep(new THREE.CylinderGeometry(9, 9, 4, 24)), concrete);
  foot.position.y = 2;
  g.add(foot);
  return place(g, x, y, base);
}
