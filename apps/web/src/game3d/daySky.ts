import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";

/**
 * A clear day's sky over a circuit: the sky's colour from the scattering of sunlight in the air (the Preetham model,
 * three.js's Sky: deep blue overhead, paler and hazier towards the horizon, brightest round the sun), a layer of
 * fair-weather cumulus drawn from noise high above that drifts slowly, and the same sky as the light the scene reflects.
 * The haze at ground level (the scene's fog) takes the horizon's colour, so far hills fade into the sky as through real
 * air. Everything here moves with the camera.
 */
export interface DaySky {
  group: THREE.Group;
  /** the sky as an environment map, for reflections and the soft light from all round */
  environment: THREE.Texture;
  /** the horizon's colour, for the fog */
  horizon: THREE.Color;
  update(camera: THREE.Camera, time: number): void;
  dispose(): void;
}

const CLOUD_VERT = /* glsl */ `
varying vec3 vWorld;
#include <common>
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const CLOUD_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uCamera;
uniform vec3 uHorizon;
uniform float uCoverage;
uniform float uGrey;
uniform float uDim;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
// heaped clouds: rounded billows on a big slow pattern, their edges broken up finer
float cloud(vec2 p) {
  vec2 q = p + 0.35 * vec2(noise(p * 1.7), noise(p * 1.7 + 5.2));
  float base = fbm(q);
  float billow = 1.0 - abs(2.0 * noise(q * 5.0) - 1.0);
  billow = 0.6 * billow + 0.4 * (1.0 - abs(2.0 * noise(q * 11.0 + 2.3) - 1.0));
  return base * 0.8 + billow * 0.12 + fbm(q * 9.0) * 0.16;
}
void main() {
  vec2 p = vWorld.xz / 2600.0 + vec2(uTime * 0.0035, uTime * 0.0012);
  float n = cloud(p);
  // fair-weather clouds fray at the edges, down to the finest wisp the screen can show, and thin out to blue
  float px = length(fwidth(p));
  if (uGrey < 0.5) n += (fbm(p * 26.0 + n * 3.0) - 0.5) * 0.17 * (1.0 - smoothstep(0.008, 0.04, px));
  float d = smoothstep(uCoverage, uCoverage + mix(0.2, 0.1, uGrey), n);
  // high above them, thin streaks of ice drawn out by the wind
  vec2 s = mat2(0.86, 0.5, -0.5, 0.86) * p;
  float streak = uGrey > 0.5 ? 0.0 : smoothstep(0.46, 0.95, fbm(s * vec2(0.9, 5.5) + 0.6 * noise(s * 2.0))) * 0.5;
  if (max(d, streak) < 0.01) discard;
  // how much cloud the sunlight crosses to get here: white tops on the sun's side, soft grey away from it
  float thick = smoothstep(uCoverage, uCoverage + 0.3, n);
  vec2 toLight = normalize(uSunDir.xz + 1e-4) * 0.09;
  float shade = smoothstep(uCoverage - 0.05, uCoverage + 0.3, cloud(p + toLight));
  float lit = 1.0 - 0.34 * shade - 0.12 * thick;
  vec3 col = mix(vec3(0.66, 0.71, 0.78), vec3(1.06, 1.04, 1.0), lit);
  if (uGrey < 0.5) {
    col = mix(vec3(0.74, 0.8, 0.89), vec3(1.42, 1.38, 1.31), clamp(1.0 - 0.75 * shade * (0.35 + 0.65 * thick), 0.0, 1.0));
    // the streaks show where there's no heaped cloud in front of them
    float a = d + streak * (1.0 - d);
    col = mix(vec3(1.25, 1.27, 1.3), col, d / a);
    d = a;
  }
  // rain clouds: a low, dark grey lid, darker where it's thick
  col = mix(col, mix(vec3(0.62, 0.64, 0.67), vec3(0.36, 0.38, 0.41), thick) * (0.9 + 0.1 * lit), uGrey);
  // far clouds sink into the haze at the horizon
  vec3 dir = normalize(vWorld - uCamera);
  float fade = smoothstep(0.02, 0.22, dir.y);
  // towards the sun the thin clouds shine (light scattered forward through them) instead of standing dark on the glare
  float toSun = max(dot(dir, normalize(uSunDir)), 0.0);
  col += vec3(1.0, 0.95, 0.85) * (pow(toSun, 6.0) * 1.6 + pow(toSun, 40.0) * 3.0) * (1.0 - thick * 0.7) * (1.0 - uGrey);
  gl_FragColor = vec4(mix(uHorizon, col * uDim, fade), mix(d * fade * 0.92, 1.0, uGrey));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** How bright the clear sky is drawn, against the light it gives the scene. */
const DIM = 0.36;

export function buildDaySky(renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3, opts: { coverage?: number; overcast?: boolean; horizon?: string; street?: boolean } = {}): DaySky {
  const grey = !!opts.overcast;
  const group = new THREE.Group();
  const sky = new Sky();
  sky.scale.setScalar(15000);
  const u = sky.material.uniforms;
  // a clear, slightly hazy summer day in the Ardennes
  // or a wet one: a thick grey sky, the sun only a brighter patch in it
  u.turbidity.value = grey ? 14 : 5;
  u.rayleigh.value = grey ? 0.25 : 0.8;
  u.mieCoefficient.value = grey ? 0.03 : 0.004;
  u.mieDirectionalG.value = grey ? 0.6 : 0.82;
  u.sunPosition.value.copy(sunDir).multiplyScalar(1000);
  // the horizon's colour, as the sky draws it a little above the horizon away from the sun
  // (a camera exposed for the track in the sun: the sky keeps its blue and the clouds their shapes, instead of burning out)
  const horizon = new THREE.Color(grey ? "#9aa1a7" : (opts.horizon ?? "#c3d0dc")).multiplyScalar(grey ? 1 : DIM);
  // a real summer sky photographs paler than the model's pure blue; under rain clouds there's only their grey, down to the ground
  const drawn = grey ? `vec3( ${horizon.toArray().map((c) => c.toFixed(4)).join(", ")} )` : "mix( vec3( dot( texColor, vec3( 0.2126, 0.7152, 0.0722 ) ) ), texColor, 0.46 ) * 1.12";
  sky.material.fragmentShader = sky.material.fragmentShader.replace("gl_FragColor = vec4( texColor, 1.0 );", `gl_FragColor = vec4( ( ${drawn} ) * ${grey ? "1.0" : DIM.toFixed(2)}, 1.0 );`);
  group.add(sky);

  // the cloud layer: a wide plane 1.8 km up
  const cloudMat = new THREE.ShaderMaterial({
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uCamera: { value: new THREE.Vector3() },
      uHorizon: { value: new THREE.Color() },
      uCoverage: { value: opts.coverage ?? (grey ? 0.12 : 0.56) },
      uGrey: { value: grey ? 1 : 0 },
      uDim: { value: grey ? 1 : DIM },
    },
  });
  const cloudGeo = new THREE.PlaneGeometry(40000, 40000, 1, 1).rotateX(-Math.PI / 2);
  const clouds = new THREE.Mesh(cloudGeo, cloudMat);
  clouds.position.y = 1800;
  clouds.frustumCulled = false;
  clouds.renderOrder = -1;
  group.add(clouds);

  // the environment: the sky (with its sun) and a dark green ground below, prefiltered for reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  for (const k of ["turbidity", "rayleigh", "mieCoefficient", "mieDirectionalG"] as const) envSky.material.uniforms[k].value = u[k].value;
  envSky.material.uniforms.sunPosition.value.copy(u.sunPosition.value);
  // the reflections take the drawn sky's paler blue, without the glare round the sun: it bleached a car seen against it
  // (and a camera set for the shade sees it nearly neutral: lit by the full blue, every shaded wall was navy)
  const lit = grey ? drawn : drawn.replace("0.46", "0.3");
  envSky.material.fragmentShader = envSky.material.fragmentShader.replace("vec4( texColor, 1.0 )", `vec4( min( ${lit}, vec3( 2.0 ) ), 1.0 )`);
  envScene.add(envSky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: opts.street ? (grey ? "#3a3a38" : "#77726a") : grey ? "#33392f" : "#3f4a33" }));
  // under the rain clouds the light comes from all round, grey
  const lid = grey ? new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), new THREE.MeshBasicMaterial({ color: "#7a8086", side: THREE.BackSide })) : null;
  if (lid) envScene.add(lid);
  // the sun's disc in the sky is thousands of times brighter than the sky, and every glossy surface turned to a mirror of
  // it (a car seen against a low sun went white): in the reflections it's a bright patch, the sunlight itself comes from
  // the scene's sun
  const disc = grey ? null : new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.7) }));
  if (disc) {
    disc.position.copy(sunDir).normalize().multiplyScalar(50);
    disc.lookAt(0, 0, 0);
    envScene.add(disc);
  }
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -5;
  envScene.add(ground);
  const env = pmrem.fromScene(envScene, 0.02);
  pmrem.dispose();
  envSky.geometry.dispose();
  envSky.material.dispose();
  ground.geometry.dispose();
  lid?.geometry.dispose();
  disc?.geometry.dispose();
  (disc?.material as THREE.Material | undefined)?.dispose();
  (lid?.material as THREE.Material | undefined)?.dispose();
  (ground.material as THREE.Material).dispose();

  cloudMat.uniforms.uHorizon.value.copy(horizon);

  return {
    group,
    environment: env.texture,
    horizon,
    update(camera, time) {
      group.position.set(camera.position.x, 0, camera.position.z);
      sky.position.set(0, camera.position.y, 0);
      cloudMat.uniforms.uTime.value = time;
      (cloudMat.uniforms.uCamera.value as THREE.Vector3).copy(camera.position);
    },
    dispose() {
      sky.geometry.dispose();
      sky.material.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      env.dispose();
    },
  };
}

/**
 * A night race's sky: deep blue-black overhead, a little paler at the horizon where the city's and the floodlights'
 * glow lifts it, a few hundred stars, and the same dark dome (with a bright band of lights round the horizon, the
 * other floodlit stands) as what glossy surfaces reflect.
 */
export function buildNightSky(renderer: THREE.WebGLRenderer, wet = false): DaySky {
  const top = new THREE.Color("#04070f");
  const horizon = new THREE.Color("#1c2536");
  const dome = (radius: number, glow: number) =>
    new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTop: { value: top }, uHorizon: { value: horizon }, uGlow: { value: glow } },
        vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader:
          "uniform vec3 uTop; uniform vec3 uHorizon; uniform float uGlow; varying vec3 vDir; void main(){ float h = max(vDir.y, 0.0); vec3 c = mix(uHorizon, uTop, pow(h, 0.45)); c += uGlow * vec3(1.0, 0.92, 0.8) * exp(-abs(vDir.y) * 40.0); gl_FragColor = vec4(c, 1.0); }",
      }),
    );
  const group = new THREE.Group();
  const sky = dome(14000, 0);
  sky.renderOrder = -2;
  group.add(sky);
  // stars: fixed points on the upper dome, a few brighter than the rest
  // a city sky: only the brightest stars get through the glow
  const n = 160;
  const pos = new Float32Array(n * 3);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const y = 0.12 + 0.88 * rnd();
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 13000, y * 13000, Math.sin(a) * r * 13000], i * 3);
  }
  const starGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const starMat = new THREE.PointsMaterial({ color: "#cfd8ff", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -1;
  // under rain clouds, no stars
  stars.visible = !wet;
  group.add(stars);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envDome = dome(100, 2.2);
  envScene.add(envDome);
  const env = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envDome.geometry.dispose();
  (envDome.material as THREE.Material).dispose();

  return {
    group,
    environment: env.texture,
    horizon,
    update(camera) {
      group.position.set(camera.position.x, camera.position.y, camera.position.z);
    },
    dispose() {
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      starGeo.dispose();
      starMat.dispose();
      env.dispose();
    },
  };
}
