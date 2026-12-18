import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lunarOrbitAt, lunarPassages } from "../../src/components/dashboard/data.js";
import { computeTelemetryDisplay } from "../../src/components/telemetry/data.js";
import { parsePipeCsv } from "../../src/data/csvLoader.js";
import { parseOrbitData } from "../../src/data/orbitData.js";
import { parseTelemetryData } from "../../src/data/telemetryData.js";
import { a15Config } from "../../src/missions/15.config.js";
import { timeStrToSeconds as get } from "../../src/shell/clock.js";

const index = (name: string) =>
  parsePipeCsv(
    readFileSync(
      new URL(`../../public/15/indexes/${name}Data.csv`, import.meta.url),
      "utf8",
    ).trimEnd(),
  );
const rows = index("telemetry");
const telemetry = parseTelemetryData(rows, a15Config);
const orbits = parseOrbitData(index("orbit"));
const display = (time: string) =>
  computeTelemetryDisplay(telemetry, lunarPassages["15"] ?? [], get(time));

describe("Apollo 15 mission status", () => {
  it("keeps strictly ordered, sparse, five-field readings", () => {
    expect(a15Config.features?.telemetry).not.toBe(false);
    let previous = -Infinity;
    for (const [time, ...fields] of rows) {
      const seconds = get(time ?? "");
      expect(seconds).toBeGreaterThan(previous);
      previous = seconds;
      expect(fields).toHaveLength(4);
      expect(fields.some(Boolean)).toBe(true);
      for (const field of fields) if (field) expect(field).toMatch(/^\d+(?:\.\d+)?$/);
    }
  });

  it("switches reference bodies and never shows a gap at the handovers", () => {
    for (const [time, frame] of [
      ["063:55:19", "Earth"],
      ["063:55:20", "Moon"],
      ["238:14:53", "Moon"],
      ["238:14:54", "Earth"],
    ] as const) {
      const sample = display(time);
      expect(sample.frame).toBe(frame);
      expect(sample.velocityFps).toBeGreaterThan(0);
      expect(sample.distanceNm).toBeGreaterThan(0);
    }
  });

  it("uses announced GET, including a return call filed under hour two", () => {
    expect(display("005:16:00")).toMatchObject({ velocityFps: 13335, distanceNm: 20412 });
    expect(display("047:00:00").velocityFps).toBe(3600);
    expect(display("070:00:00")).toMatchObject({ velocityFps: 3764, distanceNm: 20582 });
    expect(display("233:26:00")).toMatchObject({ velocityFps: 3795, distanceNm: 23194 });
    expect(display("002:00:00").distanceNm).toBeLessThan(100);
  });

  it("keeps coast distance and speed moving in opposite directions", () => {
    for (const [start, end, direction] of [
      ["002:56:04", "063:55:19", 1],
      ["063:55:20", "078:31:47", -1],
      ["223:51:07", "238:14:53", 1],
      ["238:14:54", "294:58:55", -1],
    ] as const) {
      let previous = display(start);
      for (const entry of telemetry.entries) {
        if (entry.startSeconds <= get(start) || entry.startSeconds >= get(end)) continue;
        const current = display(entry.startTimeStr);
        const distance = Number(current.distanceNm) - Number(previous.distanceNm);
        const speed = Number(current.velocityFps) - Number(previous.velocityFps);
        expect(distance * direction, entry.startTimeStr).toBeGreaterThan(0);
        expect(speed * direction, entry.startTimeStr).toBeLessThan(0);
        previous = current;
      }
    }
  });

  it("counts Endeavour's revolutions until TEI, including the surface stay", () => {
    expect(orbits.entries).toHaveLength(75);
    expect(lunarOrbitAt(orbits, get("078:31:46"))).toBeNull();
    for (const [i, entry] of orbits.entries.slice(0, -1).entries()) {
      expect(lunarOrbitAt(orbits, entry.startSeconds)).toBe(String(i + 1));
      expect(lunarOrbitAt(orbits, entry.endSeconds - 1)).toBe(String(i + 1));
    }
    expect(lunarOrbitAt(orbits, get("104:42:29"))).toBe("14");
    expect(lunarOrbitAt(orbits, get("171:37:23"))).toBe("48");
    expect(lunarOrbitAt(orbits, get("223:48:45"))).toBe("74");
    expect(lunarOrbitAt(orbits, get("223:48:46"))).toBeNull();
    expect(display("223:51:07")).toMatchObject({ velocityFps: 8272.4, distanceNm: 71.8 });
  });

  it("holds at zero on the pad and after splashdown", () => {
    for (const t of ["-12:07:47", "000:00:00", "295:11:53", "296:00:00"]) {
      expect(display(t)).toMatchObject({ velocityFps: 0, distanceNm: 0 });
    }
  });
});
