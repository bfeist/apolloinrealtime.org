import { timeStrToSeconds } from "../../shell/clock.js";

export interface Location {
  x: number;
  z: number;
}
export interface Fix extends Location {
  get: number;
  visible: boolean;
  station?: string;
}
export interface Tracks {
  CDR: Fix[];
  LMP: Fix[];
  Rover: Fix[];
}
export type Actor = keyof Tracks;
export type FollowTarget = Actor | "LM";
export interface CrewRecord {
  eva: number;
  person: "Armstrong" | "Aldrin" | "Scott" | "Irwin";
  get: number;
  lonLat: [number, number];
  visible: boolean;
  station: string;
}
export interface RoverRecord {
  eva: number;
  points: [number, number, number, boolean][];
}
export interface Projection {
  originLonLat: [number, number];
  metresPerDegreeXZ: [number, number];
}

// The first LROC points include time spent inside LM. Start showing
// individual walkers at their descent calls in the AiRT transcript.
const descents = [
  { eva: 1, CDR: "119:55:49", LMP: "120:03:04" },
  { eva: 2, CDR: "142:27:19", LMP: null },
  { eva: 3, CDR: "163:32:19", LMP: "163:34:10" },
];

export function buildTracks(map: Projection, crew: CrewRecord[], rover: RoverRecord[] | null) {
  const [lon, lat] = map.originLonLat;
  const [east, south] = map.metresPerDegreeXZ;
  const result = new Map<number, Tracks>();
  const walks = rover ? descents : [{ eva: 1, CDR: "109:22:50", LMP: "109:40:27" }];
  const commander = rover ? "Scott" : "Armstrong";
  const pilot = rover ? "Irwin" : "Aldrin";
  for (const walk of walks) {
    const points = rover?.find((r) => r.eva === walk.eva)?.points;
    if (rover && !points?.length) throw new Error("Missing rover track");
    const tracks: Tracks = {
      CDR: [],
      LMP: [],
      Rover: (points ?? []).map(([get, x, z, visible]) => ({ get, x, z, visible })),
    };
    for (const row of crew) {
      if (row.eva !== walk.eva) continue;
      const role = row.person === commander ? "CDR" : row.person === pilot ? "LMP" : null;
      if (!role) throw new Error("Unexpected crew member");
      const start = walk[role];
      if (!start) continue;
      const [longitude, latitude] = row.lonLat;
      tracks[role].push({
        x: (longitude - lon) * east,
        z: (latitude - lat) * south,
        get: row.get,
        visible: row.visible,
        station: row.station,
      });
    }
    for (const person of ["CDR", "LMP"] as const) {
      const start = walk[person];
      if (!start) continue;
      const path = tracks[person];
      const first = timeStrToSeconds(start);
      const atDescent = position(path, first);
      tracks[person] = path.filter((p) => p.get > first);
      if (atDescent) tracks[person].unshift(atDescent);
      if (!tracks[person].length) throw new Error("Missing crew track");
    }
    for (const fixes of [tracks.CDR, tracks.LMP, tracks.Rover]) {
      if (
        fixes.some(
          (p, i) =>
            ![p.x, p.z, p.get].every(Number.isFinite) || (fixes[i - 1]?.get ?? -Infinity) > p.get,
        )
      )
        throw new Error("Invalid traverse data");
    }
    result.set(walk.eva, tracks);
  }
  return result;
}

export function position(path: Fix[], get: number, parked = false): Fix | undefined {
  let lo = 0,
    hi = path.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const fix = path[mid];
    if (fix && fix.get <= get) lo = mid + 1;
    else hi = mid;
  }
  const a = path[lo - 1],
    b = path[lo];
  if (!a?.visible || (!b && !parked && get > a.get)) return;
  if (!b?.visible) return a;
  const t = (get - a.get) / (b.get - a.get);
  return { ...a, get, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

export const lander = { x: 0, z: 0 };

export function frameAt(tracks: Tracks, get: number, selected: FollowTarget | null = null) {
  const CDR = position(tracks.CDR, get);
  const LMP = position(tracks.LMP, get);
  const Rover = position(tracks.Rover, get, true);
  const markers = { CDR, LMP, Rover, LM: lander };
  // A walker can disappear while riding. Keep the selection for the next stop.
  const target: FollowTarget =
    selected && markers[selected]
      ? selected
      : Rover
        ? "Rover"
        : !tracks.Rover.length && CDR
          ? "CDR"
          : "LM";
  return {
    get,
    tracks,
    markers,
    target,
    center: markers[target] ?? lander,
    station: CDR?.station ?? LMP?.station,
  };
}
export type Frame = ReturnType<typeof frameAt>;
