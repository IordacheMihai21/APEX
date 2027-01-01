/**
 * Every game on Lapdle, declared once. The hub, the "Today" bar, the finish
 * card's "Play next", the footer, the how-to cards, page titles and the
 * routing all read from here, so a new game is a folder plus one entry below
 * (and its route in public/sitemap.xml; a test checks).
 *
 * This file holds identity, copy and today's status only. The games' own UI
 * is loaded lazily by the app; their logic lives in src/modes.
 */
import { DAILY_LAPS, allDailies, bestMedal, dateKey, loadDaily } from "../modes/daily";
import { t, tn } from "../i18n";
import { MAX_POINTS as CASE_MAX, TRIES as CASE_TRIES, caseOver, casePoints, dayCase, detectiveDoneDays } from "../modes/detective";
import { type Medal, MEDAL_NAME } from "../modes/medals";
import { MYSTERY_TRIES, isOver, isSolved, loadMystery, mysteryDoneDays } from "../modes/mystery";
import { loadPitStop, secs, todaysStop } from "../modes/pitstop";
import { DAILY_CALLS, dailyCalls, dailyDone, dailyDoneDays, dailyScore } from "../modes/higherLower";
import { loadReaction } from "../modes/reaction";
import { CIRCUITS, GUIDE_CIRCUITS, circuitSlug } from "../modes/circuits";
import { ARTICLES } from "../content/articles";
import { CORNER_TEXT } from "../content/cornerText";
import { ROUNDS as TRAP_ROUNDS, trapDone, trapDoneDays, trapRounds, trapScore } from "../modes/speedtrap";
import { MISTAKES as LINEUP_MISTAKES, dailyLineup, lineupDoneDays, lineupGuesses, lineupState } from "../modes/lineup";
import { AERIAL_TRIES, aerialDoneDays, aerialGuesses, aerialOver, aerialSolved } from "../modes/aerial";
import { MAX_POINTS as CORNER_MAX, cornerDoneDays, cornerDone, runsAllowed, cornerScore, dayRuns } from "../modes/makeCornerDay";
import { ORDER_TRIES, orderDoneDays, orderOver, orderSolved, orderTries } from "../modes/order";
import { ROUNDS as DEEP_ROUNDS, deepDone, deepDoneDays, deepRounds, deepScore } from "../modes/deepcut";
import { contextoDay, contextoDoneDays, contextoOver } from "../modes/contexto";
import { CELLS as GRID_CELLS, dailyGrid, gridDoneDays, gridGuesses, gridState } from "../modes/paddockGrid";

export type GameId = "quali" | "mystery" | "pit-stop" | "higher-lower" | "make-the-corner" | "speed-detective" | "corner-order" | "speed-trap" | "line-up" | "aerial" | "backmarker" | "grid-contexto" | "paddock-grid" | "reaction";

/** Where a game stands today, for the "Today" bar and the hub. */
export interface TodayStatus {
  state: "new" | "playing" | "done";
  /** short, for the Today bar: "Silver", "2 guesses left", "2.314 s" */
  label: string;
  medal?: Medal | null;
}

export interface GameDef {
  id: GameId;
  name: string;
  /** a shorter name where space is tight (the Today bar on phones) */
  short: string;
  /** the page's own address; the Daily Quali opens from the hub for now */
  route: string | null;
  /** daily: a new round every day; endless: play as often as you like */
  cadence: "daily" | "endless";
  /** counts towards "x of y played today" (ask inSet: a game can join or leave the set on a date) */
  inDailySet: boolean;
  /** the set's first day with this game in it, and its first day without it */
  setFrom?: string;
  setUntil?: string;
  /** one line, for "Play next" lists */
  tagline: string;
  /** two lines, for the hub card */
  blurb: string;
  /** the page title (also the search result title) */
  title: string;
  howTo?: { steps: string[]; tip: string };
  /** the full How to play page: what it is, how it's scored, tips */
  guide: { intro: string; scoring: string; tips: string[] };
  today(day?: string): TodayStatus;
  /** for daily games: every day the round was finished, read in one go (streaks scan the whole history) */
  doneDays?(): string[];
}

/** The Speed Detective takes Pit stop's place in the daily set on this day (the server's full_set() uses the same date). */
export const DETECTIVE_IN_SET = "2027-01-01";

export const GAMES: GameDef[] = [
  {
    id: "quali",
    name: "Daily Quali",
    short: "Quali",
    route: null,
    cadence: "daily",
    inDailySet: true,
    tagline: "Today's circuit, six laps for a medal",
    blurb: "One real circuit a day. Set your line through every corner, drive it, and chase the perfect lap in six laps.",
    title: "Lapdle – Daily Racing Games: Racing Lines, Circuits, Pit Stops",
    howTo: {
      steps: [
        "Each day brings one real circuit, seen from above. Pick a line for each corner: early apex, classic or late apex, or fine-tune every point yourself.",
        "Press Lights out. The car drives your line with real physics: braking, turning in and accelerating as hard as your line allows.",
        "Every corner gets a colour for the time it lost to the perfect lap. Improve your line and go again: you have six laps.",
      ],
      tip: "Bronze, silver and gold are lap times. Pole is a lap with every corner purple.",
    },
    guide: {
      intro:
        "The Daily Quali is Lapdle's main game: one real circuit a day and six laps to find the fastest racing line through it. Everyone gets the same circuit and the same conditions, so every lap can be compared.",
      scoring:
        "Each corner group is graded against the perfect lap: purple within 0.05 s, green within 0.15 s, yellow within 0.4 s, red slower. Your best lap of the day earns a medal: bronze, silver or gold for the lap time, pole for a lap with every corner purple. Some days are wet, or run with low downforce: the grip changes, and so do the perfect line and the medal times.",
      tips: [
        "Slow corners reward a late apex: brake in a straight line, turn in later and get on the power early.",
        "In fast sweeps a classic line keeps the speed up; an early apex tends to run out of road on the exit.",
        "Fix the reddest corner first. The coach under your result says why it lost time.",
        "On wet days carry less speed into every corner: the grip is lower everywhere.",
      ],
    },
    today(day = dateKey()) {
      const d = loadDaily(day);
      const medal = bestMedal(d);
      if (d.status !== "playing") return { state: "done", label: d.status === "won" ? t("Pole") : medal ? t(MEDAL_NAME[medal]) : t("No medal"), medal };
      return d.laps.length ? { state: "playing", label: tn(DAILY_LAPS - d.laps.length, "{n} lap left", "{n} laps left"), medal } : { state: "new", label: t("Not started") };
    },
    doneDays: () => allDailies().filter((d) => d.status !== "playing").map((d) => d.key),
  },
  {
    id: "mystery",
    name: "Mystery circuit",
    short: "Mystery",
    route: "/mystery",
    cadence: "daily",
    inDailySet: true,
    tagline: "Name the circuit from a few corners",
    blurb: "Name the circuit from a few corners. Six guesses, a new one every day.",
    title: "Mystery circuit: guess the racing circuit | Lapdle",
    howTo: {
      steps: [
        "A few corners of a real circuit are drawn. Pick the circuit you think it is.",
        "Every miss draws more of the lap and scores your guess: country, length, corners and first Grand Prix.",
        "Green is exact, yellow is close, and the arrows say whether the answer is higher or lower.",
      ],
      tip: "Six guesses. A new circuit every day.",
    },
    guide: {
      intro: "Mystery circuit is a daily guessing game: name a real circuit from a few of its corners.",
      scoring:
        "You have six guesses. After each miss more of the lap is drawn, and your guess is compared with the answer on four clues: country, lap length, number of corners and the year of its first Grand Prix. Green means exact; yellow means close (the same continent, within 0.5 km, 2 corners or 10 years); the arrows point towards the answer.",
      tips: [
        "Open with a circuit whose numbers sit in the middle of the field: the arrows then tell you the most.",
        "Read the shape: long straights, hairpins and esses narrow it down quickly.",
        "Your result shares as coloured squares, without giving the answer away.",
      ],
    },
    today(day = dateKey()) {
      const m = loadMystery(day);
      if (isOver(m)) return { state: "done", label: isSolved(m) ? t("Solved in {n}", { n: m.guesses.length }) : t("Missed") };
      return m.guesses.length ? { state: "playing", label: tn(MYSTERY_TRIES - m.guesses.length, "{n} guess left", "{n} guesses left") } : { state: "new", label: t("Not started") };
    },
    doneDays: mysteryDoneDays,
  },
  {
    id: "pit-stop",
    name: "Pit stop",
    short: "Pit",
    route: "/pit-stop",
    cadence: "daily",
    inDailySet: true,
    setUntil: DETECTIVE_IN_SET,
    tagline: "Four wheels, then go on green",
    blurb: "Four wheels light up one at a time. Change them, then go on green. The record is 1.80 s.",
    title: "Pit stop: change four tyres, go on green | Lapdle",
    howTo: {
      steps: [
        "Call the car in: press Space, or tap the pit box.",
        "The wheels light up one at a time. Hit the key shown beside it, or tap the lit tyre on a phone. A wrong key costs time.",
        "When the light turns green, release the car: Space, or tap. Too early is a penalty.",
      ],
      tip: "The daily stop counts once a day. Practice as often as you like.",
    },
    guide: {
      intro: "Pit stop puts you on the wheel guns: change four tyres as fast as you can, then release the car.",
      scoring:
        "The clock runs from the moment the car stops to the release. The wheels light up one at a time: hit the key shown for each, or tap the lit tyre on a phone. A wrong key adds a time penalty, and so does releasing the car before the light turns green. Each wheel and the release are graded like sectors. The daily stop is the same for everyone and counts once a day; practice stops are unlimited.",
      tips: [
        "Look for the next wheel, not the one you just changed.",
        "On a phone, keep your thumbs close to the tyres.",
        "Wait for green: an early release is penalised.",
      ],
    },
    today(day = dateKey()) {
      const stop = todaysStop(loadPitStop(), day);
      return stop ? { state: "done", label: `${secs(stop.totalMs)} s` } : { state: "new", label: t("Not started") };
    },
    doneDays: () => Object.keys(loadPitStop().days),
  },
  {
    id: "higher-lower",
    name: "Higher or lower",
    short: "Hi-Lo",
    route: "/higher-lower",
    cadence: "daily",
    inDailySet: true,
    tagline: "Ten calls on real circuit facts",
    blurb: "Longer lap, more corners, earlier Grand Prix? Today's ten calls are the same for everyone. Endless runs too.",
    title: "Higher or lower: racing circuit facts | Lapdle",
    howTo: {
      steps: [
        "Two circuits and one real fact: length, corners, race laps, first Grand Prix or the pole time.",
        "Call the second circuit against the first: longer or shorter, more or fewer, earlier or later, quicker or slower.",
        "The daily ten is the same for everyone and a miss costs a point. In Endless, one wrong call ends the run.",
      ],
      tip: "Arrow keys work too. The daily ten resets at midnight.",
    },
    guide: {
      intro: "Higher or lower is a quick quiz on real circuit facts.",
      scoring:
        "Each round shows one circuit's fact (lap length, corners, race laps, the year of its first Grand Prix or its 2025 pole lap) and asks how a second circuit compares. The daily ten are the same for everyone and scored out of ten: a miss costs a point, not the round. In Endless mode a single wrong call ends the run, and your longest run is kept.",
      tips: [
        "Street circuits tend to be short, with a lot of corners.",
        "The oldest venues held their first Grand Prix in 1950.",
        "Pole laps follow lap length, but not exactly: the mix of corners and straights matters too.",
      ],
    },
    today(day = dateKey()) {
      const calls = dailyCalls(day);
      if (dailyDone(calls)) return { state: "done", label: `${dailyScore(calls)}/${DAILY_CALLS}` };
      return calls.length ? { state: "playing", label: tn(DAILY_CALLS - calls.length, "{n} call left", "{n} calls left") } : { state: "new", label: t("Not started") };
    },
    doneDays: dailyDoneDays,
  },
  {
    id: "make-the-corner",
    name: "Make the corner",
    short: "Corner",
    route: "/make-the-corner",
    cadence: "daily",
    inDailySet: true,
    tagline: "One famous corner in 3D: brake, carry the speed, power out",
    blurb: "A famous corner a day in 3D. Brake at the right board, carry the right speed, get on the power at the right moment.",
    title: "Make the corner: brake, turn, power out | Lapdle",
    howTo: {
      steps: [
        "The car comes down the straight flat out, towards a famous corner. Hold the screen (or Space) to brake.",
        "Let go when the car is slow enough for the corner: the speed you let go at is the speed you carry through it.",
        "Press again for full throttle out of the corner. Too fast anywhere and you're off; hold the brakes until the car stops and the run is over.",
      ],
      tip: "Three runs a day at the same corner, the same for everyone. Your best run counts, out of 1000.",
    },
    guide: {
      intro:
        "Make the corner is a daily driving game: one famous corner of a real circuit, in 3D, and three calls to make. Where you brake, how much speed you carry, and when you get back on the power.",
      scoring:
        "The car is the physics engine's car on the perfect racing line, with its grip, braking, downforce and power. A run through the corner scores 1000 for the perfect lap's time, minus 450 points for every second slower. Run wide or go off and the run scores zero; so does holding the brakes until the car stops. Each call gets a colour: purple for a perfect call, then green, yellow and red. You get three runs a day; the best one counts. Some days are wet, or run with low downforce, and the corner changes with them.",
      tips: [
        "Brake late, but not so late that the car is still too fast at the corner: there is no margin past the perfect point.",
        "Let go of the brakes the moment the speed reaches the corner's speed. Any slower costs time; any faster and you're off.",
        "Wait for the apex before the throttle. Too early and the car runs wide at the exit.",
        "In the wet everything comes earlier: the brakes, the lower corner speed, and a gentler exit.",
      ],
    },
    today(day = dateKey()) {
      const runs = dayRuns(day);
      if (cornerDone(runs, day)) return { state: "done", label: `${cornerScore(runs)}/${CORNER_MAX}` };
      return runs.length ? { state: "playing", label: tn(runsAllowed(day) - runs.length, "{n} run left", "{n} runs left") } : { state: "new", label: t("Not started") };
    },
    doneDays: cornerDoneDays,
  },
  {
    id: "speed-detective",
    name: "The Speed Detective",
    short: "Detective",
    route: "/speed-detective",
    cadence: "daily",
    inDailySet: true,
    setFrom: DETECTIVE_IN_SET,
    tagline: "How fast was it going?",
    blurb: "A car went straight on at a real corner, in 3D. Work out how fast it arrived: set a speed, send your own car after it and see where that one stops.",
    title: "The Speed Detective: how fast was the car going? | Lapdle",
    howTo: {
      steps: [
        "A real corner in 3D. A car locked its brakes at the orange line and went straight on. Its marks show how far it went. How fast did it arrive?",
        "Set a speed and send your own car. It brakes at the same place, on the same road. If it stops short of the other car, that one was faster; if it goes past, slower.",
        "You have five tries, and a hint after each miss. Within 5 km/h solves the case, and the sooner you do, the more points.",
      ],
      tip: "Start from what you know: how fast do cars arrive at this corner? In the rain they need more road to stop.",
    },
    guide: {
      intro: "The Speed Detective is a daily deduction game: a car has run off at a real corner, and you work out how fast it was going by driving the same road yourself.",
      scoring:
        "Solving the case on the first try is worth 1,000 points, then 800, 600, 400 and 200 on the fifth. An unsolved case scores nothing. Both cars follow Lapdle's own physics: the same car, grip and downforce as in the other games.",
      tips: [
        "The hardest braking is at the top: from 340 to 300 km/h takes only about 13 m in the dry, because downforce presses the car onto the road.",
        "Off the road the car slows much less, so a few km/h more carry it several metres further. Look at where the marks leave the road.",
        "Two tries tell you how many metres 10 km/h are worth. Use that for the third.",
        "Drag across the picture to look at the scene from another side.",
      ],
    },
    today(day = dateKey()) {
      const r = dayCase(day);
      if (caseOver(r)) return { state: "done", label: `${casePoints(r)}/${CASE_MAX}` };
      return r.tries.length ? { state: "playing", label: t("Try {n} of {total}", { n: r.tries.length + 1, total: CASE_TRIES }) } : { state: "new", label: t("New today") };
    },
    doneDays: detectiveDoneDays,
  },
  {
    id: "corner-order",
    name: "Order the corners",
    short: "Order",
    route: "/corner-order",
    cadence: "daily",
    // a daily extra: the set stays at five, which is what the phone's Today bar holds
    inDailySet: false,
    tagline: "Six corners, put them in lap order",
    blurb: "Six corners of one circuit, shuffled. Put them in the order the car meets them, in four checks. A new circuit every day.",
    title: "Order the corners: put a circuit's corners in lap order | Lapdle",
    howTo: {
      steps: [
        "You get one circuit from above, with the start line and an arrow for the way round, and six of its corners as shuffled tiles.",
        "Tap the tiles into the slots in the order the car meets them, from the start line round the lap. The dot on a tile is where the car comes in.",
        "Check: the right slots turn green and stay. You have four checks.",
      ],
      tip: "Each tile is drawn the way it sits on the map, north up. A new circuit every day.",
    },
    guide: {
      intro: "Order the corners is a daily puzzle: put six corners of a real circuit in lap order.",
      scoring:
        "Every day brings one circuit, never the day's Daily Quali or Mystery circuit, drawn from above with its start line and direction of travel. Six of its corners are shown as tiles, each cut from the racing line and drawn the way it sits on the map. Place them in lap order and check: the right ones turn green and lock, the rest go back. You have four checks; the fewer you need, the better.",
      tips: [
        "Find the start line and follow the arrow: the first tile is the first real turn after it.",
        "Match the tiles by their shape and the way they face; the dot shows where the car enters.",
        "Lock in the corners you're sure of first: every right one narrows the rest.",
      ],
    },
    today(day = dateKey()) {
      const tries = orderTries(day);
      if (orderOver(tries)) return { state: "done", label: orderSolved(tries) ? `${tries.length}/${ORDER_TRIES}` : `X/${ORDER_TRIES}` };
      return tries.length ? { state: "playing", label: tn(ORDER_TRIES - tries.length, "{n} check left", "{n} checks left") } : { state: "new", label: t("New today") };
    },
    doneDays: orderDoneDays,
  },
  {
    id: "speed-trap",
    name: "Speed trap",
    short: "Speed",
    route: "/speed-trap",
    cadence: "daily",
    inDailySet: false,
    tagline: "How fast is the car at the dot?",
    blurb: "Five spots on five circuits: a top speed, the slowest point of a corner, a fast sweep. Guess the speed on the perfect lap.",
    title: "Speed trap: guess the speed at a point of the lap | Lapdle",
    howTo: {
      steps: [
        "A circuit from above, with a spot on the lap and an arrow for the way the car is going. The caption says what's there: a straight, the slowest point of a corner, or a fast corner.",
        "Set the speed you think the car does there on the perfect lap, with the slider or the + and − buttons, and lock it in.",
        "The speedometer shows the real speed. The closer you are, the more points: up to 100 a round, five rounds a day.",
      ],
      tip: "Speeds are from Lapdle's physics on the perfect lap in the dry. Arrow keys nudge the guess; Shift moves 10 at a time.",
    },
    guide: {
      intro: "Speed trap is a daily guessing game: how fast is the car at a given spot of a real circuit?",
      scoring:
        "Each day has five rounds on five different circuits: one top speed at the end of a straight, two of the slowest points of corners and two fast corners. The answer is the speed on Lapdle's perfect lap in the dry, as the physics engine drives it. A round scores 100 for the exact speed, less the further off you are, and nothing at 60 km/h or more off. Each round gets a colour: purple within 5 km/h, green within 15, yellow within 30.",
      tips: [
        "Top speeds sit between about 290 and 350 km/h: longer straights mean more.",
        "Hairpins are slow, often under 80 km/h; a long, open corner can be taken at well over 200.",
        "Look at how tight the corner is on the map, and how long the straight is before it.",
      ],
    },
    today(day = dateKey()) {
      const r = trapRounds(day);
      if (trapDone(r)) return { state: "done", label: `${trapScore(r)}/${TRAP_ROUNDS * 100}` };
      return r.length ? { state: "playing", label: tn(TRAP_ROUNDS - r.length, "{n} round left", "{n} rounds left") } : { state: "new", label: t("New today") };
    },
    doneDays: trapDoneDays,
  },
  {
    id: "line-up",
    name: "Line-up",
    short: "Line-up",
    route: "/line-up",
    cadence: "daily",
    inDailySet: false,
    tagline: "Sixteen tiles, four groups of four",
    blurb: "Drivers, teams, cars and circuits: find the four groups of four, from easy yellow to tricky purple. Four mistakes allowed.",
    title: "Line-up: find four groups of four drivers, teams, cars and circuits | Lapdle",
    howTo: {
      steps: [
        "Sixteen tiles: drivers, teams, title-winning cars, circuits and famous corners. They make four groups of four.",
        "Pick four that belong together and submit. A right group locks in with its name; three right out of four says \"one away\".",
        "Find all four groups before you make four mistakes.",
      ],
      tip: "One group of each colour: yellow is the easiest, purple the trickiest. A new line-up every day, the same for everyone.",
    },
    guide: {
      intro: "Line-up is a daily grouping puzzle: sixteen drivers, teams, cars, circuits and corners, four groups of four.",
      scoring:
        "Each group shares one fact: world champions with a team, drivers who raced for two teams, cars that won the title, circuits named after a driver, corners of the same circuit and many more. Every tile fits exactly one of the day's groups. Submit four at a time: a right group locks in, a wrong one is a mistake, and three right out of four tells you you're one away. Four mistakes end the day. There is one group of each colour, from the easiest (yellow) to the trickiest (purple). The facts come from F1DB, the open Formula 1 database (CC BY 4.0).",
      tips: [
        "Start with yellow: the group any fan would spot.",
        "Some tiles look like they fit two groups. Leave them for last, once the other groups have narrowed it down.",
        "Purple is the hidden link: a family, a founder, a name with a story behind it.",
      ],
    },
    today(day = dateKey()) {
      const guesses = lineupGuesses(day);
      // not started: no need to draw the puzzle (the home page asks)
      if (!guesses.length) return { state: "new", label: t("New today") };
      const s = lineupState(dailyLineup(day), guesses);
      if (s.over) return { state: "done", label: s.won ? tn(s.mistakes, "{n} mistake", "{n} mistakes") : t("Missed") };
      return s.found.length || s.mistakes ? { state: "playing", label: t("{n}/4 groups", { n: s.found.length }) } : { state: "new", label: t("New today") };
    },
    doneDays: lineupDoneDays,
  },
  {
    id: "aerial",
    name: "Aerial view",
    short: "Aerial",
    route: "/aerial",
    cadence: "daily",
    inDailySet: false,
    tagline: "Name the circuit from above, without the track",
    blurb: "Fields, woods, water, roads and towns from above, but no track. Name the circuit; every miss pulls the view out.",
    title: "Aerial view: name the circuit from its surroundings | Lapdle",
    howTo: {
      steps: [
        "You see a circuit's surroundings from above, drawn from map data: fields, woods, water, roads, buildings. The track itself is left out.",
        "Pick the circuit you think it is. Every wrong guess pulls the view further out.",
        "Six guesses. After three misses you get the continent, after five the country.",
      ],
      tip: "North is always up. A new circuit every day.",
    },
    guide: {
      intro: "Aerial view is a daily guessing game: name a real circuit from its surroundings seen from above, with the track left out.",
      scoring:
        "The view starts close in, about 350 m across, near the track. Each wrong guess pulls it further out, to the whole area at the last guess; after three misses the continent is shown, after five the country. Six guesses in all. Once it's solved or the guesses run out, the circuit is drawn in. Never the day's Daily Quali, Mystery circuit or Order the corners circuit.",
      tips: [
        "Look for water: a harbour, a lake or a river narrows it down fast.",
        "Dense towns and tall buildings point to a city circuit; forest and farmland to a country one.",
        "The empty band where the track would be often shows its shape once the view pulls out.",
      ],
    },
    today(day = dateKey()) {
      const g = aerialGuesses(day);
      if (aerialOver(g, day)) return { state: "done", label: aerialSolved(g, day) ? `${g.length}/${AERIAL_TRIES}` : `X/${AERIAL_TRIES}` };
      return g.length ? { state: "playing", label: tn(AERIAL_TRIES - g.length, "{n} guess left", "{n} guesses left") } : { state: "new", label: t("New today") };
    },
    doneDays: aerialDoneDays,
  },
  {
    id: "backmarker",
    name: "Backmarker",
    short: "Backmarker",
    route: "/backmarker",
    cadence: "daily",
    inDailySet: false,
    tagline: "Five F1 questions: the rarer your answer, the more it scores",
    blurb: "Five Formula 1 questions, 25 seconds each. Any right answer scores, but the fewer players gave it, the more.",
    title: "Backmarker: F1 questions where rare answers win | Lapdle",
    howTo: {
      steps: [
        "Each question asks for one name: a driver who won at Monaco, a team someone raced for, a circuit in a country.",
        "Type and pick your answer from the list before the 25 seconds run out. One answer per question.",
        "A right answer scores up to 100 points: the fewer players gave the same one, the more. A wrong answer scores nothing.",
      ],
      tip: "Everyone says Hamilton. Think of the driver nobody else will.",
    },
    guide: {
      intro: "Backmarker is a daily Formula 1 quiz where the obvious answer is the weakest one: any right answer scores, but rare ones score most.",
      scoring:
        "Each day brings five questions, the same for everyone, with 25 seconds for each. Type a name and pick it from the list. A right answer scores up to 100 points, depending on how many other players gave the same answer that day: an answer nobody else gave scores 100, one that half the players gave scores about 30. Until enough players have answered, the share is estimated from how well known each answer is. A wrong answer or a timeout scores nothing. The facts come from F1DB, the open Formula 1 database (CC BY 4.0), and count World Championship races since 1950 (not the Indianapolis 500).",
      tips: [
        "The first name that comes to mind is the one everyone gives. Take a second and go deeper.",
        "Think of short careers, one-off winners and the drivers of the 1970s and 80s.",
        "Don't run out the clock looking for the perfect rare answer: a common right answer still beats a wrong one.",
      ],
    },
    today(day = dateKey()) {
      const r = deepRounds(day);
      if (deepDone(r)) return { state: "done", label: `${deepScore(r)}/${DEEP_ROUNDS * 100}` };
      return r.length ? { state: "playing", label: tn(DEEP_ROUNDS - r.length, "{n} question left", "{n} questions left") } : { state: "new", label: t("New today") };
    },
    doneDays: deepDoneDays,
  },
  {
    id: "grid-contexto",
    name: "Grid Contexto",
    short: "Contexto",
    route: "/grid-contexto",
    cadence: "daily",
    inDailySet: false,
    tagline: "Find the secret F1 driver: every guess shows how close you are",
    blurb: "Guess the secret driver. Every guess gets a place, from P1 down, by how much that driver shares with the secret one.",
    title: "Grid Contexto: find the secret F1 driver | Lapdle",
    howTo: {
      steps: [
        "Type any Formula 1 driver since 1950 and pick them from the list. Guesses are unlimited.",
        "Each guess gets a place: every driver is ranked by how much they share with the secret one (teammates, teams, nationality, era and record). P1 is the secret driver.",
        "Green is close, yellow is warmer, red is far. Stuck? A hint names a driver halfway up from your best guess.",
      ],
      tip: "Guess very different drivers first: a champion, a backmarker, another decade. Then follow the green.",
    },
    guide: {
      intro: "Grid Contexto is a daily Formula 1 guessing game: find the secret driver, with every guess showing how close you are.",
      scoring:
        "Every driver who started a World Championship race since 1950 is ranked by how much they have in common with the day's secret driver. Being teammates counts most, then racing for the same teams, the same nationality, racing in the same years, and a similar record (champion, race winner, podium finisher). Your guess shows its place in that order, P1 being the secret driver. Guesses are unlimited; hints are free but show in your share. The facts come from F1DB, the open Formula 1 database (CC BY 4.0), and count World Championship races since 1950 (not the Indianapolis 500).",
      tips: [
        "Start wide: one guess from each era narrows down when the secret driver raced.",
        "A guess in the green is often a teammate. Look at who else drove for that team in those years.",
        "Nationality counts a lot: a countryman of the right era lands high even without sharing a team.",
      ],
    },
    today(day = dateKey()) {
      const d = contextoDay(day);
      if (contextoOver(d)) return { state: "done", label: d.solved ? tn(d.guesses.length, "{n} guess", "{n} guesses") : t("Retired") };
      return d.guesses.length ? { state: "playing", label: tn(d.guesses.length, "{n} guess", "{n} guesses") } : { state: "new", label: t("New today") };
    },
    doneDays: contextoDoneDays,
  },
  {
    id: "paddock-grid",
    name: "Paddock Grid",
    short: "Grid",
    route: "/paddock-grid",
    cadence: "daily",
    inDailySet: false,
    tagline: "Nine squares, nine drivers: the rarer, the better",
    blurb: "A 3x3 grid of teams, nationalities and records. Name a driver who fits each row and column; rare picks score more.",
    title: "Paddock Grid: the daily F1 driver grid | Lapdle",
    howTo: {
      steps: [
        "Three categories across the top, three down the side: teams, nationalities and records.",
        "Tap a square and name a driver who fits both its row and its column. Each driver counts once.",
        "Nine guesses for nine squares. A right answer scores up to 100: the less obvious the driver, the more.",
      ],
      tip: "Anyone fits, from 1950 to today. The champion everyone names scores little; the journeyman few remember scores big.",
    },
    guide: {
      intro: "Paddock Grid is a daily Formula 1 grid puzzle: nine squares, each the meeting point of two categories, each wanting a driver who fits both.",
      scoring:
        "The rows and columns are teams, nationalities and records such as world champion, Grand Prix winner or 150 race starts. Every square has at least three drivers who fit, and the board can always be filled with nine different drivers. You get nine guesses; a wrong one still uses a guess, and each driver can only go on the grid once. A right answer scores up to 100 points by how rare it is: the better known a driver (wins, podiums, titles, recent seasons), the bigger their share of the square and the fewer points they bring. The facts come from F1DB, the open Formula 1 database (CC BY 4.0), and count World Championship races since 1950 (not the Indianapolis 500).",
      tips: [
        "Fill the hardest square first, while you still have every driver free.",
        "Think of teammates: a driver who raced for two teams on the grid can unlock a square across them.",
        "For points, skip the first name that comes to mind and go one or two seasons deeper.",
      ],
    },
    today(day = dateKey()) {
      const s = gridState(dailyGrid(day), gridGuesses(day));
      if (s.over) return { state: "done", label: `${s.filled.size}/${GRID_CELLS} · ${s.points}` };
      return s.left < GRID_CELLS ? { state: "playing", label: tn(s.left, "{n} guess left", "{n} guesses left") } : { state: "new", label: t("New today") };
    },
    doneDays: gridDoneDays,
  },
  {
    id: "reaction",
    name: "Lights out",
    short: "Lights out",
    route: "/reaction",
    cadence: "endless",
    inDailySet: false,
    tagline: "Five lights, one tap",
    blurb: "How fast are you off the line? Racing drivers react in about 0.2 s.",
    title: "Lights out: start-light reaction test | Lapdle",
    howTo: {
      steps: [
        "Press Start. The five red lights come on, one a second, then hold for a moment.",
        "The instant they all go out, hit Launch. Space works too.",
        "Moving before the lights go out is a jump start.",
      ],
      tip: "Racing drivers react in about 0.2 s. Most people take about 0.27 s.",
    },
    guide: {
      intro: "Lights out tests your reaction to the start lights.",
      scoring:
        "Five red lights come on one a second, hold for a random moment, then go out together. Hit Launch the instant they do: your time runs from lights out to your press. Pressing before they go out is a jump start, and anything under 0.1 s counts as anticipation rather than reaction. Your best time and the average of your last five are kept.",
      tips: [
        "Watch the lights, not the button.",
        "Rest your finger on the button, so only the press is left.",
        "The hold is random: counting it won't help.",
      ],
    },
    today() {
      const r = loadReaction();
      return { state: "new", label: r.best !== null ? t("Best {time} s", { time: (r.best / 1000).toFixed(3) }) : t("Five lights, one tap") };
    },
  },
];

// the copy in the page's language (the English is the key; see i18n.ts)
for (const g of GAMES) {
  for (const k of ["name", "short", "tagline", "blurb", "title"] as const) g[k] = t(g[k]);
  if (g.howTo) g.howTo = { steps: g.howTo.steps.map((s) => t(s)), tip: t(g.howTo.tip) };
  g.guide = { intro: t(g.guide.intro), scoring: t(g.guide.scoring), tips: g.guide.tips.map((s) => t(s)) };
}

const BY_ID = new Map(GAMES.map((g) => [g.id, g]));
export const game = (id: GameId): GameDef => BY_ID.get(id)!;

/** The games with their own page, by the page's path segment ("mystery", "pit-stop", ...). */
export const GAME_PAGES = GAMES.filter((g) => g.route).map((g) => g.route!.slice(1) as Exclude<GameId, "quali">);
export type GamePage = (typeof GAME_PAGES)[number];

/** The daily set and how much of it is done: "2 of 3 played today". */
export const inSet = (g: GameDef, day = dateKey()) => g.inDailySet && day >= (g.setFrom ?? "") && !(g.setUntil && day >= g.setUntil);
export const dailySet = (day = dateKey()) => GAMES.filter((g) => inSet(g, day));
export function todayProgress(day = dateKey()) {
  const status = dailySet(day).map((g) => ({ game: g, status: g.today(day) }));
  return { items: status, done: status.filter((s) => s.status.state === "done").length, total: status.length };
}

/** Pages that aren't games, with their titles. */
export const PAGES = {
  archive: "Daily Quali archive: every past circuit | Lapdle",
  records: "Lap records: the fastest Daily Quali laps | Lapdle",
  championship: "The monthly Championship: every driver, one place each | Lapdle",
  champions: "Hall of Champions: every monthly Championship winner | Lapdle",
  numbers: "Lapdle in numbers: players every day since launch | Lapdle",
  fastest: "Fastest today: the Daily Quali podium and every lap | Lapdle",
  team: "The team: every driver on the Road to 1,000 grid | Lapdle",
  wrapped: "Lapdle Wrapped 2026: your year in racing | Lapdle",
  login: "Sign in | Lapdle",
  profile: "Your profile | Lapdle",
  garage: "Your garage | Lapdle",
  privacy: "Privacy | Lapdle",
  legal: "Legal notice and terms | Lapdle",
} as const;
export type InfoPage = keyof typeof PAGES;

/** Pre-rendered content pages (static HTML at build time, see src/ssg). */
export const CONTENT_ROUTES = ["/about", "/contact", "/press", "/prize-rules", "/how-to-play", ...GAMES.map((g) => `/how-to-play/${g.id}`), "/circuits", ...GUIDE_CIRCUITS.map((c) => `/circuits/${circuitSlug(c.id)}`), "/trivia", ...CIRCUITS.map((c) => `/trivia/${circuitSlug(c.id)}`), "/learn", ...ARTICLES.map((a) => `/learn/${a.slug}`), "/corners", ...Object.values(CORNER_TEXT).map((c) => `/corners/${c.slug}`), "/updates"];

/** Clubs with a leaderboard of their own at /club/<id> (their members only; supabase/migrations/20261207_clubs.sql). */
export const CLUBS: Record<string, string> = { setu: "SETU Formula Student" };
export const CLUB_ROUTES = Object.keys(CLUBS).map((id) => `/club/${id}`);

/** Pages that show the player's own data with little text of their own: no ads on them, and kept out of search (noindex, not in the sitemap). */
export const NOINDEX_ROUTES = ["/archive", "/records", "/championship", "/fastest", "/team", "/wrapped", "/login", "/profile", "/garage", ...CLUB_ROUTES];

/** Every public address of the app itself; each is a pre-rendered page (content/Landing.tsx) that the app takes over. */
export const PUBLIC_ROUTES = ["/", ...GAMES.flatMap((g) => (g.route ? [g.route] : [])), "/corner", ...Object.keys(PAGES).map((p) => `/${p}`), ...CLUB_ROUTES];
