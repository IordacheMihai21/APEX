import { useEffect, useState } from "react";
import { t } from "../i18n";
import { track } from "../analytics";
import { grantExtraLife } from "../games/extraLife";
import { dateKey } from "../modes/daily";
import { secondaryBtn } from "./styles";

const preview = typeof location !== "undefined" && new URLSearchParams(location.search).get("ads") === "preview";
// shortcut: only a test ad, in development or with ?ads=preview; swap in Ezoic's rewarded unit once the account is approved
export const REWARDED_ON = import.meta.env.DEV || preview;
const TEST_AD_S = 5;

/** After a lost daily game: watch an ad, get one more go at today's round. */
export function ExtraLifeOffer({ game, label, onGranted }: { game: string; label: string; onGranted: () => void }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (left === null) return;
    if (left > 0) {
      const id = setTimeout(() => setLeft(left - 1), 1000);
      return () => clearTimeout(id);
    }
    setLeft(null);
    grantExtraLife(game, dateKey());
    track("Extra life", { game });
    onGranted();
  }, [left, game, onGranted]);
  if (!REWARDED_ON) return null;
  return (
    <div className="mt-4 border border-[#e8c15a]/60 px-3 py-3">
      {left === null ? (
        <>
          <p className="text-[14px] text-paint">{t("Not your day? Watch a short ad for one more go.")}</p>
          <button className={`${secondaryBtn} mt-2 w-full`} onClick={() => setLeft(TEST_AD_S)}>
            {label}
          </button>
        </>
      ) : (
        <p className="py-4 text-center text-[14px] text-steel" role="status">
          {t("Test ad: your extra life in {n} s", { n: left })}
        </p>
      )}
    </div>
  );
}
