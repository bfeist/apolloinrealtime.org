import { useRef } from "react";
import { useCommentaryData } from "../../api/useMissionData.js";
import { findClosestCommentaryIndex } from "../../data/commentaryData.js";
import { useMissionStore } from "../../store/missionStore.js";
import { displaySpeakerLabel } from "../transcript/model.js";
import { useTextWindow } from "../transcript/useTextWindow.js";
import { SeekTimestamp } from "../transcript/SeekTimestamp.js";
import { commentaryItemId, defaultAttribution } from "./model.js";
import styles from "../transcript/TranscriptPanel.module.css";
import { cx } from "../../styles/classNames.js";

function rowId(data: CommentaryData, index: number) {
  const timeId = data.entries[index]?.timeId;
  if (!timeId) return undefined;
  const id = commentaryItemId(timeId);
  return data.entries[index - 1]?.timeId === timeId ? id + "-" + String(index) : id;
}

function JournalLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      {children}
    </a>
  );
}

export function CommentaryPanel({ config }: { config: MissionConfig }) {
  const { data, error } = useCommentaryData(config);
  const activeIndex = useMissionStore((state) => {
    if (!data) return -1;
    let index = findClosestCommentaryIndex(data, state.seconds);
    const selected = state.commentaryIndex;
    if (index < 0) return -1;
    const timeId = data.entries[index]?.timeId;
    if (selected !== null && data.entries[selected]?.timeId === timeId) return selected;
    // Begin at the first passage for this GET, including long review exchanges.
    while (index > 0 && data.entries[index - 1]?.timeId === timeId) index--;
    return index;
  });
  const seek = useMissionStore((state) => state.seek);
  const root = useRef<HTMLDivElement>(null);
  const active = data?.entries[activeIndex];
  const range = useTextWindow(
    root,
    activeIndex,
    data?.entries.length ?? 0,
    data && rowId(data, activeIndex),
  );
  if (error) return <>failed: {error.message}</>;
  return (
    <div className={styles.commentaryContainer} ref={root}>
      <table id="commentaryTable" className={styles.commentaryTable}>
        <tbody>
          {data?.entries.slice(range.start, range.end + 1).map((entry, offset) => {
            const index = range.start + offset;
            const id = rowId(data, index);
            const speaker = displaySpeakerLabel(entry.speaker, config.speakerLabels);
            // Many journal quotations already introduce the speaker by name.
            const showSpeaker =
              speaker !== "" && !(entry.sourceUrl && entry.text.startsWith(speaker));
            const attribution = defaultAttribution(entry);
            return (
              <tr
                id={id}
                className={cx(styles.commentary, styles.uttPao)}
                data-timeid={entry.timeId}
                key={index}
                aria-current={active === entry ? "time" : undefined}
                style={{ backgroundColor: active === entry ? "#3b3b6e" : undefined }}
                onClick={() => {
                  seek(entry.seconds, undefined, index);
                }}
              >
                <td className={styles.timestamp}>
                  <SeekTimestamp time={entry.timeStr} />
                </td>
                {showSpeaker && <td className={styles.who}>{speaker}</td>}
                <td
                  className={cx(styles.spokenwords, speaker === "" && styles.comSupport)}
                  colSpan={showSpeaker ? undefined : 2}
                >
                  {entry.parts?.map((part, i) =>
                    part.href ? (
                      <JournalLink key={i} href={part.href}>
                        {part.text}
                      </JournalLink>
                    ) : (
                      part.text
                    ),
                  ) ?? entry.text}
                  {attribution !== "" && (
                    <span className={styles.attribution}>
                      {entry.sourceUrl ? (
                        <JournalLink href={entry.sourceUrl}>{attribution}</JournalLink>
                      ) : (
                        attribution
                      )}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
