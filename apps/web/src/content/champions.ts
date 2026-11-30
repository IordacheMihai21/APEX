/**
 * The Hall of Champions: each month's Championship winner (the first place of championship(last day of the month)).
 * We add a champion by hand once the month closes; their photo and car look come from them (contact@lapdle.com),
 * photos in public/champions/. Newest first.
 */
export type Champion = {
  /** YYYY-MM */
  month: string;
  name: string;
  gps: number;
  /** the line that settled it, shown under the stats */
  note: string;
  /** /champions/<file>, only once the champion sends one */
  photo?: string;
  /** the car on the turntable: their colours (a favourite team's, say) and race number */
  car: { paint: string; paint2: string; accent: string; number: number | null };
};

export const CHAMPIONS: Champion[] = [
  {
    month: "2026-11",
    name: "Not",
    gps: 20,
    note: "Level with RI0T on 20 Grands Prix, both 20 days in a row; won on daily games finished, 151 to 54.",
    car: { paint: "#ff6a13", paint2: "#141518", accent: "#f2f2ee", number: 1 },
  },
];
