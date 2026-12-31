/**
 * Fireworks as a camera sees them, in plain WebGL: every spark starts white hot, is slowed by the air, cools to its
 * colour and falls, leaving glitter behind. The bursts light the smoke and the snow. All motion is worked out in the
 * shader from the time, so nothing is uploaded after the start.
 */
type Kind = "willow" | "peony" | "chrysanthemum";
export interface Shell {
  /** seconds from the start to the burst: never more than three in any second (WCAG 2.3.1) */
  at: number;
  /** where it opens, in CSS pixels */
  x: number;
  y: number;
  r: number;
  kind: Kind;
  colour: [number, number, number];
}
export const RISE = 0.9;
const GOLD: Shell["colour"] = [1, 0.62, 0.24];
const SILVER: Shell["colour"] = [0.86, 0.92, 1];
const RED: Shell["colour"] = [1, 0.2, 0.12];
const ICE: Shell["colour"] = [0.35, 0.62, 1];

/** [burst time, x across the sky, y down it, size, kind, colour] */
type Cue = [number, number, number, number, Kind, Shell["colour"]];
const MIDNIGHT: Cue[] = [
  [1.1, 0.68, 0.36, 1.15, "willow", GOLD],
  [1.95, 0.4, 0.44, 0.75, "peony", RED],
  [2.5, 0.87, 0.3, 0.8, "chrysanthemum", SILVER],
  [3.2, 0.56, 0.24, 0.7, "peony", ICE],
  [3.75, 0.24, 0.38, 0.95, "chrysanthemum", GOLD],
  [4.45, 0.78, 0.48, 0.8, "peony", RED],
  [5.05, 0.42, 0.3, 1.1, "willow", GOLD],
  [5.4, 0.7, 0.26, 1.25, "willow", GOLD],
];
const VISIT: Cue[] = [
  // to the right, over the circuit's map: the left is for reading
  [0.95, 0.72, 0.38, 0.95, "willow", GOLD],
  [1.75, 0.9, 0.5, 0.65, "peony", RED],
  [2.5, 0.64, 0.42, 0.65, "chrysanthemum", SILVER],
  [3.1, 0.82, 0.34, 1, "willow", GOLD],
];
const LIFE: Record<Kind, number> = { willow: 3.1, chrysanthemum: 2.2, peony: 1.7 };
const HORIZON = 0.66;

/** The programme laid out in the part of the sky the page leaves open. */
export function programme(midnight: boolean, sky: { left: number; right: number; top: number }, h: number): Shell[] {
  const bottom = h * HORIZON;
  const w = sky.right - sky.left;
  const r = Math.min(w * 0.36, (bottom - sky.top) * 0.52);
  return (midnight ? MIDNIGHT : VISIT).map(([at, x, y, s, kind, colour]) => ({ at, x: sky.left + w * x, y: sky.top + (bottom - sky.top) * y, r: r * s, kind, colour }));
}

const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`;

const SPARK_VS = `
precision highp float;
attribute vec4 a_o; // origin x, y, burst time, radius
attribute vec4 a_d; // direction x, y, z (its length is the throw), seed
attribute vec4 a_c; // colour, life
attribute vec4 a_m; // seconds behind the head, trail length, kind (0 burst, 1 rising), drag
uniform vec2 u_size; uniform float u_t; uniform float u_dpr; uniform float u_ground;
varying vec3 v_c; varying float v_head;
${NOISE}
void main(){
  float b = u_t - a_o.z, q = b - a_m.x, seed = a_d.w, back = a_m.x / max(a_m.y, 0.001);
  vec2 p; vec3 c; float size, a;
  if (a_m.z > 0.5) {
    float s = clamp(1.0 + q / ${RISE.toFixed(2)}, 0.0, 1.0), e = 1.0 - (1.0 - s) * (1.0 - s);
    p = vec2(a_o.x + sin(s * 9.0 + seed) * 1.6 + (seed - 3.0) * back * 1.2, mix(u_ground, a_o.y, e) + back * back * 14.0);
    a = step(-${RISE.toFixed(2)}, q) * step(b, 0.0) * pow(1.0 - back, 2.2) * 0.55 * smoothstep(0.0, -0.18, b);
    c = vec3(1.0, 0.72, 0.4); size = 1.7 - back;
  } else {
    float k = a_m.w, slow = (1.0 - exp(-k * max(q, 0.0)));
    float life = a_c.w * (0.72 + 0.28 * hash(vec2(seed, 1.7))), l = b / life;
    vec3 d = a_d.xyz * a_o.w * slow;
    float fall = a_o.w * 0.34 * (q - slow / k);
    p = a_o.xy + d.xy * (1.0 + d.z / a_o.w * 0.12) + vec2(sin(seed * 9.0 + q * 2.0) * q * 1.6 + q * 5.0, fall);
    // embers drift off the line they were thrown on, and the first instant leaves almost none
    vec2 stray = vec2(hash(vec2(seed, a_m.x)), hash(vec2(a_m.x, seed))) - 0.5;
    p += stray * (1.5 + 7.0 * back) * step(0.001, a_m.x);
    float cool = smoothstep(0.02, 0.42, q);
    c = mix(vec3(1.0, 0.94, 0.84) * 1.5, a_c.rgb, cool);
    c = mix(c, vec3(1.0, 0.33, 0.08) * 0.8, smoothstep(0.55, 1.0, l) * step(a_c.b, 0.3));
    float twinkle = hash(vec2(seed, floor(u_t * 24.0 + seed * 7.0) + a_m.x * 31.0));
    float glitter = mix(1.0, twinkle * twinkle * 1.9, smoothstep(0.25, 0.8, l + back * 0.5));
    a = step(0.0, q) * (1.0 - smoothstep(0.5, 1.0, l)) * pow(1.0 - back, 1.7) * glitter;
    a *= a_m.x == 0.0 ? 2.1 : (0.25 + 1.2 * hash(stray + seed)) * smoothstep(0.02, 0.24, q);
    size = (a_m.x == 0.0 ? 2.5 : 1.35 - 0.5 * back) * (1.0 + 0.25 * a_d.z);
  }
  // each point carries its own bloom, so the quad is wider than the spark
  gl_PointSize = a > 0.004 ? size * (a_m.x == 0.0 && a_m.z < 0.5 ? 9.0 : 4.0) * u_dpr : 0.0;
  v_head = a_m.x == 0.0 && a_m.z < 0.5 ? 1.0 : 0.0;
  v_c = c * a;
  gl_Position = a > 0.004 ? vec4(p.x / u_size.x * 2.0 - 1.0, 1.0 - p.y / u_size.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;
const SPARK_FS = `
precision mediump float; varying vec3 v_c; varying float v_head;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float g = exp(-d * d * mix(20.0, 95.0, v_head)) * 1.5 + exp(-d * d * 5.0) * mix(0.16, 0.13, v_head) * (1.0 - d);
  vec3 c = v_c * max(g, 0.0);
  gl_FragColor = vec4(c, min(max(c.r, max(c.g, c.b)), 1.0) * 0.6);
}`;

// the light around the bursts: in the haze, in the drifting smoke and on the snow
const AIR_VS = `attribute vec2 a_p; void main(){ gl_Position = vec4(a_p, 0.0, 1.0); }`;
const airFs = (n: number) => `
precision highp float;
uniform vec2 u_size; uniform float u_t; uniform float u_dpr; uniform float u_ground;
uniform vec4 u_o[${n}]; uniform vec3 u_c[${n}];
${NOISE}
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.15 + noise(p * 8.7) * 0.07; }
void main(){
  vec2 p = vec2(gl_FragCoord.x, u_size.y * u_dpr - gl_FragCoord.y) / u_dpr;
  float puff = smoothstep(0.34, 0.8, fbm(p * 0.011 + vec2(-u_t * 0.09, u_t * 0.03)));
  float snow = smoothstep(u_ground - 10.0, u_ground + 70.0, p.y);
  vec3 c = vec3(0.0);
  for (int i = 0; i < ${n}; i++) {
    float b = u_t - u_o[i].z, r = u_o[i].w;
    if (b < 0.0) continue;
    float light = smoothstep(0.0, 0.16, b) * exp(-1.5 * b);
    vec2 d = (p - u_o[i].xy) / r;
    c += u_c[i] * light * 0.3 * exp(-dot(d, d) * 0.9) * (1.0 - snow * 0.6);
    vec2 s = (p - u_o[i].xy - vec2(b * 9.0, b * 5.0)) / (r * (0.62 + 0.16 * b));
    c += mix(u_c[i], vec3(0.7), 0.45) * exp(-dot(s, s) * 1.6) * puff * smoothstep(0.1, 0.8, b) * (0.1 + 0.5 * light) * exp(-0.35 * b) * (1.0 - snow);
    vec2 g = (p - vec2(u_o[i].x, u_ground + 60.0)) / vec2(r * 2.1, r * 0.75);
    c += u_c[i] * light * 0.34 * exp(-dot(g, g)) * snow;
  }
  // a grain's worth of noise, so the soft light doesn't band
  c += (hash(p + fract(u_t)) - 0.5) / 255.0 * step(0.002, c.r + c.g + c.b);
  gl_FragColor = vec4(max(c, 0.0), max(c.r, max(c.g, c.b)) * 0.5);
}`;

const COUNT: Record<Kind, number> = { willow: 230, chrysanthemum: 210, peony: 190 };
/** how long a spark's glitter hangs behind it, in seconds, and how many grains draw it */
const TRAIL: Record<Kind, [number, number]> = { willow: [1.35, 60], chrysanthemum: [0.6, 38], peony: [0.12, 8] };

function sparks(shells: Shell[]): Float32Array {
  const out: number[] = [];
  for (const s of shells) {
    for (let j = 0; j < 44; j++) out.push(s.x, s.y, s.at, s.r, 0, 0, 0, Math.random() * 6, 0, 0, 0, 1, (j / 44) * 0.42, 0.42, 1, 1);
    const [trail, grains] = TRAIL[s.kind];
    const drag = s.kind === "willow" ? 2.3 : 3.2;
    for (let i = 0; i < COUNT[s.kind]; i++) {
      // even over a ball, then roughed up: a real shell is never a perfect one
      const z = 1 - (2 * (i + 0.5)) / COUNT[s.kind];
      const a = i * 2.39996 + Math.random() * 0.5;
      const ring = Math.sqrt(1 - z * z);
      // the peony's white heart
      const heart = s.kind === "peony" && i % 5 === 0;
      const v = (heart ? 0.38 : 1) * (0.86 + Math.random() * 0.2);
      const c = heart ? SILVER : s.colour;
      const seed = Math.random() * 6;
      for (let j = 0; j < grains; j++) {
        const back = j ? ((j + Math.random() * 0.8) / grains) * trail : 0;
        out.push(s.x, s.y, s.at, s.r, Math.cos(a) * ring * v, Math.sin(a) * ring * v, z * v, seed, ...c, LIFE[s.kind], Math.min(back, trail), trail, 0, drag);
      }
    }
  }
  return new Float32Array(out);
}

/** Plays the shells on the canvas; returns the stop. Does nothing without WebGL. */
export function playFireworks(canvas: HTMLCanvasElement, shells: Shell[]): () => void {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return () => {};
  const dpr = Math.min(devicePixelRatio || 1, 1.75);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);

  const program = (vs: string, fs: string) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("fireworks:", gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    gl.useProgram(p);
    gl.uniform2f(gl.getUniformLocation(p, "u_size"), w, h);
    gl.uniform1f(gl.getUniformLocation(p, "u_dpr"), dpr);
    gl.uniform1f(gl.getUniformLocation(p, "u_ground"), h * HORIZON);
    return { p, t: gl.getUniformLocation(p, "u_t") };
  };
  const air = program(AIR_VS, airFs(shells.length));
  gl.uniform4fv(gl.getUniformLocation(air.p, "u_o"), shells.flatMap((s) => [s.x, s.y, s.at, s.r]));
  gl.uniform3fv(gl.getUniformLocation(air.p, "u_c"), shells.flatMap((s) => s.colour));
  const spark = program(SPARK_VS, SPARK_FS);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const data = sparks(shells);
  const points = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const quadAt = gl.getAttribLocation(air.p, "a_p");
  const at = ["a_o", "a_d", "a_c", "a_m"].map((n) => gl.getAttribLocation(spark.p, n));

  const start = performance.now();
  let raf = 0;
  const draw = (now: number) => {
    const t = Math.max(0, now - start) / 1000;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(air.p);
    gl.uniform1f(air.t, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(quadAt);
    gl.vertexAttribPointer(quadAt, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(quadAt);
    gl.useProgram(spark.p);
    gl.uniform1f(spark.t, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    at.forEach((a, i) => {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 64, i * 16);
    });
    gl.drawArrays(gl.POINTS, 0, data.length / 16);
    at.forEach((a) => gl.disableVertexAttribArray(a));
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
