# Spa prototype scene assets

- `concrete-wall-polyhaven.webp`: compressed from Poly Haven's [Concrete Wall 005](https://polyhaven.com/a/concrete_wall_005), CC0.
- `corrugated-roof-polyhaven.webp`: compressed from Poly Haven's [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02), CC0.
- `concrete-road-barrier-polyhaven.glb`: Poly Haven's [Concrete Road Barrier 02](https://polyhaven.com/a/concrete_road_barrier_02), CC0, by Amal Kumar. Downloaded as the 1K glTF, verified against the API MD5 hashes, then simplified and packed with 512px WebP textures using glTF Transform. Used as instanced barrier sections beside the start straight on full-detail street circuits (Monaco and Las Vegas); the lightweight procedural wall remains on mobile.
- `start-finish-gantry-innerscene.glb`: [Start / finish gantry with light panel](https://www.innerscene.com/tools/library/3d-parts/start-finish-gantry-with-light-panel-no-text-74f1ce8a), an original Innerscene model released under CC0. Downloaded as GLB, removed the separate painted start-line meshes (Lapdle already paints its own line), then simplified and quantized with glTF Transform: 558 KB to 232 KB. The full-detail 3D lap uses the truss and unlit lights on every circuit; the lightweight scene retains the existing gantry. Imola's circuit sign stays on the imported truss.
- `overcast-soil-puresky-polyhaven.jpg`: 2048 px review texture derived from Poly Haven's [Overcast Soil Pure Sky HDRI](https://polyhaven.com/a/overcast_soil_puresky), CC0. Used by the local Spa onboard comparison.

The downloaded files are static assets in the project. The running site does not request either source's API.

## Monaco tunnel (CC0, Poly Haven)

- `white-tiles-polyhaven-{color,normal,rough}.webp`: Poly Haven's [Long White Tiles](https://polyhaven.com/a/long_white_tiles), CC0, 1K resized to 512 px WebP. The tunnel walls.
- `fluorescent-light-polyhaven.glb`: one fitting from Poly Haven's [Mounted Fluorescent Lights](https://polyhaven.com/a/mounted_fluorescent_lights), CC0. Pruned to a single fitting, textures 256 px WebP, quantized with glTF Transform (55 KB). Instanced along the tunnel ceiling.
- `tunnel-concrete_tunnel_02-polyhaven.hdr`: Poly Haven's [Concrete Tunnel 02](https://polyhaven.com/a/concrete_tunnel_02) HDRI, CC0, 1K resized to 512x256. The light and reflections on the car under the roof.

## The Rock of Monaco (CC0, Poly Haven)

- `marble-cliff-polyhaven-{color,normal}.webp`: Poly Haven's [Marble Cliff 01](https://polyhaven.com/a/marble_cliff_01), CC0, 1K resized to 768 px WebP. The cliff faces under the Palace and the old town.

## Trees (CC0, Tevy)

- `impostors/{plane,maple,spruce,olive,cypress}.webp`: Tevy's [Plane Tree](https://tevy.dev/models/plane-tree), [Sugar Maple](https://tevy.dev/models/sugar-maple), [Norway Spruce](https://tevy.dev/models/norway-spruce), [Olive Tree](https://tevy.dev/models/olive-tree) and [Mature Italian Cypress](https://tevy.dev/models/italian-cypress-mature), CC0, photographed from 144 directions by `dev/bake-trees.html`.
- `near-trees/*`: the same five models with their leaf cards thinned out, for the trees next to the camera on computers (`marketing/trailer-src/bake-near-trees.mjs`).

## Road (CC0, Poly Haven)

- `clean-asphalt-polyhaven-{color,normal}.webp`: Poly Haven's [Clean Asphalt](https://polyhaven.com/a/clean_asphalt), CC0, by Dimitrios Savva, 1K. The road and the run-off in the 3D lap.

## Engine recordings

Short loops cut from recordings: the revs flattened to one speed, an octave below mixed under, the balance brought near the onboard hybrid's. The loops from CC BY-SA recordings are under the same licence.

- `engine/v8/*`: [Lotus-Cosworth 79 (1978)](https://commons.wikimedia.org/wiki/File:Lotus-Cosworth_79_(1978).ogg) by Edvvc, CC BY-SA 3.0.
- `engine/v10/*`: [Toro Rosso-Cosworth STR1 (2006)](https://commons.wikimedia.org/wiki/File:Red-Bull-Cosworth-STR1-2006-David-Coulthard.ogg) by Edvvc, CC BY-SA 3.0.
- `engine/v12/*`: [Ferrari 312 B3S (1972)](https://commons.wikimedia.org/wiki/File:Ferrari_312_B3S_Spazzaneve_(1972).ogg) by Edvvc, CC BY-SA 3.0.
- `engine/turbo/*`: [McLaren-Honda MP4/4 (1988)](https://commons.wikimedia.org/wiki/File:McLaren-Honda_MP4_4_(1988)_driven_by_Bruno_Senna.ogg) by Edvvc, CC BY-SA 3.0.
