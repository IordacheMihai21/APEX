import { DiscordLogo } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { LANG, t, withLang } from "../i18n";
import { SOCIAL } from "../legal";

const SLIDE_MS = 20_000;
const SEEN_KEY = "lapdle.community.seen";
const slide = "w-full shrink-0 snap-start items-center pt-2.5 pb-px";

/**
 * At the top of the hub, one at a time like a carousel: the full-set bonus GP, the Discord server, then this month's
 * Championship prize. It
 * moves on every 20 s, waits while pointed at or focused, and stops once the player swipes or picks a dot.
 * Shown once per visit: coming back from a game, or closing it, leaves it away until the next one.
 */
export function CommunityBand() {
  const discord = SOCIAL.find((s) => s.id === "discord");
  const month = new Date().toLocaleDateString(LANG === "es" ? "es" : "en-GB", { month: "long" });
  const [shown, setShown] = useState(() => {
    try {
      return sessionStorage.getItem(SEEN_KEY) !== "1";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* it shows again on the way back to the grid */
    }
  }, []);
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [hold, setHold] = useState(false);
  const [stopped, setStopped] = useState(false);
  const names = [t("New: a bonus GP for the full daily set"), ...(discord ? [t("Lapdle is on Discord")] : []), t("{month} Championship prize", { month })];

  const show = (i: number) => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: still ? "instant" : "smooth" });
  };
  useEffect(() => {
    if (!shown || hold || stopped || names.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => show((at + 1) % names.length), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [at, shown, hold, stopped, names.length]);

  if (!shown) return null;

  return (
    <section
      aria-label={t("Community and prize")}
      className="relative border-b border-line bg-board"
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
        <a href={withLang("/updates")} className={`group flex gap-3 pr-10 pl-4 ${slide}`}>
          <span className="wide grid h-10 w-10 shrink-0 place-items-center bg-yellow text-[15px] leading-none text-night" aria-hidden="true">
            +1
          </span>
          <span className="min-w-0 flex-1 leading-snug">
            <span className="block text-[15px] font-semibold text-paint">{names[0]}</span>
            <span className="block text-[13px] text-steel">{t("Finish all five daily games in a day: it counts as two Grands Prix.")}</span>
          </span>
          <span className="shrink-0 border border-paint/20 px-3 py-2 text-[14px] font-semibold text-paint group-hover:border-paint/50">{t("Details")}</span>
        </a>
        {discord && (
          <a href={discord.url} target="_blank" rel="noreferrer me" className={`group flex gap-3 pr-10 pl-4 ${slide}`}>
            <DiscordLogo weight="fill" className="h-10 w-10 shrink-0 text-white" aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block text-[15px] font-semibold text-paint">{names[1]}</span>
              <span className="block text-[13px] text-steel">{t("First 100 get the First Lapper role")}</span>
            </span>
            <span className="shrink-0 border border-paint/20 px-3 py-2 text-[14px] font-semibold text-paint group-hover:border-paint/50">{t("Join")}</span>
          </a>
        )}
        <div className={`grid grid-cols-[1fr_auto_1fr] gap-1.5 px-8 text-center text-[13px] leading-snug max-[399px]:text-[12px] md:gap-3 ${slide}`}>
          <p className="justify-self-end font-semibold text-balance text-paint md:text-[15px]">{names[names.length - 1]}</p>
          <span className="wide text-[24px] leading-none text-yellow md:text-[30px]">$25</span>
          <p className="justify-self-start text-balance">
            <a href={withLang("/prize-rules")} className="text-steel underline decoration-line underline-offset-4 hover:text-paint">
              {t("Read the award rules")}
            </a>
          </p>
        </div>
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
      <button onClick={() => setShown(false)} aria-label={t("Close")} className="absolute top-0 right-0 grid h-9 w-8 place-items-center text-[20px] leading-none text-steel hover:text-paint">
        ×
      </button>
    </section>
  );
}
