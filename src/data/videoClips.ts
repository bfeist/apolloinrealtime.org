import { secondsToTimeStr } from "../shell/clock.js";

export interface VideoClip {
  readonly id: string;
  readonly title: string;
  readonly start: number;
  readonly end: number;
  readonly duration: number;
  readonly rate: number;
  readonly offset: number;
  readonly file: string;
  readonly simulation?: boolean;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isVideoClip(value: unknown): value is VideoClip {
  if (!value || typeof value !== "object") return false;
  const clip = value as Partial<VideoClip>;
  return (
    typeof clip.id === "string" &&
    clip.id.trim() !== "" &&
    typeof clip.title === "string" &&
    clip.title.trim() !== "" &&
    typeof clip.file === "string" &&
    /^[A-Za-z0-9_-]+\.mp4$/.test(clip.file) &&
    finite(clip.start) &&
    finite(clip.end) &&
    clip.end > clip.start &&
    finite(clip.duration) &&
    clip.duration > 0 &&
    finite(clip.rate) &&
    clip.rate > 0 &&
    finite(clip.offset) &&
    clip.offset >= 0 &&
    (clip.simulation === undefined || typeof clip.simulation === "boolean")
  );
}

/** Version 1 places each MP4 alongside its mission's index. Order is camera priority. */
export function parseVideoClips(raw: unknown): VideoClip[] {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("version" in raw) ||
    raw.version !== 1 ||
    !("baseUrl" in raw) ||
    raw.baseUrl !== "./" ||
    !("clips" in raw) ||
    !Array.isArray(raw.clips)
  ) {
    throw new Error("Unsupported video manifest");
  }
  const clips: VideoClip[] = [];
  const ids = new Set<string>();
  for (const clip of raw.clips as unknown[]) {
    if (!isVideoClip(clip) || ids.has(clip.id)) {
      throw new Error(`Invalid video clip at index ${String(clips.length)}`);
    }
    ids.add(clip.id);
    clips.push(clip);
  }
  return clips.sort(
    (a, b) => Number(a.simulation ?? false) - Number(b.simulation ?? false) || a.start - b.start,
  );
}

export function clipTime(clip: VideoClip, get: number): number {
  return clip.offset + (get - clip.start) * clip.rate;
}

/** The dashboard uses the union. The navigator draws each placement separately. */
export function buildVideoCoverage(clips: readonly VideoClip[]) {
  const union: { start: number; end: number }[] = [];
  const segments: VideoSegment[] = [];
  for (const { start, end } of [...clips].sort((a, b) => a.start - b.start)) {
    const last = union.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else union.push({ start, end });
    segments.push({
      startSeconds: start,
      endSeconds: end,
      startTimeStr: secondsToTimeStr(start),
      endTimeStr: secondsToTimeStr(end),
      extra: "",
    });
  }
  return { union, segments, layered: true };
}
