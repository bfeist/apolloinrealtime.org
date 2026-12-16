import { loadHorizon } from "./horizon.js";
import {
  buildTracks,
  type CrewRecord,
  type Location,
  type Projection,
  type RoverRecord,
} from "./tracks.js";

export interface Layer {
  name: string;
  northWestXZ: [number, number];
  tileMetres: number;
  heightSide: number;
  columns: number;
  rows: number;
  overviewHeightSize: [number, number];
}
interface Manifest extends Projection {
  layers: Layer[];
  heightBaseMetres: number;
  heightScaleMetres: number;
}

function validLayer(layer: Layer) {
  return (
    layer.northWestXZ.every(Number.isFinite) &&
    layer.tileMetres > 0 &&
    [layer.heightSide, layer.columns, layer.rows].every((n) => Number.isSafeInteger(n) && n > 1)
  );
}
export interface Raster {
  image: HTMLImageElement;
  heights: Float32Array;
  side: number;
}
async function request(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Surface data unavailable");
  return response;
}
async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  return (await request(url, signal)).json() as Promise<T>;
}
export function decodeHeights(data: ArrayBuffer, side: number, base: number, scale: number) {
  if (data.byteLength !== side * side * 2) throw new Error("Incomplete elevation model");
  const view = new DataView(data);
  const heights = new Float32Array(side * side);
  for (let i = 0; i < heights.length; i++) heights[i] = base + scale * view.getUint16(i * 2, true);
  return heights;
}
export async function loadRaster(
  root: string,
  name: string,
  side: number,
  map: Manifest,
  signal: AbortSignal,
): Promise<Raster> {
  const url = root + "/" + name;
  const [data, blob] = await Promise.all([
    request(url + ".u16", signal).then((r) => r.arrayBuffer()),
    request(url + ".jpg", signal).then((r) => r.blob()),
  ]);
  const heights = decodeHeights(data, side, map.heightBaseMetres, map.heightScaleMetres);
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try {
    await image.decode();
    return { image, heights, side };
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export async function loadSurface(root: string, signal: AbortSignal, walking: boolean) {
  const [map, crew, rover, horizon] = await Promise.all([
    json<Manifest>(root + "/map.json", signal),
    json<CrewRecord[]>(walking ? root + "/crew.json" : "/15/indexes/surfaceCrew.json", signal),
    walking ? null : json<RoverRecord[]>(root + "/rover.json", signal),
    loadHorizon(root, signal).catch(() => undefined),
  ]);
  const layer = map.layers.find((l) => l.name === (walking ? "detail" : "valley"));
  if (
    !layer ||
    !validLayer(layer) ||
    !Number.isFinite(map.heightBaseMetres) ||
    !Number.isFinite(map.heightScaleMetres) ||
    layer.overviewHeightSize[0] !== layer.overviewHeightSize[1] ||
    layer.columns !== layer.rows ||
    (layer.overviewHeightSize[0] - 1) % layer.columns !== 0
  )
    throw new Error("Invalid valley grid");
  const tracks = buildTracks(map, crew, rover);
  const overview = await loadRaster(
    root,
    layer.name + "/overview",
    layer.overviewHeightSize[0],
    map,
    signal,
  );
  const detail = walking ? undefined : map.layers.find((l) => l.name === "detail" && validLayer(l));
  return { map, layer, tracks, overview, detail, horizon, walking };
}
export type Surface = Awaited<ReturnType<typeof loadSurface>>;

export function tileAt(layer: Layer, p: Location) {
  return {
    col: Math.floor((p.x - layer.northWestXZ[0]) / layer.tileMetres),
    row: Math.floor((p.z - layer.northWestXZ[1]) / layer.tileMetres),
  };
}
export function nearby(layer: Layer, p: Location, radius: number) {
  const min = tileAt(layer, { x: p.x - radius, z: p.z - radius });
  const max = tileAt(layer, { x: p.x + radius, z: p.z + radius });
  const tiles = [];
  for (let j = min.row; j <= max.row; j++)
    for (let i = min.col; i <= max.col; i++) {
      if (i >= 0 && i < layer.columns && j >= 0 && j < layer.rows)
        tiles.push({
          index: j * layer.columns + i,
          name: layer.name + "/" + String(i) + "_" + String(j),
          distance: Math.hypot(
            layer.northWestXZ[0] + (i + 0.5) * layer.tileMetres - p.x,
            layer.northWestXZ[1] + (j + 0.5) * layer.tileMetres - p.z,
          ),
        });
    }
  return tiles.sort((a, b) => a.distance - b.distance);
}

// PlaneGeometry splits each cell on the southwest–northeast diagonal.
export function elevation(h: Float32Array, side: number, u: number, v: number) {
  const x = Math.min(side - 1, Math.max(0, u * (side - 1)));
  const z = Math.min(side - 1, Math.max(0, v * (side - 1)));
  const i = Math.min(side - 2, Math.floor(x)),
    j = Math.min(side - 2, Math.floor(z));
  const dx = x - i,
    dz = z - j,
    k = j * side + i;
  const ne = h[k + 1] ?? 0,
    sw = h[k + side] ?? 0;
  if (dx + dz <= 1) return (h[k] ?? 0) * (1 - dx - dz) + ne * dx + sw * dz;
  return (h[k + side + 1] ?? 0) * (dx + dz - 1) + ne * (1 - dz) + sw * (1 - dx);
}
