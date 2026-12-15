import { describe, expect, it } from "vitest";
import {
  buildVideoCoverage,
  clipTime,
  parseVideoClips,
  type VideoClip,
} from "../../src/data/videoClips.js";
import { findVideoSegmentIndex } from "../../src/data/videoSegmentData.js";

const launch: VideoClip = {
  id: "launch-1",
  title: "Launch · Camera 1",
  start: -26.003478,
  end: 40.326981,
  duration: 66.330459,
  rate: 0.9980331962,
  offset: 0,
  file: "launch-1.mp4",
};

function clip(id: string, start: number, end: number): VideoClip {
  return { ...launch, id, start, end, duration: end - start, file: `${id}.mp4` };
}

const manifest = { version: 1, baseUrl: "./", muted: true, clips: [launch] };

describe("mission video manifest", () => {
  it("prioritizes real footage and preserves manifest order for equal starts", () => {
    const simulation = { ...clip("studio", -80, 10), simulation: true };
    const a = clip("a", -1.1, 4);
    const b = clip("b", -1.1, 5);
    const clips = [simulation, b, launch, a];
    expect(parseVideoClips({ ...manifest, clips })).toEqual([launch, b, a, simulation]);
    expect(clips[0]).toBe(simulation);
  });

  it("accepts only the mission-relative schema and unique camera IDs", () => {
    expect(() => parseVideoClips({ ...manifest, version: 2 })).toThrow();
    expect(() => parseVideoClips({ ...manifest, baseUrl: "../" })).toThrow();
    expect(() => parseVideoClips({ ...manifest, clips: [launch, launch] })).toThrow();
  });

  it.each([
    { file: "../A15/launch-1.mp4" },
    { title: "" },
    { rate: 0 },
    { offset: -1 },
    { start: NaN },
    { end: launch.start },
    { duration: Infinity },
    { simulation: "false" },
  ])("rejects malformed clip data %o", (invalid) => {
    expect(() => parseVideoClips({ ...manifest, clips: [{ ...launch, ...invalid }] })).toThrow();
  });

  it("keeps fractional countdown GET, rate correction and file offsets", () => {
    const [camera] = parseVideoClips(manifest);
    if (!camera) throw new Error("Missing launch camera");
    expect(clipTime(camera, camera.start)).toBe(0);
    expect(clipTime(camera, -0.125)).toBeCloseTo((26.003478 - 0.125) * 0.9980331962, 10);
    expect(clipTime({ ...camera, offset: 1.375 }, 0)).toBeCloseTo(
      1.375 + 26.003478 * 0.9980331962,
      10,
    );
  });
});

describe("video coverage", () => {
  it("merges adjacent cuts and nested overlaps, preserving gaps and individual camera placements", () => {
    const clips = [
      clip("a", -1.25, 8),
      clip("b", 0, 3),
      clip("c", 0, 4),
      clip("d", 4, 5),
      clip("e", 8, 10),
      clip("f", 10.001, 20),
      clip("g", 10.001, 20),
    ];
    const coverage = buildVideoCoverage(clips);
    expect(coverage.union).toEqual([
      { start: -1.25, end: 10 },
      { start: 10.001, end: 20 },
    ]);
    expect(coverage.segments.map((s) => [s.startSeconds, s.endSeconds])).toEqual(
      clips.map((c) => [c.start, c.end]),
    );
    expect(coverage.layered).toBe(true);
    expect(findVideoSegmentIndex(coverage, -1.25)).toBe(0);
    expect(findVideoSegmentIndex(coverage, 0)).toBe(2);
    expect(findVideoSegmentIndex(coverage, 10)).toBe(-1);
    expect(findVideoSegmentIndex(coverage, 20)).toBe(-1);
  });

  it("handles an empty selection", () => {
    expect(buildVideoCoverage([]).union).toEqual([]);
  });
});
