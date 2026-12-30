import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFollowActiveRow } from "./useFollowActiveRow.js";

interface TranscriptWindow {
  center: number;
  start: number;
  end: number;
}

/** A small row window keeps long transcripts responsive. Scrolling expands
 * it in either direction; the next mission-time selection recenters it. */
export function useTextWindow(
  root: React.RefObject<HTMLDivElement | null>,
  activeIndex: number,
  count: number,
  activeId: string | undefined,
  animate = false,
) {
  const [rowWindow, setRowWindow] = useState<TranscriptWindow>({ center: -2, start: 0, end: -1 });
  const range =
    rowWindow.center === activeIndex
      ? rowWindow
      : {
          center: activeIndex,
          start: Math.max(0, activeIndex - 50),
          end: Math.min(count - 1, activeIndex + 50),
        };
  const suppressScroll = useRef(false);
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const container = root.current?.parentElement;
    suppressScroll.current = true;
    const anchor = prependAnchor.current;
    if (container && anchor)
      container.scrollTop = anchor.top + container.scrollHeight - anchor.height;
    prependAnchor.current = null;
    const frame = requestAnimationFrame(() => {
      suppressScroll.current = false;
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [root, range.start, range.end, activeIndex]);
  useFollowActiveRow(root, activeId, animate);

  useEffect(() => {
    const container = root.current?.parentElement;
    if (!container || !count) return;
    const extendWindow = (): void => {
      if (suppressScroll.current) return;
      const nearTop = container.scrollTop < 200;
      const nearBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight < 200;
      const start = nearTop ? Math.max(0, range.start - 50) : range.start;
      const end = nearBottom ? Math.min(count - 1, range.end + 50) : range.end;
      if (start === range.start && end === range.end) return;
      if (start < range.start)
        prependAnchor.current = { height: container.scrollHeight, top: container.scrollTop };
      setRowWindow({ center: activeIndex, start, end });
    };
    container.addEventListener("scroll", extendWindow);
    return () => {
      container.removeEventListener("scroll", extendWindow);
    };
  }, [root, count, activeIndex, range.start, range.end]);

  return range;
}
