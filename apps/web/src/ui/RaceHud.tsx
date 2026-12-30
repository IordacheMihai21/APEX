import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { SectorTime, SectorTone, Snapshot } from "../game/game";
import type { Grade, GroupGrade } from "../modes/grading";
import { Gantry } from "./Gantry";
import { HaloDial } from "./HaloDial";
import { lapTime } from "./format";
import { secondaryBtn } from "./styles";

const SPLIT_TEXT: Record<Grade, string> = { purple: "text-purple", green: "text-green", yellow: "text-yellow", red: "text-kerb" };

/** A short haptic tick where the device supports it (phones); silent elsewhere. */
const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
};

/** Broadcast split: the group just cleared and its gap, in its sector colour, for a moment. */
function useSplit(s: Snapshot) {
  const [split, setSplit] = useState<GroupGrade | null>(null);
  const seen = useRef(0);
  useEffect(() => {
    if (s.phase !== "race") {
      seen.current = 0;
      return;
    }
    // the lap was moved back: the splits after it come up again
    seen.current = Math.min(seen.current, s.revealed);
    if (s.revealed > seen.current && s.grades) {
      const g = s.grades[s.revealed - 1];
      seen.current = s.revealed;
      setSplit(g);
      if (g.grade === "purple" && !s.demo && !s.replay) buzz(35);
      const timer = setTimeout(() => setSplit((cur) => (cur === g ? null : cur)), 1600);
      return () => clearTimeout(timer);
    }
  }, [s.phase, s.revealed, s.grades, s.demo]);
  return s.phase === "race" ? split : null;
}

const SECTOR_BG: Record<SectorTone, string> = { purple: "bg-purple", green: "bg-green", yellow: "bg-yellow" };
const SECTOR_TEXT: Record<SectorTone, string> = { purple: "text-purple", green: "text-green", yellow: "text-yellow" };

/**
 * S1 / S2 / S3 as the broadcast shows them: an empty cell until the car
 * crosses the sector line, then the sector time over a bar in its colour
 * (purple = the perfect lap's, green = personal best, yellow = slower).
 */
export function SectorCells({ sectors }: { sectors: SectorTime[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {[0, 1, 2].map((k) => {
        const x = sectors[k];
        return (
          <div key={k} className="px-1.5 pt-1 pb-1.5">
            <span className={`block h-[3px] ${x ? `sector-in ${SECTOR_BG[x.tone]}` : "bg-graphite"}`} />
            <span className="mt-1 flex items-baseline justify-between gap-1">
              <span className="text-[11px] font-bold text-steel [font-stretch:80%]">S{k + 1}</span>
              <span className={`num text-[14px] font-bold ${x ? SECTOR_TEXT[x.tone] : "text-steel/40"}`}>{x ? (x.ms / 1000).toFixed(3) : "-"}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

const signed = (ms: number, digits: number) => `${ms > 0 ? "+" : "−"}${(Math.abs(ms) / 1000).toFixed(digits)}`;

/**
 * The timing strip, one line on the header's lower edge so the picture stays free: the lap clock, the gap to the
 * target (for a moment, the split of the corner just cleared) and the three sectors.
 */
function TimingStrip({ s, split }: { s: Snapshot; split: GroupGrade | null }) {
  const d = s.liveDeltaMs;
  const lap = s.demo ? (s.vsLeader ? t("Your lap vs the leader") : t("Perfect lap")) : s.replay ? t("Lap replay") : `${t("Lap")} ${s.lapsUsed + 1}${s.lapLimit !== null ? `/${s.lapLimit}` : ""}`;
  const small = "block truncate text-[11px] leading-[14px] font-semibold text-steel [font-stretch:85%]";
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto grid max-w-[460px] grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.5fr)] items-end gap-3 bg-night/80 px-3 pt-1 pb-1.5">
      <div>
        <span className={small}>{lap}</span>
        <span className="wide num block text-[19px] leading-[22px] text-paint">{lapTime(s.raceTimeMs)}</span>
      </div>
      <div key={split?.name ?? "gap"} className={split ? "split-in" : ""}>
        <span className={`${small} ${split ? "!text-paint" : ""}`}>{split ? split.name : t("To {target}", { target: t(s.paceLabel) })}</span>
        <span className={`num block text-[16px] leading-[22px] font-bold ${split ? SPLIT_TEXT[split.grade] : d <= 0 ? "text-green" : "text-paint"}`}>{split ? signed(split.deltaMs, 3) : signed(d, 2)}</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 pb-[3px]">
        {[0, 1, 2].map((k) => {
          const x = s.sectors[k];
          return (
            <div key={k} className="text-center">
              <span className={`num block text-[12px] leading-[18px] font-bold ${x ? SECTOR_TEXT[x.tone] : "text-steel"}`}>{x ? (x.ms / 1000).toFixed(1) : `S${k + 1}`}</span>
              <span className={`block h-[3px] ${x ? `sector-in ${SECTOR_BG[x.tone]}` : "bg-paint/25"}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** `onSkip`: left out in 3D, whose own controls carry the Skip button. */
export function RaceHud({ s, onSkip }: { s: Snapshot; onSkip?: () => void }) {
  const [lightsOut, setLightsOut] = useState(false);
  const split = useSplit(s);
  const prev = useRef(s.phase);
  useEffect(() => {
    if (prev.current === "lights" && s.phase === "race") {
      buzz(20);
      setLightsOut(true);
      const timer = setTimeout(() => setLightsOut(false), 900);
      prev.current = s.phase;
      return () => clearTimeout(timer);
    }
    prev.current = s.phase;
  }, [s.phase]);

  const racing = s.phase === "race";
  // moving: the race, or the 3D run-up to the line under the lights (on the map the car waits on the grid)
  const moving = racing || (s.phase === "lights" && s.raceSpeedKmh > 0);
  const speed = moving ? Math.round(s.raceSpeedKmh) : 0;

  return (
    <>
      <TimingStrip s={s} split={split} />

      {/* start lights */}
      {(s.phase === "lights" || lightsOut) && (
        // phones: smaller, in the open middle of the screen: below the lap box, well above the car on the grid
        <div className="pointer-events-none absolute inset-x-0 top-[28%] flex flex-col items-center gap-4 max-[719px]:top-[30%] max-[719px]:gap-2">
          <span className="max-[719px]:hidden">
            <Gantry lit={s.phase === "lights" ? s.lights : 0} size="lg" />
          </span>
          <span className="min-[720px]:hidden">
            <Gantry lit={s.phase === "lights" ? s.lights : 0} size="md" />
          </span>
          {lightsOut && <p className="slam wide text-[26px] max-[719px]:text-[18px] uppercase tracking-[0.04em] text-paint [text-shadow:0_2px_14px_rgba(0,0,0,0.85)]">{t("Lights out")}</p>}
        </div>
      )}

      {/* the speedometer: on a phone under the car; on a wide screen, where the car reaches the bottom edge, in the corner */}
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 px-2 min-[720px]:pb-3 ${onSkip ? "pb-[calc(max(12px,env(safe-area-inset-bottom))+38px)] [@media(max-height:460px)]:pb-3" : "pb-[max(8px,env(safe-area-inset-bottom))]"}`}>
        <HaloDial speed={speed} gear={moving ? s.drive.gear : "N"} leds={moving ? s.drive.leds : 0} shift={moving && s.drive.shift} brake={s.brake} throttle={s.throttle} />
      </div>
      {onSkip && (
        <button className={`${secondaryBtn} absolute right-2 bg-night/85 bottom-[max(12px,env(safe-area-inset-bottom))] max-[520px]:px-3 max-[520px]:py-1.5 max-[520px]:text-[13px]`} onClick={onSkip}>
          {t("Skip")}
        </button>
      )}
    </>
  );
}
