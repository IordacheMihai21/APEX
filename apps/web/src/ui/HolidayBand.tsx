import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ArrowRight as ArrowRightIcon, Gift as GiftIcon, Snowflake, Star, UsersThree } from "@phosphor-icons/react";
import { BAUBLE_DESIGNS, BOXES, type BaubleVote, CHRISTMAS_GP, HOLIDAY_LIVERIES, type Gift, adventDays, adventOpen, boxesSeen, holidayOn, holidaySeason, openNextBox, openVote, paddockBaubles, setHoliday } from "../game/holiday";
import { COLOURS, grantColour } from "../community";
import { dateKey } from "../modes/schedule";
import { shareLink } from "../shareLink";
import { shareOrCopy } from "./ShareDay";
import { primaryBtn, secondaryBtn } from "./styles";
import { t, withLang } from "../i18n";
import { WRAPPED_FROM } from "../modes/wrapped";
import { Predictions } from "./Predictions";
import { seasonBandOn } from "./SeasonBand";
import { FirTree, Garland } from "./HolidayLights";
import { SOCIAL } from "../legal";
import { deviceId, rpc } from "../online";

const giftName = (g: Gift) =>
  g.kind === "livery" ? t("{name} livery", { name: t(HOLIDAY_LIVERIES.find((l) => l.id === g.id)!.name) }) : g.kind === "colour" ? t("{name} line colour", { name: t(COLOURS.find((c) => c.id === g.id)!.name) }) : t("An F1 holiday fact");
const giftSwatch = (g: Gift) => {
  if (g.kind === "livery") {
    const l = HOLIDAY_LIVERIES.find((x) => x.id === g.id)!;
    return l.pattern === 1 ? `repeating-linear-gradient(120deg, ${l.paint} 0 4px, ${l.ink} 4px 8px)` : `linear-gradient(90deg, ${l.paint} 60%, ${l.paint2} 60%)`;
  }
  if (g.kind === "colour") {
    const c = COLOURS.find((x) => x.id === g.id)!;
    return c.swatch ?? c.hex;
  }
  return "#24463a";
};

/** The boxes opened so far, kept in step between the strip at the top and the tree further down. */
function useSeen() {
  const [seen, setSeen] = useState(() => boxesSeen());
  useEffect(() => {
    const f = () => setSeen(boxesSeen());
    addEventListener("hd-box", f);
    return () => removeEventListener("hd-box", f);
  }, []);
  return seen;
}
const daysToGp = () => Math.round((Date.parse(CHRISTMAS_GP) - Date.parse(dateKey())) / 864e5);
const giftNote = (g: Gift) => (g.kind === "fact" ? t(g.text) : g.kind === "livery" ? t("Put it on in the Garage, in Daily Quali.") : t("Pick it under Your colour in the menu."));

/**
 * Unwrapping today's box: tap the present three times. It rocks, the ribbon slips off, then the lid flies and the gift
 * comes out in a puff of snow. The box is counted as opened on the third tap.
 */
function Unwrap({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [taps, setTaps] = useState(0);
  const [gift, setGift] = useState<Gift | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setTaps(0);
      setGift(BOXES[boxesSeen()] ?? null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);
  const tap = () => {
    if (!gift || taps >= 3) return;
    const n = taps + 1;
    setTaps(n);
    if (n === 3) {
      openNextBox();
      if (gift.kind === "colour") grantColour(gift.id);
      dispatchEvent(new Event("hd-box"));
    }
  };
  const done = taps >= 3;
  return (
    <dialog ref={ref} onClose={onClose} className="hd-dialog m-auto w-[min(92vw,420px)] border border-line bg-board p-0 text-paint backdrop:bg-night/80">
      <div className="relative overflow-hidden px-6 pt-5 pb-6 text-center">
        <p className="wide text-[18px] text-[#e8c15a] uppercase">{done ? t("Unwrapped!") : t("Today's present")}</p>
        <p className="mt-1 text-[13px] text-steel" aria-live="polite">
          {done ? "" : [t("Tap the box to open it."), t("Keep going."), t("One more!")][taps]}
        </p>
        <button className={`hd-present t${taps}`} onClick={tap} disabled={done} aria-label={done ? t("Opened") : t("Tap to unwrap")}>
          <span className="hd-p-lid" />
          <span className="hd-p-box" />
          <span className="hd-p-ribbon" />
          {done && gift && (
            <span className="hd-p-gift" style={{ background: giftSwatch(gift) }}>
              {gift.kind === "fact" && <span className="text-[34px] text-paint">★</span>}
            </span>
          )}
          {done && (
            <span className="hd-burst" aria-hidden="true">
              {Array.from({ length: 14 }, (_, i) => (
                <i key={i} style={{ "--a": `${i * 25.7}deg` } as CSSProperties} />
              ))}
            </span>
          )}
        </button>
        {done && gift && (
          <div className="hd-reveal mt-2" role="status">
            <p className="text-[17px] font-semibold text-paint">{giftName(gift)}</p>
            <p className="mt-1 text-[13px] text-steel">{giftNote(gift)}</p>
          </div>
        )}
        <button className={`${secondaryBtn} mt-5`} onClick={() => ref.current?.close()}>
          {done ? t("Hang it on my tree") : t("Later")}
        </button>
      </div>
    </dialog>
  );
}

/**
 * The slim Winter Paddock strip at the top of the hub: five start lights. Light them in order and, after a beat,
 * it's lights out and today's present opens. The rest of the holidays sits lower down, after the daily games.
 */
export function HolidayStrip() {
  const seen = useSeen();
  const [lit, setLit] = useState(0);
  const [out, setOut] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [unwrap, setUnwrap] = useState(false);
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!holidaySeason()) return null;
  const ready = seen < adventDays();
  const press = (i: number) => {
    if (out || lit === 5) return;
    if (i !== lit) {
      setLit(0);
      setWrong(true);
      timer.current = setTimeout(() => setWrong(false), 400);
      return;
    }
    const n = lit + 1;
    setLit(n);
    if (n < 5) return;
    // the real start: a random hold, then all five go out together
    timer.current = setTimeout(() => {
      setOut(true);
      if (ready) setUnwrap(true);
      else setNote(adventOpen() ? t("Today's present is open. The next one comes with tomorrow's game.") : t("The Advent Garage opens on 18 December."));
      timer.current = setTimeout(() => {
        setOut(false);
        setLit(0);
      }, 1400);
    }, 500 + Math.random() * 1200);
  };
  const toGp = daysToGp();
  return (
    <section aria-label={t("Winter Paddock")} className="hd-strip border-b border-line">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2 md:px-8">
        <div className={`hd-lights flex gap-1.5 ${wrong ? "is-wrong" : ""}`} role="group" aria-label={t("Start lights")}>
          {[0, 1, 2, 3, 4].map((i) => (
            <button key={i} className={`hd-light ${i < lit && !out ? "is-on" : ""} ${i === lit && !out ? "is-next" : ""}`} onClick={() => press(i)} aria-label={t("Light {n}", { n: i + 1 })} />
          ))}
        </div>
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-paint/90" aria-live="polite">
          {out ? (
            <strong className="wide text-[#e8c15a] uppercase">{t("Lights out!")}</strong>
          ) : note ? (
            note
          ) : ready ? (
            <>
              <strong className="text-paint">{t("Present ready.")}</strong> {t("Light all five.")}
            </>
          ) : (
            <>
              <strong className="text-[#e8c15a]">{t("Winter Paddock")}</strong>{" "}
              {toGp > 0 ? t("{n} days to the Christmas GP.", { n: toGp }) : t("Light all five.")}
            </>
          )}
        </p>
        {/* a button, not a #hash link: the app's link handler treats any same-site link as a page and jumps to the top */}
        <button
          type="button"
          onClick={() => document.getElementById("winter-paddock")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
          className="text-[13px] font-semibold whitespace-nowrap text-[#e8c15a] hover:underline"
        >
          {t("Your tree {n}/14", { n: seen })} ↓
        </button>
      </div>
      <Unwrap open={unwrap} onClose={() => setUnwrap(false)} />
    </section>
  );
}

// where the 14 baubles hang on the tree, in % of its box (left, top), from the top down: branch tips from build_tree.py
const SPOTS: [number, number][] = [
  [49, 23], [45, 30], [62, 34], [51, 38], [35, 42], [62, 44], [44, 46],
  [57, 51], [33, 51], [67, 54], [42, 55], [35, 63], [61, 68], [71, 68],
];
// where the paddock's voted baubles hang, clear of the player's (build_tree.py with PADDOCK=...)
// shortcut: 11 points, one vote a day until 27 December; find more with the script if the votes run longer
const PADDOCK_SPOTS: [number, number][] = [
  [53, 29], [42, 36], [59, 58], [46, 65], [27, 66], [19, 69], [34, 70], [78, 71], [41, 73], [26, 74], [64, 74],
];

const VOTED_KEY = "apex.bauble.vote";
const myBaubleVote = (day: string): number | null => {
  try {
    const v = JSON.parse(localStorage.getItem(VOTED_KEY) ?? "null") as { day: string; pick: number } | null;
    return v?.day === day ? v.pick : null;
  } catch {
    return null;
  }
};

/** Today's bauble vote: tap 1 or 2 here (players only). Shares show once you've voted. */
function BaubleVotePoll({ vote }: { vote: BaubleVote }) {
  const [mine, setMine] = useState(() => myBaubleVote(vote.day));
  const [tally, setTally] = useState<[number, number] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = () =>
    rpc<{ pick: number; n: number }[]>("bauble_tally", { p_day: vote.day }).then((rows) => {
      if (rows) setTally([1, 2].map((k) => rows.find((r) => r.pick === k)?.n ?? 0) as [number, number]);
    });
  useEffect(() => {
    if (mine) void load();
  }, [vote.day]); // eslint-disable-line react-hooks/exhaustive-deps
  const cast = async (k: number) => {
    setNote(null);
    const r = await rpc<string>("vote_bauble", { p_device: deviceId(), p_day: vote.day, p_pick: k });
    if (r !== "ok") {
      setNote(r === "noplay" ? t("Play a daily game first, then your vote counts.") : r === "closed" ? t("This vote has closed.") : t("Couldn't reach the server. Try again in a moment."));
      return;
    }
    try {
      localStorage.setItem(VOTED_KEY, JSON.stringify({ day: vote.day, pick: k }));
    } catch {
      // private mode: the server still has it
    }
    setMine(k);
    void load();
  };
  const total = tally ? tally[0] + tally[1] : 0;
  return (
    <div className="hd-tile hd-tile-gold p-4 pl-6">
      <h3 className="wide text-[15px] text-paint uppercase">{t("Pick tomorrow's bauble")}</h3>
      <p className="mt-1 max-w-[62ch] text-[13px] text-steel">
        {t("Every day the paddock hangs a new F1 bauble on the tree. Tap 1 or 2 to vote: the winner goes on everyone's tree.")}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {vote.options.map((id, i) => {
          const share = tally && total ? Math.round((100 * tally[i]) / total) : null;
          return (
            <button
              key={id}
              type="button"
              onClick={() => void cast(i + 1)}
              aria-pressed={mine === i + 1}
              className={`flex items-center gap-2 border px-3 py-1.5 text-left hover:bg-graphite ${mine === i + 1 ? "border-[#e8c15a]" : "border-line"}`}
            >
              <img src={`/baubles/${id}.webp`} alt="" width={52} height={52} />
              <span className="text-[14px] text-paint">
                <span className="num mr-1.5 text-[20px] text-[#e8c15a]">{i + 1}</span>
                {t(BAUBLE_DESIGNS[id].name)}
                {mine && share !== null && <span className="num ml-2 text-[14px] text-steel">{share}%</span>}
              </span>
            </button>
          );
        })}
        <span className="flex gap-2">
          {SOCIAL.filter((s) => s.id === "instagram" || s.id === "tiktok").map((s) => (
            <a key={s.id} className={secondaryBtn} href={s.url} target="_blank" rel="noopener noreferrer">
              {s.name}
            </a>
          ))}
        </span>
      </div>
      <p className="mt-2 text-[12px] text-steel" aria-live="polite">
        {note ?? (mine ? t("Your vote: {n}. You can change it until the end of the day.", { n: mine }) : null)}
      </p>
    </div>
  );
}

/**
 * Winter Paddock, after the daily games (15 to 30 December): the player's tree, a bauble for every box opened
 * in the Advent Garage (a box for each day played from 18 to 31 December), the star when all fourteen are on; the gift
 * lap, the Family GP and the 2027 predictions. On Christmas Day it names the Daily Quali the Christmas Grand Prix.
 */
export function HolidayBand() {
  const [on, setOn] = useState(holidayOn);
  const seen = useSeen();
  const [pick, setPick] = useState<number | null>(null);
  const [unwrap, setUnwrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const vote = openVote();
  if (!holidaySeason() && !on) return null;
  const earned = adventDays();
  const flip = () => {
    setHoliday(!on);
    setOn(!on);
  };
  const gift = async () => {
    const text = t("A Christmas gift lap for you: play today's Lapdle and we both get the Candy Cane livery for our car. {link}", { link: shareLink("/", "giftlap") });
    setCopied(await shareOrCopy(text, "gift-lap"));
  };
  const today = dateKey();
  const christmas = today === CHRISTMAS_GP;
  const toGp = daysToGp();
  const full = seen >= BOXES.length;
  const picked = pick !== null && pick < seen ? BOXES[pick] : null;
  return (
    <section id="winter-paddock" aria-label={t("Winter Paddock")} className="hd-band scroll-mt-16 border-t border-line">
      <Garland />
      <div className="mx-auto max-w-[1240px] space-y-6 px-4 pt-6 pb-10 md:px-8">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <h2 className="wide hd-title flex items-center gap-2 text-[26px] leading-none uppercase md:text-[34px]">
              <Snowflake aria-hidden="true" weight="bold" className="hd-flake shrink-0 text-[0.8em]" />
              {t("Winter Paddock")}
            </h2>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-snug text-paint/90">
              {christmas
                ? <strong className="text-paint">{t("Today's Daily Quali is the Christmas Grand Prix. Merry Christmas!")}</strong>
                : t("Snow on the grid until 2 January, and a present in the Advent Garage for every day you play.")}
            </p>
          </div>
          {toGp > 0 && (
            <p className="hd-count flex items-baseline gap-2 px-3 py-2" aria-label={t("{n} days to the Christmas Grand Prix", { n: toGp })}>
              <span className="num wide text-[28px] leading-none">{toGp}</span>
              <span className="text-[12px] leading-tight font-semibold uppercase">{t("days to the")}<br />{t("Christmas GP")}</span>
            </p>
          )}
          <button className={secondaryBtn} onClick={flip}>
            {on ? t("Classic look") : t("Winter look")}
          </button>
        </div>

        <div className="grid items-center gap-6 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className={`hd-tree mx-auto ${full ? "is-full" : ""}`}>
            <Star aria-hidden="true" weight="fill" className="hd-star" />
            <FirTree className="hd-fir" />
            <ol aria-label={t("Advent Garage")}>
              {SPOTS.map(([x, y], i) => {
                const style = { left: `${x}%`, top: `${y}%` } as CSSProperties;
                if (i < seen)
                  return (
                    <li key={i} style={style}>
                      <button className={`hd-bauble ${pick === i ? "is-picked" : ""}`} style={{ background: giftSwatch(BOXES[i]) }} onClick={() => setPick(pick === i ? null : i)} aria-label={giftName(BOXES[i])} aria-pressed={pick === i} />
                    </li>
                  );
                if (i === seen && i < earned)
                  return (
                    <li key={i} style={style}>
                      <button className="hd-bauble is-ready" onClick={() => setUnwrap(true)} aria-label={t("Open box {n}", { n: i + 1 })}>?</button>
                    </li>
                  );
                return <li key={i} style={style}><span className={`hd-hook ${i === 9 ? "is-big" : ""}`} aria-label={t("Box {n}, still wrapped", { n: i + 1 })} /></li>;
              })}
            </ol>
            <ul aria-label={t("The paddock's baubles")}>
              {paddockBaubles().slice(0, PADDOCK_SPOTS.length).map((b, i) => (
                <li key={i} className="hd-paddock" style={{ left: `${PADDOCK_SPOTS[i][0]}%`, top: `${PADDOCK_SPOTS[i][1]}%` }}>
                  <img src={`/baubles/${b.id}.webp`} alt={t(b.name)} width={26} height={26} />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="wide text-[15px] text-paint uppercase">{t("Advent Garage")} <span className="num text-[#e8c15a]">{seen}/14</span></h3>
            <p className="mt-1 max-w-[62ch] text-[13px] text-steel">
              {t("Play any daily game from 18 to 31 December and a box opens. Missed a day? The next day you play opens the next box. Box 10 holds the Christmas Special livery.")}{" "}
              {t("Every box you open hangs on your tree. Fill it and the star lights up.")}
            </p>
            <div className="mt-4 min-h-[76px]">
              {picked ? (
                <div className="hd-tile hd-tile-gold p-3 pl-5" role="status">
                  <p className="text-[15px] font-semibold text-paint">{giftName(picked)}</p>
                  <p className="mt-0.5 text-[13px] text-steel">{giftNote(picked)}</p>
                </div>
              ) : seen < earned ? (
                <button className={primaryBtn} onClick={() => setUnwrap(true)}>{t("Unwrap today's present")}</button>
              ) : (
                <p className="text-[13px] text-paint/80">{full ? t("All fourteen on the tree. Merry Christmas!") : seen ? t("Tap a bauble to see what was inside.") : adventOpen() ? t("Play a daily game and your first box opens.") : t("The Advent Garage opens on 18 December.")}</p>
              )}
            </div>
          </div>
        </div>

        {vote && <BaubleVotePoll vote={vote} />}
        {today >= WRAPPED_FROM && (
          <a href={withLang("/wrapped")} className="wr-tile wr-blue">
            <strong aria-hidden="true">2026</strong>
            <img src="/cars/story-front.webp" alt="" width={1200} height={370} loading="lazy" />
            <span className="relative flex items-start justify-between gap-4">
              <span className="max-w-[24ch] text-[22px] leading-[1.05] font-black [font-stretch:125%]">{t("Your Wrapped is ready")}</span>
              <ArrowRightIcon aria-hidden="true" weight="bold" className="mt-0.5 shrink-0 text-[24px]" />
            </span>
          </a>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="hd-tile hd-tile-candy flex flex-col gap-3 p-4 pl-6">
            <h3 className="wide flex items-center gap-2 text-[15px] text-paint uppercase">
              <GiftIcon aria-hidden="true" weight="bold" className="hd-bob text-[#e8c15a]" />
              {t("Gift lap")}
            </h3>
            <p className="flex-1 text-[13px] text-steel">{t("Send a friend today's lap. When they play, you both get the Candy Cane livery.")}</p>
            <button className={`${secondaryBtn} self-start`} onClick={() => void gift()}>
              {copied ? t("Link copied") : t("Send a gift lap")}
            </button>
          </div>
          <div className="hd-tile hd-tile-pine flex flex-col gap-3 p-4 pl-6">
            <h3 className="wide flex items-center gap-2 text-[15px] text-paint uppercase">
              <UsersThree aria-hidden="true" weight="bold" className="text-[#e8c15a]" />
              {t("Family GP")}
            </h3>
            <p className="flex-1 text-[13px] text-steel">{t("Round the Christmas table: one phone, the same corner, two runs each. Best run wins.")}</p>
            <a className={`${secondaryBtn} self-start`} href={`${withLang("/make-the-corner")}?family`}>
              {t("Start a Family GP")}
            </a>
          </div>
        </div>
        {!seasonBandOn() && (
          <div className="hd-tile hd-tile-gold p-4 pl-6">
            <Predictions />
          </div>
        )}
      </div>
      <Unwrap open={unwrap} onClose={() => setUnwrap(false)} />
    </section>
  );
}
