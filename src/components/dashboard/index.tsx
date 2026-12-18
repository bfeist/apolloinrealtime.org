import {
  useCrewStatusData,
  useMissionStagesData,
  useOrbitData,
  useTelemetryData,
} from "../../api/useMissionData.js";
import { findStageIndex } from "../../data/missionStagesData.js";
import { useMissionStore } from "../../store/missionStore.js";
import { BiometricsPanel } from "../biometrics/index.js";
import { CrewStatusPanel } from "../crewStatus/index.js";
import { TelemetryPanel } from "../telemetry/index.js";
import { lunarOrbitAt, lunarPassages, missionDay } from "./data.js";
import styles from "./DashboardPanel.module.css";

export { missionDay } from "./data.js";

/** Query data is cached; every readout derives from the single shared mission clock. */
export function DashboardPanel({ config }: { config: MissionConfig }) {
  const seconds = useMissionStore((state) => state.seconds);
  const stages = useMissionStagesData(config);
  const crew = useCrewStatusData(config);
  const telemetry = useTelemetryData(config);
  const showOrbits = config.id === "15";
  const orbits = useOrbitData(config, showOrbits);
  const orbit = showOrbits && orbits.data && lunarOrbitAt(orbits.data, seconds);
  if (stages.isError || crew.isError || telemetry.isError || (showOrbits && orbits.isError))
    return <>failed to load dashboard data</>;
  if (
    !stages.data ||
    !crew.data ||
    (config.features?.telemetry !== false && !telemetry.data) ||
    (showOrbits && !orbits.data)
  )
    return <>Loading mission status...</>;
  const stage = stages.data.stages[findStageIndex(stages.data, seconds)];
  return (
    <>
      <div className={styles.dashboardPanel}>
        <div className={styles.dashRow}>
          <span className={styles.label}>Mission Day:</span>
          <span className={styles.value}>
            <span id="dashMissionDay">{missionDay(Math.max(0, seconds))}</span>/
            {Math.ceil(config.missionDurationSeconds / 86400)}
          </span>
        </div>
        <div className={styles.dashRow}>
          <span className={styles.label}>Mission Phase:</span>
          <span className={styles.value} id="dashMissionStage">
            {stage?.name ?? "--"}
          </span>
        </div>
        <div className={styles.dashRow}>
          <span className={styles.label}>Crew Status:</span>
          <div id="dashCrewStatus">
            <CrewStatusPanel data={crew.data} seconds={seconds} />
          </div>
        </div>
        {orbit ? (
          <div className={styles.dashRow}>
            <span className={styles.label}>Lunar Orbit (Endeavour):</span>
            <span className={styles.value} id="dashLunarOrbit">
              {orbit} of {orbits.data.entries.at(-2)?.orbitNumber}
            </span>
          </div>
        ) : (
          telemetry.data && (
            <div className={styles.dashRow}>
              <span className={styles.label}>Telemetry:</span>
              <div id="dashTelemetry">
                <TelemetryPanel
                  data={telemetry.data}
                  frameRanges={lunarPassages[config.id] ?? []}
                  seconds={seconds}
                />
              </div>
            </div>
          )
        )}
      </div>
      {config.id === "17" && (
        <div>
          <BiometricsPanel config={config} />
        </div>
      )}
    </>
  );
}
