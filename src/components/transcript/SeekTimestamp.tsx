import styles from "./TranscriptPanel.module.css";

/** Native Enter and Space clicks bubble to the same row handler used by pointer clicks.
 * Keeping the button in its own cell also leaves transcript geology links independent. */
export function SeekTimestamp({ time }: { time: string }) {
  return (
    <button type="button" className={styles.seekTimestamp} aria-label={`Seek to ${time}`}>
      {time}
    </button>
  );
}
