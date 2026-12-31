import { Component, type ReactNode, Suspense, lazy, useEffect, useState } from "react";
import { withLang, t } from "../i18n";
import { ACCOUNTS_ON, signedIn } from "../online";
import { Garage3D } from "./Garage3D";

const AccountPanel = lazy(() => import("./AccountPanel").then((m) => ({ default: m.AccountPanel })));

/** The garage draws in 3D: a browser without WebGL gets a sentence instead of a blank page, and the account still opens. */
class No3D extends Component<{ children: ReactNode; panel: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    if (!this.state.failed) return this.props.children;
    // (the account, where it is signed out of or deleted, never depends on 3D)
    return (
      <div className="h-full overflow-y-auto">
        <p className="p-4 text-[15px] text-steel">{t("The 3D view needs WebGL, which this browser has turned off.")}</p>
        {this.props.panel}
      </div>
    );
  }
}

/** /garage, and /profile with the account open beside the car: where signing in lands. The same garage as before a lap, with the way to the account in its bar. */
export function GaragePage({ atAccount, onGarage, onClose }: { atAccount: boolean; onGarage: () => void; onClose: () => void }) {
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
  const panel = atAccount && (
    <Suspense fallback={null}>
      <AccountPanel />
    </Suspense>
  );
  const account = signedIn() ? { href: withLang("/profile"), label: t("My account"), panel, back: onGarage } : { href: withLang("/login"), label: t("Sign in"), back: onGarage };
  return ready ? (
    <No3D panel={panel}>
      <Garage3D onClose={onClose} account={ACCOUNTS_ON ? account : undefined} />
    </No3D>
  ) : (
    <p className="p-4 text-[15px] text-steel" role="status">
      {t("Loading…")}
    </p>
  );
}
