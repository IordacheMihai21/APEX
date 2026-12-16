import { useEffect, useState } from "react";
import { Trophy } from "@phosphor-icons/react";
import { DRIVERS, type Picks, type Question, type Tally, TEAMS, fetchTally, myPicks, pickName, predictionsOpen, savePicks } from "../modes/predictions";
import { primaryBtn } from "./styles";
import { t } from "../i18n";

const QUESTIONS: [Question, string][] = [
  ["champion", "Drivers' champion"],
  ["team", "Constructors' champion"],
  ["first", "Winner of the first race"],
];
const select = "h-11 w-full border border-line bg-night px-2 text-[15px] text-paint focus:border-paint focus:outline-none";

/** 2027 predictions: three picks before the season starts, and what everyone else picked. */
export function Predictions() {
  const saved = myPicks();
  const [picks, setPicks] = useState<Picks>(saved ?? { champion: "", team: "", first: "" });
  const [state, setState] = useState<"idle" | "saving" | "ok" | "noplay" | "failed">(saved ? "ok" : "idle");
  const [tally, setTally] = useState<Tally | null>(null);
  const open = predictionsOpen();
  useEffect(() => {
    if (state === "ok") void fetchTally().then(setTally);
  }, [state]);
  const ready = picks.champion && picks.team && picks.first;
  const save = async () => {
    setState("saving");
    const r = await savePicks(picks);
    setState(r === "ok" || r === "locked" ? "ok" : r === "noplay" ? "noplay" : "failed");
  };
  return (
    <div>
      <h3 className="wide flex items-center gap-2 text-[15px] text-paint uppercase">
        <Trophy aria-hidden="true" weight="bold" className="text-[#e8c15a]" />
        {t("2027 predictions")}
      </h3>
      <p className="mt-1 text-[13px] text-steel">
        {open ? t("Pick the champions and the first winner before the season starts. You can change them until the first practice on 12 March.") : t("The picks closed at the first practice of 2027.")}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {QUESTIONS.map(([q, label]) => (
          <label key={q} className="block">
            <span className="caption mb-1 block">{t(label)}</span>
            <select
              className={select}
              value={picks[q]}
              disabled={!open}
              onChange={(e) => {
                setPicks({ ...picks, [q]: e.target.value });
                setState("idle");
              }}
            >
              <option value="">{t("Pick one")}</option>
              {(q === "team" ? TEAMS : DRIVERS).map(([id, name]) => (
                <option key={id} value={id}>
                  {id === "other" ? t(name) : name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {open && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className={primaryBtn} disabled={!ready || state === "saving" || state === "ok"} onClick={() => void save()}>
            {state === "ok" ? t("Saved") : t("Lock in my picks")}
          </button>
          {state === "noplay" && <p className="text-[13px] text-kerb">{t("Play any daily game first, then lock in your picks.")}</p>}
          {state === "failed" && <p className="text-[13px] text-kerb">{t("Couldn't save. Check your connection and try again.")}</p>}
        </div>
      )}
      {tally && (
        <ul className="mt-3 grid gap-3 sm:grid-cols-3" aria-label={t("What everyone picked")}>
          {QUESTIONS.map(([q, label]) => (
            <li key={q}>
              <span className="caption block">{t(label)}</span>
              {tally[q].map((r) => (
                <span key={r.pick} className="mt-1 block text-[13px] text-paint">
                  <span className="relative block h-6 overflow-hidden border border-line">
                    <span className="absolute inset-y-0 left-0 bg-[#e0b33c]/35" style={{ width: `${r.share}%` }} />
                    <span className="relative flex h-full items-center justify-between px-2">
                      <span className="truncate">{r.pick === "other" ? t("Someone else") : pickName(q, r.pick)}</span>
                      <span className="num">{r.share}%</span>
                    </span>
                  </span>
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
