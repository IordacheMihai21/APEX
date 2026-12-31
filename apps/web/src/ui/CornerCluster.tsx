import { forwardRef, useImperativeHandle, useState } from "react";
import { driveState } from "../game/drive";
import { HaloDial } from "./HaloDial";

export interface ClusterApi {
  /** speed (km/h) and the pedals (0..1), every frame */
  set(kmh: number, throttle: number, brake: number): void;
}

/** Make the corner's dash: the Daily Quali's dial. It keeps its own state, so that a frame redraws the dial and not the game. */
export const CornerCluster = forwardRef<ClusterApi, { kmh: number }>(function CornerCluster({ kmh }, ref) {
  const [d, setD] = useState({ kmh, throttle: 0, brake: 0 });
  useImperativeHandle(ref, () => ({ set: (v, throttle, brake) => setD({ kmh: Math.round(v), throttle, brake }) }), []);
  const { gear, leds, shift } = driveState(d.kmh);
  const moving = d.kmh > 0;
  return <HaloDial speed={d.kmh} gear={moving ? gear : "N"} leds={moving ? leds : 0} shift={moving && shift && d.throttle > 0} brake={d.brake} throttle={d.throttle} />;
});
