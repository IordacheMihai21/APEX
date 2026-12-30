import * as THREE from "three";
import { BlendFunction, Effect, EffectAttribute } from "postprocessing";

/**
 * Sunlight made visible by the haze it crosses: along each pixel's line of sight, up to 180 m, points are looked up in
 * the whole circuit's shadow map (lapLight.ts); the lit ones scatter a little light to the eye, most when looking
 * towards the sun. Between trees and stands it falls in shafts.
 */
const AIR = /* glsl */ `
uniform highp sampler2DShadow uShade;
uniform mat4 uShadeAt;
uniform mat4 uInvViewProj;
uniform vec3 uEye;
uniform vec3 uSun;
uniform vec3 uTint;
uniform float uStrength;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  outputColor = vec4(0.0);
  vec4 w = uInvViewProj * vec4(vec3(uv, min(depth, 0.999999)) * 2.0 - 1.0, 1.0);
  vec3 look = w.xyz / w.w - uEye;
  float far = length(look);
  look /= far;
  float toSun = max(dot(look, uSun), 0.0);
  float glow = 0.1 * toSun + 0.55 * pow(toSun, 5.0) + 0.5 * pow(toSun, 28.0);
  if (uStrength * glow < 0.004) return;
  far = min(far, 180.0);
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  const int STEPS = 14;
  float lit = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec4 c = uShadeAt * vec4(uEye + look * far * (float(i) + start) / float(STEPS), 1.0);
    vec3 s = c.xyz / c.w;
    bool on = s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0 && s.z < 1.0;
    lit += on ? texture(uShade, vec3(s.xy, s.z - 0.0005)) : 1.0;
  }
  outputColor = vec4(uTint * uStrength * glow * lit / float(STEPS) * (1.0 - exp(-far * 0.011)), 1.0);
}`;

export class SunAirEffect extends Effect {
  constructor() {
    super("SunAirEffect", AIR, {
      blendFunction: BlendFunction.ADD,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ["uShade", new THREE.Uniform(null)],
        ["uShadeAt", new THREE.Uniform(new THREE.Matrix4())],
        ["uInvViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["uEye", new THREE.Uniform(new THREE.Vector3())],
        ["uSun", new THREE.Uniform(new THREE.Vector3())],
        ["uTint", new THREE.Uniform(new THREE.Color())],
        ["uStrength", new THREE.Uniform(0)],
      ]),
    });
  }
  /** `shadow`: the circuit's own map, drawn; `strength` 0 leaves the air clear */
  place(camera: THREE.Camera, shadow: THREE.DirectionalLightShadow, sunDir: THREE.Vector3, tint: THREE.Color, strength: number) {
    const u = this.uniforms;
    const map = shadow.map?.depthTexture ?? null;
    u.get("uShade")!.value = map;
    u.get("uShadeAt")!.value.copy(shadow.matrix);
    u.get("uInvViewProj")!.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    u.get("uEye")!.value.setFromMatrixPosition(camera.matrixWorld);
    u.get("uSun")!.value.copy(sunDir);
    u.get("uTint")!.value.copy(tint);
    u.get("uStrength")!.value = map ? strength : 0;
  }
}

/** The film stock, after the tone mapping: shadows lean to blue and highlights to gold (`tone`), and a fine moving grain. */
const FILM = /* glsl */ `
uniform float uTone;
uniform float uGrain;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(1.0), mix(vec3(0.955, 0.997, 1.05), vec3(1.035, 1.0, 0.93), smoothstep(0.015, 0.42, l)), uTone);
  vec3 q = fract(vec3(gl_FragCoord.xyx) * 0.1031 + fract(time * 7.13));
  q += dot(q, q.yzx + 33.33);
  c *= 1.0 + (fract((q.x + q.y) * q.z) - 0.5) * uGrain;
  outputColor = vec4(c, inputColor.a);
}`;
export class FilmEffect extends Effect {
  constructor(tone: number, grain: number) {
    super("FilmEffect", FILM, { uniforms: new Map([["uTone", new THREE.Uniform(tone)], ["uGrain", new THREE.Uniform(grain)]]) });
  }
}
