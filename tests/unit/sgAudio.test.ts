import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { a15Config } from "../../src/missions/15.config.js";
import {
  findActiveSegment,
  parseSchedule,
  type Segment,
} from "../../src/components/audio/schedule.js";
import { useMissionStore } from "../../src/store/missionStore.js";

const row: Segment = {
  start: -10,
  end: 5,
  kind: "sg",
  file: "SG_audio/test.mp3",
  timing: "irig",
  offset: 4,
};
const manifest = {
  version: 1,
  getZeroUtc: a15Config.launchDate,
  start: -a15Config.countdownSeconds,
  end: a15Config.missionDurationSeconds,
  segments: [row],
};

test("negative GET, gaps and exclusive ends", () => {
  const rows = parseSchedule(
    { ...manifest, segments: [row, { ...row, start: 6, end: 8 }] },
    a15Config,
  );
  expect(findActiveSegment(rows, -11)).toBeNull();
  expect(findActiveSegment(rows, -10)).toBe(row);
  expect(findActiveSegment(rows, 4.999)).toBe(row);
  expect(findActiveSegment(rows, 5)).toBeNull();
  expect(findActiveSegment(rows, 6)).toBe(rows[1]);
  expect(findActiveSegment(rows, 8)).toBeNull();
});
test("reject malformed edits, overlaps and unsafe paths", () => {
  for (const change of [
    { version: 2 },
    { getZeroUtc: "" },
    { segments: [row, row] },
    ...[
      { end: -10 },
      { offset: NaN },
      { file: "SG_audio/../test.mp3" },
      { kind: "capcom" },
      { kind: "other" },
    ].map((fields) => ({ segments: [{ ...row, ...fields }] })),
  ])
    expect(() => parseSchedule({ ...manifest, ...change }, a15Config)).toThrow();
});

test("listening intent is independent of the visible panel and highlighted console", () => {
  const state = useMissionStore.getState;
  state().initialize(a15Config, "");
  expect(state()).toMatchObject({ rightTab: "photo", selectedChannel: 15, listening: "programme" });
  state().selectChannel(15);
  state().setRightTab("photo");
  expect(state().listening).toBe("channel");
  state().listenToProgramme();
  expect(state().selectedChannel).toBe(15);
  state().initialize(a15Config, "?ch=15");
  expect(state()).toMatchObject({ rightTab: "mocr", listening: "channel" });
  state().initialize(a15Config, "?ch=999");
  expect(state()).toMatchObject({ rightTab: "photo", listening: "programme" });
});

const edit = "public/15/indexes/sgAudio.json";
test("live Falcon audio continues across the former reel 561 replay cut", () => {
  const rows = parseSchedule(JSON.parse(readFileSync(edit, "utf8")), a15Config);
  const before = findActiveSegment(rows, 387069.049);
  const after = findActiveSegment(rows, 387069.05);
  expect(before?.file).toBe("SG_audio/A15_SG_626-TR3.mp3");
  expect(after).toBe(before);
});

test("the prepared edit jumps within reel 574 at fractional GET", () => {
  const rows = parseSchedule(JSON.parse(readFileSync(edit, "utf8")), a15Config);
  const before = findActiveSegment(rows, 538847.899);
  const after = findActiveSegment(rows, 538847.9);
  expect(before?.file).toBe("SG_audio/A15_SG_574-AAA.mp3");
  expect(before?.file).toBe(after?.file);
  expect(before).not.toBe(after);
  expect(after).toMatchObject({ offset: 1291.375, kind: "sg", start: 538847.9 });
});
