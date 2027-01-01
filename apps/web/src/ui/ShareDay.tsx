import { useState } from "react";
import { dayShareReady, dayShareText } from "../games/dayShare";
import { shared } from "../games/events";
import { track } from "../analytics";
import { myInviteCode } from "../community";
import { t } from "../i18n";
import { shareLink } from "../shareLink";
import { Share } from "./icons";
import { secondaryBtn } from "./styles";

/**
 * The phone's share sheet where there is one, else the clipboard. True when copied (to say so).
 * The result goes as text: the grid and the link arrive together everywhere, and chat apps draw the link's preview.
 * (Sent with a picture, many apps keep the picture and drop the text, and the link with it: see sharePicture.)
 */
export async function shareOrCopy(text: string, what = "other"): Promise<boolean> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      // the share sheet closed on a target: sent (a tap on Share alone is counted by shared(), dismissed or not)
      track("Share sent", { what, how: "sheet" });
      return false;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return false; // share sheet dismissed
      // no share sheet after all (a desktop browser without a share target): copy instead
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    track("Share sent", { what, how: "copy" });
    return true;
  } catch {
    return false;
  }
}

/** The invite, with this player's own link: a friend who comes in on it and plays counts for them. True when copied. */
export function sendInvite(): Promise<boolean> {
  shared("invite");
  return shareOrCopy(`${t("Five daily F1 games, free, the same for everyone. Play today's with me:")}\n${location.origin}/?ref=invite&inv=${myInviteCode()}`, "invite");
}

/** Whether this device can share a picture (a phone's share sheet with files). */
export function canSharePicture(): boolean {
  try {
    return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/**
 * The result card as a picture, for stories and feeds. The text goes with it where the app keeps it, and is copied
 * first, so the link can be pasted where the app drops it. True when the picture was handed to the share sheet.
 */
export async function sharePicture(text: string, image: Blob, name = "lapdle.png"): Promise<boolean> {
  // not awaited: the share sheet must open within the same tap (iOS drops it after an await)
  navigator.clipboard?.writeText(text).catch(() => {});
  try {
    const file = new File([image], name, { type: "image/png" });
    if (!navigator.canShare?.({ files: [file] })) return false;
    await navigator.share({ files: [file], text });
    track("Share sent", { what: "picture", how: "sheet" });
    return true;
  } catch {
    return false;
  }
}

/** "Share your day": the whole daily set in one share, once two games or more are done. */
export function ShareDayButton({ className = secondaryBtn }: { className?: string }) {
  const [copied, setCopied] = useState(false);
  if (!dayShareReady()) return null;
  const go = async () => {
    shared("day");
    if (await shareOrCopy(dayShareText(shareLink("/", "share-day")), "day")) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };
  return (
    <button className={className} onClick={go}>
      <Share className="h-4 w-4" /> {copied ? t("Copied") : t("Share your day")}
    </button>
  );
}
