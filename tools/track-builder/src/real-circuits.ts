import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TrackSpec } from "@apex/engine";
import { type RealCircuit, circuitToSpec, loadFeatures } from "./import-geojson";

const DATA = resolve(import.meta.dirname, "../../../data/raw");
const RAW = resolve(DATA, "bacinger/f1-circuits.geojson");

/**
 * Real circuits in the game. Direction verified against known race
 * direction (point-order orientation) and by eye on rendered previews.
 * Widths are typical for each venue; the engine uses one constant width.
 * Names are venue/location names only (see docs/DATA_SOURCES.md).
 */
export const REAL_CIRCUITS: RealCircuit[] = [
  { sourceId: "it-1922", id: "monza", name: "Monza", country: "IT", widthMeters: 14 },
  { sourceId: "be-1925", id: "spa", name: "Spa-Francorchamps", country: "BE", widthMeters: 14 },
  // the source starts the lap on the old National Pit Straight; the Grand Prix has started at the Wing since 2011
  { sourceId: "gb-1948", id: "silverstone", name: "Silverstone", country: "GB", widthMeters: 15, version: 2, startShiftM: 3043 },
  { sourceId: "jp-1962", id: "suzuka", name: "Suzuka", country: "JP", widthMeters: 13 },
  // the lap as OpenStreetMap has it (ODbL), checked against IGN's aerial photo: the source's trace cut the corners, and
  // stretching it back to the official length made the whole town 2.6% too big
  { sourceId: "mc-1929", id: "monaco", name: "Monaco", country: "MC", widthMeters: 10, version: 2, survey: JSON.parse(readFileSync(resolve(DATA, "osm/monaco-lap.json"), "utf8")) },
  { sourceId: "br-1940", id: "interlagos", name: "Interlagos", country: "BR", widthMeters: 14 },
  { sourceId: "hu-1986", id: "hungaroring", name: "Hungaroring", country: "HU", widthMeters: 13 },
  { sourceId: "at-1969", id: "red-bull-ring", name: "Spielberg", country: "AT", widthMeters: 14 },
  { sourceId: "nl-1948", id: "zandvoort", name: "Zandvoort", country: "NL", widthMeters: 12 },
  { sourceId: "us-2012", id: "austin", name: "Austin", country: "US", widthMeters: 15 },
  { sourceId: "es-1991", id: "barcelona", name: "Barcelona", country: "ES", widthMeters: 14 },
  { sourceId: "it-1953", id: "imola", name: "Imola", country: "IT", widthMeters: 13 },
  // added for the 2026 race week (19-22 Nov); kept out of the 12-circuit daily rotation and the circuit facts, so no
  // past day changes: it is a race-weekend Daily Quali and a Free Practice circuit
  // its lap: the source's trace, moved onto the road where the race cars' positions showed it was up to 11 m off
  { sourceId: "us-2023", id: "las-vegas", name: "Las Vegas", country: "US", widthMeters: 14, version: 2, survey: JSON.parse(readFileSync(resolve(DATA, "osm/las-vegas-lap.json"), "utf8")) },
  // the 1,000-players-a-day circuit, in for the 2026 season finale (4-6 Dec): like Las Vegas, a race-weekend Daily
  // Quali and a Free Practice circuit, outside the 12-circuit rotation; the 2021 layout (5.281 km)
  { sourceId: "ae-2009", id: "yas-marina", name: "Yas Marina", country: "AE", widthMeters: 15 },
];

export function realCircuitSpecs(): TrackSpec[] {
  const features = loadFeatures(RAW);
  return REAL_CIRCUITS.map((c) => {
    const f = features.get(c.sourceId);
    if (!f) throw new Error(`unknown source circuit ${c.sourceId}`);
    return circuitToSpec(f, c);
  });
}
