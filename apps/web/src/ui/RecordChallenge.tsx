import { t, withLang } from "../i18n";

/** An archived lap re-simulated from Adam's share link, separate from the live Daily Quali record table. */
export const ADAM_LAP = "monza~_7v_x__T_iwCOv31_gT-Ev4g_if-Nv5n_pf-pP6y_wD_Tf-b_-gCAP3iALABbwIq_cAAQAAL_a0AfQBZADUAEP_s_8gCPQEB_uv-If7JAb0CHf9y_7oAAQBKAJEA2f3aAjL_h_-J_4v_l_-j_68";

export function RecordChallenge() {
  const raceAdam = `${withLang("/")}?vs=${ADAM_LAP}&ref=challenge&inv=ql6pf41vsy`;

  return (
    <aside aria-label={t("Community lap spotlight")} className="border-y border-ink/40 bg-board px-4 py-3 md:px-8">
      <div className="mx-auto flex max-w-[1080px] flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="min-w-0">
          <p className="wide text-[15px] leading-tight text-paint">
            <span className="text-ink">{t("Monza dry · Adam")}</span>{" · "}<span className="text-purple">1:17.928</span>
          </p>
          <p className="mt-1 text-[14px] leading-snug text-steel">
            {t("Verified from his archived Quali #8 line: 0.057s under the live record at submission. Archive laps stay separate from the official board.")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <a href={raceAdam} className="inline-flex min-h-10 items-center justify-center bg-ink px-3 py-1.5 text-[14px] font-bold text-night hover:bg-ink-hot">{t("Race Adam")}</a>
          <a href={`${withLang("/records")}#claim-circuit`} className="text-[14px] font-semibold text-paint underline decoration-paint/40 underline-offset-4 hover:decoration-paint">{t("Claim a circuit")}</a>
        </div>
      </div>
    </aside>
  );
}
