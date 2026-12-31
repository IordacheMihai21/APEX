import { Component, type ReactNode, useEffect, useState } from "react";
import { withLang, t } from "../i18n";
import { ACCOUNTS_ON, myNickname, signedIn } from "../online";
import { Garage3D } from "./Garage3D";
import { secondaryBtn } from "./styles";

/** The garage draws in 3D: a browser without WebGL gets a sentence instead of a blank page. */
class No3D extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <p className="p-4 text-[15px] text-steel">{t("The 3D view needs WebGL, which this browser has turned off.")}</p> : this.props.children;
  }
}

/** /garage: where signing in lands. The same garage as before a lap, with the way to the account above it. */
export function GaragePage({ onClose }: { onClose: () => void }) {
  // the account's car first: the garage saves what it opens with, and an old look here would replace the newer one there
  const [ready, setReady] = useState(!signedIn());
  useEffect(() => {
    if (ready) return;
    let live = true;
    void import("../account")
      .then((m) => m.syncAccount())
      .catch(() => {})
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [ready]);
  const inside = signedIn();
  return (
    <div className="flex h-full flex-col">
      {ACCOUNTS_ON && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-night px-4 py-2">
          <p className="min-w-0 truncate text-[14px] text-paint">{inside ? (myNickname() ?? t("No racing name yet")) : t("Sign in to keep your car on every device.")}</p>
          <a className={`${secondaryBtn} shrink-0`} href={withLang(inside ? "/profile" : "/login")}>
            {inside ? t("My account") : t("Sign in")}
          </a>
        </div>
      )}
      {/* the garage covers the whole screen before a lap (position: fixed); here it fills this box */}
      <div className="relative min-h-0 flex-1 overflow-y-auto [contain:layout]">
        {ready ? (
          <No3D>
            <Garage3D onClose={onClose} />
          </No3D>
        ) : (
          <p className="p-4 text-[15px] text-steel" role="status">
            {t("Loading…")}
          </p>
        )}
      </div>
    </div>
  );
}
