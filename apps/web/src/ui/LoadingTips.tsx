import { useEffect, useState } from "react";
import { t } from "../i18n";

/** Shown while the 3D lap loads after Lights out: a tip for the game or an F1 fact, a new one every few seconds. */
const TIPS: [string, string][] = [
  ["Tip", "A late apex means turning in later and getting back on the power sooner. It pays most before a long straight."],
  ["Tip", "Fine-tune moves one point of your line at a time. Slow corners are where small changes gain the most."],
  ["Tip", "Early apex, Classic or Late apex sets a whole corner at once: start from one, then fine-tune."],
  ["Tip", "The ghost car runs the leader's line. Watch where it pulls away from you."],
  ["Tip", "In the garage you can paint your car and pick its number."],
  ["F1 fact", "In qualifying the timed lap is a flying lap: drivers cross the line already at full speed."],
  ["F1 fact", "Monaco is the shortest lap on the calendar, about 3.3 km. Spa is the longest, just over 7 km."],
  ["F1 fact", "Suzuka is the only figure-of-eight circuit on the calendar: the track crosses over itself on a bridge."],
  ["F1 fact", "Interlagos is one of the few circuits raced anticlockwise."],
  ["F1 fact", "Monza is the fastest lap of the year: pole laps average well over 240 km/h."],
  ["F1 fact", "Pole position goes to the single fastest lap, timed to a thousandth of a second."],
];

export function LoadingTips({ onSkip }: { onSkip: () => void }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => {
    const id = setInterval(() => setI((k) => (k + 1) % TIPS.length), 3500);
    return () => clearInterval(id);
  }, []);
  const [kind, text] = TIPS[i];
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-night px-6" role="status" aria-live="polite">
      <div className="w-full max-w-[440px]">
        <p className="text-[13px] font-semibold text-ink">{t("Loading the circuit in 3D…")}</p>
        <div className="mt-3 h-1 overflow-hidden bg-graphite">
          <div className="h-full w-1/3 animate-[loadbar_1.2s_ease-in-out_infinite] bg-ink" />
        </div>
        <p className="mt-8 text-[12px] font-bold tracking-[0.12em] text-steel uppercase">{t(kind)}</p>
        <p key={i} className="mt-2 min-h-[4.5em] text-[18px] leading-snug text-paint">{t(text)}</p>
        <button onClick={onSkip} className="mt-6 text-[14px] text-steel underline decoration-line underline-offset-4 hover:text-paint">
          {t("Race on the map instead")}
        </button>
      </div>
    </div>
  );
}
