import * as THREE from "three";
import type { CarParts, PieceYear } from "./garage";

/**
 * The rims the garage can fit instead of a car's own, about the wheel's hub (the axle along x): our own geometry, after
 * the kinds F1 has raced, with no maker's design copied. "five": the five broad spokes of the 1970s; "mesh": the crossed
 * spokes of the 1980s and 90s; "ten": the thin forged pairs of the 2010s; "fan": the bladed cooling discs of the early
 * 1980s; "cover": the closed disc of 2009 and of 2022 on. The dated wheels go with the cars as they left the factory.
 */
export type RimStyle = Exclude<CarParts["rim"], "own" | PieceYear> | "e1988" | "e1992" | "e2004" | "e2009" | "e2020" | "e2023" | "e2026";

export interface RimGeometry {
  /** what wears the rim's colour */
  face: THREE.BufferGeometry;
  /** the barrel behind the spokes, the brake duct and the insides of the drillings */
  dark: THREE.BufferGeometry;
  /** the wheel hardware and the bell carrying the brake disc */
  steel: THREE.BufferGeometry;
  /** the centre lock */
  nut: THREE.BufferGeometry;
  /** the carbon brake disc */
  disc: THREE.BufferGeometry;
  /** stays on the upright when the rest of the wheel turns */
  caliper: THREE.BufferGeometry;
}

const tau = 2 * Math.PI;
const at = (radius: number, angle: number, depth: number) => new THREE.Vector3(-depth, radius * Math.cos(angle), radius * Math.sin(angle));

/** Draw looking in from +x. Turning the other wheel half a turn about y keeps the winding as well as the normals. */
class Part {
  positions: number[] = [];
  normals: number[] = [];
  indices: number[] = [];

  vertex(point: THREE.Vector3, normal: THREE.Vector3) {
    this.positions.push(point.x, point.y, point.z);
    this.normals.push(normal.x, normal.y, normal.z);
    return this.positions.length / 3 - 1;
  }

  quad(first: number, second: number, third: number, fourth: number) {
    this.indices.push(first, second, third, first, third, fourth);
  }

  finish(edge: number, out: number, scale: number) {
    const positions = new Float32Array(this.positions);
    const normals = new Float32Array(this.normals);
    for (let index = 0; index < positions.length; index += 3) {
      positions[index] = edge + out * positions[index] * scale;
      positions[index + 2] *= out;
      const axial = normals[index] / scale;
      const length = Math.sqrt(axial * axial + normals[index + 1] ** 2 + normals[index + 2] ** 2);
      normals[index] = out * axial / length;
      normals[index + 1] /= length;
      normals[index + 2] *= out / length;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

/** radius as a fraction of the bead radius, depth in metres from the outside, and whether to round the join */
type Profile = [number, number, boolean?][];

/** A length of a turning, or a whole one. A polygonal turning leaves flats for the spanner. */
function turn(part: Part, radius: number, profile: Profile, count: number, start = 0, sweep = tau, centre?: THREE.Vector3, flats = false) {
  const step = sweep / count;
  const corners = profile.map(([fraction, depth]) => new THREE.Vector2(fraction * radius, depth));
  const normals = corners.slice(1).map((point, index) => point.clone().sub(corners[index]).normalize());
  const ends = normals.map((normal, index) => {
    const left = index && profile[index][2] ? normal.clone().add(normals[index - 1]).normalize() : normal;
    const right = normals[index + 1] && profile[index + 1][2] ? normal.clone().add(normals[index + 1]).normalize() : normal;
    return [left, right];
  });
  const point = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const ring = (index: number, angle: number, normalAngle: number) => {
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const radialY = Math.cos(normalAngle), radialZ = Math.sin(normalAngle);
    for (let side = 0; side < 2; side++) {
      const corner = corners[index + side], normal = ends[index][side];
      point.set(-corner.y, corner.x * cosine, corner.x * sine);
      if (centre) point.add(centre);
      part.vertex(point, direction.set(normal.x, normal.y * radialY, normal.y * radialZ));
    }
  };
  for (let index = 0; index < normals.length; index++) {
    if (!flats) ring(index, start, start);
    for (let segment = 0; segment < count; segment++) {
      const angle = start + step * segment;
      if (flats) ring(index, angle, angle + step / 2);
      ring(index, angle + step, angle + (flats ? step / 2 : step));
      const base = part.positions.length / 3 - 4;
      if (corners[index + 1].x) part.indices.push(base, base + 1, base + 3);
      if (corners[index].x) part.indices.push(base, base + 3, base + 2);
    }
  }
}

/** close the two cut ends of a casting, in the planes through the axle */
function caps(part: Part, radius: number, profile: Profile, start: number, sweep: number) {
  const outline = profile.slice(0, -1).map(([fraction, depth]) => new THREE.Vector2(fraction * radius, depth));
  const triangles = THREE.ShapeUtils.triangulateShape(outline, []);
  for (const sign of [-1, 1]) {
    const angle = sign < 0 ? start : start + sweep;
    const normal = at(sign, angle + Math.PI / 2, 0);
    const base = part.positions.length / 3;
    for (const point of outline) part.vertex(at(point.x, angle, point.y), normal);
    for (const [first, second, third] of triangles)
      part.indices.push(base + first, base + (sign > 0 ? second : third), base + (sign > 0 ? third : second));
  }
}

/** Each row runs round the section of a spoke. Share the normals along a rail, but not across a machined edge. */
function loft(part: Part, rows: THREE.Vector3[][]) {
  const last = rows.length - 1;
  const across = new THREE.Vector3(), normal = new THREE.Vector3();
  for (let rail = 0; rail < rows[0].length; rail++) {
    const next = (rail + 1) % rows[0].length;
    for (let index = 0; index <= last; index++) {
      const row = rows[index];
      across.subVectors(row[next], row[rail]);
      for (const side of [rail, next]) {
        normal.subVectors(rows[Math.min(last, index + 1)][side], rows[Math.max(0, index - 1)][side]);
        part.vertex(row[side], normal.cross(across).normalize());
      }
      const base = part.positions.length / 3 - 4;
      if (index) part.quad(base, base + 2, base + 3, base + 1);
    }
  }
}

/** radius of the hub, depth at the hub and at the foot of the lip */
const dishes: Record<RimStyle, [number, number, number]> = {
  five: [0.35, 0.074, 0.046], mesh: [0.32, 0.061, 0.043], ten: [0.28, 0.035, 0.016],
  fan: [0.41, 0.028, 0.013], cover: [0.25, 0.031, 0.012],
  e1988: [0.335, 0.081, 0.054], e1992: [0.305, 0.086, 0.06], e2004: [0.28, 0.047, 0.024],
  e2009: [0.278, 0.049, 0.031], e2020: [0.275, 0.033, 0.014],
  e2023: [0.24, 0.032, 0.012], e2026: [0.235, 0.05, 0.011],
};

/** The broad castings have a sunken web between two shoulders; the lighter forgings have a crown down the middle. */
function spokes(face: Part, radius: number, style: RimStyle, full: boolean) {
  const [hub, root, lip] = dishes[style];
  const broad = style === "five" || style === "e1988";
  const mesh = style === "mesh", blade = style === "fan", fork = style === "e2020";
  const count = style === "five" ? 5 : broad || style === "e1992" ? 6 : mesh ? 14 : blade ? 22 : 10;
  const pitch = tau / count;
  const thick = broad ? 0.014 : blade || mesh ? 0.009 : 0.012;
  const steps = full ? (style === "e1992" ? 16 : fork || mesh ? 6 : broad || style === "e2004" ? 10 : 8)
    : (style === "e1992" ? 8 : fork || mesh ? 3 : 5);
  const sections = Array.from({ length: steps + 1 }, (_, index) => (1 - Math.cos(Math.PI * index / steps)) / 2);
  const split = 0.525;
  // the 2026 wheel's spokes end in a well inside the rim, not at its lip
  const end = style === "e2026" ? 0.7 : 0.9, foot = style === "e2026" ? 0.041 : lip;
  const span = (angle: number, from: number, to: number, inner: number, outer: number, offset: (along: number) => number, stagger = 0, branch = 0) => {
    const rows = sections.map((along) => {
      const fraction = from + (to - from) * along;
      const travel = (fraction - hub) / (end - hub);
      const flare = (from < hub ? 0.44 : 0) * (1 - along) ** 10 + (to > end - 0.02 ? 0.62 : 0) * along ** 10;
      const half = (inner + (outer - inner) * along) * (1 + flare) / (2 * fraction);
      const middle = angle + offset(along) + branch * half;
      const bow = Math.sin(Math.PI * travel);
      const front = root + (foot - root) * travel - (blade ? 0.003 : 0.008) * bow + stagger;
      const seat = (from < hub ? 0.003 * (1 - along) ** 12 : 0) + (to > end - 0.02 ? 0.001 * along ** 12 : 0);
      const section = (side: number, depth: number) => {
        // at the fork each daughter starts on exactly half of the parent's section
        if (branch && !along) {
          const across = side * branch === 0.77 ? 0.77 : (1 + side * branch) / 2;
          const point = (extent: number, drop: number) => at(radius * fraction, angle + branch * 2 * half * extent, front + drop);
          if (depth === thick) return point(-1, thick).lerp(point(1, thick), 0.5 + 0.5 * across);
          if (!full) return point(0, 0).lerp(point(1, 0.003), across);
          return across < 0.77 ? point(0, 0).lerp(point(0.77, 0.0008), across / 0.77)
            : point(0.77, 0.0008).lerp(point(1, 0.003), (across - 0.77) / 0.23);
        }
        return at(radius * fraction, middle + side * half, front + seat + depth + (blade ? side * 0.005 * bow : 0));
      };
      const row = [section(-1, 0.003)];
      if (full) {
        row.push(section(-0.77, 0.0008));
        if (broad) {
          const pocket = 0.001 + 0.004 * bow ** 2;
          row.push(section(-0.61, 0), section(-0.48, pocket), section(0.48, pocket), section(0.61, 0));
        } else row.push(section(0, 0));
        row.push(section(0.77, 0.0008));
      } else row.push(section(0, 0));
      row.push(section(1, 0.003), section(1, thick), section(-1, thick));
      return row;
    });
    loft(face, rows);
  };
  for (let index = 0; index < count; index++) {
    const angle = pitch * index, from = hub - 0.018;
    if (mesh) {
      for (const sign of [-1, 1]) span(angle, from, 0.9, 0.045, 0.033, along => sign * 0.42 * along * (1.54 - 0.54 * along), sign * 0.0012);
    } else if (fork) {
      span(angle, from, split, 0.091, 0.076, () => 0);
      for (const sign of [-1, 1]) span(angle, split, 0.9, 0.038, 0.029, along => sign * 0.13 * along, 0, sign);
    } else if (style === "ten") {
      for (const sign of [-1, 1]) span(angle, from, 0.9, 0.053, 0.032, along => sign * (0.067 + 0.063 * along));
    } else if (blade) span(angle, from, 0.9, 0.064, 0.121, along => 0.31 * along ** 1.4);
    else if (broad) span(angle, from, 0.9, style === "five" ? 0.268 : 0.191, style === "five" ? 0.19 : 0.12, () => 0);
    else if (style === "e1992") span(angle, from, 0.9, 0.112, 0.064, along => 0.24 * along - 0.102 * Math.sin(Math.PI * along));
    else span(angle, from, end, 0.082, style === "e2026" ? 0.062 : 0.042, along => style === "e2009" ? 0.078 * along : 0);
  }
}

/** the socket in a screw head, sunk below the bright chamfer */
function screw(part: Part, radius: number, orbit: number, angle: number, depth: number, size: number, full: boolean) {
  const centre = at(radius * orbit, angle, depth);
  turn(part, radius, full ? [[0, -0.0004], [size * 0.39, -0.0004], [size * 0.39, -0.0024],
    [size * 0.8, -0.0024], [size, -0.0016], [size, 0.0005]] : [[0, -0.002], [size, -0.002], [size, 0.0005]],
    full ? 6 : 5, angle, tau, centre, true);
}

/** the bearing flange, hollow spindle, centre lock and valve through the ledge inside the bead */
function hardware(steel: Part, nut: Part, dark: Part, radius: number, style: RimStyle, full: boolean) {
  const [hub, root, lip] = dishes[style];
  const front = root - 0.023;
  turn(steel, radius, full ? [[0.106, root - 0.003], [0.115, root - 0.007], [0.146, root - 0.007], [0.15, root - 0.005],
    [0.17, root - 0.005], [0.177, root - 0.002], [0.177, root + 0.002]] :
    [[0.105, root - 0.006], [0.166, root - 0.006], [0.177, root + 0.002]], full ? 40 : 18);
  turn(nut, radius, full ? [[0.061, root - 0.004], [0.061, front + 0.003], [0.074, front], [0.112, front],
    [0.129, front + 0.0035], [0.129, root - 0.009], [0.137, root - 0.007]] :
    [[0.059, root], [0.059, front], [0.11, front], [0.131, front + 0.004], [0.131, root - 0.005]], 6, Math.PI / 6, tau, undefined, true);
  turn(dark, radius, [[0, root + 0.013], [0.063, root + 0.013], [0.063, root - 0.005]], full ? 24 : 12);
  if (full) {
    turn(steel, radius, [[0.038, root + 0.006], [0.038, front + 0.005], [0.045, front + 0.003], [0.056, front + 0.003], [0.056, root]], 24);
    for (let index = 0; index < 6; index++) {
      const angle = index * tau / 6;
      turn(steel, radius, [[0.052, front + 0.004], [0.057, front + 0.001], [0.068, front + 0.001], [0.068, front + 0.004]], 2, angle - 0.12, 0.24);
    }
    const bolts = style === "five" ? 5 : style === "e1988" || style === "e1992" ? 6 : 10;
    if (hub > 0.25) for (let index = 0; index < bolts; index++)
      screw(steel, radius, 0.215, (index + 0.5) * tau / bolts, root, 0.017, true);
  }
  // the pointed guide the wheel gun finds
  if (style === "e2026") turn(steel, radius, [[0, front - 0.036], [0.012, front - 0.034, true], [0.05, front - 0.006, true], [0.058, front + 0.004], [0.058, root]], full ? 28 : 12);
  const rivets = style === "mesh" ? 20 : style === "e1988" || style === "e1992" ? 18 : 0;
  for (let index = 0; index < rivets; index++)
    screw(steel, radius, 0.906, (index + 0.5) * tau / rivets, lip - 0.001, 0.014, full);
  const fair = style === "e2009";
  const base = at((fair ? 0.868 : 0.907) * radius, rivets ? -tau / rivets : -0.39, fair ? 0.004 : lip - 0.001);
  const length = fair ? 0.0095 : Math.min(0.017, lip);
  turn(steel, radius, full ? [[0, -length], [0.014, -length], [0.017, -length + 0.001], [0.017, -length + 0.006],
    [0.011, -length + 0.006], [0.011, -0.003], [0.021, -0.003], [0.021, 0.002]] :
    [[0, -length], [0.016, -length], [0.016, 0.002]], full ? 10 : 5, 0, tau, base);
}

/** Two friction tracks with open passages between them. The dark dots on the outer track are the drillings. */
function rotor(disc: Part, steel: Part, dark: Part, radius: number, depth: number, full: boolean) {
  const back = depth + 0.028;
  turn(disc, radius, full ? [[0.398, depth + 0.002], [0.406, depth], [0.724, depth], [0.735, depth + 0.002],
    [0.735, depth + 0.009], [0.66, depth + 0.009], [0.66, back - 0.009], [0.735, back - 0.009],
    [0.735, back - 0.002], [0.724, back], [0.398, back]] :
    [[0.398, depth], [0.735, depth], [0.735, back], [0.398, back]], full ? 64 : 32);
  turn(steel, radius, full ? [[0.147, depth - 0.014], [0.286, depth - 0.014], [0.315, depth - 0.011],
    [0.345, depth - 0.004], [0.416, depth - 0.004], [0.425, depth - 0.002], [0.425, depth + 0.001]] :
    [[0.147, depth - 0.014], [0.295, depth - 0.014], [0.35, depth - 0.003], [0.425, depth]], full ? 48 : 24);
  if (!full) return;
  for (let index = 0; index < 56; index++) {
    const angle = index * tau / 56;
    const vane = (fraction: number, offset: number) => [at(radius * fraction, angle + offset - 0.018, depth + 0.009),
      at(radius * fraction, angle + offset - 0.018, back - 0.009), at(radius * fraction, angle + offset + 0.018, back - 0.009),
      at(radius * fraction, angle + offset + 0.018, depth + 0.009)];
    const inner = vane(0.655, -0.046), outer = vane(0.734, 0);
    const normal = at(1, angle, 0);
    const base = disc.positions.length / 3;
    for (const point of outer) disc.vertex(point, normal);
    disc.quad(base, base + 1, base + 2, base + 3);
    for (const side of [0, 2]) {
      const start = disc.positions.length / 3;
      normal.subVectors(outer[side + 1], outer[side]).cross(inner[side].clone().sub(outer[side])).normalize().negate();
      for (const point of [inner[side], inner[side + 1], outer[side + 1], outer[side]]) disc.vertex(point, normal);
      disc.quad(start, start + 1, start + 2, start + 3);
    }
  }
  const axial = new THREE.Vector3(1, 0, 0);
  for (let index = 0; index < 40; index++) {
    for (const row of [0, 1]) {
      const centre = at(radius * (0.65 + row * 0.044), (index + 0.36 * row) * tau / 40, depth - 0.00025);
      const base = dark.positions.length / 3;
      for (let corner = 0; corner < 6; corner++) dark.vertex(at(radius * 0.009, corner * tau / 6, 0).add(centre), axial);
      for (let corner = 1; corner < 5; corner++) dark.indices.push(base, base + corner, base + corner + 1);
    }
  }
  for (let index = 0; index < 10; index++) screw(steel, radius, 0.382, index * tau / 10, depth - 0.004, 0.021, true);
}

/** A single saddle over the rear edge of the disc. Its fasteners belong to it, not to the turning hardware. */
function saddle(part: Part, radius: number, depth: number, out: number, full: boolean) {
  const centre = out * Math.PI / 2, sweep = 75 * tau / 360;
  const body: Profile = full ? [[0.49, -0.004], [0.49, -0.016], [0.521, -0.024], [0.696, -0.024], [0.753, -0.015],
    [0.797, -0.015], [0.816, -0.009], [0.816, 0.039], [0.79, 0.047], [0.52, 0.047], [0.49, 0.04],
    [0.49, 0.032], [0.752, 0.032], [0.752, -0.004], [0.49, -0.004]] :
    [[0.49, -0.004], [0.49, -0.024], [0.698, -0.024], [0.813, -0.01], [0.813, 0.046],
      [0.49, 0.046], [0.49, 0.032], [0.752, 0.032], [0.752, -0.004], [0.49, -0.004]];
  const casting = (profile: Profile, angle: number, width: number, segments: number) => {
    for (const point of profile) point[1] += depth;
    turn(part, radius, profile, segments, angle - width / 2, width);
    caps(part, radius, profile, angle - width / 2, width);
  };
  casting(body, centre, sweep, full ? 14 : 6);
  for (const offset of [-0.382, 0, 0.382]) {
    const boss = at(0.604 * radius, centre + offset, depth - 0.024);
    turn(part, radius, full ? [[0, -0.006], [0.058, -0.006], [0.063, -0.009], [0.077, -0.009], [0.092, -0.005], [0.095, 0.001]] :
      [[0, -0.008], [0.077, -0.008], [0.095, 0.001]], full ? 12 : 7, 0, tau, boss);
  }
  for (const sign of [-1, 1]) {
    const angle = centre + sign * 0.19;
    if (full) casting([[0.55, -0.023], [0.568, -0.031], [0.711, -0.031], [0.83, -0.012], [0.83, 0.041],
      [0.78, 0.05], [0.78, -0.009], [0.68, -0.023], [0.55, -0.023]], angle, 0.088, 2);
    screw(part, radius, 0.665, angle, depth - (full ? 0.031 : 0.024), 0.024, full);
    if (full) screw(part, radius, 0.674, centre + sign * 0.564, depth - 0.024, 0.022, true);
  }
}

/** Leave part of each sector open between the two turnings. The sides of the slots go right through the fairing. */
function slots(face: Part, radius: number, inner: number, outer: number, depth: number, count: number, segments: number, open: number) {
  const pitch = tau / count, gap = pitch * open / segments;
  const back = depth + 0.006;
  for (let index = 0; index < count; index++) {
    const start = pitch * index;
    turn(face, radius, [[inner, depth], [outer, depth]], segments - open, start + gap, pitch - gap);
    turn(face, radius, [[inner, depth], [inner, back]], open, start, gap);
    turn(face, radius, [[outer, back], [outer, depth]], open, start, gap);
    caps(face, radius, [[inner, depth], [outer, depth], [outer, back], [inner, back], [inner, depth]], start + gap, pitch - gap);
  }
}

/** The flat outer fairing leaves the 2009 spokes in view, and the 2026 one is only the stepped ring they stand in. The shells turn down into a well around the lock. */
function fairing(face: Part, steel: Part, radius: number, style: RimStyle, full: boolean) {
  const [, root, lip] = dishes[style];
  const count = full ? 80 : 32;
  const skin = (profile: Profile) => turn(face, radius, profile, count);
  if (style === "e2009") {
    skin(full ? [[0.61, 0.016], [0.61, 0.007], [0.622, 0.004], [0.763, 0.004]] : [[0.61, 0.016], [0.61, 0.004], [0.763, 0.004]]);
    slots(face, radius, 0.763, 0.798, 0.004, 16, count / 16, full ? 3 : 1);
    skin(full ? [[0.798, 0.004], [0.89, 0.004], [0.904, 0.007], [0.904, lip]] : [[0.798, 0.004], [0.898, 0.004], [0.898, lip]]);
    if (full) for (let index = 0; index < 8; index++) screw(steel, radius, 0.855, (index + 0.25) * tau / 8, 0.004, 0.013, true);
    return;
  }
  if (style === "e2026") {
    skin(full ? [[0.692, 0.064], [0.692, 0.04], [0.699, 0.033, true], [0.712, 0.029, true], [0.768, 0.026], [0.782, 0.021, true],
      [0.79, 0.012, true], [0.802, 0.008, true], [0.866, 0.007], [0.878, lip - 0.001, true], [0.89, lip - 0.001]] :
      [[0.692, 0.064], [0.692, 0.036], [0.712, 0.029], [0.768, 0.026], [0.79, 0.011], [0.866, 0.007], [0.89, lip - 0.001]]);
  } else if (style === "e2023") {
    skin(full ? [[0.147, root], [0.197, root], [0.211, root - 0.002], [0.23, 0.019, true], [0.253, 0.016, true],
      [0.419, 0.014, true], [0.6, 0.009, true], [0.675, 0.006], [0.686, 0.002], [0.744, 0.002], [0.756, 0.005], [0.79, 0.005]] :
      [[0.147, root], [0.207, root], [0.242, 0.016], [0.675, 0.006], [0.686, 0.002], [0.744, 0.002], [0.756, 0.005], [0.79, 0.005]]);
    slots(face, radius, 0.79, 0.813, 0.005, 8, count / 8, full ? 3 : 1);
    skin([[0.813, 0.005], [0.875, 0.005], [0.902, lip]]);
    for (let index = 0; index < 16; index++) screw(steel, radius, 0.715, (index + 0.25) * tau / 16, 0.002, 0.014, full);
  } else {
    skin(full ? [[0.147, root], [0.19, root], [0.219, 0.027, true], [0.249, 0.013, true], [0.31, 0.009, true],
      [0.49, 0.002, true], [0.61, -0.001], [0.623, 0.003], [0.644, 0.003], [0.658, -0.001], [0.82, 0.002, true], [0.903, lip]] :
      [[0.147, root], [0.2, root], [0.25, 0.012], [0.61, -0.001], [0.634, 0.003], [0.658, -0.001], [0.903, lip]]);
  }
}

/** the annular cooling shroud and its swept vanes, just clear of the caliper */
function drum(dark: Part, radius: number, style: RimStyle, depth: number, full: boolean) {
  const modern = style === "e2026";
  const inner = modern ? 0.59 : 0.454;
  const front = depth - 0.038;
  turn(dark, radius, full ? [[inner, front + 0.012], [inner, front], [inner + 0.02, front - 0.003], [inner + 0.05, front - 0.003],
    [inner + 0.06, front], [0.809, front], [0.837, front - 0.003], [0.846, front], [0.846, depth + 0.055]] :
    [[inner, front + 0.012], [inner, front], [0.841, front], [0.841, depth + 0.055]], full ? 56 : 28);
  const count = full ? 44 : 22;
  for (let index = 0; index < count; index++) {
    const start = index * tau / count;
    const rib = (fraction: number, angle: number) => [at(radius * fraction, angle - 0.018, front + 0.001),
      at(radius * fraction, angle - 0.011, front - 0.007), at(radius * fraction, angle + 0.011, front - 0.007),
      at(radius * fraction, angle + 0.018, front + 0.001)];
    const end = start + (modern ? 0.052 : 0.136);
    const rows = [rib(inner + 0.028, start), rib(0.827, end)];
    loft(dark, rows);
    for (const side of [0, 1]) {
      const base = dark.positions.length / 3;
      const normal = at(side ? 1 : -1, side ? end : start, 0);
      for (const point of rows[side]) dark.vertex(point, normal);
      if (side) dark.quad(base, base + 3, base + 2, base + 1);
      else dark.quad(base, base + 1, base + 2, base + 3);
    }
  }
}

/** radius: where the tyre starts; x0..x1: the wheel's width; out: which way along x is outwards (-1 or 1) */
export function buildRim(style: RimStyle, radius: number, x0: number, x1: number, out: number, detail: "full" | "lite" = "full"): RimGeometry {
  const full = detail === "full";
  const edge = out > 0 ? x1 : x0;
  const scale = Math.min(1, (x1 - x0) / 0.21);
  const width = (x1 - x0) / scale;
  const [hub, root, lip] = dishes[style];
  const depth = root + 0.052;
  const face = new Part(), dark = new Part(), steel = new Part(), nut = new Part(), disc = new Part(), caliper = new Part();
  // the lip the tyre sits on, rounded, and how far in from it the spokes start: the older the deeper
  turn(face, radius, full ? [[0.876, lip + 0.017], [0.876, lip + 0.004, true], [0.886, lip - 0.001], [0.926, lip - 0.001],
    [0.931, lip - 0.004], [0.949, 0.006, true], [0.964, -0.001, true], [0.977, -0.003, true], [0.995, -0.003, true],
    [1.006, 0, true], [1.006, 0.005, true], [0.996, 0.012]] :
    [[0.876, lip + 0.017], [0.876, lip - 0.001], [0.93, lip - 0.001], [0.965, -0.001, true], [0.995, -0.003, true], [1.006, 0.003, true], [0.996, 0.012]], full ? 88 : 32);
  // the drop centre, the inner bead and the brake duct, open in the middle rather than a black disc
  turn(dark, radius, full ? [[0.996, 0.012], [0.993, width - 0.01], [1, width], [0.924, width], [0.895, width - 0.009, true],
    [0.866, width - 0.032], [0.866, depth + 0.034], [0.89, depth + 0.021], [0.89, lip + 0.017], [0.876, lip + 0.017]] :
    [[0.996, 0.012], [0.995, width], [0.9, width], [0.866, width - 0.04], [0.876, lip + 0.017]], full ? 64 : 32);
  turn(dark, radius, full ? [[0.155, width], [0.155, depth + 0.067], [0.42, depth + 0.067], [0.56, depth + 0.052],
    [0.804, depth + 0.052], [0.842, depth + 0.059], [0.842, width - 0.01]] :
    [[0.155, width], [0.155, depth + 0.054], [0.838, depth + 0.054], [0.838, width - 0.01]], full ? 48 : 24);
  turn(dark, radius, [[0.153, root], [0.153, depth + 0.068]], full ? 32 : 16);
  if (style !== "cover" && style !== "e2023") {
    turn(face, radius, full ? [[0.146, root], [hub - 0.045, root], [hub - 0.027, root + 0.001, true], [hub, root + 0.006],
      [hub, root + 0.016], [0.152, root + 0.016]] : [[0.146, root], [hub, root], [hub, root + 0.016], [0.152, root + 0.016]], full ? 48 : 24);
    spokes(face, radius, style, full);
  }
  if (style === "cover" || style === "e2009" || style === "e2023" || style === "e2026") fairing(face, steel, radius, style, full);
  if (style === "e2020" || style === "e2026") drum(dark, radius, style, depth, full);
  hardware(steel, nut, dark, radius, style, full);
  rotor(disc, steel, dark, radius, depth, full);
  saddle(caliper, radius, depth, out, full);
  const place = (part: Part) => part.finish(edge, out, scale);
  return { face: place(face), dark: place(dark), steel: place(steel), nut: place(nut), disc: place(disc), caliper: place(caliper) };
}
