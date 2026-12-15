import { useMemo, useRef } from "react";
import { useTocData } from "../../api/useMissionData.js";
import { findClosestTocIndex } from "../../data/tocData.js";
import { useMissionStore } from "../../store/missionStore.js";
import { useFollowActiveRow } from "../transcript/useFollowActiveRow.js";
import { SeekTimestamp } from "../transcript/SeekTimestamp.js";
import { groupTocEntries, tocItemId } from "./model.js";
import styles from "./TocPanel.module.css";
import { cx } from "../../styles/classNames.js";

export function TocPanel({ config }: { config: MissionConfig }) {
  const { data, error } = useTocData(config);
  const activeIndex = useMissionStore((state) =>
    data ? findClosestTocIndex(data, state.seconds) : -1,
  );
  const seek = useMissionStore((state) => state.seek);
  const root = useRef<HTMLDivElement>(null);
  const active = data?.entries[activeIndex];
  const groups = useMemo(() => groupTocEntries(data?.entries ?? []), [data]);
  useFollowActiveRow(root, active ? tocItemId(active.timeId) : undefined);
  if (error) return <>failed: {error.message}</>;
  return (
    <div className={styles.TOCContainer} ref={root}>
      {groups.map((group, index) => (
        <ul className={cx(styles.TOCli, group.level === 1 ? styles.TOC1 : styles.TOC2)} key={index}>
          {group.items.map((entry, itemIndex) => (
            <li
              className={styles.tocitem}
              id={tocItemId(entry.timeId)}
              data-timeid={entry.timeId}
              key={`${entry.timeId}:${String(itemIndex)}`}
              aria-current={active === entry ? "time" : undefined}
              style={{ background: active === entry ? config.backgroundColorActive : undefined }}
              onClick={() => {
                seek(entry.seconds);
              }}
            >
              <span>
                <SeekTimestamp time={entry.timeStr} />
              </span>
              <span className={styles.TOCItem}>{entry.label}</span>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
