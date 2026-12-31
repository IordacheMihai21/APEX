import { useState } from "react";
import { LANG, t, withLang } from "../i18n";
import { signedIn } from "../online";
import { PACKS, type PackId, allCars, keptCar, wantPack } from "../shop";

export const euro = (n: number) => new Intl.NumberFormat(LANG === "es" ? "es" : "en-IE", { style: "currency", currency: "EUR" }).format(n);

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
            : t("The car, its nose and front wing, its rear wing, its rims and its classic colours. The parts fit your other cars too.")}
      </p>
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
