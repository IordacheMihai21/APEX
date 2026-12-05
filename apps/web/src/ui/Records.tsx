import { useEffect, useState } from "react";
import { PHYSICS_VERSION } from "@apex/engine";
import { CATALOG } from "../game/catalog";
import { OUTLINES } from "../game/outlines";
import { CIRCUITS } from "../modes/circuits";
import { CONDITION_NAME, LAUNCH, dailyCondition, dailyNumber, dailyTrack } from "../modes/daily";
import { type BoardDay, type LapRecord, ONLINE, fetchRecentBoards, fetchRecords } from "../online";
import { LANG, t, withLang } from "../i18n";
import { delta, lapTime } from "./format";
import { RecordChallenge } from "./RecordChallenge";
import { SOCIAL } from "../legal";

const fmt = new Intl.DateTimeFormat(LANG === "es" ? "es" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
const dateOf = (day: string) => fmt.format(new Date(`${day}T12:00:00`));
const nameOf = (id: string) => CATALOG.find((c) => c.id === id)?.name ?? id;
const CONDITIONS = ["dry", "wet", "lowdf"] as const;

/** The perfect lap for a circuit in a condition (ms), the yardstick for every record. */
function perfect(trackId: string, condition: (typeof CONDITIONS)[number]): number | null {
  const o = OUTLINES[trackId];
  if (!o) return null;
  return condition === "dry" ? o.lapMs : (o.conditions[condition]?.lapMs ?? null);
}

/** A lap from that day's real Daily Quali board (since launch): test laps and laps on other circuits don't count. */
const scheduled = (r: { day: string; trackId: string; condition: string }) => r.day >= LAUNCH && dailyTrack(r.day) === r.trackId && dailyCondition(r.day) === r.condition;

type Load<T> = { state: "loading" } | { state: "ok"; data: T } | { state: "error" };

/**
 * Lap records: the fastest Daily Quali lap ever timed on each circuit and
 * condition, set against the perfect lap, and the last 30 days of daily
 * boards. Live from the leaderboard (online.ts); totals only, never a player.
 */
export function Records() {
  const [records, setRecords] = useState<Load<LapRecord[]>>({ state: "loading" });
  const [boards, setBoards] = useState<Load<BoardDay[]>>({ state: "loading" });
  useEffect(() => {
    let live = true;
    fetchRecords(PHYSICS_VERSION).then((r) => live && setRecords(r ? { state: "ok", data: r.filter(scheduled) } : { state: "error" }));
    fetchRecentBoards().then((b) => live && setBoards(b ? { state: "ok", data: b.filter(scheduled) } : { state: "error" }));
    return () => {
      live = false;
    };
  }, []);

  const unreachable = (
    <p className="mt-4 border-t border-line pt-5 text-[15px] text-paint/85">
      {ONLINE ? t("The records couldn't be loaded. Check your connection and open this page again.") : t("Records are kept by the leaderboard on the live site, lapdle.com.")}
    </p>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-4 pt-8 pb-14 md:px-8 lg:pt-12">
        <h1 className="wide text-[clamp(32px,6vw,56px)] leading-none text-paint">{t("Lap records")}</h1>
        <p className="mt-3 max-w-[60ch] text-[15px] text-steel">
          {t("The fastest Daily Quali lap ever driven on each circuit, timed by the server, against the perfect lap the physics allows. A circuit gets a record the first day it comes up in those conditions.")}
        </p>

        <div className="mt-6 -mx-4 md:-mx-8"><RecordChallenge /></div>

        <ClaimCircuit records={records.state === "ok" ? records.data : []} />

        <section aria-labelledby="records-h" className="mt-8">
          <h2 id="records-h" className="wide text-[24px] leading-none text-paint">
            {t("All-time records")}
          </h2>
          {records.state === "loading" ? (
            <ul className="mt-4 divide-y divide-line border-y border-line" aria-busy="true">
              {CIRCUITS.slice(0, 6).map((c) => (
                <li key={c.id} className="h-[60px] animate-pulse bg-board/40" />
              ))}
            </ul>
          ) : records.state === "error" ? (
            unreachable
          ) : (
            <RecordTable records={records.data} />
          )}
        </section>

        <section aria-labelledby="boards-h" className="mt-12">
          <h2 id="boards-h" className="wide text-[24px] leading-none text-paint">
            {t("The last 30 days")}
          </h2>
          <p className="mt-2 text-[14px] text-steel">{t("Every daily board: how many played, the fastest lap and the median.")}</p>
          {boards.state === "loading" ? (
            <div className="mt-4 h-40 animate-pulse bg-board/40" aria-busy="true" />
          ) : boards.state === "error" ? (
            unreachable
          ) : boards.data.length === 0 ? (
            <p className="mt-4 border-t border-line pt-5 text-[15px] text-paint/85">{t("No laps on the board yet. Drive today's Daily Quali to put the first one there.")}</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="num w-full min-w-[520px] text-left text-[14px]">
                <thead className="text-[12px] tracking-[0.04em] text-steel uppercase">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-3 font-semibold">{t("Day")}</th>
                    <th className="py-2 pr-3 font-semibold">{t("Circuit")}</th>
                    <th className="py-2 pr-3 text-right font-semibold">{t("Players")}</th>
                    <th className="py-2 pr-3 text-right font-semibold">{t("Fastest")}</th>
                    <th className="py-2 text-right font-semibold">{t("Median")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {boards.data.map((b) => (
                    <tr key={`${b.day}-${b.trackId}-${b.condition}`}>
                      <td className="py-2.5 pr-3 text-steel">
                        {t("No. {n}", { n: dailyNumber(b.day) })} <span className="hidden sm:inline">· {dateOf(b.day)}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-paint">
                        {nameOf(b.trackId)}
                        {b.condition !== "dry" && <span className="text-steel">, {t(CONDITION_NAME[b.condition]).toLowerCase()}</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-right">{b.players}</td>
                      <td className="py-2.5 pr-3 text-right text-paint">{lapTime(b.bestMs)}</td>
                      <td className="py-2.5 text-right">{lapTime(b.medianMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** Practice any other circuit against its live dry benchmark and share a challenge link for a community spotlight. */
function ClaimCircuit({ records }: { records: LapRecord[] }) {
  const [trackId, setTrackId] = useState("spa");
  const circuits = CIRCUITS.filter((c) => c.id !== "monza");
  const target = records.find((r) => r.trackId === trackId && r.condition === "dry");
  const discord = SOCIAL.find((site) => site.id === "discord");
  const name = nameOf(trackId);

  return (
    <section id="claim-circuit" aria-labelledby="claim-circuit-h" className="mt-6 scroll-mt-6 border border-line bg-board p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="claim-circuit-h" className="wide text-[22px] leading-none text-paint">{t("Claim a circuit")}</h2>
        {discord && <a href={discord.url} target="_blank" rel="noreferrer" className="text-[14px] text-paint underline decoration-paint/40 underline-offset-4 hover:decoration-paint">{t("Share your lap on Discord")}</a>}
      </div>
      <p className="mt-2 max-w-[65ch] text-[14px] leading-snug text-steel">
        {t("Pick another circuit, chase its dry benchmark in Free Practice, and share your best lap for a community spotlight. Official records come from the scheduled Daily Quali.")}
      </p>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_120px] items-end gap-3 border-t border-line pt-4 lg:grid-cols-[minmax(0,1fr)_130px_auto]">
        <label className="flex min-w-0 flex-col gap-1 text-[13px] text-steel">
          {t("Circuit")}
          <select value={trackId} onChange={(event) => setTrackId(event.target.value)} className="min-h-11 w-full min-w-0 border border-paint/25 bg-night px-3 text-[15px] text-paint focus-visible:outline-2 focus-visible:outline-ink">
            {circuits.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="pb-1">
          <span className="block text-[13px] text-steel">{t("Dry record")}</span>
          <span className="num wide text-[20px] text-paint">{target ? lapTime(target.lapMs) : "—"}</span>
        </div>
        <a href={`${withLang("/")}?play=practice&track=${trackId}`} className="col-span-2 inline-flex min-h-11 items-center justify-center bg-ink px-4 text-[14px] font-bold text-night hover:bg-ink-hot lg:col-span-1">
          {t("Drive {circuit}", { circuit: name })}
        </a>
      </div>
    </section>
  );
}

function RecordTable({ records }: { records: LapRecord[] }) {
  const of = (id: string, cond: string) => records.find((r) => r.trackId === id && r.condition === cond);
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {CIRCUITS.map((c) => {
        const rows = CONDITIONS.map((cond) => ({ cond, rec: of(c.id, cond) })).filter((r) => r.cond === "dry" || r.rec);
        return (
          <li key={c.id} className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-x-4 py-3.5 sm:grid-cols-[44px_200px_minmax(0,1fr)]">
            <svg viewBox="0 0 1000 1000" className="row-span-2 h-11 w-11 sm:row-span-1" aria-hidden="true">
              <path d={OUTLINES[c.id].outline} fill="none" stroke="#f2f2ee" strokeWidth={50} strokeLinejoin="round" />
            </svg>
            <p className="wide pt-1 text-[16px] leading-tight text-paint">
              <a href={`${withLang("/")}?play=practice&track=${c.id}`} className="hover:underline">
                {c.name}
              </a>
            </p>
            <ul className="mt-1 space-y-1 sm:mt-0 sm:pt-1">
              {rows.map(({ cond, rec }) => {
                const p = perfect(c.id, cond);
                return (
                  <li key={cond} className="num flex flex-wrap items-baseline gap-x-3 text-[14px]">
                    <span className="w-[104px] shrink-0 text-steel">{t(CONDITION_NAME[cond])}</span>
                    {rec ? (
                      <>
                        <span className="wide text-[16px] text-paint">{lapTime(rec.lapMs)}</span>
                        {p !== null && <span className="text-steel">{t("{delta} to perfect", { delta: delta(rec.lapMs - p) })}</span>}
                        <span className="text-steel/80">
                          {t("No. {n}, {date}", { n: dailyNumber(rec.day), date: dateOf(rec.day) })}
                        </span>
                      </>
                    ) : (
                      <span className="text-steel/70">{t("No lap yet")}
                        {p !== null ? `. ${t("Perfect {time}", { time: lapTime(p) })}` : ""}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
