import { expect, test, vi } from "vitest";
import { attachClip } from "../../src/components/video/clipPlayback.js";
import { useMissionStore } from "../../src/store/missionStore.js";
import { a15Config } from "../../src/missions/15.config.js";

const clip = {
  id: "a",
  title: "Camera A",
  start: -25.5,
  end: 3600,
  duration: 3625.5,
  offset: 1.75,
  rate: 0.9980331962,
  file: "a.mp4",
};

function camera() {
  useMissionStore.getState().initialize(a15Config, "?t=000:00:00");
  const media = {
    HAVE_FUTURE_DATA: 3,
    readyState: 1,
    paused: true,
    seeking: false,
    ended: false,
    playbackRate: 1,
    currentTime: 0,
    play: vi.fn(() => {
      media.paused = false;
      return Promise.resolve();
    }),
    pause: () => {
      media.paused = true;
    },
    removeAttribute: vi.fn(),
    load: vi.fn(),
    onloadedmetadata: null as null | (() => void),
    onerror: null as null | (() => void),
  };
  const status = vi.fn();
  const release = attachClip(media as unknown as HTMLVideoElement, clip, clip.file, status);
  return { media, status, release };
}

test("metadata and superseding seeks use the latest fractional GET, including while paused", () => {
  const { media, release } = camera();
  const { seek } = useMissionStore.getState();
  seek(-22.123);
  media.onloadedmetadata?.();
  expect(media.currentTime).toBeCloseTo(clip.offset + 3.377 * clip.rate, 9);
  expect(media.playbackRate).toBe(clip.rate);
  media.seeking = true;
  seek(3599.123);
  expect(media.currentTime).toBeCloseTo(clip.offset + 3624.623 * clip.rate, 9);
  expect(media.play).not.toHaveBeenCalled();
  release();
  expect(media.removeAttribute).toHaveBeenCalledWith("src");
  expect(media.load).toHaveBeenCalledOnce();
});

test("buffering, drift and errors affect only this camera", () => {
  const { media, status, release } = camera();
  media.onloadedmetadata?.();
  const start = media.currentTime;
  useMissionStore.setState({ playing: true, seconds: 0 });
  useMissionStore.setState({ seconds: 10 });
  expect(media.currentTime).toBe(start);
  media.readyState = 4;
  useMissionStore.setState({ seconds: 10.1 });
  expect(media.currentTime).toBeCloseTo(clip.offset + 35.6 * clip.rate, 9);
  const corrected = media.currentTime;
  useMissionStore.setState({ seconds: 10.4 });
  expect(media.currentTime).toBe(corrected);
  media.onerror?.();
  expect(status).toHaveBeenLastCalledWith("error");
  useMissionStore.setState({ seconds: 14 });
  expect(media.play).toHaveBeenCalledOnce();
  expect(useMissionStore.getState()).toMatchObject({ playing: true, seconds: 14 });
  release();
});
