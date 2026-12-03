import { t, withLang } from "../i18n";
import { SOCIAL } from "../legal";

/** An archived lap re-simulated from Adam's share link, separate from the live Daily Quali record table. */
export const ADAM_LAP = "monza~_7v_x__T_iwCOv31_gT-Ev4g_if-Nv5n_pf-pP6y_wD_Tf-b_-gCAP3iALABbwIq_cAAQAAL_a0AfQBZADUAEP_s_8gCPQEB_uv-If7JAb0CHf9y_7oAAQBKAJEA2f3aAjL_h_-J_4v_l_-j_68";

export function RecordChallenge() {
  const discord = SOCIAL.find((site) => site.id === "discord");
  const raceAdam = `${withLang("/")}?vs=${ADAM_LAP}&ref=challenge&inv=ql6pf41vsy`;

  return (
    <aside aria-label={t("Community lap spotlight")} className="relative overflow-hidden border-y border-ink/50 bg-board px-4 py-5 md:px-8">
      <div className="pointer-events-none absolute inset-y-0 right-0 w-1/3 skew-x-[-24deg] border-l border-ink/20 bg-ink/[0.04]" aria-hidden="true" />
      <div className="relative mx-auto flex max-w-[1080px] flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="max-w-[65ch]">
          <p className="wide text-[13px] tracking-[0.12em] text-ink uppercase">{t("Community lap spotlight · Monza / dry · archived Quali #8")}</p>
          <h2 className="wide mt-2 text-[clamp(23px,4vw,36px)] leading-none text-paint">{t("Adam raised the Monza bar.")}</h2>
          <p className="mt-2 text-[15px] leading-snug text-steel">
            <strong className="text-paint">{t("1:17.928")}</strong>{" · "}
            {t("Adammierzadas's shared line re-simulates as a valid dry lap, 0.057s faster than the listed 1:17.985. Archive laps are separate from the live Daily Quali records.")}
            {" "}<a href={withLang("/records")} className="text-paint underline decoration-paint/40 underline-offset-4 hover:decoration-paint">{t("See verified records")}</a>
          </p>
          <p className="mt-2 text-[15px] font-semibold leading-snug text-paint">
            {t("Want your name here? Beat Adam's lap, or set a fastest Daily Quali lap on another circuit. Share your run on Discord.")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <a href={raceAdam} className="inline-flex min-h-11 items-center justify-center bg-ink px-4 py-2 text-[14px] font-bold text-night hover:bg-ink-hot">
            {t("Race Adam's lap")}
          </a>
          {discord && (
            <a href={discord.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center border border-paint/30 px-4 py-2 text-[14px] font-semibold text-paint hover:border-paint">
              {t("Share on Discord")}
            </a>
          )}
        </div>
      </div>
    </aside>
  );
}
