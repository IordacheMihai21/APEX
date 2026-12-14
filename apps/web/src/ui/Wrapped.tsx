import { useMemo, useState } from "react";
import { type Wrapped as W, wrapped } from "../modes/wrapped";
import { canSharePicture } from "./ShareDay";
import { primaryBtn, secondaryBtn } from "./styles";
import { t, withLang } from "../i18n";
import { track } from "../analytics";

const fmtDay = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long" });

/** One slide: a big figure, what it counts, and a line under it. */
function Slide({ kicker, big, label, line }: { kicker: string; big: string; label: string; line?: string }) {
  return (
    <section className="wr-slide flex min-h-[78dvh] snap-start flex-col justify-center border-b border-line px-6 py-12 md:px-16">
      <p className="text-[13px] font-semibold tracking-[0.2em] text-steel uppercase">{kicker}</p>
      <p className="wide wr-big mt-3 text-ink">{big}</p>
      <p className="wide mt-2 text-[22px] text-paint uppercase md:text-[28px]">{label}</p>
      {line && <p className="mt-4 max-w-[34ch] text-[16px] text-paint/80">{line}</p>}
    </section>
  );
}

/** The year as a 1080×1920 picture for a story. */
export async function storyCard(w: W): Promise<Blob> {
  await document.fonts?.ready;
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const x = c.getContext("2d")!;
  const css = (n: string, f: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || f;
  const family = css("--font-display", "system-ui, sans-serif");
  const ink = css("--color-ink", "#ff6a13");
  x.fillStyle = "#0a0b0d";
  x.fillRect(0, 0, 1080, 1920);
  // the kerb: red and white along the top and the bottom
  for (let i = 0; i < 1080 / 40 + 1; i++) {
    x.fillStyle = i % 2 ? "#f2f2ee" : "#e10600";
    x.fillRect(i * 40, 0, 40, 22);
    x.fillRect(i * 40, 1898, 40, 22);
  }
  const text = (s: string, y: number, size: number, colour: string, weight = 800, wide = true, at = 90) => {
    x.font = `${weight} ${size}px ${family}`;
    // the wide cut of the display face, where the canvas supports it
    (x as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = wide ? "expanded" : "normal";
    x.fillStyle = colour;
    x.fillText(s, at, y);
  };
  text("LAPDLE", 170, 52, "#f2f2ee", 900);
  text(`WRAPPED ${w.year}`, 236, 52, ink, 900);
  text(t("My driver type").toUpperCase(), 520, 34, "#b8bec6", 700);
  // the persona, on as many lines as it needs, as large as fits
  const words = t(w.persona.name).toUpperCase().split(" ");
  const lines: string[] = [];
  x.font = `900 112px ${family}`;
  (x as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = "expanded";
  for (const word of words) {
    const tryLine = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && x.measureText(tryLine).width <= 900) lines[lines.length - 1] = tryLine;
    else lines.push(word);
  }
  const size = Math.min(112, ...lines.map((l) => Math.floor((112 * 900) / x.measureText(l).width)));
  lines.forEach((l, i) => text(l, 640 + i * size * 1.02, size, ink, 900));
  let y = 640 + lines.length * size * 1.02 + 10;
  x.font = `500 38px ${family}`;
  (x as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = "normal";
  x.fillStyle = "#d9dde2";
  let row = "";
  for (const word of t(w.persona.line).split(" ")) {
    if (x.measureText(`${row} ${word}`).width > 900 && row) {
      x.fillText(row, 90, y);
      y += 52;
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }
  x.fillText(row, 90, y);
  // the four biggest numbers the player has, two by two
  const stats = ([
    [w.days, t("days raced")],
    [w.bestStreak, t("best streak")],
    [w.laps, t("Daily Quali laps")],
    [w.cornerBest, t("best corner score")],
    [w.poles, t("poles")],
    [w.games, t("games finished")],
  ] as [number | null, string][]).filter(([n]) => n).slice(0, 4);
  stats.forEach(([n, l], i) => {
    const sx = 90 + (i % 2) * 470;
    const sy = 1230 + Math.floor(i / 2) * 270;
    x.fillStyle = "#1a1c20";
    x.fillRect(sx, sy - 140, 430, 230);
    x.fillStyle = ink;
    x.fillRect(sx, sy - 140, 8, 230);
    text(String(n), sy, 120, "#f2f2ee", 900, true, sx + 40);
    text(l.toUpperCase(), sy + 56, 28, "#b8bec6", 700, false, sx + 40);
  });
  if (w.favouriteCircuit) text(t("Favourite circuit: {circuit}", { circuit: w.favouriteCircuit }), 1780, 36, "#f2f2ee", 600, false);
  text("lapdle.com/wrapped", 1846, 40, ink, 800);
  return new Promise((ok) => c.toBlob((b) => ok(b!), "image/png"));
}

/** Lapdle Wrapped: the player's year, read from this device, as slides to scroll and a picture to post. */
export function Wrapped() {
  const w = useMemo(() => wrapped(), []);
  const [note, setNote] = useState("");
  const share = async () => {
    const blob = await storyCard(w);
    const file = new File([blob], `lapdle-wrapped-${w.year}.png`, { type: "image/png" });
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
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setNote(t("Saved: post it to your story."));
  };

  if (w.days === 0)
    return (
      <div className="mx-auto max-w-[720px] px-6 py-20">
        <h1 className="wide text-[34px] text-paint uppercase">{t("Lapdle Wrapped {year}", { year: w.year })}</h1>
        <p className="mt-4 text-[16px] text-paint/80">{t("No races on this device yet this year. Play today's daily games and your year starts now.")}</p>
        <a className={`${primaryBtn} mt-8`} href={withLang("/")}>{t("Play today")}</a>
      </div>
    );

  return (
    <div className="h-full snap-y snap-mandatory overflow-y-auto">
      <section className="flex min-h-[78dvh] snap-start flex-col justify-center border-b border-line px-6 py-12 md:px-16">
        <div className="holiday-kerb mb-8 h-2 w-40" aria-hidden="true" />
        <h1 className="wide wr-title text-paint uppercase">
          {t("Wrapped")} <span className="text-ink">{w.year}</span>
        </h1>
        <p className="mt-4 max-w-[36ch] text-[17px] text-paint/80">
          {w.firstDay ? t("Your year on Lapdle started on {day}. Scroll for the rest.", { day: fmtDay(w.firstDay) }) : ""}
        </p>
      </section>
      <Slide kicker={t("On the grid")} big={String(w.days)} label={w.days === 1 ? t("day raced") : t("days raced")} line={t("{games} daily games finished in all.", { games: w.games })} />
      <Slide kicker={t("Never missed a beat")} big={String(w.bestStreak)} label={t("days in a row")} line={w.perfectDays ? t("And {n} days with the whole daily set done.", { n: w.perfectDays }) : undefined} />
      {w.laps > 0 && (
        <Slide
          kicker={t("Daily Quali")}
          big={String(w.laps)}
          label={t("laps driven")}
          line={[w.poles ? t("{n} poles.", { n: w.poles }) : "", w.medals ? t("{n} medals.", { n: w.medals }) : "", w.favouriteCircuit ? t("Your circuit: {circuit}.", { circuit: w.favouriteCircuit }) : ""].filter(Boolean).join(" ")}
        />
      )}
      {w.cornerBest != null && (
        <Slide kicker={t("Make the corner")} big={String(w.cornerBest)} label={t("best corner score")} line={w.hardRuns ? t("{n} runs on Hard, with no line to help.", { n: w.hardRuns }) : t("{n} corners taken.", { n: w.cornerDays })} />
      )}
      {w.favouriteGame && <Slide kicker={t("Your game")} big={t(w.favouriteGame)} label={t("played most")} />}
      <section className="flex min-h-[78dvh] snap-start flex-col justify-center px-6 py-12 md:px-16">
        <p className="text-[13px] font-semibold tracking-[0.2em] text-steel uppercase">{t("Your driver type")}</p>
        <p className="wide wr-persona mt-3 text-ink uppercase">{t(w.persona.name)}</p>
        <p className="mt-4 max-w-[34ch] text-[18px] text-paint/85">{t(w.persona.line)}</p>
        <div className="mt-10 flex flex-wrap gap-3">
          <button className={primaryBtn} onClick={() => void share()}>
            {t("Share your year")}
          </button>
          <a className={secondaryBtn} href={withLang("/")}>
            {t("Play today")}
          </a>
        </div>
        {note && (
          <p className="mt-3 text-[14px] text-steel" role="status">
            {note}
          </p>
        )}
      </section>
    </div>
  );
}
