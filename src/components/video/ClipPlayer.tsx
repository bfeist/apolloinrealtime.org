import { useEffect, useRef, useState } from "react";
import type { VideoClip } from "../../data/videoClips.js";
import { attachClip, type ClipStatus } from "./clipPlayback.js";
import styles from "./ClipPlayer.module.css";
import controls from "../../styles/controls.module.css";

export function ClipPlayer({ clip, src }: { clip: VideoClip; src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ClipStatus>("loading");
  useEffect(() => {
    if (ref.current) return attachClip(ref.current, clip, src, setStatus);
  }, [clip, src, attempt]);

  return (
    <div className={styles.player}>
      <video ref={ref} muted playsInline preload="auto" aria-label={clip.title} />
      {status !== "ready" && (
        <div className={styles.message} role="status">
          {status === "loading" ? (
            "Loading video…"
          ) : (
            <>
              Video unavailable
              <button
                className={controls.airtAppTab}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setStatus("loading");
                  setAttempt((n) => n + 1);
                }}
              >
                Retry video
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
