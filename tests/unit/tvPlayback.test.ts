import { afterEach, expect, test, vi } from "vitest";
import { TvPlayback } from "../../src/components/surface/tvPlayback.js";
import type { VideoClip } from "../../src/data/videoClips.js";

const clip: VideoClip = {
  id: "eva2-genesis",
  title: "Station 7",
  start: 523903.641833,
  end: 524870.186924,
  duration: 966.545091,
  rate: 0.998401429,
  offset: 0,
  file: "eva2-genesis.mp4",
};

function decoder() {
  const video = {
    HAVE_METADATA: 1,
    HAVE_CURRENT_DATA: 2,
    HAVE_FUTURE_DATA: 3,
    readyState: 0,
    currentTime: 0,
    paused: true,
    playbackRate: 1,
    seeking: false,
    ended: false,
    error: null as object | null,
    pause: () => {
      video.paused = true;
    },
    play: vi.fn(() => {
      video.paused = false;
      return Promise.resolve();
    }),
    removeAttribute: vi.fn(),
    load: vi.fn(),
  };
  return video;
}

function setup() {
  const first = decoder();
  const second = decoder();
  const createElement = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
  vi.stubGlobal("document", { createElement });
  return { player: new TvPlayback("/A15/video"), first, second, createElement };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("paused scrubbing waits for the latest fractional seek and decoded picture", () => {
  const { player, first, createElement } = setup();
  const preview = (delta: number) => player.update(clip, clip.start + delta, false);
  expect(preview(470)).toBeNull();
  expect(first).toMatchObject({
    src: "/A15/video/eva2-genesis.mp4",
    muted: true,
    playsInline: true,
    crossOrigin: "anonymous",
  });
  first.readyState = 1;
  expect(preview(490)).toBeNull();
  expect(first.currentTime).toBeCloseTo(490 * clip.rate, 8);
  first.seeking = true;
  first.readyState = 4;
  expect(preview(510)).toBeNull();
  expect(first.currentTime).toBeCloseTo(490 * clip.rate, 8);
  first.seeking = false;
  expect(preview(530.125)).toBeNull();
  expect(first.currentTime).toBeCloseTo(530.125 * clip.rate, 8);
  first.readyState = 1;
  expect(preview(530.125)).toBeNull();
  first.readyState = 2;
  expect(preview(530.125)).toBe(first);
  expect(first.play).not.toHaveBeenCalled();
  expect(createElement).toHaveBeenCalledOnce();
});

test("plays through GET ticks, then pauses precisely for a preview and resumes on mission time", () => {
  const { player, first } = setup();
  const get = clip.start + 530;
  player.update(clip, get, true);
  first.readyState = 4;
  expect(player.update(clip, get, true)).toBeNull();
  expect(player.update(clip, get, true)).toBe(first);
  expect(first).toMatchObject({ playbackRate: clip.rate });
  first.currentTime += 0.08;
  expect(player.update(clip, get, true)).toBe(first);
  expect(first.play).toHaveBeenCalledOnce();
  expect(player.update(clip, get, false)).toBeNull();
  expect(first.paused).toBe(true);
  expect(first.currentTime).toBeCloseTo(530 * clip.rate, 8);
  expect(player.update(clip, get, false)).toBe(first);
  expect(player.update(clip, get - 15, true)).toBeNull();
  expect(first.currentTime).toBeCloseTo(515 * clip.rate, 8);
  expect(player.update(clip, get - 15, true)).toBe(first);
  expect(first.play).toHaveBeenCalledTimes(2);
});

test("camera time follows the presented frame and forgets it on seek", () => {
  const { player, first } = setup();
  let observe: VideoFrameRequestCallback | undefined;
  const cancel = vi.fn();
  Object.assign(first, {
    requestVideoFrameCallback(callback: VideoFrameRequestCallback) {
      observe = callback;
      return 7;
    },
    cancelVideoFrameCallback: cancel,
  });
  first.readyState = 4;
  player.update(clip, clip.start, true);
  first.currentTime = 0.09;
  observe?.(0, { mediaTime: 0.08 } as VideoFrameCallbackMetadata);
  expect(player.frameTime).toBe(0.08);
  player.update(clip, clip.start + 17, false);
  expect(player.frameTime).toBeCloseTo(17 * clip.rate, 8);
  player.dispose();
  expect(cancel).toHaveBeenCalledWith(7);
});

test("a buffered seek never exposes an old frame or restarts on each GET tick", () => {
  const { player, first } = setup();
  const play = (delta: number) => player.update(clip, clip.start + delta, true);
  play(0);
  first.readyState = 4;
  play(100);
  first.seeking = true;
  for (let i = 1; i <= 7; i++) expect(play(100 + i / 10)).toBeNull();
  first.seeking = false;
  expect(play(100.8)).toBeNull();
  expect(first.currentTime).toBeCloseTo(100 * clip.rate, 8);
  expect(play(101)).toBeNull();
  expect(first.currentTime).toBeCloseTo(101 * clip.rate, 8);
  expect(play(101)).toBe(first);
});

test("a delayed render keeps the decoded picture and corrects small drift without a seek", () => {
  const { player, first } = setup();
  const play = (delta: number) => player.update(clip, clip.start + delta, true);
  first.readyState = 4;
  expect(play(0)).toBe(first);
  first.currentTime = 0.74 * clip.rate;
  expect(play(1)).toBe(first);
  expect(first.currentTime).toBeCloseTo(0.74 * clip.rate, 8);
  expect(first.playbackRate).toBeGreaterThan(clip.rate);
  first.currentTime = 1.5 * clip.rate;
  expect(play(1.5)).toBe(first);
  expect(first.playbackRate).toBe(clip.rate);
});

test("cut boundaries release the old source and ignore late play failures", async () => {
  const { player, first, second } = setup();
  player.update(clip, clip.start, true);
  first.readyState = 4;
  first.play.mockRejectedValueOnce(new Error("Detached"));
  player.update(clip, clip.start, true);
  const next = {
    ...clip,
    id: "next",
    file: "next.mp4",
    offset: 0.5,
    start: clip.end,
    end: clip.end + 5,
  };
  expect(player.update(next, next.start, false)).toBeNull();
  expect(first.removeAttribute).toHaveBeenCalledWith("src");
  expect(first.load).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(player.error).toBe(false);
  second.readyState = 4;
  expect(player.update(next, next.start, false)).toBeNull();
  expect(second.currentTime).toBe(0.5);
  expect(player.update(next, next.start, false)).toBe(second);
  second.error = {};
  expect(player.update(next, next.start, false)).toBeNull();
  expect(player.error).toBe(true);
  expect(player.update(next, next.end, false)).toBeNull();
  player.dispose();
  expect(second.load).toHaveBeenCalledOnce();
  expect(player.error).toBe(false);
});
