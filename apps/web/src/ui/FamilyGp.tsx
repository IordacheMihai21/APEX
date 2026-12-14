import { useState } from "react";
import { FAMILY_MAX, FAMILY_RUNS, type Family, familyNames, familyPodium, familyShare } from "../modes/familyGp";
import { shareLink } from "../shareLink";
import { shareOrCopy } from "./ShareDay";
import { primaryBtn, secondaryBtn } from "./styles";
import { t } from "../i18n";

const input = "h-11 w-full border border-line bg-night px-3 text-[15px] text-paint placeholder:text-steel/60 focus:border-paint focus:outline-none";

/** Who is playing: two to six names, typed on the one phone. */
export function FamilySetup({ onStart, onCancel }: { onStart: (names: string[]) => void; onCancel: () => void }) {
  const [names, setNames] = useState(["", ""]);
  const ready = familyNames(names).length >= 2;
  return (
    <form
      className="rise mt-4 border border-line bg-board/70 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onStart(familyNames(names));
      }}
    >
      <p className="wide text-[18px] text-paint">{t("Family GP")}</p>
      <p className="mt-1 text-[14px] text-steel">
        {t("One phone, the same corner, {n} runs each. Pass the phone round and the best run wins. Nothing is saved.", { n: FAMILY_RUNS })}
      </p>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2">
        {names.map((n, i) => (
          <li key={i}>
            <label className="sr-only" htmlFor={`fam-${i}`}>
              {t("Driver {n}", { n: i + 1 })}
            </label>
            <input
              id={`fam-${i}`}
              className={input}
              value={n}
              maxLength={16}
              autoComplete="off"
              placeholder={t("Driver {n}", { n: i + 1 })}
              onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
            />
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className={primaryBtn} disabled={!ready}>
          {t("Start the Family GP")}
        </button>
        {names.length < FAMILY_MAX && (
          <button type="button" className={secondaryBtn} onClick={() => setNames([...names, ""])}>
            {t("Add a driver")}
          </button>
        )}
        <button type="button" className={secondaryBtn} onClick={onCancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}

/** The result: everyone's best run, gold, silver and bronze first. */
export function FamilyPodium({ family, corner, onAgain, onEnd }: { family: Family; corner: string; onAgain: () => void; onEnd: () => void }) {
  const [copied, setCopied] = useState(false);
  const rows = familyPodium(family);
  const medal = ["bg-[#e0b33c] text-night", "bg-[#c7ccd1] text-night", "bg-[#b0703c] text-night"];
  return (
    <section className="rise mt-5 border border-line bg-board/70 p-4" aria-label={t("Family GP podium")}>
      <p className="wide text-[22px] text-paint">{t("Family GP podium")}</p>
      <p className="text-[13px] text-steel">{corner}</p>
      <ol className="mt-3 space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.name + i} className="flex items-center gap-3">
            <span className={`wide grid h-9 w-9 shrink-0 place-items-center text-[16px] ${medal[i] ?? "border border-line text-steel"}`}>{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[16px] text-paint">{r.name}</span>
            <span className="wide num text-[18px] text-paint">
              {r.best} <span className="text-[12px] text-steel">{t("pts")}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={primaryBtn} onClick={onAgain}>
          {t("Rematch")}
        </button>
        <button className={secondaryBtn} onClick={async () => setCopied(await shareOrCopy(familyShare(family, corner, shareLink("/make-the-corner", "family-gp")), "family-gp"))}>
          {copied ? t("Copied") : t("Share the podium")}
        </button>
        <button className={secondaryBtn} onClick={onEnd}>
          {t("End the Family GP")}
        </button>
      </div>
    </section>
  );
}
