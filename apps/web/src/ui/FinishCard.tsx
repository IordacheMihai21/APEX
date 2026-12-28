import { type ReactNode, useEffect, useRef, useState } from "react";
import { tomorrowQuali } from "../games/tomorrow";
import { t, tn } from "../i18n";
import { playStreak } from "../games/profile";
import { GAMES, type GameId, todayProgress } from "../games/registry";
import { msToNextDay } from "../modes/daily";
import { shared } from "../games/events";
import { track } from "../analytics";
import { ChevronRight, Share, Swords } from "./icons";
import { KofiButton } from "./Kofi";
import { ShareDayButton, canSharePicture, sharePicture, shareOrCopy } from "./ShareDay";
import { primaryBtn, secondaryBtn } from "./styles";
import { ReminderOffer } from "./Reminder";
import { challengeFor, challengeMessage } from "../games/scoreChallenge";

/** Where a finished game can send the player next (App listens for this). */
export type GoTo = GameId;
export const go = (to: GoTo) => window.dispatchEvent(new CustomEvent<GoTo>("lapdle:go", { detail: to }));

function clock(ms: number) {
  const x = Math.floor(ms / 1000);
  return `${String(Math.floor(x / 3600)).padStart(2, "0")}:${String(Math.floor((x % 3600) / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
}

/**
 * The end-of-game card every minigame shows, the way daily-game sites close a
 * round: what happened in one line, the result large, the player's numbers,
 * Share, then what to do next (another go, the countdown to tomorrow's, the
 * other games). Escape, the cross or a tap outside closes it; the game's own
 * result stays on the page underneath.
 */
export function FinishCard({
  game,
  eyebrow,
  title,
  tone = "neutral",
  value,
  valueLabel,
  message,
  stats,
  shareText,
  again,
  daily,
  extra,
  onClose,
}: {
  game: GoTo;
  eyebrow: string;
  title: string;
  tone?: "win" | "loss" | "neutral";
  value: string;
  valueLabel?: string;
  message?: string;
  stats: [string, string][];
  shareText: string;
  /** another go, for the endless and practice modes */
  again?: { label: string; onClick: () => void };
  /** a daily puzzle: show the countdown to the next one */
  daily?: string;
  /** an offer under the message, such as an extra life after a lost daily game */
  extra?: ReactNode;
  onClose: () => void;
}) {
  const [left, setLeft] = useState(msToNextDay);
  const [copied, setCopied] = useState(false);
  const [dared, setDared] = useState(false);
  const [pictured, setPictured] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  // what the share will say, shown before it is sent (the link line left out)
  const preview = shareText.replace(/\n?https?:\/\/\S+\s*$/, "");
  // the result as a picture, drawn once when the card opens, so Share sends it at once
  // (a phone's share sheet must open straight from the tap)
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    let url: string | null = null;
    import("./shareCard")
      .then((m) => m.resultCard({ eyebrow, title, tone, value, valueLabel, message, stats, preview }))
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setCard({ blob, url });
      })
      .catch(() => {
        /* no canvas: the text share still works */
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // drawn once per card
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    close.current?.focus();
    const id = setInterval(() => setLeft(msToNextDay()), 1000);
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => {
      clearInterval(id);
      window.removeEventListener("keydown", k);
    };
  }, [onClose]);

  const share = async () => {
    shared(game);
    if (await shareOrCopy(shareText, game)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };
  // a daily game with its own page can be sent as a challenge: the friend plays the same round
  const route = GAMES.find((g) => g.id === game)?.route ?? null;
  const friend = daily ? challengeFor(game) : null;
  const dare = async () => {
    if (!route) return;
    shared(`challenge-${game}`);
    if (await shareOrCopy(challengeMessage(game, route, eyebrow, value), `challenge-${game}`)) {
      setDared(true);
      setTimeout(() => setDared(false), 1800);
    }
  };
  // the card as a picture, for stories: the text is copied too, so the link can be pasted where the app drops it
  const picture = async () => {
    if (!card) return;
    shared(`picture-${game}`);
    if (await sharePicture(shareText, card.blob)) {
      setPictured(true);
      setTimeout(() => setPictured(false), 4000);
    }
  };
  // read when the card opens: the game that just finished has already saved its result
  const progress = todayProgress();
  const streak = playStreak();
  const doneToday = new Set(progress.items.filter((i) => i.status.state === "done").map((i) => i.game.id));
  // today's unplayed games first, then the rest; the game just played is not offered again
  const next = GAMES.filter((g) => g.id !== game)
    .map((g) => ({ g, left: g.inDailySet && !doneToday.has(g.id), done: g.inDailySet && doneToday.has(g.id) }))
    .sort((a, b) => Number(b.left) - Number(a.left));
  // the next of today's games, offered right under Share: one tap from one game to the next
  const upNext = next.find((n) => n.left)?.g ?? null;
  const playNext = (id: GameId, from: "button" | "list") => {
    track("Play next", { from: game, to: id, place: from });
    go(id);
  };

  const titleTone = tone === "win" ? "text-green" : tone === "loss" ? "text-paint" : "text-paint";
  return (
    <div
      className="fixed inset-0 z-20 flex cursor-default items-end justify-center bg-night/80 backdrop-blur-[2px] sm:items-center sm:p-4"
      // a game's stage can itself be one big tap target: nothing on the card reaches it
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="finish-in max-h-[92dvh] w-full overflow-y-auto border-t border-line bg-board px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:max-w-[400px] sm:border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="caption">{eyebrow}</span>
          <button ref={close} onClick={onClose} aria-label={t("Close")} className="-mr-2 grid h-9 w-9 place-items-center text-[22px] leading-none text-steel hover:text-paint">
            ×
          </button>
        </div>

        <h2 className={`wide mt-1 text-[28px] leading-[1.05] ${titleTone}`}>{title}</h2>
        <div className="mt-4 flex items-baseline gap-3">
          <span className="wide num text-[48px] leading-none text-paint">{value}</span>
          {valueLabel && <span className="caption">{valueLabel}</span>}
        </div>
        {message && <p className="mt-2 text-[15px] leading-snug text-paint/80">{message}</p>}
        {friend && <p className="mt-2 text-[14px] text-steel">{t("Your friend got {value}.", { value: friend })}</p>}
        {extra}

        <dl className="mt-5 grid border-y border-line py-3 text-center" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
          {stats.map(([label, v]) => (
            <div key={label} className="flex flex-col-reverse gap-1">
              <dt className="caption">{label}</dt>
              <dd className="wide num text-[20px] leading-none text-paint">{v}</dd>
            </div>
          ))}
        </dl>

        {/* what Share sends: the picture where it could be drawn, else the text */}
        {card ? (
          <>
            <img src={card.url} alt={preview} className="mx-auto mt-4 aspect-[4/5] w-full max-w-[260px] border border-line" />
            {canSharePicture() && (
              <p className="mt-1.5 text-center text-[13px] text-steel">
                <button className="underline decoration-steel/50 underline-offset-2 hover:text-paint" onClick={picture}>
                  {t("Share the picture")}
                </button>
                {pictured && <span className="block">{t("Your result is copied too: paste it under the picture for the link.")}</span>}
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 border border-line bg-night/60 px-3 py-2.5 text-[13px] leading-snug whitespace-pre-line text-paint/85" aria-label={t("Your result to share")}>
            {preview}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2.5">
          <button className={`${primaryBtn} flex-1 basis-36`} onClick={share}>
            <Share className="h-4 w-4" />
            {copied ? t("Copied") : t("Share")}
          </button>
          {again && (
            <button className={`${secondaryBtn} flex-1 basis-28`} onClick={again.onClick}>
              {again.label}
            </button>
          )}
        </div>
        {upNext && (
          <button className={`${secondaryBtn} mt-2.5 w-full justify-between border-ink/60`} onClick={() => playNext(upNext.id, "button")}>
            <span className="min-w-0 truncate">{t("Next: {game}", { game: upNext.name })}</span>
            <ChevronRight className="h-4 w-4 shrink-0" />
          </button>
        )}
        <div className="mt-4 border border-line bg-night/60 px-3 py-3 text-center">
          <p className="text-[13px] leading-snug text-steel">{t("Lapdle is free to play. A coffee helps keep the servers running.")}</p>
          <KofiButton className="mt-2" />
        </div>
        {daily && <ReminderOffer from={game} className="mt-3" />}
        {daily && route && (
          <button className={`${secondaryBtn} mt-2.5 w-full`} onClick={dare}>
            <Swords className="h-4 w-4" />
            {dared ? t("Copied") : t("Challenge a friend")}
          </button>
        )}
        {daily && (
          <p className="mt-3 text-[13px] text-steel">
            {t(`Next ${daily} in`)} <span className="num font-semibold text-paint">{clock(left)}</span>
          </p>
        )}
        {/* a reason to come back: tomorrow's circuit is known, and so is the streak it keeps */}
        <p className="mt-1.5 text-[13px] text-steel">
          {t("Tomorrow's Daily Quali:")} <span className="font-semibold text-paint">{tomorrowQuali()}</span>.
          {streak.current > 0 && ` ${t("Come back to make it a {n}-day streak.", { n: streak.current + 1 })}`}
        </p>

        {/* today's set: how much is done, the streak, then what's left first */}
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="flex items-center gap-2.5">
            <span className="caption">{t("Today")}</span>
            <span className="num text-[15px] font-semibold text-paint">
              {progress.done}/{progress.total}
              <span className="sr-only"> {t("daily games played")}</span>
            </span>
            <span className="flex gap-1" aria-hidden="true">
              {progress.items.map((i) => (
                <span key={i.game.id} className={`h-1.5 w-4 ${i.status.state === "done" ? "bg-ink" : "bg-asphalt"}`} />
              ))}
            </span>
          </span>
          <span className="text-[13px] text-steel">
            {/* the count in the sentence, picked out ("1 día de racha", "3 días de racha") */}
            {tn(streak.current, "{n} day streak", "{n}-day streak")
              .split(/(\d+)/)
              .map((part, i) => (i % 2 ? <span key={i} className="wide num text-[16px] text-paint">{part}</span> : part))}
          </span>
        </div>

        <div className="mt-3 flex">
          <ShareDayButton className={`${secondaryBtn} flex-1`} />
        </div>

        <h3 className="caption mt-4">{progress.done === progress.total ? t("All of today's done. Play more") : t("Play next")}</h3>
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {next.map(({ g, left, done }) => (
            <li key={g.id}>
              <button className="group flex w-full items-center gap-3 py-2.5 text-left" onClick={() => playNext(g.id, "list")}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[15px] font-semibold text-paint">
                    {g.name}
                    {left && <span className="bg-ink px-1.5 py-px text-[11px] font-bold tracking-[0.04em] text-night uppercase">{t("Today")}</span>}
                    {done && <span className="text-[12px] font-semibold text-steel">{t("Done")}</span>}
                  </span>
                  <span className="block truncate text-[13px] text-steel">{g.tagline}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-steel transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
