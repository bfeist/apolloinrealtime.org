import { useLayoutEffect, useRef } from "react";
import { followTranscriptRow, type TranscriptAnchor } from "./followTranscriptRow.js";
import type { RefObject } from "react";
import { useMissionStore } from "../../store/missionStore.js";

/** Follow a new time selection once; manual browsing is left alone between selections. */
export function useFollowActiveRow(
  root: RefObject<HTMLElement | null>,
  activeId: string | undefined,
  animate = false,
): void {
  const anchor = useRef<TranscriptAnchor | null>(null);
  const textTab = useMissionStore((state) => state.textTab);
  useLayoutEffect(() => {
    const container = root.current?.parentElement;
    const row = activeId ? document.getElementById(activeId) : null;
    if (!container?.clientHeight || !row) {
      anchor.current = null;
      return;
    }
    return followTranscriptRow(container, row, 24, animate ? anchor : null);
  }, [root, activeId, textTab, animate]);
}
