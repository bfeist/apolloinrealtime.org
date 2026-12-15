import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./MocrvizPanel.module.css";
import layout from "../../styles/base.module.css";
import { cx } from "../../styles/classNames.js";
import { findTapeForGet, recordingOrigin } from "../../data/tapeRangesData.js";
import { channelsFor, type MissionChannels } from "./channels.js";
import { MocrvizAudioController } from "./audio.js";
import { consolesFor } from "./consoles.js";
import {
  activityTimeAtX,
  drawTimeline,
  waveformTimeAtX,
  TIMELINE,
  type TimelineHover,
} from "./timeline.js";
import type { MocrMissionId } from "./urls.js";
import { secondsToTimeStr } from "../../shell/clock.js";
import { useMissionStore } from "../../store/missionStore.js";
import { ChannelTranscript } from "./ChannelTranscript.js";
import { useMocrHover } from "./hoverStore.js";
import { useChannelActivity, useMocrTapes, useRecordingWaveform } from "./queries.js";

function displayLabel(mission: MocrMissionId, channel: number, label: string): string {
  const sided = /^(.*)-(L|R|C)$/.exec(label);
  if (sided) return `${sided[1] ?? label} [${sided[2] ?? ""}]`;
  const left = (channel === 12 && mission !== "15") || [14, 21, 28, 47].includes(channel);
  return left ? `${label} [L]` : label;
}

export function MocrvizPanel({ config }: { config: MissionConfig }) {
  const catalog = channelsFor(config.id);
  const visible = useMissionStore((state) => state.rightTab === "mocr");
  // Disconnect the clock, query observers and audio engine between visits,
  // retaining the reader's transcript tab and search. The channel strip stays live.
  return catalog && config.id !== "17" ? (
    <Activity mode={visible ? "visible" : "hidden"}>
      <MissionControl config={config} mission={config.id} catalog={catalog} />
    </Activity>
  ) : null;
}

/** React owns the UI and query state. Effects bridge the canonical Zustand clock to
 * the browser audio element and canvas, which deliberately remain imperative engines. */
function MissionControl({
  config,
  mission,
  catalog,
}: {
  config: MissionConfig;
  mission: MocrMissionId;
  catalog: MissionChannels;
}) {
  const seconds = useMissionStore((state) => state.seconds);
  const playing = useMissionStore((state) => state.playing);
  const muted = useMissionStore((state) => state.muted);
  const channel = useMissionStore((state) => state.selectedChannel) ?? catalog.defaultChannel;
  const selectChannel = useMissionStore((state) => state.selectChannel);
  const seek = useMissionStore((state) => state.seek);
  const hovered = useMocrHover((state) => state.channel);
  const hover = useMocrHover((state) => state.setChannel);
  const [timelineHover, setTimelineHover] = useState<TimelineHover | null>(null);
  const [width, setWidth] = useState(0);
  const [audioError, setAudioError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const controller = useRef<MocrvizAudioController | null>(null);
  const root = `${config.mediaRoot}/MOCR_audio`;
  const tapes = useMocrTapes(mission);
  const tape = tapes.data ? findTapeForGet(tapes.data, channel, seconds) : null;
  const tapeStart = tape ? recordingOrigin(tape) : 0;
  const waveform = useRecordingWaveform(mission, root, channel, tape);
  const activity = useChannelActivity(mission, root, seconds, Math.ceil(width / 2) + 2);
  const waveformSeconds = playing ? (controller.current?.playbackGetSeconds() ?? seconds) : seconds;
  const labels = useMemo(
    () =>
      new Map(catalog.all.map((entry) => [entry.id, displayLabel(mission, entry.id, entry.label)])),
    [catalog, mission],
  );
  const ordered = useMemo(() => [...catalog.available].sort((a, b) => a - b), [catalog]);
  const waveMessage =
    !tape || tape.tapeId === "T999"
      ? "No recording at this mission time"
      : waveform.isError
        ? "Waveform unavailable for this recording"
        : waveform.isPending
          ? "Loading recorded waveform…"
          : "";

  useEffect(() => {
    const element = audio.current;
    if (!tapes.data || !element) return;
    const engine = new MocrvizAudioController(
      { mission, audioRoot: root, tapes: tapes.data, createAudio: () => element },
      catalog.defaultChannel,
    );
    controller.current = engine;
    return () => {
      engine.destroy();
      controller.current = null;
    };
  }, [mission, root, tapes.data, catalog.defaultChannel]);

  useEffect(() => {
    controller.current?.setChannel(channel);
    controller.current?.tick(seconds, playing);
  }, [channel, seconds, playing, tapes.data]);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setWidth(element.getBoundingClientRect().width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    if (!canvas.current) return;
    drawTimeline(canvas.current, {
      seconds,
      waveformSeconds,
      channel,
      channels: ordered,
      labels,
      activityAt: activity.at,
      waveform: waveform.data ?? null,
      tapeStart,
      activityMessage: activity.message,
      waveformMessage: waveMessage,
      hoveredChannel: hovered,
      hover: timelineHover,
    });
  }, [
    seconds,
    waveformSeconds,
    channel,
    ordered,
    labels,
    activity,
    waveform.data,
    tapeStart,
    waveMessage,
    hovered,
    timelineHover,
    width,
  ]);

  const displayChannel = hovered ?? channel;
  const info = catalog.all.find((entry) => entry.id === displayChannel);
  const speaking = activity.at(seconds);
  const consoles = useMemo(() => consolesFor(mission), [mission]);
  const otherChannels = useMemo(() => {
    if (mission !== "15") return [];
    const consoleChannels = new Set(consoles.map(({ id }) => id));
    return catalog.available
      .filter((id) => !consoleChannels.has(id))
      .map((id) => catalog.all.find((entry) => entry.id === id))
      .filter((entry) => entry !== undefined);
  }, [catalog, consoles, mission]);

  function channelButtonProps(id: number) {
    return {
      "aria-pressed": channel === id,
      "data-hovered": hovered === id || undefined,
      onClick: () => {
        if (catalog.available.includes(id)) selectChannel(id);
      },
      onPointerEnter: () => {
        hover(id);
      },
      onPointerLeave: () => {
        hover(null);
      },
      onFocus: () => {
        hover(id);
      },
      onBlur: () => {
        hover(null);
      },
    };
  }

  const failedAudio = !!audioError && audioError === audio.current?.src;
  const status = failedAudio
    ? "Audio could not be loaded. Select another channel or mission time."
    : tapes.isError
      ? "Mission Control recordings could not be loaded."
      : tapes.isPending
        ? "Loading Mission Control recordings..."
        : !tape || tape.tapeId === "T999"
          ? "No audio recording at this mission time."
          : `Tape ${tape.tapeId} · ${tape.channelBank} · CH ${String(channel)}`;

  return (
    <div className={cx(styles.mocrvizPanel, mission === "15" && styles.apollo15)}>
      <canvas
        ref={canvas}
        className={styles.mocrvizTimeline}
        data-testid="mocr-timeline"
        role="application"
        tabIndex={0}
        aria-label="Recorded channel activity and audio waveform. Click to select a channel and seek in mission time."
        data-current-seconds={seconds.toFixed(3)}
        data-waveform-seconds={waveformSeconds.toFixed(3)}
        data-hover-channel={hovered ?? undefined}
        data-hover-get={timelineHover ? secondsToTimeStr(timelineHover.seconds) : undefined}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - rect.left;
          const y = event.clientY - rect.top;
          const id = ordered[Math.floor(y / TIMELINE.rowHeight)];
          if (id !== undefined && y >= 0 && y < ordered.length * TIMELINE.rowHeight) {
            // Preview the same whole second that pointer-down will seek to.
            setTimelineHover({
              x,
              channel: id,
              seconds: Math.round(activityTimeAtX(x, rect.width, seconds)),
            });
            hover(id);
          } else {
            setTimelineHover(null);
            hover(null);
          }
        }}
        onPointerLeave={() => {
          setTimelineHover(null);
          hover(null);
        }}
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - rect.left;
          const y = event.clientY - rect.top;
          const id = ordered[Math.floor(y / TIMELINE.rowHeight)];
          if (id !== undefined && y >= 0 && y < ordered.length * TIMELINE.rowHeight) {
            selectChannel(id);
            seek(Math.round(activityTimeAtX(x, rect.width, seconds)));
          } else seek(Math.round(waveformTimeAtX(x, rect.width, seconds, waveform.data ?? null)));
        }}
      />
      <div className={styles.mocrvizBottom}>
        <section className={styles.mocrvizControls}>
          <div className={styles.mocrvizRoom}>
            <img
              className={styles.mocrvizRoomImage}
              data-testid="mocr-room-image"
              src={`/${mission === "15" ? "13" : mission}/MOCRviz/img/MOCR_consoles_dark_faded.png`}
              alt="Isometric layout of the Apollo Mission Operations Control Room"
              width={746}
              height={419}
            />
            {consoles.map(({ position, id, x, y, label, small }) => {
              const entry = catalog.all.find((item) => item.id === id);
              return (
                <button
                  key={position}
                  type="button"
                  className={cx(
                    styles.mocrvizConsole,
                    channel === id && styles.isActive,
                    speaking?.includes(id) && styles.isSpeaking,
                    hovered === id && styles.isHovered,
                  )}
                  data-channel-id={id}
                  data-testid="mocr-console"
                  aria-label={`Channel ${String(id)}, ${entry?.label ?? label}`}
                  {...channelButtonProps(id)}
                  title={`${entry?.label ?? label}: ${entry?.description ?? ""}`}
                  style={{
                    left: `${String((x / 746) * 100)}%`,
                    top: `${String(((y - 68) / 419) * 100)}%`,
                    width: `${String(((small ? 30 : 44) / 746) * 100)}%`,
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div
            className={styles.mocrvizControllerDetails}
            title={mission === "15" ? info?.description : undefined}
          >
            <span className={styles.mocrvizChannelName} data-testid="mocr-channel-name">
              {labels.get(displayChannel) ?? ""}
            </span>
            : <span className={styles.mocrvizChannelDescription}>{info?.description ?? ""}</span>
          </div>
          {otherChannels.length > 0 && (
            <section aria-label="Additional Mission Control channels">
              <h3 className={styles.mocrvizChannelHeading}>Additional channels</h3>
              <div className={styles.mocrvizChannelGrid}>
                {otherChannels.map(({ id, label, description }) => (
                  <button
                    key={id}
                    type="button"
                    className={cx(
                      styles.mocrvizChannel,
                      layout.thirtybtnChannel,
                      channel === id && layout.isActive,
                      speaking?.includes(id) && layout.isSpeaking,
                      hovered === id && layout.isHovered,
                    )}
                    data-channel-id={id}
                    title={`${label}: ${description}`}
                    {...channelButtonProps(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </section>
        <ChannelTranscript
          key={`${mission}/${String(channel)}`}
          mission={mission}
          root={root}
          channel={channel}
          label={labels.get(channel) ?? "CHANNEL"}
        />
      </div>
      <p
        className={cx(
          styles.mocrvizStatus,
          (tapes.isError || failedAudio) && styles.recordingError,
        )}
        data-testid="mocr-status"
        aria-live="polite"
      >
        {status}
      </p>
      {mission !== "15" && (
        <audio
          ref={audio}
          className={styles.mocrvizAudio}
          data-testid="mocr-audio"
          preload="metadata"
          muted={muted}
          onError={(event) => {
            setAudioError(event.currentTarget.src);
          }}
          onLoadedMetadata={() => {
            setAudioError("");
            controller.current?.tick(seconds, playing);
          }}
        />
      )}
    </div>
  );
}
