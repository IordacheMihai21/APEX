import { Coffee } from "@phosphor-icons/react";
import { t } from "../i18n";

export const KOFI_URL = "https://ko-fi.com/lapdle";

/** A plain link to Lapdle's Ko-fi page (no Ko-fi script or widget on the site, so nothing loads until it's tapped). */
export function KofiButton({ className = "" }: { className?: string }) {
  return (
    <a
      href={KOFI_URL}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-2 border border-paint/20 px-3 py-2 text-[13px] font-semibold text-paint/90 transition-colors hover:border-paint/50 hover:text-paint ${className}`}
    >
      <Coffee weight="bold" className="h-4 w-4 text-ink" aria-hidden="true" />
      {t("Support Lapdle on Ko-fi")}
    </a>
  );
}
