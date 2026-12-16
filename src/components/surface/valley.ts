import {
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector3,
  Vector4,
} from "three";
import { elevation, tileAt, type Raster, type Surface } from "./terrain.js";
import { curvedHeight, makeHorizon, type Horizon } from "./horizon.js";
import type { Location } from "./tracks.js";

interface Photo {
  raster: Raster;
  west: number;
  north: number;
  size: number;
  map: Texture;
}

interface Detail extends Photo {
  edge: Vector4;
}

// The two orthophotos have different footprints, alignment and sun angles.
// Sample each native texture in map coordinates. Only feather the perimeter
// of the available coverage, never internal edges between adjacent tiles.
function mappedMaterial(base: Photo, detail: Detail[]) {
  if (!detail.length) return new MeshBasicMaterial({ map: base.map });
  const count = String(detail.length);
  const bounds = (p: Photo) => new Vector3(p.west, p.north, p.size);
  return new ShaderMaterial({
    uniforms: {
      baseMap: { value: base.map },
      baseBounds: { value: bounds(base) },
      photos: { value: detail.map((p) => p.map) },
      bounds: { value: detail.map(bounds) },
      edges: { value: detail.map((p) => p.edge) },
    },
    vertexShader: `
      varying vec2 xz;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        xz = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 xz;
      uniform sampler2D baseMap, photos[${count}];
      uniform vec3 baseBounds, bounds[${count}];
      uniform vec4 edges[${count}];
      vec2 uvFor(vec3 box) {
        vec2 uv = (xz - box.xy) / box.z;
        return vec2(uv.x, 1. - uv.y);
      }
      void main() {
        vec4 color = texture2D(baseMap, uvFor(baseBounds));
        vec4 detailColor = vec4(0.);
        float weight = 0.;
        vec2 dx = dFdx(xz) * vec2(1., -1.);
        vec2 dy = dFdy(xz) * vec2(1., -1.);
        #pragma unroll_loop_start
        for (int i = 0; i < ${count}; i++) {
          {
            vec3 box = bounds[i];
            vec2 p = xz - box.xy;
            // Interpolate across the last half-texel of adjacent JPEGs.
            float pixel = box.z / float(textureSize(photos[i], 0).x);
            vec2 border = min(p, box.z - p);
            if (min(border.x, border.y) > -0.5 * pixel) {
              vec2 blend = clamp(border / pixel + 0.5, 0., 1.);
              vec4 d = vec4(p, box.z - p) + edges[i];
              float w = blend.x * blend.y * smoothstep(0., 16., min(min(d.x,d.y), min(d.z,d.w)));
              detailColor += w * textureGrad(photos[i], uvFor(box), dx / box.z, dy / box.z);
              weight += w;
            }
          }
        }
        #pragma unroll_loop_end
        gl_FragColor = (1. - weight) * color + detailColor;
        #include <colorspace_fragment>
      }`,
  });
}

function overlaps(tile: Photo, x: number, z: number, size: number) {
  return (
    tile.west < x + size &&
    tile.west + tile.size > x &&
    tile.north < z + size &&
    tile.north + tile.size > z
  );
}

function sample(tile: Photo, x: number, z: number) {
  return elevation(
    tile.raster.heights,
    tile.raster.side,
    (x - tile.west) / tile.size,
    (z - tile.north) / tile.size,
  );
}

export function makeTerrain(
  {
    layer,
    overview,
    detail,
    horizon,
  }: Pick<Surface, "layer" | "overview" | "detail"> & { horizon?: Horizon | undefined },
  anisotropy: number,
) {
  const scene = new Scene();
  const {
    columns,
    rows,
    northWestXZ: [west, north],
    tileMetres: size,
  } = layer;
  const textures = new Map<Raster, Texture>();
  function photo(raster: Raster, west: number, north: number, size: number): Photo {
    let map = textures.get(raster);
    if (!map) {
      map = new Texture(raster.image);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = anisotropy;
      map.needsUpdate = true;
      textures.set(raster, map);
    }
    return { map, west, north, size, raster };
  }
  const base = photo(overview, west, north, columns * size);
  const region = horizon ? makeHorizon(horizon, base) : undefined;
  const patches = new Map<number, ReturnType<typeof create>>();
  // Tile updates only change heights and UVs. Reuse the regular grid topology.
  const grids = new Map<string, PlaneGeometry>();
  function gridFor(span: number, segments: number) {
    const key = String(span) + "/" + String(segments);
    let grid = grids.get(key);
    if (!grid) {
      grid = new PlaneGeometry(span, span, segments, segments);
      grid.deleteAttribute("normal");
      grid.rotateX(-Math.PI / 2);
      grids.set(key, grid);
    }
    return grid.clone();
  }
  function create(x: number, z: number, ground: Photo, fine: Detail[]) {
    // Subdivide only where 2 m heights are available. The rest of the valley
    // retains its 5 m or overview grid, including the distant mountain skyline.
    const count = fine.length ? 4 : 1;
    const span = size / count;
    function section(col: number, row: number) {
      const left = x + col * span,
        top = z + row * span;
      const local = fine.filter((t) => overlaps(t, left, top, span));
      const material = mappedMaterial(ground, local);
      const grid = local[0] ?? ground;
      const segments = Math.round((span * (grid.raster.side - 1)) / grid.size);
      const side = segments + 1;
      const geometry = gridFor(span, segments);
      const heights = new Float32Array(side * side);
      const positions = geometry.getAttribute("position");
      const uv = geometry.getAttribute("uv");
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const k = j * side + i;
          const px = left + (i * span) / segments,
            pz = top + (j * span) / segments;
          const edge =
            (i === 0 && col === 0) ||
            (j === 0 && row === 0) ||
            (i === segments && col === count - 1) ||
            (j === segments && row === count - 1);
          let y = sample(edge ? base : ground, px, pz);
          for (const tile of local) {
            const u = px - tile.west,
              v = pz - tile.north;
            if (u < 0 || v < 0 || u >= tile.size || v >= tile.size) continue;
            // The independent DEMs differ by several metres. Ease back into
            // the valley solution at exposed edges to keep one continuous mesh.
            const e = tile.edge;
            const d = Math.min(u + e.x, v + e.y, tile.size - u + e.z, tile.size - v + e.w);
            const t = Math.min(1, d / 64);
            y += (sample(tile, px, pz) - y) * t * t * (3 - 2 * t);
            break;
          }
          if (region) {
            y = curvedHeight(px, pz, y);
            const margin = Math.min(
              px - west,
              pz - north,
              west + base.size - px,
              north + base.size - pz,
            );
            if (margin < 100) y += (region.edgeHeight(px, pz) - y) * (1 - margin / 100);
          }
          heights[k] = y;
          positions.setY(k, y);
          if (!local.length)
            uv.setXY(k, (px - ground.west) / ground.size, 1 - (pz - ground.north) / ground.size);
        }
      const mesh = new Mesh(geometry, material);
      mesh.position.set(left + span / 2, 0, top + span / 2);
      scene.add(mesh);
      return { mesh, heights, side, left, top };
    }
    const parts = Array.from({ length: count * count }, (_, i) =>
      section(i % count, Math.floor(i / count)),
    );
    return {
      ground,
      fine,
      height(p: Location) {
        const col = Math.min(count - 1, Math.floor((p.x - x) / span));
        const row = Math.min(count - 1, Math.floor((p.z - z) / span));
        const part = parts[row * count + col];
        return part
          ? elevation(part.heights, part.side, (p.x - part.left) / span, (p.z - part.top) / span)
          : NaN;
      },
      dispose() {
        for (const { mesh } of parts) {
          scene.remove(mesh);
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      },
    };
  }

  return {
    scene,
    background: region?.scene,
    update(tiles: Map<number, Raster>, fine: Map<number, Raster>) {
      const photos: Detail[] = [];
      if (detail) {
        const {
          columns: n,
          tileMetres: step,
          northWestXZ: [left, top],
        } = detail;
        for (const [index, raster] of fine) {
          const col = index % n,
            row = Math.floor(index / n);
          const edge = new Vector4(
            col > 0 && fine.has(index - 1) ? step : 0,
            fine.has(index - n) ? step : 0,
            col < n - 1 && fine.has(index + 1) ? step : 0,
            fine.has(index + n) ? step : 0,
          );
          photos.push({ ...photo(raster, left + col * step, top + row * step, step), edge });
        }
        photos.sort((a, b) => a.north - b.north || a.west - b.west);
      }
      let changed = false;
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < columns; col++) {
          const index = row * columns + col;
          const prev = patches.get(index),
            raster = tiles.get(index);
          const x = west + col * size,
            z = north + row * size;
          const local = photos.filter((t) => overlaps(t, x, z, size));
          if (
            prev?.ground.raster === (raster ?? overview) &&
            prev.fine.length === local.length &&
            local.every(
              (t, i) => t.raster === prev.fine[i]?.raster && t.edge.equals(prev.fine[i].edge),
            )
          )
            continue;
          prev?.dispose();
          patches.set(index, create(x, z, raster ? photo(raster, x, z, size) : base, local));
          changed = true;
        }
      if (changed) {
        const active = new Set([overview, ...tiles.values(), ...fine.values()]);
        for (const [raster, map] of textures)
          if (!active.has(raster)) {
            map.dispose();
            textures.delete(raster);
          }
      }
      return changed;
    },
    height: (p: Location) => {
      const { col, row } = tileAt(layer, p);
      if (col < 0 || row < 0 || col >= columns || row >= rows) return NaN;
      return patches.get(row * columns + col)?.height(p) ?? NaN;
    },
    dispose() {
      region?.dispose();
      for (const p of patches.values()) p.dispose();
      for (const grid of grids.values()) grid.dispose();
      for (const texture of textures.values()) texture.dispose();
    },
  };
}
