/** Open aerial photos (docs/DATA_SOURCES.md) as web map tiles, 256 pixels each. */

const E = 20037508.342789244;
/** a map server's picture of one web map tile */
const wms = (base: string, layer: string) => (x: number, y: number, z: number) => {
  const side = (2 * E) / 2 ** z;
  return `${base}service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&crs=EPSG:3857&bbox=${[x * side - E, E - (y + 1) * side, (x + 1) * side - E, E - y * side].join(",")}&width=256&height=256&format=image/jpeg`;
};
export const TILES: Record<string, (x: number, y: number, z: number) => string> = {
  austin: (x, y, z) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`,
  barcelona: wms("https://www.ign.es/wms-inspire/pnoa-ma?", "OI.OrthoimageCoverage"),
  imola: wms("https://servizigis.regione.emilia-romagna.it/wms/rer2022_rgb?", "RER2022_RGB"),
  spa: wms("https://geoservices.wallonie.be/arcgis/services/IMAGERIE/ORTHO_LAST/MapServer/WMSServer?", "0"),
  "red-bull-ring": (x, y, z) => `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`,
  zandvoort: (x, y, z) => `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg`,
  interlagos: wms("https://raster.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wms?", "ORTO_RGB_2020"),
};

export async function getPicture(url: string): Promise<Buffer> {
  for (let n = 0; ; n++) {
    const r = await fetch(url, { headers: { "user-agent": "track-builder/1.0" }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    const body = r?.ok && r.headers.get("content-type")?.startsWith("image/") ? Buffer.from(await r.arrayBuffer()) : null;
    if (body) return body;
    if (n === 3) throw new Error(`${url}: ${r?.status}`);
    await new Promise((ok) => setTimeout(ok, 1500 * (n + 1)));
  }
}
