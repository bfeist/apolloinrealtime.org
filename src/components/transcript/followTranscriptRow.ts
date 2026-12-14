import type { RefObject } from "react";

export interface TranscriptAnchor {
  row: HTMLElement;
  top: number;
}

export function followTranscriptRow(
  host: HTMLElement,
  row: HTMLElement,
  inset: number,
  anchor: RefObject<TranscriptAnchor | null> | null,
) {
  const top = (element: HTMLElement) =>
    element.getBoundingClientRect().top - host.getBoundingClientRect().top;
  const previous = anchor?.current;
  const remember = () => {
    if (anchor) anchor.current = { row, top: top(row) };
  };
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
  };
  const align = () => {
    stop();
    host.scrollTop += top(row) - inset;
    remember();
  };

  // Both transcripts replace rows above the viewport as their time window advances.
  // Restore the previous line's visual position before easing to the new one.
  if (
    previous &&
    previous.row !== row &&
    host.contains(previous.row) &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    host.scrollTop += top(previous.row) - previous.top;
    const start = host.scrollTop;
    const distance = top(row) - inset;
    const started = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - started) / 500);
      host.scrollTop = start + (distance * (1 - Math.cos(Math.PI * progress))) / 2;
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    remember();
    frame = requestAnimationFrame(step);
  } else {
    align();
  }

  host.addEventListener("scroll", remember);
  host.addEventListener("wheel", stop, { passive: true });
  host.addEventListener("pointerdown", stop);
  host.addEventListener("keydown", stop);
  window.addEventListener("resize", align);
  document.fonts.addEventListener("loadingdone", align);
  return () => {
    stop();
    host.removeEventListener("scroll", remember);
    host.removeEventListener("wheel", stop);
    host.removeEventListener("pointerdown", stop);
    host.removeEventListener("keydown", stop);
    window.removeEventListener("resize", align);
    document.fonts.removeEventListener("loadingdone", align);
  };
}
