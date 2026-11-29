import { useEffect, useMemo, useRef, useState } from "react";
import { t, tn } from "../i18n";
import { HowToPlay, modalOpen } from "./HowToPlay";
import { AdBelow } from "./Ads";
import { GameAbout } from "../content/GameAbout";
import { FinishCard } from "./FinishCard";
import { NextToday } from "./NextToday";
import { gameFinished, gameStarted } from "../games/events";
import DATA from "../game/contexto.json";
import { dailyNumber } from "../modes/daily";
import { suggest } from "../modes/deepcut";
import { type Band, type ContextoData, band, barWidth, contextoDay, contextoDoneDays, contextoOver, contextoShare, dailySecret, hintFor, ranking, saveContextoDay } from "../modes/contexto";
import { primaryBtn } from "./styles";
import { shareLink } from "../shareLink";

const data = DATA as unknown as ContextoData;
const names = data.drivers.map((d) => d[0]);
const BAND_VAR: Record<Band, string> = { green: "var(--color-green)", yellow: "var(--color-yellow)", red: "var(--color-kerb)" };
const TIER = ["Never on the podium", "Podium finisher", "Race winner", "World champion"];

/** One guess: the driver, their place, and a bar that fills to how close they are. */
function Row({ i, rank, latest, hint }: { i: number; rank: number; latest?: boolean; hint?: boolean }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGo(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const b = band(rank);
  return (
    <li className={`dc-in relative flex h-11 items-center gap-3 overflow-hidden px-3 ${latest ? "bg-graphite ring-1 ring-ink" : "bg-graphite"}`}>
      <span className="dc-bar absolute inset-y-0 left-0 opacity-35" style={{ width: go ? `${barWidth(rank, names.length)}%` : "0%", background: BAND_VAR[b] }} />
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: BAND_VAR[b] }} />
      <span className="wide relative min-w-0 flex-1 truncate text-[15px] text-paint">
        {names[i]}
        {hint && <span className="caption ml-2 !text-[10px] uppercase">{t("Hint")}</span>}
      </span>
      <span className="wide num relative text-[17px]" style={{ color: BAND_VAR[b] }}>
        P{rank}
      </span>
    </li>
  );
}

/** The secret driver, shown when the day is over: who they were and what the order was built from. */
function Reveal({ secret, solved }: { secret: number; solved: boolean }) {
  const [name, nation, tier, starts, seasons] = data.drivers[secret];
  const years = seasons.map((s) => (s % 100) + 1950);
  const teams = [...new Set(seasons.map((s) => data.teams[Math.floor(s / 100)]))];
  return (
    <div className="dc-in dc-stage mt-5 border border-line p-5 md:p-6">
      <p className={`caption relative ${solved ? "text-green" : "text-kerb"}`}>{solved ? t("P1. You found the secret driver") : t("Retired. The secret driver was")}</p>
      <p className="wide relative mt-2 text-[clamp(26px,6vw,44px)] leading-none text-paint">{name}</p>
      <dl className="relative mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px] md:grid-cols-4">
        {[
          [t("Nationality"), data.nations[nation]],
          [t("Seasons"), `${Math.min(...years)}–${Math.max(...years)}`],
          [t("Starts"), String(starts)],
          [t("Record"), t(TIER[tier])],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="caption">{k}</dt>
            <dd className="text-paint">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="caption relative mt-3">{t("Teams")}</p>
      <p className="relative text-[14px] text-paint">{teams.join(", ")}</p>
    </div>
  );
}

/**
 * Grid Contexto: guess the secret driver; every guess shows its place in the order of how much that driver has in common
 * with the secret one, P1 being the secret driver.
 */
export function GridContexto() {
  const secret = useMemo(() => dailySecret(data), []);
  const rank = useMemo(() => ranking(data.drivers, secret), [secret]);
  const [day, setDay] = useState(contextoDay);
  const [query, setQuery] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [finish, setFinish] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const over = contextoOver(day);
  const taken = new Set(day.guesses);
  const hits = over ? [] : suggest(names, query, 7);
  const latest = day.guesses[day.guesses.length - 1];
  const sorted = [...day.guesses].sort((a, b) => rank[a] - rank[b]);
  const best = day.guesses.length ? Math.min(...day.guesses.map((g) => rank[g])) : null;

  const update = (next: typeof day) => {
    saveContextoDay(next);
    setDay(next);
    if (contextoOver(next)) {
      gameFinished("grid-contexto", "daily", { score: next.solved ? bucket(next.guesses.length) : "retired" });
      window.setTimeout(() => setFinish(true), 1600);
    }
  };

  const guess = (i: number, fromHint = false) => {
    if (over) return;
    if (taken.has(i)) {
      setNote(t("{name} is already on your list: P{rank}", { name: names[i], rank: rank[i] }));
      return;
    }
    if (!day.guesses.length) gameStarted("grid-contexto", "daily");
    setNote(null);
    setQuery("");
    update({ ...day, guesses: [...day.guesses, i], hints: fromHint ? [...day.hints, i] : day.hints, solved: i === secret || undefined });
    input.current?.focus();
  };

  const hint = () => {
    const h = hintFor(rank, day.guesses);
    if (h !== null) guess(h, true);
  };
  const retire = () => !over && update({ ...day, gaveUp: true });

  useEffect(() => {
    if (!over && !modalOpen()) input.current?.focus();
  }, [over]);

  const done = contextoDoneDays();

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[680px] px-4 pt-4 pb-12 md:px-8 md:pt-6 lg:pt-10">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="wide text-[clamp(26px,6vw,52px)] leading-none text-paint">{t("Grid Contexto")}</h1>
              <HowToPlay game="grid-contexto" />
            </div>
            <p className="mt-1.5 text-[14px] text-steel md:mt-2 md:text-[15px]">{t("Find the secret driver. The closer your guess, the higher it starts.")}</p>
          </div>
          <p className="shrink-0 text-right">
            <span className="wide num block text-[22px] leading-none text-paint md:text-[26px]">{best ? `P${best}` : "–"}</span>
            <span className="caption mt-1 block">{t("#{n} · best", { n: dailyNumber() })}</span>
          </p>
        </div>

        {!over && (
          <div className="relative mt-5">
            <input
              ref={input}
              value={query}
              onChange={(e) => (setQuery(e.target.value), setNote(null))}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (hits.length) guess(hits[0]);
              }}
              placeholder={t("Type a driver")}
              aria-label={t("Your guess")}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-13 w-full border border-line bg-night px-4 text-[18px] text-paint outline-none transition-colors focus:border-ink"
            />
            <ul className="absolute inset-x-0 z-10 divide-y divide-line border border-line border-t-0 bg-night empty:hidden">
              {hits.map((i, k) => (
                <li key={i} className="dc-in" style={{ animationDelay: `${k * 30}ms` }}>
                  <button className="flex w-full items-center justify-between px-4 py-3 text-left text-[16px] text-paint hover:bg-graphite focus:bg-graphite" onClick={() => guess(i)}>
                    {names[i]}
                    {taken.has(i) ? <span className="caption !text-[10px]">P{rank[i]}</span> : k === 0 && <span className="caption hidden !text-[10px] md:inline">Enter</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {note && <p className="dc-in mt-2 text-[14px] text-yellow">{note}</p>}

        {!over && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <button className="caption border border-line px-3 py-2 !text-[11px] tracking-[0.12em] text-paint uppercase hover:border-ink disabled:opacity-40" onClick={hint} disabled={best !== null && best <= 2}>
              {t("Hint")}
            </button>
            <span className="caption">{tn(day.guesses.length, "{n} guess", "{n} guesses")}</span>
            <button className="caption border border-line px-3 py-2 !text-[11px] tracking-[0.12em] text-steel uppercase hover:border-kerb hover:text-kerb" onClick={retire} disabled={!day.guesses.length}>
              {t("Retire")}
            </button>
          </div>
        )}

        {over && <Reveal secret={secret} solved={!!day.solved} />}
        {over && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={primaryBtn} onClick={() => setFinish(true)}>
              {t("See result")}
            </button>
            <NextToday />
          </div>
        )}

        {latest !== undefined && !over && (
          <ol className="mt-5">
            <Row key={`latest-${latest}`} i={latest} rank={rank[latest]} latest hint={day.hints.includes(latest)} />
          </ol>
        )}

        {day.guesses.length > 0 ? (
          <ol className="mt-3 grid gap-1">
            {sorted.map((g) => (
              <Row key={g} i={g} rank={rank[g]} hint={day.hints.includes(g)} />
            ))}
          </ol>
        ) : (
          <div className="dc-stage mt-6 border border-line p-5 md:p-6">
            <p className="caption relative">{t("How close is your guess?")}</p>
            <p className="relative mt-2 text-[16px] text-steel">{t("Every driver since 1950 is ranked by how much they share with the secret one: teammates, teams, nationality, era and record. P1 is the secret driver.")}</p>
            <ol className="relative mt-4 grid gap-1" aria-hidden="true">
              {(
                [
                  ["Teammate", 3],
                  ["Same country", 60],
                  ["Nothing in common", 640],
                ] as const
              ).map(([label, r]) => (
                <li key={label} className="relative flex h-10 items-center justify-between overflow-hidden bg-graphite px-3">
                  <span className="absolute inset-y-0 left-0 opacity-35" style={{ width: `${barWidth(r, names.length)}%`, background: BAND_VAR[band(r)] }} />
                  <span className="relative text-[14px] text-paint">{t(label)}</span>
                  <span className="wide num relative text-[15px]" style={{ color: BAND_VAR[band(r)] }}>
                    P{r}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      <GameAbout id="grid-contexto" />
      <AdBelow />

      {finish && over && (
        <FinishCard
          game="grid-contexto"
          eyebrow={t("Grid Contexto #{n}", { n: dailyNumber() })}
          title={day.solved ? names[secret] : t("Retired")}
          tone={day.solved ? "win" : "loss"}
          value={day.solved ? String(day.guesses.length) : "DNF"}
          valueLabel={day.solved ? tn(day.guesses.length, "guess", "guesses") : t("best P{rank}", { rank: best ?? "-" })}
          message={day.hints.length ? tn(day.hints.length, "{n} hint used", "{n} hints used") : t("No hints")}
          stats={[
            [t("Played"), String(done.length)],
            [t("Hints"), String(day.hints.length)],
            [t("Best guess"), best ? `P${best}` : "-"],
          ]}
          shareText={contextoShare(day, rank, shareLink("/grid-contexto", "share-grid-contexto"))}
          daily="secret driver"
          onClose={() => setFinish(false)}
        />
      )}
    </div>
  );
}

const bucket = (n: number) => (n <= 5 ? "1-5" : n <= 10 ? "6-10" : n <= 20 ? "11-20" : n <= 40 ? "21-40" : "41+");
