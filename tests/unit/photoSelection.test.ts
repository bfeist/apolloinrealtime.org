import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePipeCsv } from "../../src/data/csvLoader.js";
import { findClosestPhotoIndex, parsePhotoData } from "../../src/data/photoData.js";
import { a13Config } from "../../src/missions/13.config.js";
import { a11Config } from "../../src/missions/11.config.js";
import { a15Config } from "../../src/missions/15.config.js";
import { photoResolverFor } from "../../src/components/photo/model.js";
import { useMissionStore } from "../../src/store/missionStore.js";

describe("explicit photo selection", () => {
  it("resolves the Apollo 11 recovery gallery through the mission media host", () => {
    const rows = parsePipeCsv(readFileSync("public/11/indexes/photoData.csv", "utf8"));
    const resolve = photoResolverFor(a11Config);
    const recovery = parsePhotoData(rows).entries.filter((entry) => entry.supportingFilename);
    expect(recovery.length).toBeGreaterThan(0);
    for (const entry of recovery) {
      const image = new URL(new URL(entry.supportingFilename).pathname, a11Config.mediaRoot).href;
      expect(resolve(entry)).toEqual({ thumb: image, full: image, highRes: image });
    }
  });

  it("interleaves Apollo 15 originals and flight scans in playback order", () => {
    const rows = parsePipeCsv(readFileSync("public/15/indexes/photoData.csv", "utf8"));
    const data = parsePhotoData(rows);
    const resolve = photoResolverFor(a15Config);
    let previous = -a15Config.countdownSeconds;
    expect(data.entries[0]).toMatchObject({ seconds: previous, photoId: "S71-37963" });
    expect(data.entries[1]).toMatchObject({ timeId: "-045900", photoId: "71-H-1180" });
    expect(findClosestPhotoIndex(data, previous)).toBe(0);
    const breakfast = -(4 * 3600 + 59 * 60);
    expect(findClosestPhotoIndex(data, breakfast - 1)).toBe(0);
    expect(findClosestPhotoIndex(data, breakfast)).toBe(1);
    expect(data.entries.some((entry) => entry.photoId === "MR-14-52")).toBe(false);
    for (const entry of data.entries) {
      expect(entry.seconds).toBeGreaterThanOrEqual(previous);
      expect(entry.seconds).toBeLessThanOrEqual(a15Config.missionDurationSeconds);
      previous = entry.seconds;
      const root = a15Config.mediaRoot + "/images";
      if (entry.supportingFilename) {
        expect(entry.filename).toBe("");
        const url = root + "/supporting/" + entry.supportingFilename;
        expect(resolve(entry)).toEqual({ thumb: url, full: url, highRes: url });
      } else {
        expect(resolve(entry).highRes).toBe(root + "/flight/4175/" + entry.photoId + ".jpg");
      }
    }
  });

  it.each(["11", "13", "15", "17"])(
    "resolves every photo sharing a GET on Apollo %s",
    (mission) => {
      const rows = parsePipeCsv(readFileSync(`public/${mission}/indexes/photoData.csv`, "utf8"));
      const data = parsePhotoData(rows);
      const pairs = data.entries.filter(
        (entry, index) => data.byTimeId.get(entry.timeId) !== index,
      );
      expect(pairs.length).toBeGreaterThan(0);
      for (const entry of pairs) {
        const last = data.byTimeId.get(entry.timeId);
        expect(findClosestPhotoIndex(data, entry.seconds)).toBe(last);
        const selected = findClosestPhotoIndex(data, entry.seconds + 0.5, entry);
        expect(data.entries[selected]).toBe(entry);
      }
    },
  );

  it("releases a tie at the next interval, on another seek, or when rejoining realtime", () => {
    const data = parsePhotoData([
      ["0000000", "first"],
      ["0000000", "second"],
      ["0000008", "next"],
    ]);
    const state = useMissionStore.getState;
    state().initialize(a13Config, "");
    state().seek(0, "first");
    expect(findClosestPhotoIndex(data, 7.99, state().photoSeek)).toBe(0);
    expect(findClosestPhotoIndex(data, 8, state().photoSeek)).toBe(2);
    state().seek(0);
    expect(findClosestPhotoIndex(data, 0, state().photoSeek)).toBe(1);
    state().seek(0, "first");
    state().syncRealtime();
    expect(state().photoSeek).toBeNull();
    state().seek(0, "first");
    state().initialize(a13Config, "");
    expect(state().photoSeek).toBeNull();
  });
});
