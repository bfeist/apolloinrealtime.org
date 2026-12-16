import { Group } from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { Fix, Frame, Location, Tracks } from "./tracks.js";

type Height = (p: Location) => number;

// Drape each visible leg independently. Small steps follow the mesh between
// sparse fixes and keep the end of the line under the moving marker.
export function drape(path: Fix[], height: Height) {
  const segments: number[] = [];
  const times: number[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    if (!a?.visible || !b?.visible) continue;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.5);
    let x = a.x,
      z = a.z,
      y = height(a);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const next = { x: a.x + dx * t, z: a.z + dz * t };
      const h = height(next);
      if (Number.isFinite(y) && Number.isFinite(h)) {
        segments.push(x, y + 0.04, z, next.x, h + 0.04, next.z);
        times.push(a.get + (b.get - a.get) * t);
      }
      x = next.x;
      z = next.z;
      y = h;
    }
  }
  return { segments, times };
}

export function makeTrails() {
  const group = new Group();
  const lines = (["Rover", "CDR", "LMP"] as const).map((name) => {
    const material = new LineMaterial({
      color: 0xffffff,
      dashed: true,
      linewidth: name === "Rover" ? 2 : 1.3,
      dashSize: name === "Rover" ? 10 : 5,
      gapSize: name === "Rover" ? 6 : 4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const line = new LineSegments2(new LineSegmentsGeometry(), material);
    group.add(line);
    return { name, line, times: [] as number[] };
  });
  let tracks: Tracks | undefined;
  return {
    group,
    update(frame: Frame, height: Height, changed: boolean) {
      for (const trail of lines) {
        const { line, name } = trail;
        if (changed || tracks !== frame.tracks) {
          const { segments, times } = drape(frame.tracks[name], height);
          trail.times = times;
          line.geometry.dispose();
          line.geometry = new LineSegmentsGeometry();
          if (segments.length) {
            line.geometry.setPositions(segments);
            line.computeLineDistances();
          }
          line.geometry.instanceCount = 0;
        }
        // Advance or rewind the draw count without rebuilding the GPU buffers.
        let n = line.geometry.instanceCount;
        while (n > 0 && (trail.times[n - 1] ?? Infinity) > frame.get) n--;
        while ((trail.times[n] ?? Infinity) <= frame.get) n++;
        line.geometry.instanceCount = n;
        line.visible = n > 0;
      }
      tracks = frame.tracks;
    },
    scale(metresPerPixel: number) {
      for (const { line } of lines) line.material.dashScale = 1 / metresPerPixel;
    },
    dispose() {
      for (const { line } of lines) {
        line.geometry.dispose();
        line.material.dispose();
      }
    },
  };
}
