import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CATALOG } from "../game/catalog";
import { holidayOn } from "../game/holiday";
import { type NewYearStep, SHOW_MS, VISIT_MS, markNewYearSeen, newYearSeen, newYearShift, newYearStep } from "../game/newYear";
import { dailyTrack, dateKey } from "../modes/schedule";
import { t } from "../i18n";
import { playFireworks, programme } from "./fireworks";
import { Gantry } from "./Gantry";
import { Segments } from "./Segments";

export type NewYearState = NewYearStep & { /** the player saw the countdown: the show takes the hero */ midnight?: boolean };
// read on load: the app tidies the address before the home page mounts
const PREVIEW = new URLSearchParams(location.search).get("newyear");
const OFF: NewYearState = { kind: "off" };

/** Runs New Year for the home page. Off with the Classic look and for reduced motion. */
export function useNewYear(): NewYearState {
  const [state, setState] = useState<NewYearState>(OFF);
  useEffect(() => {
    if (!holidayOn() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const shift = newYearShift(PREVIEW, Date.now());
    let seen = shift === null ? newYearSeen() : null;
    let count = 0;
    let showing = false;
    let skipped = false;
    let end: ReturnType<typeof setTimeout>;
    const id = setInterval(() => {
      if (showing || document.hidden) return;
      const now = new Date(Date.now() + (shift ?? 0));
      const day = dateKey(now);
      const s = newYearStep(now.getTime(), day, seen);
      if (s.kind === "count") {
        if (!skipped && s.n !== count) setState(s);
        count = s.n;
      } else if (s.kind === "show") {
        seen = day;
        if (shift === null) markNewYearSeen(day);
        if (skipped) return;
        showing = true;
        // a tab left behind during the countdown comes back to the plain fireworks
        const midnight = count === 1;
        setState({ kind: "show", midnight });
        end = setTimeout(() => {
          showing = false;
          count = 0;
          setState(OFF);
        }, midnight ? SHOW_MS : VISIT_MS);
      }
    }, 100);
    // a click or Escape gives the page back at once (a click still does what it was meant to)
    const skip = (e: Event) => {
      if ((!count && !showing) || (e instanceof KeyboardEvent && e.key !== "Escape")) return;
      skipped = true;
      setState(OFF);
    };
    addEventListener("click", skip, true);
    addEventListener("keydown", skip, true);
    return () => {
      clearInterval(id);
      clearTimeout(end);
      removeEventListener("click", skip, true);
      removeEventListener("keydown", skip, true);
    };
  }, []);
  return state;
}

/**
 * The countdown, where the hero keeps its own start lights and clock; then the greeting in the place and the type of
 * the circuit's name, before the new year's first circuit takes it back.
 */
export function NewYearStage({ state }: { state: NewYearState }) {
  if (state.kind === "off" || (state.kind === "show" && !state.midnight)) return null;
  const n = state.kind === "count" ? state.n : 0;
  const first = CATALOG.find((c) => c.id === dailyTrack("2027-01-01"))?.name ?? "";
  return (
    <div className="ny-stage @container pointer-events-none absolute inset-0 z-[3] px-4 pt-5 md:px-8 lg:pt-10">
      <div aria-hidden="true" className={`flex w-fit flex-wrap items-center gap-x-6 gap-y-4 ${n ? "" : "ny-out"}`}>
        <Gantry lit={n && n <= 5 ? 6 - n : 0} size="lg" />
        <Segments text={`00:00:${String(n).padStart(2, "0")}`} className="h-9 sm:h-11" color="#ff2b1a" ghost={0.14} />
      </div>
      <div role="status">
        {!n && (
          <div className="ny-greet" style={{ "--ny-end": `${SHOW_MS - 800}ms` } as CSSProperties}>
            <p className="wide pb-1 text-[clamp(44px,8cqw,84px)] leading-[0.95] text-paint">{t("Happy New Year")}</p>
            <p className="mt-3 text-[17px] text-paint/90">{t("First circuit of 2027: {circuit}", { circuit: first })}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** The fireworks, in the sky itself: on the page's background, behind the firs, the panels and the ads. */
export function Fireworks({ state }: { state: NewYearState }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const on = state.kind === "show";
  const midnight = on && !!state.midnight;
  useEffect(() => {
    if (!on || !ref.current) return;
    const hero = document.querySelector("[data-ny]")!.getBoundingClientRect();
    const sky = { left: hero.left, right: hero.right, top: Math.min(Math.max(hero.top, 0), innerHeight * 0.35) };
    return playFireworks(ref.current, programme(midnight, sky, innerHeight));
  }, [on, midnight]);
  if (state.kind === "off") return null;
  // the winter evening comes back gently in the last second
  const leave = { animation: `${midnight ? "" : "ny-dark 1s ease backwards, "}ny-out 1s ease ${(midnight ? SHOW_MS : VISIT_MS) - 1000}ms forwards` };
  return createPortal(
    <>
      <div className="ny-dark" style={on ? leave : undefined} />
      {on && <canvas ref={ref} aria-hidden="true" className={`ny-sky ${midnight ? "" : "ny-soft"}`} />}
    </>,
    document.body,
  );
}
