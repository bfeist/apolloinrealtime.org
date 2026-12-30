import { afterEach, expect, test, vi } from "vitest";
import { ProgrammePlayer } from "../../src/components/audio/player.js";

const row = { start: 100, end: 500, offset: 10, file: "tape.mp3" };

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  vi.stubGlobal("window", { clearTimeout });
  const seeks: number[] = [];
  let position = 0;
  const audio = {
    dataset: {},
    readyState: 4,
    HAVE_FUTURE_DATA: 3,
    duration: 500,
    paused: true,
    seeking: false,
    get currentTime() {
      return position;
    },
    set currentTime(value: number) {
      seeks.push(value);
      position = value;
    },
    getAttribute: () => null,
    pause() {
      this.paused = true;
    },
    play() {
      this.paused = false;
      return Promise.resolve();
    },
  };
  const spare = { pause: vi.fn(), removeAttribute: vi.fn(), hasAttribute: () => false };
  const player = new ProgrammePlayer(
    audio as unknown as HTMLAudioElement,
    spare as unknown as HTMLAudioElement,
    "/media",
    vi.fn(),
    vi.fn(),
  );
  const state = { seconds: row.start, playing: true, muted: false, seekRevision: 0 };
  function tick(elapsed: number, lag = 0) {
    state.seconds = row.start + elapsed;
    position = row.offset + elapsed - lag;
    player.sync(state, row, null, false);
  }
  tick(0);
  return { audio, seeks, state, tick };
}

test("delayed audio startup does not trigger repeated seeks", () => {
  const { audio, seeks, tick } = setup();
  for (let ms = 100; ms <= 10500; ms += 100) {
    audio.seeking = ms < 320;
    tick(ms / 1000, Math.min(ms, 320) / 1000);
  }
  tick(11, 0.75);
  tick(13, 0.75);
  expect(seeks).toEqual([10]);
});

test("only sustained drift is corrected, at most once every five seconds", () => {
  const { seeks, tick } = setup();
  tick(1, 0.8);
  tick(1.9, 0.8);
  tick(2, 0);
  tick(3, 0.8);
  tick(3.9, 0.8);
  expect(seeks).toEqual([10]);
  tick(4, 0.8);
  tick(5, -1);
  tick(8.9, -1);
  expect(seeks).toEqual([10, 14]);
  tick(9, -1);
  expect(seeks).toEqual([10, 14, 19]);
});

test("buffering and pending seeks interrupt the drift timer", () => {
  const { audio, seeks, tick } = setup();
  tick(1, 2);
  audio.readyState = 2;
  tick(3, 2);
  audio.readyState = 4;
  tick(4, 2);
  audio.seeking = true;
  tick(6, 2);
  audio.seeking = false;
  tick(7, 2);
  tick(7.9, 2);
  expect(seeks).toEqual([10]);
  tick(8, 2);
  expect(seeks).toEqual([10, 18]);
});

test("explicit seeks bypass the cooldown even when paused or buffering", () => {
  const { audio, state, seeks, tick } = setup();
  tick(1, 1);
  tick(2, 1);
  state.seekRevision++;
  tick(2.5);
  state.playing = false;
  audio.readyState = 1;
  state.seekRevision++;
  tick(0.25);
  expect(seeks).toEqual([10, 12, 12.5, 10.25]);
  expect(audio.paused).toBe(true);
});
