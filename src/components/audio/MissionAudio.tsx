import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMissionStore } from "../../store/missionStore.js";
import { useMocrTapes } from "../mocrviz/queries.js";
import { audioUrl } from "../mocrviz/urls.js";
import { findActiveSegment, parseSchedule, type Interval } from "./schedule.js";
import { ProgrammePlayer, type AudioStatus } from "./player.js";
import styles from "./MissionAudio.module.css";

export function MissionAudio({ config }: { config: MissionConfig }) {
  const root = config.mediaRoot;
  const programme = useQuery({
    queryKey: ["sg", config.id],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/${config.id}/indexes/sgAudio.json`, { signal });
      if (!response.ok) throw new Error("Soundtrack schedule unavailable");
      return parseSchedule(await response.json(), config);
    },
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const tapes = useMocrTapes("15");
  const channel = useMissionStore((s) => s.selectedChannel);
  const individual = useMissionStore((s) => s.listening === "channel");
  const recordings = useMemo(() => {
    if (!tapes.data || channel === null) return [];
    return (channel <= 30 ? tapes.data.hr1 : tapes.data.hr2)
      .filter((t) => t.channel === channel && t.tapeId !== "T999")
      .map((t) => ({
        start: t.startSeconds,
        end: t.endSeconds,
        offset: t.offsetSeconds ?? 0,
        file: audioUrl("MOCR_audio", "15", t.tapeId, t.channelBank, channel),
      }));
  }, [channel, tapes.data]);
  const rows = individual ? recordings : programme.data;
  const query = individual ? tapes : programme;
  const [status, setStatus] = useState<AudioStatus>("");
  const [label, setLabel] = useState("");
  const first = useRef<HTMLAudioElement>(null);
  const second = useRef<HTMLAudioElement>(null);
  const retry = useRef<() => void>(undefined);
  useLayoutEffect(() => {
    if (!first.current || !second.current || !rows) return;
    const tick = useMissionStore.getState().tick;
    const player = new ProgrammePlayer(first.current, second.current, root, setStatus, tick);
    const sync = (force = false) => {
      const state = useMissionStore.getState();
      const row = findActiveSegment(rows, state.seconds);
      const next: Interval | null = row ? findActiveSegment(rows, row.end) : null;
      player.sync(state, row, next, individual, force);
      setLabel(
        !row
          ? "No recording at this time"
          : individual
            ? "Mission Control · CH" + String(channel)
            : "kind" in row && row.kind === "capcom" && "channel" in row
              ? "CAPCOM fallback · CH" + String(row.channel)
              : "Space-to-ground",
      );
    };
    const unsubscribe = useMissionStore.subscribe(() => {
      sync();
    });
    retry.current = () => {
      sync(true);
    };
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    sync();
    return () => {
      retry.current = undefined;
      unsubscribe();
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
      player.destroy();
    };
  }, [root, rows, individual, channel]);

  const failed = status === "Audio unavailable" || status === "Playback blocked";
  return (
    <div className={styles.source} role="group" aria-label="Audio source">
      <audio ref={first} />
      <audio ref={second} />
      <span role="status" data-testid="audio-source">
        {query.isError
          ? "Recording index unavailable"
          : query.isPending
            ? "Loading recordings…"
            : [label, status].filter(Boolean).join(" · ")}
      </span>
      {(query.isError || (rows && failed)) && (
        <button
          type="button"
          onClick={() => {
            if (query.isError) void query.refetch();
            else retry.current?.();
          }}
        >
          {status === "Playback blocked" ? "Enable audio" : "Retry audio"}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          const state = useMissionStore.getState();
          if (individual) state.listenToProgramme();
          else if (channel !== null) state.selectChannel(channel);
        }}
      >
        {individual ? "Return to space-to-ground" : "Listen to CH" + String(channel)}
      </button>
    </div>
  );
}
