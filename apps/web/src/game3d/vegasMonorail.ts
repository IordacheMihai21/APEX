import * as THREE from "three";
import { type V3, solids } from "./solids";

/**
 * The Las Vegas Monorail: two concrete beams on one row of columns, over the lap at the end of Sands Avenue and on Harmon
 * Avenue and beside it between the two corners by the Sphere, with a train running up and down. The line is
 * OpenStreetMap's, midway between its two tracks; along Sands Avenue, where the map has it over the edge of the race
 * track, it is moved out to just behind the barrier, where its columns stand.
 */
const LINE: [number, number][] = [
  [778.2, 628.1], [565.1, 642.9], [483.5, 644.8], [473.5, 648.8], [464.7, 651], [453.4, 652.1], [393.7, 650.3], [272.1, 653.7], [212.4, 654.7], [202.9, 653.4], [194.7, 651.8], [182.5, 648.5], [172.1, 643.5], [167.3, 640.5], [158.6, 633], [155.1, 628.2], [150, 618], [146.9, 605.6], [146.4, 597.1], [146.8, 530], [147.8, 506.5], [156.4, 430.9], [155.6, 420.6], [153.2, 411.8], [148.8, 403.2], [143.3, 396.1], [135.8, 389.8], [128.4, 385.6], [120.3, 383], [112.4, 381.8], [104.4, 381.5],
  [-176.4, 387.1], [-185.9, 386.4], [-195.3, 384.7], [-204.3, 381.6], [-212.9, 377.6], [-220.1, 372.9], [-228, 364], [-234, 354], [-238.5, 342], [-241.5, 325], [-249.6, 183.8], [-251, 152.6], [-249.7, 62], [-254.7, -133.9], [-255.4, -143.9], [-255.3, -165.3], [-254.4, -176.8], [-252.2, -186.3], [-248.2, -196.4], [-242.1, -205.4], [-234.1, -213.3], [-225.8, -219.2], [-217.1, -223.5], [-205.3, -226.9], [-183.9, -232], [-173.2, -235.7], [-165.2, -239.9], [-157.4, -245.7], [-151.7, -251.7], [-146.8, -258.3], [-143, -265], [-138.5, -278.8], [-137.4, -292.3], [-139.7, -363.4], [-140.3, -371.4], [-144.3, -388.3], [-153.2, -573.9], [-154.3, -615], [-153.7, -1200.3],
];
/** over the ground: the beams' underside (clear of the footbridge it crosses) and top, and how far each lies from the middle (m) */
const UNDER = 10.6, TOP = 12.1, APART = 2.15;
const CAR = 10.6, CARS = 4, SPEED = 16;

const CONCRETE = "#c9c4b8", WHITE = "#eef0f1", DARK = "#1d2126", RED = "#b3262b";

/** the point s metres along the line, r to its right, and the way it runs there; rounded at the bends */
export function monorailLine() {
  const run = [0];
  for (let i = 1; i < LINE.length; i++) run.push(run[i - 1] + Math.hypot(LINE[i][0] - LINE[i - 1][0], LINE[i][1] - LINE[i - 1][1]));
  const length = run[run.length - 1];
  const on = (s: number): [number, number] => {
    const c = Math.min(length, Math.max(0, s));
    let i = 1;
    while (i < run.length - 1 && run[i] < c) i++;
    const f = (c - run[i - 1]) / (run[i] - run[i - 1]);
    return [LINE[i - 1][0] + (LINE[i][0] - LINE[i - 1][0]) * f, LINE[i - 1][1] + (LINE[i][1] - LINE[i - 1][1]) * f];
  };
  const at = (along: number, r = 0): [number, number, number] => {
    const s = Math.min(length, Math.max(0, along));
    const [a, b] = [on(Math.max(0, s - 4)), on(Math.min(length, s + 4))];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [x, y] = on(s);
    return [x + ((b[1] - a[1]) / d) * r, y - ((b[0] - a[0]) / d) * r, Math.atan2(b[1] - a[1], b[0] - a[0])];
  };
  return { length, at };
}

export function buildVegasMonorail(ground: (x: number, y: number) => number, trackDistance: (x: number, y: number) => number, night: boolean) {
  const { length, at } = monorailLine();
  // the beams run level over the bumps: the ground's mean over 120 m
  const levels = Array.from({ length: Math.ceil(length / 20) + 2 }, (_, k) => {
    let sum = 0;
    for (let m = -3; m <= 3; m++) sum += ground(...(at(k * 20 + m * 20).slice(0, 2) as [number, number]));
    return sum / 7;
  });
  const level = (s: number) => {
    const k = Math.min(levels.length - 2, Math.max(0, Math.floor(s / 20)));
    return levels[k] + (levels[k + 1] - levels[k]) * (s / 20 - k);
  };
  const { box, flush } = solids<"matt">(([s, r, h]: V3) => {
    const [x, y] = at(s, r);
    return [x, level(s) + h, -y];
  });
  for (let s = 0; s < length; s += 5) for (const r of [-APART, APART]) box("matt", CONCRETE, s, Math.min(length, s + 5), r - 0.33, r + 0.33, UNDER, TOP);
  for (let s = 12; s < length - 6; s += 27) {
    // clear of the race track: moved along the line, or left out where the span has to reach over it
    const spot = [0, 4, -4, 8, -8, 12, -12].map((d) => s + d).find((q) => trackDistance(...(at(q).slice(0, 2) as [number, number])) > 9.6);
    if (spot === undefined) continue;
    const [x, y] = at(spot);
    box("matt", CONCRETE, spot - 0.65, spot + 0.65, -0.55, 0.55, ground(x, y) - level(spot) - 0.5, UNDER - 1.1);
    box("matt", CONCRETE, spot - 0.7, spot + 0.7, -APART - 0.6, APART + 0.6, UNDER - 1.1, UNDER);
  }
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const add = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const matt = add(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  flush((_, g) => {
    const m = new THREE.Mesh(add(g), matt);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  });
  // the train: its cars sit astride the beam, a band of windows along them, the ends sloped back
  const paint = add(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }));
  const glass = add(new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.12, metalness: 0.2, emissive: "#ffe9c4", emissiveIntensity: night ? 1.1 : 0, side: THREE.DoubleSide }));
  const cars = Array.from({ length: CARS }, (_, n) => {
    const car = new THREE.Group();
    const k = solids<"glass">(([s, r, h]: V3) => [s, h, r]);
    const h = CAR / 2 - 0.15;
    // the section: skirts beside the beam, sides, windows, rounded roof (r, height over the beam's top)
    const section: [number, number][] = [[0.5, -1], [1.25, -0.9], [1.32, 0.75], [1.26, 1.75], [1.05, 2.35], [0, 2.55]];
    const nose = (s: number, up: number) => (n === 0 && s > 0 ? s - Math.max(0, up - 0.5) * 0.55 : n === CARS - 1 && s < 0 ? s + Math.max(0, up - 0.5) * 0.55 : s);
    for (const side of [1, -1])
      for (let q = 0; q + 1 < section.length; q++) {
        const [[r0, h0], [r1, h1]] = [section[q], section[q + 1]];
        k.face(q === 2 ? "glass" : "matt", q === 1 ? RED : WHITE, [[nose(-h, h0), r0 * side, h0], [nose(h, h0), r0 * side, h0], [nose(h, h1), r1 * side, h1], [nose(-h, h1), r1 * side, h1]]);
        // the doors' and windows' posts
        if (q === 2) for (let s = -4; s <= 4; s += 2) k.face("matt", WHITE, [[s - 0.09, (r0 + 0.01) * side, h0], [s + 0.09, (r0 + 0.01) * side, h0], [s + 0.09, (r1 + 0.01) * side, h1], [s - 0.09, (r1 + 0.01) * side, h1]]);
        for (const end of [-h, h]) k.face(q === 2 ? "glass" : "matt", WHITE, [[nose(end, h0), 0, h0], [nose(end, h0), r0 * side, h0], [nose(end, h1), r1 * side, h1], [nose(end, h1), 0, h1]]);
      }
    k.flush((part, g) => {
      const m = new THREE.Mesh(add(g), part === "glass" ? glass : paint);
      m.castShadow = true;
      car.add(m);
    });
    group.add(car);
    return car;
  });
  return {
    group,
    /** the train at time t (s): to the end of the line on one beam, back on the other */
    update(t: number) {
      const way = length - CARS * CAR - 20;
      const gone = (t * SPEED + 180) % (2 * way);
      const back = gone > way;
      cars.forEach((car, n) => {
        const s = 10 + (back ? 2 * way - gone : gone) + (CARS - n - 0.5) * CAR;
        const [x, y, a] = at(s, back ? -APART : APART);
        car.position.set(x, level(s) + TOP, -y);
        car.rotation.y = a;
      });
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
