import { Coffee, DiscordLogo } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { t, withLang } from "../i18n";
import { SOCIAL } from "../legal";
import { KOFI_URL } from "./Kofi";

const SLIDE_MS = 20_000;
const slide = "group flex w-full shrink-0 snap-start items-center justify-center gap-3 px-4 pt-2.5 pb-px md:gap-5";
const cta = "shrink-0 border border-paint/20 px-3 py-2 text-[14px] font-semibold text-paint group-hover:border-paint/50";

/**
 * At the top of the hub, one at a time like a carousel: Ko-fi, the full-set bonus GP, then the Discord server. It moves
 * on every 20 s, waits while pointed at or focused, and stops once the player swipes or picks a dot.
 * Always there: it has no close button.
 */
export function CommunityBand() {
  const discord = SOCIAL.find((s) => s.id === "discord");
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [hold, setHold] = useState(false);
  const [stopped, setStopped] = useState(false);
  const names = [t("Support Lapdle on Ko-fi"), t("New: a bonus GP for the full daily set"), ...(discord ? [t("Lapdle is on Discord")] : [])];

  const show = (i: number) => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: still ? "instant" : "smooth" });
  };
  useEffect(() => {
    if (hold || stopped || names.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => show((at + 1) % names.length), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [at, hold, stopped, names.length]);

  return (
    <section
      aria-label={t("Community")}
      className="border-b border-line bg-board"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
      onPointerDown={() => setStopped(true)}
    >
      <div
        ref={strip}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      >
        <a href={KOFI_URL} target="_blank" rel="noreferrer" className={slide}>
          <Coffee weight="fill" className="h-10 w-10 shrink-0 text-ink" aria-hidden="true" />
          <span className="min-w-0 leading-snug">
            <span className="block text-[15px] font-semibold text-paint">{names[0]}</span>
            <span className="block text-[13px] text-steel">{t("Lapdle is free to play. A coffee helps keep the servers running.")}</span>
          </span>
          <span className={cta}>{t("Donate")}</span>
        </a>
        <a href={withLang("/updates")} className={slide}>
          <span className="wide grid h-10 w-10 shrink-0 place-items-center bg-yellow text-[15px] leading-none text-night" aria-hidden="true">
            +1
          </span>
          <span className="min-w-0 leading-snug">
            <span className="block text-[15px] font-semibold text-paint">{names[1]}</span>
            <span className="block text-[13px] text-steel">{t("Finish all five daily games in a day: it counts as two Grands Prix.")}</span>
          </span>
          <span className={cta}>{t("Details")}</span>
        </a>
        {discord && (
          <a href={discord.url} target="_blank" rel="noreferrer me" className={slide}>
            <DiscordLogo weight="fill" className="h-10 w-10 shrink-0 text-white" aria-hidden="true" />
            <span className="min-w-0 leading-snug">
              <span className="block text-[15px] font-semibold text-paint">{names[2]}</span>
              <span className="block text-[13px] text-steel">{t("First 100 get the First Lapper role")}</span>
            </span>
            <span className={cta}>{t("Join")}</span>
          </a>
        )}
      </div>
      <div className="flex h-6 items-center justify-center">
        {names.length > 1 &&
          names.map((name, i) => (
            <button
              key={name}
              onClick={() => {
                setStopped(true);
                show(i);
              }}
              aria-label={name}
              aria-current={at === i}
              className="grid h-6 w-9 place-items-center"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${at === i ? "bg-paint" : "bg-paint/30"}`} />
            </button>
          ))}
      </div>
    </section>
  );
}
