/**
 * "Share your day": one text for the whole daily set, the way the daily-game
 * sites close a day. A line per game in the set, with its result where it is
 * finished, then the link (tagged ?ref=share-day). It shows at a glance that
 * Lapdle is several games, which is what brings people in from the clips.
 */
import { CHRISTMAS_GP, HOLIDAY_FROM, HOLIDAY_TO } from "../game/holiday";
import { t } from "../i18n";
import { dailyNumber, dateKey } from "../modes/daily";
import { MEDAL_EMOJI } from "../modes/medals";
import { type GameId, todayProgress } from "./registry";

/** A mark for a finished game that has no medal. */
const DONE_MARK: Partial<Record<GameId, string>> = {
  quali: "🏁",
  mystery: "🗺️",
  "pit-stop": "🔧",
  "higher-lower": "↕️",
  "make-the-corner": "🎯",
  "speed-detective": "🔍",
  "corner-order": "🔢",
  "speed-trap": "📸",
  "line-up": "🧩",
  aerial: "🛰️",
  "backmarker": "🔎",
  "grid-contexto": "🎯",
  "paddock-grid": "#️⃣",
};

/** Whether the day is worth sharing as a whole: two games or more done. */
export const dayShareReady = (day = dateKey()) => todayProgress(day).done >= 2;

export function dayShareText(link: string, day = dateKey()): string {
  const { items, done, total } = todayProgress(day);
  const lines = items.map(({ game: g, status }) =>
    status.state === "done" ? `${status.medal ? MEDAL_EMOJI[status.medal] : (DONE_MARK[g.id] ?? "✅")} ${g.name}: ${status.label}` : `⬜ ${g.name}`,
  );
  // the holidays: a tree on the title, and Christmas Day's set is the Christmas Grand Prix
  const tree = day >= HOLIDAY_FROM && day <= HOLIDAY_TO ? (day === CHRISTMAS_GP ? `🎄 ${t("Christmas Grand Prix")} ` : "🎄 ") : "";
  return `${tree}${t("Lapdle #{n}: {done}/{total} dailies", { n: dailyNumber(day), done, total })}\n${lines.join("\n")}\n${link}`;
}
