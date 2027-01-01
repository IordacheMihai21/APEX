import * as THREE from "three";

/**
 * Two things the lap's light needs beyond one shadow map and a fixed sky: shadows all the way down the road, and
 * bodywork that mirrors what the car is driving past.
 */

const STOCK = /directionalLightShadow = directionalLightShadows\[ i \];\s*directLight\.color \*= [^;]+;\s*#endif\s*RE_Direct\( directLight, [^;]+;/;
/**
 * A scene with three shadow-casting directional lights has the sun first, the far map's light second and the car's own
 * third: the sun takes its shade from its own fine map near the car and, past its edge, from the far one, whose light
 * adds nothing itself, and neither does the car's. With two (phones) there is no far map, and no shade past the edge.
 * (Every other scene has one such light at most, and its shaders come out as they were.)
 */
export function patchFarShadows(chunk: string): string {
  if (!STOCK.test(chunk)) throw new Error("three.js changed its directional light loop");
  return chunk.replace(STOCK, (stock) => {
    const [shade, light] = stock.split("#endif");
    return `#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		if ( directLight.visible && receiveShadow ) {
			vec2 off = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 );
			float far = smoothstep( 0.42, 0.48, max( off.x, off.y ) );
			float shade = 1.0;
			if ( far < 1.0 ) {
				directionalLightShadow = directionalLightShadows[ 0 ];
				shade = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
				#if NUM_DIR_LIGHT_SHADOWS > 2
				// the sun is a disc: what stands close by has a sharp edge, a crown or a roof high above a soft one. Looked up
				// again from 5 m nearer the sun (of the map's 800 m), only what is higher than that still shades
				float high = 1.0 - getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, 1.0, directionalLightShadow.shadowBias - 0.00626, 7.0, vDirectionalShadowCoord[ 0 ] );
				if ( high > 0.0 ) shade = mix( shade, getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, 5.0, vDirectionalShadowCoord[ 0 ] ), smoothstep( 0.0, 0.3, high ) );
				#endif
			}
			#if NUM_DIR_LIGHT_SHADOWS > 2
			#define CAR_SHADOW 2
			if ( far > 0.0 ) {
				directionalLightShadow = directionalLightShadows[ 1 ];
				shade = mix( shade, getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] ), far );
			}
			#else
			#define CAR_SHADOW 1
			shade = mix( shade, 1.0, far );
			#endif
			vec2 car = abs( vDirectionalShadowCoord[ CAR_SHADOW ].xy - 0.5 );
			if ( max( car.x, car.y ) < 0.5 ) {
				directionalLightShadow = directionalLightShadows[ CAR_SHADOW ];
				shade = min( shade, getShadow( directionalShadowMap[ CAR_SHADOW ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ CAR_SHADOW ] ) );
			}
			#if NUM_DIR_LIGHT_SHADOWS > 2
			// the shadows of the clouds, seen from the sun like the far map: patches a hundred metres or so across, soft at
			// the edge (the far light gives no light, so its colour carries how dark they are and how many fit across)
			vec3 clouds = directionalLights[ 1 ].color;
			if ( clouds.r > 0.0 ) {
				vec2 c = vDirectionalShadowCoord[ 1 ].xy * clouds.gb;
				c += 0.9 * vec2( sin( c.y * 1.3 + 0.7 ), sin( c.x * 1.1 + 2.1 ) );
				float cover = sin( c.x * 2.3 + 1.2 * sin( c.y * 1.7 ) ) * sin( c.y * 2.1 + 1.1 * sin( c.x * 1.9 + 1.0 ) ) + 0.22 * sin( c.x * 7.1 + 2.0 * sin( c.y * 4.3 ) ) * sin( c.y * 6.3 + c.x * 2.0 );
				shade *= 1.0 - clouds.r * smoothstep( 0.15, 0.5, cover );
			}
			#endif
			directLight.color *= shade;
		}
		#elif NUM_DIR_LIGHT_SHADOWS < 2
		${shade}#endif
		#endif
		#if NUM_DIR_LIGHT_SHADOWS < 2 || UNROLLED_LOOP_INDEX == 0 || UNROLLED_LOOP_INDEX >= NUM_DIR_LIGHT_SHADOWS
		${light.trim()}
		#endif`;
  });
}

/** The box a shadow map must cover to hold every point (three's axes) as seen from the sun, and where the light stands. */
export function fitShadow(points: THREE.Vector3[], sunDir: THREE.Vector3, margin: number) {
  const centre = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
  const back = 2 * Math.max(...points.map((p) => p.distanceTo(centre))) + 600;
  const position = centre.clone().addScaledVector(sunDir, back);
  const view = new THREE.Matrix4().lookAt(position, centre, new THREE.Vector3(0, 1, 0)).setPosition(position).invert();
  const seen = new THREE.Box3().setFromPoints(points.map((p) => p.clone().applyMatrix4(view)));
  return {
    centre,
    position,
    // towards the sun there may be a hillside or a tower
    box: { left: seen.min.x - margin, right: seen.max.x + margin, bottom: seen.min.y - margin, top: seen.max.y + margin, near: Math.max(1, -seen.max.z - 500), far: -seen.min.z + 200 },
  };
}

/** the clouds' shadows repeat over about three of these (m) */
const CLOUD = 130;

/** The whole circuit's shadows in one map, drawn once: nothing in it moves (the cars are in the sun's own map). */
export class FarShadows {
  readonly light = new THREE.DirectionalLight("#000000", 1);
  private drawn = false;
  constructor(points: THREE.Vector3[], sunDir: THREE.Vector3, clouds = 0) {
    THREE.ShaderChunk.lights_fragment_begin = patched;
    const { centre, position, box } = fitShadow(points, sunDir, 90);
    this.light.color.setRGB(clouds, (box.right - box.left) / CLOUD, (box.top - box.bottom) / CLOUD);
    this.light.position.copy(position);
    this.light.target.position.copy(centre);
    const { shadow } = this.light;
    this.light.castShadow = true;
    shadow.mapSize.set(4096, 4096);
    Object.assign(shadow.camera, box);
    shadow.camera.updateProjectionMatrix();
    // (a texel is a quarter to half a metre on the ground)
    const texel = Math.max(box.right - box.left, box.top - box.bottom) / 4096;
    shadow.normalBias = texel * 1.2;
    shadow.bias = (-texel * 1.5) / (box.far - box.near);
    shadow.autoUpdate = false;
  }
  /** `blank`: only make the map (nothing in the scene is visible yet); without one, no shaded surface can be drawn */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cars: THREE.Object3D[], blank = false) {
    if (this.drawn) return;
    this.drawn = !blank;
    const was = cars.map((c) => c.visible);
    for (const c of cars) c.visible = false;
    this.light.shadow.needsUpdate = true;
    renderShadows(renderer, scene);
    cars.forEach((c, i) => (c.visible = was[i]));
  }
  dispose() {
    this.light.dispose();
  }
}

/** (one pixel) drawing to the screen instead builds a second set of shaders, a tenth of a second at the start of the lap */
const nowhere = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
/** Only the shadow maps that are due: they are drawn with any render, so with a camera that sees nothing. */
function renderShadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  const target = renderer.getRenderTarget();
  renderer.setRenderTarget(nowhere);
  const blind = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02);
  blind.position.set(0, 9000, 0);
  blind.lookAt(0, 9001, 1);
  renderer.render(scene, blind);
  renderer.setRenderTarget(target);
}

/**
 * Every shader the shadows may want, before the lap. three.js draws all casters with one material, turned one- or
 * two-sided as it goes, and only notices when the kind of mesh changes too: which of the two it builds depends on what
 * comes into the light in which order, so some were built in the middle of the lap, a late frame each.
 */
export function warmShadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight) {
  const casters: THREE.Mesh[] = [];
  scene.traverse((o) => o instanceof THREE.Mesh && o.castShadow && casters.push(o));
  // one mesh of each kind
  const kinds = new Map<string, THREE.Mesh>();
  for (const o of casters) {
    const cut = [o.material].flat().filter((m) => m.alphaTest > 0).map((m) => m.uuid);
    const key = [o instanceof THREE.InstancedMesh, o instanceof THREE.InstancedMesh && !!o.instanceColor, ...Object.keys(o.geometry.attributes).sort(), ...cut].join();
    if (!kinds.has(key)) kinds.set(key, o);
  }
  const few = [...kinds.values()];
  const undo: (() => void)[] = [];
  for (const o of casters) if (kinds.size && !few.includes(o)) undo.push(() => (o.castShadow = true)), (o.castShadow = false);
  const materials = new Set(few.flatMap((o) => o.material));
  for (const m of materials) {
    const was = m.shadowSide;
    undo.push(() => (m.shadowSide = was));
  }
  for (const o of few) {
    const { frustumCulled, onBeforeShadow } = o;
    // (hidden parents too: a level of detail that isn't up yet)
    for (let q: THREE.Object3D | null = o; q; q = q.parent) {
      const seen = q;
      if (!seen.visible) undo.push(() => (seen.visible = false)), (seen.visible = true);
    }
    undo.push(() => Object.assign(o, { frustumCulled, onBeforeShadow }));
    o.frustumCulled = false;
    o.onBeforeShadow = (_r, _o, _c, _s, _g, depth) => (depth.needsUpdate = true);
  }
  for (const side of [THREE.DoubleSide, THREE.BackSide]) {
    for (const m of materials) m.shadowSide = side;
    sun.shadow.needsUpdate = true;
    renderShadows(renderer, scene);
  }
  for (const back of undo.reverse()) back();
  // (the map now holds a jumble)
  sun.shadow.needsUpdate = true;
}

/** the car's shadow box, half a side, and how far towards the sun its light stands (m) */
const [CAR_BOX, CAR_SUN] = [3.6, 6];
/** the sun's map reaches 60 m or more from its middle: the car may drive this far from there before it is drawn again (m) */
const STEP = 12;

/**
 * The shadows round the car, in two maps: the sun's own holds what stands still (trees, buildings, barriers) and is drawn
 * again only every few metres, and a small one holds the car, every frame. All of it in one map every frame was a third
 * to a half of the whole picture's time.
 */
export class NearShadows {
  readonly light = new THREE.DirectionalLight("#000000", 1);
  private at: THREE.Vector3 | null = null;
  /** `sun.shadow.autoUpdate` set back to true (dev scenes with more cars): the sun's map every frame, as three.js does */
  constructor(private readonly sun: THREE.DirectionalLight, private readonly sunDir: THREE.Vector3, size: number) {
    THREE.ShaderChunk.lights_fragment_begin = patched;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true; // made with the first render: without a map no shaded surface can be drawn
    const { shadow } = this.light;
    this.light.castShadow = true;
    shadow.mapSize.set(size, size);
    Object.assign(shadow.camera, { left: -CAR_BOX, right: CAR_BOX, top: CAR_BOX, bottom: -CAR_BOX, near: 1, far: 60 });
    // (as far off the body, in metres, as the sun's own map: closer, the halo leaves the steering wheel in the dark)
    shadow.bias = -0.0054;
    shadow.normalBias = 0.04;
    shadow.radius = 3;
  }
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D) {
    const p = car.position;
    this.light.target.position.copy(p);
    this.light.position.copy(p).addScaledVector(this.sunDir, CAR_SUN);
    const every = this.sun.shadow.autoUpdate;
    if (!every && this.at && this.at.distanceTo(p) < STEP) return;
    this.at = (this.at ?? new THREE.Vector3()).copy(p);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.sunDir, 400);
    if (every) return;
    this.sun.shadow.needsUpdate = true;
    const was = car.visible;
    car.visible = false;
    renderShadows(renderer, scene);
    car.visible = was;
  }
  dispose() {
    this.light.dispose();
  }
}
const patched = patchFarShadows(THREE.ShaderChunk.lights_fragment_begin);

/** What stands round the car, on the faces of a cube, one every other frame: the lacquer mirrors it. */
export class Surroundings {
  private readonly rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly cube = new THREE.CubeCamera(0.5, 700, this.rt);
  private face = -1;
  private turn = 0;
  /** the crowds, balconies, tyres and lamps: too small to make out in a curved panel, and half the work */
  private readonly small: THREE.Object3D[] = [];
  get texture() {
    return this.rt.texture;
  }
  /** `fresh`: the car has jumped, every face at once; `every`: a face each so many frames */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, fresh: boolean, every = 2) {
    if (this.face < 0) {
      this.cube.coordinateSystem = renderer.coordinateSystem;
      this.cube.updateCoordinateSystem();
      fresh = true;
      scene.traverse((o) => o instanceof THREE.InstancedMesh && this.small.push(o));
    }
    this.turn = (this.turn + 1) % every;
    if (this.turn && !fresh) return;
    this.cube.position.copy(car.position).y += 0.8;
    this.cube.updateMatrixWorld(true);
    const { shadowMap } = renderer;
    const hidden = [car, ...this.small].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    shadowMap.autoUpdate = false;
    for (let k = 0; k < (fresh ? 6 : 1); k++) {
      this.face = (this.face + 1) % 6;
      // (under the car it is always road)
      if (!fresh && this.face === 3) this.face = 4;
      renderer.setRenderTarget(this.rt, this.face);
      renderer.clear(); // the composer turns autoClear off
      renderer.render(scene, this.cube.children[this.face] as THREE.PerspectiveCamera);
    }
    renderer.setRenderTarget(null);
    shadowMap.autoUpdate = true;
    for (const o of hidden) o.visible = true;
  }
  dispose() {
    this.rt.dispose();
  }
}
