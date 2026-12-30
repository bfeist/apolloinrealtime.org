import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parsePipeCsv } from "../../src/data/csvLoader.js";
import {
  parseCommentaryData,
  loadCommentaryData,
  findClosestCommentaryIndex,
} from "../../src/data/commentaryData";

describe("parseCommentaryData", () => {
  it("keeps Apollo 15 searchable with independent source and inline links", () => {
    const { entries } = parseCommentaryData(
      parsePipeCsv(readFileSync("public/15/indexes/commentaryData.csv", "utf8")),
    );
    expect(entries.filter((e) => e.source === "AFJ")).toHaveLength(6359);
    expect(entries.filter((e) => e.source === "ALSJ")).toHaveLength(6791);
    expect(entries.every((e) => e.sourceUrl && !e.text.includes("<a "))).toBe(true);
    expect(entries.flatMap((e) => e.parts ?? []).filter((part) => part.href)).toHaveLength(3370);
    expect(entries[0]?.seconds).toBe(-17);
    const plan = entries.find((e) => e.text === "Flight Plan page 3-1.");
    expect(plan?.sourceUrl).toContain("01launch_to_earth_orbit.html#0000000");
    expect(plan?.parts?.[0]?.href).toContain("/fplan/3-001.gif");
  });

  it("decodes text and only exposes web links from journal markup", () => {
    const text =
      'A &amp; B <a href="https://example.org/?x=1&amp;y=2#z">link</a> <a href="javascript:void(0)">bad</a> <a data-source href="https://example.org/">AFJ</a>';
    const entry = parseCommentaryData([["0000000", "AFJ", "", text]]).entries[0];
    expect(entry?.text).toMatch(/^A & B link/);
    expect(entry?.parts?.filter((part) => part.href)).toEqual([
      { text: "link", href: "https://example.org/?x=1&y=2#z" },
    ]);
  });

  it("parses 2-column A13 format", () => {
    const rows = [
      ["-013008", "The Boost Protective Cover shields..."],
      ["-012456", "They are likely checking..."],
    ];
    const data = parseCommentaryData(rows);
    expect(data.entries).toHaveLength(2);
    expect(data.entries[0]).toEqual({
      timeId: "-013008",
      timeStr: "-01:30:08",
      seconds: -5408,
      source: "",
      speaker: "",
      text: "The Boost Protective Cover shields...",
    });
  });

  it("parses 4-column A11/A17 format", () => {
    const rows = [
      ["-024044", "AFJ", "CDR", "The transcript begins..."],
      ["-022352", "ALSJ", "", "In fact, Fred Haise is..."],
    ];
    const data = parseCommentaryData(rows);
    expect(data.entries).toHaveLength(2);
    expect(data.entries[0]).toEqual({
      timeId: "-024044",
      timeStr: "-02:40:44",
      seconds: -9644,
      source: "AFJ",
      speaker: "CDR",
      text: "The transcript begins...",
    });
    expect(data.entries[1]?.source).toBe("ALSJ");
    expect(data.entries[1]?.speaker).toBe("");
  });

  it("skips rows with empty timeId", () => {
    const rows = [
      ["", "ALSJ", "", "Skipped commentary"],
      ["-022352", "ALSJ", "", "Kept"],
    ];
    const data = parseCommentaryData(rows);
    expect(data.entries).toHaveLength(1);
    expect(data.entries[0]?.timeId).toBe("-022352");
  });
});

describe("findClosestCommentaryIndex", () => {
  const data = parseCommentaryData([
    ["0010000", "ALSJ", "CDR", "First"],
    ["0020000", "ALSJ", "CDR", "Second"],
    ["0033000", "ALSJ", "CDR", "Third"],
  ]);

  it("returns -1 before the first entry", () => {
    expect(findClosestCommentaryIndex(data, 0)).toBe(-1);
  });

  it("returns closest entry index matching <= seconds", () => {
    expect(findClosestCommentaryIndex(data, 3600)).toBe(0); // 01:00:00
    expect(findClosestCommentaryIndex(data, 5000)).toBe(0); // Before second
    expect(findClosestCommentaryIndex(data, 7200)).toBe(1); // 02:00:00
    expect(findClosestCommentaryIndex(data, 9000)).toBe(1); // before third
    expect(findClosestCommentaryIndex(data, 12600)).toBe(2); // 03:30:00
    expect(findClosestCommentaryIndex(data, 999999)).toBe(2); // way past end
  });

  it("returns -1 on empty list", () => {
    expect(findClosestCommentaryIndex(parseCommentaryData([]), 3600)).toBe(-1);
  });
});

describe("loadCommentaryData", () => {
  it("fetches and parses data", async () => {
    const fetchFn = vi.fn((url: string) => {
      expect(url).toBe("/13/indexes/commentaryData.csv");
      return Promise.resolve(new Response("-013008|The Boost Protective Cover\n", { status: 200 }));
    });
    const data = await loadCommentaryData("/13/", {
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(data.entries).toHaveLength(1);
    expect(data.entries[0]?.text).toBe("The Boost Protective Cover");
  });
});
