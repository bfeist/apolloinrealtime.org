import { clipTime, type VideoClip } from "../../data/videoClips.js";
import { useMissionStore } from "../../store/missionStore.js";

export type ClipStatus = "loading" | "ready" | "error";

/** One silent camera follows the shared clock. Media events never change GET. */
export function attachClip(
  video: HTMLVideoElement,
  clip: VideoClip,
  src: string,
  status: (value: ClipStatus) => void,
) {
  let failed = false;
  let playRequest = 0;
  let lastSeek = -Infinity;

  const fail = () => {
    failed = true;
    video.pause();
    status("error");
  };
  const sync = (force: boolean) => {
    if (failed || !video.readyState) return;
    const { seconds, playing } = useMissionStore.getState();
    if (seconds < clip.start || seconds >= clip.end) return;
    if (!playing && !video.paused) {
      playRequest++;
      video.pause();
    }
    const target = clipTime(clip, seconds);
    // Let pending range reads finish. Repeated seeks while buffering can
    // prevent a slow camera from ever presenting a frame.
    const drifted =
      playing &&
      !video.seeking &&
      video.readyState >= video.HAVE_FUTURE_DATA &&
      seconds - lastSeek >= 1 &&
      Math.abs(video.currentTime - target) > 0.18;
    if (force || drifted) {
      lastSeek = seconds;
      if (video.currentTime !== target) video.currentTime = target;
    }
    // Never call play() on an exhausted stream, which would restart at zero.
    if (playing && video.paused && !video.ended) {
      const request = ++playRequest;
      void video.play().catch(() => {
        if (request === playRequest) fail();
      });
    }
  };

  video.onloadedmetadata = () => {
    // Normal and realtime mission playback both advance at 1×.
    video.playbackRate = clip.rate;
    sync(true);
  };
  video.onwaiting = () => {
    if (!failed && video.readyState < video.HAVE_FUTURE_DATA) status("loading");
  };
  video.onloadeddata =
    video.onseeked =
    video.oncanplay =
      () => {
        if (!failed && !video.seeking && video.readyState >= video.HAVE_CURRENT_DATA)
          status("ready");
      };
  video.onerror = fail;
  video.src = src;
  const unsubscribe = useMissionStore.subscribe((state, previous) => {
    const seek = state.seekRevision !== previous.seekRevision;
    const pause = !state.playing && previous.playing;
    if (seek || state.playing !== previous.playing || state.seconds !== previous.seconds)
      sync(seek || pause);
  });
  return () => {
    unsubscribe();
    playRequest++;
    video.onloadedmetadata = video.onwaiting = video.onerror = null;
    video.onloadeddata = video.onseeked = video.oncanplay = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}
