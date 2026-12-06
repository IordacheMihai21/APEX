# Spa prototype scene assets

- `concrete-wall-polyhaven.webp`: compressed from Poly Haven's [Concrete Wall 005](https://polyhaven.com/a/concrete_wall_005), CC0.
- `corrugated-roof-polyhaven.webp`: compressed from Poly Haven's [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02), CC0.
- `concrete-road-barrier-polyhaven.glb`: Poly Haven's [Concrete Road Barrier 02](https://polyhaven.com/a/concrete_road_barrier_02), CC0, by Amal Kumar. Downloaded as the 1K glTF, verified against the API MD5 hashes, then simplified and packed with 512px WebP textures using glTF Transform. Used as instanced barrier sections beside the start straight on full-detail street circuits (Monaco and Las Vegas); the lightweight procedural wall remains on mobile.
- `start-finish-gantry-innerscene.glb`: [Start / finish gantry with light panel](https://www.innerscene.com/tools/library/3d-parts/start-finish-gantry-with-light-panel-no-text-74f1ce8a), an original Innerscene model released under CC0. Downloaded as GLB, removed the separate painted start-line meshes (Lapdle already paints its own line), then simplified and quantized with glTF Transform: 558 KB to 232 KB. The full-detail 3D lap uses the truss and unlit lights on every circuit; the lightweight scene retains the existing gantry. Imola's circuit sign stays on the imported truss.
- `overcast-soil-puresky-polyhaven.jpg`: 2048 px review texture derived from Poly Haven's [Overcast Soil Pure Sky HDRI](https://polyhaven.com/a/overcast_soil_puresky), CC0. Used by the local Spa onboard comparison.

The downloaded files are static assets in the project. The running site does not request either source's API.
