import * as THREE from "three";

/**
 * A night race's floodlights: tall masts every 45 m round the lap, alternating sides, each with a bank of lamps leaning
 * over the track. The lamps are brighter than white, so the bloom makes them glow; the light on the track itself comes
 * from the scene's overhead "sun" (one shadow-casting light stands in for the hundreds of real ones).
 * Track frame: x east, y north; three.js: (x, height, -y).
 */
export function buildFloodlights(centerline: [number, number][], lengthMeters: number, ground: (x: number, y: number) => number, beams = false) {
  const n = centerline.length;
  const step = lengthMeters / n;
  const every = Math.max(1, Math.round(45 / step));
  const OFF = 21;
  const HEIGHT = 17;
  // coarse grid of the centre line, so a mast never stands on another part of the track (hairpins, close straights)
  const cell = 20;
  const grid = new Map<string, [number, number][]>();
  for (const p of centerline) {
    const k = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(p);
  }
  const clear = (x: number, y: number) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) for (const p of grid.get(`${cx + i},${cy + j}`) ?? []) if (Math.hypot(p[0] - x, p[1] - y) < OFF - 3) return false;
    return true;
  };

  const masts: { x: number; y: number; h: number; yaw: number }[] = [];
  for (let k = 0, side = 1; k < n; k += every, side = -side) {
    const a = centerline[(k - 2 + n) % n];
    const b = centerline[(k + 2) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / len) * side;
    const ny = ((b[0] - a[0]) / len) * side;
    const x = centerline[k][0] + nx * OFF;
    const y = centerline[k][1] + ny * OFF;
    if (!clear(x, y)) continue;
    // the lamps face back towards the track
    masts.push({ x, y, h: ground(x, y), yaw: Math.atan2(-nx, ny) });
  }

  const poleGeo = new THREE.CylinderGeometry(0.16, 0.28, HEIGHT, 6).translate(0, HEIGHT / 2, 0);
  const headGeo = new THREE.BoxGeometry(3.4, 1.1, 0.35);
  const poleMat = new THREE.MeshStandardMaterial({ color: "#3b3f45", roughness: 0.6, metalness: 0.5 });
  // brighter than white: picked up by the bloom
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9, 8.2), toneMapped: false });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, masts.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, masts.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  masts.forEach((s, i) => {
    m.compose(new THREE.Vector3(s.x, s.h, -s.y), q.identity(), one);
    poles.setMatrixAt(i, m);
    // the bank leans 1.2 m out over the barrier and tips down towards the track
    const out = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)).multiplyScalar(1.2);
    e.set(0.5, s.yaw, 0, "YXZ");
    m.compose(new THREE.Vector3(s.x, s.h + HEIGHT, -s.y).add(out), q.setFromEuler(e), one);
    heads.setMatrixAt(i, m);
  });
  poles.castShadow = true;
  const group = new THREE.Group();
  group.add(poles, heads);
  // the light in the night's haze: a cone from each bank, fading before the ground, seen best side on
  const LONG = 15;
  const beamGeo = new THREE.CylinderGeometry(1.3, 5.6, LONG, 20, 1, true).translate(0, -LONG / 2, 0);
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: `varying float vDown; varying vec3 vN; varying vec3 vEye;
      void main() {
        vDown = -position.y / ${LONG.toFixed(1)};
        vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalMatrix * mat3(instanceMatrix) * normal;
        vEye = v.xyz;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `varying float vDown; varying vec3 vN; varying vec3 vEye;
      void main() {
        float side = abs(dot(normalize(vN), normalize(vEye)));
        float far = length(vEye);
        float a = pow(1.0 - vDown, 1.7) * smoothstep(0.0, 0.8, side) * smoothstep(4.0, 22.0, far) * exp(-far * 0.004);
        gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * a * 0.075, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  if (beams) {
    const light = new THREE.InstancedMesh(beamGeo, beamMat, masts.length);
    masts.forEach((s, i) => {
      const out = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)).multiplyScalar(1.4);
      e.set(-0.5, s.yaw, 0, "YXZ");
      m.compose(new THREE.Vector3(s.x, s.h + HEIGHT, -s.y).add(out), q.setFromEuler(e), one);
      light.setMatrixAt(i, m);
    });
    light.renderOrder = 4;
    group.add(light);
  }
  return {
    group,
    count: masts.length,
    dispose() {
      poleGeo.dispose();
      headGeo.dispose();
      poleMat.dispose();
      headMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
    },
  };
}
