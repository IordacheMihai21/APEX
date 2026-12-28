import { type CSSProperties, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaretLeftIcon, CaretRightIcon, PauseIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { type Persona, type Wrapped as W, wrapped } from "../modes/wrapped";
import { dateKey } from "../modes/daily";
import { OUTLINES, type OutlineDetail, loadOutlineDetail } from "../game/outlines";
import { canSharePicture } from "./ShareDay";
import { LANG, t, withLang } from "../i18n";
import { track } from "../analytics";
import { DEFAULT_GARAGE, loadGarage } from "../game3d/garage";
import type { StoryPicture, StoryView } from "../game3d/storyCar";

type Tone = "blue" | "yellow" | "red" | "purple" | "green" | "white" | "night";
/** each driver type's colour, on its card and on the picture */
const PERSONA_TONE: Record<Persona["id"], Tone> = { pole: "purple", iron: "blue", noline: "night", rain: "blue", corner: "green", allrounder: "yellow", trivia: "purple", pit: "yellow", weekend: "green" };
/** the same colours as .wr-* in index.css, for the canvas: ground, type */
const TONE: Record<Tone, [string, string]> = { blue: ["#1f3dff", "#f7f7f3"], yellow: ["#ffd21f", "#101114"], red: ["#d90b12", "#f7f7f3"], purple: ["#7424dd", "#f7f7f3"], green: ["#12b45f", "#101114"], white: ["#f2f2ee", "#101114"], night: ["#101114", "#f7f7f3"] };

const vars = (v: Record<string, string | number>) => v as CSSProperties;
const fmtDay = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(LANG === "es" ? "es" : "en-GB", { day: "numeric", month: "long" }).replaceAll(" ", "\u00a0");
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A figure whose digits roll into place. */
function Figure({ n, echo }: { n: number; echo?: number }) {
  const digits = [...String(n)].map(Number);
  return (
    <p className="wr-fig" style={vars({ "--n": digits.length, "--k": echo ?? 0 })} aria-hidden={echo ? true : undefined}>
      {!echo && <span className="sr-only">{n}</span>}
      {digits.map((d, i) => (
        <i key={i} aria-hidden="true" style={vars({ "--d": echo ? -10 : d, "--i": i })}>
          {echo ? <b>{d}</b> : Array.from({ length: 20 }, (_, k) => <b key={k}>{k % 10}</b>)}
        </i>
      ))}
    </p>
  );
}

/** A card's words, sized so the longest one fits on a line. */
function Say({ as: Tag, children }: { as: "h1" | "h2"; children: string }) {
  return (
    <Tag className="wr-say" style={vars({ "--w": Math.max(...children.split(" ").map((x) => x.length)) })}>
      {children}
    </Tag>
  );
}

/** Every day from the first one raced to today (ten weeks at least), a column a week, the days raced filled in. */
function Days({ on }: { on: string[] }) {
  const cells = useMemo(() => {
    const today = dateKey();
    const day = new Date(`${on[0]}T12:00:00`);
    const tenWeeks = new Date(`${today}T12:00:00`);
    tenWeeks.setDate(tenWeeks.getDate() - 69);
    if (tenWeeks < day) day.setTime(tenWeeks.getTime());
    day.setDate(day.getDate() - ((day.getDay() + 6) % 7)); // back to its Monday
    const out: string[] = [];
    for (; dateKey(day) <= today; day.setDate(day.getDate() + 1)) out.push(dateKey(day));
    return out;
  }, [on]);
  const raced = new Set(on);
  let i = 0;
  return (
    <div className="wr-art wr-days" aria-hidden="true">
      {cells.map((k) => (
        <i key={k} data-on={raced.has(k)} style={raced.has(k) ? vars({ "--i": i++ }) : undefined} />
      ))}
    </div>
  );
}

/** the car as it comes, already drawn */
const STOCK_CAR: Record<StoryView, StoryPicture> = {
  front: { src: "/cars/story-front.webp", width: 1200, height: 370 },
  rear: { src: "/cars/story-rear.webp", width: 1200, height: 579 },
  top: { src: "/cars/story-top.webp", width: 110, height: 286 },
};
let drawn: Promise<Record<StoryView, StoryPicture>> | null = null;
/** the player's own car from the garage, drawn once a visit; as it comes when they haven't changed it, or can't draw it */
const storyCar = () =>
  (drawn ??= (async () => {
    const mine = loadGarage();
    if (JSON.stringify(mine) === JSON.stringify(DEFAULT_GARAGE)) return STOCK_CAR;
    try {
      return await (await import("../game3d/storyCar")).drawStoryCar(mine);
    } catch {
      return STOCK_CAR;
    }
  })());
/** null until it's drawn */
function useStoryCar() {
  const [car, setCar] = useState<Record<StoryView, StoryPicture> | null>(null);
  useEffect(() => {
    let live = true;
    void storyCar().then((c) => live && setCar(c));
    return () => void (live = false);
  }, []);
  return car;
}
function Car({ view }: { view: "front" | "rear" }) {
  const car = useStoryCar()?.[view];
  return car ? <img className="wr-car" {...car} alt="" /> : null;
}
/** the car from above, its nose along +x, `length` long, in a drawing */
function CarAbove({ length }: { length: number }) {
  const car = useStoryCar()?.top;
  if (!car) return null;
  const width = (length * car.width) / car.height;
  return <image href={car.src} width={width} height={length} x={-width / 2} y={-length / 2} transform="rotate(90)" />;
}

/** The circuit driven most, its lap drawn once, then the car going round at the perfect lap's speeds. */
function Circuit({ id }: { id: string }) {
  const [detail, setDetail] = useState<OutlineDetail | null>(null);
  useEffect(() => {
    let live = true;
    loadOutlineDetail(id).then((d) => live && setDetail(d), () => {}); // the card reads well without the map
    return () => void (live = false);
  }, [id]);
  if (!detail) return <div className="wr-art" />;
  const xy = detail.ribbon.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const xs = xy.filter((_, i) => i % 2 === 0);
  const ys = xy.filter((_, i) => i % 2);
  const [x, y] = [Math.min(...xs) - 40, Math.min(...ys) - 40];
  return (
    <svg className="wr-art wr-map" viewBox={`${x} ${y} ${Math.max(...xs) + 40 - x} ${Math.max(...ys) + 40 - y}`} fill="none" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={detail.ribbon} stroke="#101114" strokeWidth={Math.max(OUTLINES[id].width * 3, 34)} />
      <path className="is-lap" d={detail.line} pathLength={1} stroke="#ffd21f" strokeWidth={9} />
      {!still() && (
        <g>
          <CarAbove length={88} />
          <animateMotion dur="9s" repeatCount="indefinite" rotate="auto" calcMode="linear" keyTimes={detail.keyTimes} keyPoints={detail.keyPoints} path={detail.line} />
        </g>
      )}
    </svg>
  );
}

/** A right-hander off the bottom of the card, the car stopping at its apex. */
function Corner() {
  const line = "M78 900L78 420C78 320 125 243 184 184";
  return (
    <svg className="wr-corner" viewBox="0 0 400 400" preserveAspectRatio="xMaxYMax meet" fill="none" aria-hidden="true">
      <path d="M110 1500V260A150 150 0 0 1 260 110H2400" stroke="#f7f7f3" strokeWidth={118} />
      <path d="M110 1500V260A150 150 0 0 1 260 110H2400" stroke="#26282e" strokeWidth={110} />
      <path d="M170 300V260A90 90 0 0 1 260 170H300" stroke="#f7f7f3" strokeWidth={16} />
      <path d="M170 300V260A90 90 0 0 1 260 170H300" stroke="#d90b12" strokeWidth={16} strokeDasharray="17 17" />
      <path d={`${line}C243 125 320 78 420 78H2400`} stroke="#ffd21f" strokeWidth={5} strokeDasharray="14 10" />
      <g transform={still() ? "translate(184 184) rotate(-45)" : undefined}>
        <CarAbove length={114} />
        {!still() && <animateMotion dur="1.5s" begin="0.3s" fill="freeze" rotate="auto" calcMode="spline" keyTimes="0;1" keyPoints="0;1" keySplines="0.1 0.7 0.3 1" path={line} />}
      </g>
    </svg>
  );
}

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });

/** The year as a 1080×1920 picture for a story. */
export async function storyCard(w: W): Promise<Blob> {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "system-ui, sans-serif";
  const [car] = await Promise.all([storyCar().then((c) => load(c.rear.src)).catch(() => null), document.fonts?.ready]);
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const x = c.getContext("2d")!;
  const [bg, fg] = TONE[PERSONA_TONE[w.persona.id]];
  const font = (size: number, cut: "ultra-condensed" | "normal" | "expanded", weight = 900) => (x.font = `${weight} ${cut} ${size}px ${family}`);
  /** words on as many lines as they need */
  const lines = (s: string, width: number) => {
    const out: string[] = [];
    for (const word of s.split(" ")) {
      const longer = out.length ? `${out[out.length - 1]} ${word}` : word;
      if (out.length && x.measureText(longer).width <= width) out[out.length - 1] = longer;
      else out.push(word);
    }
    return out;
  };
  x.fillStyle = bg;
  x.fillRect(0, 0, 1080, 1920);
  x.fillStyle = fg;
  font(46, "expanded");
  x.fillText(`LAPDLE WRAPPED ${w.year}`, 80, 150);

  // the driver type, one word a line, as large as fits
  const words = t(w.persona.name).toUpperCase().replace(/\b(DEL?) /g, "$1\u00a0").split(" "); // "DE" never alone on a line
  font(100, "expanded");
  const size = Math.min(190, 520 / words.length, ...words.map((l) => (100 * 920) / x.measureText(l).width));
  let y = 200;
  font(size, "expanded");
  for (const l of words) x.fillText(l, 76, (y += size * 0.94));
  font(40, "normal", 600);
  y += 26;
  for (const l of lines(t(w.persona.line), 860)) x.fillText(l, 80, (y += 52));

  if (car) x.drawImage(car, 30, 880, 1180, (1180 * car.height) / car.width);

  // the four biggest numbers the player has
  const stats = ([
    [w.days, w.days === 1 ? t("day raced") : t("days raced")],
    [w.bestStreak, t("best streak")],
    [w.laps, t("Daily Quali laps")],
    [w.cornerBest, t("best corner score")],
    [w.poles, t("poles")],
    [w.games, t("games finished")],
  ] as [number | null, string][]).filter(([n]) => n).slice(0, 4);
  const col = 920 / stats.length;
  font(100, "ultra-condensed");
  const figure = Math.min(210, ...stats.map(([n]) => (100 * (col - 36)) / x.measureText(String(n)).width));
  stats.forEach(([n, l], i) => {
    font(figure, "ultra-condensed");
    x.fillText(String(n), 80 + i * col, 1650);
    font(28, "normal", 700);
    lines(l, col - 24).forEach((part, k) => x.fillText(part, 80 + i * col, 1698 + k * 32));
  });
  font(40, "expanded", 800);
  x.fillText("lapdle.com/wrapped", 80, 1850);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"));
}

/** The last card: the picture itself, to share or save. */
function Poster({ w, again }: { w: W; again: () => void }) {
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    let url = "";
    let live = true;
    storyCard(w).then(
      (blob) => live && setPicture({ blob, url: (url = URL.createObjectURL(blob)) }),
      () => live && setNote(t("The picture couldn't be made on this device.")),
    );
    return () => {
      live = false;
      URL.revokeObjectURL(url);
    };
  }, [w]);
  const share = async () => {
    if (!picture) return;
    const file = new File([picture.blob], `lapdle-wrapped-${w.year}.png`, { type: "image/png" });
    track("Wrapped shared", { persona: w.persona.id });
    if (canSharePicture()) {
      try {
        await navigator.share({ files: [file], text: t("My {year} on Lapdle: {persona}. lapdle.com/wrapped", { year: w.year, persona: t(w.persona.name) }) });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = picture.url;
    a.download = file.name;
    a.click();
    setNote(t("Saved: post it to your story."));
  };
  return (
    <>
      {picture ? <img src={picture.url} width={1080} height={1920} alt={t("Your year as a picture: {persona}", { persona: t(w.persona.name) })} /> : <div className="flex-1" />}
      <div>
      <div className="wr-acts">
        <button className="wr-btn is-main" disabled={!picture} onClick={() => void share()}>
          {t("Share your year")}
        </button>
        <button className="wr-btn" onClick={again}>
          {t("Watch again")}
        </button>
      </div>
      <p className="mt-3 min-h-5 text-center text-[14px]" role="status">
        {note}
      </p>
      </div>
    </>
  );
}

interface Card {
  tone: Tone;
  secs: number;
  className?: string;
  body: ReactNode;
}

function cards(w: W, again: () => void): Card[] {
  const out: (Card | false)[] = [
    {
      tone: "blue",
      secs: 5,
      className: "wr-cover",
      body: (
        <>
          <Say as="h1">{t("Wrapped")}</Say>
          <p className="wr-year">{w.year}</p>
          {w.firstDay && <p className="wr-line">{t("Your year on Lapdle started on {day}.", { day: fmtDay(w.firstDay) })}</p>}
          <Car view="front" />
        </>
      ),
    },
    {
      tone: "yellow",
      secs: 7,
      body: (
        <>
          <Figure n={w.days} />
          <Say as="h2">{w.days === 1 ? t("day raced") : t("days raced")}</Say>
          <p className="wr-line">
            {w.games === 1 ? t("One daily game finished.") : t("{games} daily games finished in all.", { games: w.games })}
            {w.perfectDays > 1 && ` ${t("On {n} days you did the whole set.", { n: w.perfectDays })}`}
          </p>
          <Days on={w.playedOn} />
        </>
      ),
    },
    w.bestStreak > 1 && {
      tone: "red",
      secs: 6,
      body: (
        <>
          <div className="wr-run">
            <Figure n={w.bestStreak} echo={2} />
            <Figure n={w.bestStreak} echo={1} />
            <Figure n={w.bestStreak} />
          </div>
          <div className="wr-foot">
            <Say as="h2">{t("days in a row")}</Say>
            <p className="wr-line">{t("Your longest streak, {from} to {to}.", { from: fmtDay(w.streakFrom!), to: fmtDay(w.streakTo!) })}</p>
          </div>
        </>
      ),
    },
    w.laps > 0 && {
      tone: "purple",
      secs: 8,
      body: (
        <>
          <Figure n={w.laps} />
          <Say as="h2">{w.laps === 1 ? t("Daily Quali lap") : t("Daily Quali laps")}</Say>
          <p className="wr-line">
            {[
              w.favouriteCircuit && t("Most of all at {circuit}.", { circuit: w.favouriteCircuit }),
              w.poles === 1 ? t("One pole.") : w.poles > 1 && t("{n} poles.", { n: w.poles }),
              w.medals > 1 && t("{n} medals.", { n: w.medals }),
            ].filter(Boolean).join(" ")}
          </p>
          {w.favouriteCircuitId && OUTLINES[w.favouriteCircuitId] && <Circuit id={w.favouriteCircuitId} />}
        </>
      ),
    },
    w.cornerBest != null && {
      tone: "green",
      secs: 6,
      body: (
        <>
          <Figure n={w.cornerBest} />
          <Say as="h2">{t("best corner score")}</Say>
          <p className="wr-line">{w.hardRuns > 1 ? t("{n} runs on Hard, with no line to help.", { n: w.hardRuns }) : w.cornerDays > 1 ? t("{n} corners taken.", { n: w.cornerDays }) : t("One corner taken.")}</p>
          <Corner />
        </>
      ),
    },
    w.topGames.length > 0 && {
      tone: "white",
      secs: 7,
      body: (
        <>
          <Say as="h2">{w.topGames.length > 1 ? t("Your top games") : t("Your game")}</Say>
          <ol className="wr-top5">
            {w.topGames.map((g, i) => (
              <li key={g.name} style={vars({ "--i": i, "--s": 1 - i * 0.1 })}>
                <span className="is-pos">{i + 1}</span>
                <span>{t(g.name)}</span>
                <small>{g.days === 1 ? t("1 day") : t("{n} days", { n: g.days })}</small>
              </li>
            ))}
          </ol>
        </>
      ),
    },
    {
      tone: PERSONA_TONE[w.persona.id],
      secs: 9,
      className: "wr-persona",
      body: (
        <>
          <div className="wr-lights" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => <i key={i} style={vars({ "--i": i })} />)}
          </div>
          <p className="text-[18px] font-bold">{t("Your driver type")}</p>
          <Say as="h2">{t(w.persona.name)}</Say>
          <p className="wr-line">{t(w.persona.line)}</p>
          <Car view="rear" />
        </>
      ),
    },
    { tone: "night", secs: 0, className: "wr-poster", body: <Poster w={w} again={again} /> },
  ];
  return out.filter((c) => c !== false);
}

/**
 * Lapdle Wrapped: the player's year, read from this device, as a story over the whole page (a portal: the page's own
 * layers, the holiday hat among them, would sit on top). It plays by itself; tap the right side for the
 * next card and the left for the one before, hold to stop on one, or use the arrow keys and the space bar.
 */
export function Wrapped() {
  const w = useMemo(() => wrapped(), []);
  const [at, setAt] = useState(0);
  // with reduced motion the player turns the cards themselves
  const [paused, setPaused] = useState(still);
  const [held, setHeld] = useState(false);
  const pressed = useRef(0);
  const deck = useMemo(() => cards(w, () => setAt(0)), [w]);
  const go = (d: number) => setAt((i) => Math.min(deck.length - 1, Math.max(0, i + d)));

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === " " && !(e.target as Element).closest?.("button, a")) setPaused((p) => !p);
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [deck]);

  const close = (
    <a href={withLang("/")} aria-label={t("Close")}>
      <XIcon aria-hidden="true" weight="bold" size={22} />
    </a>
  );

  if (w.days === 0)
    return createPortal(
      <div className="wr wr-blue">
        <div className="wr-top justify-end">{close}</div>
        <div className="wr-card wr-cover">
          <Say as="h1">{t("Wrapped")}</Say>
          <p className="wr-year">{w.year}</p>
          <p className="wr-line">{t("No races on this device yet this year. Play today's daily games and your year starts now.")}</p>
          <p className="relative z-1 mt-5">
            <a className="wr-btn is-main" href={withLang("/")}>{t("Play today")}</a>
          </p>
          <Car view="front" />
        </div>
      </div>,
      document.body,
    );

  const card = deck[at];
  const zone = (d: number) => ({
    onPointerDown: () => {
      pressed.current = performance.now();
      setHeld(true);
    },
    // a click must not take the focus: the space bar would press the button instead of pausing
    onMouseDown: (e: MouseEvent) => e.preventDefault(),
    onPointerUp: () => setHeld(false),
    onPointerCancel: () => setHeld(false),
    onPointerLeave: () => setHeld(false),
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    // a long press only stopped the card; a keyboard click has no press (detail 0)
    onClick: (e: MouseEvent) => (e.detail === 0 || performance.now() - pressed.current < 300) && go(d),
  });
  return createPortal(
    <div className={`wr wr-${card.tone}`} style={{ background: TONE[deck[Math.max(0, at - 1)].tone][0] }} data-held={held || (paused && !still())} role="group" aria-roledescription={t("story")} aria-label={t("Lapdle Wrapped {year}", { year: w.year })}>
      <div className="wr-bars" aria-hidden="true">
        {deck.map((c, i) => (
          <i key={`${i}-${i === at}`} data-at={i < at ? "done" : i > at ? "" : still() || !c.secs ? "end" : "now"} style={vars({ "--secs": `${c.secs}s` })} onAnimationEnd={() => go(1)} />
        ))}
      </div>
      <div className="wr-top">
        <span className="mr-auto text-[15px] font-black [font-stretch:125%]">LAPDLE</span>
        {!still() && card.secs > 0 && (
          <button onClick={() => setPaused((p) => !p)} aria-label={paused ? t("Resume") : t("Pause")}>
            {paused ? <PlayIcon aria-hidden="true" weight="fill" size={20} /> : <PauseIcon aria-hidden="true" weight="fill" size={20} />}
          </button>
        )}
        {close}
      </div>
      <button className="wr-zone" aria-label={t("Previous card")} disabled={at === 0} {...zone(-1)}>
        <CaretLeftIcon aria-hidden="true" weight="bold" size={28} />
      </button>
      <button className="wr-zone" aria-label={t("Next card")} disabled={at === deck.length - 1} {...zone(1)}>
        <CaretRightIcon aria-hidden="true" weight="bold" size={28} />
      </button>
      <section key={at} className={`wr-card ${card.className ?? ""}`} aria-live={paused ? "polite" : "off"}>
        {card.body}
      </section>
    </div>,
    document.body,
  );
}
