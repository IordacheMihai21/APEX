import * as THREE from "three";
import type { CarModel, CarParts } from "./garage";

/**
 * The wings the garage can fit instead of the 2026 car's own (game3d/carF1.ts hides those): our own geometry, drawn
 * from the shapes of F1 wings of each era, with no team's design copied. In the car's frame: metres, nose along -z, x
 * across, the ground at y = 0, the front axle at z -1.70 and the rear at +1.70.
 *
 * Front: "1980s", one broad plane low across the nose with a trim flap; "2010s", the many-slotted wing with a cascade
 * over each end; "1990s", a straight main plane and one flap between tall flat endplates; "2000s", the main plane dipped under
 * the nose (the "spoon") and two flaps stacked steeper outboard.
 * Rear: "1980s", the deep box of the turbo cars; "spoon", the wing of 2017 to 2021, dipped in the middle and leaning back;
 * "high", the steep three-element stack of a Monaco car with a beam wing under it and big endplates; "low", the
 * thin, almost flat plane of a Monza car.
 */

/** a station across the span: the element's leading edge at (x, y, z), its chord, its angle (rad, trailing edge up) */
interface Station {
  x: number;
  y: number;
  z: number;
  chord: number;
  aoa: number;
}

type Point = [number, number];
type Detail = "full" | "lite";
type Section = (x: number) => Station;
const { smoothstep, lerp } = THREE.MathUtils;

export interface Built {
  group: THREE.Group;
  geos: THREE.BufferGeometry[];
}

/** one indexed drawing per material, even when the hardware wears the same paint as the endplates */
class Drawing {
  pos: number[] = [];
  idx: number[] = [];
  seams: number[] = [];

  point(x: number, y: number, z: number) {
    return this.pos.push(x, y, z) / 3 - 1;
  }

  quad(first: number, second: number, third: number, fourth: number) {
    this.idx.push(first, second, third, third, fourth, first);
  }

  /** join two successive sections, in the order along the span and then round the section */
  strip(first: number, next: number, count: number, closed = true) {
    for (let at = 0; at < count - (closed ? 0 : 1); at++) {
      const end = (at + 1) % count;
      this.quad(first + at, next + at, next + end, first + end);
    }
  }

  mirror() {
    const offset = this.pos.length / 3;
    for (let at = 0; at < offset * 3; at += 3) this.point(-this.pos[at], this.pos[at + 1], this.pos[at + 2]);
    const length = this.idx.length;
    for (let at = 0; at < length; at += 3) this.idx.push(offset + this.idx[at], offset + this.idx[at + 2], offset + this.idx[at + 1]);
    this.seams.push(...this.seams.map(vertex => vertex + offset));
  }

  geometry() {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(this.pos);
    const normals = new Float32Array(positions.length);
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geo.setIndex(this.idx);
    // accumulate the area normals directly in the final buffers, flattening the join across the centreline
    for (let at = 0; at < this.idx.length; at += 3) {
      const first = 3 * this.idx[at], second = 3 * this.idx[at + 1], third = 3 * this.idx[at + 2];
      const ax = positions[second] - positions[first], bx = positions[third] - positions[first];
      const ay = positions[second + 1] - positions[first + 1], by = positions[third + 1] - positions[first + 1];
      const az = positions[second + 2] - positions[first + 2], bz = positions[third + 2] - positions[first + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      for (let corner = at; corner < at + 3; corner++) {
        const vertex = 3 * this.idx[corner];
        normals[vertex] += nx;
        normals[vertex + 1] += ny;
        normals[vertex + 2] += nz;
      }
    }
    for (const vertex of this.seams) normals[vertex * 3] = 0;
    for (let at = 0; at < normals.length; at += 3) {
      const nx = normals[at], ny = normals[at + 1], nz = normals[at + 2];
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[at] = nx / length;
      normals[at + 1] = ny / length;
      normals[at + 2] = nz / length;
    }
    return geo;
  }
}

class Part {
  drawings = new Map<THREE.Material, Drawing>();

  draw(material: THREE.Material) {
    if (!this.drawings.has(material)) this.drawings.set(material, new Drawing());
    return this.drawings.get(material)!;
  }

  mirror() {
    for (const drawing of this.drawings.values()) drawing.mirror();
  }

  build(): Built {
    const group = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [];
    for (const [material, drawing] of this.drawings) {
      if (!drawing.idx.length) continue;
      const geo = drawing.geometry();
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      geos.push(geo);
    }
    return { group, geos };
  }
}

/** about the leading edge: the trailing edge (+z, towards the back) rises with the angle */
function along(station: Station, fraction: number, height = 0): Point {
  const cosine = Math.cos(station.aoa), sine = Math.sin(station.aoa);
  const distance = fraction * station.chord;
  return [station.z + distance * cosine - height * sine, station.y + distance * sine + height * cosine];
}

/** an inverted, cambered aerofoil; for an upright, turn the span up and the thickness across the car */
function foil(draw: Drawing, stations: Station[], steps: number, thick = 0.12, camber = 0.05, half = false, upright = false) {
  const width = 2 * steps + 1;
  const start = draw.pos.length / 3;
  for (const station of stations) {
    for (let at = -steps; at <= steps; at++) {
      const fraction = (1 - Math.cos(Math.PI * at / steps)) / 2;
      // leave 2.4 mm of material at the back instead of closing the NACA section to a knife edge
      const depth = 5 * thick * station.chord * (0.2969 * Math.sqrt(fraction) - 0.126 * fraction - 0.3516 * fraction ** 2 + 0.2843 * fraction ** 3 - 0.1036 * fraction ** 4) + 0.0012 * fraction ** 2;
      const height = -4 * camber * station.chord * fraction * (1 - fraction) - Math.sign(at) * depth;
      if (upright) draw.point(station.y - height, station.x + fraction * station.chord * Math.sin(station.aoa), station.z + fraction * station.chord * Math.cos(station.aoa));
      else {
        const [z, y] = along(station, fraction, height);
        draw.point(station.x, y, z);
      }
    }
  }
  const copy = (index: number) => draw.point(draw.pos[3 * index], draw.pos[3 * index + 1], draw.pos[3 * index + 2]);
  const tail = draw.pos.length / 3;
  for (let span = 0; span < stations.length; span++) {
    const base = start + span * width;
    copy(base + width - 1);
    copy(base);
    if (span > 0) {
      draw.strip(base - width, base, width, false);
      draw.strip(tail + span * 2 - 2, tail + span * 2, 2, false);
    } else if (half) {
      for (let at = 0; at < width; at++) draw.seams.push(base + at);
      draw.seams.push(tail, tail + 1);
    }
  }
  // a row of short ribs closes each tip, even if the camber would put a fan outside the skin
  for (const span of [0, stations.length - 1]) {
    const base = start + span * width;
    if ((span === 0 && !half) || span === stations.length - 1) {
      const tip = draw.pos.length / 3;
      for (let at = 0; at < width; at++) copy(base + (span ? width - 1 - at : at));
      for (let at = 0; at < steps; at++) {
        const upper = tip + at, lower = tip + width - 1 - at;
        draw.idx.push(upper, upper + 1, lower);
        if (at + 1 < steps) draw.idx.push(lower, upper + 1, lower - 1);
      }
    }
  }
}

/** a wing element lofted through the stations (across the span, in order of x), closed at both tips */
export function wingElement(stations: Station[], thick = 0.12, camber = 0.05): THREE.BufferGeometry {
  const draw = new Drawing();
  foil(draw, stations, 22, thick, camber);
  return draw.geometry();
}

/** take a little off each corner, limited by the shorter of the adjoining edges */
export function rounded(outline: Point[], radius: number, steps: number): Point[] {
  return outline.flatMap(([z, y], at) => {
    const [za, ya] = outline[(at + outline.length - 1) % outline.length];
    const [zb, yb] = outline[(at + 1) % outline.length];
    if (Math.abs((za - z) * (yb - y) - (zb - z) * (ya - y)) < 1e-10) return [];
    const before = Math.min(0.35, radius / Math.hypot(za - z, ya - y));
    const after = Math.min(0.35, radius / Math.hypot(zb - z, yb - y));
    return Array.from({ length: steps + 1 }, (_, step): Point => {
      const fraction = step / steps;
      const from = (1 - fraction) ** 2 * before, to = fraction ** 2 * after;
      return [z + (za - z) * from + (zb - z) * to, y + (ya - y) * from + (yb - y) * to];
    });
  });
}

/** the faces stop short of the rim, including round the inside of each louvre */
function panel(draw: Drawing, x: number, outline: Point[], thickness = 0.012, holes: Point[][] = [], bevel = 0.002, root?: (z: number, y: number) => number) {
  const loops = [outline, ...holes].map((points, index) => {
    const loop = points.map(([z, y]) => new THREE.Vector2(z, y));
    if (THREE.ShapeUtils.isClockWise(loop) !== (index > 0)) loop.reverse();
    return loop;
  });
  const faces = loops.map(loop => loop.map((point, at) => {
    const before = point.clone().sub(loop[(at + loop.length - 1) % loop.length]).normalize();
    const after = loop[(at + 1) % loop.length].clone().sub(point).normalize();
    const distance = bevel / Math.max(0.3, 1 + before.dot(after));
    return new THREE.Vector2(point.x - distance * (before.y + after.y), point.y + distance * (before.x + after.x));
  }));
  const triangles = THREE.ShapeUtils.triangulateShape(faces[0], faces.slice(1));
  const edge = (point: THREE.Vector2, sign: number, inset = 0) =>
    draw.point(x + sign * (thickness / 2 + (root?.(point.x, point.y) ?? 0) - inset), point.y, point.x);
  for (const sign of [-1, 1]) {
    const base = draw.pos.length / 3;
    for (const loop of faces) for (const point of loop) edge(point, sign);
    for (const [first, second, third] of triangles) {
      if (sign < 0) draw.idx.push(base + first, base + second, base + third);
      else draw.idx.push(base + first, base + third, base + second);
    }
  }
  loops.forEach((loop, index) => {
    for (let at = 0; at < loop.length; at++) {
      const next = (at + 1) % loop.length;
      const base = draw.pos.length / 3;
      for (const vertex of [at, next]) {
        edge(faces[index][vertex], -1);
        edge(loop[vertex], -1, bevel);
        edge(loop[vertex], 1, bevel);
        edge(faces[index][vertex], 1);
      }
      for (let step = base; step < base + 3; step++) draw.quad(step, step + 1, step + 5, step + 4);
    }
  });
}

/** an endplate at x, its outline as (z, y) points, `t` thick */
export function plate(x: number, outline: Point[], t = 0.012): THREE.BufferGeometry {
  const draw = new Drawing();
  panel(draw, x, outline, t, [], Math.min(0.002, t / 4));
  return draw.geometry();
}

/** a turned part, section given as (distance along the shaft, radius), with separate normals on the ends */
function turned(draw: Drawing, origin: THREE.Vector3, axis: THREE.Vector3, profile: Point[], count: number) {
  const across = new THREE.Vector3(0, 0, 1).cross(axis).normalize();
  const up = across.clone().cross(axis);
  const vertex = (distance: number, radius: number, step: number) => {
    const angle = 2 * Math.PI * step / count;
    const cosine = radius * Math.cos(angle), sine = radius * Math.sin(angle);
    return draw.point(origin.x + distance * axis.x + cosine * across.x + sine * up.x,
      origin.y + distance * axis.y + cosine * across.y + sine * up.y, origin.z + distance * axis.z + cosine * across.z + sine * up.z);
  };
  for (let at = 0; at < profile.length; at++) {
    const base = draw.pos.length / 3;
    for (let step = 0; step < count; step++) vertex(...profile[at], step);
    if (at) draw.strip(base - count, base, count);
  }
  for (const end of [0, profile.length - 1]) {
    const base = draw.pos.length / 3;
    for (let step = 0; step < count; step++) vertex(...profile[end], end ? -step : step);
    for (let step = 1; step < count - 1; step++) draw.idx.push(base, base + step, base + step + 1);
  }
}

function bolt(draw: Drawing, x: number, y: number, z: number, lite: boolean, vertical = false, radius = 0.007) {
  const profile: Point[] = lite ? [[-0.001, radius], [0.002, radius * 0.8]] :
    [[-0.001, radius], [0.001, radius], [0.0024, radius * 0.78], [0.0024, radius * 0.4], [0.0007, radius * 0.36]];
  turned(draw, new THREE.Vector3(x, y, z), new THREE.Vector3(+!vertical, +vertical, 0), profile, lite ? 6 : 8);
}

/** the upright's sections are (height, leading edge, chord, offset across the car) */
function post(draw: Drawing, sections: [number, number, number, number][], lite: boolean, thick = 0.18) {
  foil(draw, sections.map(([height, z, chord, offset]) => ({ x: height, y: offset, z, chord, aoa: 0 })), lite ? 5 : 13, thick, 0, false, true);
}

function station(y: number, z: number, chord: number, aoa: number): Section {
  return x => ({ x, y, z, chord, aoa });
}

function span(section: Section, from: number, to: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, step) => section(lerp(from, to, step / steps)));
}

/** a short angle folded up off the pressure side of the trailing edge */
function gurney(draw: Drawing, stations: Station[], height: number) {
  const profile = [[0, 0], [0, height], [0.002, height], [0.002, 0]];
  const corner = (section: Station, at: number) => {
    const [back, up] = profile[at % 4];
    const [z, y] = along(section, 1 - back / section.chord, up);
    return draw.point(section.x, y, z);
  };
  for (let at = 0; at < stations.length; at++) {
    const section = stations[at];
    for (let face = 0; face < 4; face++) {
      const start = corner(section, face);
      corner(section, face + 1);
      if (at) draw.strip(start - 8, start, 2, false);
    }
  }
  const first = stations[0], last = stations[stations.length - 1];
  if (first.x !== 0) draw.quad(corner(first, 0), corner(first, 1), corner(first, 2), corner(first, 3));
  draw.quad(corner(last, 3), corner(last, 2), corner(last, 1), corner(last, 0));
}

/** the spacer bridges just the overlap; a threaded link and a pivot on the inboard one set the flap */
function link(draw: Drawing, main: Station, flap: Station, lite: boolean, adjust: boolean) {
  const [za, ya] = along(main, 0.84, -0.02 * main.chord);
  const [zb, yb] = along(flap, 0.22, -0.02 * flap.chord);
  const x = flap.x;
  if (!adjust) {
    panel(draw, x, [[za - 0.011, ya - 0.002], [za + 0.009, ya], [zb + 0.009, yb + 0.002], [zb - 0.007, yb]], 0.005, [], 0.0007);
    return;
  }
  const axis = new THREE.Vector3(0, yb - ya, zb - za);
  const length = axis.length();
  const shaft: Point[] = lite ? [[0, 0.005], [length, 0.005]] :
    [[0, 0.004], [length * 0.22, 0.004], [length * 0.29, 0.007], [length * 0.68, 0.007], [length * 0.76, 0.004], [length, 0.004]];
  turned(draw, new THREE.Vector3(x, ya, za), axis.normalize(), shaft, 6);
  panel(draw, x, [[zb - 0.012, yb - 0.005], [zb + 0.017, yb], [zb + 0.012, yb + 0.013], [zb - 0.006, yb + 0.012]], 0.013, [], 0.0015);
  if (!lite) {
    bolt(draw, x + 0.0065, yb + 0.006, zb + 0.002, false, false, 0.004);
    panel(draw, x, [[za - 0.014, ya - 0.004], [za + 0.013, ya], [za + 0.008, ya + 0.008], [za - 0.009, ya + 0.007]], 0.014, [], 0.001);
  }
}

function fasten(draw: Drawing, tip: Station, lite: boolean) {
  for (const fraction of lite ? [0.35] : [0.22, 0.73]) {
    const [z, y] = along(tip, fraction, -0.04 * tip.chord);
    bolt(draw, tip.x + 0.012, y, z, lite, false, tip.chord < 0.13 ? 0.005 : 0.007);
  }
}

/** a rolled skid along the endplate, narrowing towards the rear */
function skid(draw: Drawing, front: number, back: number, bottom: number, lite: boolean) {
  const start = draw.pos.length;
  panel(draw, bottom, rounded([[front, -0.723], [back - 0.09, -0.733], [back, -0.716], [back, -0.688], [front, -0.684]], 0.021, lite ? 1 : 4), 0.011, [], 0.0025);
  for (let at = start; at < draw.pos.length; at += 3) {
    const height = draw.pos[at];
    draw.pos[at] = -draw.pos[at + 1];
    draw.pos[at + 1] = height + 0.009 * (1 - smoothstep(draw.pos[at + 2], front, front + 0.09));
  }
}

export function buildFrontWing(style: Exclude<CarParts["frontWing"], "2026">, wing: THREE.Material, side: THREE.Material,
  metal: THREE.Material = side, detail: Detail = "full"): Built {
  const part = new Part();
  const planes = part.draw(wing), ends = part.draw(side), hardware = part.draw(metal);
  const lite = detail === "lite", modern = style === "2010s", dipped = style === "2000s";
  const width = 0.7;
  const curve = (x: number) => smoothstep(x, 0.2, 0.48);
  const sweep = (x: number) => smoothstep(x, 0.24, 0.72);
  let end: Point[];
  let main: Section;
  let flaps: [number, Section][];
  if (style === "1980s") {
    main = station(0.1, -2.9, 0.34, 0.09);
    flaps = [[0.16, station(0.15, -2.6, 0.13, 0.4)]];
    end = [[-2.95, 0.045], [-2.4, 0.045], [-2.4, 0.239], [-2.44, 0.25], [-2.91, 0.25], [-2.95, 0.22]];
  } else if (style === "1990s") {
    main = station(0.085, -2.88, 0.27, 0.07);
    flaps = [[0.2, station(0.125, -2.66, 0.17, 0.32)]];
    end = [[-2.93, 0.05], [-2.43, 0.05], [-2.43, 0.29], [-2.6, 0.32], [-2.93, 0.21]];
  } else if (dipped) {
    // a low centre section blending into the two raised shoulders
    main = x => ({ x, y: 0.065 + 0.055 * curve(x), z: -2.9, chord: 0.28, aoa: 0.05 + 0.08 * curve(x) });
    flaps = [
      [0.22, x => ({ x, y: 0.125 + 0.048 * curve(x), z: -2.68, chord: 0.16, aoa: 0.28 + 0.18 * sweep(x) })],
      [0.22, x => ({ x, y: 0.191 + 0.068 * sweep(x), z: -2.56, chord: 0.12, aoa: 0.5 + 0.2 * sweep(x) })],
    ];
    end = [[-2.96, 0.04], [-2.4, 0.04], [-2.4, 0.35], [-2.55, 0.37], [-2.8, 0.21], [-2.96, 0.12]];
  } else {
    // bow the stack up and twist it out, keeping the noses of successive flaps over the preceding tails
    main = x => ({ x, y: 0.075 + 0.005 * sweep(x), z: -2.94 + 0.012 * sweep(x), chord: 0.2, aoa: 0.04 + 0.047 * sweep(x) });
    const swept = (height: number, front: number, chord: number, angle: number, rise: number, back: number): Section => x => {
      const out = sweep(x);
      return { x, y: height + rise * out, z: front + back * out, chord: chord + 0.009 * out, aoa: angle + 0.096 * out };
    };
    flaps = [
      [0.24, swept(0.099, -2.774, 0.091, 0.2, 0.022, 0.031)],
      [0.24, swept(0.127, -2.698, 0.086, 0.345, 0.029, 0.041)],
      [0.26, swept(0.16, -2.621, 0.084, 0.49, 0.035, 0.045)],
      [0.29, swept(0.203, -2.553, 0.072, 0.65, 0.036, 0.046)],
    ];
    end = [[-2.97, 0.04], [-2.405, 0.04], [-2.405, 0.35], [-2.47, 0.38], [-2.62, 0.39], [-2.84, 0.28], [-2.97, 0.14]];
  }
  const curved = modern || dipped;
  const steps = lite ? (modern ? 5 : 9) : (modern ? 13 : 20);
  const stations = span(main, 0, width, curved ? (lite ? 5 : 16) : 1);
  foil(planes, stations, steps, dipped || style === "1990s" ? 0.12 : 0.1, style === "1980s" ? 0.06 : 0.05, true);
  fasten(hardware, main(width), lite);
  let previous = main;
  for (const [from, flap] of flaps) {
    const sections = span(flap, from, width, curved ? (lite ? 4 : 11) : 1);
    foil(planes, sections, steps, 0.1, modern ? 0.035 : 0.05);
    fasten(hardware, flap(width), lite);
    const last = flap === flaps[flaps.length - 1][1];
    if (last && style !== "1980s") gurney(planes, sections, modern ? 0.007 : 0.01);
    for (const x of lite ? [0.355] : [0.355, 0.568]) link(hardware, previous(x), flap(x), lite, x === 0.355 && (last || !modern));
    previous = flap;
  }
  panel(ends, 0.706, rounded(end, 0.026, lite ? 1 : 4));
  skid(ends, end[0][0] - 0.004, end[1][0] + 0.003, end[0][1] + 0.001, lite);
  if (curved) {
    const canard: Section = x => {
      const out = (x - 0.708) / 0.042;
      return { x, y: 0.107 + 0.022 * out ** 2, z: -2.812 + 0.069 * out, chord: 0.226 - 0.106 * out, aoa: 0.26 + 0.11 * out };
    };
    foil(ends, span(canard, 0.708, 0.75, lite ? 2 : 6), lite ? 4 : 11, 0.066, 0.042);
  }
  if (modern) {
    // the two short planes on the arched inboard support, clear of the flaps underneath
    const cascade = (height: number, front: number, chord: number, angle: number): Section => x => {
      const out = smoothstep(x, 0.47, width);
      return { x, y: height + 0.03 * out, z: front + 0.05 * out, chord: chord * (0.86 + 0.14 * out), aoa: angle + 0.12 * out };
    };
    const lower = cascade(0.25, -2.76, 0.12, 0.25), upper = cascade(0.295, -2.67, 0.09, 0.5);
    for (const section of [lower, upper]) {
      foil(planes, span(section, 0.47, width, lite ? 2 : 7), steps, 0.1, 0.035);
      fasten(hardware, section(width), lite);
    }
    post(ends, [[0.074, -2.838, 0.108, 0.421], [0.101, -2.81, 0.084, 0.441], [0.135, -2.79, 0.075, 0.458],
      [0.166, -2.779, 0.084, 0.468], [0.2, -2.772, 0.108, 0.473], [0.232, -2.765, 0.129, 0.474],
      [0.257, -2.754, 0.142, 0.473], [0.287, -2.727, 0.132, 0.471], [0.31, -2.69, 0.107, 0.47],
      [0.329, -2.65, 0.067, 0.47]], lite, 0.14);
    if (!lite) link(hardware, lower(0.592), upper(0.592), false, false);
    for (const x of [0.407, 0.536, 0.627]) {
      post(ends, [[0.034, -2.866, 0.155, x + 0.021], [0.079, -2.891, 0.174, x]], lite, 0.038);
    }
  }
  part.mirror();
  return part.build();
}

/** the gearbox shoe and its four recessed fasteners */
function shoe(draw: Drawing, x: number, lite: boolean) {
  const start = draw.pos.length;
  panel(draw, 0.428, rounded([[2.07, -0.035], [2.302, -0.035], [2.302, 0.035], [2.07, 0.035]], 0.016, lite ? 1 : 3), 0.016, [], 0.003);
  for (let at = start; at < draw.pos.length; at += 3) {
    const height = draw.pos[at];
    draw.pos[at] = x - draw.pos[at + 1];
    draw.pos[at + 1] = height;
  }
  for (const z of [2.092, 2.277]) for (const offset of [-0.023, 0.023]) bolt(draw, x + offset, 0.436, z, lite, true, 0.008);
}

/** wrap the single support round the leading edge, leaving the suction side clean */
function neck(draw: Drawing, lite: boolean) {
  const sections: Station[] = [
    { x: 0.43, y: 0, z: 2.081, chord: 0.21, aoa: 0 },
    { x: 0.475, y: 0, z: 2.076, chord: 0.16, aoa: 0 },
    { x: 0.57, y: 0, z: 2.024, chord: 0.104, aoa: 0 },
    { x: 0.657, y: 0, z: 1.99, chord: 0.062, aoa: 0 },
  ];
  const steps = lite ? 5 : 16;
  for (let at = 0; at <= steps; at++) {
    const angle = Math.PI * at / steps;
    sections.push({ x: 0.735 + 0.096 * Math.sin(angle), y: 0, z: 2.081 - 0.096 * Math.cos(angle), chord: 0.05, aoa: -angle });
  }
  sections.push({ x: 0.711, y: 0, z: 2.194, chord: 0.082, aoa: -Math.PI });
  foil(draw, sections, lite ? 5 : 12, 0.205, 0, false, true);
}

export function buildRearWing(style: Exclude<CarParts["rearWing"], "2026">, wing: THREE.Material, side: THREE.Material,
  metal: THREE.Material = side, detail: Detail = "full"): Built {
  const part = new Part();
  const planes = part.draw(wing), ends = part.draw(side), hardware = part.draw(metal);
  const lite = detail === "lite", spoon = style === "spoon", high = style === "high";
  const width = 0.5;
  const up = (x: number) => smoothstep(x, 0.1, 0.44);
  let end: Point[];
  let stack: [Section, number, number][];
  if (style === "1980s") {
    stack = [[station(0.76, 1.98, 0.38, 0.16), 0.11, 0.06], [station(0.868, 2.28, 0.22, 0.52), 0.1, 0.06]];
    end = [[1.9, 0.52], [2.55, 0.52], [2.55, 1.04], [1.9, 1.04]];
  } else if (spoon) {
    stack = [
      [x => ({ x, y: 0.7 + 0.075 * up(x), z: 2.06, chord: 0.3, aoa: 0.24 - 0.1 * up(x) }), 0.1, 0.05],
      [x => ({ x, y: 0.827 + 0.045 * up(x), z: 2.31, chord: 0.17, aoa: 0.62 - 0.12 * up(x) }), 0.1, 0.05],
    ];
    end = [[2, 0.42], [2.308, 0.42], [2.353, 0.604], [2.488, 0.604], [2.533, 0.697], [2.62, 0.98], [2.12, 0.98], [2.019, 0.749]];
    for (let at = 0; at < 3; at++) {
      const z = 2.36 + at * 0.048, y = 0.425 + 0.014 * at;
      panel(ends, 0.506, [[z, y], [z + 0.019, y], [z + 0.043, 0.617], [z + 0.014, 0.617]], 0.008, [], 0.0016);
    }
  } else if (high) {
    stack = [
      [station(0.7, 2.03, 0.3, 0.18), 0.12, 0.05], [station(0.786, 2.25, 0.2, 0.48), 0.11, 0.05],
      [station(0.899, 2.37, 0.14, 0.72), 0.1, 0.05],
    ];
    end = [[1.95, 0.38], [2.56, 0.38], [2.56, 1.01], [2, 1.01], [1.95, 0.9]];
    // the beam wing, low between the endplates
    const beam = station(0.44, 2.06, 0.18, 0.14);
    foil(planes, span(beam, 0, width, 1), lite ? 6 : 16, 0.12, 0.05, true);
    fasten(hardware, beam(width), lite);
  } else {
    stack = [[station(0.86, 2.1, 0.28, 0.03), 0.08, 0.03], [station(0.885, 2.35, 0.1, 0.14), 0.08, 0.03]];
    end = [[2.02, 0.64], [2.47, 0.64], [2.47, 0.95], [2.06, 0.95]];
  }
  const slots: Point[][] = [];
  if (high || spoon) {
    for (let row = 0; row < (spoon ? 4 : 5); row++) {
      const z = (spoon ? 2.131 : 2.022) - 0.011 * row;
      const y = (spoon ? 0.94 : 0.966) - 0.029 * row;
      const back = z + (spoon ? 0.147 : 0.2) - 0.009 * row;
      const slot: Point[] = [[z, y], [back, y + 0.009], [back, y + 0.019], [z, y + 0.014]];
      slots.push(lite ? slot : rounded(slot, 0.009, 2));
    }
  }
  panel(ends, 0.506, rounded(end, 0.032, lite ? 1 : 4), 0.012, slots);
  stack.forEach(([section, thick, camber], index) => {
    const stations = span(section, 0, width, spoon ? (lite ? 5 : 16) : 1);
    foil(planes, stations, lite ? 7 : 20, thick, camber, true);
    fasten(hardware, section(width), lite);
    if (index && style !== "low" && index === stack.length - 1) gurney(planes, stations, high ? 0.012 : 0.008);
    if (index) for (const x of lite ? [0.341] : [0.161, 0.377]) link(hardware, stack[index - 1][0](x), section(x), lite, x === 0.161);
  });
  if (!spoon) {
    const x = high ? 0.06 : style === "low" ? 0.05 : 0.07;
    const top = high ? 0.708 : style === "low" ? 0.856 : 0.769;
    shoe(hardware, x, lite);
    post(ends, [[0.43, 2.079, 0.215, x], [0.477, 2.103, 0.166, x], [top - 0.084, 2.139, 0.106, x],
      [top - 0.038, 2.137, 0.113, x], [top - 0.017, 2.125, 0.138, x], [top, 2.111, 0.165, x]], lite, 0.149);
  }
  part.mirror();
  if (spoon) {
    shoe(hardware, 0, lite);
    neck(ends, lite);
  }
  return part.build();
}

/**
 * Where the add-ons stand on each car, measured on the models: the engine cover's spine from behind the roll hoop to
 * ahead of the rear wing, as (z, height), and the top of the sidepods (x, height, z).
 */
const BODY: Record<CarModel, { spine: [number, number][]; pod: [number, number, number] }> = {
  "1988": { spine: [[-0.02, 0.72], [0.5, 0.69], [1, 0.58], [1.4, 0.45]], pod: [0.46, 0.45, 0.2] },
  "1992": { spine: [[0.1, 0.83], [0.5, 0.79], [1, 0.74], [1.4, 0.57]], pod: [0.46, 0.46, 0.2] },
  "2004": { spine: [[0.4, 1.15], [0.6, 1.04], [1, 0.89], [1.6, 0.66]], pod: [0.46, 0.6, 0.1] },
  "2009": { spine: [[0.4, 1.08], [0.6, 1.01], [1, 0.94], [1.6, 0.71]], pod: [0.46, 0.65, 0] },
  "2020": { spine: [[0.15, 1.13], [0.5, 1.07], [1, 0.91], [1.75, 0.92]], pod: [0.46, 0.7, -0.2] },
  "2023": { spine: [[0.25, 1.1], [0.5, 1.01], [1, 0.9], [1.6, 0.68]], pod: [0.46, 0.63, 0] },
  "2026": { spine: [[0.3, 1.05], [0.6, 0.98], [1, 0.87], [1.6, 0.66]], pod: [0.46, 0.62, -0.2] },
};

/**
 * What can be added to any of the cars. On the engine cover: "fin", the tall fin of 2008 to 2017, or "airbox", the towering
 * scoop of 1976. As extra wings: "t", the small double wing on a post ahead of the rear wing (2017), or "x", the pair
 * standing on the sidepods (1997 and 98).
 */
export function buildExtras(model: CarModel, cover: CarParts["cover"], extra: CarParts["extra"], paint: THREE.Material, wing: THREE.Material, dark: THREE.Material, metal: THREE.Material = paint, detail: Detail = "full"): Built | null {
  if (cover === "own" && extra === "none") return null;
  const { spine, pod } = BODY[model];
  const [z0, y0] = spine[0];
  const [z1, y1] = spine[spine.length - 1];
  const low = (z: number) => {
    const i = Math.max(1, spine.findIndex((p) => p[0] >= z));
    const [[za, ya], [zb, yb]] = [spine[i - 1], spine[i]];
    return THREE.MathUtils.lerp(ya, yb, THREE.MathUtils.clamp((z - za) / (zb - za), 0, 1));
  };
  const lite = detail === "lite";
  const part = new Part();
  const body = part.draw(paint), planes = part.draw(wing), hardware = part.draw(metal);
  if (extra === "x") {
    const [x, y, z] = pod;
    const top = Math.max(y + 0.36, 0.98);
    const bowed = (height: number, back: number, chord: number, aoa: number): Section => offset =>
      ({ x: offset, y: height - 0.035 * ((offset - x) / 0.17) ** 2, z: z + back, chord, aoa });
    const main = bowed(top, 0, 0.15, 0.16), flap = bowed(top + 0.039, 0.12, 0.09, 0.42);
    for (const section of [main, flap]) foil(planes, span(section, x - 0.17, x + 0.17, lite ? 4 : 8), lite ? 6 : 12, 0.11);
    const end: Point[] = [[z - 0.012, top - 0.058], [z + 0.159, top - 0.043], [z + 0.214, top - 0.017],
      [z + 0.214, top + 0.057], [z + 0.116, top + 0.041], [z - 0.012, top - 0.007]];
    for (const offset of [x - 0.175, x + 0.175]) {
      panel(body, offset, rounded(end, 0.034, lite ? 1 : 3), 0.01);
      for (const section of [main, flap]) {
        const [back, height] = along(section(offset), 0.36, -0.003);
        bolt(hardware, offset + 0.005, height, back, lite, false, 0.005);
      }
    }
    post(body, [[y - 0.045, z - 0.025, 0.177, x], [y + 0.007, z - 0.02, 0.164, x], [y + 0.036, z + 0.009, 0.112, x],
      [y + 0.076, z + 0.028, 0.077, x], [top - 0.03, z + 0.048, 0.058, x], [top + 0.006, z + 0.031, 0.085, x]], lite, 0.21);
    link(hardware, main(x), flap(x), lite, false);
    part.mirror();
  }
  if (extra === "t") {
    const z = z1 - 0.12, y = Math.max(y0 - 0.02, 0.92);
    const base = low(z);
    for (const section of [station(y, z, 0.07, 0.14), station(y - 0.055, z + 0.035, 0.06, 0.2)]) {
      foil(planes, span(section, 0, 0.27, 1), lite ? 7 : 16, 0.11, 0.05, true);
      const [back, height] = along(section(0.27), 0.41, -0.003);
      bolt(hardware, 0.28, height, back, lite, false, 0.0045);
    }
    const end: Point[] = [[z - 0.012, y - 0.01], [z + 0.024, y - 0.071], [z + 0.107, y - 0.065],
      [z + 0.099, y - 0.01], [z + 0.07, y + 0.027], [z - 0.012, y + 0.015]];
    panel(body, 0.275, rounded(end, 0.036, lite ? 1 : 5), 0.01);
    part.mirror();
    post(body, [[base - 0.052, z - 0.05, 0.157, 0], [base, z - 0.04, 0.142, 0], [base + 0.026, z - 0.008, 0.098, 0],
      [base + 0.051, z + 0.012, 0.067, 0], [y - 0.04, z + 0.029, 0.047, 0], [y, z + 0.005, 0.062, 0]], lite, 0.22);
  }
  if (cover === "fin") {
    // a broader root buried in the spine, with a notch taken out below the overhanging tail
    const end = Math.max(y0 - 0.11, 0.82);
    const outline: Point[] = [...spine.map(([z, y]): Point => [z, y - 0.04]), [z1 + 0.035, y1 + 0.012],
      [z1 - 0.016, lerp(y1, end, 0.45)], [z1 + 0.107, end - 0.027], [z1 + 0.06, end],
      [(z0 + z1) / 2, Math.max(y0 - 0.035, end + 0.05)], [z0 + 0.12, Math.max(y0, end + 0.06) + 0.005]];
    panel(body, 0, rounded(outline, 0.019, lite ? 1 : 4), 0.012, [], 0.0026,
      (z, y) => 0.006 * (1 - smoothstep(y - low(Math.min(z, z1)), -0.04, 0.09)));
  }
  if (cover === "airbox") {
    const duct = part.draw(dark);
    const count = lite ? 16 : 36;
    const front = z0 - 0.16, length = z1 - z0 + 0.1;
    const centre = y0 + 0.165;
    const power = (value: number) => Math.sign(value) * Math.abs(value) ** 0.62;
    // clockwise looking down the spine, from the back of the intake out over the bead and along the cover
    function ring(draw: Drawing, z: number, height: number, width: number, radius: number, lean: number, first = false) {
      const base = draw.pos.length / 3;
      for (let at = 0; at < count; at++) {
        const angle = -2 * Math.PI * at / count;
        const vertical = power(Math.sin(angle));
        draw.point(width * power(Math.cos(angle)), height + radius * vertical, z + lean * (1 + vertical) / 2);
      }
      if (!first) draw.strip(base - count, base, count);
      return base;
    }
    const throat = ring(duct, front + 0.31, centre - 0.083, 0.093, 0.12, 0.045, true);
    const cap = duct.point(0, centre - 0.083, front + 0.36);
    for (let at = 0; at < count; at++) duct.idx.push(cap, throat + at, throat + (at + 1) % count);
    const middle = ring(duct, front + 0.153, centre - 0.018, 0.123, 0.186, 0.089, true);
    duct.strip(throat, middle, count);
    ring(duct, front + 0.029, centre, 0.145, 0.21, 0.12);
    ring(body, front + 0.029, centre, 0.145, 0.21, 0.12, true);
    const roll = lite ? 4 : 9;
    for (let at = 0; at <= roll; at++) {
      const angle = Math.PI * at / roll;
      const inset = 0.0125 * Math.cos(angle);
      ring(body, front + 0.0125 * (1 - Math.sin(angle)), centre, 0.1575 - inset, 0.2225 - inset, 0.12);
    }
    const steps = lite ? 10 : 22;
    for (let at = 1; at <= steps; at++) {
      const fraction = at / steps, z = front + length * fraction;
      const fade = smoothstep(fraction, 0.04, 1);
      const floor = low(z) - 0.07;
      const roof = low(z) + 0.4 * (1 - fade) - 0.042 * fraction;
      ring(body, z, (floor + roof) / 2, 0.17 - 0.139 * fade, (roof - floor) / 2, 0.12 * (1 - fade));
    }
    panel(hardware, 0, [[front + 0.018, centre - 0.217], [front + 0.212, centre - 0.195],
      [front + 0.264, centre + 0.166], [front + 0.135, centre + 0.216]], 0.009, [], 0.002);
  }
  return part.build();
}
