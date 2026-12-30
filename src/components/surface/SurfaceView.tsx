import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
import { loadExposures, photosAt, type SurfacePhoto } from "./photos.js";
import { secondsToTimeStr } from "../../shell/clock.js";
import { photoInterval, photoSequence } from "./photoMode.js";
import { loadScan } from "./photoView.js";
import { createViewer } from "./viewer.js";
import type { VideoClip } from "../../data/videoClips.js";
import { loadTv, tvAt } from "./tv.js";
import { cx } from "../../styles/classNames.js";
import controls from "../../styles/controls.module.css";
import styles from "./surface.module.css";

const fixedLander: Tracks = { CDR: [], LMP: [], Rover: [] };

export type PhotoDisplay = "full" | "overview" | "hidden";

function PhotoModeLabel({ exit = false }: { exit?: boolean }) {
  return (
    <>
      <svg
        width="16"
        height="16"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M10 2h8v16h-8" />
        <path d={exit ? "M14 10H2m5-5-5 5 5 5" : "M2 10h12m-5-5 5 5-5 5"} />
      </svg>
      {exit ? "Exit 3D" : "View 3D"}
    </>
  );
}

interface PhotoControls {
  videoRoot: string | undefined;
  clips: readonly VideoClip[] | undefined;
  photoDisplay: PhotoDisplay;
  setPhotoDisplay: (display: PhotoDisplay) => void;
}

export default function SurfaceView({
  root,
  videoRoot,
  clips,
  walking,
  photoRoot,
  photoDisplay,
  setPhotoDisplay,
  eva,
  preview,
}: PhotoControls & {
  root: string;
  walking: boolean;
  photoRoot: string | undefined;
  eva: number;
  preview: number | null;
}) {
  const query = useQuery({
    queryKey: ["surface", root],
    queryFn: ({ signal }) => loadSurface(root, signal, walking),
  });
  const tracks = photoRoot && [0, 4, 5].includes(eva) ? fixedLander : query.data?.tracks.get(eva);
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
      videoRoot={videoRoot}
      clips={clips}
      photoDisplay={photoDisplay}
      setPhotoDisplay={setPhotoDisplay}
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

// Track new items even in the active mode so leaving it never replays a cue.
function useAvailabilityFlash(item: string | number | undefined, selected: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  const previous = useRef<string | number | undefined>(undefined);
  useEffect(() => {
    const changed = previous.current !== item;
    previous.current = item;
    if (!changed || selected || item === undefined || !button.current) return;
    // The original Commentary tab alternates blue and grey for one second.
    const highlight = {
      backgroundColor: "#7bbfd8",
      borderRightColor: "#5d99b1",
      borderBottomColor: "#5d99b1",
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cue = reduced
      ? button.current.animate([highlight, highlight], 1000)
      : button.current.animate([{}, highlight, {}], {
          duration: 200,
          iterations: 5,
          easing: "steps(2, start)",
        });
    return () => {
      cue.cancel();
    };
  }, [item, selected]);
  return button;
}

function Terrain({
  videoRoot,
  clips,
  photoEva,
  photoRoot,
  photoDisplay,
  setPhotoDisplay,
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
  const shrink = useRef<HTMLButtonElement>(null);
  const print = useRef<HTMLElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<FollowTarget | null>(null);
  const [failed, setFailed] = useState(false);
  const rover = useVehicle("Rover", !surface.walking);
  const lander = useVehicle("LM");
  const seconds = useMissionStore((s) => s.seconds);
  const get = preview ?? seconds;
  const [watch, setWatch] = useState(() => useMissionStore.getState().surfaceMode === "tv");
  const [trail, setTrail] = useState(true);
  const [follow, setFollow] = useState(true);
  const [tvLabel, setTvLabel] = useState("");
  const playing = useMissionStore((s) => watch && s.playing);
  const tv = useQuery({
    queryKey: ["surface", "15", "tv"],
    // Read only the pose index outside TV mode. The decoder stays idle.
    enabled: !!videoRoot,
    queryFn: ({ signal }) => loadTv(signal),
    staleTime: Infinity,
  });
  const playback = useMemo(
    () => tvAt(videoRoot ? (tv.data ?? []) : [], clips ?? [], seconds),
    [videoRoot, tv.data, clips, seconds],
  );
  const hover = useMemo(
    () => (watch && preview !== null ? tvAt(tv.data ?? [], clips ?? [], preview) : undefined),
    [watch, tv.data, clips, preview],
  );
  const { session, previous: priorSite, next: nextSite, jump } = hover ?? playback;
  const frame = frameAt(tracks, get, selected);
  const photos = useQuery({
    queryKey: ["surface", "15", "photos"],
    enabled: !!photoRoot,
    queryFn: ({ signal }) => loadExposures(signal),
  });
  const [showPoints, setShowPoints] = useState(true);
  const exposures = useMemo(
    () => (photoEva === null ? [] : photosAt(photos.data ?? [], photoEva, get)),
    [photoEva, photos.data, get],
  );
  const [opacity, setOpacity] = useState(100);
  const [printSize, setPrintSize] = useState<{ width: number; original: number }>();
  const resize = useRef<{ x: number; y: number; width: number } | null>(null);
  const seek = useMissionStore((s) => s.seek);
  const photoSeek = useMissionStore((s) => s.photoSeek);
  const livePhotos = photoSequence(photos.data ?? [], seconds, photoSeek?.photoId);
  const sequence = preview === null ? livePhotos : photoSequence(photos.data ?? [], preview);
  const { previous, next, previousAt, nextAt } = sequence;
  const active = sequence.current?.eva === photoEva ? sequence.current : undefined;
  const mode = watch ? "tv" : photoDisplay === "hidden" ? "overview" : "photos";
  const setSurfaceMode = useMissionStore((s) => s.setSurfaceMode);
  useLayoutEffect(() => {
    if (!videoRoot) return;
    setSurfaceMode(mode);
    return () => {
      setSurfaceMode(null);
    };
  }, [mode, videoRoot, setSurfaceMode]);
  // A navigator hover can change the displayed EVA, photo and TV direction.
  // Only committed mission time should announce new material.
  const photosButton = useAvailabilityFlash(livePhotos.current?.id, mode === "photos");
  const tvButton = useAvailabilityFlash(playback.runStart, watch);
  const current = mode === "photos" ? active : undefined;
  const lens = photoDisplay === "full" && current?.view ? current : undefined;
  const inset = lens ? undefined : current;
  const point = inset && inset.mount !== "disputed" ? inset : undefined;
  const overview = photoDisplay === "overview";
  const focus = active?.mount !== "disputed" ? (active ?? exposures.at(-1)) : undefined;
  const since = previousAt === undefined ? undefined : photoInterval(Math.floor(get - previousAt));
  const until = nextAt === undefined ? undefined : photoInterval(nextAt - get);
  const step = preview === null && !!current && current.id === photoSeek?.photoId;
  const scanRoot = photoRoot && photoRoot + "/1024";
  const scan = useScan(scanRoot, current?.id);
  // Keep just the incoming scan decoded for closely spaced panoramas.
  useScan(
    scanRoot,
    mode === "photos" && preview === null && nextAt !== undefined && nextAt - get <= 5
      ? next?.id
      : undefined,
  );
  function seekTv(start: number) {
    canvas.current?.scrollIntoView({ block: "nearest" });
    seek(Math.ceil(start));
  }
  function showOverview() {
    setWatch(false);
    setPhotoDisplay("hidden");
    setPrintSize(undefined);
    canvas.current?.focus({ preventScroll: true });
  }
  function showPhoto(photo?: SurfacePhoto) {
    setWatch(false);
    if (photo) seek(photo.get, photo.id);
    setPrintSize(undefined);
    setPhotoDisplay("full");
    setOpacity(100);
    canvas.current?.scrollIntoView({ block: "nearest" });
    canvas.current?.focus({ preventScroll: true });
  }
  const hide = !current || (overview && (!printSize || printSize.width <= printSize.original));
  function closePhoto() {
    setPhotoDisplay(hide ? "hidden" : "overview");
    setPrintSize(undefined);
    canvas.current?.focus({ preventScroll: true });
  }
  const action = lens ? "Exit 3D photo view" : hide ? "Hide surface photo" : "Make photo smaller";
  const photoButton = (
    <button
      type="button"
      ref={lens ? shrink : null}
      className={lens ? styles.photoMode : styles.close}
      aria-label={action}
      title={current ? `${action} (Escape)` : action}
      onClick={closePhoto}
    >
      {lens ? (
        <PhotoModeLabel exit />
      ) : hide ? (
        "×"
      ) : (
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M18 2l-6 6m0-6v6h6M2 18l6-6m0 6v-6H2" />
        </svg>
      )}
    </button>
  );
  const scanImage = inset && scan.data && (
    <img
      src={scan.data.src}
      crossOrigin="anonymous"
      draggable={false}
      alt={`Surface photograph ${inset.id}`}
    />
  );
  const labels = surface.walking
    ? { CDR: "Armstrong", LMP: "Aldrin", LM: "Eagle", Rover: "Rover" }
    : { CDR: "Scott", LMP: "Irwin", LM: "Falcon", Rover: "Rover" };
  const visible = (Object.keys(frame.markers) as FollowTarget[]).filter(
    (name) => frame.markers[name],
  );
  const tileCenter =
    (watch && session && !session.moving ? session : undefined) ?? point ?? lens ?? frame.center;
  const detail = useTiles(root, surface, surface.detail, tileCenter, 450);
  const valley = useTiles(root, surface, surface.layer, tileCenter, surface.walking ? 450 : 950);
  useEffect(() => {
    const element = canvas.current;
    if (!element || !overlay.current || failed) return;
    const lost = () => {
      setFailed(true);
    };
    element.addEventListener("webglcontextlost", lost);
    try {
      viewer.current = createViewer(element, overlay.current, surface, videoRoot);
    } catch {
      setFailed(true);
    }
    return () => {
      element.removeEventListener("webglcontextlost", lost);
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [surface, failed, videoRoot]);
  useEffect(() => {
    if (rover) viewer.current?.setVehicle("Rover", rover);
    if (lander) viewer.current?.setVehicle("LM", lander);
  }, [surface, rover, lander]);
  useEffect(() => {
    viewer.current?.update(
      point ? { ...frame, center: point } : frame,
      valley.ready,
      detail.ready,
      watch ? [] : showPoints ? exposures : point ? [point] : [],
      focus?.id,
    );
  }, [frame, valley.ready, detail.ready, showPoints, exposures, focus, point, watch]);

  useEffect(() => {
    viewer.current?.viewPhoto(
      current,
      lens ? { image: scan.data, shrink: shrink.current } : undefined,
      opacity / 100,
      step,
      point ? print.current : null,
    );
  }, [surface, current, lens, point, scan.data, opacity, step]);

  useEffect(() => {
    viewer.current?.viewTv(
      watch && (session || playback.session)
        ? {
            playback,
            preview: hover,
            playing,
            trail,
            follow,
            status: setTvLabel,
            explore: () => {
              setFollow(false);
            },
          }
        : undefined,
    );
  }, [watch, session, playback, hover, playing, trail, follow, surface]);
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
        if (watch && event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          setWatch(false);
          return;
        }
        if (current && event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          closePhoto();
        }
      }}
    >
      <canvas
        className={styles.terrain}
        ref={canvas}
        tabIndex={0}
        aria-label={
          watch
            ? `Lunar surface television. Drag to explore, use plus and minus to zoom, Escape to return to ${photoDisplay === "hidden" ? "the overview" : "photos"}.`
            : lens
              ? `3D lunar terrain. Estimated camera position of ${lens.person} for ${lens.id}. Drag or use arrow keys to look around, plus and minus to zoom, Escape for photo overview.`
              : point
                ? `3D lunar terrain. Estimated photo location of ${point.person} for ${point.id}. Use arrow keys to orbit, plus and minus to zoom, Escape to step out of the photo.`
                : `3D lunar terrain. Following ${labels[frame.target]}. Click a marker or press Enter to change target, Escape for automatic tracking. Use arrow keys to orbit, plus and minus to zoom.`
        }
        aria-description={lens ? undefined : visible.map((name) => labels[name]).join(", ")}
        onPointerDown={({ currentTarget, isPrimary, button, pointerId, clientX, clientY }) => {
          currentTarget.style.cursor = "";
          currentTarget.title = "";
          press.current =
            isPrimary && button === 0 ? { id: pointerId, x: clientX, y: clientY } : null;
        }}
        onPointerMove={({ currentTarget, buttons, pointerType, clientX, clientY }) => {
          const start = press.current;
          if (start && Math.hypot(clientX - start.x, clientY - start.y) > 5) press.current = null;
          if (!buttons && pointerType === "mouse") {
            const hit = viewer.current?.pick(clientX, clientY, 9);
            currentTarget.style.cursor =
              hit && (!point || typeof hit !== "string") ? "pointer" : "";
            currentTarget.title =
              hit && typeof hit !== "string"
                ? `Seek to ${hit.id} · ${secondsToTimeStr(hit.get)}`
                : "";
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
          const hit = viewer.current?.pick(clientX, clientY, pointerType === "touch" ? 16 : 9);
          if (!hit) return;
          if (typeof hit !== "string") showPhoto(hit);
          else if (!point) setSelected(hit);
        }}
        onKeyDown={(event) => {
          const v = viewer.current;
          if (!v) return;
          switch (event.key) {
            case "Enter":
              if (watch) setFollow(true);
              else if (lens || point) v.reset();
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
      {!watch && photoRoot && photos.isError && (
        <div className={styles.warning}>Photo positions unavailable</div>
      )}
      {videoRoot && (
        <div
          className={cx(styles.modes, controls.airtButtonRow)}
          role="group"
          aria-label="Follow mission time"
        >
          <button
            type="button"
            className={cx(controls.airtAppTab, mode === "overview" && controls.isActive)}
            aria-pressed={mode === "overview"}
            title="Return to the terrain and traverse"
            onClick={showOverview}
          >
            Overview
          </button>
          <button
            type="button"
            className={cx(controls.airtAppTab, mode === "photos" && controls.isActive)}
            ref={photosButton}
            aria-pressed={mode === "photos"}
            onClick={() => {
              showPhoto();
            }}
          >
            Photos
          </button>
          <button
            type="button"
            className={cx(
              controls.airtAppTab,
              watch && controls.isActive,
              !watch && playback.runStart !== undefined && styles.tvAvailable,
            )}
            ref={tvButton}
            aria-pressed={watch}
            onClick={() => {
              canvas.current?.scrollIntoView({ block: "nearest" });
              setWatch(true);
            }}
          >
            TV
          </button>
        </div>
      )}
      {watch && (
        <>
          <div className={styles.tvInfo}>
            <button
              type="button"
              disabled={!priorSite}
              aria-label="Previous TV position"
              title={priorSite?.name}
              onClick={() => {
                if (priorSite) seekTv(priorSite.start);
              }}
            >
              ‹
            </button>
            <div>
              <strong>
                {session
                  ? session.name
                  : tv.isError
                    ? "TV index unavailable"
                    : tv.isPending
                      ? "Loading TV…"
                      : "No surface TV"}
              </strong>
              {session && (
                <span
                  title={
                    secondsToTimeStr(Math.floor(session.start)) +
                    " – " +
                    secondsToTimeStr(Math.floor(session.end))
                  }
                >
                  {photoInterval(session.end - get)} {session.moving ? "left" : "left here"}
                </span>
              )}
              {session && (
                <progress
                  aria-label="TV session"
                  value={get - session.start}
                  max={session.end - session.start}
                />
              )}
            </div>
            <button
              type="button"
              disabled={!nextSite}
              aria-label="Next TV position"
              title={nextSite?.name}
              onClick={() => {
                if (nextSite) seekTv(nextSite.start);
              }}
            >
              ›
            </button>
          </div>
          <div className={styles.compare}>
            <span>
              {session
                ? tvLabel
                : nextSite
                  ? "Next TV · " + secondsToTimeStr(Math.ceil(nextSite.start))
                  : "Surface TV"}
            </span>
            <div>
              <button
                type="button"
                aria-pressed={follow}
                title="Keep the broadcast centered or explore the panorama"
                onClick={() => {
                  setFollow(!follow);
                }}
              >
                Follow TV
              </button>
              <button
                type="button"
                aria-pressed={trail}
                onClick={() => {
                  setTrail(!trail);
                }}
              >
                Trail
              </button>
              {jump !== undefined && (
                <button
                  type="button"
                  title={"Next spatial TV · " + secondsToTimeStr(Math.ceil(jump))}
                  onClick={() => {
                    seekTv(jump);
                  }}
                >
                  Next view ›
                </button>
              )}
            </div>
          </div>
        </>
      )}
      {mode === "photos" && photoRoot && !!photos.data?.length && (
        <div className={styles.photos}>
          <div className={styles.sequence}>
            {([previous, next] as const).map((photo, i) => (
              <button
                key={i}
                type="button"
                aria-label={i === 0 ? "Previous surface photo" : "Next surface photo"}
                aria-description={i === 0 ? since && `${since} ago` : until && `In ${until}`}
                title={photo && `Seek to ${photo.id} · ${secondsToTimeStr(photo.get)}`}
                disabled={!photo}
                onClick={() => {
                  if (!photo) return;
                  // Editing GET on the stacked phone page can leave only
                  // the toolbar in sight. Bring the whole scan back on a step.
                  canvas.current?.scrollIntoView({ block: "nearest" });
                  seek(photo.get, photo.id);
                }}
              >
                {i === 1 && until && <span>{until}</span>}
                <span aria-hidden="true">{i === 0 ? "‹" : "›"}</span>
                {i === 0 && since && <span>{since}</span>}
              </button>
            ))}
            <span>
              {current?.id ?? (next ? `Next ${secondsToTimeStr(next.get)}` : "End of photos")}
            </span>
          </div>
          {!current && photoButton}
        </div>
      )}
      {(!!lens || (inset && !scan.data)) && photoButton}
      {inset && scan.data && (
        <figure
          ref={print}
          className={styles.print}
          style={{ width: overview ? printSize?.width : 720 }}
        >
          {overview && inset.view && (
            <button
              type="button"
              className={styles.photoMode}
              title="View photo in 3D on the terrain"
              onClick={() => {
                showPhoto();
              }}
            >
              <PhotoModeLabel />
            </button>
          )}
          {photoButton}
          {overview ? (
            <button
              className={styles.open}
              type="button"
              title="Open full photo"
              onClick={() => {
                showPhoto();
              }}
            >
              {scanImage}
            </button>
          ) : (
            scanImage
          )}
          <figcaption>
            {overview && (
              <button
                type="button"
                className={styles.resize}
                aria-label={!printSize ? "Enlarge surface photo" : "Reset photo size"}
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
                  setPrintSize({
                    width: Math.max(0, start.width + (Math.abs(dx) > Math.abs(dy) ? dx : dy)),
                    original: printSize?.original ?? start.width,
                  });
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
                  const original = print.current?.offsetWidth;
                  setPrintSize(!printSize && original ? { width: 720, original } : undefined);
                }}
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2 9v5h5M9 2h5v5M2 14 14 2" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
            )}
            <span>
              {inset.person} ·{" "}
              {inset.view
                ? `${String(Math.round(inset.view.bearing) % 360)}°`
                : point
                  ? "Direction unknown"
                  : "Location unknown"}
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
          aria-label={watch ? "Recenter TV" : lens ? "Recenter photo" : "Reset view"}
          title={
            watch
              ? "Recenter TV"
              : lens
                ? "Recenter photo"
                : "Reset view and resume automatic tracking"
          }
          onClick={() => {
            if (watch) setFollow(true);
            if (!lens) setSelected(null);
            viewer.current?.reset();
          }}
        >
          ↺
        </button>
        {mode === "overview" && exposures.length > 0 && (
          <button
            type="button"
            aria-label="Photo markers"
            aria-pressed={showPoints}
            title={showPoints ? "Hide photo markers" : "Show photo markers"}
            onClick={() => {
              setShowPoints(!showPoints);
            }}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
              <circle cx="12" cy="13" r="4" />
              {!showPoints && <path d="M2 2l20 20" />}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
