# Data Sources & Licensing

Checked 2026-09-30. Licences come from each repository's LICENSE file and
README. This is an engineering assessment, not legal advice: get a
lawyer's review before any commercial launch that uses real-circuit
geometry or names.

## Summary

| Source | Licence | Use in Lapdle | Ship in product? |
|---|---|---|---|
| [F1DB](https://github.com/f1db/f1db) | CC BY 4.0 | Circuits, drivers, constructors, results, historical metadata | **Yes, with attribution** |
| [f1db/f1-circuits-svg](https://github.com/f1db/f1-circuits-svg) | CC BY 4.0 | Reference layouts (78 circuits, with layout evolutions) | Yes with attribution, but see "Circuit layouts" |
| [FastF1](https://github.com/theOehrly/Fast-F1) | MIT (code) | R&D: telemetry to sanity-check lines and braking zones | **Code yes; data no** |
| [OpenF1](https://github.com/br-g/openf1) | **CC BY-NC-SA 4.0** | Experiments only | **No** (non-commercial, share-alike) |
| [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) | MIT | GeoJSON circuit geometry for R&D / reference | Code/data licence permits; see "Circuit layouts" |
| [F1DB](https://github.com/f1db/f1db) | **CC BY 4.0** | Line-up: drivers, teams, title-winning cars and circuits, and the facts that group them (`npm run build:lineup` → `apps/web/src/game/lineup.json`; release pinned in `tools/track-builder/src/build-lineup.ts`) | **Yes, with attribution** ("Facts: F1DB (CC BY 4.0)" on the Line-up page and on Legal). Names only: no logos, liveries or likenesses. |
| ["My take on the 2026 f1 regulations"](https://sketchfab.com/3d-models/my-take-on-the-2026-f1-regulations-4b77c9b72dc44803a530eaaff18ed590) by MaG80 | **CC BY 4.0** | Make the corner's car: a car to the 2026 rules, no team or sponsor. Simplified, wheels split, livery and logos left out and repainted by `npm run build:car` (source download in the git-ignored `marketing/models/`) → `apps/web/src/game3d/car.glb` | **Yes, with attribution** (under the game and on Legal, noting the changes) |
| [Poly Haven](https://polyhaven.com) `asphalt_track` texture and `spruit_sunrise` / `belfast_open_field` skies; [ambientCG](https://ambientcg.com) `Grass005` and `Gravel023` | **CC0** | Make the corner: the road, grass and gravel surfaces, and the light everything reflects (a low sun on dry days, overcast in the wet). Cut to 1K WebP and 512x256 HDR in `apps/web/src/game3d/assets/` | **Yes**, no attribution required |
| [Innerscene start / finish gantry](https://www.innerscene.com/tools/library/3d-parts/start-finish-gantry-with-light-panel-no-text-74f1ce8a) | **CC0** | Full-detail 3D laps on every circuit: the downloaded truss and start lights, with its painted road line removed and its GLB compressed to 232 KB | **Yes**, original model credited in `apps/web/src/game3d/assets/SCENE_ASSETS.md` |
| Engine sound: a 1.5 s loop cut from a Veo 3.1 generation on our Google Cloud project (`marketing/trailer-src/v3/veo.py`, shot `v8gears`) | **Ours** (generated) | Make the corner: the 2010s-style V8, pitched by a gearbox model (`apps/web/src/game3d/engineSound.ts`). A TV onboard clip was only a reference for choosing the take by spectrum; none of it is used | **Yes**. Never described as a real team's or car's engine |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, Terrarium PNG on AWS Open Data; sources and terms in [joerd's attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)) | Mixed open sources: SRTM and USGS 3DEP (public domain), Copernicus EU-DEM and others with attribution | Make the corner's ground: elevation on a 20 m grid round each corner, the road laid flat on the lap's smoothed profile (`npm run build:terrain` → `apps/web/src/game/terrain/*.bin`; tiles cached in the git-ignored `data/raw/terrain/`) | **Yes, with attribution** (under the game and on Legal, naming SRTM, 3DEP and the Copernicus EU-DEM line) |
| Height surveys for the 3D lap: [AHN](https://www.ahn.nl/) (PDOK), [USGS 3DEP](https://www.usgs.gov/3d-elevation-program), [IGN Spain MDT05](https://centrodedescargas.cnig.es/), [TINITALY 1.1](https://tinitaly.pi.ingv.it/) (INGV) | CC0; public domain; CC BY 4.0 (scne.es); CC BY 4.0 | The ground and the road's height at Zandvoort, Austin and Las Vegas (1.5 to 2 m apart, also the road's lean across), Barcelona (5 m), Monza and Imola (10 m): `tools/track-builder/src/lidar.ts`, used by `npm run build:circuit-terrain`. The Red Bull Ring keeps Terrain Tiles, taken as it is, since Austria's part of it is bare earth. Suzuka (Japan's GSI survey may need approval for reuse, so it is not used), Silverstone, Spa, Hungaroring, Interlagos and Yas Marina keep the older method. | **Yes, with credit** (on Legal) |
| [High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/) (Meta and the World Resources Institute; Tolan and others, 2024; source imagery © 2016 Maxar) | CC BY 4.0 | Where each tree stands and how tall it is within 450 m of the lap at Spa, Imola, Barcelona, Austin and Yas Marina (`npm run build:canopy` → `apps/web/src/game/canopy/<id>.bin`). The kind of tree, and the bushes under Spa's forest edge, are ours; Spa's spruces are made 30% taller than the map has them | **Yes, with attribution** (on Legal) |
| Aerial photos of the run-offs: [PNOA](https://pnoa.ign.es/) (IGN Spain, scne.es), [ORTHO_LAST](https://geoportail.wallonie.be/) (Service public de Wallonie), [Ortofoto RER 2022](https://geoportale.regione.emilia-romagna.it/) (Regione Emilia-Romagna), [basemap.at Orthofoto](https://basemap.at/), [Luchtfoto Actueel](https://www.pdok.nl/) (Beeldmateriaal Nederland, PDOK) | CC BY 4.0 | Where the run-off is painted, and in which colour, within 18 m of the road at Barcelona, Spa, Imola and the Red Bull Ring (`npm run build:paint` → `apps/web/src/game/paint/<id>.bin`). Lettering and sponsors are left out, and covers lying on Imola's gravel that day. Zandvoort's kerb colours were checked on Beeldmateriaal Nederland's photos (PDOK, CC BY 4.0). At the same four and at Zandvoort also how far the tarmac and the gravel reach and where the fence stands, up to 65 m out (`apps/web/src/game/runoff/`, `build-runoff.ts`); at Interlagos the same, with its turquoise patches, from São Paulo's 2020 photos (CC0, below). | Yes, credited on the Legal page |
| Photos of the run-offs at Austin and Yas Marina, from [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/): [NAIP](https://planetarycomputer.microsoft.com/dataset/naip) (USDA, August 2024, 0.6 m) and [Sentinel-2](https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a) (November 2026, 10 m) | Public domain; free Copernicus licence ("contains modified Copernicus Sentinel data 2026") | What lies beside the road: paint, tarmac, gravel and where the fence stands at Austin; only the wide blue patches at Yas Marina (`npm run build:runoff` → `apps/web/src/game/runoff/<id>.bin`). Lettering is left out | **Yes**, credited on the Legal page |
| Aerial photo of the ground: [USGS The National Map, Imagery Only](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) | Public domain | The colour of the ground round Austin, 1.6 m per pixel, regraded (`npm run build:ground` → `apps/web/src/game/ground/austin.webp`). No open photo of Yas Marina was found: its ground is drawn from OpenStreetMap (ODbL) by the same script | **Yes**, credited on the Legal page |
| Colours of the ground at the other circuits: the aerial photos above (PNOA, ORTHO_LAST, Ortofoto RER 2022, basemap.at), [Beeldmateriaal Nederland](https://www.pdok.nl/) (PDOK), São Paulo's MDC 2020, and [Sentinel-2](https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a) scenes of 2024 to 2026 (10 m) | CC BY 4.0; CC0 (São Paulo); free Copernicus licence ("contains modified Copernicus Sentinel data") | `npm run build:ground` → `apps/web/src/game/ground/<id>.webp`, regraded. Interlagos: its photo. Barcelona, Spa, Imola, Red Bull Ring, Zandvoort: Sentinel-2's colours with the photo's detail. Silverstone, Suzuka, Hungaroring, Monza: Sentinel-2 with OpenStreetMap's roads and water. Las Vegas: OpenStreetMap alone. Monaco has no such picture | **Yes, with attribution** (on Legal) |
| São Paulo's aerial photos ([MDC orthophotos 2020](https://dados.prefeitura.sp.gov.br/dataset/ortofotos-do-mapa-digital-da-cidade-de-sao-paulo-mdc), city of São Paulo) | CC0 | Interlagos: the pits, the fence, the stands and the run-off colours, measured by hand on them (`apps/web/src/game3d/interlagos.ts`); no picture is shipped. The city's contour lines have no stated licence, so they are not used | **Yes** |
| Spa-Francorchamps height profile (published figures: about 102 m between Stavelot, the lowest point, and Les Combes, the highest, about 470 m; Eau Rouge dip about 1 km into the lap) | Facts | Only the shape of the 3D road's profile at Spa: under the forest the satellite heights wobble with the treetops, so `build:circuit-terrain` makes the road climb or fall steadily between those turning points (Eau Rouge kept as measured) | **Yes** (facts, no copied data) |
| [nilamadhab47/raceosf1](https://github.com/nilamadhab47/raceosf1) | **None** (all rights reserved) | Read for ideas only | **No, copy nothing** |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) via Overpass | **ODbL 1.0** | Real surroundings of each circuit: buildings, grandstands, woods, trees, water and coastline, roads, rail, pit lanes, landmarks (`data/scenery/*.json`, built by `tools/track-builder/src/import-osm.ts`) | **Yes, with attribution** ("Map data © OpenStreetMap contributors", shown on the circuit view and linked to osm.org/copyright). The extracted files are a derivative database: if distributed separately they stay under the ODbL (share-alike). |
| [formula1.com race pages](https://www.formula1.com/en/racing/2025) | Facts only (not copyrightable) | Lap length, first Grand Prix and race laps for the trivia games (`apps/web/src/modes/circuits.ts`) | Yes: plain numbers, no text, logos or images copied |
| [Wikipedia circuit infoboxes](https://en.wikipedia.org/wiki/Monza_Circuit) via the MediaWiki API | Facts only (text is CC BY-SA, numbers are not) | Corner count of each current Grand Prix layout (formula1.com doesn't publish it) | Yes: numbers only |
| [Jolpica F1 API](https://github.com/jolpica/jolpica-f1) (api.jolpi.ca, Ergast successor) | Apache-2.0 code; facts | 2025 pole laps (`REFERENCE_POLE_MS`), cross-checked 2026-10-03 | Yes: times only, no driver names |
| [TUMFTM/global_racetrajectory_optimization](https://github.com/TUMFTM/global_racetrajectory_optimization) | LGPL-3.0 | Offline reference optimizer | Output lines yes; don't bundle the library in the client |

## Notes per source

**F1DB.** Primary structured dataset. CC BY 4.0 allows commercial use
with attribution: add an "Data: F1DB (CC BY 4.0)" credit wherever F1DB
data is shown. Distributed as CSV/JSON/SQL/SQLite releases, so import from
a pinned release into our own PostgreSQL. Never fetch at runtime.

**FastF1.** The MIT licence covers the library code only. The data comes
from Formula 1's live-timing service, which has **no published terms of
use**. Treat it as R&D-only: use it to calibrate the car and to compare our
optimal lines with real qualifying laps. Never redistribute raw telemetry
or derived per-lap traces to players.

**OpenF1.** CC BY-NC-SA 4.0 is incompatible with a monetized product
(NonCommercial) and would impose share-alike on derivatives. Keep it out
of production and out of anything we ship. Local experiments are fine.

**raceosf1.** No licence means no rights granted. Its pipeline idea
(telemetry X/Y → normalise → SVG path → resample) is generic and we have
implemented our own. Do not copy code or its bundled track SVGs.

**TUMFTM optimizer.** LGPL-3.0 is fine for an offline Python tool whose
*outputs* (racing lines) we store. We currently don't need it: our
TypeScript optimizer uses the authoritative game physics directly (see
ARCHITECTURE ADR-2). Keep it as a research benchmark.

## Circuit layouts & trademarks

- A repository licence covers that author's work (their drawing or
  tracing). It does not settle rights that circuit owners or promoters may
  assert over a layout, name, or logo.
- "F1", "Formula 1", "Grand Prix" and related marks belong to Formula One
  Licensing B.V. Every source above disclaims affiliation. Lapdle must not
  use these marks in branding, and must not use team logos, liveries,
  driver likenesses, or broadcast graphics.
- **Decision (2026-09-30, product owner): the game uses real circuits.**
  Geometry comes from bacinger/f1-circuits (MIT, hand-traced), ingested
  offline into our own track format (`tools/track-builder/src/import-geojson.ts`,
  raw copy with its LICENSE in `data/raw/bacinger/`). Guardrails:
  - Display **venue/location names only** ("Monza", "Spielberg", "Austin"),
    never series branding, circuit logos, or official corner-name graphics.
  - Credit: "Circuit geometry: bacinger/f1-circuits (MIT)".
  - **Monaco (2026-12-25)** is no longer the bacinger trace: its lap is OpenStreetMap
    relation 148194 (ODbL 1.0, so the track file is ODbL too), at true size, in
    `data/raw/osm/monaco-lap.json`. Where the map follows one lane it was moved (up to 2.7 m)
    to the middle of the road measured on IGN's BD ORTHO aerial photo (Licence Ouverte 2.0;
    no imagery is kept). The road's heights (`apps/web/src/game3d/monacoHarbour.ts`)
    are IGN's RGE ALTI ground model (Licence Ouverte 2.0).
  - **Las Vegas (2026-12-25)**: the bacinger trace, moved up to 17 m beside the Sphere and along
    Sands Avenue onto OpenStreetMap's ways (ODbL 1.0, so the track file is ODbL too), at true
    size, in `data/raw/osm/las-vegas-lap.json`; the start line is OpenStreetMap's.
  - OpenF1 was used only to compare these laps with where cars drove; none of its data is in a file here.
  - Real pole times are used only as an internal pace check
    (`check-tracks.ts`); don't present them as official data in the product.
  - **Before a commercial launch, get legal review** of using real layouts
    and venue names. Some venue names are registered trademarks (e.g.
    Silverstone, Suzuka Circuit). The fallback is renaming to location-only
    names, or "inspired-by" originals, without changing any engine code.

## Competitive landscape (context for product decisions)

- **Track Bender** (mysimrig.nl): fixed circuit, racing line shaped with
  drag handles, deterministic lap, medals, ghost, top-10 leaderboard.
  The closest existing product.
- **DrawRace 2** (RedLynx/Chillingo, iOS 2011, Metacritic 88): draw your
  line, then race. Proves the mechanic works commercially.
- RACELN, ApexDrawn, OpenKartLine: line/lap-time tools or draw-your-own-
  track games.

Lapdle's differentiators are the daily shared challenge, the Wordle-style
share loop and percentile, freehand-first input, and per-corner feedback,
not the physics itself.
