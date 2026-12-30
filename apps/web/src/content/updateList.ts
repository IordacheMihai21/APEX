/**
 * What's new in Lapdle, newest first: what changed for players, written from the change history (the git log), at
 * /updates. A new entry goes at the top when an update players can see goes live.
 */
export type Update = { date: string; title: string; body: string[]; links?: [string, string][]; /** a clip under the text: /media/<name>.mp4 with its .jpg poster */ video?: string };

export const UPDATES: Update[] = [
  {
    date: "2026-12-30",
    title: "From 1 January The Speed Detective joins the daily set",
    body: [
      "On 1 January The Speed Detective takes the place of Pit stop among the five daily games. From that day the bonus Grand Prix is for finishing the Daily Quali, Mystery circuit, Higher or lower, Make the corner and The Speed Detective.",
      "Pit stop stays: a new stop every day, and as many practice stops as you like. It still counts as a day played, so it keeps your run going and scores its Grand Prix.",
      "December's Championship ends with the set it started with.",
    ],
    links: [["Open today's case", "/speed-detective"], ["Prize rules", "/prize-rules"]],
  },
  {
    date: "2026-12-30",
    title: "Mystery circuit, Pit stop and Higher or lower have a new look",
    body: [
      "All three fill the screen now. The circuit, the pit box or the two circuits come first, with the buttons right under them, so you can play a round on a phone without scrolling.",
      "In Pit stop it's your own car from the garage that comes in, seen from above, in your colours. Each wheel you change is ringed in the colour of its time.",
      "In Mystery circuit the clues sit between the lap and the answers. In Higher or lower the circuit turns green or red with your call.",
      "The rules, the times and the scores are the same as before.",
    ],
    links: [["Play Mystery circuit", "/mystery"], ["Play Pit stop", "/pit-stop"], ["Play Higher or lower", "/higher-lower"]],
  },
  {
    date: "2026-12-30",
    title: "Make the corner on the big screen",
    body: [
      "The 3D view fills the screen now, as in the Daily Quali lap, with the same speedometer: your speed, the gears, the shift lights, and the brake and throttle at the two ends.",
      "The pedal is one wide bar that tells you what to do next: red to brake, yellow to let go, green for the throttle. You can still press anywhere on the view, or use Space.",
      "The camera, sound and help buttons are small icons at the top. The corners, the driving and the scores are the same as before.",
    ],
    links: [["Play Make the corner", "/make-the-corner"]],
  },
  {
    date: "2026-12-29",
    title: "A new daily game: The Speed Detective",
    body: [
      "A car went straight on at a real corner, shown in 3D on its circuit. How fast did it arrive? Set a speed and send your own car: it brakes at the same place, and where it stops tells you whether you were too slow or too fast.",
      "You have five tries, with a hint after each miss. On the last one the two cars drive side by side.",
      "One case a day, the same for everyone, and as many practice cases as you like.",
    ],
    links: [["Open today's case", "/speed-detective"]],
  },
  {
    date: "2026-12-28",
    title: "A faster feel in the 3D lap, and the garage on the home page",
    body: [
      "Speed looks like speed now: the barriers, the trees and the road at your sides stream past the faster you go, on phones as well. The view no longer zooms in and out with every corner.",
      "The car has the picture to itself in the 3D lap: better lit from behind, with the lap time, the gap and the three sectors in one strip at the top. Pause, the lap slider, the camera, the sound and Skip fade away after three seconds; tap the screen or move the mouse to bring them back.",
      "The speedometer looks like the TV onboards now: your speed over an arc, the gears sliding along it, the shift lights on top, and how hard you brake and push the throttle at its two ends.",
      "Your garage has its own door under today's circuit, so you can change your car before you play.",
      "The home page is much shorter on phones: each game takes one row, and the text under the games opens when you press it.",
    ],
  },
  {
    date: "2026-12-27",
    title: "A new garage for your car",
    body: [
      "The garage is a pit box at night now, across the whole screen: a dark floor that mirrors your car, and five lamps that come on one after another like the start lights.",
      "The garage opens on the whole room, seen from the pit lane: bring in a car from another year, or press the one that's there to go up to it. The tyre sets, the wings and your name on the back wall are ways in too.",
      "Press a part of the car, the front wing, a wheel, the halo, and the camera goes there. Drag to walk round the car, scroll or pinch to get closer.",
      "What you can pick stands on a shelf in front of the car as the real thing: lacquered paint samples, whole wheels, wings, scale models of your car in other colours. Press one or pull it up onto the car, and it flies there. Paint spreads over the bodywork from the point where it lands.",
      "Eleven new liveries follow the colours of the 2026 grid, stripe by stripe.",
      "Hold the pedal to rev the engine: the rev lights climb, the rear wheels spin and the gears change for as long as you keep it down.",
      "Almost everything on the car can be changed. Every part takes its own colour, down to the driver's helmet and visor, in gloss, satin, matte, metallic, chrome or a paint that shifts colour, with six patterns to lay over it.",
      "All seven cars are closer to the real ones: carbon you can see the weave of, wheels with spokes, discs and calipers, and wings with proper flaps and brackets. The 1992 car has new wings and its three colours where they were that year, the 1988 car a broader nose, new mirrors and a smoked windscreen, the 2023 car its yellow nose and airbox, the 2009 car clean rear endplates, and the 2026 car taller air intakes, open wheels, carbon endplates, a coloured lip round its air intakes and classic colours of its own: titanium, red and black.",
      "Tyres have their own tab: slicks, the grooved ones of 1998 to 2008, intermediates and full wets, eight compound colours, five sidewalls, and five new sets of rims in any colour.",
      "New parts come from F1's past: a shark fin, the tall airbox of the 1970s, T-wings and X-wings fit all seven cars, and the 2026 car takes wings from the 1980s to the 2010s. The lap time never changes.",
      "The wall says whose garage it is: your board name, or any name you type in the Number tab. You can also save a picture of your car.",
    ],
    links: [["Open the garage in Daily Quali", "/?play=daily"]],
  },
  {
    date: "2026-12-25",
    title: "Real hills, dunes and banked corners in the 3D lap",
    body: [
      "The ground at eight circuits now comes from official height surveys, most of them measured by laser from the air. At Austin you climb 31 metres to turn 1, as on the real circuit, with red, white and blue bands painted on the run-off.",
      "Zandvoort has its dunes: sand between the grass, low scrub instead of a wood, an orange crowd on the banks and in the stands round Tarzan. The road leans where the real one does, and in the last corner the car tilts 16 degrees.",
      "At Yas Marina you drive under the hotel's bridge, between its curved white floors and below the glass net lit in blue and violet. Palms line the track, and the stands are lit at night.",
      "Interlagos has its pits beside the start straight, with the white tents on the roof, turquoise run-offs, the open stands at the Senna S and up the climb, and São Paulo's tiled houses all round the circuit.",
      "Silverstone gets seven more grandstands, at Stowe, Vale, Club and Village, and you can see the towns and farms around Imola, Zandvoort, Suzuka, Barcelona, the Hungaroring and the Red Bull Ring.",
      "The road looks more like a real one everywhere: dark rubber down the racing line in the corners and braking zones, sharper tarmac, worn white lines, and less blur at speed on computers.",
      "Engines of other eras: pick a V8, a V10, a V12 or a 1980s turbo in the garage and hear it before you drive. They are cut from recordings of the real cars, the V10 from the last one F1 raced, in 2006. The old cars start with their own. Only the sound changes, never the lap time.",
      "Each circuit's road has its own grey now, judged from race photos: dark where it was relaid not long ago, as at Monza, Spa, Austin, Interlagos and Suzuka, and pale at Barcelona. The run-off beside it stands apart from it.",
      "Speed feels like speed: from 200 km/h the view opens wide, the camera drops towards the road and leans into the corners, and the edges of the picture streak past. On phones held upright too, where the view used to stay the same at any speed.",
      "The 3D lap runs smoother on computers, most of all at Monza, and on a slow one it now lowers its own detail to keep moving. It starts more smoothly too: the 3D picture fades in over the map, and it no longer hangs for half a second as the lights go out. On phones the car's own shadow is sharper. The 3D lap and the garage also run more smoothly there: the header lights no longer hold them back.",
      "Rain looks like rain: water and puddles on the tarmac, and on computers the stands, the barriers and the cars' lights mirrored in them.",
      "The bridges over the track stand where the real ones do at ten circuits: the footbridges at Austin and Barcelona, the road bridges at Silverstone, Zandvoort and Imola, the walkways over the Las Vegas Strip, in weathered concrete or steel, with grass banks where a road climbs to its bridge. In the evening their shadows fall across the road.",
      "At Spa, Imola and Barcelona the trees stand where the real ones do, each at its own height, taken from a satellite map: spruce woods up the hills at Spa, the park and the cypresses at Imola. Houses have shuttered windows, weathered plaster, and tiled or slate roofs with chimneys.",
      "The paint beside the track is the real one at Imola, Barcelona, Spa and the Red Bull Ring, read from aerial photos: the green strip along Imola's pit straight, Barcelona's red and green run-offs, the yellow, white and red stripes at Raidillon and La Source. Zandvoort has its orange and white kerbs.",
      "The big buildings round the paddocks have depth: rooms behind the glass, terraces with rails, stair towers. Silverstone's garages, and the halls at Suzuka, Monza and Interlagos, are metal sheds with roller doors, and eight glass blocks on the hill at Rivazza that aren't there in real life are gone.",
      "Silverstone's pit building is the Wing now, with its folded roof, the tip 30 m up over the podium, and the black tower at Club.",
      "Las Vegas has its own pit building too: white terraces round every floor, lit garages, the glowing canopy on the roof and the pit lane under it.",
      "So has Spielberg: the white tents, the podium, the leaning glass and the 2026 garages, with the pit lane and its red strip in front.",
      "Across from it stands the Wing, 93 metres of silver and glass over the main stand, and the stand itself is whole again: half its rows were under the grass.",
      "Monza has its real pits: a glass floor leaning out over the lane, white fabric over the terrace, and the round podium on its column, now at the Parabolica end where it belongs.",
      "Spa has its real pits too: grey ribbed metal, orange brick at the stairs, a middle part standing out over the lane, a white roof over the terraces, and the podium in its own niche by the Bus Stop.",
      "The other nine circuits have theirs as well: Austin's long balconies under one big roof, Barcelona's six blocks, Suzuka's rounded white ends, Yas Marina's sand-coloured stone, Zandvoort all in anthracite with its control tower, Imola's white tents, Interlagos, the Hungaroring and Monaco.",
      "Austin and Yas Marina have their real surroundings: the paddock, car parks, service roads and dry Texan grass at Austin, and at Yas Marina the harbour with its quays and yachts, the kart track, the gardens and the golf course.",
      "The run-offs there are the real ones too: the stars and stripes, the Texas flag and the gravel beds at Austin, and the blue run-offs at Yas Marina.",
      "The gravel, the grass and the fences now lie where they really are at Barcelona, Spa, Imola, the Red Bull Ring and Zandvoort, and Interlagos has its wide turquoise run-offs in the right corners.",
      "The grandstands have their real roofs: white tents drawn up into peaks at Yas Marina, white canopies at Silverstone and Austin, open stands where the real ones are open. The car parks are full, and the teams' trucks stand in rows behind the pits.",
      "Round nearly every other circuit the land has its real colours, taken from aerial and satellite pictures: the straw-coloured fields at the Hungaroring, the woods and meadows at Spa and Spielberg, the rooftops of São Paulo. Las Vegas stands on concrete and car parks instead of sand.",
      "The light has changed too. The tarmac shines where rubber has polished it, dust comes off the wheels at the edge of the road, and the grass glows against the sun. On computers a low sun lights up the haze, the floodlights throw visible beams at night, and the harbours at Monaco and Yas Marina mirror the yachts.",
      "The picture has more depth: deeper shadows, a calmer sky, and tarmac you can read, with a dark line of rubber leading into every corner instead of speed streaks.",
      "Mown grass beside the track is properly green where the real one is, and stays dry and yellow where it isn't. On computers the clouds now cast their shadows over the circuit, and the grey light at Spa has more contrast.",
      "At the Hungaroring the run-offs are tarmac, with gravel only where the real circuit has it, and Piratella at Imola has its deep gravel trap. Imola gets its red pit wall and green seats, the Red Bull Ring its blue and white ones, and grandstands that stood crooked at eleven circuits now line up as they do in real life.",
      "Pit lanes now leave the road and join it again properly, with the barrier running round the outside instead of across them. At the Red Bull Ring you pass the red and white wedge at the pit entry.",
      "Austin's painted stars and stripes are drawn sharp, each star where the real one is. The Las Vegas Monorail runs over the track and along Sands Avenue with a train on it, the hotel at Yas Marina has its real shape with the pools on its roof, and from above Zandvoort you can see the North Sea.",
      "Hugenholtz at Zandvoort is the bowl it is in real life, steeper the higher you go. Austin's first corner has its wide red run-off with the fence where it really stands, and Monza's old banking is pale concrete.",
      "The crowd wears the colours you'd expect: red at Monza and Imola, orange at the Red Bull Ring, yellow and green at Interlagos.",
    ],
    links: [["Drive today's Quali", "/?play=daily"]],
  },
  {
    date: "2026-12-25",
    title: "All fourteen 3D circuits, one by one",
    body: [
      "We compared every circuit in the 3D lap with the real one. At Las Vegas the road now runs beside the Sphere and along Sands Avenue as it does on the map, the lap starts where the real one does, and the Sphere lights up over the track, with grandstands and lit hotels along the Strip. Silverstone now starts at the Wing.",
      "Both layouts are new, so your personal bests at Las Vegas and Silverstone start again.",
      "Suzuka crosses over itself: you drive under the bridge after Degner and over it after 130R. Suzuka, Hungaroring, Imola and Austin have many more of their grandstands, with spectators in more varied colours.",
      "The kerbs have each circuit's colours and tyre marks, trees stand in small woods instead of a bare field, and Yas Marina sits in the desert.",
    ],
    links: [["Drive today's Quali", "/?play=daily"]],
  },
  {
    date: "2026-12-25",
    title: "Monaco and Spa closer to the real circuits",
    body: [
      "In the 3D lap at Monaco, no building stands in the road at the tunnel any more. The hotel now sits over the entrance with its terraces towards the sea, the Yacht Club is a low white building with open decks outside the exit, and the harbour chicane has its wide escape road, with the striped stone arcade beside it.",
      "Monaco's layout is measured again, metre by metre, in 2D and 3D: every corner has its real place, size and shape, from Sainte Dévote to the harbour chicane and Rascasse, and the climb to the Casino is as high as the real one, 42 metres from the lowest point to the highest. The perfect lap in the dry goes from 1:07.1 to 1:12.8, so your personal bests at Monaco start again.",
      "The guardrails at Monaco now stand right beside the road, with room to run off only at a few corners such as Sainte Dévote and Mirabeau, and the harbour is full of proper yachts.",
      "The guardrail on the left after the tunnel now runs right beside the track and ends in a bare corner at the chicane, like the real one. And the car no longer hops on the way down from Mirabeau to Portier.",
      "Spa has its gravel traps where they really are, seventeen of them, and the painted run-off at Eau Rouge and Raidillon. The light is new too: a weak sun comes through the clouds, the woods are no longer black, haze lies over the far hills, and the houses have proper roofs, window frames and stone walls.",
      "At Silverstone and Barcelona the buildings that cross the track are now bridges high above it, instead of walls you drove through.",
    ],
    links: [["Drive today's Quali", "/?play=daily"]],
  },
  {
    date: "2026-12-25",
    title: "Replays and four new cameras in the 3D lap",
    body: [
      "After a lap in 3D, press \"Watch the lap again\" on the result. You can pause it, drag the bar to any point of the lap and change the camera while it stands still. It works during the lap too, and your time doesn't change.",
      "There are four new cameras: on the nose, low beside the front wheel, looking back over the rear wing, and from a helicopter. The Cam button now opens the whole list.",
      "Your car is easier to make out too. The chase camera sits higher, so you see the engine cover and the sidepods, the tyres and the suspension stand out from the shadows, and the 2026 car has panel lines and cooling louvres. In the sun the paint shines like real lacquer, with bright sky next to dark edges, and the 3D lap gets ready sooner.",
    ],
    links: [["Drive today's Quali", "/?play=daily"]],
  },
  {
    date: "2026-12-25",
    title: "The trophy on the tree, and a Christmas Day vote",
    body: [
      "The trophy beat the Christmas GP, 7 votes to 5. The gold bauble with the chequered band now hangs on everyone's Winter Paddock tree.",
      "Today's vote is the night race, midnight blue strung with floodlights, or full wets, bright blue with the tread's white grooves. Vote under the tree on the home page.",
    ],
    links: [["Vote for the next bauble", "/"]],
  },
  {
    date: "2026-12-25",
    title: "Your own car in your Wrapped",
    body: ["Lapdle Wrapped now shows the car from your garage: its model, its colours, its parts and your race number, on the cards, on your most driven circuit and on the picture you share. Change it in the garage and open your Wrapped again."],
    links: [["See your Wrapped", "/wrapped"]],
  },
  {
    date: "2026-12-24",
    title: "Hands on the wheel in the 3D cockpit",
    body: [
      "The cockpit camera now shows your driver: gloved hands on the steering wheel and arms that follow it through every corner, in a race suit in your car's colours.",
      "Each car in the garage has a steering wheel from its own time. The 1988 and 1992 cars have a round suede wheel in front of a rev counter, the 2004 and 2009 cars a carbon wheel with a small display, and the 2020, 2023 and 2026 cars a large colour screen with rotary switches. The gear, the speed and the revs on them are live, and so is the lap time on the cars from 2004 on.",
      "On computers the mirrors work: they show the road behind you in the cockpit and T-cam views, on every car. The paint is deeper and mirrors the sky, the tarmac is a cooler grey, and the cars and race suits carry the Lapdle name.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Rubbered-in tracks, greener trees and real mountains in the 3D lap",
    body: [
      "The road in the 3D lap now looks raced on, at every circuit: a dark racing line with the tyre tracks in it, fine streaks along the tarmac and rubber dragged over the kerbs. On sunny days the light has more contrast, with deeper shadows and a sky that keeps its blue and the shapes of its clouds, instead of burning out white.",
      "Trees catch the sun and glow when it stands behind them, instead of turning black. The hills on the horizon have valleys, woods and bare rock, best seen above Monaco, and they go dark at night races.",
      "There are new trees too, with full crowns: planes, maples and spruces, and olives and cypresses by the Mediterranean. The road has a finer, smoother tarmac, and on computers the corners of buildings, walls and the car have soft contact shadows. There, the trees beside the car are full 3D models, leaf by leaf, and TV cameras no longer look through a tree.",
      "The advertising boards run along the walls and can be read, the barriers outside the corners are one unbroken red and white line, and the light is more natural: neutral tarmac, deeper shadows and car paint that keeps its colour against the sun. Make the corner gets all of this too, and phones too slow for the full circuit get its simpler version in the same daylight, with real clouds and your car's colour, and it runs lighter than before.",
      "Pit buildings now have open garages, glass terraces and a roof, bay by bay where the real ones stand, main grandstands that were dark blocks are full of people, and more fans watch from the banks. At night the boards are lit.",
      "The verges are real grass now, blade by blade on computers. Permanent circuits have painted run-off with white blocks behind the kerbs, light masts, and spectators standing and sitting on the banks outside the corners. The colours are calmer, closer to a race broadcast.",
      "Sunny laps are now in the morning or late in the day, never at noon, so buildings, stands and fences throw long shadows across the road. On computers the trees do too, the shadows reach all the way down the straights, and the paint mirrors what the car drives past.",
      "The sun now stands where the trees and grandstands throw their shadows over the road, most of all at Monza and Spa, and the road under you is no longer a blur: you can see its grain, the strips it was laid in and the joints between them.",
      "No two trees are the same green any more, and their leaves are finer. The marshals' huts round Spa have windows and a roof, and so do the houses in the countryside, where they used to be plain white blocks.",
      "The clouds fray into fine wisps with blue between them. On the 2026 car, your second colour now sweeps up over the back of the sidepods, and the gearbox is bare carbon.",
      "Monza has its two footbridges over the straight after Ascari. At Spa, the white footbridge leads over the track to the new tower with the clock, and the marshal posts stand where the real ones do, with their numbers. Both circuits have big screens facing the grandstands and red recovery vehicles waiting by the corners.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Monaco rebuilt in the 3D lap",
    body: [
      "The 3D lap of Monaco now looks like Monaco. The whole town is there from the map, about 1,600 real buildings climbing the hill from the harbour: old fronts with shutters and clay-tile roofs, modern towers, and balconies and shops along the circuit. Port Hercule sits at sea level below the road, full of yachts moored along the quays, with the open sea beyond.",
      "Grandstands line the start straight, Casino Square and the harbour front from Tabac round the Piscine. The tunnel after Portier runs under the Fairmont hotel, with white tiled walls, a concrete ceiling with fluorescent tubes, the light dropping as you go in and the bright exit down to the chicane. The broadcast camera rides on the tunnel wall.",
      "Casino Square has its Casino, with the two turrets and the clock, facing the Hôtel de Paris and the Café de Paris. The Prince's Palace stands on the Rock. Red and blue Tecpro runs unbroken round the outside of the corners, and the walls carry advertising boards.",
      "The grandstands stand where they do on race weekend: K along the harbour from Tabac to the Piscine, N, O and P on scaffolding over the water, T before La Rascasse, B in Casino Square. The Rock has its cliffs.",
      "The harbour has its stone quays and moles, the pit building stands along the start straight, and the road's climbs and drops are corrected: flat along the water, 42 m up to the Casino.",
      "Three rails of steel now line the streets, stone walls hold the hill back above the hairpin and after the tunnel, the gardens are real grass, and people watch from the balconies. The catch fence no longer flickers at speed, and smoke from a locked tyre is thinner.",
      "On computers the buildings beside the road have real depth: stone window surrounds, louvred shutters, striped awnings over the shops, walls between the terraces, and arches and balustrades on the Casino and the Hôtel de Paris.",
      "Shaded streets are lit as they are in real life, no longer dark blue, and on a wet lap no rain falls inside the tunnel.",
      "The walls that hold up the hillsides are built of stone blocks, and the cockpit is bare carbon instead of plain black.",
      "Beside the road there are now recovery cranes by the corners, big screens facing the grandstands, marshals with flags under green light panels, camera towers, and white marquees with people walking about on the squares, which are paved in stone.",
    ],
  },
  {
    date: "2026-12-24",
    title: "Lapdle Wrapped is now a story",
    body: [
      "Your year now plays as full-screen cards in the colours of the tyres: every day you raced on a calendar, your longest streak, your most driven circuit with the car lapping it, your top five games, and five red lights before your driver type.",
      "Tap for the next card, hold to stop on one, or use the arrow keys. It ends on a new picture of your year, ready for your story.",
    ],
    links: [["See your Wrapped", "/wrapped"]],
  },
  {
    date: "2026-12-24",
    title: "Pole position on the tree, and a Christmas Eve vote",
    body: [
      "Pole position beat DRS open, 26 votes to 13. The red P1 now hangs on everyone's Winter Paddock tree.",
      "Today's vote is the Christmas GP, pine green under a cap of snow with a 25, or the trophy, gold with a chequered band. Vote under the tree on the home page.",
    ],
    links: [["Vote for the next bauble", "/"]],
  },
  {
    date: "2026-12-24",
    title: "Your Lapdle Wrapped is on the home page",
    body: ["Wrapped 2026 opens three days early. Find it in the Winter Paddock on the home page: your days raced, longest streak, laps, poles and the kind of driver you turned out to be. Open it on the phone and browser you play on, then share the picture."],
    links: [["See your Wrapped", "/wrapped"]],
  },
  {
    date: "2026-12-23",
    title: "Purple sector on the tree, and a new bauble vote",
    body: [
      "Purple sector beat the safety car, 9 votes to 2. The purple bauble now hangs on everyone's Winter Paddock tree.",
      "Today's vote is pole position, a racing-red P1, or DRS open in green on black. Vote under the tree on the home page.",
    ],
    links: [["Vote for the next bauble", "/"]],
  },
  {
    date: "2026-12-22",
    title: "Lights out on the tree, and a new bauble vote",
    body: [
      "The paddock picked lights out over the kerb, 8 votes to 3. The five start lights now hang on everyone's Winter Paddock tree.",
      "Today's vote is purple sector, the fastest colour on the timing screen, or the safety car in yellow and chequers. Vote under the tree on the home page.",
    ],
    links: [["Vote for the next bauble", "/"]],
  },
  {
    date: "2026-12-21",
    title: "The slick joins the tree, and a new bauble vote",
    body: [
      "The paddock picked the slick over the chequered flag, 13 votes to 6. It now hangs on everyone's Winter Paddock tree, next to the livery.",
      "Today's vote is the kerb, red and white like a candy cane, or lights out, the five start lights. Vote under the tree on the home page.",
    ],
    links: [["Vote for the next bauble", "/"]],
  },
  {
    date: "2026-12-17",
    title: "Vote for the bauble right on the site",
    body: [
      "The paddock voted and the livery bauble now hangs on everyone's tree. Today it's the chequered flag or the slick.",
      "You can now vote under the tree on the home page: tap 1 or 2 and see how the paddock is split. One vote a day, and you can change it until the day ends. Comments under the day's reel still count too. Voting is for players who have played a daily game.",
    ],
    links: [["Vote for tomorrow's bauble", "/"]],
  },
  {
    date: "2026-12-16",
    title: "Vote a bauble onto everyone's tree",
    body: [
      "Every day there is a new F1 bauble vote: two baubles, a helmet and a livery to start. Comment 1 or 2 under the day's reel on Instagram or TikTok, and the one with more comments hangs on the Winter Paddock tree for everyone the next day.",
      "Today's two are under the tree on the home page, next to your own baubles from the Advent Garage.",
    ],
    links: [["See today's vote", "/"]],
  },
  {
    date: "2026-12-16",
    title: "Winter Paddock: unwrap your present and decorate your tree",
    body: [
      "At the top of the home page, light the five start lights one by one. When they go out, today's Advent Garage present opens: tap the box three times to unwrap it.",
      "Every box you open hangs on your own Christmas tree, below the daily games, as a bauble in its colours. Tap a bauble to see what was inside. Fill all fourteen and the star lights up.",
      "The site is dressed for the holidays too: Christmas lights along the top bar, a red and green LAPDLE with a Santa hat, and pine garlands. Classic look on the home page turns it all off, and the games keep their own colours.",
    ],
    links: [["Light the start lights", "/"]],
  },
  {
    date: "2026-12-15",
    title: "2027 predictions",
    body: ["Pick the 2027 drivers' champion, the constructors' champion and the winner of the first race, then see what everyone else picked. You can change your picks until the first practice on 12 March 2027. On the home page, in the Winter Paddock."],
    links: [["Make your picks", "/"]],
  },
  {
    date: "2026-12-15",
    title: "Family GP: Make the corner for the whole table",
    body: ["Type in two to six names and pass the phone round: everyone drives the same practice corner twice, and the best run of each makes the podium. Made for the Christmas table. Nothing is saved, and your own daily runs are untouched."],
    links: [["Start a Family GP", "/make-the-corner?family"]],
  },
  {
    date: "2026-12-14",
    title: "Lapdle Wrapped 2026",
    body: ["Your year on Lapdle as a few slides: the days you raced, your longest streak, your Daily Quali laps and poles, your best corner and the game you played most, then the kind of driver you turned out to be. Share it as a picture for your story. It reads only what your own device kept; nothing is sent anywhere. From 24 December it is on the home page too."],
    links: [["See your Wrapped", "/wrapped"]],
  },
  {
    date: "2026-12-14",
    title: "Winter Paddock: an Advent Garage and holiday liveries",
    body: [
      "From 15 December to 2 January Lapdle goes wintry: snow on the page, firs at the edges, and a way back to the classic look on the home page. The games keep their own colours.",
      "The Advent Garage opens a box for each day you play a daily game from 18 to 31 December: six holiday liveries for your car (Evergreen, Frost, Ugly Sweater, Midnight and, in box 10, the Christmas Special), three line colours and some F1 races that ran at Christmas and New Year. Miss a day and you lose nothing: the next day you play opens the next box.",
      "Send a friend a gift lap: when they play, you both get the Candy Cane livery. And on Christmas Day, the Daily Quali is the Christmas Grand Prix.",
    ],
    links: [["Play today's Daily Quali", "/?play=daily"]],
  },
  {
    date: "2026-12-11",
    title: "A racing line that reacts to your speed",
    body: ["The line on the road is now arrows that change colour with how fast you are going: green for the throttle, yellow to ease off, red to brake. The faster you arrive, the earlier it turns red. In Make the corner it is the new Easy mode; Hard is the corner without it, and your shared score says so. The Daily Quali 3D lap has it too, with a Line button to turn it off."],
    links: [["Play Make the corner", "/make-the-corner"]],
  },
  {
    date: "2026-12-11",
    title: "Make the corner, now in full 3D",
    body: ["Make the corner now runs on the same 3D circuits as Daily Quali, in the car you painted in the Garage, with its engine sound, sparks and rain. Switch between the chase camera, the T-cam and the cockpit. The corners, the braking and the scores are unchanged."],
    links: [["Play Make the corner", "/make-the-corner"]],
  },
  {
    date: "2026-12-10",
    title: "A smoother 3D lap and Garage",
    body: ["The Garage and the 3D lap run faster, and on a laptop saving its battery the 3D lap looks sharper. The 3D lap also waits longer before it falls back to the map on a slow device."],
  },
  {
    date: "2026-12-10",
    title: "A bonus Grand Prix for the full daily set",
    body: [
      "From today, every day you play still scores one Grand Prix in the monthly Championship, and finishing all five daily games that day scores a second one. Leaders can pull away faster, and anyone behind can catch up faster.",
      "Days before today count as they did. From January, the day's fastest Daily Quali lap will score one more.",
    ],
    links: [["See the Championship", "/championship"], ["Prize rules", "/prize-rules"]],
  },
  {
    date: "2026-12-08",
    title: "New daily game: Paddock Grid",
    body: [
      "A 3x3 grid of teams, nationalities and records. Fill each square with a driver who fits both its row and its column: nine guesses, each driver once. The obvious name is right but cheap; the rarer your pick, the more it scores, up to 100 a square.",
      "Lapdle stays free to play. If you'd like to help with the servers, there is now a Ko-fi link at the bottom of the page and after each game.",
    ],
    links: [["Play Paddock Grid", "/paddock-grid"]],
  },
  {
    date: "2026-12-08",
    title: "Seven cars in the Garage",
    body: [
      "The Garage now has seven cars from different eras of the sport: 1988, 1992, 2004, 2009, 2020, 2023 and the 2026 car. Each comes in its period colours, with no names or logos, and you can repaint it. The driver sits in each car's own cockpit, and the cockpit camera follows.",
      "The 2026 car also takes swappable parts: the halo, 13 or 18-inch wheels, and three front and rear wings. Your choice is cosmetic: the lap and its times are the same in every car.",
    ],
  },
  {
    date: "2026-12-04",
    title: "More detail around the 3D lap",
    body: ["The full 3D view now has a detailed start-light gantry on every circuit. Monaco and Las Vegas also use scanned concrete barrier sections along the opening straight. The assets are compressed for the web; phones keep the lighter scenery."],
  },
  {
    date: "2026-12-02",
    title: "Championship prize rules, and a new tie-break",
    body: ["The rules of the monthly $25 prize now have their own page. From this month, drivers level on Grands Prix are split by complete sets: days with all five daily games finished. This replaces the friends tie-break announced on 1 December."],
    links: [["Prize rules", "/prize-rules"]],
  },
  {
    date: "2026-12-02",
    title: "Pole no longer ends your day",
    body: ["Pole means every corner within five hundredths of the perfect line, which can still leave you a tenth or two off the perfect lap. Until now pole ended the Daily Quali at once; now it's yours to keep and the laps left are yours to drive, so you can chase the perfect lap and the top of the board."],
  },
  {
    date: "2026-12-02",
    title: "Deep cut is now Backmarker",
    body: ["Same game, new name: five F1 questions a day where the answer hardly anyone gives scores the most, like spotting a backmarker. Your scores and streak carry over, and the old address still works."],
    links: [["Play Backmarker", "/backmarker"]],
  },
  {
    date: "2026-12-02",
    title: "Snappier taps on the circuit map",
    body: ["While you set your line, the 3D lap now gets ready only in the pauses between your taps, so the map and the corner buttons answer straight away, up to five times faster on slower phones."],
  },
  {
    date: "2026-12-02",
    title: "Race today's top 5, and your line on the road",
    body: [
      "Once your Daily Quali is done, race your best lap against the day's five fastest in 3D: their ghosts on the road with you, each in its own colours, and a live running order in the corner.",
      "The 3D lap now paints your racing line on the asphalt, as the driving games do: green where you accelerate, yellow where you lift, red where you brake. Turn it off with the Line button.",
      "And Lapdle's numbers are now open to everyone at Lapdle in numbers, with a press kit for anyone writing about the game or featuring it in a video.",
    ],
    links: [["Lapdle in numbers", "/numbers"], ["Press kit", "/press"]],
  },
  {
    date: "2026-12-01",
    title: "Find us everywhere",
    body: [
      "There's now a contact page with every way to reach us, and the footer links to Lapdle on Instagram, TikTok and YouTube. The About page tells more of the story: who makes Lapdle, how scoring and the Championship work, and where the facts come from.",
    ],
    links: [["Contact", "/contact"], ["About Lapdle", "/about"]],
  },
  {
    date: "2026-12-01",
    title: "Your lap's times come back",
    body: [
      "On a computer the result panel opened scrolled down to its buttons, with the lap time out of sight above, and on short windows its background stopped halfway. It now opens at the top, and scrolls all the way down.",
      "And once you go back to fix a corner, or reload the page, a new Last lap's times button brings the panel back: your time, sectors and the corners where you lost time, with their hints.",
    ],
  },
  {
    date: "2026-12-01",
    title: "The Hall of Champions",
    body: [
      "Every month's Championship winner now has a place of their own: their car on a turntable under the spotlights, with their portrait on the wall behind it. Not, the November champion, is the first.",
      "Win a month and you join them. Send us a photo and your favourite team's colours, and we'll put you and your car on show.",
      "From December the Championship winner also gets $25. And if two drivers end the month level on Grands Prix, the title goes to whoever brought more friends who played that month with their invite link.",
    ],
    links: [["Hall of Champions", "/champions"]],
  },
  {
    date: "2026-11-30",
    title: "Yas Marina joins Lapdle, under the lights",
    body: [
      "You reached 1,000 players a day, so here's the new circuit: Yas Marina in Abu Dhabi, home of the season finale. 5.3 km, two long straights, a banked hairpin and a last sector that winds along the marina and under the hotel that bridges the track.",
      "It races at night, like the real Grand Prix: in 3D the track is lit by floodlights, the hotel's glass blocks glow, and its gridshell roof shifts colour over your head. Las Vegas now races at night in 3D too.",
      "Drive it any time in Free Practice. On Saturday 5 December, qualifying day of the Abu Dhabi Grand Prix, the Daily Quali moves to Yas Marina for everyone, in the dry.",
    ],
    links: [["Yas Marina guide", "/circuits/yas-marina"]],
  },
  {
    date: "2026-11-30",
    title: "Your name stays yours",
    body: [
      "Some browsers, Brave among them, can forget Lapdle and leave you with a fresh profile while your name sits on the old one. Lapdle now keeps your player in a second place in the browser, so it comes back on its own more often.",
      "If your name says it's taken, you can paste your restore link right there to get it back. And after you pick a name, there's a button to copy that link, so keep it somewhere safe.",
    ],
  },
  {
    date: "2026-11-30",
    title: "New game: Grid Contexto",
    body: [
      "Find the secret Formula 1 driver of the day. Every guess gets a place, from P1 down, by how much that driver shares with the secret one: teammates, teams, nationality, era and record. Guesses are unlimited, and a hint names a driver halfway up from your best guess.",
    ],
    links: [["Play Grid Contexto", "/grid-contexto"]],
  },
  {
    date: "2026-11-30",
    title: "The circuit map answers taps at once",
    body: ["While the 3D lap gets ready in the background, the Daily Quali map no longer freezes for a moment when you tap it. On phones that wait could last several seconds."],
  },
  {
    date: "2026-11-29",
    title: "New game: Backmarker",
    body: [
      "Five Formula 1 questions a day, 25 seconds each: a driver who won at Monaco, a team someone raced for, a circuit in a country. Any right answer scores, but the fewer players gave the same one, the more it's worth, up to 100 points a question.",
    ],
    links: [["Play Backmarker", "/backmarker"]],
  },
  {
    date: "2026-11-24",
    title: "One Lights out button",
    body: ["The home page button now says Set your line. It opens the circuit, and Lights out there starts your lap with one tap, so the start no longer looks like it needs two taps."],
  },
  {
    date: "2026-11-24",
    title: "Dare a friend after any Daily Quali lap",
    body: [
      "After each Daily Quali lap, a Beat my time button sends a friend a link to race your best lap so far, and the result shows tomorrow's circuit. You no longer have to finish all your laps to share or set a reminder.",
    ],
  },
  {
    date: "2026-11-24",
    title: "Your garage colours reach the track straight away",
    body: ["After you change your paint or race number in the Garage, the 3D lap now uses the new car right away, without reloading the page."],
  },
  {
    date: "2026-11-18",
    title: "Pulse livery and your car colours in the standings",
    body: [
      "When one friend you invited plays a daily game, the ultraviolet and lime Pulse livery unlocks in your 3D Garage. Neon still unlocks after three friends.",
      "Named drivers' chosen Garage paint and second colour now appear on their cars in the Daily Quali and Championship standings.",
    ],
  },
  {
    date: "2026-11-18",
    title: "Rev lights match the steering wheel; Braking Point retires",
    body: [
      "During a Daily Quali 3D lap, the green and blue rev lights on the race screen now follow the steering wheel through every gear, including fifth and above.",
      "Braking Point has been removed from the games and its old links now lead to Make the corner. Past Braking Point results still count toward your streak.",
    ],
  },
  {
    date: "2026-11-18",
    title: "The Daily Quali gear display follows the steering wheel",
    body: ["During a 3D lap, the gear shown on the race screen now changes with the steering wheel's gear on both upshifts and downshifts."],
  },
  {
    date: "2026-11-18",
    title: "Imola's start straight looks more like Imola",
    body: [
      "The 3D start bridge now names the circuit, and its control tower has Imola's white floors, dark windows and red top. The track layout and driving stay the same.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Imola joins Daily Quali 3D",
    body: [
      "Imola now has its full 3D circuit, with real terrain heights, trackside scenery and the same cameras, car and sound as Spa and Interlagos. The 3D view is available by default when you race Imola, including tomorrow's Daily Quali.",
    ],
  },
  {
    date: "2026-11-17",
    title: "More responsive 3D circuit loading",
    body: [
      "The circuit terrain now builds in smaller steps, keeping the setup screen responsive while its 3D world prepares. Repeated terrain calculations have also been removed without changing the circuit's detail or graphics.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Steadier 3D lap playback",
    body: [
      "The map stays in control at real-time lap speed until the 3D circuit has finished preparing its shaders, textures and sound. The lap switches over when the scene is ready, avoiding a stutter at the start.",
      "Returning to the game after switching tabs no longer mistakes the pause for a slow device, and resolution can recover after performance improves. Interlagos also avoids downloading tree textures it never draws.",
    ],
  },
  {
    date: "2026-11-17",
    title: "Smoother setup on phones",
    body: [
      "The 3D circuit now waits for a pause and prepares its world in smaller steps, so drawing a racing line on the map stays responsive. Its ground textures are preloaded and phones use lighter scene effects. If you press Lights out first, the lap starts on the map and switches to 3D when the scene is ready.",
      "A tap after dragging the phone panel now reaches its button on the first try.",
    ],
  },
  {
    date: "2026-11-17",
    title: "A cleaner 3D lap on phones, and the map answers your finger everywhere",
    body: [
      "On a phone the 3D lap now looks more like a broadcast: the corner list folds away while the lap runs, the camera, speed and sound controls are a slim row of chips, and the speed and gear sit in a compact graphic with Skip beside it, so the car fills the screen.",
      "Before Lights out, dragging the map on the right-hand side of the screen did nothing: the 3D and Garage buttons were catching the touches around them. They don't any more.",
    ],
  },
  {
    date: "2026-11-16",
    title: "Daily Quali 3D is live",
    body: [
      "At the circuits with a 3D world, Spa and Interlagos for now, your lap now plays in 3D: draw your line as before, press Lights out, and watch it driven from the chase camera, the T-cam, the cockpit or the TV cameras round the track. It's a flying lap, as in qualifying: the car comes up to the line at speed and the timing starts as it crosses. It plays in real time, or twice as fast, and Skip still ends it. The engine sound changes gear with the car, and on wet days there's rain and spray.",
      "Once your laps are done, Watch your lap vs the leader replays your best lap with the day's fastest as a ghost. The Garage button by the 3D switch sets your car's paint, second colour and race number; number 1 is for whoever set yesterday's fastest lap, and three friends who play from your link unlock the Neon livery. The 2D view is still one tap away. Daily Quali plays in 3D on the days it's at Spa or Interlagos, next on 24 November, and every circuit to come gets its 3D world in turn.",
    ],
    links: [["The team", "/team"]],
  },
  {
    date: "2026-11-16",
    title: "100 drivers in a day: Daily Quali 3D is on its way",
    body: [
      "On 15 November 101 of you played Lapdle in a single day. Thank you. Daily Quali in 3D comes with this update: your line driven on a real circuit. It isn't switched on yet; we'll say here when it is. Here's a first look.",
    ],
    video: "/media/daily-quali-3d-teaser",
  },
  {
    date: "2026-11-14",
    title: "Vice City week: Lapdle goes neon until 23 November",
    body: [
      "GTA 6 comes out on 19 November and the Las Vegas Grand Prix races on the 21st, so the neon look starts today instead of on the 19th: a violet night, a pastel sunset with palm trees behind the page, and your line in hot pink. The switch on the home page still keeps the classic look.",
      "This week only, bring three friends who play from your link and your car on the team grid can go Neon, hot pink at the nose fading to turquoise. Whoever picks it keeps it after the week.",
    ],
    links: [["The team", "/team"]],
  },
  {
    date: "2026-11-14",
    title: "The team: your car on the Road to 1,000 grid",
    body: [
      "A new page, The team, shows the Road to 1,000 as a starting grid. Every driver who plays a daily game puts one car on that day's grid, in the order they joined: named drivers with their name above the car, drivers without a name in grey. There's one grid for every day of the challenge, from Day 1 on 13 November.",
      "Cars race Papaya. Bring three friends who play from your link and you pick your car's colour from eleven, and it shows on the grid. Magenta for your line still comes with the first friend.",
    ],
    links: [["The team", "/team"]],
  },
  {
    date: "2026-11-13",
    title: "Two leaderboards: the Championship and the fastest today",
    body: [
      "The Championship and today's fastest Daily Quali laps each have their own page: a podium, P2, P1 and P3, a few figures (drivers, the leader, your place), and every driver below, with a search box and a Find me button. On the home page the two boards sit side by side, each with its Full standings.",
      "Every driver now has a place of their own. On the day's board a tie goes to whoever set the lap first; in the Championship it goes to the longer run of days in a row, then to more daily games played this month, then to whoever started first.",
    ],
    links: [["Championship", "/championship"], ["Fastest today", "/fastest"]],
  },
  {
    date: "2026-11-13",
    title: "Keep your name and streak on any browser",
    body: [
      "The menu has a new Your progress section with your restore link. Open it in another browser or on another phone and you're the same player there: your racing name, your Grands Prix in the Championship and your streak come back.",
      "Opening Lapdle from Instagram, TikTok or Facebook uses the app's own browser, which forgets the site between visits. Lapdle now says so there and copies your link, so you can carry on in Safari or Chrome without starting again. Thanks to the player who told us about it.",
    ],
  },
  {
    date: "2026-11-13",
    title: "Reminders after the Daily Quali, and friends count from their first lap",
    body: [
      "The daily reminder is now offered right after your Daily Quali result too, not only after the other daily games: pick an hour and Lapdle tells you when tomorrow's games are out. On iPhone and iPad it works once Lapdle is added to the Home Screen, and the offer now says so.",
      "A friend who opens your link now counts from their first Daily Quali lap, so you unlock Magenta as soon as they've driven one, without waiting for all six laps.",
    ],
  },
  {
    date: "2026-11-11",
    title: "Las Vegas gets its surroundings",
    body: [
      "The Las Vegas circuit now has the real buildings, trees, roads and water around it, from OpenStreetMap: the hotel towers along the Strip now stand beside the track on the map.",
    ],
  },

  {
    date: "2026-11-11",
    title: "Every Daily Quali lap counts on the road to 1,000",
    body: [
      "Your first Daily Quali lap of the day now counts you on the road to 1,000 and as a Grand Prix in the monthly Championship, even if you don't use all six laps. Finishing any other daily game counts as before.",
    ],
  },
  {
    date: "2026-11-11",
    title: "A circuit guide for Las Vegas",
    body: [
      "Las Vegas has its own guide, like the other twelve circuits: the facts, a lap of the circuit from the first corner to the run down the Strip, how to drive it in Lapdle, the perfect lap in numbers and the history of Grand Prix racing in the city.",
    ],
    links: [["Las Vegas guide", "/circuits/las-vegas"]],
  },
  {
    date: "2026-11-11",
    title: "Your racing name and the monthly Championship",
    body: [
      "After your first daily game, Lapdle now asks what to call you, with a racing name filled in that you can keep or change. It's optional: skip it and nothing changes. The same name shows on the Daily Quali board and in the menu, where you can change it any time.",
      "The home page has a Championship for each month: a Grand Prix is a day you finish a daily game, and the named players with the most Grands Prix this month lead, ties going to the longer run of days in a row. It starts again on the 1st, so a new player can top it in their first month.",
    ],
    links: [["Play today's games", "/"]],
  },
  {
    date: "2026-11-10",
    title: "Las Vegas joins Lapdle",
    body: [
      "The Las Vegas street circuit is in the game: 6.2 km, the long run down the Strip and the tight section round the Sphere. Drive it any time in Free Practice, dry, wet or with low downforce.",
      "On Saturday 21 November, qualifying day of the Las Vegas Grand Prix, the Daily Quali moves to Las Vegas for everyone, in the dry. The rest of the daily rotation keeps its twelve circuits.",
    ],
    links: [["Free Practice", "/"]],
  },
  {
    date: "2026-11-10",
    title: "Names on the board, the road to 1,000, and colours for bringing friends",
    body: [
      "The Daily Quali board now shows names. Add a nickname under today's result and your best lap appears by name with your position among everyone who drove; change it or take it off any time. No account needed.",
      "The home page shows how many people have played today on the road to 1,000. The day 1,000 players finish a daily game, a new circuit joins Lapdle for everyone.",
      "Every link you share now counts the friends who come in on it and play a daily game. One friend unlocks a Magenta line colour, three unlock Cyan, and ten put a gold star next to your name on the board. The friend gets Magenta too. Pick your colour in the menu.",
    ],
    links: [["Play today's games", "/"]],
  },
  {
    date: "2026-11-10",
    title: "Challenge a friend",
    body: [
      "Every daily game's result card now has a Challenge a friend button. It sends your result with a link straight into the same game, and your friend plays the same round you did. When they open it, a strip at the top says what to beat, and their own result card shows your score next to theirs.",
    ],
    links: [["Play today's games", "/"]],
  },
  {
    date: "2026-11-10",
    title: "A daily reminder, if you want one",
    body: [
      "After a daily game, the result card now offers a reminder when tomorrow's games are out, at an hour you pick. It's one notification a day saying which circuit and conditions the Daily Quali has, and it skips any day you've already played. You can change the hour or turn it off in the menu.",
      "It works in Chrome, Edge, Firefox and Samsung Internet on phones and computers, and on iPhone and iPad once Lapdle is added to the Home Screen. Nothing is asked for besides the hour: no account or email.",
    ],
    links: [["Play today's games", "/"]],
  },
  {
    date: "2026-11-09",
    title: "Vegas Night, 19 to 23 November",
    body: [
      "For the Las Vegas Grand Prix week Lapdle goes neon: a violet night, the player's line in hot pink, a pastel sunset over the water behind the page, with palm trees leaning in from the edges. It starts by itself on 19 November and ends after the race weekend. The timing colours stay the same, and a switch on the home page keeps the classic look if you prefer it.",
    ],
    links: [["Play today's games", "/"]],
  },
  {
    date: "2026-11-08",
    title: "Share your result as a picture",
    body: [
      "Every game's finish card now draws your result as a picture: the game and its number, your verdict, the score, your result grid and your stats. Share sends it with the text, so a group chat or a story shows how you did without anyone opening a link. Where a phone or browser can't share pictures, Share sends the text as before.",
    ],
    links: [["Play today's games", "/"]],
  },
  {
    date: "2026-11-02",
    title: "Corner of the week explained",
    body: ["The Corner of the week page now says how the game works: one famous corner from Monday to Sunday, the rest of the lap on the perfect line so everyone arrives at the same speed, unlimited tries and a medal for your best run of the week. It links to the guide for every corner in the rotation."],
    links: [["Corner of the week", "/corner"]],
  },
  {
    date: "2026-11-01",
    title: "Daily Quali: no circuit two days running",
    body: [
      "From 3 November the Daily Quali never puts the same circuit on two days in a row. The rotation used to let one through when a cycle's last circuit opened the next, or when a race weekend's circuit fell next to its own turn in the cycle.",
      "Each day now takes the next circuit of its cycle that wasn't yesterday's and isn't tomorrow's race-Saturday circuit. Every day already played stays exactly as it was, so the archive and the records don't change.",
    ],
    links: [["Today's Daily Quali", "/"]],
  },
  {
    date: "2026-11-01",
    title: "Monaco starts on the start line",
    body: [
      "The map data Monaco is traced from begins at Casino Square, so Lapdle's lap ran from Casino to Casino and the corner numbers were off: Sainte Dévote came late in the lap and Rascasse looked far too fast. The lap now starts on the real start straight, checked against the speed trace of a real pole lap, and Sainte Dévote is Turn 1 again.",
      "The perfect laps for Monaco were worked out again, so they are new targets: 1:07.115 in the dry, 1:19.804 in the wet and 1:09.469 with low downforce.",
    ],
    links: [["Monaco circuit guide", "/circuits/monaco"]],
  },
  {
    date: "2026-11-01",
    title: "Make the corner looks like a real circuit",
    body: [
      "The hills and mountains on the horizon are now the real ones around each corner, built from real elevation data out to 45 km: the Alps around Spielberg, the hills behind Monaco, the flat dunes at Zandvoort. They fade into the haze and turn misty on wet days.",
      "The car is a new 2026-style model, in Lapdle orange with bare carbon wings and no team or sponsor marks, and it sits further back in the picture. The grandstands have stepped rows of red seats and a roof over the back rows.",
    ],
    links: [["Play Make the corner", "/make-the-corner"]],
  },
  {
    date: "2026-11-01",
    title: "Guides to twelve famous corners",
    body: [
      "Every corner in Corner of the week has its own guide: where it is and why it is famous, how to drive it, what the rain changes, the usual mistakes, and the corner in numbers from Lapdle's physics, from the approach speed and braking distance to the slowest point.",
    ],
    links: [["Famous corners", "/corners"]],
  },
  {
    date: "2026-11-01",
    title: "Learn: eleven articles on the racing line",
    body: [
      "The Learn section started on 31 October with five articles and now has eleven, from what a racing line is and early against late apexes to trail braking, low downforce, driving in the wet and why Monaco is different. Each uses numbers from the game's own physics.",
      "The circuit guides were rewritten at the same time: each now takes a lap corner by corner, says where the time is, and covers the circuit's history as a venue.",
    ],
    links: [
      ["Learn the racing line", "/learn"],
      ["Circuit guides", "/circuits"],
    ],
  },
  {
    date: "2026-10-31",
    title: "Golden hour and a racing dash",
    body: ["Dry and low-downforce days in Make the corner are now driven in a low late-afternoon sun, with a smooth hazy sky. A dash with shift lights, the pedals, the speed and the gear sits on screen, and the picture is smoother on both phones and computers."],
  },
  {
    date: "2026-10-30",
    title: "Tomorrow's circuit on every finish card",
    body: ["Every finish card, the finished Daily Quali and the home page now name tomorrow's Daily Quali, circuit and conditions, so you know what's coming."],
  },
  {
    date: "2026-10-29",
    title: "Share your whole day",
    body: ["One share for the whole daily set: a line for each game with your result, then the link. It's offered on the home page, on every finish card and on the finished Daily Quali."],
  },
  {
    date: "2026-10-25",
    title: "Lapdle in Spanish",
    body: ["Lapdle now plays in Spanish at /es, in time for the Mexico City Grand Prix: the home page, every game with its how-to card, finish card and share text, the archive and the lap records. The guides and articles stay in English."],
    links: [["Lapdle en español", "/es"]],
  },
  {
    date: "2026-10-24",
    title: "The corner that cost you most",
    body: ["After each Daily Quali lap the result now leads with the corner where you lost the most time against the perfect line, and by how much, so the next lap has something to fix."],
  },
  {
    date: "2026-10-16",
    title: "Make the corner joins the daily set, on real ground",
    body: [
      "Make the corner is now one of the daily games, in Braking point's place; Braking point stays as an extra and the days you finished it still count for your streak.",
      "During a Grand Prix week the game runs that circuit's corners in turn. And every corner now stands on its real ground, from elevation data on a 20 m grid, so the road rises and falls as the real one does.",
    ],
  },
  {
    date: "2026-10-15",
    title: "Make the corner: feel the speed",
    body: ["The view widens with speed, nods under braking, leans into the corner and shakes over the kerbs. The road, grass and gravel are photographed surfaces, the trees are photographs of whole trees, the camera sits closer behind the car, and the engine is a V8."],
  },
  {
    date: "2026-10-14",
    title: "Make the corner: a famous corner in 3D",
    body: ["A new game: one famous corner a day in 3D, the same for everyone. Brake where you dare, carry the speed and power out, against the perfect time through that corner. The road is built from the circuit's real edges, with kerbs where the corner bites and gravel on the outside."],
    links: [["Play Make the corner", "/make-the-corner"]],
  },
  {
    date: "2026-10-14",
    title: "Line-up's second edition and a new menu",
    body: ["Line-up now mixes drivers, teams, title-winning cars, circuits and corners, one group of each colour from easy yellow to tricky purple. The menu on the home page opens every game in one list, with today's daily games first."],
    links: [["Play Line-up", "/line-up"]],
  },
  {
    date: "2026-10-06",
    title: "Lapdle launches",
    body: [
      "Day 1 of Lapdle: the Daily Quali on a real circuit every day, with a daily leaderboard, plus a set of daily games around it: Mystery circuit, Pit stop, Higher or lower, Braking point, Order the corners, Speed trap, Line-up, Aerial view and Lights out.",
      "Also live from the first day: a guide to each circuit, a quiz on each, the lap records, the archive of every past Daily Quali, and an app you can install from the browser.",
    ],
    links: [
      ["How to play", "/how-to-play"],
      ["About Lapdle", "/about"],
    ],
  },
];
