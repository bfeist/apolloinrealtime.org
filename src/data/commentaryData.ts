/**
 * Commentary data loader + indexer.
 *
 * Typed reference module for `indexes/commentaryData.csv`.
 *
 * Legacy origin: the adjacent mission webroots' `ajax.js` `processCommentaryData()`.
 * In A13, `commentaryData.csv` has a two-column schema (`timeId|text`).
 * In A11, A15 and A17, it has a four-column schema (`timeId|source|speaker|text`).
 * This loader normalizes both structures into a consistent typed entry.
 *
 * CSV schema variants:
 * 1. (A13): `timeId|text`
 * 2. (A11, A15, A17): `timeId|source|speaker|text`
 *
 * Rows are skipped if `timeId` is empty or missing.
 */

import { loadCsv } from "./csvLoader.js";
import { createTimeIndex } from "./timeIndex.js";
import { timeIdToSeconds, timeIdToTimeStr } from "../shell/clock.js";

// Only the exporter’s two explicit link forms are recognized. Historical
// markup and everything else remain inert text, including in search results.
function decode(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&");
}

function journalText(value: string): Pick<CommentaryEntry, "text" | "parts" | "sourceUrl"> {
  const source = / <a data-source href="(https?:\/\/[^"]+)">[^<]+<\/a>$/.exec(value);
  if (!source?.[1]) return { text: value };
  const sourceUrl = decode(source[1]);
  const body = value.slice(0, source.index);
  if (!body.includes("<a ")) return { sourceUrl, text: decode(body) };
  const parts: { text: string; href?: string }[] = [];
  let start = 0;
  for (const match of body.matchAll(/<a href="(https?:\/\/[^"]+)">([^<]*)<\/a>/g)) {
    if (start < match.index) parts.push({ text: decode(body.slice(start, match.index)) });
    parts.push({ text: decode(match[2] ?? ""), href: decode(match[1] ?? "") });
    start = match.index + match[0].length;
  }
  if (start < body.length) parts.push({ text: decode(body.slice(start)) });
  return { sourceUrl, parts, text: parts.map((part) => part.text).join("") };
}

/**
 * Parse already-loaded split rows into a normalized {@link CommentaryData} view.
 * Skips rows with empty `timeId`.
 */
export function parseCommentaryData(rows: readonly string[][]): CommentaryData {
  const entries: CommentaryEntry[] = [];

  for (const row of rows) {
    const timeId = row[0];
    if (timeId === undefined || timeId === "") continue;

    let source = "";
    let speaker = "";
    let text = "";

    if (row.length <= 2) {
      // A13 format: timeId|text
      text = row[1] ?? "";
    } else {
      // A11/A17 format: timeId|source|speaker|text
      source = row[1] ?? "";
      speaker = row[2] ?? "";
      text = row[3] ?? "";
    }

    entries.push({
      timeId,
      timeStr: timeIdToTimeStr(timeId),
      seconds: timeIdToSeconds(timeId),
      source,
      speaker,
      ...journalText(text),
    });
  }

  return createTimeIndex(entries);
}

/**
 * Fetch and parse `indexes/commentaryData.csv` for a mission.
 */
export async function loadCommentaryData(
  mediaRoot: string,
  options?: LoadCsvOptions,
): Promise<CommentaryData> {
  const url = `${mediaRoot}indexes/commentaryData.csv`;
  const rows = await loadCsv(url, options);
  return parseCommentaryData(rows);
}

/**
 * Find the closest commentary entry index whose time is &le; `seconds`.
 * Returns `-1` if no entry is found or the list is empty.
 *
 * Uses binary search on monotonically increasing `seconds`.
 */
export function findClosestCommentaryIndex(data: CommentaryData, seconds: number): number {
  const { entries } = data;
  if (entries.length === 0) return -1;

  let lo = 0;
  let hi = entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const entry = entries[mid];
    if (entry !== undefined && entry.seconds <= seconds) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo - 1;
}
