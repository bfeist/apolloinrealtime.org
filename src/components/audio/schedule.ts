export interface Interval {
  start: number;
  end: number;
  file: string;
  offset: number;
}

export type Segment = Interval & { timing: string } & (
    { kind: "sg" } | { kind: "capcom"; channel: 14 | 15 }
  );

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validSegment(row: unknown): row is Segment {
  if (
    !record(row) ||
    !finite(row.start) ||
    !finite(row.end) ||
    row.start >= row.end ||
    !finite(row.offset) ||
    row.offset < 0 ||
    typeof row.file !== "string" ||
    typeof row.timing !== "string" ||
    !row.timing
  )
    return false;
  if (row.kind === "sg") return /^SG_audio\/[\w-]+\.mp3$/.test(row.file);
  return (
    row.kind === "capcom" &&
    (row.channel === 14 || row.channel === 15) &&
    /^MOCR_audio\/[\w-]+\/[\w-]+\.mp3$/.test(row.file) &&
    row.file.endsWith("_CH" + String(row.channel) + ".mp3")
  );
}

export function parseSchedule(value: unknown, config: MissionConfig): Segment[] {
  if (
    !record(value) ||
    value.version !== 1 ||
    value.getZeroUtc !== config.launchDate ||
    value.start !== -config.countdownSeconds ||
    value.end !== config.missionDurationSeconds ||
    !Array.isArray(value.segments) ||
    !value.segments.length
  ) {
    throw new Error("Invalid Apollo 15 soundtrack manifest");
  }
  const rows: Segment[] = [];
  let previousEnd = -config.countdownSeconds;
  for (const row of value.segments) {
    if (!validSegment(row) || row.start < previousEnd || row.end > config.missionDurationSeconds)
      throw new Error("Invalid soundtrack interval");
    rows.push(row);
    previousEnd = row.end;
  }
  return rows;
}

export function findActiveSegment<T extends Interval>(rows: readonly T[], get: number): T | null {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const row = rows[mid];
    if (row && row.start <= get) low = mid + 1;
    else high = mid;
  }
  const row = rows[low - 1];
  return row && get < row.end ? row : null;
}
