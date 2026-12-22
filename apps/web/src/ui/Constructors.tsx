import { useEffect, useState } from "react";
import { t } from "../i18n";
import { dateKey } from "../modes/schedule";
import { type ConstructorRow, type MyTeam, createTeam, fetchConstructors, fetchMyTeam, findTeammate, joinTeam, leaveTeam, myNickname } from "../online";
import { shareLink } from "../shareLink";
import { openPitlane } from "./Pitlane";
import { shareOrCopy } from "./ShareDay";
import { primaryBtn, secondaryBtn } from "./styles";

export const CONSTRUCTORS_FROM = "2027-01-01";
const preview = typeof location !== "undefined" && new URLSearchParams(location.search).get("constructors") === "preview";
/** Teams start with the 2027 season; development and ?constructors=preview show them early. */
export const constructorsOn = (day = dateKey()) => day >= CONSTRUCTORS_FROM || import.meta.env.DEV || preview;

const INVITE_KEY = "lapdle-team-invite";
/** A team code from a friend's link (?team=CODE), kept until it is used. */
function invitedCode(): string | null {
  try {
    const q = new URLSearchParams(location.search).get("team");
    if (q && /^[A-Za-z0-9]{6}$/.test(q)) localStorage.setItem(INVITE_KEY, q.toUpperCase());
    return localStorage.getItem(INVITE_KEY);
  } catch {
    return null;
  }
}
const forgetInvite = () => {
  try {
    localStorage.removeItem(INVITE_KEY);
  } catch {
    /* nothing kept */
  }
};

const daysSince = (day: string | null) => (day ? Math.round((Date.parse(`${dateKey()}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / 864e5) : 99);

const MESSAGE: Record<string, string> = {
  noname: "Pick a racing name first: it goes on the Constructors' board.",
  inteam: "You're already in a team this month.",
  full: "That team already has two drivers.",
  unknown: "No team with that code this month.",
  mateactive: "Your teammate has played in the last three days, so the team stays together.",
};

/**
 * The Constructors' Championship on the Championship page: the player's own team (or the ways to get one) and the
 * month's standings of teams of two, both drivers' Grands Prix added.
 */
export function ConstructorsSection() {
  const [team, setTeam] = useState<MyTeam | null | undefined>(undefined);
  const [rows, setRows] = useState<ConstructorRow[] | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [code, setCode] = useState(() => invitedCode() ?? "");
  const [copied, setCopied] = useState(false);
  const named = !!myNickname();
  const load = () => {
    void fetchMyTeam().then((v) => setTeam(v === undefined ? null : v)); // unreachable: offer the buttons, which then say so
    void fetchConstructors().then(setRows);
  };
  useEffect(load, []);
  if (!constructorsOn()) return null;

  const run = async (call: () => Promise<string | null>, ok: (r: string) => boolean) => {
    setBusy(true);
    setNote(null);
    const r = await call();
    setBusy(false);
    if (r === null) return setNote(t("Couldn't reach the server. Try again in a moment."));
    if (r === "noname") openPitlane(true);
    if (ok(r)) {
      forgetInvite();
      setCode("");
    } else setNote(t(MESSAGE[r] ?? "Something went wrong. Try again."));
    load();
  };
  const share = async (c: string) => {
    if (await shareOrCopy(t("Be my teammate in Lapdle's Constructors' Championship: {link}", { link: `${shareLink("/championship", "team")}&team=${c}#constructors` }), "team")) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <section id="constructors" className="mt-12 scroll-mt-16">
      <h2 className="wide text-[clamp(26px,5vw,38px)] leading-none text-paint">{t("Constructors' Championship")}</h2>
      <p className="mt-2 max-w-[60ch] text-[14px] leading-snug text-steel">
        {t("Teams of two for the month: both drivers' Grands Prix count for the team. Team up with a friend, or let us pair you with a driver who plays as often as you. If your teammate misses three days in a row, you can change.")}
      </p>

      <div className="mt-5 border border-line bg-board p-4">
        {team === undefined ? (
          <div className="skeleton h-16" />
        ) : !named ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-[15px] text-paint">{t(MESSAGE.noname)}</p>
            <button className={primaryBtn} onClick={() => openPitlane(true)}>
              {t("Pick a racing name")}
            </button>
          </div>
        ) : team?.teammate ? (
          <div>
            <p className="text-[13px] text-steel">{t("Your team")}</p>
            <p className="wide mt-1 text-[22px] leading-tight text-paint">
              {t("You & {name}", { name: team.teammate })} <span className="num text-ink">{team.my_gps + team.mate_gps} GP</span>
            </p>
            <p className="mt-1 text-[14px] text-steel">
              {t("You {a} GP, {name} {b} GP.", { a: team.my_gps, b: team.mate_gps, name: team.teammate })}{" "}
              {team.mate_today ? t("{name} has played today.", { name: team.teammate }) : t("{name} hasn't played today yet.", { name: team.teammate })}
            </p>
            {daysSince(team.mate_last) >= 3 && (
              <button className={`${secondaryBtn} mt-3`} disabled={busy} onClick={() => void run(leaveTeam, (r) => r === "ok")}>
                {t("Change teammate")}
              </button>
            )}
          </div>
        ) : team?.code ? (
          <div>
            <p className="text-[15px] text-paint">
              {t("Your team code is")} <span className="num wide text-ink">{team.code}</span>. {t("Send it to a friend: the first to join is your teammate.")}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={primaryBtn} onClick={() => void share(team.code!)}>
                {copied ? t("Copied") : t("Send the invite")}
              </button>
              <button className={secondaryBtn} disabled={busy} onClick={() => void run(leaveTeam, (r) => r === "ok")}>
                {t("Cancel the team")}
              </button>
            </div>
          </div>
        ) : team?.queued ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-[15px] text-paint">{t("Looking for a teammate who plays as often as you. You'll be paired as soon as one is ready.")}</p>
            <button className={secondaryBtn} disabled={busy} onClick={() => void run(leaveTeam, (r) => r === "ok")}>
              {t("Stop looking")}
            </button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <button className={primaryBtn} disabled={busy} onClick={() => void run(findTeammate, (r) => r === "paired" || r === "queued")}>
              {t("Find me a teammate")}
            </button>
            <button className={secondaryBtn} disabled={busy} onClick={() => void run(createTeam, (r) => /^[A-Z0-9]{6}$/.test(r))}>
              {t("Start a team with a friend")}
            </button>
            <form
              className="flex gap-2 sm:col-span-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim()) void run(() => joinTeam(code), (r) => r === "ok");
              }}
            >
              <label className="sr-only" htmlFor="team-code">
                {t("Team code")}
              </label>
              <input
                id="team-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
                placeholder={t("Friend's team code")}
                autoComplete="off"
                className="num h-11 min-w-0 flex-1 border border-line bg-night px-3 text-[15px] tracking-widest text-paint uppercase focus:border-paint focus:outline-none"
              />
              <button className={secondaryBtn} disabled={busy || code.trim().length !== 6} type="submit">
                {t("Join")}
              </button>
            </form>
          </div>
        )}
        {note && (
          <p className="mt-3 text-[14px] text-kerb" role="status">
            {note}
          </p>
        )}
      </div>

      {rows && rows.length > 0 ? (
        <ol className="mt-6 divide-y divide-line border-y border-line" aria-label={t("Constructors' Championship")}>
          {rows.map((r) => {
            const mine = !!team?.teammate && [r.driver1, r.driver2].includes(team.teammate) && [r.driver1, r.driver2].includes(myNickname() ?? "");
            return (
              <li key={`${r.driver1}-${r.driver2}`} className="flex items-center gap-3 py-2.5 text-[15px]">
                <span className="num w-8 text-steel">{r.pos}</span>
                <span className={`min-w-0 flex-1 truncate ${mine ? "font-bold text-ink" : "text-paint"}`}>
                  {r.driver1} & {r.driver2}
                </span>
                <span className="num font-semibold text-paint">{r.gps} GP</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-6 bg-board px-4 py-4 text-[14px] text-steel">{rows === null ? t("The standings can't be reached right now.") : rows === undefined ? t("Loading the standings…") : t("No teams yet this month. Be the first.")}</p>
      )}
    </section>
  );
}
