import {
  MagnifyingGlass,
  ArrowBendUpRight,
  Camera,
  Eyedropper,
  Check as PhCheck,
  Lock as PhLock,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  ArrowLineLeft,
  ArrowLineRight,
  ArrowsDownUp,
  CaretDown,
  CaretLeft,
  CaretRight,
  CloudRain,
  Coins as PhCoins,
  CornersOut,
  FlagCheckered,
  type Icon,
  List,
  MapTrifold,
  Palette,
  Pause as PhPause,
  Play as PhPlay,
  Question,
  Minus as PhMinus,
  Plus as PhPlus,
  ShareNetwork,
  Path,
  SpeakerHigh,
  VideoCamera,
  SpeakerSlash,
  SteeringWheel,
  Wind,
  Sword,
  Wrench,
  UserCircle,
  X as PhX,
} from "@phosphor-icons/react";

/** The control icons: Phosphor, bold weight throughout so every control shares one stroke. */
type IconProps = { className?: string };

const make = (I: Icon) => {
  const C = ({ className = "h-[18px] w-[18px]" }: IconProps) => <I weight="bold" className={className} aria-hidden="true" />;
  return C;
};

export const ChevronLeft = make(CaretLeft);
export const ChevronRight = make(CaretRight);
export const ChevronDown = make(CaretDown);
export const Pause = make(PhPause);
export const PlayMark = make(PhPlay);
export const Plus = make(PhPlus);
export const Minus = make(PhMinus);
export const NudgeLeft = make(ArrowLineLeft);
export const NudgeRight = make(ArrowLineRight);
export const Frame = make(CornersOut);
export const WholeTrack = make(MapTrifold);
export const Share = make(ShareNetwork);
export const Undo = make(ArrowCounterClockwise);
export const ColourBlind = make(Palette);
export const Up = make(ArrowUp);
export const Down = make(ArrowDown);
export const Chequered = make(FlagCheckered);
export const MenuIcon = make(List);
export const Close = make(PhX);
export const Person = make(UserCircle);
export const Photo = make(Camera);
export const OwnColour = make(Eyedropper);
export const Locked = make(PhLock);
export const Check = make(PhCheck);
export const CoinMark = make(PhCoins);
export const Rain = make(CloudRain);
export const SoundOn = make(SpeakerHigh);
export const SoundOff = make(SpeakerSlash);
export const Broadcast = make(VideoCamera);
export const LineMark = make(Path);
export const LowDownforce = make(Wind);
export const Swords = make(Sword);

/** One mark per daily game, for the Today bar before the game is played. */
export const GameMarks = {
  quali: make(SteeringWheel),
  mystery: make(Question),
  "pit-stop": make(Wrench),
  "higher-lower": make(ArrowsDownUp),
  "make-the-corner": make(ArrowBendUpRight),
  "speed-detective": make(MagnifyingGlass),
} as const;
