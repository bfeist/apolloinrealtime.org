import { useQuery } from "@tanstack/react-query";
import * as fetchers from "./dataFetchers.js";
import { buildVideoCoverage, type VideoClip } from "../data/videoClips.js";
import { useMissionStore } from "../store/missionStore.js";

// Query keys include mission identity, so navigation cannot reuse another mission's data.
export function useUtteranceData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "utterance"],
    queryFn: () => fetchers.fetchUtteranceData(config),
  });
}
export function useTocData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "toc"],
    queryFn: () => fetchers.fetchTocData(config),
  });
}
export function useCommentaryData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "commentary"],
    enabled: config.features?.commentary !== false,
    queryFn: () => fetchers.fetchCommentaryData(config),
  });
}
export function usePhotoData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "photo"],
    queryFn: () => fetchers.fetchPhotoData(config),
  });
}
export function useMissionStagesData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "missionStages"],
    queryFn: () => fetchers.fetchMissionStagesData(config),
  });
}
export function useCrewStatusData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "crewStatus"],
    queryFn: () => fetchers.fetchCrewStatusData(config),
  });
}
export function useTelemetryData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "telemetry"],
    enabled: config.features?.telemetry !== false,
    queryFn: () => fetchers.fetchTelemetryData(config),
  });
}
export function useOrbitData(config: MissionConfig, enabled = true) {
  return useQuery({
    queryKey: ["mission", config.id, "orbit"],
    enabled,
    queryFn: () => fetchers.fetchOrbitData(config),
  });
}
export function useVideoUrlData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "videoUrl"],
    queryFn: () => fetchers.fetchVideoUrlData(config),
  });
}
export function useVideoSegmentData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "videoSegment"],
    enabled: !config.hostedVideo,
    queryFn: () => fetchers.fetchVideoSegmentData(config),
  });
}

function videoIndex(clips: VideoClip[]) {
  return { clips, ...buildVideoCoverage(clips) };
}
function footageOnly(clips: VideoClip[]) {
  return videoIndex(clips.filter((clip) => !clip.simulation));
}
export function useVideoClips(config: MissionConfig) {
  const include = useMissionStore((s) => s.includeSimulations);
  const root = `${config.mediaRoot}/video`;
  return useQuery({
    queryKey: ["mission", config.id, "clips", root],
    enabled: !!config.hostedVideo,
    queryFn: ({ signal }) => fetchers.fetchVideoClips(root, signal),
    select: include ? videoIndex : footageOnly,
  });
}
