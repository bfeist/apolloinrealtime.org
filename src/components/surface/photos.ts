import {
  BufferGeometry,
  type Camera,
  type Vector2,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { Location } from "./tracks.js";

type Ray = [number, number, number];
interface PhotoRecord {
  id: string;
  get: number;
  eva: number;
  person: "Irwin" | "Scott";
}

export type SurfacePhoto = Exposure | (PhotoRecord & { mount: "disputed"; view?: never });

export interface Exposure extends PhotoRecord, Location {
  mount: "walk" | "panorama" | "wheelbase" | "rover" | "hatch" | "window";
  height?: number;
  positionGet?: number;
  // Optical axis, then scan corners clockwise from top left at unit depth.
  view?: {
    approximate?: boolean;
    shadow?: boolean;
    bearing: number;
    rays: [Ray, Ray, Ray, Ray, Ray];
  };
}

function validRays(rays: number[][]) {
  return (
    Array.isArray(rays) &&
    rays.length === 5 &&
    rays.every((r) => Array.isArray(r) && r.length === 3 && r.every(Number.isFinite))
  );
}

export async function loadExposures(signal: AbortSignal) {
  const response = await fetch("/15/indexes/surfacePhotos.json", { signal });
  if (!response.ok) throw new Error("Photo positions unavailable");
  const rows = (await response.json()) as SurfacePhoto[];
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        ![row.get, row.eva].every(Number.isFinite) ||
        (row.mount === "disputed"
          ? "x" in row || "z" in row || "view" in row
          : ![row.x, row.z].every(Number.isFinite) ||
            (row.height !== undefined && (!Number.isFinite(row.height) || row.height <= 0))) ||
        (row.view && (!Number.isFinite(row.view.bearing) || !validRays(row.view.rays))),
    )
  )
    throw new Error("Invalid photo positions");
  return rows;
}

export function photosAt(rows: SurfacePhoto[], eva: number, get: number) {
  return rows.filter((p): p is Exposure => p.mount !== "disputed" && p.eva === eva && p.get <= get);
}

type Height = (p: Location) => number;

// The track estimates a position on the ground. Use a nominal chest height.
export const lensHeight = 1.4;
export function makePhotoMarkers() {
  const group = new Group();
  const dots = new Points(
    new BufferGeometry(),
    new ShaderMaterial({
      uniforms: { size: { value: 8 } },
      vertexShader: `
      uniform float size;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = size;
      }`,
      fragmentShader: `
      void main() {
        float r = length(gl_PointCoord - vec2(.5));
        if (r > .5) discard;
        gl_FragColor = vec4(mix(vec3(.23,.93,1.), vec3(.025,.12,.16), smoothstep(.28,.38,r)), 1.);
      }`,
    }),
  );
  dots.visible = false;
  group.add(dots);
  // The crew and rover symbols grow with zoom and can cover the exposure itself.
  const pin = new Points(new BufferGeometry(), dots.material.clone());
  pin.geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  pin.material.transparent = true;
  pin.material.depthTest = false;
  pin.material.depthWrite = false;
  pin.renderOrder = 5;
  pin.visible = false;
  group.add(pin);
  const directions = new Group();
  group.add(directions);
  const edge = new LineMaterial({
    color: 0xffd073,
    linewidth: 1.8,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const glass = new MeshBasicMaterial({
    color: 0xffbf37,
    transparent: true,
    vertexColors: true,
    side: DoubleSide,
    depthWrite: false,
    depthTest: false,
  });
  let previous: Exposure[] = [];
  const plotted: Exposure[] = [];
  let selected: string | undefined;
  let pinned = false;

  const geometries: BufferGeometry[] = [];
  function clearDirections() {
    for (const geometry of geometries) geometry.dispose();
    geometries.length = 0;
    directions.clear();
  }

  // One horizontal sector for the selected exposure. Use the rays at the
  // left and right edges of the scan to preserve the lens's angular width.
  function addView(view: NonNullable<Exposure["view"]>, origin: Vector3) {
    const [, tl, tr, br, bl] = view.rays;
    const left = new Vector3(...tl).add(new Vector3(...bl));
    const right = new Vector3(...tr).add(new Vector3(...br));
    const span = left.angleTo(right);
    const heading = (view.bearing * Math.PI) / 180;
    const vertices = [0, 0, 0];
    const colors = [1, 1, 1, 0.55];
    const indices: number[] = [];
    const arc: number[] = [];
    const segments = 24;
    for (let i = 0; i <= segments; i++) {
      const a = heading + span * (i / segments - 0.5);
      vertices.push(Math.sin(a), 0, -Math.cos(a));
      colors.push(1, 1, 1, 0.18);
      if (i > 0) {
        indices.push(0, i, i + 1);
        arc.push(...vertices.slice(-6));
      }
    }
    const face = new BufferGeometry();
    face.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    face.setAttribute("color", new Float32BufferAttribute(colors, 4));
    face.setIndex(indices);
    const geometry = new LineSegmentsGeometry().setPositions(arc);
    geometries.push(face, geometry);
    const symbol = new Group();
    symbol.position.copy(origin);
    const rim = new LineSegments2(geometry, edge);
    rim.renderOrder = 3;
    symbol.add(new Mesh(face, glass), rim);
    directions.add(symbol);
  }

  return {
    group,
    update(rows: Exposure[], focus: string | undefined, height: Height, terrainChanged: boolean) {
      if (
        !terrainChanged &&
        selected === focus &&
        rows.length === previous.length &&
        rows.every((p, i) => p === previous[i])
      )
        return;
      selected = focus;
      previous = rows;
      clearDirections();
      const points: number[] = [];
      plotted.length = 0;
      pinned = false;
      for (const photo of rows) {
        const y = height(photo);
        if (!Number.isFinite(y)) continue;
        const origin = new Vector3(photo.x, y + (photo.height ?? lensHeight), photo.z);
        plotted.push(photo);
        points.push(...origin.toArray());
        if (photo.id === (focus ?? rows.at(-1)?.id)) {
          pin.position.copy(origin);
          pinned = true;
        }
        if (photo.view && photo.id === focus) addView(photo.view, origin);
      }
      dots.geometry.dispose();
      dots.geometry = new BufferGeometry();
      dots.geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
      dots.visible = points.length > 0;
    },
    pick(eye: Camera, pointer: Vector2, width: number, height: number, tolerance: number) {
      if (!group.visible || !dots.visible) return;
      const positions = dots.geometry.getAttribute("position");
      const screen = new Vector3();
      let hit: Exposure | undefined;
      // Work in CSS pixels, including the current projection shift. For a
      // stack at one position prefer its selected frame, then the latest.
      for (let i = 0; i < plotted.length; i++) {
        const photo = plotted[i];
        if (!photo) continue;
        screen.fromBufferAttribute(positions, i).project(eye);
        if (Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z)) > 1) continue;
        const distance =
          Math.hypot((screen.x - pointer.x) * width, (screen.y - pointer.y) * height) / 2;
        if (distance > tolerance || (distance === tolerance && hit?.id === selected)) continue;
        hit = photo;
        tolerance = distance;
      }
      return hit;
    },
    pinPosition() {
      return group.visible && pin.visible ? pin.position.clone() : undefined;
    },
    scale(eye: Vector3, metresPerPixel: number, ratio: number) {
      const pinSize = pin.material.uniforms.size;
      if (pinSize) pinSize.value = ratio * 12;
      pin.visible = pinned && pin.position.distanceTo(eye) < 450;
      const size = dots.material.uniforms.size;
      if (size) size.value = ratio * Math.max(4, Math.min(9, 1.6 / metresPerPixel));
      // Keep the sector compact as the observer zooms.
      for (const symbol of directions.children) {
        const distance = symbol.position.distanceTo(eye);
        symbol.visible = distance < 450;
        symbol.scale.setScalar(Math.min(18, distance * 0.085));
      }
    },
    dispose() {
      clearDirections();
      dots.geometry.dispose();
      dots.material.dispose();
      edge.dispose();
      pin.material.dispose();
      pin.geometry.dispose();
      glass.dispose();
    },
  };
}
