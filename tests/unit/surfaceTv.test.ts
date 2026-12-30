import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tvAt, pointing, type TvSession } from "../../src/components/surface/tv.js";
import type { VideoClip } from "../../src/data/videoClips.js";

const sessions = JSON.parse(
  readFileSync("public/15/indexes/surfaceTv.json", "utf8"),
) as TvSession[];
const genesis: VideoClip = {
  id: "eva2-genesis",
  title: "Genesis Rock",
  start: 523903.641833,
  end: 524870.186924,
  offset: 0,
  duration: 966.545091,
  rate: 965 / 966.545091,
  file: "eva2-genesis.mp4",
};

describe("surface television", () => {
  it("selects only the actual transmission and resets at a different site", () => {
    const time = 524434;
    const { session, previous, next, clip, shot } = tvAt(
      sessions,
      [{ ...genesis, id: "bbc", simulation: true }, genesis],
      time,
    );
    expect(clip).toBe(genesis);
    expect(session?.name).toBe("Station 7");
    expect(previous?.name).toBe("Station 6");
    expect(next?.name).toBe("Station 8");
    if (!shot || !session) throw Error("Missing TV");
    const pose = pointing(shot, time, genesis.rate);
    expect(pose?.az).toBeGreaterThan(33);
    expect(pose?.az).toBeLessThan(36);
    expect(pose?.ridge).toBe(true);
    expect(pointing(shot, genesis.start + 565 / genesis.rate, genesis.rate)).toBeUndefined();
    expect(tvAt(sessions, [genesis], genesis.end).shot).toBeUndefined();
    expect(tvAt(sessions, [genesis], session.end).session).toBeUndefined();
  });
  it("announces each projectable run once, including a return after loss in the same clip", () => {
    const at = (time: number) => tvAt(sessions, [genesis], time).runStart;
    const first = at(524425);
    expect(first).toBeDefined();
    expect(at(524461)).toBe(first);
    expect(at(524464)).toBeUndefined();
    expect(at(524482)).toBeUndefined();
    expect(at(524483)).toBeGreaterThan(first ?? Infinity);
    expect(tvAt(sessions, [], 524483).runStart).toBeUndefined();
    expect(tvAt(sessions, [{ ...genesis, simulation: true }], 524483).runStart).toBeUndefined();
  });
  it("never projects moving or uncertain sources and accounts for all staged clips", () => {
    expect(new Set(sessions.flatMap((s) => s.shots.map((c) => c.id))).size).toBe(122);
    for (const [i, s] of sessions.entries()) {
      expect(s.start).toBeGreaterThanOrEqual(sessions[i - 1]?.end ?? 0);
      for (const shot of s.shots) {
        if (s.moving) expect(shot.runs).toEqual([]);
        for (const run of shot.runs) {
          expect(run.start).toBeGreaterThanOrEqual(shot.start);
          expect(run.start).toBeLessThan(shot.end);
          expect(run.poses.every((p) => p.every(Number.isFinite) && p[3] > 0)).toBe(true);
        }
      }
    }
  });
  it("takes the short turn through north and stops at unsupported samples", () => {
    const shot: TvSession["shots"][number] = {
      id: "test",
      start: 10,
      end: 20,
      runs: [
        {
          start: 10,
          poses: [
            [359, 0, 0, 900, 1],
            [1, 2, 4, 1000, 2],
          ],
        },
      ],
    };
    expect(pointing(shot, 10.125, 1)).toEqual({
      az: 360,
      pitch: 1,
      roll: 2,
      focal: 950,
      ridge: true,
    });
    expect(pointing(shot, 10.5, 1)).toBeUndefined();
    expect(pointing(shot, 9.9, 1)).toBeUndefined();
  });
});
