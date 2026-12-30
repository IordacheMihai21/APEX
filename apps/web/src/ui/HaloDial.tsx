import { t } from "../i18n";
import { REV_LEDS } from "../game/drive";

/** a point on the halo's band, whose centre is far below the picture; 270 degrees is the top */
const at = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(200 + r * Math.cos(a)).toFixed(2)} ${(480 + r * Math.sin(a)).toFixed(2)}`;
};
const arc = (r: number, from: number, to: number) => `M${at(r, from)} A${r} ${r} 0 0 ${to > from ? 1 : 0} ${at(r, to)}`;
const PEDAL_CELLS = 12;
const PAINT = "#f2f2ee";
const REV_COLOUR = ["#29cc6a", "#ff3b2f", "#3d7bff"];

/**
 * The speedometer, as the TV onboards lay it on the halo: a band with the gears sliding along it, the shift lights on its
 * upper edge (all blue when it is time to shift), a pedal at each end (the brake on the left, the throttle on the right,
 * filling outwards) and the speed over it. The colours are the game's, whatever the theme.
 */
export function HaloDial({ speed, gear, leds, shift, brake, throttle }: { speed: number; gear: number | "N"; leds: number; shift: boolean; brake: number; throttle: number }) {
  const g = gear === "N" ? 0 : gear;
  return (
    <svg viewBox="0 0 400 146" className="mx-auto block w-[272px] min-[720px]:mx-0 min-[720px]:w-[340px] [@media(max-height:460px)]:!w-[230px]" role="img" aria-label={`${speed} km/h, ${t("Gear")} ${gear}`}>
      <path d={arc(396, 242.6, 297.4)} fill="none" stroke="#0a0b0d" strokeOpacity={0.8} strokeWidth={40} />
      {Array.from({ length: REV_LEDS }, (_, i) => (
        <path key={i} d={arc(413, 258.1 + i * 1.6, 259.4 + i * 1.6)} fill="none" stroke={REV_COLOUR[shift ? 2 : Math.floor(i / 5)]} strokeOpacity={shift || i < leds ? 1 : 0.2} strokeWidth={6} />
      ))}
      {Array.from({ length: PEDAL_CELLS }, (_, i) => {
        const a = 13.6 + i * 1.08;
        const braking = brake * PEDAL_CELLS > i + 0.25;
        const pushing = throttle * PEDAL_CELLS > i + 0.25;
        return (
          <g key={i} fill="none" strokeWidth={24}>
            <path d={arc(396, 270 - a, 269.25 - a)} stroke={braking ? "#ff3b2f" : PAINT} strokeOpacity={braking ? 1 : 0.2} />
            <path d={arc(396, 270 + a, 270.75 + a)} stroke={pushing ? "#29cc6a" : PAINT} strokeOpacity={pushing ? 1 : 0.2} />
          </g>
        );
      })}
      {[-2, -1, 0, 1, 2].map((d) => {
        const n = g + d;
        if (n < 0 || n > 8) return null;
        const a = 270 + d * 5;
        return (
          <text key={d} transform={`translate(${at(d === 0 ? 382 : 387, a)}) rotate(${a + 90})`} textAnchor="middle" fill={d === 0 ? PAINT : "#b4bac3"} fillOpacity={Math.abs(d) === 2 ? 0.6 : 1} fontSize={d === 0 ? 32 : 18} className="wide num">
            {n === 0 ? "N" : n}
          </text>
        );
      })}
      <g stroke="#0a0b0d" strokeWidth={5} paintOrder="stroke" strokeLinejoin="round" fill={PAINT}>
        <text x={200} y={48} textAnchor="middle" fontSize={46} className="wide num">
          {speed}
        </text>
        <text x={264} y={48} fontSize={14} fontWeight={700}>
          km/h
        </text>
      </g>
    </svg>
  );
}
