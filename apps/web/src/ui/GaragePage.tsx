import { Component, type ReactNode, useEffect, useState } from "react";
import { withLang, t } from "../i18n";
import { ACCOUNTS_ON, signedIn } from "../online";
import { Garage3D } from "./Garage3D";

/** The garage draws in 3D: a browser without WebGL gets a sentence instead of a blank page. */
class No3D extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <p className="p-4 text-[15px] text-steel">{t("The 3D view needs WebGL, which this browser has turned off.")}</p> : this.props.children;
  }
}

/** /garage: where signing in lands. The same garage as before a lap, with the way to the account in its bar. */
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
  const account = signedIn() ? { href: withLang("/profile"), label: t("My account") } : { href: withLang("/login"), label: t("Sign in") };
  return ready ? (
    <No3D>
      <Garage3D onClose={onClose} account={ACCOUNTS_ON ? account : undefined} />
    </No3D>
  ) : (
    <p className="p-4 text-[15px] text-steel" role="status">
      {t("Loading…")}
    </p>
  );
}
