import { type CSSProperties, useEffect, useId, useState } from "react";

// real string-light colours: red, warm gold, green, blue, pink, warm white
const PALETTE = ["#ff3b3b", "#ffc93c", "#2ee86a", "#3aa8ff", "#ff6ad5", "#fff1c9"];
// what a light-string controller steps through: random flicker, a chase, all breathing together, a fast sparkle
const MODES = ["flicker", "chase", "breathe", "sparkle"] as const;

/**
 * A string of Christmas lights hanging in swags (Winter Paddock only: hidden by CSS outside the holiday theme). Every
 * few seconds it changes mode and the colours move one bulb along, as a real controller does. Bulbs, glow and modes are
 * all CSS; this only picks the mode and the colours. Still and lit for reduced motion.
 */
export function HolidayLights({ className = "", count = 40 }: { className?: string; count?: number }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      const page = document.documentElement;
      if (page.dataset.theme === "holiday" && !document.hidden && !page.classList.contains("full-3d")) setStep((s) => s + 1);
    }, 6500);
    return () => clearInterval(id);
  }, []);
  return (
    <div className={`hd-lights-row ${className}`} data-mode={MODES[step % MODES.length]} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} style={{ "--c": PALETTE[(i + step) % PALETTE.length], "--i": i } as CSSProperties}>
          <i />
        </span>
      ))}
    </div>
  );
}

/**
 * The LAPDLE wordmark. In the Winter Paddock theme the letters take Christmas colours (red like the hat, green) and a small Santa hat sits
 * on the L;
 * outside it, it is plain text.
 */
export function Wordmark() {
  const id = useId().replace(/:/g, "");
  return (
    <span className="hd-word">
      <span className="hd-word-text" aria-label="LAPDLE">{[..."LAPDLE"].map((c, i) => <span key={i} aria-hidden="true">{c}</span>)}</span>
      <svg className="hd-hat-svg" viewBox="0 0 42 34" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ef4150" />
            <stop offset=".55" stopColor="#c81f30" />
            <stop offset="1" stopColor="#7d0f1b" />
          </linearGradient>
          <radialGradient id={`${id}w`} cx=".4" cy=".35" r=".75">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".7" stopColor="#ece8de" />
            <stop offset="1" stopColor="#c9c3b5" />
          </radialGradient>
          {/* rough edges so the brim and the bobble read as fur, not plastic */}
          <filter id={`${id}f`} x="-20%" y="-30%" width="140%" height="160%">
            <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="4" />
            <feDisplacementMap in="SourceGraphic" scale="2.6" />
          </filter>
        </defs>
        <path d="M5 26C7 13 18 3 28 5c6 1 9 7 8 14-3-5-7-8-11-7 5 4 6 9 6 14Z" fill={`url(#${id}r)`} />
        <path d="M10 22C12 13 19 7 26 7" fill="none" stroke="#ff8a94" strokeOpacity=".45" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="2" y="22.5" width="32" height="8.5" rx="4.2" fill={`url(#${id}w)`} filter={`url(#${id}f)`} />
        <circle cx="36" cy="20" r="4.6" fill={`url(#${id}w)`} filter={`url(#${id}f)`} />
      </svg>
    </span>
  );
}

// One swag of pine garland as an SVG tile, built once: needles along a sagging rope, a bauble at the low point and a
// red bow where two swags meet. Seeded, so it is the same on every load; CSS repeats it across the width.
const GARLAND = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const W = 180;
  const greens = ["#0f3322", "#14402a", "#1d5a39", "#246a43", "#2a7748", "#3b9358"];
  const y = (x: number) => 8 + 20 * Math.sin((Math.PI * x) / W);
  let s = "";
  for (let layer = 0; layer < greens.length; layer++) {
    for (let x = -4; x <= W + 4; x += 1.1) {
      const cy = y(x) + (rnd() - 0.5) * 7;
      const a = rnd() * Math.PI * 2;
      const len = 5 + rnd() * 6;
      s += `<path d="M${x.toFixed(1)} ${cy.toFixed(1)}l${(Math.cos(a) * len).toFixed(1)} ${(Math.sin(a) * len * 0.8).toFixed(1)}" stroke="${greens[layer]}"/>`;
    }
  }
  const bauble = (cx: number, cy: number, c: string, hi: string) =>
    `<path d="M${cx} ${cy - 9}v4" stroke="#c9a44a" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="5" fill="${c}"/><circle cx="${cx - 1.7}" cy="${cy - 1.8}" r="1.5" fill="${hi}" opacity=".8"/>`;
  const bow = (cx: number) =>
    `<path d="M${cx} 8l-8-5v10zM${cx} 8l8-5v10z" fill="#c81f30"/><path d="M${cx} 8l-4 11h3zM${cx} 8l4 11h-3z" fill="#9d1524"/><circle cx="${cx}" cy="8" r="2.4" fill="#e0303f"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="44" viewBox="0 0 ${W} 44"><g stroke-width="1.6" stroke-linecap="round" fill="none">${s}</g>${bauble(W / 2, 33, "#d42a3c", "#ffb3b9")}${bauble(W / 2 - 34, 26, "#e8c15a", "#fff3c4")}${bauble(W / 2 + 34, 26, "#e8c15a", "#fff3c4")}${bow(0)}${bow(W)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
})();

/** A pine garland hung in swags along the top of a section (Winter Paddock only, hidden by CSS otherwise). */
export function Garland({ className = "" }: { className?: string }) {
  return <div className={`hd-pine ${className}`} style={{ backgroundImage: GARLAND }} aria-hidden="true" />;
}

/**
 * The Winter Paddock tree (260 x 305 CSS px box): a fir built and rendered in Blender (Cycles), with warm micro
 * bulbs, glass baubles and wrapped presents; transparent round it, with the bulbs' glow baked in. The script that
 * makes it is tools/holiday-tree/build_tree.py, which also prints where the player's baubles can hang.
 */
export function FirTree({ className = "" }: { className?: string }) {
  return <img className={className} src="/holiday-tree-3d.webp" alt="" width={260} height={305} decoding="async" />;
}
