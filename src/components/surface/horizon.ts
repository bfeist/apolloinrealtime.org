import {
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  AmbientLight,
  Mesh,
  MeshLambertMaterial,
  Scene,
} from "three";

interface Level {
  step: number;
  half: number;
  inner: number;
}
interface Payload {
  vertices: number;
  levels: Level[];
}
interface Manifest {
  origin: [number, number];
  dem: string;
  centerPixel: [number, number];
  biasMetres: number;
  payloads: Record<"small" | "fine", Payload>;
}
export interface Horizon extends Payload {
  origin: [number, number];
  centerPixel: [number, number];
  heights: Float32Array;
}

export async function loadHorizon(root: string, signal: AbortSignal): Promise<Horizon> {
  const url = root + "/horizon/";
  const response = await fetch(url + "results.json", { signal });
  if (!response.ok) throw new Error("Missing horizon manifest");
  const manifest = (await response.json()) as Manifest;
  const quality = manifest.dem.includes("APOLLO11") ? "small" : "fine";
  const { vertices, levels } = manifest.payloads[quality];
  const data = await fetch(url + quality + ".i16.gz", { signal });
  if (!data.ok || !data.body) throw new Error("Missing regional elevations");
  // Some hosts serve .gz with Content-Encoding, so fetch already decoded it.
  const bytes = await data.arrayBuffer();
  const raw =
    bytes.byteLength === vertices * 2
      ? bytes
      : await new Response(
          new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
        ).arrayBuffer();
  if (raw.byteLength !== vertices * 2) throw new Error("Incomplete regional elevations");
  const view = new DataView(raw);
  const heights = Float32Array.from(
    { length: vertices },
    (_, i) => view.getInt16(2 * i, true) * 0.5 + manifest.biasMetres,
  );
  return { vertices, levels, heights, centerPixel: manifest.centerPixel, origin: manifest.origin };
}

const radius = 1737400;
const degree = Math.PI / 180;
const pixel = (radius * degree) / 512;

// The LROC maps are equirectangular. Bend their heights in the same frame as
// the regional DEM, keeping map XZ intact for photo registration and tracks.
export function curvedHeight(x: number, z: number, y: number) {
  return y - (x * x + z * z) / (2 * radius);
}

export function makeHorizon(
  { vertices, heights, levels, origin, centerPixel }: Horizon,
  footprint: { west: number; north: number; size: number },
) {
  const { west, north, size } = footprint;
  const lat = origin[1] * degree,
    cos = Math.cos(lat),
    sin = Math.sin(lat);
  const cx = centerPixel[0] + 0.5 - origin[0] * 512;
  const cy = centerPixel[1] + 0.5 + origin[1] * 512;
  const positions = new Float32Array(3 * vertices);
  const triangles = new Uint32Array(6 * vertices);
  let offset = 0,
    end = 0,
    previous = 0;
  for (const { half, inner, step } of levels) {
    const side = 2 * half + 1;
    const ids = new Uint32Array(side * side);
    for (let j = -half; j <= half; j++) {
      const south = (cy + j * step) * pixel;
      const phi = lat - south / radius;
      const cp = Math.cos(phi),
        sp = Math.sin(phi);
      for (let i = -half; i <= half; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) < inner) continue;
        const k = offset++;
        const y = heights[k];
        if (y === undefined) throw new Error("Invalid regional grid");
        const east = (cx + i * step) * pixel * cos;
        const lon = east / (radius * cos);
        const r = radius + y;
        const horizontal = r * cp * Math.cos(lon);
        // Ease from local map coordinates to lunar body-fixed coordinates
        // projected on the east, up and south axes at the landing site.
        const t = Math.min(
          1,
          Math.max(0, (Math.max(Math.abs(east), Math.abs(south)) - 9000) / 10000),
        );
        const local = curvedHeight(east, south, y);
        positions[3 * k] = east + t * (r * cp * Math.sin(lon) - east);
        positions[3 * k + 1] = local + t * (horizontal * cos + r * sp * sin - radius - local);
        positions[3 * k + 2] = south + t * (horizontal * sin - r * sp * cos - south);
        const index = (j + half) * side + i + half;
        // Collapse alternate outer posts onto a neighbor so both rings use
        // the identical boundary segments. Omit the duplicate inner collars.
        if (Math.abs(i) === half && j % 2) ids[index] = ids[index - side] ?? k;
        else if (Math.abs(j) === half && i % 2) ids[index] = ids[index - 1] ?? k;
        else ids[index] = k;
        if (
          i === -half ||
          j === -half ||
          Math.max(Math.abs(i - 0.5), Math.abs(j - 0.5)) < previous / step
        )
          continue;
        // Omit regional cells beneath the NAC interior. An overlap only at
        // the blended perimeter prevents spurious peaks near a low camera.
        if (
          east - step * pixel * cos > west + 100 &&
          east < west + size - 100 &&
          south - step * pixel > north + 100 &&
          south < north + size - 100
        )
          continue;
        const a = ids[index - side - 1],
          b = ids[index - side],
          c = ids[index - 1],
          d = ids[index];
        if (a === undefined || b === undefined || c === undefined)
          throw new Error("Invalid regional cell");
        triangles[end++] = a;
        triangles[end++] = c;
        triangles[end++] = b;
        triangles[end++] = b;
        triangles[end++] = c;
        triangles[end++] = d;
      }
    }
    previous = half * step;
  }
  const first = levels[0];
  if (!first || offset !== vertices) throw new Error("Invalid regional levels");
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(triangles.subarray(0, end), 1));
  geometry.computeVertexNormals();
  const material = new MeshLambertMaterial({ color: 0x999999 });
  const scene = new Scene();
  const sun = new DirectionalLight(0xffffff, 4);
  sun.position.set(1, 0.35, 0.1);
  scene.add(new Mesh(geometry, material), sun, new AmbientLight(0xffffff, 0.42));
  return {
    scene,
    // The whole NAC footprint lies inside the regular innermost grid.
    edgeHeight(x: number, z: number) {
      const u = (x / (pixel * cos) - cx) / first.step + first.half;
      const v = (z / pixel - cy) / first.step + first.half;
      const i = Math.floor(u),
        j = Math.floor(v);
      const side = first.half * 2 + 1;
      const k = i + j * side;
      const at = (index: number) => positions[3 * index + 1] ?? 0;
      const dx = u - i,
        dz = v - j;
      return dx + dz <= 1
        ? at(k) * (1 - dx - dz) + at(k + 1) * dx + at(k + side) * dz
        : at(k + side + 1) * (dx + dz - 1) + at(k + 1) * (1 - dz) + at(k + side) * (1 - dx);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
