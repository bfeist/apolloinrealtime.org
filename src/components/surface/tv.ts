import type { VideoClip } from "../../data/videoClips.js";
import type { Location } from "./tracks.js";

type Sample = [number, number, number, number, 1 | 2];
interface Run {
  // GET at first sample, then four samples per file second
  start: number;
  poses: Sample[];
}
interface Shot {
  id: string;
  start: number;
  end: number;
  runs: Run[];
}
export type TvSession = ((Location & { moving?: false; height?: number }) | { moving: true }) & {
  name: string;
  start: number;
  end: number;
  shots: Shot[];
};

export async function loadTv(signal: AbortSignal) {
  const response = await fetch("/15/indexes/surfaceTv.json", { signal });
  if (!response.ok) throw new Error("Surface TV index unavailable");
  const sessions = (await response.json()) as TvSession[];
  if (
    !Array.isArray(sessions) ||
    !sessions.length ||
    sessions.some(
      (s, i) =>
        ![s.start, s.end].every(Number.isFinite) ||
        (!s.moving && ![s.x, s.z, s.height ?? 1.6].every(Number.isFinite)) ||
        (s.moving === true && s.shots.some((c) => c.runs.length > 0)) ||
        !s.name ||
        s.start >= s.end ||
        (i > 0 && (sessions[i - 1]?.end ?? 0) > s.start) ||
        !s.shots.length ||
        s.shots.some(
          (c) =>
            !c.id ||
            !(s.start <= c.start && c.start < c.end && c.end <= s.end) ||
            c.runs.some(
              (r) =>
                !(c.start <= r.start && r.start < c.end) ||
                !r.poses.length ||
                r.poses.some(
                  (p) =>
                    (p as number[]).length !== 5 ||
                    !p.every(Number.isFinite) ||
                    p[3] <= 0 ||
                    ![1, 2].includes(p[4]),
                ),
            ),
        ),
    )
  )
    throw new Error("Invalid surface TV positions");
  return sessions;
}

export function tvAt(sessions: readonly TvSession[], clips: readonly VideoClip[], get: number) {
  const index = sessions.findIndex((s) => s.end > get);
  const upcoming = sessions[index];
  const session = upcoming && upcoming.start <= get ? upcoming : undefined;
  const shot = session?.shots.find((c) => c.start <= get && get < c.end);
  const clip =
    shot && clips.find((c) => c.id === shot.id && !c.simulation && c.start <= get && get < c.end);
  const previous = sessions
    .slice(0, index < 0 ? sessions.length : index)
    .reverse()
    .find((s) => !s.moving);
  const next =
    index < 0 ? undefined : sessions.slice(index + (session ? 1 : 0)).find((s) => !s.moving);
  const jump = sessions
    .slice(Math.max(0, index))
    .flatMap((s) => s.shots)
    .flatMap((c) => c.runs)
    .find((r) => r.start > get && r.poses.length >= 16)?.start;
  const runStart = shot && clip ? runAt(shot, get, clip.rate)?.start : undefined;
  return { time: get, session, shot, clip, previous, next, jump, runStart };
}

// The notification and the renderer must agree at fractional run boundaries.
function runAt(shot: Shot, get: number, rate: number) {
  if (get < shot.start || get >= shot.end) return;
  return shot.runs.find((r) => r.start <= get && (get - r.start) * rate * 4 < r.poses.length);
}

export function pointing(shot: Shot, get: number, rate: number) {
  const run = runAt(shot, get, rate);
  if (!run) return;
  const position = (get - run.start) * rate * 4;
  const i = Math.floor(position);
  const a = run.poses[i];
  if (!a) return;
  const b = run.poses[i + 1] ?? a;
  const mix = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * (position - i);
  return {
    az: a[0] + (((((b[0] - a[0]) % 360) + 540) % 360) - 180) * (position - i),
    pitch: mix(1),
    roll: mix(2),
    focal: mix(3),
    ridge: a[4] === 1,
  };
}

export type TvMoment = Pick<ReturnType<typeof tvAt>, "time" | "session" | "shot" | "clip">;

export interface TvDisplay {
  playback: TvMoment;
  preview: TvMoment | undefined;
  playing: boolean;
  trail: boolean;
  follow: boolean;
  status: (label: string) => void;
  explore: () => void;
}
