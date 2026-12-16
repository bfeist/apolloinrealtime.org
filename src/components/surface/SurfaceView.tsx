import { useEffect, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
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
import { createViewer } from "./viewer.js";
import styles from "./surface.module.css";

export default function SurfaceView({
  root,
  walking,
  eva,
  preview,
}: {
  root: string;
  walking: boolean;
  eva: number;
  preview: number | null;
}) {
  const query = useQuery({
    queryKey: ["surface", root],
    queryFn: ({ signal }) => loadSurface(root, signal, walking),
  });
  const tracks = query.data?.tracks.get(eva);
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
  return <Terrain surface={query.data} tracks={tracks} root={root} preview={preview} />;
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

function Terrain({
  surface,
  tracks,
  root,
  preview,
}: {
  surface: Surface;
  tracks: Tracks;
  root: string;
  preview: number | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<FollowTarget | null>(null);
  const [failed, setFailed] = useState(false);
  const rover = useVehicle("Rover", !surface.walking);
  const lander = useVehicle("LM");
  const get = useMissionStore((s) => preview ?? s.seconds);
  const frame = frameAt(tracks, get, selected);
  const labels = surface.walking
    ? { CDR: "Armstrong", LMP: "Aldrin", LM: "Eagle", Rover: "Rover" }
    : { CDR: "Scott", LMP: "Irwin", LM: "Falcon", Rover: "Rover" };
  const visible = (Object.keys(frame.markers) as FollowTarget[]).filter(
    (name) => frame.markers[name],
  );
  const detail = useTiles(root, surface, surface.detail, frame.center, 450);
  const valley = useTiles(root, surface, surface.layer, frame.center, surface.walking ? 450 : 950);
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
    viewer.current?.update(frame, valley.ready, detail.ready);
  }, [frame, valley.ready, detail.ready]);

  if (failed)
    return (
      <p className={styles.message} role="alert">
        3D terrain requires WebGL 2. Check your browser’s graphics settings.
      </p>
    );
  return (
    <div className={styles.view}>
      <canvas
        className={styles.terrain}
        ref={canvas}
        tabIndex={0}
        aria-label={`3D lunar terrain. Following ${labels[frame.target]}. Click a marker or press Enter to change target, Escape for automatic tracking. Use arrow keys to orbit, plus and minus to zoom.`}
        aria-description={visible.map((name) => labels[name]).join(", ")}
        onPointerDown={({ currentTarget, isPrimary, button, pointerId, clientX, clientY }) => {
          currentTarget.style.cursor = "";
          press.current =
            isPrimary && button === 0 ? { id: pointerId, x: clientX, y: clientY } : null;
        }}
        onPointerMove={({ currentTarget, buttons, pointerType, clientX, clientY }) => {
          const start = press.current;
          if (start && Math.hypot(clientX - start.x, clientY - start.y) > 5) press.current = null;
          if (!buttons && pointerType === "mouse") {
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
          const name = viewer.current?.pick(clientX, clientY, pointerType === "touch" ? 16 : 9);
          if (name) setSelected(name);
        }}
        onKeyDown={(event) => {
          const v = viewer.current;
          if (!v) return;
          switch (event.key) {
            case "Enter":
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
      <div className={styles.controls}>
        <button type="button" aria-label="Zoom in" onClick={() => viewer.current?.zoom(0.65)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => viewer.current?.zoom(1 / 0.65)}>
          −
        </button>
        <button
          type="button"
          aria-label="Reset view"
          title="Reset view and resume automatic tracking"
          onClick={() => {
            setSelected(null);
            viewer.current?.reset();
          }}
        >
          ↺
        </button>
      </div>
    </div>
  );
}
