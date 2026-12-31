import { t } from "../i18n";
import { CAR_F1_CREDIT } from "../game3d/carF1";

/** Who made what the 3D corner is built from (their licences ask for it). */
export function CornerCredit() {
  return (
    <p className="mt-6 px-4 text-center text-[12px] text-steel">
      {t("Car:")}{" "}
      <a className="underline decoration-line underline-offset-4 hover:text-paint" href={CAR_F1_CREDIT[0].url} target="_blank" rel="noreferrer">
        {CAR_F1_CREDIT[0].title}
      </a>{" "}
      {t("by {author} ({license}), simplified and repainted. Surroundings:", { author: CAR_F1_CREDIT[0].author, license: CAR_F1_CREDIT[0].license })} ©{" "}
      <a className="underline decoration-line underline-offset-4 hover:text-paint" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap
      </a>{" "}
      {t("contributors (ODbL). Terrain:")}{" "}
      <a className="underline decoration-line underline-offset-4 hover:text-paint" href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">
        Terrain Tiles
      </a>{" "}
      {t("(SRTM, USGS 3DEP, Copernicus EU-DEM and others)")}
    </p>
  );
}
