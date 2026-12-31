/**
 * Monaco's race-weekend grandstands, by their letters on the ticket maps. They aren't on OpenStreetMap (they are put up
 * each spring), so each is given by the stretch of the lap it stands beside (m, read off the map), its side of the road
 * and its depth. The depths are estimates.
 */
export interface RaceStand {
  id: string;
  from: number;
  to: number;
  side: "left" | "right";
  depth: number;
  roof: boolean;
}
export const MONACO_STANDS: RaceStand[] = [
  { id: "A1", from: 149, to: 189, side: "right", depth: 11, roof: false },
  { id: "B", from: 864, to: 923, side: "left", depth: 11, roof: false },
  { id: "C", from: 1412, to: 1459, side: "left", depth: 9, roof: false },
  { id: "Z1", from: 2256, to: 2343, side: "right", depth: 7, roof: false },
  { id: "K", from: 2387, to: 2512, side: "right", depth: 15, roof: true },
  { id: "M", from: 2524, to: 2556, side: "right", depth: 12, roof: false },
  { id: "N", from: 2569, to: 2598, side: "left", depth: 12, roof: false },
  { id: "O", from: 2603, to: 2638, side: "left", depth: 12, roof: false },
  { id: "P", from: 2643, to: 2673, side: "left", depth: 12, roof: false },
  { id: "L", from: 2678, to: 2715, side: "right", depth: 12, roof: false },
  { id: "T", from: 2740, to: 2849, side: "left", depth: 12, roof: true },
  { id: "V", from: 2978, to: 3015, side: "left", depth: 8, roof: false },
  { id: "X1", from: 3080, to: 3112, side: "left", depth: 8, roof: false },
  { id: "X2", from: 3120, to: 3154, side: "left", depth: 8, roof: false },
];

/** Las Vegas: the grandstands put up for the race, by the zones on the ticket map (places and depths are estimates). */
const VEGAS_STANDS: RaceStand[] = [
  { id: "Main", from: 8, to: 190, side: "right", depth: 18, roof: true },
  { id: "Turn 17", from: 6065, to: 6160, side: "right", depth: 16, roof: false },
  { id: "Koval", from: 1560, to: 1690, side: "left", depth: 14, roof: false },
  { id: "Sphere", from: 2215, to: 2440, side: "right", depth: 16, roof: false },
  { id: "Turn 12", from: 3015, to: 3120, side: "right", depth: 14, roof: false },
  { id: "Strip", from: 4960, to: 5085, side: "right", depth: 14, roof: false },
  { id: "Harmon", from: 5260, to: 5385, side: "right", depth: 14, roof: false },
];
/** Zandvoort: the stands built up for the race, from the ticket map: round Tarzan, the arena at the Hans Ernst chicane (places and depths are estimates). */
const ZANDVOORT_STANDS: RaceStand[] = [
  { id: "Tarzan", from: 300, to: 545, side: "left", depth: 16, roof: false },
  { id: "Hugenholtz", from: 905, to: 1010, side: "right", depth: 12, roof: false },
  { id: "Eastside", from: 2680, to: 2960, side: "right", depth: 14, roof: false },
  { id: "Arena out", from: 3060, to: 3290, side: "right", depth: 16, roof: false },
  { id: "Arena in", from: 3240, to: 3480, side: "left", depth: 16, roof: false },
];
/** Interlagos: the open terraces that go on up the climb to the start line (the map has only their first half), from the city's aerial photo */
const INTERLAGOS_STANDS: RaceStand[] = [{ id: "A", from: 3940, to: 4205, side: "right", depth: 11, roof: false }];
/** The grandstands that only stand for the race weekend, circuit by circuit. */
export const RACE_STANDS: Record<string, RaceStand[]> = { monaco: MONACO_STANDS, "las-vegas": VEGAS_STANDS, zandvoort: ZANDVOORT_STANDS, interlagos: INTERLAGOS_STANDS };
