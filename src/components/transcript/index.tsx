import { useRef } from "react";
import { useUtteranceData } from "../../api/useMissionData.js";
import { findClosestUtteranceIndex } from "../../data/utteranceData.js";
import { useMissionStore } from "../../store/missionStore.js";
import { displaySpeakerLabel, utteranceItemId, utteranceTypeClass } from "./model.js";
import { useTextWindow } from "./useTextWindow.js";
import { SeekTimestamp } from "./SeekTimestamp.js";
import styles from "./TranscriptPanel.module.css";
import { speakerClassName } from "./classNames.js";
import { cx } from "../../styles/classNames.js";
import { transcriptBagSegments, type GeoSampleBag } from "../geosamples/data.js";
import { useGeoSampleIndex } from "../geosamples/useGeoSampleData.js";

export function TranscriptPanel({
  config,
  onOpenSampleBag,
}: {
  config: MissionConfig;
  onOpenSampleBag?: (bag: GeoSampleBag) => void;
}) {
  const { data, error } = useUtteranceData(config);
  const geology = useGeoSampleIndex(config);
  const activeIndex = useMissionStore((state) => {
    if (!data) return -1;
    let index = findClosestUtteranceIndex(data, state.seconds);
    // An untimed exchange can inherit one GET, including the recovery after splashdown.
    // Start at its first line so the window doesn't skip the beginning of the exchange.
    while (index > 0 && data.entries[index - 1]?.seconds === data.entries[index]?.seconds) {
      index--;
    }
    return index;
  });
  const seek = useMissionStore((state) => state.seek);
  const root = useRef<HTMLDivElement>(null);
  const active = data?.entries[activeIndex];
  const range = useTextWindow(
    root,
    activeIndex,
    data?.entries.length ?? 0,
    active ? utteranceItemId(active.timeId) : undefined,
    true,
  );

  if (error) return <>failed: {error.message}</>;
  return (
    <div
      className={cx(styles.transcriptContainer, styles.utteranceDiv)}
      id="utteranceDiv"
      ref={root}
    >
      <table id="utteranceTable" className={styles.utteranceTable}>
        <tbody>
          {data?.entries.slice(range.start, range.end + 1).map((entry, offset) => {
            const index = range.start + offset;
            const type = utteranceTypeClass(entry.extra, entry.speaker);
            const speakerStyle = speakerClassName(type);
            const id =
              data.entries[index - 1]?.timeId === entry.timeId
                ? undefined
                : utteranceItemId(entry.timeId);
            return (
              <tr
                id={id}
                className={cx(styles.utterance, speakerStyle)}
                data-timeid={entry.timeId}
                data-index={index}
                key={index}
                style={{ backgroundColor: index === activeIndex ? "#234" : undefined }}
                onClick={() => {
                  seek(entry.seconds);
                }}
              >
                <td className={styles.timestamp}>
                  <SeekTimestamp time={entry.timeStr} />
                </td>
                <td className={cx(styles.who, speakerStyle)} data-testid="transcript-speaker">
                  {displaySpeakerLabel(entry.speaker, config.speakerLabels)}
                </td>
                <td className={cx(styles.spokenwords, speakerStyle)}>
                  {transcriptBagSegments(
                    entry.words,
                    geology.data?.byTimeId.get(entry.timeId) ?? [],
                  ).map((segment, segmentIndex) => {
                    const linkedBag = segment.bag;
                    return linkedBag && onOpenSampleBag ? (
                      <button
                        className={styles.bagLink}
                        type="button"
                        key={`${linkedBag.bagNumber}:${String(segmentIndex)}`}
                        onClick={() => {
                          onOpenSampleBag(linkedBag);
                        }}
                      >
                        {segment.text}
                      </button>
                    ) : (
                      segment.text
                    );
                  })}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
