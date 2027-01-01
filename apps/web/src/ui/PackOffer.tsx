import { type ReactNode, useState } from "react";
import { LANG, t, withLang } from "../i18n";
import { COLOURS } from "../community";
import { HOLIDAY_LIVERIES } from "../game/holiday";
import { OWN_LOOKS } from "../game3d/garage";
import { signedIn } from "../online";
import { PACKS, type PackId, allCars, keptCar, wantPack } from "../shop";

export const euro = (n: number) => new Intl.NumberFormat(LANG === "es" ? "es" : "en-IE", { style: "currency", currency: "EUR" }).format(n);

/** What's in it, each thing with its picture. */
function Contents({ pack }: { pack: PackId }) {
  const dots = (colours: (string | undefined)[]) => <span className="gar-dots">{colours.map((c) => c && <i key={c} style={{ background: c }} />)}</span>;
  const list: { name: string; look: ReactNode }[] =
    pack === "christmas"
      ? [
          ...HOLIDAY_LIVERIES.map((l) => ({ name: t(l.name), look: dots([l.paint, l.paint2]) })),
          ...COLOURS.filter((c) => c.box).map((c) => ({ name: t(c.name), look: dots([c.swatch ?? c.hex]) })),
        ]
      : [
          { name: t("The car"), src: `garage-${pack}` },
          { name: t("Nose and front wing"), src: `pack-nose-${pack}` },
          { name: t("Rear wing"), src: `pack-rearWing-${pack}` },
          { name: t("Rims"), src: `pack-rims-${pack}` },
        ]
          .map(({ name, src }): { name: string; look: ReactNode } => ({ name, look: <img src={`/cars/${src}.webp`} alt="" /> }))
          .concat({ name: t("Its own colours"), look: dots([OWN_LOOKS[pack].paint, OWN_LOOKS[pack].paint2, OWN_LOOKS[pack].paint3]) });
  return (
    <ul className="gar-pack" aria-label={t("In the pack")}>
      {list.map((x) => (
        <li key={x.name}>
          {x.look}
          <span>{x.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** The pack that is being tried on: what's in it and what it costs. Signing in comes back to the same pack. */
export function PackOffer({ pack, onBack }: { pack: PackId; onBack: () => void }) {
  const [asked, setAsked] = useState(false);
  const christmas = pack === "christmas";
  const kept = !signedIn() && keptCar() === pack;
  const all = christmas ? null : allCars();
  /** (the payment itself comes later: nothing here can charge anyone) */
  const buy = (label: string, className: string) =>
    signedIn() ? (
      <button type="button" className={className} onClick={() => setAsked(true)}>
        {label}
      </button>
    ) : (
      <a className={className} href={withLang("/login")} onClick={() => wantPack(pack)}>
        {label}
      </a>
    );
  return (
    <div className="gar-offer">
      <p className="wide text-[20px] leading-tight text-paint">{christmas ? t("Christmas pack") : t("{year} pack", { year: pack })}</p>
      <p>
        {kept
          ? t("This was your car before the shop. Sign in and it stays yours, free.")
          : christmas
            ? t("Six liveries and three line colours from December 2026.")
            : t("Everything below. The parts fit your other cars too.")}
      </p>
      <Contents pack={pack} />
      <div className="gar-buys">
        {kept ? buy(t("Sign in and keep it"), "gar-go") : buy(t("Unlock it · {price}", { price: euro(PACKS[pack].price) }), "gar-go")}
        {all && buy(all.rest ? t("The rest of the six cars · {price}", { price: euro(all.price) }) : t("All six cars · {price}", { price: euro(all.price) }), "gar-tool text-[15px] font-semibold")}
        <button type="button" className="gar-tool text-[15px] font-semibold" onClick={onBack}>
          {t("Put mine back")}
        </button>
      </div>
      <p className="text-[13px]" role="status">
        {asked ? t("Buying isn't open yet. Nothing was charged.") : all ? t("The six cars from 1988 to 2023. Cars added later aren't included.") : ""}
      </p>
    </div>
  );
}
