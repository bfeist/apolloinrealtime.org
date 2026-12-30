import { useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useMissionStore } from "../../store/missionStore.js";
import { loadVehicle, type Vehicle } from "./markers.js";
import {
  loadRaster,
  loadSurface,
  nearby,
  type Raster,
  type Surface,
  type Layer,
} from "./terrain.js";
import { frameAt, type FollowTarget, type Tracks, type Location } from "./tracks.js";
import { loadExposures, photosAt } from "./photos.js";
import { secondsToTimeStr } from "../../shell/clock.js";
import { photoInterval, photoSequence } from "./photoMode.js";
import { loadScan } from "./photoView.js";
import { createViewer } from "./viewer.js";
import styles from "./surface.module.css";

const fixedLander: Tracks = { CDR: [], LMP: [], Rover: [] };

interface PhotoControls {
  photoMode: boolean;
  setPhotoMode: (enabled: boolean) => void;
}

export default function SurfaceView({
  root,
  walking,
  photoRoot,
  photoMode,
  setPhotoMode,
  eva,
  preview,
}: PhotoControls & {
  root: string;
  walking: boolean;
  photoRoot: string | undefined;
  eva: number | null;
  preview: number | null;
}) {
  const query = useQuery({
    queryKey: ["surface", root],
    queryFn: ({ signal }) => loadSurface(root, signal, walking),
  });
  const tracks =
    eva === null || (photoRoot && [0, 4, 5].includes(eva))
      ? fixedLander
      : query.data?.tracks.get(eva);
  if (query.isPending) return <p className={styles.message}>Loading LROC terrain…</p>;
  if (!query.data || !tracks)
    return (
      <div className={styles.message} role="alert">
        Lunar terrain or traverse data unavailable.
        <button
          type="button"
          onClick={() => {
            void query.refetch();
          }}
        >
          Retry
        </button>
      </div>
    );
  return (
    <Terrain
      photoRoot={photoRoot}
      photoMode={photoMode}
      setPhotoMode={setPhotoMode}
      photoEva={photoRoot ? eva : null}
      surface={query.data}
      tracks={tracks}
      root={root}
      preview={preview}
    />
  );
}

function useTiles(
  root: string,
  surface: Surface,
  layer: Layer | undefined,
  center: Location,
  radius: number,
) {
  const tiles = layer ? nearby(layer, center, radius) : [];
  const rasters = useQueries({
    queries: tiles.map(({ name }) => ({
      queryKey: ["surface", root, name],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        loadRaster(root, name, layer?.heightSide ?? 0, surface.map, signal),
      gcTime: 30000,
    })),
  });
  const ready = new Map<number, Raster>();
  tiles.forEach(({ index }, i) => {
    const tile = rasters[i]?.data;
    if (tile) ready.set(index, tile);
  });
  return { ready, failed: rasters.some((r) => r.isError) };
}

function useVehicle(name: Vehicle, enabled = true) {
  return useQuery({
    queryKey: ["surface", "model", name],
    enabled,
    queryFn: ({ signal }) => loadVehicle(name, signal),
    structuralSharing: false,
  }).data;
}

function useScan(root: string | undefined, id: string | undefined) {
  return useQuery({
    queryKey: ["surface", root, id],
    queryFn: root && id ? ({ signal }) => loadScan(`${root}/${id}.jpg`, signal) : skipToken,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

function Terrain({
  photoEva,
  photoRoot,
  photoMode,
  setPhotoMode,
  surface,
  tracks,
  root,
  preview,
}: PhotoControls & {
  photoEva: number | null;
  photoRoot: string | undefined;
  surface: Surface;
  tracks: Tracks;
  root: string;
  preview: number | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const print = useRef<HTMLElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<FollowTarget | null>(null);
  const [failed, setFailed] = useState(false);
  const rover = useVehicle("Rover", !surface.walking);
  const lander = useVehicle("LM");
  const get = useMissionStore((s) => preview ?? s.seconds);
  const frame = frameAt(tracks, get, selected);
  const photos = useQuery({
    queryKey: ["surface", "15", "photos"],
    enabled: !!photoRoot,
    queryFn: ({ signal }) => loadExposures(signal),
  });
  const [showPoints, setShowPoints] = useState(true);
  const [chosen, setChosen] = useState<string>();
  const exposures = useMemo(
    () => (photoEva === null ? [] : photosAt(photos.data ?? [], photoEva, get)),
    [photoEva, photos.data, get],
  );
  const fields = exposures.filter(
    (p) => p.view && Math.hypot(p.x - frame.center.x, p.z - frame.center.z) < 200,
  );
  const focus = fields.find((p) => p.id === chosen) ?? fields.at(-1);
  const [opacity, setOpacity] = useState(100);
  const [printWidth, setPrintWidth] = useState<number>();
  const resize = useRef<{ x: number; y: number; width: number } | null>(null);
  const seek = useMissionStore((s) => s.seek);
  const photoSeek = useMissionStore((s) => s.photoSeek);
  const sequence = photoSequence(
    photos.data ?? [],
    get,
    preview === null ? photoSeek?.photoId : undefined,
  );
  // Manual camera browsing stays local and leaves the mission clock alone.
  const manual = chosen && focus?.id === chosen ? focus : undefined;
  if (chosen && !manual && preview === null) setChosen(undefined);
  const current = photoMode
    ? sequence.current?.eva === photoEva
      ? sequence.current
      : undefined
    : manual;
  const manualIndex = manual ? fields.indexOf(manual) : -1;
  const previous = photoMode ? sequence.previous : fields[manualIndex - 1];
  const next = photoMode ? sequence.next : fields[manualIndex + 1];
  const { previousAt, nextAt } = sequence;
  const since = previousAt === undefined ? undefined : photoInterval(Math.floor(get - previousAt));
  const until = nextAt === undefined ? undefined : photoInterval(nextAt - get);
  const step = preview === null && !!current && current.id === photoSeek?.photoId;
  const lens = current?.view ? current : undefined;
  const inset = current && !current.view ? current : undefined;
  const point = inset && inset.mount !== "disputed" ? inset : undefined;
  const scanRoot = photoRoot && photoRoot + (photoMode ? "/1024" : "/4175");
  const scan = useScan(scanRoot, current?.id);
  // Keep just the incoming scan decoded for closely spaced panoramas.
  useScan(
    scanRoot,
    photoMode && preview === null && nextAt !== undefined && nextAt - get <= 5
      ? next?.id
      : undefined,
  );
  function changeMode(enabled: boolean) {
    setChosen(undefined);
    setPhotoMode(enabled);
    if (enabled) {
      setOpacity(100);
      canvas.current?.scrollIntoView({ block: "nearest" });
    }
    canvas.current?.focus({ preventScroll: true });
  }
  const labels = surface.walking
    ? { CDR: "Armstrong", LMP: "Aldrin", LM: "Eagle", Rover: "Rover" }
    : { CDR: "Scott", LMP: "Irwin", LM: "Falcon", Rover: "Rover" };
  const visible = (Object.keys(frame.markers) as FollowTarget[]).filter(
    (name) => frame.markers[name],
  );
  const detail = useTiles(root, surface, surface.detail, point ?? lens ?? frame.center, 450);
  const valley = useTiles(
    root,
    surface,
    surface.layer,
    point ?? lens ?? frame.center,
    surface.walking ? 450 : 950,
  );
  useEffect(() => {
    const element = canvas.current;
    if (!element || !overlay.current || failed) return;
    const lost = () => {
      setFailed(true);
    };
    element.addEventListener("webglcontextlost", lost);
    try {
      viewer.current = createViewer(element, overlay.current, surface);
    } catch {
      setFailed(true);
    }
    return () => {
      element.removeEventListener("webglcontextlost", lost);
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [surface, failed]);
  useEffect(() => {
    if (rover) viewer.current?.setVehicle("Rover", rover);
    if (lander) viewer.current?.setVehicle("LM", lander);
  }, [surface, rover, lander]);
  useEffect(() => {
    viewer.current?.update(
      point ? { ...frame, center: point } : frame,
      valley.ready,
      detail.ready,
      inset ? (point ? [point] : []) : showPoints ? exposures : [],
      point?.id ?? focus?.id,
    );
  }, [frame, valley.ready, detail.ready, showPoints, exposures, focus, inset, point]);

  useEffect(() => {
    viewer.current?.viewPhoto(
      current,
      lens ? scan.data : undefined,
      opacity / 100,
      photoMode,
      step,
      point ? print.current : null,
    );
  }, [surface, current, lens, point, scan.data, opacity, photoMode, step]);

  if (failed)
    return (
      <p className={styles.message} role="alert">
        3D terrain requires WebGL 2. Check your browser’s graphics settings.
      </p>
    );
  return (
    <div
      className={styles.view}
      onKeyDownCapture={(event) => {
        if ((lens || photoMode) && event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          changeMode(false);
        }
      }}
    >
      <canvas
        className={styles.terrain}
        ref={canvas}
        tabIndex={0}
        aria-label={
          lens
            ? `3D lunar terrain. Estimated camera position of ${lens.person} for ${lens.id}. Drag or use arrow keys to look around, plus and minus to zoom, Escape to return to orbit.`
            : point
              ? `3D lunar terrain. Estimated photo location of ${point.person} for ${point.id}. Use arrow keys to orbit, plus and minus to zoom, Escape to exit Photo mode.`
              : `3D lunar terrain. Following ${labels[frame.target]}. Click a marker or press Enter to change target, Escape for automatic tracking. Use arrow keys to orbit, plus and minus to zoom.`
        }
        aria-description={lens ? undefined : visible.map((name) => labels[name]).join(", ")}
        onPointerDown={({ currentTarget, isPrimary, button, pointerId, clientX, clientY }) => {
          currentTarget.style.cursor = "";
          press.current =
            isPrimary && button === 0 ? { id: pointerId, x: clientX, y: clientY } : null;
        }}
        onPointerMove={({ currentTarget, buttons, pointerType, clientX, clientY }) => {
          const start = press.current;
          if (start && Math.hypot(clientX - start.x, clientY - start.y) > 5) press.current = null;
          if (!point && !buttons && pointerType === "mouse") {
            currentTarget.style.cursor = viewer.current?.pick(clientX, clientY, 9) ? "pointer" : "";
          }
        }}
        onPointerCancel={() => {
          press.current = null;
        }}
        onPointerUp={({ pointerId, pointerType, clientX, clientY }) => {
          const start = press.current;
          press.current = null;
          if (start?.id !== pointerId || Math.hypot(clientX - start.x, clientY - start.y) > 5)
            return;
          if (point) return;
          const name = viewer.current?.pick(clientX, clientY, pointerType === "touch" ? 16 : 9);
          if (name) setSelected(name);
        }}
        onKeyDown={(event) => {
          const v = viewer.current;
          if (!v) return;
          switch (event.key) {
            case "Enter":
              if (lens || point) v.reset();
              else
                setSelected(visible[(visible.indexOf(frame.target) + 1) % visible.length] ?? null);
              break;
            case "Escape":
              setSelected(null);
              break;
            case "ArrowLeft":
              v.turn(0.12, 0);
              break;
            case "ArrowRight":
              v.turn(-0.12, 0);
              break;
            case "ArrowUp":
              v.turn(0, 0.12);
              break;
            case "ArrowDown":
              v.turn(0, -0.12);
              break;
            case "+":
            case "=":
              v.zoom(0.75);
              break;
            case "-":
              v.zoom(1.33);
              break;
            default:
              return;
          }
          event.preventDefault();
          event.stopPropagation();
        }}
      />
      <canvas className={styles.overlay} ref={overlay} aria-hidden="true" />
      {!surface.horizon && <div className={styles.warning}>Distant terrain unavailable</div>}
      {(valley.failed || detail.failed) && (
        <div className={styles.warning}>
          {valley.failed
            ? "Using overview for missing tiles"
            : "Using valley imagery for missing tiles"}
        </div>
      )}
      {photoRoot && photos.isError && (
        <div className={styles.warning}>Photo positions unavailable</div>
      )}
      {photoRoot && !!photos.data?.length && (
        <div className={styles.photos}>
          <button
            type="button"
            aria-pressed={photoMode}
            title="Follow all surface photos during mission playback (Escape to exit)"
            onClick={() => {
              changeMode(!photoMode);
            }}
          >
            Photo mode
          </button>
          {manual && (
            <button
              type="button"
              title="Return to the previous orbit (Escape)"
              onClick={() => {
                changeMode(false);
              }}
            >
              ← Back to orbit
            </button>
          )}
          {photoMode || manual ? (
            <div className={styles.sequence}>
              {([previous, next] as const).map((photo, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={i === 0 ? "Previous surface photo" : "Next surface photo"}
                  aria-description={
                    photoMode
                      ? i === 0
                        ? since && `${since} ago`
                        : until && `In ${until}`
                      : undefined
                  }
                  title={
                    photo &&
                    `${photoMode ? "Seek to" : "View"} ${photo.id} · ${secondsToTimeStr(photo.get)}`
                  }
                  disabled={!photo}
                  onClick={() => {
                    if (!photo) return;
                    // Editing GET on the stacked phone page can leave only
                    // the toolbar in sight. Bring the whole scan back on a step.
                    canvas.current?.scrollIntoView({ block: "nearest" });
                    if (photoMode) seek(photo.get, photo.id);
                    else setChosen(photo.id);
                  }}
                >
                  {photoMode && i === 1 && until && <span>{until}</span>}
                  <span aria-hidden="true">{i === 0 ? "‹" : "›"}</span>
                  {photoMode && i === 0 && since && <span>{since}</span>}
                </button>
              ))}
              <span>
                {current?.id ?? (next ? `Next ${secondsToTimeStr(next.get)}` : "End of photos")}
              </span>
            </div>
          ) : (
            exposures.length > 0 && (
              <button
                type="button"
                aria-pressed={showPoints}
                title="Show estimated photo locations and known viewing directions"
                onClick={() => {
                  setShowPoints(!showPoints);
                }}
              >
                <svg
                  width="16"
                  height="14"
                  viewBox="0 0 20 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path d="M2 4h4l1.5-2.5h5L14 4h4v10.5H2z" />
                  <circle cx="10" cy="9" r="3" />
                </svg>
                Photo markers
              </button>
            )
          )}
          {!photoMode && showPoints && focus && !lens && (
            <button
              type="button"
              className={styles.enter}
              title={`View ${focus.id} from ${focus.person}’s estimated camera position`}
              onClick={() => {
                setChosen(focus.id);
                canvas.current?.focus({ preventScroll: true });
                setOpacity(100);
              }}
            >
              Camera view
            </button>
          )}
        </div>
      )}
      {inset && scan.data && (
        <figure ref={print} className={styles.print} style={{ width: printWidth }}>
          <img
            src={scan.data.src}
            crossOrigin="anonymous"
            draggable={false}
            alt={`Surface photograph ${inset.id}`}
          />
          <figcaption>
            <button
              type="button"
              aria-label={printWidth === undefined ? "Enlarge surface photo" : "Reset photo size"}
              title="Drag to resize or click to toggle photo size"
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                const width = event.currentTarget.closest("figure")?.offsetWidth;
                if (!width) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                resize.current = { x: event.clientX, y: event.clientY, width };
              }}
              onPointerMove={(event) => {
                const start = resize.current;
                if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const dx = start.x - event.clientX;
                const dy = event.clientY - start.y;
                if (Math.hypot(dx, dy) < 4) return;
                setPrintWidth(Math.max(0, start.width + (Math.abs(dx) > Math.abs(dy) ? dx : dy)));
              }}
              onPointerCancel={() => {
                resize.current = null;
              }}
              onClick={(event) => {
                const start = resize.current;
                resize.current = null;
                if (
                  start &&
                  event.detail &&
                  Math.hypot(start.x - event.clientX, start.y - event.clientY) >= 4
                )
                  return;
                setPrintWidth((width) => (width === undefined ? 720 : undefined));
              }}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2 9v5h5M9 2h5v5M2 14 14 2" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <span>
              {inset.person} · {point ? "Direction unknown" : "Location unknown"}
            </span>
          </figcaption>
        </figure>
      )}
      {current && (!scan.data || lens) && (
        <div className={styles.compare}>
          {lens && (
            <span>
              {lens.person} ·{" "}
              {lens.mount === "hatch"
                ? "LM hatch"
                : lens.mount === "window"
                  ? "LM window"
                  : lens.mount === "rover"
                    ? "Rover"
                    : "Surface"}{" "}
              ·{" "}
              {lens.view?.shadow
                ? "Shadow estimate"
                : lens.view?.approximate
                  ? "Approximate"
                  : "Estimated"}
            </span>
          )}
          {scan.data ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  setOpacity(0);
                }}
                aria-pressed={opacity === 0}
              >
                Terrain
              </button>
              <input
                type="range"
                min="0"
                max="100"
                value={opacity}
                aria-label="Photo opacity"
                aria-valuetext={`${String(opacity)}%`}
                onChange={(e) => {
                  setOpacity(e.target.valueAsNumber);
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setOpacity(100);
                }}
                aria-pressed={opacity === 100}
              >
                Photo
              </button>
            </div>
          ) : scan.isError ? (
            <button type="button" onClick={() => void scan.refetch()}>
              Photo unavailable · Retry
            </button>
          ) : (
            <span role="status">Loading photo…</span>
          )}
        </div>
      )}
      <div className={styles.controls}>
        <button type="button" aria-label="Zoom in" onClick={() => viewer.current?.zoom(0.65)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => viewer.current?.zoom(1 / 0.65)}>
          −
        </button>
        <button
          type="button"
          aria-label={lens ? "Recenter photo" : "Reset view"}
          title={lens ? "Recenter photo" : "Reset view and resume automatic tracking"}
          onClick={() => {
            if (!lens) setSelected(null);
            viewer.current?.reset();
          }}
        >
          ↺
        </button>
      </div>
    </div>
  );
}
