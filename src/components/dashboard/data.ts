import { findOrbitIndex } from "../../data/orbitData.js";
import { timeStrToSeconds } from "../../shell/clock.js";
import type { FrameOfReferenceRange } from "../telemetry/data.js";

export const lunarPassages: Partial<Record<MissionId, readonly FrameOfReferenceRange[]>> = {
  "13": [{ startSeconds: 270368, endSeconds: 309540, frame: "Moon" }],
  "15": [
    {
      startSeconds: timeStrToSeconds("063:55:20"),
      endSeconds: timeStrToSeconds("238:14:54"),
      frame: "Moon",
    },
  ],
};

export function lunarOrbitAt(data: OrbitData, seconds: number) {
  const orbit = data.entries[findOrbitIndex(data, seconds)];
  // The closing TEI row is a boundary, including at the exact second of ignition.
  return orbit && seconds < orbit.endSeconds ? orbit.orbitNumber : null;
}

/** Mission day is one-based; the dashboard clamps pre-launch GET to day one. */
export function missionDay(currentSeconds: number): number {
  return Math.floor(currentSeconds / 86400) + 1;
}
