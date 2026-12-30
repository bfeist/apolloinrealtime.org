import type { Interval } from "./schedule.js";

interface Transport {
  seconds: number;
  playing: boolean;
  muted: boolean;
  seekRevision: number;
}

export type AudioStatus = "" | "Loading audio…" | "Audio unavailable" | "Playback blocked";

const driftToleranceSeconds = 0.75;
const sustainedDriftSeconds = 1;
const correctionCooldownSeconds = 5;

function release(audio: HTMLAudioElement) {
  audio.pause();
  audio.removeAttribute("data-testid");
  if (audio.hasAttribute("src")) {
    audio.removeAttribute("src");
    audio.load();
  }
}

/** Only the active deck can play. Cue the next cut shortly before its GET. */
export class ProgrammePlayer {
  private row: Interval | null = null;
  private queued: Interval | null = null;
  private revision = -1;
  private generation = 0;
  private playRequest = 0;
  private failed = false;
  private driftSince: number | null = null;
  private lastCorrection = -Infinity;
  private boundary: number | undefined;

  constructor(
    private active: HTMLAudioElement,
    private spare: HTMLAudioElement,
    private readonly root: string,
    private readonly status: (value: AudioStatus) => void,
    private readonly tick: () => void,
  ) {}

  private stop() {
    this.generation++;
    this.active.pause();
    this.active.onloadedmetadata = null;
    this.active.oncanplay = null;
    this.active.onerror = null;
    this.active.onended = null;
    this.active.onwaiting = null;
    window.clearTimeout(this.boundary);
    this.boundary = undefined;
    this.driftSince = null;
    this.lastCorrection = -Infinity;
  }

  destroy() {
    this.stop();
    release(this.active);
    release(this.spare);
  }

  sync(
    state: Transport,
    row: Interval | null,
    next: Interval | null,
    channel: boolean,
    retry = false,
  ) {
    const { seconds, playing, muted, seekRevision } = state;
    const changed = row !== this.row || this.revision !== seekRevision || retry;
    const cued = row && row === this.queued && !this.spare.error;
    if (changed) {
      this.stop();
      if (cued) {
        [this.active, this.spare] = [this.spare, this.active];
      }
      release(this.spare);
      this.queued = null;
      this.row = row;
      this.revision = seekRevision;
      this.failed = false;
      this.status("");
      if (!row) release(this.active);
    }
    if (!row || this.failed) return;

    const audio = this.active;
    audio.muted = muted;
    const target = row.offset + (seconds - row.start);
    const generation = this.generation;
    const fail = (error?: unknown) => {
      if (generation !== this.generation) return;
      this.stop();
      this.failed = true;
      this.status(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Playback blocked"
          : "Audio unavailable",
      );
    };
    if (changed) {
      audio.dataset.testid = channel ? "mocr-audio" : "sg-audio";
      const url = this.root + "/" + row.file;
      if (audio.getAttribute("src") !== url || audio.error || audio.ended) {
        audio.preload = "auto";
        audio.src = url;
      }
      audio.onerror = () => {
        if (audio.error) fail();
      };
      audio.onended = () => {
        if (audio.ended) fail();
      };
      audio.onloadedmetadata = audio.oncanplay = this.tick;
      audio.onwaiting = () => {
        this.driftSince = null;
        if (audio.readyState < audio.HAVE_FUTURE_DATA) this.status("Loading audio…");
      };
      if (!cued || Math.abs(audio.currentTime - target) > 0.05) audio.currentTime = target;
    }
    if (!playing) {
      if (!audio.paused) {
        this.playRequest++;
        audio.pause();
      }
      window.clearTimeout(this.boundary);
      this.boundary = undefined;
    }
    if (!audio.readyState) {
      this.driftSince = null;
      this.status("Loading audio…");
      return;
    }
    if (audio.error || audio.ended || target >= audio.duration) {
      fail();
      return;
    }
    const ready = audio.readyState >= audio.HAVE_FUTURE_DATA;
    if (ready) this.status("");
    // A seek can itself delay audio output. Give the device time to settle
    // before treating a persistent offset as a reason to seek again.
    const drift = Math.abs(audio.currentTime - target);
    if (ready && !audio.seeking && !audio.paused && drift > driftToleranceSeconds) {
      this.driftSince ??= seconds;
      if (
        seconds - this.driftSince >= sustainedDriftSeconds &&
        seconds - this.lastCorrection >= correctionCooldownSeconds
      ) {
        audio.currentTime = target;
        this.lastCorrection = seconds;
        this.driftSince = null;
      }
    } else this.driftSince = null;
    if (!playing) return;
    if (audio.paused) {
      const request = ++this.playRequest;
      void audio.play().catch((error: unknown) => {
        if (request === this.playRequest) fail(error);
      });
    }
    const remaining = row.end - seconds;
    if (remaining <= 5 && this.boundary === undefined) {
      this.boundary = window.setTimeout(
        () => {
          this.boundary = undefined;
          this.tick();
        },
        Math.ceil(remaining * 1000),
      );
    }
    if (next && remaining <= 5 && !this.queued) {
      this.queued = next;
      this.spare.preload = "auto";
      this.spare.src = this.root + "/" + next.file;
      this.spare.currentTime = next.offset;
    }
  }
}
