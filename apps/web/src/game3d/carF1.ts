import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

// the car's geometry decoded on two background threads, not the page's (CSP: worker-src blob:)
MeshoptDecoder.useWorkers?.(2);
import fullUrl from "./car-f1.glb?url";
import liteUrl from "./car-f1-lite.glb?url";
import url1988 from "./car-1988.glb?url";
import liteUrl1988 from "./car-1988-lite.glb?url";
import url1992 from "./car-1992.glb?url";
import liteUrl1992 from "./car-1992-lite.glb?url";
import url2009 from "./car-2009.glb?url";
import liteUrl2009 from "./car-2009-lite.glb?url";
import url2004 from "./car-2004.glb?url";
import liteUrl2004 from "./car-2004-lite.glb?url";
import url2020 from "./car-2020.glb?url";
import liteUrl2020 from "./car-2020-lite.glb?url";
import url2023 from "./car-2023.glb?url";
import liteUrl2023 from "./car-2023-lite.glb?url";
import { buildExtras, buildFrontWing, buildRearWing, type Built } from "./carParts";
import { buildCockpit, cockpitParts, cutOldWheel, wordmarkTexture, type DashData } from "./cockpit";
import { lowPoly } from "./lowPoly";
import { yieldIfLong } from "./quiet";
import { DARK_MARKS, DEFAULT_PARTS, PIECE_YEARS, type CarModel, type CarParts, type Finish, type Garage, type PieceYear } from "./garage";
import { swapNose, swapRearWing } from "./pieceSwap";
import { type RimGeometry, type RimStyle, buildRim } from "./wheelParts";

/**
 * The 3D car of the games: "F1 2026 concept (polygon model)" by Qvist Designs, CC BY 4.0,
 * credited on the Legal page and under the games. The steering wheel and the driver are our own (cockpit.ts).
 * tools/track-builder/src/build-car-f1.ts builds the two files:
 * - car-f1.glb: about a third of the source's triangles, for desktops;
 * - car-f1-lite.glb: a lighter body for phones and the ghosts.
 *
 * Frame: metres, nose along -z, ground at y = 0, the middle of the wheelbase at the origin. Wheels are about their hubs,
 * named wheel-FL/FR/RL/RR.
 * Zone materials: paint (the player's colour), paint2 (the lower bodywork, wings and halo), accent, carbon,
 * interior, light (the rain light).
 */
export const CAR_F1_CREDIT = [
  {
    title: "F1 2026 concept (polygon model)",
    author: "Qvist Designs",
    url: "https://sketchfab.com/3d-models/f1-2026-concept-polygon-model-ea3bde709b1e4dc9b0ec8557d106ed42",
    license: "CC BY 4.0",
  },
  { title: "McLaren MP4/4 1978 (the garage's 1988 car, decals removed)", author: "RickPG001", url: "https://sketchfab.com/3d-models/bb4fe0e40ee740d38be4696c1a75a05d", license: "CC BY 4.0" },
  { title: "Williams FW14B (the garage's 1992 car)", author: "RubénGM14", url: "https://sketchfab.com/3d-models/e84d5941fd354881abdd97ca791e8e2a", license: "CC BY 4.0" },
  { title: "Brawn GP (the garage's 2009 car, lettering removed)", author: "chwashere123", url: "https://sketchfab.com/3d-models/fe961100dcd140fb8d8e7545cbb10bd4", license: "CC BY 4.0" },
  { title: "Oracle Red Bull F1 Car RB19 2023 (the garage's 2023 car, livery removed)", author: "Redgrund", url: "https://sketchfab.com/3d-models/e4afe46f3aab4b23a418da06fc163821", license: "CC BY 4.0" },
  { title: "F1 BMW Williams FW26 2004 (the garage's 2004 car)", author: "Porterito27", url: "https://www.printables.com/model/1051127-f1-bmw-williams-fw26-2004", license: "CC BY 4.0" },
  { title: "F1 Mercedes W11 2020 (the garage's 2020 car)", author: "Porterito27", url: "https://www.printables.com/model/1087865-f1-mercedes-w11-2020", license: "CC BY 4.0" },
] as const;

export type CarDetail = "full" | "lite";
/** each car's files: full detail, lite */
const MODEL_URLS: Record<CarModel, [string, string]> = { "2026": [fullUrl, liteUrl], "1988": [url1988, liteUrl1988], "1992": [url1992, liteUrl1992], "2004": [url2004, liteUrl2004], "2009": [url2009, liteUrl2009], "2020": [url2020, liteUrl2020], "2023": [url2023, liteUrl2023] };
export type RearLights = "off" | "on" | "harvest" | "clip";
/** degrees at the steering wheel per degree at the front wheels */
export const STEER_RATIO = 12;

/** Full detail on a desktop-class device, the lighter body on phones and small or low-memory devices. */
export function carDetail(): CarDetail {
  if (typeof window === "undefined") return "lite";
  const q = new URLSearchParams(location.search).get("car");
  if (q === "full" || q === "lite") return q;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return coarse || (mem !== undefined && mem < 4) ? "lite" : "full";
}

export interface CarLook {
  /** the main colour of the bodywork */
  paint: string;
  /** the lower bodywork, wings and halo */
  paint2?: string;
  /** the 1992 car's cockpit top and airbox (none: the main colour) */
  paint3?: string;
  /**
   * a pattern over the main paint, in `ink`: 1 candy-cane stripes, 2 snowflakes, 3 knitted jumper, 4 racing stripes,
   * 5 chequers, 6 a fade to the tail, 7 camouflage, 8 dazzle, 9 halftone dots (none: plain)
   */
  pattern?: number;
  ink?: string;
  /** pinstripe, endplate tops, nose tip */
  accent?: string;
  /** the 2026 car's wings and halo (none: the second colour) */
  wings?: string;
  halo?: string;
  /** the driver's helmet (none: the main colour) and its visor */
  helmet?: string;
  visor?: string;
  finish?: Finish;
  numberStyle?: Garage["numberStyle"];
  /** the band on the tyres' sidewalls: the compound (yellow medium slicks, blue full wets) */
  tyreBand?: string;
  /** the garage's parts (none: the 2026 car as it comes) */
  parts?: CarParts;
  /** which car: the 2026 car (default), or the 1988 or 1992 car (tools/track-builder/src/build-car-1988.ts, -1992.ts) */
  model?: CarModel;
}

/** the soft tyre's red band, as the softs F1 cars qualify on */
export const SOFT_RED = "#e8121b";
/** the old cars' sidewall lettering */
const ERA_LETTERING = "#d9d9d4";
const VISOR = "#101418";
/** the paint's surface: metalness, roughness, how much lacquer and how rough the lacquer */
export const FINISH: Record<Finish, [number, number, number, number]> = {
  gloss: [0.05, 0.42, 1, 0.06],
  satin: [0.05, 0.5, 0.35, 0.35],
  matte: [0.05, 0.8, 0.02, 0.6],
  metallic: [0.62, 0.34, 1, 0.05],
  chrome: [1, 0.07, 1, 0.03],
  flip: [0.3, 0.36, 1, 0.05],
};
export const DEFAULT_LOOK: Required<Pick<CarLook, "paint" | "paint2" | "accent" | "tyreBand">> = { paint: "#ff6a13", paint2: "#141518", accent: "#f2f2ee", tyreBand: SOFT_RED };

/** the colour a car's bodywork has where another's nose meets it */
const jointOf = (l: CarLook) => (l.model === "1992" ? l.paint2 : l.model === "2023" ? (l.paint3 ?? l.paint) : l.paint) ?? DEFAULT_LOOK.paint;

/** What the scenes do with a car. (Written out: a car with another's nose is built from two of these.) */
export interface CarF1 extends ReturnType<typeof makeCarF1> {}
export const buildCarF1 = (detail: CarDetail = carDetail(), look: CarLook = DEFAULT_LOOK): CarF1 => makeCarF1(detail, look);
function makeCarF1(detail: CarDetail, look: CarLook) {
  const car = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  /** the front wheels, which also steer */
  const front: THREE.Object3D[] = [];
  const mats = new Set<THREE.Material>();
  const geos = new Set<THREE.BufferGeometry>();
  /** the steering wheel, the driver's hands and arms */
  let cockpit: ReturnType<typeof buildCockpit> | null = null;
  let rainLight: THREE.MeshStandardMaterial | null = null;
  let cameras: Record<string, [number, number, number]> = {};

  /** the colours of one coat of paint */
  const coatOf = (l: CarLook) => ({
    uPaint: { value: new THREE.Color(l.paint ?? DEFAULT_LOOK.paint) },
    uPaint2: { value: new THREE.Color(l.paint2 ?? DEFAULT_LOOK.paint2) },
    uAccent: { value: new THREE.Color(l.accent ?? DEFAULT_LOOK.accent) },
    uPaint3: { value: new THREE.Color(l.paint3 ?? l.paint ?? DEFAULT_LOOK.paint) },
    uWing: { value: new THREE.Color(l.wings ?? l.paint2 ?? DEFAULT_LOOK.paint2) },
    uHalo: { value: new THREE.Color(l.halo ?? l.paint2 ?? DEFAULT_LOOK.paint2) },
    uInk: { value: new THREE.Color(l.ink ?? "#ffffff") },
    uPattern: { value: l.pattern ?? 0 },
    uFin: { value: new THREE.Vector4(...FINISH[l.finish ?? "gloss"]) },
    uFlip: { value: l.finish === "flip" ? 1 : 0 },
    // the coat under it, and how far the new one has spread from where it landed (car's frame, m)
    uWas: { value: Array.from({ length: 7 }, () => new THREE.Color()) },
    uWasPattern: { value: 0 },
    uWasFin: { value: new THREE.Vector4() },
    uWasFlip: { value: 0 },
    uWave: { value: new THREE.Vector4(0, 0, 0, 1e4) },
  });
  type Coat = ReturnType<typeof coatOf>;
  const uniforms = {
    ...coatOf(look),
    uCarbon: { value: new THREE.Color("#34363a") },
    uInterior: { value: new THREE.Color("#606266") },
    uMid: { value: -0.1955 },
    // the lacquer's reflections and the depth of the colour under it (setGloss)
    uGloss: { value: 1 },
    uDeep: { value: 0 },
    // what the car is passing, mirrored in the lacquer (setSurroundings)
    uAround: { value: null as THREE.CubeTexture | null },
    uAroundOn: { value: 0 },
  };
  // a glossy clear coat over a satin base, so the sky slides over the bodywork like on a real car; the zones are
  // drawn per pixel (ZONE_GLSL)
  // one material per body mesh (the body, the rear flap): the colours are shared, each has its own place in the car
  const bodyMats = new Set<THREE.MeshPhysicalMaterial>();
  const makeBodyMat = (zone: THREE.Matrix4, coat: Coat = uniforms) => {
    // (the scale models' own few triangles carry no baked occlusion)
    const baked = coat === uniforms;
    const bodyMat = new THREE.MeshPhysicalMaterial({ name: "body", metalness: 0.05, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 0.45, envMapIntensity: 0.8 });
    bodyMats.add(bodyMat);
    bodyMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, coat, { uZone: { value: zone } });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>\nuniform mat4 uZone;\nvarying vec3 vZonePos;\nvarying vec3 vZoneNrm;\nvarying float vAo;${baked ? "\nattribute float _ao;" : ""}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvZonePos = (uZone * vec4(position, 1.0)).xyz;\nvZoneNrm = mat3(uZone) * normal;\nvAo = ${baked ? "_ao" : "1.0"};`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying float vAo;\n${ZONE_GLSL}`)
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 zp = vec3(-vZonePos.x, vZonePos.y, uMid - vZonePos.z);
          vec3 zn = normalize(vec3(-vZoneNrm.x, vZoneNrm.y, -vZoneNrm.z));
          int zone = carZone(zp, zn);
          coat(zp);
          // (a team's livery runs over the rear endplates too)
          if (cPattern > 9.5 && zone == 3 && abs(zp.x) > 0.5 && zp.z < -1.95 && zp.y > (zp.z < -2.26 ? 0.36 : 0.62)) zone = 0;
          bool three = distance(cPaint3, cPaint) > 0.01;
          // the model closes the tub with a lid at the driver's elbows: out, so the arms and the lap below show
          if (zone == 4 && zp.y < 0.62 && abs(normalize(cross(dFdx(zp), dFdy(zp))).y) > 0.5) discard;
          bool rearWing = zp.z < -1.95 && zp.y > 0.36;
          if (cPattern > 9.5 && zone != 3 && zone != 4 && zone != 6 && (zone != 5 || rearWing)) diffuseColor.rgb = teamPaint(zp, zn);
          else diffuseColor.rgb = zone == 0 ? mix(cPaint, cInk, liveryMask(zp, zn)) : zone == 1 ? cPaint2 : zone == 2 ? (three ? cPaint3 : cAccent) : zone == 7 ? cPaint3 : zone == 5 ? (three && !rearWing ? cPaint : cWing) : zone == 6 ? (three ? cPaint : cHalo) : zone == 3 ? uCarbon : uInterior;
          if (zone == 3) diffuseColor.rgb *= carbonWeave(zp, zn);
          // the tub: bare satin carbon, darker the deeper it goes (little light gets down there)
          if (zone == 4) { float up = smoothstep(0.3, 0.64, zp.y); diffuseColor.rgb *= mix(1.0, carbonWeave(zp, zn), smoothstep(0.16, 0.2, abs(zp.x))) * mix(0.22, 1.0, up); }
          // the halo is never pitch black, even in black paint: its satin finish picks up the light all round
          bool halo = (zone == 5 || zone == 6) && zp.y > 0.7;
          if (halo) diffuseColor.rgb += 0.05;
          if (zone < 3 || zone > 4) diffuseColor.rgb = deepPaint(FLIPPED) * (1.0 - 0.8 * panelLines(zp, zn)) + cWet * 0.12;
          float screws = zone < 3 || zone == 7 ? max(joint(zp, -1.25).y, max(joint(zp, 0.42).y, joint(zp, 1.32).y)) : 0.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1), screws);`.replace("FLIPPED", FLIPPED("cFlip")),
        )
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          if (zone == 3 || zone == 4) normal = raise(normal, carbonTwill(zp, zn).y);
          else if (cFin.x > 0.2 && cFin.x < 0.9) normal = flakes(normal, zp, 0.045);`)
        .replace("#include <aomap_fragment>", OCCLUDED)
        // (carbon under a blue sky photographs black, not blue)
        .replace("#include <lights_fragment_maps>", `${GLOSS}\nif (zone == 3) { radiance = mix(vec3(luminance(radiance)), radiance, 0.3); clearcoatRadiance = mix(vec3(luminance(clearcoatRadiance)), clearcoatRadiance, 0.3) * mix(1.0, 0.6, clearSky); }`)
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = zone == 3 || zone == 4 ? 0.05 : max(cFin.x, 0.8 * screws);")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(cFin.y, 0.12, cWet);\nif (zone == 3) roughnessFactor = 0.32; else if (zone == 4) roughnessFactor = 0.6; else if (halo) roughnessFactor = 0.55;")
        .replace("#include <lights_fragment_end>", edgeLight("zone == 3 || halo ? 0.45 : zone == 4 ? 0.0 : 0.08"))
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat = cFin.z;\nmaterial.clearcoatRoughness = max(cFin.w, 0.0525);\nif (zone == 4) material.clearcoat = 0.0; else if (zone == 3) material.clearcoat = 0.7; else if (halo) material.clearcoat = 0.35;");
  };
    bodyMat.customProgramCacheKey = () => `lapdle-car-zones-17-${baked}`;
    return bodyMat;
  };
  type Place = { paintSplit?: number; paintTop?: number; paintNose?: number; /** the axles, metres either side of the middle */ axle?: number };
  /** the older cars' paint, laid over the model's own material `m` */
  let placedAs: Place = {};
  const makePlacedMat = (m: THREE.MeshStandardMaterial, zone: THREE.Matrix4, place: Place, coat: Coat = uniforms) => {
    const { name } = m;
    // the 1988 car's bodywork: the player's colours (from the uniforms, so setLook repaints it)
    const paint = new THREE.MeshPhysicalMaterial({ name, metalness: 0.05, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 0.45, envMapIntensity: 0.8, side: m.side, aoMap: m.aoMap });
    // drawn by place on the car, per pixel (the car's own frame, as the zones): the cockpit's inside is bare carbon,
    // and on the 1992 car there are three colours, laid out as on the cars of that year
    const split = name === "paint" && typeof place.paintSplit === "number";
    paint.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, coat, { uZone: { value: zone }, uEye: { value: new THREE.Vector3(...(cameras.cockpit ?? [0, 0.74, -0.2])) }, uCarbon: uniforms.uCarbon, uSecond: { value: name === "paint2" ? 1 : 0 }, uBare: { value: look.model === "2023" ? (name === "carbon" ? 2 : 1) : 0 }, uGloss: uniforms.uGloss, uDeep: uniforms.uDeep, uAround: uniforms.uAround, uAroundOn: uniforms.uAroundOn });
      Object.assign(sh.uniforms, { uSplit: { value: split ? place.paintSplit : -99 }, uTop: { value: split ? (place.paintTop ?? 99) : 99 }, uNose: { value: split ? (place.paintNose ?? -99) : -99 }, uAxle: { value: look.model === "2004" || look.model === "2020" ? (place.axle ?? 0) : 0 }, uPods: { value: look.model === "2004" ? 1 : look.model === "2020" ? 2 : look.model === "2023" ? 3 : 0 } });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 uZone;\nvarying vec3 vCarPos;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCarPos = (uZone * vec4(position, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nuniform float uSplit;\nuniform float uTop;\nuniform float uNose;\nuniform float uAxle;\nuniform float uPods;\nuniform vec3 uEye;\nuniform vec3 uCarbon;\nuniform float uSecond;\nuniform float uBare;\nvarying vec3 vCarPos;\n${CARBON_GLSL}${DEEP_GLSL}${LIVERY_GLSL}`)
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec2 aa = fwidth(vCarPos.yz);
          vec3 rp = vec3(-vCarPos.x, vCarPos.y, -vCarPos.z);
          coat(rp);
          diffuseColor.rgb = uSecond > 0.5 ? cPaint2 : cPaint;
          if (uSplit > 0.0) {
            // the second colour from the nose back to a slanting line on the sidepods and along the engine cover, the
            // third on the cockpit's top and the airbox; the wings and the sidepods' backs stay in the main one
            float back = vCarPos.z - uNose - 0.9 * (vCarPos.y - 0.3);
            float pod = smoothstep(-aa.y, aa.y, back) * (1.0 - smoothstep(uSplit - aa.x, uSplit + aa.x, vCarPos.y));
            float tail = smoothstep(1.25 - aa.y, 1.25 + aa.y, vCarPos.z);
            float wing = step(vCarPos.z, -2.29) * step(vCarPos.y, 0.135);
            diffuseColor.rgb = mix(cPaint2, diffuseColor.rgb, max(max(pod, tail), wing));
            float cowl = smoothstep(uTop - aa.x, uTop + aa.x, vCarPos.y) * smoothstep(-1.12 - aa.y, -1.12 + aa.y, vCarPos.z) * step(vCarPos.z, -0.1);
            float airbox = smoothstep(uTop + 0.17 - aa.x, uTop + 0.17 + aa.x, vCarPos.y) * step(-0.1, vCarPos.z) * step(vCarPos.z, 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, cPaint3, max(cowl, airbox));
          }
          if (uPods > 0.5 && uPods < 1.5 && uSecond < 0.5) {
            // the 2004 car: its sidepods and a tapering stripe down the nose in the second colour
            float out_ = abs(vCarPos.x);
            float ax = fwidth(out_);
            float side = smoothstep(0.33 - ax, 0.33 + ax, out_) * smoothstep(-0.95 - aa.y, -0.95 + aa.y, vCarPos.z) * step(vCarPos.y, 0.68);
            float stripe = (1.0 - smoothstep(-ax, ax, out_ - 0.03 - 0.05 * smoothstep(-1.2, -2.2, vCarPos.z))) * step(vCarPos.z, -1.35) * step(0.2, vCarPos.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, cPaint2, max(side, stripe));
          }
          // the 2020 model's wings are split between its two paints in ragged triangles: endplates one, planes the other
          if (uPods > 1.5 && ((vCarPos.z < -2.15 && abs(vCarPos.x) > 0.2) || (vCarPos.z > 2.0 && vCarPos.y > 0.5)))
            diffuseColor.rgb = abs(vCarPos.x) > (vCarPos.z < 0.0 ? 0.8 : 0.4) ? cPaint : cPaint2;
          // the 2023 car's nose, one clean edge where the model's paint stops in triangles; with a third colour, that on the
          // nose and the airbox, and the second behind both
          bool beak = uPods > 2.5 && abs(vCarPos.x) < 0.125 + 0.05 * clamp(vCarPos.z + 2.3, 0.0, 0.3) && vCarPos.z < -1.7 && vCarPos.y > 0.27 + 0.2 * (vCarPos.z + 2.65) + 1.5 * max(abs(vCarPos.x) - 0.095, 0.0) * step(vCarPos.z, -2.45);
          bool nose = beak && vCarPos.z > -2.78;
          if (nose) diffuseColor.rgb = cPaint;
          if (uPods > 2.5 && distance(cPaint3, cPaint) > 0.01) {
            float at = nose ? -vCarPos.z - 0.5 * vCarPos.y : vCarPos.z + 0.9 * (vCarPos.y - 0.75);
            bool cover = vCarPos.y > 0.73 && vCarPos.y < 1.0 && abs(vCarPos.x) < 0.2 && vCarPos.z > (vCarPos.y > 0.85 ? -0.12 : 0.05) && vCarPos.z < 1.6;
            float w = fwidth(at);
            if (nose) diffuseColor.rgb = mix(mix(cPaint, cPaint2, smoothstep(1.62 - w, 1.62 + w, at)), cPaint3, smoothstep(1.8 - w, 1.8 + w, at));
            else if (cover) diffuseColor.rgb = mix(mix(cPaint3, cPaint2, smoothstep(0.42 - w, 0.42 + w, at)), cPaint, smoothstep(0.78 - w, 0.78 + w, at));
          }
          // the face's own direction, whichever way the model's normals point (the floor is kept narrow: the 2023 car's
          // sidepod tops start just beside it)
          vec3 fn = normalize(cross(dFdx(vCarPos), dFdy(vCarPos)));
          vec3 ep = vCarPos - uEye;
          bool tub = !(uSecond > 0.5 && vCarPos.y > 0.53 && vCarPos.z < -0.76) && abs(ep.x) < 0.27 && ep.z > (uSplit > 0.0 ? -0.6 : -0.85) && ep.z < 0.3 && ep.y < -0.09 && ep.y > -0.62
            && (fn.x * ep.x < -0.3 * abs(ep.x) || (ep.y < -0.22 && fn.y > 0.3 && abs(ep.x) < 0.19) || (fn.z > 0.55 && ep.z < -0.3));
          // (the pattern is laid in the 2026 car's frame: x to the left, z forward)
          if (cPattern > 9.5) diffuseColor.rgb = rp.z > 1.75 && (abs(rp.x) > 0.24 || rp.y < 0.14) ? cWing : teamPaint(rp, fn);
          else if (uSecond < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, cInk, liveryMask(rp, fn));
          diffuseColor.rgb = deepPaint(${FLIPPED("cFlip")}) + cWet * 0.12;
          // the joints of the nose and the engine cover, with their fasteners
          vec2 made = max(joint(rp, 1.25 - uEye.z), max(joint(rp, -0.5 - uEye.z), joint(rp, -1.4 - uEye.z)));
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.8 * made.x), vec3(0.1), made.y);
          // the 2023 model's paint stops in ragged triangles, on the sidepods and the rear endplates: there the line between
          // paint and carbon is drawn (uBare: 1 on its paint, 2 on its carbon)
          bool pod = uBare > 0.5 && abs(rp.x) > 0.2 && vCarPos.z > -0.4 && vCarPos.z < 1.35 && rp.y > 0.38 && rp.y < 0.55;
          // (the 2004 and 2020 models' suspension and wheel drums came painted with the body: carbon, as on the real cars)
          bool arms = uAxle > 0.0 && abs(abs(vCarPos.z) - uAxle) < 0.42 && abs(vCarPos.x) > (vCarPos.z < 0.0 ? 0.25 : 0.3) && vCarPos.y < (abs(vCarPos.x) > 0.4 ? 0.75 : 0.62);
          // (and the 2020 car's floor and the boards ahead of its sidepods)
          if (uPods > 1.5) arms = arms || (abs(vCarPos.x) > 0.22 && vCarPos.y < 0.185 && abs(vCarPos.z) < 2.1) || (abs(vCarPos.x) > 0.36 && vCarPos.y < 0.7 && vCarPos.z > -1.5 && vCarPos.z < -0.56);
          bool bare = !nose && (beak || arms || (pod ? rp.y < 0.446 : uBare > 1.5 || (uBare > 0.5 && (vCarPos.z < -2.0 || (vCarPos.z > 1.95 && rp.y > 0.5 && abs(rp.x) > 0.3)))));
          if (bare) diffuseColor.rgb = uCarbon * carbonWeave(vCarPos, fn);
          if (tub) diffuseColor.rgb = uCarbon * 3.4 * carbonWeave(vCarPos, fn) * mix(0.45, 1.0, smoothstep(-0.45, -0.1, ep.y));`,
        )
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = tub || bare ? 0.05 : max(cFin.x, 0.8 * made.y);")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (tub || bare) normal = raise(normal, carbonTwill(vCarPos, fn).y); else if (cFin.x > 0.2 && cFin.x < 0.9) normal = flakes(normal, rp, 0.09);")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = tub ? 0.6 : bare ? 0.4 : mix(cFin.y, 0.12, cWet);")
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat = tub ? 0.0 : bare ? 0.7 : cFin.z;\nmaterial.clearcoatRoughness = max(cFin.w, 0.0525);")
        .replace("#include <lights_fragment_maps>", GLOSS)
        .replace("#include <lights_fragment_end>", edgeLight("0.0"));
    };
    paint.customProgramCacheKey = () => "lapdle-paint-zones-22";
    return paint;
  };
  const bodyMeshes: { mesh: THREE.Mesh; zone: THREE.Matrix4 }[] = [];
  /** the older cars' painted meshes, coloured by place on the car */
  const placedMeshes: { mesh: THREE.Mesh; zone: THREE.Matrix4 }[] = [];
  const placedMats: THREE.MeshPhysicalMaterial[] = [];
  const carbonMeshes: THREE.Mesh[] = [];
  const carbonZones: { mesh: THREE.Mesh; zone: THREE.Matrix4 }[] = [];
  const mirrorMeshes: THREE.Mesh[] = [];
  /** the sprung part of the car (everything but the wheels), which pitches, rolls and heaves on its suspension */
  const sprung = new THREE.Group();
  const sprungInner = new THREE.Group();
  const SPRUNG_PIVOT = 0.3;
  sprung.position.y = SPRUNG_PIVOT;
  sprungInner.position.y = -SPRUNG_PIVOT;
  sprung.add(sprungInner);
  let flap: THREE.Object3D | null = null;
  let helmet: THREE.Group | null = null;
  const tyreMeshes: THREE.Mesh[] = [];
  const rimFace = new THREE.MeshPhysicalMaterial({ metalness: 0.7, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const rimDark = new THREE.MeshStandardMaterial({ color: "#2a2d32", metalness: 0.45, roughness: 0.55, side: THREE.DoubleSide });
  /** what each part of a wheel is made of */
  const rimLook: Record<keyof RimGeometry, THREE.MeshStandardMaterial> = {
    face: rimFace,
    dark: rimDark,
    steel: new THREE.MeshStandardMaterial({ color: "#a5a9b0", metalness: 0.95, roughness: 0.34 }),
    nut: new THREE.MeshStandardMaterial({ color: "#c8252c", metalness: 0.8, roughness: 0.28 }),
    disc: new THREE.MeshStandardMaterial({ color: "#4b4a4a", metalness: 0.25, roughness: 0.6 }),
    caliper: new THREE.MeshStandardMaterial({ color: "#b9a98a", metalness: 0.85, roughness: 0.38 }),
  };
  for (const m of Object.values(rimLook)) mats.add(m);
  let rims: { group: THREE.Group; geos: THREE.BufferGeometry[] }[] = [];
  const rearLamps: THREE.MeshBasicMaterial[] = [];
  /** the endplates' light strips (2026 rules), shown only on the 2026 rear wing */
  const endplateLights: THREE.Object3D[] = [];
  /** the model's own swappable parts (by node name: halo, front-wing, rear-wing, rear-flap) and the wings fitted instead */
  const partNodes = new Map<string, THREE.Object3D>();
  const swaps = new THREE.Group();
  swaps.userData.fitted = true;
  const fitted: Record<"front" | "rear", Built | null> = { front: null, rear: null };
  let parts: CarParts | undefined = look.parts;
  let partsKey = "";
  let loaded = false;
  let extras: Built | null = null;
  // the fitted wings' paints: the same colours as the body's (repainting the body repaints them)
  const wingMat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  const sideMat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  /** the bodywork's colour over bare carbon on another car's nose */
  const tipMat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  for (const m of [wingMat, sideMat, tipMat]) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uGloss: uniforms.uGloss, uDeep: uniforms.uDeep, uFlip: uniforms.uFlip, uAround: uniforms.uAround, uAroundOn: uniforms.uAroundOn });
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\n${DEEP_GLSL}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb = deepPaint(${FLIPPED("uFlip")});`)
        .replace("#include <lights_fragment_maps>", GLOSS)
        .replace("#include <lights_fragment_end>", edgeLight("0.2"));
    };
    m.customProgramCacheKey = () => "lapdle-wing-paint";
  }
  const disposables: { dispose(): void }[] = [];
  /**
   * What the rear lights do, as on a 2026 car: "off"; "on", steady (on intermediate or wet tyres); "harvest", flashing
   * while the car recovers energy (braking, lifting off); "clip", flashing fast (super clipping: recharging at full
   * throttle at the end of a long straight).
   */
  let lightMode: RearLights = "off";
  const rearGlows: THREE.SpriteMaterial[] = [];
  let rearGlowTexture: THREE.Texture | null = null;
  /** the 1988 and 1992 cars: their tyres have no compound band, only the maker's name in pale grey (as then) */
  const era = (look.model ?? "2026") !== "2026";
  const tyreBand = { value: new THREE.Color() };
  let ownBand = look.model === "2023" ? "#f0d52a" : era ? ERA_LETTERING : (look.tyreBand ?? DEFAULT_LOOK.tyreBand);
  const sidewall = { value: 0 };
  const tread = { value: 0 };
  /** how far (rad) the wheels turn in one frame, for blurring the sidewall's lettering round the tyre */
  const spinBlur = { value: 0 };
  /** the sidewall lettering: LAPDLE twice round the tyre, in the band's colour, as a tyre maker's name */
  const label = { value: sidewallLabel() };
  disposables.push(label.value);

  // the driver's suit takes the car's colours: the second one, trimmed in the main one
  const suit = { value: new THREE.Color() };
  const trim = { value: new THREE.Color() };
  const dressDriver = () => {
    suit.value.copy(uniforms.uPaint2.value).lerp(new THREE.Color("#1b1d22"), 0.25);
    trim.value.copy(uniforms.uPaint.value);
  };

  /** the lights' brightness now: 0 dark lens, 1 lit */
  const applyLights = (level: number) => {
    if (rainLight) (rainLight as THREE.MeshStandardMaterial).emissiveIntensity = 0.2 + 1.1 * level;
    for (const lamp of rearLamps) lamp.color.setRGB(0.06 + 3.4 * level, 0.01 + 0.25 * level, 0.01 + 0.12 * level);
    for (const glow of rearGlows) glow.opacity = 0.7 * level;
  };

  let disposed = false;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const ready = loader.loadAsync(MODEL_URLS[look.model ?? "2026"][detail === "full" ? 0 : 1]).then(async (gltf) => {
    const inside = await cockpitParts(look.model ?? "2026", detail);
    if (disposed) return inside.wheel.body.dispose(), inside.wheel.art.dispose();
    // the car node, the scene's one root (the loader renames it "car_1": the scene is "car" too)
    const gRoot = gltf.scene.children[0] ?? gltf.scene;
    cameras = (gRoot.userData.cameras as typeof cameras) ?? {};
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geos.add(o.geometry);
        let m = o.material as THREE.MeshStandardMaterial;
        const name = m.name;
        if (name === "body") {
          m.dispose();
          const zone = new THREE.Matrix4();
          o.material = m = makeBodyMat(zone);
          bodyMeshes.push({ mesh: o, zone });
        } else if (name === "paint" || name === "paint2") {
          const zone = new THREE.Matrix4();
          placedMeshes.push({ mesh: o, zone });
          const paint = makePlacedMat(m, zone, (placedAs = { ...gRoot.userData, axle: Math.abs(gRoot.getObjectByName("wheel-FL")?.position.z ?? 0) }));
          m.dispose();
          placedMats.push(paint);
          o.material = m = paint;
        } else if (name === "carbon" && look.model === "2023") {
          carbonMeshes.push(o);
          const zone = new THREE.Matrix4();
          carbonZones.push({ mesh: o, zone });
          const carbon = makePlacedMat(m, zone, {});
          m.dispose();
          placedMats.push(carbon);
          o.material = m = carbon;
        } else if (name === "carbon" && era) {
          carbonMeshes.push(o);
          // lacquered carbon with the 2026 car's weave (little of the surroundings in it: the warm ground turns a floor khaki)
          const carbon = new THREE.MeshPhysicalMaterial({ name, color: uniforms.uCarbon.value, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.6, side: m.side, aoMap: m.aoMap });
          const zone = new THREE.Matrix4();
          carbonZones.push({ mesh: o, zone });
          carbon.onBeforeCompile = (sh) => {
            sh.uniforms.uZone = { value: zone };
            sh.vertexShader = sh.vertexShader
              .replace("#include <common>", "#include <common>\nuniform mat4 uZone;\nvarying vec3 vCarPos;\nvarying vec3 vCarNrm;")
              .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCarPos = (uZone * vec4(position, 1.0)).xyz;\nvCarNrm = mat3(uZone) * normal;");
            sh.fragmentShader = sh.fragmentShader
              .replace("#include <common>", `#include <common>\nvarying vec3 vCarPos;\nvarying vec3 vCarNrm;\n${CARBON_GLSL}`)
              .replace("#include <color_fragment>", "#include <color_fragment>\nvec2 twill = carbonTwill(vCarPos, normalize(vCarNrm));\ndiffuseColor.rgb *= twill.x;")
              .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = raise(normal, twill.y);")
              .replace("#include <lights_fragment_end>", edgeLight("0.45"));
          };
          carbon.customProgramCacheKey = () => "lapdle-era-carbon-3";
          m.dispose();
          o.material = m = carbon;
        } else if (name === "light") {
          if (era) {
            m.emissiveIntensity = 0.4;
            rainLight = m;
          } else {
            // the end of the 2026 car's crash structure is carbon: the lamp on it is ours
            m.color.set("#131417");
            m.emissive.set(0);
          }
        } else if (name === "tyre") {
          tyreMeshes.push(o);
        } else if (name === "rim") {
          o.visible = false;
        } else if (name === "mirror") {
          m.envMapIntensity = 1;
          mirrorMeshes.push(o);
        }
        mats.add(m);
        // the baked occlusion (the 1988 car): freed with the car
        if (m.aoMap) {
          // the bake goes black on thin sheets (wing endplates); keep only the crevice shading
          m.aoMapIntensity = 0.6;
          disposables.push(m.aoMap);
        }
        o.castShadow = true;
        o.receiveShadow = true;
      }
      if (o.name.startsWith("wheel-")) {
        wheels.push(o);
        if (o.name.startsWith("wheel-F")) front.push(o);
        // roll about the hub, then steer about the vertical: steering is the outer turn
        o.rotation.order = "YXZ";
      }
      if (o.name === "rear-flap") flap = o;
      if (["halo", "front-wing", "rear-wing", "rear-flap"].includes(o.name)) partNodes.set(o.name, o);
    });
    if (typeof gRoot.userData.rigMid === "number") uniforms.uMid.value = gRoot.userData.rigMid;
    car.add(gltf.scene);
    // the zones are drawn in the car's own frame: the body mesh's place in the car (the compressed file scales and
    // shifts each mesh)
    car.updateMatrixWorld(true);
    const inv = car.matrixWorld.clone().invert();
    for (const b of [...bodyMeshes, ...placedMeshes, ...carbonZones]) b.zone.multiplyMatrices(inv, b.mesh.matrixWorld);
    // everything but the wheels rides on the suspension (the zones were taken at rest, so the paint moves with it)
    const root = gltf.scene.getObjectByName("car") ?? gltf.scene;
    for (const c of [...root.children]) if (!c.name.startsWith("wheel-")) sprungInner.add(c);
    root.add(sprung);
    // the driver: a helmet in the cockpit
    helmet = buildHelmet(mats, geos);
    paintHelmet(helmet, look.helmet ?? look.paint ?? DEFAULT_LOOK.paint, look.visor);
    helmet.position.set(...((gRoot.userData.helmet as [number, number, number] | undefined) ?? [0, 0.748, -0.14]));
    sprungInner.add(helmet);
    // the steering wheel of the car's time, with the driver's hands on it (the model's own, moulded in, comes out)
    const model = look.model ?? "2026";
    const eye = cameras.cockpit ?? [0, 0.74, -0.2];
    sprungInner.traverse((o) => {
      // (the 1992 car's paint too: the lip of its old dash runs through ours)
      if (o instanceof THREE.Mesh && ((o.material as THREE.Material).name === "carbon" || model === "1992")) cutOldWheel(o, model, eye, inv.clone().multiply(o.matrixWorld));
    });
    dressDriver();
    cockpit = buildCockpit(model, eye, suit, trim, inside);
    cockpit.turn(0);
    sprungInner.add(cockpit.group);
    waveMid = bodyMeshes.length ? uniforms.uMid.value : 0;
    disposables.push(cockpit);
    fitGlass(model, inv);
    // each tyre gets the compound's coloured band on its sidewalls, drawn in the frame of its own hub
    for (const o of tyreMeshes) {
      // the model's tyre has its sidewalls curved in towards the rim, so from behind the tread and the sidewall read as
      // two separate pieces: it's replaced by a clean, perfectly round tyre of the same size (its extent about the hub)
      const rel = new THREE.Matrix4().copy(o.parent!.matrixWorld).invert().multiply(o.matrixWorld);
      const box = new THREE.Box3().setFromBufferAttribute(o.geometry.getAttribute("position") as THREE.BufferAttribute).applyMatrix4(rel);
      const radius = Math.max(box.max.y, -box.min.y, box.max.z, -box.min.z);
      geos.add(o.geometry);
      o.geometry = tyreGeometry(radius, box.min.x, box.max.x, boreOf(false));
      o.userData.tyre = [radius, box.min.x, box.max.x];
      o.userData.rings = new THREE.Vector4();
      geos.add(o.geometry);
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      const m = makeTyreMat(o.material as THREE.MeshStandardMaterial, { radius, mid: (box.min.x + box.max.x) / 2, rings: o.userData.rings, uBand: tyreBand, uSide: sidewall, uTread: tread });
      mats.add(m);
      o.material = m;
    }
    // The 2026 rear lights: the central light under the rear crash structure and an LED strip down the trailing edge of
    // each rear wing endplate, which mirrors it (Formula 1's technical regulations; formula1.com, "What do the new
    // lights on F1 cars mean"). Each is a panel of LEDs fixed to the car with a soft halo turned to the camera.
    const glowCanvas = document.createElement("canvas");
    glowCanvas.width = glowCanvas.height = 64;
    const ctx = glowCanvas.getContext("2d")!;
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,80,55,0.95)");
    gradient.addColorStop(0.2, "rgba(255,30,20,0.6)");
    gradient.addColorStop(1, "rgba(255,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    const glowTexture = new THREE.CanvasTexture(glowCanvas);
    rearGlowTexture = glowTexture;
    // the LEDs: a grid of round dots behind the lens
    const ledCanvas = document.createElement("canvas");
    ledCanvas.width = ledCanvas.height = 32;
    const lc = ledCanvas.getContext("2d")!;
    lc.fillStyle = "#3a0000";
    lc.fillRect(0, 0, 32, 32);
    lc.fillStyle = "#ffffff";
    for (let yy = 4; yy < 32; yy += 8) for (let xx = 4; xx < 32; xx += 8) { lc.beginPath(); lc.arc(xx, yy, 3, 0, Math.PI * 2); lc.fill(); }
    const ledTexture = new THREE.CanvasTexture(ledCanvas);
    ledTexture.wrapS = ledTexture.wrapT = THREE.RepeatWrapping;
    ledTexture.colorSpace = THREE.SRGBColorSpace;
    // only the 2026 car has them
    for (const [x, y, z, width, height, halo] of (look.model ?? "2026") !== "2026" ? [] : [
      // central: under the crash structure, 10 cm by 5.5 cm
      [0, 0.265, 2.452, 0.085, 0.05, 3.6],
      // endplates: 1.4 cm wide, 16 cm tall, on the trailing edge at the top of each endplate (where it's vertical, from
      // 0.65 m up, 0.57 m out from the middle)
      [-0.566, 0.81, 2.454, 0.014, 0.16, 2.4],
      [0.566, 0.81, 2.454, 0.014, 0.16, 2.4],
    ]) {
      const tex = ledTexture.clone();
      tex.repeat.set(Math.max(1, Math.round(width / 0.012)) / 4, Math.max(1, Math.round(height / 0.012)) / 4);
      const ledMat = new THREE.MeshBasicMaterial({ map: tex, color: "#ff1a10", toneMapped: false, side: THREE.DoubleSide });
      const led = new THREE.Mesh(new THREE.PlaneGeometry(width, height), ledMat);
      led.position.set(x, y, z);
      sprungInner.add(led);
      geos.add(led.geometry);
      mats.add(ledMat);
      disposables.push(tex);
      rearLamps.push(ledMat);
      const glowMat = new THREE.SpriteMaterial({ map: glowTexture, color: "#ff3b23", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(x, y, z + 0.03);
      glow.scale.set(Math.max(width, height * 0.35) * halo, height * halo * 0.9, 1);
      sprungInner.add(glow);
      mats.add(glowMat);
      rearGlows.push(glowMat);
      if (x !== 0) endplateLights.push(led, glow);
    }
    applyLights(0);

    // contact shadows: where each tyre presses on the road the ground is darkest, and the floor, a few centimetres off
    // it, shades the road under the whole car; without them the car seems to float over the track
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = shadowCanvas.height = 64;
    const sc = shadowCanvas.getContext("2d")!;
    const sg = sc.createRadialGradient(32, 32, 0, 32, 32, 32);
    sg.addColorStop(0, "rgba(0,0,0,1)");
    sg.addColorStop(0.45, "rgba(0,0,0,0.75)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    sc.fillStyle = sg;
    sc.fillRect(0, 0, 64, 64);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    disposables.push(shadowTex);
    const shadowMat = (opacity: number) => {
      const m = new THREE.MeshBasicMaterial({ map: shadowTex, color: "#000000", transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      mats.add(m);
      return m;
    };
    const decal = (x: number, z: number, w: number, l: number, opacity: number) => {
      const g = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2);
      geos.add(g);
      const m = new THREE.Mesh(g, shadowMat(opacity));
      m.position.set(x, 0.006, z);
      m.renderOrder = 2;
      car.add(m);
    };
    decal(0, 0, 2.1, 5.4, 0.42);
    for (const w of wheels) decal(w.position.x, w.position.z, 0.62, 0.95, 0.85);
    sprungInner.add(swaps);
    loaded = true;
    applyParts();
    applyFinish();
    await fitPieces();
  });

  /** the rubber, with the compound's band and the maker's name on its sidewalls */
  const makeTyreMat = (base: THREE.MeshStandardMaterial, t: { radius: number; mid: number; rings: THREE.Vector4; uBand: { value: THREE.Color }; uSide: { value: number }; uTread: { value: number } }) => {
    const hub = new THREE.Matrix4();
    const m = base.clone();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHub = { value: hub };
      Object.assign(sh.uniforms, { uBand: t.uBand, uSide: t.uSide, uTread: t.uTread, uRings: { value: t.rings } });
      sh.uniforms.uRadius = { value: t.radius };
      sh.uniforms.uSpin = spinBlur;
      sh.uniforms.uTreadMid = { value: t.mid };
      sh.uniforms.uLabel = label;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 uHub;\nvarying vec3 vHubPos;\nvarying vec3 vHubNrm;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHubPos = (uHub * vec4(position, 1.0)).xyz;\nvHubNrm = mat3(uHub) * normal;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
${RAISE_GLSL}
uniform vec3 uBand;
// 0 a band and lettering, 1 two arcs and lettering, 2 lettering, 3 a broad white wall, 4 plain
uniform float uSide;
// 0 slick, 1 grooved (in the shape itself), 2 intermediate, 3 full wet
uniform float uTread;
uniform float uRadius;
// the lettering from x to y, the band from z to w (m from the hub)
uniform vec4 uRings;
uniform float uSpin;
uniform float uTreadMid;
varying vec3 vHubPos;
varying vec3 vHubNrm;
// The maker's name on the sidewall (a texture: LAPDLE twice round the tyre), large enough to read as it spins past.
uniform sampler2D uLabel;
float lettering(float a, float r, float flip) {
float v = (r - uRings.x) / (uRings.y - uRings.x);
if (v < 0.0 || v > 1.0) return 0.0;
float u = fract((a + 3.14159265) / 6.2831853);
if (flip < 0.0) u = 1.0 - u;
// (its slopes worked out from the place: the angle jumps where the turn closes, and v at the edges, and either drew a line)
float h = uRings.y - uRings.x;
vec4 d = vec4(dFdx(vHubPos.yz), dFdy(vHubPos.yz));
vec2 out2 = vHubPos.yz / r;
vec2 gx = vec2((out2.x * d.y - out2.y * d.x) / (6.2831853 * r), dot(out2, d.xy) / h);
vec2 gy = vec2((out2.x * d.w - out2.y * d.z) / (6.2831853 * r), dot(out2, d.zw) / h);
return textureGrad(uLabel, vec2(1.0 - u, 1.0 - v), gx, gy).a; // the tops of the letters outwards
}
// the channels cut into a rain tyre: arrowheads that push the water out from the middle
float channels(float a, float x) {
bool wet = uTread > 2.5;
float n = wet ? 26.0 : 34.0;
float v = a * n / 6.2831853 + abs(x) * (wet ? 9.0 : 15.0);
float px = fwidth(abs(x)) * 15.0 + 0.02;
float cut = 1.0 - smoothstep(wet ? 0.15 : 0.11, (wet ? 0.15 : 0.11) + px, abs(fract(v) - 0.5));
// every other one stops short of the middle
cut *= mod(floor(v), 2.0) < 0.5 ? 1.0 : smoothstep(0.03, 0.036, abs(x));
if (wet) cut = max(cut, 1.0 - smoothstep(0.006, 0.009, abs(abs(x) - 0.045)));
return cut;
}
`)
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float r = length(vHubPos.yz);
          float side = smoothstep(0.55, 0.75, abs(normalize(vHubNrm).x));
          float aa = fwidth(r);
          vec2 rim = uSide > 2.5 ? uRings.xy : uRings.zw;
          float band = smoothstep(rim.x - aa, rim.x + aa, r) * (1.0 - smoothstep(rim.y - aa, rim.y + aa, r));
          // the lettering, smeared round the tyre by how far it turns in a frame (as a camera's shutter sees it)
          float ang = atan(vHubPos.z, vHubPos.y);
          float lt = 0.0;
          float flip = sign(normalize(vHubNrm).x);
          float arc = smoothstep(mix(uRings.x, uRings.y, 0.52) - aa, mix(uRings.x, uRings.y, 0.52) + aa, r) * (1.0 - smoothstep(uRings.y - aa, uRings.y + aa, r));
          if (uSide < 2.5) for (int k = 0; k < 10; k++) {
            float a = ang + uSpin * (float(k) / 9.0 - 0.5);
            lt += max(lettering(a, r, flip), uSide > 0.5 && uSide < 1.5 ? arc * smoothstep(0.74, 0.76, abs(cos(a))) : 0.0);
          }
          // the rubber itself is dark grey, never black; the sidewall smoother than the tread
          diffuseColor.rgb = vec3(0.034);
          if (uSide < 0.5 || (uSide > 2.5 && uSide < 3.5)) diffuseColor.rgb = mix(diffuseColor.rgb, uBand, band * side);
          float sideFace = smoothstep(0.72, 0.9, abs(normalize(vHubNrm).x));
          diffuseColor.rgb = mix(diffuseColor.rgb, uBand, (lt / 10.0) * sideFace * 0.95);
          // the tread, as on a broadcast: a used slick is matt charcoal, not black, with the grained and rubbered-up bands
          // running round it (a tyre turning at 40 a second shows no marks along it, only across)
          float tread = 1.0 - smoothstep(0.35, 0.65, abs(normalize(vHubNrm).x));
          float across = vHubPos.x * 60.0;
          float grain = fract(sin(floor(across) * 12.9898) * 43758.5453) * 0.6 + fract(sin(floor(across * 0.37) * 78.233) * 43758.5453) * 0.4;
          float worn = smoothstep(0.08, 0.0, abs(abs(vHubPos.x - uTreadMid) - 0.08));
          diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb, vec3(0.05)) * (1.3 + 0.14 * grain + 0.16 * worn), tread);
          // (turning fast, the channels run together)
          if (uTread > 1.5) diffuseColor.rgb *= 1.0 - 0.82 * tread * mix(channels(ang, vHubPos.x - uTreadMid), 0.3, smoothstep(0.02, 0.16, abs(uSpin)));
`,
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.52, 0.8 + 0.12 * grain, tread) + 0.1 * (band + lt / 10.0) * side;")
        // the mould's ring round the sidewall, at the bead
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float bead = uRings.x - 0.012;
          float ring = smoothstep(0.003, 0.0, abs(r - bead));
          normal = raise(normal, 0.0009 * ring * side * smoothstep(0.004, 0.0015, aa));`)
        .replace("#include <lights_fragment_end>", edgeLight("0.2 * tread"));
    };
    m.customProgramCacheKey = () => "lapdle-tyre-label-7";
    return m;
  };
  let waveMid = 0;
  let wheelsKey = "";
  /** the 2023 car's wheel covers and half of each tyre are moulded into its carbon: out, ours go on instead */
  const dropCovers = () => {
    for (const m of carbonMeshes) {
      const g = m.geometry;
      const whole = g.index;
      if (whole && !g.userData.bare) {
        // into the car's frame, wherever the car stands
        const toCar = new THREE.Matrix4().copy(car.matrixWorld).invert();
        m.updateWorldMatrix(true, false);
        const place = toCar.clone().multiply(m.matrixWorld);
        const hubs = wheels.filter((w) => w.name.startsWith("wheel-")).map((w) => (w.updateWorldMatrix(true, false), new THREE.Vector3().setFromMatrixPosition(w.matrixWorld).applyMatrix4(toCar)));
        const pos = g.getAttribute("position");
        const v = new THREE.Vector3();
        const cover = Array.from({ length: pos.count }, (_, i) => {
          v.fromBufferAttribute(pos, i).applyMatrix4(place);
          return hubs.some((h) => {
            const out = Math.sign(h.x) * (v.x - h.x);
            const r = Math.hypot(v.y - h.y, v.z - h.z);
            // the cover, and what is left of the tyre itself across its tread
            return (out > 0.08 && r < 0.39) || (Math.abs(out) < (h.z > 0 ? 0.28 : 0.23) && r > 0.24 && r < 0.378);
          });
        });
        const keep: number[] = [];
        for (let i = 0; i < whole.count; i += 3) {
          const t = [whole.getX(i), whole.getX(i + 1), whole.getX(i + 2)];
          if (!t.every((k) => cover[k])) keep.push(...t);
        }
        g.setIndex(keep);
        g.userData.bare = true;
      }
    }
  };
/** a car's own wheels are ours too, of its year: the models' are dark plates with nothing behind */
  const rimYear = (p?: CarParts): CarModel | undefined => ((p?.rim ?? "own") === "own" ? (look.model ?? "2026") : PIECE_YEARS.find((y) => y === p!.rim));
  const rimOf = (p?: CarParts) => (rimYear(p) ? `e${rimYear(p)}` : p!.rim) as RimStyle;
  const rimColourOf = (p?: CarParts) => p?.rimColour ?? (rimYear(p) ? OWN_RIMS[rimYear(p)!] : "#3a3e45");
  const sideOf = (p?: CarParts) => ["band", "arcs", "letters", "wall", "plain"].indexOf(p?.sidewall ?? (!era || look.model === "2023" ? "arcs" : "letters"));
  const treadOf = (p?: CarParts) => ["slick", "grooved", "inter", "wet"].indexOf(p?.tyre ?? "slick");
  /** where a tyre starts, as a share of its radius: 18-inch wheels since 2022, 13-inch ones before */
  const boreOf = (small: boolean) => (small ? 0.52 : look.model === "2026" || look.model === "2023" || !look.model ? 0.7 : 0.55);
  /** the lettering up to the shoulder, taller on a deep sidewall, and the band just outside it */
  const setRings = (rings: THREE.Vector4, r: number, frac: number) => {
    const top = r * 0.816;
    rings.set(top - Math.min(0.05, top - r * frac - 0.003), top, top + 0.003, top + 0.019);
  };
  /** the tyres and rims, on any of the cars */
  const applyWheels = () => {
    const p = parts;
    tyreBand.value.set(p?.band ?? ownBand);
    sidewall.value = sideOf(p);
    const cut = treadOf(p);
    tread.value = cut;
    rimFace.color.set(rimColourOf(p));
    // 13-inch rims: a smaller rim and a deeper sidewall, the tyre the same size (the old cars' wheels stay as they are)
    const small = !era && p?.wheels === 13;
    const style = rimOf(p);
    const key = `${small}|${cut === 1}|${style}`;
    if (key === wheelsKey) return;
    wheelsKey = key;
    if (look.model === "2023") dropCovers();
    for (const f of rims) {
      f.group.removeFromParent();
      for (const g of f.geos) g.dispose();
    }
    rims = [];
    for (const w of wheels) for (const c of w.children) if (c.name.startsWith("rim-")) c.visible = false;
    for (const o of tyreMeshes) {
      const [r, x0, x1] = o.userData.tyre as [number, number, number];
      geos.delete(o.geometry);
      o.geometry.dispose();
      const frac = boreOf(small);
      o.geometry = tyreGeometry(r, x0, x1, frac, cut === 1);
      geos.add(o.geometry);
      setRings(o.userData.rings as THREE.Vector4, r, frac);
      const wheel = o.parent;
      if (!wheel) continue;
      const built = buildRim(style, r * frac, x0, x1, Math.sign(wheel.position.x), detail);
      const group = new THREE.Group();
      for (const part of RIM_PARTS) {
        const mesh = new THREE.Mesh(built[part], rimLook[part]);
        mesh.castShadow = part === "face";
        mesh.receiveShadow = true;
        group.add(mesh);
        // the caliper is bolted to the upright: it steers with the wheel but doesn't turn with it
        if (part === "caliper")
          mesh.updateMatrix = function () {
            this.rotation.x = -wheel.rotation.x;
            THREE.Object3D.prototype.updateMatrix.call(this);
          };
      }
      wheel.add(group);
      rims.push({ group, geos: RIM_PARTS.map((part) => built[part]) });
    }
  };

  // ---- another car's nose or rear wing on this one: that car is loaded too, never drawn whole, for its piece and its paint
  const yearOf = (style?: string): PieceYear | null => PIECE_YEARS.find((y) => y === style && y !== look.model) ?? null;
  let now: CarLook = look;
  let pieces: { end: "front" | "rear"; year: PieceYear; donor: CarF1; group: THREE.Group }[] = [];
  /** this car's own shapes, before they were cut to take the pieces */
  const whole = new Map<THREE.Mesh, THREE.BufferGeometry>();
  let piecesKey = "";
  let fit: Promise<void> = Promise.resolve();
  /** compiles what is about to go on, so the picture doesn't stop for it */
  let prepare: ((o: THREE.Object3D) => Promise<unknown>) | null = null;
  const pieceLook = (year: PieceYear, end: "front" | "rear"): CarLook => {
    const l: CarLook = { ...now, model: year, parts: DEFAULT_PARTS, paint3: undefined };
    if (end === "rear") return l;
    const joint = jointOf({ ...now, model: look.model });
    const other = (joint === now.paint2 ? now.paint : now.paint2) ?? joint;
    // (the 1992 car's nose is in its second colour)
    return { ...l, paint: year === "1992" ? other : joint, paint2: year === "1992" ? joint : other };
  };
  const dropPieces = () => {
    for (const { group, donor } of pieces) {
      swaps.remove(group);
      group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      donor.dispose();
    }
    pieces = [];
    for (const [mesh, g] of whole) {
      mesh.geometry.dispose();
      mesh.geometry = g;
    }
    whole.clear();
  };
  const fitPieces = (): Promise<void> => {
    const want = ([["front", yearOf(parts?.frontWing)], ["rear", yearOf(parts?.rearWing)]] as const).flatMap(([end, year]) => (year ? [{ end, year }] : []));
    const key = want.map((w) => w.end + w.year).join("|");
    if (key === piecesKey) return fit;
    piecesKey = key;
    return (fit = (async () => {
      const next = want.map((w) => ({ ...w, donor: buildCarF1(detail, pieceLook(w.year, w.end)) }));
      const there = await Promise.all(next.map((n) => n.donor.ready)).then(() => true, () => false);
      if (!there || disposed || key !== piecesKey) {
        for (const n of next) n.donor.dispose();
        // (offline: picking it again tries again)
        if (!there && key === piecesKey) piecesKey = "missing";
        return;
      }
      // the cuts are made with the car at rest
      sprung.rotation.set(0, 0, 0);
      sprung.position.y = SPRUNG_PIVOT;
      dropPieces();
      const model = look.model ?? "2026";
      const was = (mesh: THREE.Mesh, g: THREE.BufferGeometry) => {
        if (whole.has(mesh)) g.dispose();
        else whole.set(mesh, g);
      };
      tipMat.color.set(jointOf({ ...now, model }));
      for (const n of next) {
        const group = n.end === "front" ? swapNose(car, model, n.donor.car, n.year, tipMat, was) : swapRearWing(car, model, n.donor.car, n.year, rimDark, was);
        group.visible = false;
        swaps.add(group);
        pieces.push({ ...n, group });
        for (const name of n.end === "front" ? ["front-wing"] : ["rear-wing", "rear-flap"]) {
          const node = partNodes.get(name);
          if (node) node.visible = false;
        }
        if (n.end === "rear") for (const l of endplateLights) l.visible = false;
        n.donor.setGloss(uniforms.uGloss.value, uniforms.uDeep.value);
        n.donor.setSurroundings(uniforms.uAround.value);
      }
      for (const { group } of pieces) {
        group.visible = true;
        await prepare?.(group).catch(() => {});
      }
      if (disposed || key !== piecesKey) return;
      if (markMats) await placeMarks();
      if (placedKey) await placeNumber();
    })());
  };

  /** fit the garage's parts: hide the model's own, build the others (only when something changed) */
  const applyParts = () => {
    if (!loaded) return;
    applyWheels();
    void fitPieces();
    const p = parts;
    const key = p ? `${p.halo}|${p.frontWing}|${p.rearWing}|${p.cover}|${p.extra}` : "";
    if (key === partsKey) return;
    partsKey = key;
    if (extras) {
      swaps.remove(extras.group);
      for (const g of extras.geos) g.dispose();
    }
    extras = p ? buildExtras(look.model ?? "2026", p.cover, p.extra, sideMat, wingMat, rimDark, rimLook.steel, detail) : null;
    if (extras) swaps.add(extras.group);
    // the rest is only on the car whose own parts come off
    if (!partNodes.size) return;
    const halo = partNodes.get("halo");
    if (halo) halo.visible = p?.halo !== false;
    for (const end of ["front", "rear"] as const) {
      const style = end === "front" ? (p?.frontWing ?? "2026") : (p?.rearWing ?? "2026");
      // (another car's own piece takes its place once that car is in: fitPieces)
      const own = style === "2026" || (!!yearOf(style) && !pieces.some((x) => x.end === end));
      const built = style !== "2026" && !yearOf(style);
      for (const n of end === "front" ? ["front-wing"] : ["rear-wing", "rear-flap"]) {
        const node = partNodes.get(n);
        if (node) node.visible = own;
      }
      if (end === "rear") for (const l of endplateLights) l.visible = own;
      const old = fitted[end];
      if (old) {
        swaps.remove(old.group);
        for (const g of old.geos) g.dispose();
        fitted[end] = null;
      }
      if (!built) continue;
      const wing = end === "front" ? buildFrontWing(style as Exclude<CarParts["frontWing"], "2026">, wingMat, sideMat, rimLook.steel, detail) : buildRearWing(style as Exclude<CarParts["rearWing"], "2026">, wingMat, sideMat, rimLook.steel, detail);
      swaps.add(wing.group);
      fitted[end] = wing;
    }
  };

  // ---- the garage's samples: what can be picked, as things of their own (each: an object, and what to throw away with it)
  let small: { paint: { name: string; g: THREE.BufferGeometry }[]; rest: THREE.BufferGeometry; place: Place } | null = null;
  /** the car again in other colours, for a scale model: about a tenth of the triangles, its bodywork painted as the real one's */
  const miniature = (l: CarLook): Sample => {
    if (!small) {
      // (as it came, whatever pieces it has on)
      const cut = [...whole].map(([m, g]) => [m, m.geometry, (m.geometry = g)] as const);
      const inv = new THREE.Matrix4().copy(car.matrixWorld).invert();
      const placeOf = (mesh: THREE.Mesh) => ({ mesh, place: inv.clone().multiply(mesh.matrixWorld) });
      car.updateMatrixWorld(true);
      const painted = new Set([...bodyMeshes, ...placedMeshes].map((b) => b.mesh));
      const rest: THREE.Mesh[] = [];
      const walk = (o: THREE.Object3D) => {
        if (o === swaps || rims.some((f) => f.group === o)) return;
        if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !painted.has(o) && !glass.includes(o) && !(o.material as THREE.Material).transparent && !(o.material instanceof THREE.MeshBasicMaterial)) rest.push(o);
        o.children.forEach(walk);
      };
      walk(car);
      const named = (name: string, from: THREE.Mesh[]) => (from.length ? [{ name, g: lowPoly(from.map(placeOf), 0.034) }] : []);
      const by = (name: string) => placedMeshes.map((b) => b.mesh).filter((m) => (m.material as THREE.Material).name === name);
      small = {
        paint: [...named("body", bodyMeshes.map((b) => b.mesh)), ...named("paint", by("paint")), ...named("paint2", by("paint2"))],
        rest: lowPoly(rest.map(placeOf), 0.045),
        place: placedAs,
      };
      for (const [m, g] of cut) m.geometry = g;
      for (const { g } of small.paint) geos.add(g);
      geos.add(small.rest);
    }
    const { place } = small;
    const coat = coatOf(l);
    const object = new THREE.Group();
    const own = small.paint.map(({ name, g }) => {
      const m = name === "body" ? makeBodyMat(new THREE.Matrix4(), coat) : makePlacedMat(Object.assign(new THREE.MeshStandardMaterial(), { name }), new THREE.Matrix4(), place, coat);
      object.add(new THREE.Mesh(g, m));
      return m;
    });
    object.add(new THREE.Mesh(small.rest, rimDark));
    return { object, dispose: () => own.forEach((m) => (bodyMats.delete(m), m.dispose())) };
  };
  /** a wheel with these parts on it, about its hub (the axle along x, the outer face to -x) */
  const wheelSample = (p: CarParts): Sample | null => {
    const o = tyreMeshes.find((m) => m.parent && m.parent.position.x < 0 && front.includes(m.parent));
    if (!o) return null;
    const [r, x0, x1] = o.userData.tyre as [number, number, number];
    const deep = !era && p.wheels === 13;
    const style = rimOf(p);
    const frac = boreOf(deep);
    const object = new THREE.Group();
    const own: { dispose(): void }[] = [];
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      own.push(g);
      object.add(new THREE.Mesh(g, m));
    };
    const rings = new THREE.Vector4();
    setRings(rings, r, frac);
    const rubber = makeTyreMat(o.material as THREE.MeshStandardMaterial, { radius: r, mid: (x0 + x1) / 2, rings, uBand: { value: new THREE.Color(p.band ?? ownBand) }, uSide: { value: sideOf(p) }, uTread: { value: treadOf(p) } });
    own.push(rubber);
    add(tyreGeometry(r, x0, x1, frac, p.tyre === "grooved"), rubber);
    const face = rimFace.clone();
    face.color.set(rimColourOf(p));
    own.push(face);
    const built = buildRim(style, r * frac, x0, x1, -1, "lite");
    for (const part of RIM_PARTS) add(built[part], part === "face" ? face : rimLook[part]);
    return { object, dispose: () => own.forEach((d) => d.dispose()) };
  };
  /** a wing, the halo or what goes on the engine cover, where it sits on the car; null: nothing to show (none fitted) */
  const partSample = (which: "frontWing" | "rearWing" | "halo" | "cover" | "extra", style: string): Sample | null => {
    if (which === "cover" || which === "extra") {
      const b = buildExtras(look.model ?? "2026", which === "cover" ? (style as CarParts["cover"]) : "own", which === "extra" ? (style as CarParts["extra"]) : "none", sideMat, wingMat, rimDark, rimLook.steel, "lite");
      return b && { object: b.group, dispose: () => b.geos.forEach((g) => g.dispose()) };
    }
    if (which !== "halo" && style !== "2026") {
      const b = which === "frontWing" ? buildFrontWing(style as Exclude<CarParts["frontWing"], "2026">, wingMat, sideMat, rimLook.steel, "lite") : buildRearWing(style as Exclude<CarParts["rearWing"], "2026">, wingMat, sideMat, rimLook.steel, "lite");
      return { object: b.group, dispose: () => b.geos.forEach((g) => g.dispose()) };
    }
    if (style === "none") return null;
    const object = new THREE.Group();
    car.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(car.matrixWorld).invert();
    for (const name of which === "halo" ? ["halo"] : which === "frontWing" ? ["front-wing"] : ["rear-wing", "rear-flap"])
      partNodes.get(name)?.traverse((m) => {
        if (!(m instanceof THREE.Mesh) || (m.material as THREE.Material).transparent) return;
        const c = new THREE.Mesh(m.geometry, m.material);
        c.matrixAutoUpdate = false;
        c.matrix.multiplyMatrices(inv, m.matrixWorld);
        object.add(c);
      });
    return { object, dispose() {} };
  };

  let finish = look.finish ?? "gloss";
  const applyFinish = () => {
    const [metalness, roughness, clearcoat, clearcoatRoughness] = FINISH[finish];
    // (the body's is in its shader: a new coat spreads over it)
    uniforms.uFin.value.set(metalness, roughness, clearcoat, clearcoatRoughness);
    for (const m of [wingMat, sideMat, tipMat]) Object.assign(m, { metalness, roughness, clearcoat, clearcoatRoughness });
    uniforms.uFlip.value = finish === "flip" ? 1 : 0;
  };
  wingMat.color.copy(uniforms.uWing.value);
  sideMat.color.copy(uniforms.uPaint.value);
  mats.add(wingMat);
  mats.add(sideMat);
  mats.add(tipMat);
  disposables.push({
    dispose() {
      for (const b of [...Object.values(fitted), extras, ...rims]) for (const g of b?.geos ?? []) g.dispose();
    },
  });

  // ---- the mirrors: what's behind the car, drawn by the lap (setMirror); without it they keep the model's own look
  const glassMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  mats.add(glassMat);
  const glass: THREE.Mesh[] = [];
  const fitGlass = (model: CarModel, inv: THREE.Matrix4) => {
    const v = new THREE.Vector3();
    /** each side shows its own half of the picture, the wrong way round, as a mirror does */
    const picture = (g: THREE.BufferGeometry, toCar: THREE.Matrix4) => {
      const p = g.getAttribute("position");
      const at = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(toCar).toArray());
      const uv = new Float32Array(p.count * 2);
      for (const side of [-1, 1]) {
        const mine = at.map((a, i) => ({ a, i })).filter(({ a }) => a[0] * side > 0);
        const range = (k: number) => [Math.min(...mine.map(({ a }) => a[k])), Math.max(...mine.map(({ a }) => a[k]))];
        const [x0, x1] = range(0);
        const [y0, y1] = range(1);
        for (const { a, i } of mine) {
          uv[2 * i] = 1 - ((a[0] - x0) / (x1 - x0) + (side > 0 ? 1 : 0)) / 2;
          uv[2 * i + 1] = (a[1] - y0) / (y1 - y0);
        }
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    };
    const add = (g: THREE.BufferGeometry, parent: THREE.Object3D) => {
      geos.add(g);
      const o = new THREE.Mesh(g, glassMat);
      o.visible = false;
      parent.add(o);
      glass.push(o);
    };
    for (const m of mirrorMeshes) {
      const g = m.geometry.clone();
      picture(g, inv.clone().multiply(m.matrixWorld));
      add(g, m);
    }
    // models whose glass is part of the housing: a pane of ours over it
    const pane = PANES[model];
    if (pane) for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(pane.w, pane.h).rotateY(-side * pane.yaw).translate(side * pane.x, pane.y, pane.z);
      picture(g, new THREE.Matrix4());
      add(g, sprungInner);
    }
  };

  // ---- the site's name on the car: along the sidepods, on the rear wing and the halo
  let markMats: THREE.MeshStandardMaterial[] | null = null;
  const inkMarks = () => {
    // (on a team scheme the name lies across several colours: garage.ts knows which ink reads on them)
    const scheme = uniforms.uPattern.value > 9 ? uniforms.uPattern.value : 0;
    markMats?.forEach((m, i) => m.color.set(scheme && i % 4 !== 2 ? (DARK_MARKS.includes(scheme) ? "#101114" : "#f4f4f0") : inkOf([uniforms.uPaint, uniforms.uPaint2, uniforms.uCarbon, uniforms.uPaint3][i % 4].value) ? "#101114" : "#f4f4f0"));
  };

  let markDecals: THREE.Mesh[] = [];
  const placeMarks = async () => {
    for (const d of markDecals) {
      d.removeFromParent();
      d.geometry.dispose();
    }
    markDecals = [];
    const on = markMats!;
    const key = piecesKey;
    // (another car's rear wing wears the name where it does on that car)
    const rear = pieces.find((p) => p.end === "rear")?.year;
    const spots = MARKS[look.model ?? "2026"];
    for (const sp of rear ? [...spots.filter((s) => s.from[2] !== 4), ...MARKS[rear].filter((s) => s.from[2] === 4)] : spots) {
      await yieldIfLong(false);
      if (disposed || key !== piecesKey) return;
      markDecals.push(...stamp([sp], (hit, spot) => {
        const { name } = hit.material as THREE.Material;
        return on[(name === "carbon" ? 2 : spot.third ? 3 : name === "paint2" || spot.second ? 1 : 0) + (spot.dir[2] < -0.9 ? 4 : 0)];
      }));
    }
  };

  // ---- the race number: on the nose (read from in front) and on both sides of the engine cover, as the rules want it
  let numberDecals: THREE.Mesh[] = [];
  let numberTex: THREE.CanvasTexture | null = null;
  let numberMat: THREE.MeshStandardMaterial | null = null;
  let wantNumber: number | null = null;
  /**
   * The triangles of a mesh within `r` metres of a point (world space), as a mesh of their own in the same place: the
   * decal is cut from these instead of the whole body (hundreds of thousands of triangles on the full model, seconds).
   */
  const nearPart = (mesh: THREE.Mesh, point: THREE.Vector3, r: number) => {
    const geo = mesh.geometry;
    const pos = geo.getAttribute("position");
    const nrm = geo.getAttribute("normal");
    const idx = geo.index;
    const c = mesh.worldToLocal(point.clone());
    const rl = r / mesh.matrixWorld.getMaxScaleOnAxis();
    const box = new THREE.Box3();
    const v3 = new THREE.Vector3();
    const n = idx ? idx.count : pos.count;
    const outP: number[] = [];
    const outN: number[] = [];
    for (let t = 0; t + 2 < n; t += 3) {
      // by the triangle's box, not a corner of it: a flat panel can be two triangles a metre long
      box.makeEmpty();
      for (let k = 0; k < 3; k++) box.expandByPoint(v3.fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k));
      if (box.distanceToPoint(c) > rl) continue;
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx.getX(t + k) : t + k;
        outP.push(pos.getX(v), pos.getY(v), pos.getZ(v));
        outN.push(nrm.getX(v), nrm.getY(v), nrm.getZ(v));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(outP, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(outN, 3));
    const part = new THREE.Mesh(g);
    part.matrixWorld.copy(mesh.matrixWorld);
    return part;
  };

  /** keep a decal's triangles whose normal faces against `d` (the projector's direction, world space) */
  const facing = (g: THREE.BufferGeometry, d: THREE.Vector3) => {
    const nrm = g.getAttribute("normal");
    const keep: number[] = [];
    for (let t = 0; t < nrm.count; t += 3) {
      const nx = nrm.getX(t) + nrm.getX(t + 1) + nrm.getX(t + 2);
      const ny = nrm.getY(t) + nrm.getY(t + 1) + nrm.getY(t + 2);
      const nz = nrm.getZ(t) + nrm.getZ(t + 1) + nrm.getZ(t + 2);
      if (nx * d.x + ny * d.y + nz * d.z < 0) keep.push(t, t + 1, t + 2);
    }
    const out = new THREE.BufferGeometry();
    for (const name of Object.keys(g.attributes)) {
      const a = g.getAttribute(name);
      const arr = new Float32Array(keep.length * a.itemSize);
      keep.forEach((v, i) => {
        for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.array[v * a.itemSize + c];
      });
      out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
    }
    g.dispose();
    return out;
  };

  let placedKey = "";
  let numberStyle = look.numberStyle ?? "plain";
  const numberKey = (on: THREE.Color) => `${wantNumber}|${inkOf(on)}|${numberStyle}`;
  let placing = 0;
  const placeNumber = async () => {
    const mine = ++placing;
    for (const d of numberDecals) {
      d.removeFromParent();
      d.geometry.dispose();
    }
    numberDecals = [];
    numberTex?.dispose();
    numberMat?.dispose();
    numberTex = null;
    numberMat = null;
    if (wantNumber == null || !bodyMeshes.length) return;
    // where: a ray onto the body from outside (in the car's frame: +x left, +y up, -z forward), the decal's size, and
    // which way the number reads
    numberTex = numberTexture(wantNumber, uniforms.uPaint.value, numberStyle);
    numberMat = new THREE.MeshStandardMaterial({ map: numberTex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
    const mat = numberMat;
    const spots: Spot[] = [
      // as on an F1 car: on the nose, high on the engine cover's fin either side, and on both rear wing endplates
      { from: [0, 2, -2.12], dir: [0, -1, 0], size: [0.25, 0.25] },
      { from: [1.6, 0.9, 0.5], dir: [-1, 0, 0], size: [0.34, 0.34] },
      { from: [-1.6, 0.9, 0.5], dir: [1, 0, 0], size: [0.34, 0.34] },
      { from: [1.6, 0.62, 2.2], dir: [-1, 0, 0], size: [0.32, 0.32] },
      { from: [-1.6, 0.62, 2.2], dir: [1, 0, 0], size: [0.32, 0.32] },
    ];
    for (const sp of spots) {
      await yieldIfLong(false);
      // (another number, or the car gone, meanwhile)
      if (mine !== placing || disposed) return;
      numberDecals.push(...stamp([sp], () => mat));
    }
  };
  /** decals cut from the bodywork where a ray from each spot lands on it */
  const stamp = (spots: Spot[], matOf: (hit: THREE.Mesh, spot: Spot) => THREE.Material) => {
    const out: THREE.Mesh[] = [];
    car.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const targets = [...[...bodyMeshes, ...placedMeshes].map((b) => b.mesh), ...carbonMeshes, ...pieces.flatMap((p) => p.group.children)];
    for (const sp of spots) {
      const o = car.localToWorld(new THREE.Vector3(...sp.from));
      const d = new THREE.Vector3(...sp.dir).transformDirection(car.matrixWorld);
      ray.set(o, d);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit) continue;
      const mesh = hit.object as THREE.Mesh;
      // some old models have panels wound inside out
      const inward = hit.face!.normal.clone().transformDirection(mesh.matrixWorld).dot(d) > 0 ? d.clone().negate() : d;
      // the projector looks along -d; on the nose the top of the number points back (it reads from in front), on the
      // sides it stands upright
      const look = new THREE.Object3D();
      look.position.copy(hit.point);
      look.up.copy(sp.dir[1] < -0.9 ? new THREE.Vector3(0, 0, 1).transformDirection(car.matrixWorld) : new THREE.Vector3(0, 1, 0).transformDirection(car.matrixWorld));
      look.lookAt(hit.point.clone().sub(d));
      // only the faces turned towards the projector: through a thin part (an endplate) the number would also land,
      // mirrored, on the far face
      const part = nearPart(mesh, hit.point, sp.size[0] * 0.9 + 0.12);
      const g = facing(new DecalGeometry(part, hit.point, look.rotation, new THREE.Vector3(sp.size[0], sp.size[1], sp.deep ?? 0.25)), inward);
      part.geometry.dispose();
      // into the body's own frame, so it rides with it
      g.applyMatrix4(mesh.matrixWorld.clone().invert());
      const dm = new THREE.Mesh(g, matOf(mesh, sp));
      dm.renderOrder = 3;
      mesh.add(dm);
      geos.add(g);
      out.push(dm);
    }
    return out;
  };
  disposables.push({
    dispose() {
      numberTex?.dispose();
      numberMat?.dispose();
    },
  });

  return {
    car,
    wheels,
    front,
    detail,
    /**
     * What the steering wheel's screen shows: the gear, the speed, the revs (0-1, as lights across the top), the lap
     * time and the gap to the ghost (ms, minus ahead; null: none), and the battery (0-1).
     */
    setDash(d: DashData) {
      cockpit?.setDash(d);
    },
    /** the lacquer: how strongly it mirrors the sky (1: as the scene lights it) and how deep the colour is (0: as picked) */
    setGloss(gloss: number, deep: number) {
      uniforms.uGloss.value = gloss;
      uniforms.uDeep.value = deep;
      for (const p of pieces) p.donor.setGloss(gloss, deep);
    },
    /** the scene round the car, for the lacquer to mirror (null: only the sky's light) */
    setSurroundings(t: THREE.CubeTexture | null) {
      uniforms.uAround.value = t;
      uniforms.uAroundOn.value = t ? 1 : 0;
      for (const p of pieces) p.donor.setSurroundings(t);
    },
    /** the picture in the mirrors (looking back from behind the car; null: the plain glass) */
    setMirror(t: THREE.Texture | null) {
      if (t !== glassMat.map) {
        glassMat.map = t;
        glassMat.needsUpdate = true;
      }
      for (const o of glass) o.visible = !!t;
    },
    /** the site's name on the bodywork, once the model is in */
    setMarks() {
      void ready.then(async () => {
        if (disposed || markMats) return;
        const map = wordmarkTexture();
        disposables.push(map);
        const mat = (oneSide = false) => {
          const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, transparent: true, forceSinglePass: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
          // through a thin wing the name showed on its other side too, mirrored: only from the side its surface faces
          if (oneSide) m.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "if (dot(vNormal, vViewPosition) < 0.0) discard;\n#include <map_fragment>");
          };
          m.customProgramCacheKey = () => `lapdle-mark-${oneSide}`;
          mats.add(m);
          return m;
        };
        markMats = [mat(), mat(), mat(), mat(), mat(true), mat(true), mat(true), mat(true)]; // on the paint, the second colour, bare carbon, the third; then the same for the wings
        inkMarks();
        await placeMarks();
      });
    },
    /** the race number on the car (null: none); drawn once the model is in, when this resolves */
    setNumber(n: number | null) {
      wantNumber = n;
      return ready.then(() => {
        if (disposed || wantNumber !== n) return;
        // the decals are cut from the whole body (costly on the full model): only again for a new number or ink
        const key = numberKey(uniforms.uPaint.value);
        if (key === placedKey) return;
        placedKey = key;
        return placeNumber();
      }, () => {});
    },
    /** resolves once the model is in */
    ready,
    /** cockpit camera positions in the car's frame, once loaded */
    get cameras() {
      return cameras;
    },
    /** the rain light glows while braking (0..1) */
    /**
     * Steer: the front wheels turn about their kingpins by `rad` (positive to the left), as much as 14 degrees
     * normally (about 20 at Monaco), and the steering wheel turns 12 times as far (about 180 degrees in a hairpin).
     */
    setSteer(rad: number) {
      const d = Math.max(-0.35, Math.min(0.35, rad));
      // Ackermann: the inside wheel turns a little more than the outside one (it runs a tighter circle)
      for (const w of front) {
        const inside = (w.name.endsWith("L") && d > 0) || (w.name.endsWith("R") && d < 0);
        w.rotation.y = d * (inside ? 1.08 : 0.93);
      }
      cockpit?.turn(d * STEER_RATIO);
    },
    /**
     * The car on its suspension: pitch (rad, + nose down, under braking), roll (rad, + leaning right, in a left-hander)
     * and heave (m, + up). An F1 car is stiff: about a degree of pitch under the hardest braking, half a degree of roll.
     */
    setAttitude(pitch: number, roll: number, heave: number) {
      sprung.rotation.set(-pitch, 0, -roll);
      sprung.position.y = SPRUNG_PIVOT + heave;
    },
    /** 2026 active aero: the rear wing's flap opens on the straights (1 open, 0 closed for the corners) */
    setAero(open: number) {
      if (flap) (flap as THREE.Object3D).rotation.x = 0.42 * Math.max(0, Math.min(1, open));
    },
    /** the driver's helmet and shoulders, hidden from the cockpit camera (it sits where they are) */
    setDriverVisible(on: boolean) {
      if (helmet) helmet.visible = on;
      if (cockpit) cockpit.torso.visible = on;
    },
    /** set what the rear lights do (see RearLights) */
    setRearLights(mode: RearLights) {
      lightMode = mode;
    },
    /** advance the lights' flashing to time t (s) */
    updateLights(t: number) {
      // a steady, readable flash (it strobed): harvesting twice a second, clipping a little quicker
      const level = lightMode === "on" ? 1 : lightMode === "harvest" ? (t * 2) % 1 < 0.5 ? 1 : 0 : lightMode === "clip" ? (t * 3.5) % 1 < 0.5 ? 1 : 0 : 0;
      applyLights(level);
    },
    /** older name: braking lights the rear (flashing, as harvesting) */
    setBraking(on: number) {
      lightMode = on > 0.5 ? "harvest" : "off";
    },
    /** how far the wheels turn in this frame (rad): blurs the sidewall's lettering by as much */
    setSpinBlur(rad: number) {
      spinBlur.value = rad;
    },
    /** fit the garage's parts (applied once the model is in) */
    setParts(p: CarParts) {
      parts = p;
      applyParts();
    },
    /** how the renderer gets a piece ready before it is seen (none: the first picture waits for it) */
    setPrepare(f: (o: THREE.Object3D) => Promise<unknown>) {
      prepare = f;
    },
    miniature,
    wheelSample,
    partSample,
    /** what the car wears now becomes the coat underneath: the next setLook spreads over it from a point (car's frame) as wave() grows */
    startWave(x: number, y: number, z: number) {
      const u = uniforms;
      [u.uPaint, u.uPaint2, u.uPaint3, u.uAccent, u.uWing, u.uHalo, u.uInk].forEach((c, i) => u.uWas.value[i].copy(c.value));
      u.uWasPattern.value = u.uPattern.value;
      u.uWasFin.value.copy(u.uFin.value);
      u.uWasFlip.value = u.uFlip.value;
      u.uWave.value.set(-x, y, waveMid - z, 0);
      for (const p of pieces) p.donor.startWave(x, y, z);
    },
    /** how far the new coat has spread (m) */
    wave(radius: number) {
      uniforms.uWave.value.w = radius;
      for (const p of pieces) p.donor.wave(radius);
    },
    /** repaint the car */
    setLook(next: CarLook) {
      now = { ...now, ...next };
      if (next.paint) uniforms.uPaint.value.set(next.paint);
      if (next.paint2) uniforms.uPaint2.value.set(next.paint2);
      if (next.wings ?? next.paint2) wingMat.color.copy(uniforms.uWing.value.set(next.wings ?? next.paint2!));
      if (next.halo ?? next.paint2) uniforms.uHalo.value.set(next.halo ?? next.paint2!);
      if (next.finish && next.finish !== finish) {
        finish = next.finish;
        applyFinish();
      }
      dressDriver();
      // a plain paint clears the pattern
      if (next.paint) uniforms.uPattern.value = next.pattern ?? 0;
      inkMarks();
      if (next.ink) uniforms.uInk.value.set(next.ink);
      // no third colour of its own: the top is the main colour
      if (next.paint3 || next.paint) uniforms.uPaint3.value.set(next.paint3 ?? next.paint!);
      if (next.paint) sideMat.color.set(next.paint);
      if (next.paint && helmet) paintHelmet(helmet, next.helmet ?? next.paint, next.visor);
      if (next.parts) {
        parts = next.parts;
        applyParts();
      }
      if (next.accent) uniforms.uAccent.value.set(next.accent);
      for (const p of pieces) p.donor.setLook({ ...pieceLook(p.year, p.end), parts: undefined });
      tipMat.color.set(jointOf({ ...now, model: look.model }));
      if (next.tyreBand && !era) {
        ownBand = next.tyreBand;
        tyreBand.value.set(parts?.band ?? ownBand);
      }
      if (next.numberStyle) numberStyle = next.numberStyle;
      // the number's shape doesn't change with the paint, only its ink (dark on a pale paint, white on a dark one):
      // swap the texture, never cut the decals from the body again (seconds on the full model)
      if (next.paint && numberMat && wantNumber != null) {
        const key = numberKey(new THREE.Color(next.paint));
        if (key !== placedKey) {
          placedKey = key;
          numberTex?.dispose();
          numberTex = numberTexture(wantNumber, new THREE.Color(next.paint), numberStyle);
          numberMat.map = numberTex;
          numberMat.needsUpdate = true;
        }
      }
    },
    dispose() {
      disposed = true;
      dropPieces();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      rearGlowTexture?.dispose();
      for (const m of bodyMats) m.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

/** something that can be picked in the garage, on its own */
export interface Sample {
  object: THREE.Object3D;
  dispose(): void;
}
/** where a decal goes: a ray in the car's frame, the decal's width and height, its reach, and whether it lies on the second colour */
type Spot = { from: [number, number, number]; dir: [number, number, number]; size: [number, number]; deep?: number; second?: boolean; third?: boolean };
const sides = (y: number, z: number, w: number, second = false): Spot[] => [1, -1].map((s) => ({ from: [s * 1.6, y, z], dir: [-s, 0, 0], size: [w, w / 4], second }));
const wing = (y: number, w: number, second = false): Spot => ({ from: [0, y, 4], dir: [0, 0, -1], size: [w, w / 4], second });
// (2009: one each side of the stripe down the middle of its wing)
const MARKS: Record<CarModel, Spot[]> = {
  "1988": [...sides(0.25, 0.3, 0.65), wing(0.85, 0.7)],
  "1992": [...sides(0.24, 0.47, 0.5), wing(0.85, 0.7)],
  "2004": [...sides(0.44, 0.1, 0.65), wing(0.85, 0.7)],
  "2009": [...sides(0.525, -0.075, 0.5), ...[-0.21, 0.21].map((x): Spot => ({ ...wing(0.915, 0.27), from: [x, 0.915, 4] }))],
  "2020": [...sides(0.45, 0.4, 0.8), wing(0.98, 0.5)],
  "2023": [...sides(0.85, 0.525, 0.5), wing(0.9, 0.5)],
  "2026": [...sides(0.55, 0.75, 0.65).map((s) => ({ ...s, third: true })), wing(0.85, 0.6, true), { from: [0, 1.06, 0.16], dir: [0, -0.287, -0.958], size: [0.14, 0.035], second: true }],
};
const RIM_PARTS = ["face", "dark", "steel", "nut", "disc", "caliper"] as const;
/** the colour each car's own wheels come in */
const OWN_RIMS: Record<CarModel, string> = { "1988": "#26282c", "1992": "#3b3e43", "2004": "#70757d", "2009": "#666b73", "2020": "#5b6068", "2023": "#1c1d20", "2026": "#17181a" };
/** mirror glass moulded into the housing: where a pane goes over it (the car's right; metres, the pane turned in by yaw) */
const PANES: Partial<Record<CarModel, { x: number; y: number; z: number; w: number; h: number; yaw: number }>> = {
  "1992": { x: 0.338, y: 0.656, z: -0.73, w: 0.115, h: 0.046, yaw: 0 },
  "2004": { x: 0.345, y: 0.7335, z: -0.396, w: 0.106, h: 0.034, yaw: 0.26 },
  "2009": { x: 0.378, y: 0.6945, z: -0.507, w: 0.118, h: 0.035, yaw: 0.38 },
  "2020": { x: 0.37, y: 0.864, z: -0.883, w: 0.08, h: 0.05, yaw: 0 },
  "2023": { x: 0.545, y: 0.747, z: -0.589, w: 0.125, h: 0.044, yaw: 0.23 },
};

// the scene's own reflections take no per-material strength in three (envMapIntensity is for a material's own map)
const GLOSS = /* glsl */ `#include <lights_fragment_maps>
vec3 ar = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
// (the sun's own disc is the light's highlight already)
if (uAroundOn > 0.5) clearcoatRadiance = min(textureLod(uAround, ar, 1.0).rgb, vec3(2.5));
// under a clear sky lacquer shows bright sky next to dark surroundings, not one even veil that bleaches the colour under
// it (at night, in rain and under cloud there is no such contrast to show: as it comes)
float clearSky = smoothstep(0.1, 0.42, uDeep);
if (clearSky > 0.0) {
  vec3 seen = clearcoatRadiance;
  // where only the sky is mirrored: the trees and walls round every track hide its lowest part
  if (uAroundOn < 0.5) seen *= mix(0.3, 1.0, smoothstep(0.04, 0.2, ar.y));
  float shine = luminance(seen);
  // more so face on, where a real coat still shows the sky; at a grazing angle it mirrors enough as it is
  seen = mix(seen, vec3(shine), 0.55) * mix(0.35, 1.8, smoothstep(0.15, 0.95, shine)) * mix(1.0, 2.6, saturate(dot(geometryClearcoatNormal, geometryViewDir)));
  // (against a low sun it would burn out)
  seen *= min(1.0, 2.6 / max(luminance(seen), 0.001));
  clearcoatRadiance = mix(clearcoatRadiance, seen, clearSky);
}
clearcoatRadiance *= uGloss;`;
/** the occlusion baked on the 2026 car's vertices (tools/track-builder/src/bake-vertex-ao.ts): what the sky doesn't reach */
const OCCLUDED = /* glsl */ `#include <aomap_fragment>
float shut = mix(0.4, 1.0, smoothstep(0.0, 0.8, vAo));
reflectedLight.indirectDiffuse *= shut;
reflectedLight.indirectSpecular *= shut;
clearcoatSpecularIndirect *= shut;`;
/**
 * The edges of dark parts catch the light of the sky, as at any grazing angle: without it the tyres, the suspension
 * and the diffuser melt into one black shape. Follows the sky's own light, so it goes in a tunnel and at night (capped: under a white overcast sky it would whiten them).
 */
const edgeLight = (amount: string) => /* glsl */ `#include <lights_fragment_end>
reflectedLight.indirectSpecular += min(irradiance, vec3(0.5)) * (${amount}) * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);
#ifdef USE_FOG
// out on the circuit (whose haze is far off, unlike the garage's) a soft light from the camera's side: against the sun
// the back of the car, the side the player sees, was one black shape
if (fogFar > 60.0) reflectedLight.indirectDiffuse += min(irradiance, vec3(1.2)) * (diffuseColor.rgb * 0.8 + 0.09) * saturate(dot(geometryNormal, geometryViewDir));
#endif`;
export const DEEP_GLSL = /* glsl */ `
uniform float uGloss;
uniform float uDeep;
uniform float uFlip;
// a colour-shift paint: at a glancing angle the colour turns a third of the way round the wheel
vec3 flipPaint(vec3 c, float facing, float by) {
  vec3 other = vec3(0.12, 0.05, 0.3) + 0.9 * c.brg;
  return mix(c, other, by * smoothstep(0.12, 0.72, 1.0 - facing));
}
uniform samplerCube uAround;
uniform float uAroundOn;
vec3 deepPaint(vec3 c) {
  // darker, not more saturated: the tone curve bleaches a bright paint in the sun, and pushing the colour turned orange pink
  return c * (1.0 - uDeep);
}
`;

const LIVERY_GLSL = /* glsl */ `
uniform vec3 uPaint;
uniform vec3 uPaint2;
uniform vec3 uPaint3;
uniform vec3 uAccent;
uniform vec3 uWing;
uniform vec3 uHalo;
uniform vec3 uInk;
uniform float uPattern;
uniform vec4 uFin;
uniform vec3 uWas[7];
uniform float uWasPattern;
uniform vec4 uWasFin;
uniform float uWasFlip;
uniform vec4 uWave;
// the coat at this point: the new one, or where that hasn't reached yet, the one before; cWet: its running edge
vec3 cPaint, cPaint2, cPaint3, cAccent, cWing, cHalo, cInk;
float cPattern, cFlip, cWet;
vec4 cFin;
void coat(vec3 p) {
  float d = distance(p, uWave.xyz) - uWave.w + 0.05 * sin(p.z * 11.0 + p.y * 7.0) + 0.03 * sin(p.y * 31.0 - p.z * 17.0 + p.x * 9.0);
  bool on = d < 0.0;
  cPaint = on ? uPaint : uWas[0];
  cPaint2 = on ? uPaint2 : uWas[1];
  cPaint3 = on ? uPaint3 : uWas[2];
  cAccent = on ? uAccent : uWas[3];
  cWing = on ? uWing : uWas[4];
  cHalo = on ? uHalo : uWas[5];
  cInk = on ? uInk : uWas[6];
  cPattern = on ? uPattern : uWasPattern;
  cFin = on ? uFin : uWasFin;
  cFlip = on ? uFlip : uWasFlip;
  cWet = on ? smoothstep(-0.14, 0.0, d) : 0.0;
}
/** how much of the pattern's ink covers this point of the main paint (0 none, 1 all) */
float liveryMask(vec3 p, vec3 n) {
  if (cPattern < 0.5) return 0.0;
  // the face the pattern is laid on: the side (z, y), the top (x, z) or the front (x, y)
  vec3 a = abs(n);
  vec2 uv = a.x > a.y && a.x > a.z ? p.zy : a.y > a.z ? p.xz : p.xy;
  if (cPattern < 1.5) {
    // candy cane: bold stripes slanting back along the whole car, the same on every face
    return step(0.5, fract((p.z + p.y * 1.2) * 1.7));
  }
  if (cPattern < 2.5) {
    // snowflakes: a six-armed flake in some cells of a grid, nudged off its centre
    vec2 g = uv * 3.2;
    vec2 c = floor(g);
    float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
    if (h < 0.45) return 0.0;
    vec2 f = fract(g) - 0.5 + (vec2(h, fract(h * 7.13)) - 0.5) * 0.35;
    float r = length(f);
    float arms = pow(abs(cos(3.0 * atan(f.y, f.x))), 7.0);
    float size = 0.17 + 0.17 * fract(h * 3.7);
    return clamp(step(r, size * (0.18 + 0.82 * arms)) + step(r, size * 0.24), 0.0, 1.0);
  }
  if (cPattern > 3.5) {
    // (the car runs from z 2.6 at the nose to -2.6 at the tail)
    float back = clamp((1.9 - p.z) / 4.2, 0.0, 1.0);
    float px = fwidth(p.x) + 1e-5;
    if (cPattern < 4.5) {
      // two racing stripes along the middle
      float ax = abs(p.x);
      return smoothstep(0.022 - px, 0.022 + px, ax) * (1.0 - smoothstep(0.092 - px, 0.092 + px, ax)) * step(0.1, n.y + step(0.5, abs(n.z)));
    }
    if (cPattern < 5.5) {
      // chequers, thinning out towards the nose
      vec2 c = floor(uv / 0.105);
      return mod(c.x + c.y, 2.0) * step(fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453), back * 2.4 - 0.55);
    }
    if (cPattern < 6.5) return smoothstep(0.3, 0.86, back + (p.y - 0.5) * 0.16);
    if (cPattern < 7.5) {
      // camouflage: smooth blobs, stretched along the car
      vec3 q = p * vec3(5.0, 6.5, 3.4);
      float b = sin(q.x + 1.7 * sin(q.z * 0.9)) + sin(q.y * 1.3 + 1.9 * sin(q.z * 1.4 + q.x)) + sin(q.z * 1.7 + 1.3 * sin(q.y * 1.1));
      float w = fwidth(b) + 1e-4;
      return smoothstep(0.35 - w, 0.35 + w, b);
    }
    if (cPattern < 8.5) {
      // dazzle: panels of slanting bars that change direction from one to the next
      float cell = floor(p.z / 0.62 + p.y * 0.8);
      float h = fract(sin(cell * 91.7) * 4375.85);
      float d = (p.y * cos(h * 5.0) + (p.z + abs(p.x)) * (0.5 + 0.5 * h)) * (5.0 + 5.0 * fract(h * 7.0));
      float w = fwidth(d) + 1e-4;
      return smoothstep(0.25 - w, 0.25 + w, abs(fract(d) - 0.5));
    }
    // halftone: dots that grow towards the tail
    vec2 g = mat2(0.866, 0.5, -0.5, 0.866) * uv / 0.062;
    float r = length(fract(g) - 0.5);
    float w = fwidth(g.x) + fwidth(g.y);
    float size = 0.72 * smoothstep(0.22, 0.95, back);
    return 1.0 - smoothstep(size - w, size + w, r + 0.001);
  }
  // knitted jumper: a band of zigzags along the flank, rows of dots above and below
  float y = uv.y * 9.0;
  float zz = abs(fract(uv.x * 4.0) - 0.5);
  float band = step(abs(fract(y) - 0.5 - (zz - 0.25) * 1.6), 0.16) * step(mod(floor(y), 3.0), 0.5);
  vec2 d = fract(vec2(uv.x * 8.0, y)) - 0.5;
  float dots = step(length(d), 0.16) * step(0.5, mod(floor(y), 3.0)) * step(mod(floor(y), 3.0), 1.5);
  return clamp(band + dots, 0.0, 1.0);
}

/**
 * The colour schemes of the 2026 grid, by where each colour lies on the car (garage.ts, TEAM_LOOKS): colours only. Drawn
 * seen from the side: q.x runs from the tail (0) to the nose (1310), q.y up from the ground, 260 to a metre.
 */
vec2 q;
float cut(float d) { float w = fwidth(d) + 1e-4; return smoothstep(-w, w, d); }
/** 1 to the left of the line from a to b: above it when it runs forwards, towards the tail when it runs up */
float left(float ax, float ay, float bx, float by) {
  vec2 d = normalize(vec2(bx - ax, by - ay));
  return cut(d.x * (q.y - ay) - d.y * (q.x - ax));
}
float from(float x) { return cut(q.x - x); }
float over(float y) { return cut(q.y - y); }
float stripe(float ax, float ay, float bx, float by, float w) {
  vec2 d = normalize(vec2(bx - ax, by - ay));
  return cut(w * 0.5 - abs(d.x * (q.y - ay) - d.y * (q.x - ax))) * from(ax) * (1.0 - from(bx));
}
const vec3 JET = vec3(0.0085, 0.009, 0.0105);
vec3 teamPaint(vec3 p, vec3 n) {
  q = vec2(1068.0 - (1.5045 - p.z) * 260.0, p.y * 260.0);
  // the camera on top of the airbox
  if (q.y > 262.0) return JET;
  int team = int(cPattern + 0.5) - 10;
  vec3 c = cPaint;
  bool tail = p.z < -1.95 && p.y > 0.36;
  float airbox = over(196.0) * from(572.0) * (1.0 - from(640.0));
  float low = 1.0 - over(66.0);
  // the side of the tub under the driver's legs
  float tub = from(790.0) * (1.0 - from(1150.0)) * (1.0 - over(128.0));
  if (team == 0) {
    if (tail) return mix(cPaint2, cPaint, over(186.0));
    c = mix(c, cPaint2, (1.0 - left(415.0, 70.0, 300.0, 223.0)) * left(640.0, 118.0, 470.0, 253.0));
    c = mix(c, cPaint2, max(low, (1.0 - left(400.0, 84.0, 800.0, 116.0)) * from(420.0)) * (1.0 - from(1010.0)));
    return mix(c, cInk, over(222.0) * from(486.0) * (1.0 - from(640.0)));
  }
  if (team == 1) {
    if (tail) return cPaint2;
    float front = 1.0 - left(420.0, 150.0, 352.0, 250.0);
    c = mix(c, cInk, front * left(400.0, 150.0, 700.0, 172.0) * (1.0 - from(712.0)));
    // a fine line round the white
    c = mix(c, cInk, cut(2.5 - abs(q.x - 336.0 + (q.y - 250.0) * 0.68)) * left(400.0, 138.0, 700.0, 160.0));
    c = mix(c, cInk, stripe(396.0, 138.0, 700.0, 160.0, 5.0));
    return mix(c, cPaint2, max(max(low, tub), from(1196.0)));
  }
  if (team == 2 || team == 7) {
    float wedge = left(330.0, 186.0, 580.0, 196.0) * (1.0 - left(330.0, 194.0, 572.0, 266.0)) * from(336.0) * (1.0 - from(574.0));
    if (team == 2) {
      if (tail) return mix(JET, cPaint2, over(186.0));
      c = mix(cPaint, cPaint2, smoothstep(820.0, 420.0, q.x) * smoothstep(80.0, 170.0, q.y));
      c = mix(c, cPaint2, from(1150.0) * 0.8);
      c = mix(c, JET, low);
    } else {
      if (tail) return JET;
      c = mix(c, cPaint2, left(410.0, 92.0, 270.0, 196.0));
      c = mix(c, cPaint2, (1.0 - left(390.0, 74.0, 690.0, 104.0)) * (1.0 - from(690.0)));
      c = mix(c, cPaint2, (1.0 - left(690.0, 104.0, 800.0, 158.0)) * from(690.0) * (1.0 - from(806.0)));
      c = mix(c, cPaint2, (1.0 - left(1000.0, 118.0, 930.0, 172.0)) * (1.0 - from(1090.0)));
      c = mix(c, cPaint2, stripe(1150.0, 92.0, 1310.0, 70.0, 12.0));
      c = mix(c, JET, tub * from(806.0));
    }
    c = mix(c, JET, over(196.0) * (1.0 - from(336.0)));
    c = mix(c, cInk, wedge);
    c = mix(c, cAccent, airbox);
    // the nose's top: red, then yellow
    c = mix(c, cInk, from(1120.0) * (1.0 - from(1168.0)) * step(0.5, n.y));
    return mix(c, cAccent, from(1168.0) * (1.0 - from(1214.0)) * step(0.5, n.y));
  }
  if (team == 3) {
    if (tail) return cPaint;
    // silver blades leaning back over the turquoise line that rises to the sidepod's mouth
    float over_ = left(335.0, 92.0, 720.0, 158.0);
    float slant = q.x - (q.y - 90.0) * 0.95;
    float blades = cut(0.31 - abs(fract((slant - 352.0) / 66.0) - 0.5)) * step(352.0, slant) * step(slant, 616.0);
    c = mix(c, cPaint2, blades * over_ * (1.0 - left(400.0, 156.0, 720.0, 176.0)));
    c = mix(c, cInk, cut(3.0 + (q.x - 335.0) * 0.02 - abs((q.y - 92.0) - (q.x - 335.0) * 0.1714)) * from(335.0) * (1.0 - from(722.0)));
    c = mix(c, cPaint2, left(806.0, 140.0, 1010.0, 118.0) * from(806.0) * (1.0 - from(1100.0)) * (1.0 - smoothstep(960.0, 1090.0, q.x) * 0.75));
    return mix(c, cInk, stripe(826.0, 162.0, 1100.0, 132.0, 11.0));
  }
  if (team == 4) {
    if (tail) return cPaint;
    c = mix(c, cPaint2, max(low, (1.0 - left(385.0, 92.0, 740.0, 140.0)) * from(385.0) * (1.0 - from(1150.0)) * (1.0 - from(790.0) * over(116.0))));
    c = mix(c, cPaint2, over(222.0) * from(468.0) * (1.0 - from(640.0)));
    c = mix(c, cInk, over(204.0) * from(594.0) * (1.0 - from(622.0)));
    c = mix(c, cInk, stripe(740.0, 119.0, 1130.0, 128.0, 7.0));
    return mix(c, cPaint2, from(1176.0));
  }
  if (team == 5) {
    if (tail) return mix(JET, cPaint2, over(180.0));
    c = mix(c, JET, left(470.0, 90.0, 318.0, 262.0));
    c = mix(c, cPaint2, left(462.0, 90.0, 334.0, 236.0) * (1.0 - left(352.0, 90.0, 246.0, 210.0)) * over(122.0) * (1.0 - over(206.0)));
    c = mix(c, JET, max(low, tub));
    return mix(c, cPaint2, from(1156.0));
  }
  if (team == 6) {
    if (tail) return cPaint;
    float belt = max(stripe(250.0, 172.0, 700.0, 160.0, 22.0), stripe(700.0, 160.0, 1310.0, 138.0, 22.0));
    c = mix(c, cPaint2, left(470.0, 108.0, 392.0, 172.0) * over(118.0) * (1.0 - over(172.0)) * from(372.0));
    c = mix(c, cPaint2, belt);
    c = mix(c, cInk, max(stripe(250.0, 187.0, 700.0, 175.0, 8.0), stripe(700.0, 145.0, 1150.0, 128.0, 8.0)));
    c = mix(c, cPaint2, over(212.0) * from(488.0) * (1.0 - from(640.0)));
    c = mix(c, cInk, left(330.0, 196.0, 390.0, 246.0) * (1.0 - left(300.0, 214.0, 352.0, 256.0)) * over(196.0) * (1.0 - from(400.0)));
    return mix(c, cInk, max(low, left(384.0, 66.0, 330.0, 164.0) * (1.0 - over(160.0))));
  }
  if (team == 8) {
    if (tail) return mix(cInk, cPaint, over(178.0));
    float wedge = (1.0 - left(340.0, 96.0, 500.0, 142.0)) * (1.0 - left(500.0, 142.0, 770.0, 152.0)) * from(340.0) * (1.0 - from(770.0));
    c = mix(c, mix(cInk, cPaint2, 1.0 - left(560.0, 60.0, 470.0, 150.0)), wedge);
    c = mix(c, cAccent, over(216.0) * from(452.0) * (1.0 - from(592.0)));
    c = mix(c, cAccent, max(max(low, tub), from(1168.0)));
    return c;
  }
  if (team == 9) {
    if (tail) return cInk;
    float back = 1.0 - from(547.0);
    c = mix(c, cInk, back);
    c = mix(c, cPaint2, back * from(300.0) * (1.0 - left(300.0, 120.0, 547.0, 192.0)));
    c = mix(c, cInk, low * from(547.0));
    return mix(c, cInk, max(tub * (1.0 - over(108.0)), from(1160.0)));
  }
  // one side pale, the other dark, breaking into blocks towards the tail
  if (tail) return mix(cPaint2, cPaint, over(180.0));
  float pale = cut(p.x);
  vec2 b = floor(vec2(q.x / 30.0, q.y / 13.0));
  float h = fract(sin(dot(b, vec2(12.9898, 78.233))) * 43758.5453);
  c = mix(cPaint2, cPaint, pale);
  c = mix(c, mix(cInk, c, 0.25), step(h, 0.85 * smoothstep(560.0, 280.0, q.x)) * step(90.0, q.y) * step(q.y, 215.0));
  c = mix(c, mix(cPaint, cPaint2, pale), stripe(806.0, 150.0, 1010.0, 140.0, 22.0));
  return mix(c, cPaint, from(1160.0));
}
`;
export const FLIPPED = (by: string) => `flipPaint(diffuseColor.rgb, abs(dot(normalize(vNormal), normalize(vViewPosition))), ${by})`;

const RAISE_GLSL = /* glsl */ `
// a normal leant by a height h (m) drawn on the surface, from its slopes on the screen
vec3 raise(vec3 n, float h) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
`;
const CARBON_GLSL = /* glsl */ `
${RAISE_GLSL}// a 2x2 twill weave, 9 mm a tow, projected along the surface's main axis: x how bright, y its height (m). The fibres
// shine across their own direction, so one set of tows is light where the other is dark, and they swap as you walk round
// the car. Too far off to see the tows, it runs out into an even grey
vec2 carbonTwill(vec3 p, vec3 n) {
  vec3 a = abs(n);
  int face = a.y > a.x && a.y > a.z ? 0 : a.x > a.z ? 1 : 2;
  vec2 uv = (face == 0 ? p.xz : face == 1 ? p.zy : p.xy) / 0.009;
  vec2 px = fwidth(uv);
  float near = 1.0 - smoothstep(0.3, 0.75, max(px.x, px.y));
  vec2 c = floor(uv);
  bool over = mod(c.x + c.y, 4.0) < 2.0;
  vec2 f = fract(uv);
  float bow = sin((over ? f.y : f.x) * 3.14159);
  // (which way the surface is seen, from how fast its two axes run across the screen)
  vec2 lie = vec2(length(dFdx(uv)), length(dFdy(uv)));
  float turn = 0.5 + 0.35 * sin(6.0 * lie.x / max(lie.x + lie.y, 1e-5));
  float lit = over ? mix(0.5, 1.75, turn) : mix(1.75, 0.5, turn);
  return vec2(mix(1.0, lit * (0.6 + 0.5 * bow), near), 0.0003 * bow * near);
}
float carbonWeave(vec3 p, vec3 n) { return carbonTwill(p, n).x; }
// the metal in a metallic paint: each flake lies a little its own way. They keep to about a pixel as the car goes off,
// then melt into the paint
vec3 flakes(vec3 n, vec3 p, float amount) {
  float px = length(fwidth(p));
  float s = 0.0011 * exp2(max(0.0, ceil(log2(px * 1.3 / 0.0011))));
  vec3 c = floor(p / s);
  vec3 h = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453) - 0.5;
  return normalize(n + h * amount * (1.0 - smoothstep(0.004, 0.009, s)));
}
// a dark line w wide at 0, no thinner than a pixel and fainter instead (so it doesn't crawl far off)
float seam(float d, float w) {
  float px = max(fwidth(d), 1e-5);
  float half_ = max(w, px) * 0.5;
  return (1.0 - smoothstep(half_ - px * 0.5, half_ + px * 0.5, abs(d))) * min(1.0, w / px);
}
// where one panel meets the next at z: x the gap, y the quarter-turn fasteners along it, 11 mm wide and 12 cm apart
vec2 joint(vec3 p, float z) {
  float d = p.z - z;
  float along = (fract(atan(p.x, p.y - 0.25) * 0.35 / 0.12) - 0.5) * 0.12;
  float r = length(vec2(abs(d) - 0.02, along));
  float px = max(fwidth(p.z), 1e-5);
  return vec2(seam(d, 0.004), step(0.12, abs(p.x)) * step(0.3, p.y) * (1.0 - smoothstep(0.0055 - px, 0.0055 + px, r)) * smoothstep(0.012, 0.004, px));
}
`;

/**
 * The paint zones, per pixel, in the "rig" frame (metres, +X left, +Y up, +Z forward, front axle at z 1.5045, rear at
 * -1.8955). 0 paint, 1 paint2, 2 accent, 3 carbon, 4 the cockpit's inside, 5 the wings, 6 the halo. The heights and boxes follow LibreCorsa's
 * scripts/cars/port_qvist_f1.mjs (MIT, the LibreCorsa contributors).
 */
const ZONE_GLSL = /* glsl */ `${DEEP_GLSL}
${CARBON_GLSL}
// where the bodywork comes apart (nose, chassis, engine cover) and the cooling louvres on the sidepods' shoulders
float panelLines(vec3 p, vec3 n) {
  float line = max(joint(p, -1.25).x, max(joint(p, 0.42).x, joint(p, 1.32).x));
  float ax = abs(p.x);
  if (n.y > 0.45 && ax > 0.4 && ax < 0.56 && p.z > -0.22 && p.z < 0.3) line = max(line, seam((fract((p.z - 0.35 * ax) / 0.06) - 0.5) * 0.06, 0.018));
  return line;
}
varying vec3 vZonePos;
varying vec3 vZoneNrm;
uniform vec3 uCarbon;
uniform vec3 uInterior;
uniform float uMid;
${LIVERY_GLSL}// 0 main colour, 1 second, 2 the line between, 3 carbon, 4 the tub, 5 wings, 6 halo, 7 third colour
int carZone(vec3 p, vec3 n) {
  float x = p.x, y = p.y, z = p.z, ax = abs(x);
  if (y < 0.105 || y > 0.985) return 3;
  // the floor's edge and the boards that stand on it behind the front wheels
  if (z < 1.3 && (y < 0.2 || (z > 0.1 && ax > 0.72 && y < 0.5))) return 3;
  if (z < -1.85 && y < 0.36 && ax < 0.62) return 3;
  if (n.y < -0.55 && y < (ax < 0.28 ? 0.5 : 0.24) && z < 1.7) return 3;
  // the sidepods' mouths: a lip in the third colour, the duct behind it carbon
  // (the lower lip as tools/track-builder/src/build-car-f1.ts lowers it: DROP)
  float drop = 0.045 * smoothstep(-0.35, 0.15, z);
  if (ax > 0.3 && ax < 0.585 && y > 0.47 - drop && y < 0.625 && z > -0.2 && z < 0.6) {
    vec2 q = vec2(ax - 0.53, abs(y - 0.575 + 0.5 * drop) - 0.005 - 0.5 * drop);
    float mouth = length(max(q, 0.0)) - 0.03;
    if (z > 0.34 ? mouth < 0.012 && (y > 0.6 || y < 0.575 || ax > 0.5) : mouth < 0.0 || (y < 0.55 - drop && n.y > -0.3 && ax < 0.56)) return z > 0.34 ? 7 : 3;
  }
  if (z > 1.6 && ax > 0.585 && y < 0.45) return 3;
  if (z > 1.68 && y < 0.345) return (ax < 0.15 && y > 0.2) ? 0 : 5;
  // the suspension, and the winglets on the nose ahead of it (the nose between them widens towards the driver)
  if (z > 1.14 && z < 1.97 && ax > max(0.15, 0.15 + 0.085 * (1.87 - z)) && y < 0.68) return 3;
  if (abs(z + 1.8955) < 0.36 && ax > 0.2 && y < 0.62 && y > 0.12) return 3;
  // the gearbox, the crash structure behind it and what the suspension is bolted to: bare carbon, as on a real car
  if (z < -1.5 && ax < 0.34 && y < 0.6) return 3;
  if (z < -1.4 && ax > 0.42 && y < 0.62) return 3;
  if (z < -1.95 && y > 0.36) {
    if (ax > 0.5) return 3;
    if (y > 0.74) return 5;
  }
  if (ax < 0.26 && z > -0.22 && z < 0.56 && y < 0.655 && y > 0.2) return 4;
  if (y > 0.7 && z > -0.08 && z < 0.66 && ax < 0.32) return 6;
  // the main colour from the nose to the middle of the sidepods, then the third (as wide as a hand is long at the top, a
  // metre at the floor), then the second over the tail
  float back = -0.42 - (y < 0.74 ? 2.9 * (0.74 - y) : 0.5 * (y - 0.74));
  // the airbox: its mouth in the third colour, dark inside
  if (y > 0.76 && ax < 0.14 && z < -0.2) {
    if (z > -0.335) return 7;
    if (y < 0.955 && ax < 0.075 && z > -0.6) return 3;
  }
  if (z < back) return 1;
  if (y < 0.74 && z < back + 0.03) return 2;
  return y < 0.74 && z < -0.46 + 0.3 * (y - 0.4) ? 7 : 0;
}
`;

/**
 * A racing tyre about the x axis: the tread at full radius across most of the width, rounded shoulders, sidewalls that
 * bulge out over the rim (the deeper, the more) and tuck in at the bead. x0..x1 is its width at the shoulders (hub frame),
 * `rimFrac` where the rim starts, as a share of the radius; grooved: the four channels round the tread of 1998 to 2008.
 */
function tyreGeometry(radius: number, x0: number, x1: number, rimFrac: number, grooved = false): THREE.BufferGeometry {
  const rim = radius * rimFrac;
  const width = x1 - x0;
  const sh = Math.min(0.06, width * 0.16);
  const pts: THREE.Vector2[] = [];
  // the inner sidewall from the rim out, the inner shoulder, the tread, the outer shoulder, the outer sidewall in
  // (Vector2: x = radius, y = along the axle)
  const bulge = 0.13 * (radius - sh - rim);
  const side = (from: number, to: number, at: number) => {
    const out = Math.sign(at - (x0 + x1) / 2);
    for (let k = 0; k <= 12; k++) {
      const y = from + ((to - from) * k) / 12;
      const t = (y - rim) / (radius - sh - rim);
      pts.push(new THREE.Vector2(y, at + out * (bulge * Math.sin(Math.PI * t) - 0.006 * (1 - t) ** 3)));
    }
  };
  // a quarter circle about (cr radius, ca along the axle), angle 0 pointing out radially, +90 degrees along +x
  const shoulder = (cr: number, ca: number, a0: number, a1: number) => {
    for (let k = 0; k <= 10; k++) {
      const a = a0 + ((a1 - a0) * k) / 10;
      pts.push(new THREE.Vector2(cr + Math.cos(a) * sh, ca + Math.sin(a) * sh));
    }
  };
  side(rim, radius - sh, x0);
  shoulder(radius - sh, x0 + sh, -Math.PI / 2, 0);
  if (grooved)
    for (const at of [-0.36, -0.12, 0.12, 0.36])
      for (const [d, deep] of [[-0.0085, 0], [-0.007, 0.009], [0.007, 0.009], [0.0085, 0]]) pts.push(new THREE.Vector2(radius - deep, (x0 + x1) / 2 + at * (width - 2 * sh) + d));
  else for (let k = 1; k < 12; k++) pts.push(new THREE.Vector2(radius, x0 + sh + ((width - 2 * sh) * k) / 12));
  shoulder(radius - sh, x1 - sh, 0, Math.PI / 2);
  side(radius - sh, rim, x1);
  const g = new THREE.LatheGeometry(pts, 128);
  // the lathe turns about y: lay it about x, the axle
  g.rotateZ(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * The driver's helmet, as plain geometry (after LibreCorsa's driver-helmet.ts, MIT): a shell a little longer than wide
 * in the car's colour, a dark band and chin, a white stripe over the crown, a mirrored visor facing forward (-z), and
 * the HANS collar on the shoulders.
 */
function buildHelmet(mats: Set<THREE.Material>, geos: Set<THREE.BufferGeometry>): THREE.Group {
  const g = new THREE.Group();
  const R = 0.134;
  const paint = (hex: string) => {
    const m = new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    mats.add(m);
    return m;
  };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    geos.add(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(0.95, 1, 1.1);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  add(new THREE.SphereGeometry(R, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.78), paint(DEFAULT_LOOK.paint));
  add(new THREE.SphereGeometry(R * 1.004, 8, 24, Math.PI * 0.5 - 0.09, 0.18, 0, Math.PI * 0.62), paint("#f2f2ee"));
  add(new THREE.SphereGeometry(R * 1.003, 32, 6, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.16), paint("#141518"));
  const visorMat = new THREE.MeshPhysicalMaterial({ color: VISOR, metalness: 0.9, roughness: 0.06, clearcoat: 1 });
  mats.add(visorMat);
  // the visor: a window towards the front; three's sphere faces +z at phi = pi/2, and the car's front is -z
  const visor = add(new THREE.SphereGeometry(R * 1.008, 24, 10, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.36, Math.PI * 0.19), visorMat);
  visor.rotation.y = Math.PI;
  const collarMat = new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.8 });
  mats.add(collarMat);
  const collarGeo = new THREE.TorusGeometry(0.105, 0.03, 10, 28, Math.PI * 1.4);
  geos.add(collarGeo);
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.rotation.set(Math.PI / 2, 0, Math.PI * 0.8 + Math.PI);
  collar.position.y = -0.11;
  g.add(collar);
  return g;
}

/** (the shell is the first thing in the helmet, the visor the fourth) */
function paintHelmet(helmet: THREE.Group, shell: string, visor = VISOR) {
  for (const [i, c] of [[0, shell], [3, visor]] as const) ((helmet.children[i] as THREE.Mesh).material as THREE.MeshPhysicalMaterial).color.set(c);
}

/**
 * A race number as a decal: bold italic figures in white with a dark edge on a dark car... and dark with a white edge
 * on a pale one, so it reads on any paint.
 */
/** whether a paint is pale enough to carry a dark number (a white one otherwise) */
const inkOf = (paint: THREE.Color) => paint.r * 0.3 + paint.g * 0.59 + paint.b * 0.11 > 0.3;

/**
 * The sidewall's lettering as a mask: LAPDLE twice round the tyre (u along the circumference, v from the inner edge of
 * the lettering ring to the outer), the tops of the letters outwards, as a tyre maker's name.
 */
function sidewallLabel(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.font = "italic 900 104px Archivo, 'Arial Black', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const x of [512, 1536]) g.fillText("LAPDLE", x, 68, 560);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function numberTexture(n: number, paint: THREE.Color, style: Garage["numberStyle"]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const pale = inkOf(paint);
  const [ink, edge] = pale ? ["#101114", "#ffffff"] : ["#ffffff", "#101114"];
  // the white disc the numbers stood on until the 1980s
  const disc = style === "roundel";
  if (disc) {
    g.fillStyle = "#f4f4f0";
    g.beginPath();
    g.arc(128, 128, 120, 0, 2 * Math.PI);
    g.fill();
  }
  g.font = disc ? "800 150px Archivo, 'Arial Black', Arial, sans-serif" : "italic 900 190px Archivo, 'Arial Black', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = style === "outline" ? 14 : 16;
  g.strokeStyle = style === "outline" ? ink : edge;
  g.fillStyle = disc ? "#101114" : ink;
  if (!disc) g.strokeText(String(n), 128, 136);
  if (style !== "outline") g.fillText(String(n), 128, disc ? 137 : 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

