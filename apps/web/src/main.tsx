import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/wdth.css";
import { colourBlind, setColourBlind } from "./game/palette";
import { applyVegas, vegasOn } from "./game/vegasNight";
import { applyHoliday, holidayOn } from "./game/holiday";
import { applyPlayerColour } from "./community";

import "./index.css";
import { App } from "./App";
import { initAnalytics } from "./analytics";
import { visit } from "./games/events";
// catch the browser's install offer before anything else can miss it
import "./install";
import "./modes/familyGp"; // catches a ?family link before the address is tidied
initAnalytics();
visit();
// apply the saved timing palette before the first paint
setColourBlind(colourBlind());
// Las Vegas Grand Prix week: the neon night look (index.html already set it for the first paint)
applyVegas(vegasOn());
// the holidays: the Winter Paddock look
if (!vegasOn()) applyHoliday(holidayOn());
// the player colour a friend invite unlocked, over the page's own
applyPlayerColour();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// installable and playable offline in production builds
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
