import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { VideoClip } from "../../data/videoClips.js";
import controls from "../../styles/controls.module.css";
import { cx } from "../../styles/classNames.js";
import { useMissionStore } from "../../store/missionStore.js";
import { ClipPlayer } from "./ClipPlayer.js";
import styles from "./HostedVideo.module.css";

interface HostedVideoProps {
  root: string;
  clips: readonly VideoClip[] | undefined;
  hidden: boolean;
  failed: boolean;
  retry: () => void;
}

function title(clip: VideoClip) {
  return clip.simulation && !/^simulation\b/i.test(clip.title)
    ? "SIMULATION · " + clip.title
    : clip.title;
}

// Numbered launch cameras share a short button row with the broadcast feed.
// Keep the full manifest title on the picture and in the accessible name.
function cameraNumber(clip: VideoClip) {
  return /· Camera (\d+)$/.exec(clip.title)?.[1];
}

const empty: readonly VideoClip[] = [];
export function HostedVideo({ root, clips, hidden, failed, retry }: HostedVideoProps) {
  const host = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [split, setSplit] = useState(false);
  const [editSecond, setEditSecond] = useState(false);
  const [primary, setPrimary] = useState<string>();
  const [secondary, setSecondary] = useState<string>();
  const active = useMissionStore(
    useShallow((s) => (clips ?? empty).filter((c) => c.start <= s.seconds && s.seconds < c.end)),
  );
  const playing = useMissionStore((s) => s.playing);
  const { setPlaying } = useMissionStore.getState();
  // Retain explicit choices through changes to the other camera's coverage.
  const first =
    active.find((c) => c.id === primary) ??
    active.find((c) => !c.simulation && (!split || c.id !== secondary)) ??
    active[0];
  const second =
    active.find((c) => c.id === secondary && c !== first) ?? active.find((c) => c !== first);
  if (primary && primary !== first?.id) setPrimary(undefined);
  if (secondary && secondary !== second?.id) setSecondary(undefined);

  useEffect(() => {
    const change = () => {
      setExpanded(!!host.current && document.fullscreenElement === host.current);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function fullscreen() {
    if (document.fullscreenElement === host.current) void document.exitFullscreen();
    else if (expanded) setExpanded(false);
    else if (document.fullscreenEnabled && host.current) {
      void host.current.requestFullscreen().catch(() => {
        setExpanded(true);
      });
    } else setExpanded(true);
  }
  if (hidden) return null;
  if (failed)
    return (
      <div role="status" className={styles.error}>
        Video index unavailable
        <button className={controls.airtAppTab} type="button" onClick={retry}>
          Retry video index
        </button>
      </div>
    );
  if (!first && !expanded) return null;
  const panes = first ? (split && second ? [first, second] : [first]) : [];
  const dual = panes.length === 2;
  const numbered = active.some(cameraNumber);
  const cameras = numbered
    ? [...active].sort(
        (a, b) => Number(cameraNumber(a) ?? Infinity) - Number(cameraNumber(b) ?? Infinity),
      )
    : active;
  function choose(clip: VideoClip) {
    if (dual && editSecond) {
      if (clip === first) setPrimary(second?.id);
      setSecondary(clip.id);
    } else {
      if (dual && clip === second) setSecondary(first?.id);
      setPrimary(clip.id);
    }
  }
  return (
    <div
      className={styles.host}
      ref={host}
      data-expanded={expanded}
      role="group"
      aria-label="Mission video"
    >
      <div className={styles.panes} data-split={dual}>
        {panes.map((clip, i) => (
          <div className={styles.pane} key={clip.id}>
            <ClipPlayer clip={clip} src={root + "/" + clip.file} />
            <button
              type="button"
              className={styles.picture}
              title={title(clip)}
              aria-label={
                dual
                  ? i === 0
                    ? "Select first pane"
                    : "Select second pane"
                  : "Toggle video playback"
              }
              aria-pressed={dual ? (i === 1) === editSecond : playing}
              onClick={() => {
                if (dual) setEditSecond(i === 1);
                else setPlaying(!playing);
              }}
            />
            {clip.simulation && <span className={styles.simulation}>SIMULATION</span>}
          </div>
        ))}
        {!first && <p>No video at this time</p>}
      </div>
      <div className={styles.actions}>
        {expanded && (
          <button
            type="button"
            className={controls.airtActionBtn}
            data-video-action="play"
            aria-label={playing ? "Pause mission video" : "Play mission video"}
            aria-pressed={playing}
            onClick={() => {
              setPlaying(!playing);
            }}
          />
        )}
        {active.length > 1 && (
          <>
            <div
              role="group"
              aria-label="Cameras"
              className={cx(controls.airtButtonRow, styles.cameras)}
              data-numbered={numbered}
            >
              {cameras.map((clip) => {
                const selected = clip === (dual && editSecond ? second : first);
                const number = cameraNumber(clip);
                return (
                  <button
                    key={clip.id}
                    type="button"
                    className={cx(controls.airtTab, selected && controls.isActive)}
                    title={title(clip)}
                    aria-label={title(clip)}
                    aria-pressed={selected}
                    onClick={() => {
                      choose(clip);
                    }}
                  >
                    {number ? (
                      <>
                        <span>Cam&nbsp;</span>
                        {number}
                      </>
                    ) : numbered && !clip.simulation ? (
                      "TV"
                    ) : (
                      title(clip)
                    )}
                  </button>
                );
              })}
            </div>
            <button
              className={cx(controls.airtAppTab, dual && controls.isActive)}
              type="button"
              aria-label="Split view"
              aria-pressed={dual}
              onClick={() => {
                setEditSecond(!split);
                setSplit(!split);
              }}
            >
              Split
            </button>
          </>
        )}
        <button
          type="button"
          className={controls.airtActionBtn}
          data-video-action="fullscreen"
          onClick={fullscreen}
          aria-label={expanded ? "Exit video fullscreen" : "Video fullscreen"}
          title={expanded ? "Exit fullscreen" : "Video fullscreen"}
        />
      </div>
    </div>
  );
}
