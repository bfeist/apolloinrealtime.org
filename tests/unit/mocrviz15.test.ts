import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MocrvizAudioController } from "../../src/components/mocrviz/audio.js";
import { channelsFor } from "../../src/components/mocrviz/channels.js";
import { consolesFor } from "../../src/components/mocrviz/consoles.js";
import { activityChunks } from "../../src/components/mocrviz/data.js";
import { audioUrl, waveformDataUrl } from "../../src/components/mocrviz/urls.js";
import { parsePipeCsv } from "../../src/data/csvLoader.js";
import { findTapeForGet, parseTapeRangesData } from "../../src/data/tapeRangesData.js";

const tapes = parseTapeRangesData(
  parsePipeCsv(readFileSync("public/15/MOCRviz/data/tape_ranges.csv", "utf8")),
);

describe("Apollo 15 Mission Control", () => {
  it("offers only mapped voice tracks, including support loops", () => {
    const catalog = channelsFor("15");
    const mapped = new Set([...tapes.hr1, ...tapes.hr2].map((range) => range.channel));
    expect(mapped.size).toBe(58);
    expect(mapped).toEqual(new Set(catalog?.available));
    expect(catalog?.all.find((channel) => channel.id === 12)?.label).toBe("COMM 1");
    const room = consolesFor("15");
    expect(room.every((seat) => mapped.has(seat.id))).toBe(true);
    expect(room.find((seat) => seat.label === "S")?.id).toBe(13);
    expect(room.find((seat) => seat.label === "I")?.id).toBe(53);
  });

  it("opens on a recorded CAPCOM headset and respects gaps on both recorders", () => {
    expect(channelsFor("15")?.defaultChannel).toBe(15);
    expect(findTapeForGet(tapes, 15, -60)).toMatchObject({
      tapeId: "T510073",
      startSeconds: -43665.029716,
    });
    expect(findTapeForGet(tapes, 7, 0)).toBeNull();
    expect(findTapeForGet(tapes, 8, 0)?.tapeId).toBe("T510073");
    expect(findTapeForGet(tapes, 50, 0)).toBeNull();
    expect(findTapeForGet(tapes, 50, 18000)?.tapeId).toBe("T510076");
  });

  it("matches the HR2 gaps described in About to the surviving reel boundaries", () => {
    for (const [start, end] of [
      [-43667, 16120],
      [584254, 643508],
    ] as const) {
      expect(
        tapes.hr2.some(
          (tape) => Math.round(tape.startSeconds) < end && Math.round(tape.endSeconds) > start,
        ),
      ).toBe(false);
      expect(tapes.hr2.some((tape) => Math.round(tape.startSeconds) === end)).toBe(true);
      if (start > 0)
        expect(tapes.hr2.some((tape) => Math.round(tape.endSeconds) === start)).toBe(true);
    }
  });

  it("switches to the reel with descent audio at the reviewed handover", () => {
    expect(findTapeForGet(tapes, 15, 367319.99)?.tapeId).toBe("T510087");
    expect(findTapeForGet(tapes, 15, 367320)?.tapeId).toBe("T510088");
    expect(findTapeForGet(tapes, 15, 376949)?.tapeId).toBe("T510088");
  });

  it("uses matching filename stems for web audio and BBC waveform data", () => {
    expect(audioUrl("/root", "15", "T510073", "HR1U", 15)).toBe(
      "/root/T510073/A15_T510073_CH15.mp3",
    );
    expect(waveformDataUrl("/root", "15", "T510076", "HR2L", 50)).toBe(
      "/root/T510076/audiowaveform_512/A15_T510076_CH20.dat",
    );
    expect(activityChunks("15", 0, 0)[0]?.filename).toBe("tape_activity_43000-43999.json");
    expect(activityChunks("15", 1069165, 0)[0]?.filename).toBe(
      "tape_activity_1112000-1112832.json",
    );
  });

  it("maps both playback and waveform GET through a break within one file", () => {
    const audio = {
      src: "",
      currentTime: 0,
      paused: true,
      duration: 50,
      removeAttribute: vi.fn(),
      load: vi.fn(),
      play: vi.fn(),
      pause: vi.fn(),
    };
    const controller = new MocrvizAudioController(
      {
        mission: "15",
        audioRoot: "/root",
        createAudio: () => audio,
        tapes: parseTapeRangesData([
          ["T1", "HR1U", "000:00:00", "000:00:10", "15", "0", "10", "0"],
          ["T1", "HR1U", "000:00:20", "000:01:00", "15", "20.25", "60.25", "10"],
        ]),
      },
      15,
    );
    controller.tick(5, false);
    expect(audio.currentTime).toBe(5);
    controller.tick(21, false);
    expect(audio.load).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(10.75);
    expect(controller.playbackGetSeconds()).toBe(21);
  });
});
