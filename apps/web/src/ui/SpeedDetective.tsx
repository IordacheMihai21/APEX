import { useEffect, useMemo, useRef, useState } from "react";
import type { Condition } from "@apex/engine";
import { t } from "../i18n";
import { GameAbout } from "../content/GameAbout";
import { gameFinished, gameStarted } from "../games/events";
import { dailyNumber } from "../modes/daily";
import { type Case, type CaseRecord, MAX_POINTS, MAX_SPEED, MIN_SPEED, NEW_CASE, TOLERANCE, TRIES, band, caseOver, casePoints, caseResult, caseShare, dailyCase, dayCase, detectiveStats, gapOf, layOut, practiceCase, saveCase, tryOut, tryPoints } from "../modes/detective";
import type { CornerData } from "../modes/makeCorner";
import { cornerLabel } from "../modes/makeCornerDay";
import { shareLink } from "../shareLink";
import { AdBelow } from "./Ads";
import CaseScene, { type Look } from "./CaseScene";
import { CornerCredit } from "./CornerCredit";
import { FinishCard } from "./FinishCard";
import { HowToPlay } from "./HowToPlay";
import { NextToday } from "./NextToday";
import { Down, LowDownforce, Rain, Up } from "./icons";
import { primaryBtn, secondaryBtn } from "./styles";

const files = import.meta.glob<CornerData>("../game/corners/*-*.json", { import: "default" });

const CAR: Record<Condition, string> = { dry: "Dry track, normal wings", wet: "Wet track, normal wings", lowdf: "Dry track, low downforce" };
const LOOKS: [Look, string][] = [
  ["all", "Whole scene"],
  ["marks", "Brake marks"],
  ["car", "The car"],
];
const START = 280;
const clamp = (v: number) => Math.max(MIN_SPEED, Math.min(MAX_SPEED, v));
/** where a speed is on the slider, whose thumb is 30 px wide */
const onSlider = (v: number) => {
  const u = (v - MIN_SPEED) / (MAX_SPEED - MIN_SPEED);
  return `calc(15px + ${u} * (100% - 30px))`;
};

/**
 * The Speed Detective: a car went straight on at a real corner, and its marks and the place it stopped are there in 3D.
 * How fast did it arrive? The player sets a speed, sends their own car down the same road and sees where that one stops.
 */
export function SpeedDetective() {
  const [mode, setMode] = useState<"daily" | "practice">(() => (caseOver(dayCase()) ? "practice" : "daily"));
  const [today, setToday] = useState(dayCase);
  const [practice, setPractice] = useState<{ c: Case; r: CaseRecord }>(() => ({ c: practiceCase(), r: NEW_CASE }));
  const day = useMemo(() => dailyCase(), []);
  const kase = mode === "daily" ? day : practice.c;
  const rec = mode === "daily" ? today : practice.r;
  const [loaded, setLoaded] = useState<{ id: string; data: CornerData } | null>(null);
  const [speed, setSpeed] = useState(() => dayCase().tries.at(-1) ?? START);
  const [look, setLook] = useState<Look>("all");
  const [run, setRun] = useState<{ kmh: number; both: boolean; again: boolean } | null>(null);
  const [wall, setWall] = useState(false);
  const [ready, setReady] = useState(false);
  const [finish, setFinish] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void files[`../game/corners/${kase.corner.id}.json`]().then((data) => live && setLoaded({ id: kase.corner.id, data }));
    return () => {
      live = false;
    };
  }, [kase.corner.id]);
  const data = loaded?.id === kase.corner.id ? loaded.data : null;
  const scene = useMemo(() => (data ? layOut(data, kase) : null), [data, kase]);

  // while a try is being driven, the panel still shows the ones before it
  const shown = useMemo(() => (scene ? rec.tries.slice(0, run && !run.again ? -1 : undefined).map((kmh) => ({ kmh, gap: gapOf(kase, scene, kmh) })) : []), [scene, rec, run, kase]);
  const marks = useMemo(() => (scene ? shown.map(({ kmh, gap }) => ({ kmh, stop: scene.stopS + gap })) : []), [shown, scene]);
  const over = caseOver(rec);
  const told = over && (!run || run.again);
  const missed = shown.length;
  const last = shown.at(-1);
  const where = cornerLabel(kase.corner);

  const send = (kmh: number, both: boolean, again = false) => {
    setRun({ kmh, both, again });
    stage.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const test = () => {
    if (!scene || over) return;
    gameStarted("speed-detective", mode);
    const r = tryOut(rec, speed, scene.speed);
    if (mode === "daily") {
      setToday(r);
      saveCase(r);
    } else setPractice({ ...practice, r });
    counted.current = !caseOver(r);
    send(speed, caseOver(r));
  };
  // the game counts as finished once the answer has been on screen a moment: the name prompt that follows would cover it
  const counted = useRef(true);
  const ran = (hitBarrier: boolean) => {
    setRun(null);
    setWall(hitBarrier);
    setLook("gap");
    if (counted.current) return;
    counted.current = true;
    setTimeout(() => gameFinished("speed-detective", mode, { score: String(casePoints(rec)), tries: rec.tries.length }), 2500);
  };
  const show = (m: "daily" | "practice", fresh = false) => {
    const r = m === "daily" ? today : fresh ? NEW_CASE : practice.r;
    if (fresh) setPractice({ c: practiceCase(practice.c.corner.id), r });
    setMode(m);
    setSpeed(r.tries.at(-1) ?? START);
    setLook("all");
    setRun(null);
    setWall(false);
    setReady(false);
    setFinish(false);
  };

  const gapText = (gap: number) => (gap === 0 ? t("Same place") : gap > 0 ? t("{n} m too far", { n: gap }) : t("{n} m short", { n: -gap }));
  const hint = () => {
    if (!scene) return "";
    if (missed === 0) return t("The other car stopped {m} m after its brakes went on. How fast was it going?", { m: Math.round(scene.stopS - scene.brakeS) });
    if (missed === 1) return t("On a perfect lap a car gets here at {v} km/h.", { v: scene.usual });
    if (missed === 2) return t("Here, 10 km/h more carries the car about {m} m further.", { m: scene.per10 });
    const [a, b] = band(scene, missed === 3 ? 30 : 14);
    return t("It was between {a} and {b} km/h.", { a, b });
  };
  const st = detectiveStats();

  return (
    <div className="h-full overflow-y-auto">
      <div className="md:grid md:h-full md:max-h-[820px] md:min-h-[260px] md:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div ref={stage} className="relative h-[42dvh] min-h-[250px] bg-night md:h-auto md:min-h-0">
          {data && scene && (
            <CaseScene key={`${kase.corner.id}/${kase.condition}/${kase.pace}`} data={data} kase={kase} scene={scene} tries={marks} look={look} told={told} run={run} onRan={ran} onReady={() => setReady(true)} />
          )}
          <header className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-night/90 via-night/55 to-transparent px-4 pt-3 pb-8 [&_button]:pointer-events-auto">
            <div className="flex items-center justify-between gap-3">
              <h1 className="wide text-[clamp(20px,2.6vw,34px)] leading-none text-paint">{t("The Speed Detective")}</h1>
              <HowToPlay game="speed-detective" />
            </div>
            <p className="flex flex-wrap items-center gap-x-3 text-[14px] leading-snug text-paint">
              {where.corner}, {where.circuit}
              <span className="flex items-center gap-1.5 text-paint/80">
                {kase.condition === "wet" && <Rain className="h-4 w-4" />}
                {kase.condition === "lowdf" && <LowDownforce className="h-4 w-4" />}
                {t(CAR[kase.condition])}
              </span>
            </p>
          </header>
          {!run && ready && (
            <div role="group" aria-label={t("Views")} className="absolute bottom-3 left-3 flex bg-night/85">
              {[...LOOKS, ...(last ? ([["gap", "Your last try"]] as [Look, string][]) : [])].map(([id, name]) => (
                <button key={id} aria-pressed={look === id} onClick={() => setLook(id)} className={`min-h-11 px-3 text-[13px] font-semibold ${look === id ? "bg-paint text-night" : "text-paint"}`}>
                  {t(name)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-line bg-board px-4 pt-3 pb-4 max-md:border-t md:overflow-y-auto md:border-l md:px-5 md:pt-4 [@media(max-height:460px)]:!pt-2">
          <div className="flex items-center justify-between gap-3">
            <div role="radiogroup" aria-label={t("Mode")} className="inline-flex border border-line">
              {(["daily", "practice"] as const).map((m) => (
                <button key={m} role="radio" aria-checked={mode === m} onClick={() => mode !== m && show(m)} className={`px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${mode === m ? "bg-paint text-night" : "text-steel hover:text-paint"}`}>
                  {m === "daily" ? t("Daily #{n}", { n: dailyNumber() }) : t("Practice")}
                </button>
              ))}
            </div>
            {!told && <p className="num text-[13px] text-steel">{t("Try {n} of {total}", { n: Math.min(TRIES, missed + 1), total: TRIES })}</p>}
          </div>

          {!told && (
            <>
              <p key={missed} className="rise mt-3 text-[15px] leading-snug text-paint [@media(max-height:460px)]:mt-2 [@media(max-height:460px)]:text-[14px]" aria-live="polite">
                {last && <strong className="wide mb-1 block text-[18px] text-ink">{wall ? t("Too fast: into the barrier") : gapText(last.gap)}</strong>}
                {hint()}
              </p>
              <div className="mt-3 border-t border-line pt-3 [@media(max-height:460px)]:mt-2 [@media(max-height:460px)]:pt-2">
                <div className="flex items-center justify-between">
                  <button className={`${secondaryBtn} h-12 w-12 shrink-0 px-0 text-[20px] [@media(max-height:460px)]:h-11 [@media(max-height:460px)]:w-11`} aria-label={t("1 km/h slower")} disabled={!!run} onClick={() => setSpeed((v) => clamp(v - 1))}>
                    −
                  </button>
                  <p>
                    <span className="wide num text-[52px] leading-none [@media(max-height:460px)]:text-[36px] text-paint">{speed}</span> <span className="text-[15px] text-steel">km/h</span>
                  </p>
                  <button className={`${secondaryBtn} h-12 w-12 shrink-0 px-0 text-[20px] [@media(max-height:460px)]:h-11 [@media(max-height:460px)]:w-11`} aria-label={t("1 km/h faster")} disabled={!!run} onClick={() => setSpeed((v) => clamp(v + 1))}>
                    +
                  </button>
                </div>
                <input type="range" min={MIN_SPEED} max={MAX_SPEED} step={1} value={speed} disabled={!!run} onChange={(e) => setSpeed(clamp(Number(e.target.value)))} aria-label={t("Your guess, km/h")} className="trap-range mt-1 h-11 w-full" />
                {/* the tries so far, where they are on the slider */}
                <div className={`relative h-9 ${missed ? "" : "[@media(max-height:460px)]:hidden"}`} aria-hidden>
                  {shown.map(({ kmh, gap }, i) => (
                    <span key={i} className={`num absolute flex -translate-x-1/2 flex-col items-center text-[12px] leading-tight ${i === missed - 1 ? "text-paint" : "text-steel"}`} style={{ left: onSlider(kmh), top: 0 }}>
                      {gap < 0 ? <Up className="h-4 w-4 rotate-90" /> : <Down className="h-4 w-4 rotate-90" />}
                      {/* a later try close by keeps its number, this one only its arrow */}
                      {!shown.slice(i + 1).some((y) => Math.abs(y.kmh - kmh) < 18) && kmh}
                    </span>
                  ))}
                </div>
                <button className={`${primaryBtn} w-full`} disabled={!ready || !!run} onClick={test}>
                  {t("Send the car")}
                </button>
                <p className="mt-2 text-center text-[13px] text-steel">{t("Within {k} km/h solves it: {n} points now", { k: TOLERANCE, n: tryPoints(Math.min(TRIES, missed + 1)) })}</p>
              </div>
            </>
          )}

          {missed > (told ? 0 : 1) && (
            <ol className="mt-3 grid gap-1 border-t border-line pt-3 text-[14px]">
              {shown.map(({ kmh, gap }, i) => (
                <li key={i} className="flex items-baseline justify-between">
                  <span className="num text-paint">{kmh} km/h</span>
                  <span className={scene && Math.abs(kmh - scene.speed) <= TOLERANCE ? "text-green" : "text-steel"}>{gapText(gap)}</span>
                </li>
              ))}
            </ol>
          )}

          {told && scene && (
            <div className="rise mt-3 border-t border-line pt-3" aria-live="polite">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className={`wide text-[24px] leading-none ${rec.solved ? "text-green" : "text-kerb"}`}>{rec.solved ? t("Case solved") : t("Case lost")}</h2>
                <p className="wide num text-[22px] leading-none text-paint">
                  {casePoints(rec)} <span className="text-[13px] text-steel">{t("pts")}</span>
                </p>
              </div>
              <p className="mt-2 text-[15px] leading-snug text-paint">{t("It got here at {v} km/h. A perfect lap gets here at {u}.", { v: scene.speed, u: scene.usual })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={primaryBtn} onClick={() => (mode === "daily" ? setFinish(true) : show("practice", true))}>
                  {mode === "daily" ? t("See result") : t("Next case")}
                </button>
                <button className={secondaryBtn} disabled={!ready || !!run} onClick={() => send(rec.tries.at(-1)!, true, true)}>
                  {t("Watch again")}
                </button>
                {mode === "daily" && <NextToday />}
              </div>
            </div>
          )}
        </div>
      </div>

      <CornerCredit />
      <GameAbout id="speed-detective" />
      <AdBelow />

      {finish && mode === "daily" && over && scene && (
        <FinishCard
          game="speed-detective"
          eyebrow={t("Speed Detective #{n}", { n: dailyNumber() })}
          title={caseResult(rec)}
          tone={rec.solved ? "win" : "loss"}
          value={String(casePoints(rec))}
          valueLabel={t("of {n} points", { n: MAX_POINTS })}
          message={`${where.corner}, ${where.circuit}`}
          stats={[
            [t("Cases"), String(st.played)],
            [t("Solved"), String(st.solved)],
            [t("Average"), st.average !== null ? String(st.average) : "-"],
          ]}
          shareText={caseShare(rec, scene.speed, shareLink("/speed-detective", "share-speed-detective"))}
          again={{ label: t("Practice cases"), onClick: () => show("practice", true) }}
          daily="case"
          onClose={() => setFinish(false)}
        />
      )}
    </div>
  );
}
