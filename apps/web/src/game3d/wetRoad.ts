import * as THREE from "three";
import { BlendFunction, Effect, EffectAttribute } from "postprocessing";

/**
 * A wet road mirrors what stands beside it. The road's own material reflects the sky and writes how much water lies on
 * each point into the image's alpha (1 dry, towards 0 a puddle: see patchyTarmac); here, for those points only, the
 * mirrored ray is followed through the depth buffer to whatever it meets on screen (the car's lights, the barriers, the
 * stands, the trees). Where it meets nothing the sky's reflection stays.
 */
const FRAG = /* glsl */ `
uniform mat4 uViewProj;
uniform mat4 uInvViewProj;
uniform vec3 uEye;
vec3 wetWorld(vec2 p, float d) {
  vec4 w = uInvViewProj * vec4(vec3(p, min(d, 0.999999)) * 2.0 - 1.0, 1.0);
  return w.xyz / w.w;
}
float wetHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb, 1.0);
  float water = 1.0 - inputColor.a;
  if (water < 0.02 || depth >= 0.999999) return;
  vec3 at = wetWorld(uv, depth);
  vec3 look = at - uEye;
  float away = length(look);
  look /= away;
  // the film of water lies level: the road's slope is small beside the angle seen from above it
  vec3 ray = reflect(look, vec3(0.0, 1.0, 0.0));
  if (ray.y <= 0.0) return;
  float fresnel = 0.03 + 0.97 * pow(1.0 - ray.y, 5.0);
  float t = 0.0;
  float len = 0.12 + 0.006 * away;
  float before = 0.0;
  vec3 start = at + vec3(0.0, 0.04 + away * 0.0015, 0.0);
  float shake = 0.6 + 0.8 * wetHash(gl_FragCoord.xy);
  bool hit = false;
  vec2 q = uv;
  for (int i = 0; i < 30; i++) {
    before = t;
    t += len * shake;
    len *= 1.2;
    vec4 c = uViewProj * vec4(start + ray * t, 1.0);
    if (c.w <= 0.0) break;
    q = c.xy / c.w * 0.5 + 0.5;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) break;
    float d = readDepth(q);
    if (d >= 0.999999) continue;
    float behind = distance(start + ray * t, uEye) - distance(wetWorld(q, d), uEye);
    if (behind > 0.0 && behind < 0.4 + 1.6 * (t - before)) {
      hit = true;
      break;
    }
  }
  if (!hit) return;
  float a = before;
  float b = t;
  for (int i = 0; i < 5; i++) {
    float m = (a + b) * 0.5;
    vec4 c = uViewProj * vec4(start + ray * m, 1.0);
    vec2 p = c.xy / c.w * 0.5 + 0.5;
    if (distance(start + ray * m, uEye) > distance(wetWorld(p, readDepth(p)), uEye)) { b = m; q = p; } else a = m;
  }
  // the rain keeps the water moving: reflections smear up and down, more the further off the thing is, less in a puddle
  float smear = (0.004 + 0.012 * min(1.0, t / 25.0)) * (1.25 - water);
  vec3 seen = vec3(0.0);
  for (int i = -2; i <= 2; i++) seen += min(texture2D(inputBuffer, clamp(q + vec2((wetHash(gl_FragCoord.yx + float(i) * 7.0) - 0.5) * 0.9, float(i) + shake - 1.0) * smear, 0.001, 0.999)).rgb, vec3(6.0));
  seen *= 0.2;
  // fades out towards the screen's edges, past which there is nothing to mirror
  vec2 rim = smoothstep(vec2(0.0), vec2(0.08), q) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - q);
  outputColor.rgb = mix(inputColor.rgb, seen, clamp(fresnel * water * rim.x * rim.y, 0.0, 0.9));
}
`;

export class WetRoadEffect extends Effect {
  constructor(private readonly camera: THREE.Camera) {
    super("WetRoadEffect", FRAG, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ["uViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["uInvViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["uEye", new THREE.Uniform(new THREE.Vector3())],
      ]),
    });
  }

  override update(): void {
    const view = (this.uniforms.get("uViewProj") as THREE.Uniform<THREE.Matrix4>).value;
    view.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    (this.uniforms.get("uInvViewProj") as THREE.Uniform<THREE.Matrix4>).value.copy(view).invert();
    (this.uniforms.get("uEye") as THREE.Uniform<THREE.Vector3>).value.setFromMatrixPosition(this.camera.matrixWorld);
  }
}
