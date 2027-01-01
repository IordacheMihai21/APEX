import { type ReactNode, useState } from "react";
import { LANG, t, withLang } from "../i18n";
import { COLOURS } from "../community";
import { HOLIDAY_LIVERIES } from "../game/holiday";
import { type Due, type Garage, OWN_LOOKS, PIECE_YEARS } from "../game3d/garage";
import { signedIn } from "../online";
import { PACKS, type PackId, allCars, keptCar, owns, want } from "../shop";
import { Check, Locked } from "./icons";

export const euro = (n: number) => new Intl.NumberFormat(LANG === "es" ? "es" : "en-IE", { style: "currency", currency: "EUR" }).format(n);

export const dots = (colours: (string | undefined)[]) => <span className="gar-dots">{colours.map((c) => c && <i key={c} style={{ background: c }} />)}</span>;

/** What's in it, each thing with its picture. */
function Contents({ pack }: { pack: PackId }) {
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

export const packName = (pack: PackId) => (pack === "christmas" ? t("Christmas pack") : t("{year} pack", { year: pack }));

/** The reckoning: what on the car is free or theirs, what is still to be bought and in which pack. Signing in comes back to the same car. */
export function CarBill({ g, due, onBack, onWork, ready }: { g: Garage; due: Due[]; onBack: () => void; onWork: () => void; ready: boolean }) {
  const [asked, setAsked] = useState(false);
  const packs = [...new Set(due.map((d) => d.pack))];
  const all = packs.some((p) => p !== "christmas") ? allCars() : null;
  const total = packs.reduce((sum, p) => sum + PACKS[p].price, 0);
  const keeps = (p: PackId) => !signedIn() && keptCar() === p;
  /** (the payment itself comes later: nothing here can charge anyone) */
  const buy = (label: string, className: string) =>
    signedIn() ? (
      <button type="button" className={className} onClick={() => setAsked(true)}>
        {label}
      </button>
    ) : (
      <a className={className} href={withLang("/login")} onClick={() => want(g)}>
        {label}
      </a>
    );
  const own = (part: string, item: string) => (PIECE_YEARS.some((y) => y === part) && owns(`${item}:${part}`) ? t("Already yours") : t("Free"));
  /** an old car's own piece comes with the car */
  const its = (part: string, item: string) => (g.model !== "2026" && (part === "2026" || part === "own" || part === g.model) ? t("Comes with the car") : own(part, item));
  const lines: { what: Due["what"]; name: string; has: string }[] = [
    { what: "car", name: `${t("Car")} ${g.model}`, has: own(g.model, "car") },
    { what: "livery", name: t("Colours"), has: t("Free") },
    { what: "frontWing", name: t("Nose and front wing"), has: its(g.parts.frontWing, "nose") },
    { what: "rearWing", name: t("Rear wing"), has: its(g.parts.rearWing, "rearWing") },
    { what: "rim", name: t("Rims"), has: its(g.parts.rim, "rims") },
  ];
  return (
    <div className="gar-offer">
      <p className="wide text-[20px] leading-tight text-paint">{t("On this car")}</p>
      <ul className="gar-bill">
        {lines.map(({ what, name, has }) => {
          const pack = due.find((d) => d.what === what)?.pack;
          return (
            <li key={what} data-due={!!pack}>
              {pack ? <Locked className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              <span>{name}</span>
              <b>{pack ? packName(pack) : has}</b>
            </li>
          );
        })}
      </ul>
      <p className="text-[13px]">{t("The rest is free: tyres, engine, number and name.")}</p>
      {packs.length > 1 && <p className="mt-2 font-semibold text-paint">{t("To buy, {n} packs: {price}", { n: packs.length, price: euro(total) })}</p>}
      {packs.map((pack) => (
        <section key={pack}>
          <p className="wide mt-4 text-[17px] leading-tight text-paint">{packName(pack)}</p>
          <p>
            {keeps(pack)
              ? t("This was your car before the shop. Sign in and it stays yours, free.")
              : pack === "christmas"
                ? t("Six liveries and three line colours from December 2026.")
                : t("Everything below. The parts fit your other cars too.")}
          </p>
          <Contents pack={pack} />
          <div className="gar-buys">{keeps(pack) ? buy(t("Sign in and keep it"), "gar-go") : buy(t("Unlock it · {price}", { price: euro(PACKS[pack].price) }), "gar-go")}</div>
        </section>
      ))}
      <div className="gar-buys gar-ways">
        <button type="button" className="gar-tool text-[15px] font-semibold" disabled={!ready} onClick={onWork}>
          {t("Customise")}
        </button>
        <button type="button" className="gar-tool text-[15px] font-semibold" onClick={onBack}>
          {t("Take off what isn't mine")}
        </button>
        {all && buy(all.rest ? t("The rest of the six cars · {price}", { price: euro(all.price) }) : t("All six cars · {price}", { price: euro(all.price) }), "gar-tool text-[15px] font-semibold")}
      </div>
      {all && <p className="text-[13px]">{t("The six cars from 1988 to 2023. Cars added later aren't included.")}</p>}
      <p className="text-[13px]" role="status">
        {asked ? t("Buying isn't open yet. Nothing was charged.") : t("You can try anything. What isn't bought comes off when you close the garage.")}
      </p>
    </div>
  );
}
