import { clipTime, type VideoClip } from "../../data/videoClips.js";

// Absorb short decoder stalls without repeatedly restarting a range read.
// The projection follows the presented picture throughout the correction.
const playbackTolerance = 0.45;

/** A separate silent decoder lets the navigator preview TV without seeking the monitor. */
export class TvPlayback {
  private video: HTMLVideoElement | null = null;
  private clipId: string | null = null;
  private playRequest = 0;
  private blocked = false;
  private lastSeek = -Infinity;
  private lastGet = -Infinity;
  private needsSeek = true;
  private presented: number | null = null;
  private frameRequest: number | null = null;

  constructor(private readonly root: string) {}

  get error(): boolean {
    return this.blocked || !!this.video?.error;
  }

  /** File seconds of the displayed image, for sampling the camera pose between GET ticks. */
  get frameTime(): number {
    const time = this.video?.currentTime ?? 0;
    return this.presented !== null && Math.abs(this.presented - time) < 0.1 ? this.presented : time;
  }

  private open(clip: VideoClip) {
    this.clear();
    const video = document.createElement("video");
    this.clipId = clip.id;
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.preload = "auto";
    video.src = this.root + "/" + clip.file;
    if ("requestVideoFrameCallback" in video) {
      const observe: VideoFrameRequestCallback = (_, frame) => {
        if (video !== this.video) return;
        if (!video.seeking) this.presented = frame.mediaTime;
        this.frameRequest = video.requestVideoFrameCallback(observe);
      };
      this.frameRequest = video.requestVideoFrameCallback(observe);
    }
    return video;
  }

  /** Poll from the surface draw loop, including while a paused preview is loading. */
  update(clip: VideoClip, seconds: number, playing: boolean, rate = 1): HTMLVideoElement | null {
    if (!(clip.start <= seconds && seconds < clip.end)) {
      this.clear();
      return null;
    }
    if (!this.video || this.clipId !== clip.id) this.video = this.open(clip);
    const video = this.video;
    if (this.error || video.readyState < video.HAVE_METADATA) return null;
    if (!playing && !video.paused) {
      this.playRequest++;
      video.pause();
      this.needsSeek = true;
    }
    if (
      seconds < this.lastGet ||
      (seconds - this.lastGet > 0.5 &&
        Math.abs(video.currentTime - clipTime(clip, seconds)) > playbackTolerance) ||
      (!playing && seconds !== this.lastGet)
    )
      this.needsSeek = true;
    this.lastGet = seconds;
    // Finish the range read before requesting the latest hover position. Seeking
    // every animation frame can starve the decoder on a slow connection.
    if (video.seeking) return null;
    const target = clipTime(clip, seconds);
    const drift = Math.abs(video.currentTime - target);
    const correctDrift =
      drift > playbackTolerance &&
      seconds - this.lastSeek >= 1 &&
      video.readyState >= video.HAVE_FUTURE_DATA;
    const seek = this.needsSeek || correctDrift;
    this.needsSeek = false;
    if (seek && drift > 0.001) {
      this.lastSeek = seconds;
      this.presented = null;
      video.currentTime = target;
      return null;
    }
    if (playing && !video.ended) {
      const correction =
        drift > 0.09 && drift <= playbackTolerance
          ? Math.sign(target - video.currentTime) * 0.1
          : 0;
      const speed = clip.rate * rate * (1 + correction);
      if (video.playbackRate !== speed) video.playbackRate = speed;
      if (video.paused) {
        const request = ++this.playRequest;
        void video.play().catch(() => {
          if (request === this.playRequest) this.blocked = true;
        });
      }
    }
    if (video.readyState < video.HAVE_CURRENT_DATA || drift > (playing ? playbackTolerance : 0.02))
      return null;
    return video;
  }

  clear() {
    if (!this.video) return;
    this.playRequest++;
    if (this.frameRequest !== null) this.video.cancelVideoFrameCallback(this.frameRequest);
    this.frameRequest = null;
    this.presented = null;
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    this.video = null;
    this.clipId = null;
    this.blocked = false;
    this.lastGet = this.lastSeek = -Infinity;
    this.needsSeek = true;
  }

  dispose() {
    this.clear();
  }
}
