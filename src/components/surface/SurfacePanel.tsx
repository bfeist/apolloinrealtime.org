import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import {
  useCrewStatusData,
  useMissionStagesData,
  useVideoClips,
} from "../../api/useMissionData.js";
import { findCrewStatusIndex } from "../../data/crewStatusData.js";
import { useMissionStore } from "../../store/missionStore.js";
import { timeStrToSeconds } from "../../shell/clock.js";
import { cx } from "../../styles/classNames.js";
import controls from "../../styles/controls.module.css";
import type { PhotoDisplay } from "./SurfaceView.js";
import styles from "./surface.module.css";

const SurfaceView = lazy(() => import("./SurfaceView.js"));

export default function SurfacePanel({ config }: { config: MissionConfig }) {
  const [photoDisplay, setPhotoDisplay] = useState<PhotoDisplay>(() =>
    useMissionStore.getState().surfaceMode === "overview" ? "hidden" : "full",
  );
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const video = useVideoClips(config);
  const crew = useCrewStatusData(config);
  const stages = useMissionStagesData(config);
  const walking = config.id === "11";
  const landing = stages.data?.stages.find(
    (s) => s.name === (walking ? "On the Surface" : "Lunar Surface"),
  );
  const statusAt = (seconds: number) => crew.data?.entries[findCrewStatusIndex(crew.data, seconds)];
  const live = useMissionStore((s) => statusAt(s.seconds));
  const seek = useMissionStore((s) => s.seek);
  const preview = useMissionStore((s) => s.hoverSeconds);
  const status = preview === null ? live : statusAt(preview);
  const before = useMissionStore(
    (s) => !!landing && (s.hoverSeconds ?? s.seconds) < landing.seconds,
  );
  const after = useMissionStore(
    (s) => !!landing && (s.hoverSeconds ?? s.seconds) >= landing.endSeconds,
  );
  const root = config.mediaRoot + "/surface";
  // Apollo 11 has one walking interval and predates the numbered EVA column.
  const evaAt = (entry: typeof live) =>
    walking ? (entry?.startTimeStr === "109:19:18" ? "1" : undefined) : entry?.surfaceEva;
  // The hatch and two window sessions use fixed LM positions. Keep them
  // independent of the three walks and the crew status timeline.
  const cabinAt = (get: number) => {
    if (config.id !== "15" || !landing || get < landing.seconds || get >= landing.endSeconds)
      return;
    if (get >= timeStrToSeconds("169:37:47")) return "5";
    if (get >= timeStrToSeconds("107:31:57") && get < timeStrToSeconds("119:39:17")) return "4";
    if (get >= timeStrToSeconds("106:53:45") && get < timeStrToSeconds("107:14:45")) return "0";
  };
  const cabin = useMissionStore((s) => cabinAt(s.seconds));
  const current = evaAt(status) ?? (preview === null ? cabin : cabinAt(preview));
  // Keep the live viewer and its orbit mounted while crossing a gap between EVAs.
  const eva = current ?? evaAt(live) ?? cabin;
  return (
    <section
      ref={panel}
      className={styles.panel}
      aria-label={walking ? "Tranquility Base" : "Hadley–Apennine"}
    >
      {eva && (
        <div className={styles.scene} hidden={!current}>
          <Suspense fallback={<p className={styles.message}>Loading lunar surface…</p>}>
            <SurfaceView
              root={root}
              walking={walking}
              clips={video.data?.clips}
              videoRoot={config.id === "15" ? config.mediaRoot + "/video" : undefined}
              photoRoot={config.id === "15" ? config.mediaRoot + "/images/flight" : undefined}
              photoDisplay={photoDisplay}
              setPhotoDisplay={setPhotoDisplay}
              eva={Number(eva)}
              preview={current ? preview : null}
            />
          </Suspense>
        </div>
      )}
      {!current && (
        <div
          className={styles.idle}
          style={{
            backgroundImage:
              "linear-gradient(#0003,#000b 50%,#0006), url(" +
              root +
              (walking ? "/detail" : "/valley") +
              "/overview.jpg)",
          }}
        >
          <p>
            {crew.error || stages.error
              ? "Crew status unavailable."
              : !landing || !status
                ? "Loading crew status…"
                : before
                  ? "The crew has not landed yet."
                  : after
                    ? "The crew has left the lunar surface."
                    : "No moonwalk in progress at this time."}
          </p>
          {landing &&
            status &&
            !crew.error &&
            !stages.error &&
            crew.data?.entries.filter(evaAt).map((entry) => (
              <button
                key={entry.startSeconds}
                type="button"
                className={cx(controls.airtActionBtn, controls.airtActionBtnLabeled)}
                onClick={() => {
                  seek(entry.startSeconds);
                }}
              >
                Jump to beginning of EVA{!walking && <> {entry.surfaceEva}</>}
              </button>
            ))}
        </div>
      )}
    </section>
  );
}
