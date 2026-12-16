import { lazy, Suspense, useLayoutEffect, useRef } from "react";
import { useCrewStatusData, useMissionStagesData } from "../../api/useMissionData.js";
import { findCrewStatusIndex } from "../../data/crewStatusData.js";
import { useMissionStore } from "../../store/missionStore.js";
import styles from "./surface.module.css";

const SurfaceView = lazy(() => import("./SurfaceView.js"));

export default function SurfacePanel({ config }: { config: MissionConfig }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const crew = useCrewStatusData(config);
  const stages = useMissionStagesData(config);
  const walking = config.id === "11";
  const landing = stages.data?.stages.find(
    (s) => s.name === (walking ? "On the Surface" : "Lunar Surface"),
  );
  const statusAt = (seconds: number) => crew.data?.entries[findCrewStatusIndex(crew.data, seconds)];
  const live = useMissionStore((s) => statusAt(s.seconds));
  const preview = useMissionStore((s) => s.hoverSeconds);
  const status = preview === null ? live : statusAt(preview);
  const before = useMissionStore(
    (s) => !!landing && (s.hoverSeconds ?? s.seconds) < landing.seconds,
  );
  const after = useMissionStore(
    (s) => !!landing && (s.hoverSeconds ?? s.seconds) >= landing.endSeconds,
  );
  const root =
    import.meta.env.DEV && import.meta.env.MODE === "staged"
      ? `/staged/A${config.id}/surface`
      : config.mediaRoot + "/surface";
  // Apollo 11 has one walking interval and predates the numbered EVA column.
  const evaAt = (entry: typeof live) =>
    walking ? (entry?.startTimeStr === "109:19:18" ? "1" : undefined) : entry?.surfaceEva;
  const current = evaAt(status);
  // Keep the live viewer and its orbit mounted while crossing a gap between EVAs.
  const eva = current ?? evaAt(live);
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
        </div>
      )}
    </section>
  );
}
