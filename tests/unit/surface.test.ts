import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decodeHeights, elevation, nearby } from "../../src/components/surface/terrain.js";
import { drape, makeTrails } from "../../src/components/surface/trails.js";
import { makeTerrain } from "../../src/components/surface/valley.js";
import {
  buildTracks,
  frameAt,
  position,
  type CrewRecord,
  type Fix,
  type FollowTarget,
} from "../../src/components/surface/tracks.js";
import { timeStrToSeconds } from "../../src/shell/clock.js";

const crew = JSON.parse(readFileSync("public/15/indexes/surfaceCrew.json", "utf8")) as CrewRecord[];
const tracks = buildTracks(
  {
    originLonLat: [3.6333, 26.13239],
    metresPerDegreeXZ: [27254.446825068877, -30323.35042414948],
  },
  crew,
  [1, 2, 3].map((eva) => ({
    eva,
    points: [
      [timeStrToSeconds("120:26:44"), 10, 10, true],
      [timeStrToSeconds("122:10:46"), 100, 100, true],
    ],
  })),
);

function at(eva: number, time: string, selected: FollowTarget | null = null) {
  const walk = tracks.get(eva);
  if (!walk) throw new Error("Missing EVA");
  return frameAt(walk, timeStrToSeconds(time), selected);
}

test("the parked rover stays centered as the crew walks around a station", () => {
  const earlier = at(1, "122:14:40");
  const later = at(1, "122:17:00");
  expect(later.markers.CDR?.x).not.toEqual(earlier.markers.CDR?.x);
  expect(later.center).toBe(later.markers.Rover);
  expect(later.center).toEqual(earlier.center);
  expect(at(2, "145:42:46").target).toBe("Rover");
  expect(at(3, "165:30:00").station).toBe("9a");
});

test("automatic tracking stays on LM until deployment and follows the rover thereafter", () => {
  expect(at(1, "119:54:00").center).toEqual({ x: 0, z: 0 });
  const first = at(1, "119:55:49");
  expect(first.markers.CDR).toBeDefined();
  expect(first.markers.LMP).toBeUndefined();
  expect(at(1, "120:03:04").markers.LMP).toBeDefined();
  expect(at(1, "120:26:43").target).toBe("LM");
  expect(at(1, "120:26:44").target).toBe("Rover");
  const drive = at(1, "121:56:00");
  expect(drive.center).toBe(drive.markers.Rover);
  expect(drive.center.x).not.toBe(at(1, "121:57:00").center.x);
  expect(at(3, "168:07:00").target).toBe("Rover");
});

test("manual tracking follows the selected marker whenever it is available", () => {
  for (const name of ["CDR", "LMP", "Rover", "LM"] as const) {
    const frame = at(1, "122:17:00", name);
    expect(frame.center).toBe(frame.markers[name]);
  }
  expect(at(1, "121:56:00", "LM").center).toEqual({ x: 0, z: 0 });
  expect(at(1, "121:56:00", "CDR").target).toBe("Rover");
  expect(at(1, "119:55:49", "LMP").target).toBe("LM");
  expect(at(2, "145:42:46", "LMP").target).toBe("LMP");
});

test("Irwin walks separately on EVA 2 and follows the rover only while aboard", () => {
  expect(at(2, "142:37:32").markers.LMP).toBeUndefined();
  expect(at(2, "142:37:33").markers.LMP).toBeDefined();
  const ride = at(2, "143:30:00", "LMP");
  expect(ride.target).toBe("Rover");
  expect(ride.markers.LMP).toBeUndefined();
  const genesis = at(2, "145:42:46", "LMP");
  expect(genesis.center.x).toBeCloseTo(895.9, 0);
  expect(genesis.center.z).toBeCloseTo(4524.4, 0);
  const rake = at(2, "145:57:24", "LMP");
  expect(rake.center.x).toBeGreaterThan(915);
  expect(rake.markers.CDR?.x).toBeLessThan(895);
  expect(at(2, "146:20:00", "LMP").target).toBe("Rover");
  expect(at(2, "148:32:16", "LMP").center.x).toBeCloseTo(0.4, 0);
  expect(at(2, "149:07:00").markers.LMP).toBeUndefined();
});

test("fractional GET respects stops, hidden legs, deployment and parking", () => {
  const path: Fix[] = [
    { get: 5, x: 5, z: 8, visible: false },
    { get: 8, x: 6, z: 4, visible: true },
    { get: 10, x: 10, z: 2, visible: true },
    { get: 12, x: 10, z: 2, visible: true },
    { get: 13, x: 10, z: 2, visible: false },
    { get: 19, x: 20, z: 6, visible: true },
  ];
  expect(position(path, 4, true)).toBeUndefined();
  expect(position(path, 7, true)).toBeUndefined();
  expect(position(path, 8.5)).toMatchObject({ x: 7, z: 3.5 });
  expect(position(path, 11)).toMatchObject({ x: 10, z: 2 });
  expect(position(path, 13)).toBeUndefined();
  expect(position(path, 18.99)).toBeUndefined();
  expect(position(path, 20)).toBeUndefined();
  expect(position(path, 20, true)).toEqual(path.at(-1));
});

test("little-endian elevation samples follow the mesh diagonal on both triangles", () => {
  const bytes = new Uint8Array([0, 0, 20, 0, 40, 0, 0, 1]);
  const grid = decodeHeights(bytes.buffer, 2, -2500, 0.05);
  expect(elevation(grid, 2, 0, 0)).toBe(-2500);
  expect(elevation(grid, 2, 1, 1)).toBeCloseTo(-2487.2);
  expect(elevation(grid, 2, 0.25, 0.25)).toBe(-2499.25);
  expect(elevation(grid, 2, 0.75, 0.75)).toBeCloseTo(-2492.85);
  expect(() => decodeHeights(bytes.buffer, 3, 0, 1)).toThrow();
});

test("surface dashes follow changes in elevation and skip hidden or unloaded stretches", () => {
  const fixes = [0, 1, 2, 3, 4, 5].map((x) => ({ x, z: 0, visible: x !== 2, get: 10 * x }));
  const { times, segments } = drape(fixes, ({ x }) => (x > 4 ? NaN : Math.sin(Math.PI * x)));
  expect(times).toEqual([5, 10, 35, 40]);
  expect(segments[4]).toBeCloseTo(1.04);
  expect(segments[12]).toBe(3);
  expect(segments.at(-3)).toBe(4);
});

test("the terrain trail advances and rewinds without showing future legs", () => {
  const trails = makeTrails();
  const walk = {
    CDR: [],
    LMP: [],
    Rover: [0, 1, 2].map((x) => ({ x, z: 0, get: 10 * x, visible: true })),
  };
  const show = (get: number) => {
    trails.update(frameAt(walk, get), () => 0, false);
    return trails.group.children.filter((line) => line.visible);
  };
  expect(show(0)).toHaveLength(0);
  expect(show(25)).toMatchObject([{ geometry: { instanceCount: 4 }, material: { dashed: true } }]);
  expect(show(5)).toMatchObject([{ geometry: { instanceCount: 1 } }]);
  expect(show(-1)).toHaveLength(0);
  trails.dispose();
});

test("keep all available detail at the edge of the fine survey, closest tile first", () => {
  const layer = {
    name: "detail",
    northWestXZ: [-2560, -1023] as [number, number],
    tileMetres: 512,
    columns: 7,
    rows: 14,
    heightSide: 257,
    overviewHeightSize: [449, 897] as [number, number],
  };
  expect(nearby(layer, { x: 0, z: 0 }, 390)).toHaveLength(4);
  const edge = nearby(layer, { x: 1000, z: 4739 }, 390);
  expect(edge[0]?.name).toBe("detail/6_11");
  expect(edge.every((t) => t.index % 7 === 6)).toBe(true);
  expect(nearby(layer, { x: 1500, z: 4739 }, 390)).toHaveLength(0);
});

test("independent fine tiles refine the same terrain without losing the distant valley", () => {
  const layer = {
    name: "valley",
    northWestXZ: [0, 0] as [number, number],
    tileMetres: 960,
    columns: 2,
    rows: 2,
    heightSide: 193,
    overviewHeightSize: [97, 97] as [number, number],
  };
  const detail = { ...layer, name: "detail", tileMetres: 512, heightSide: 257 };
  const raster = (side: number, y: number) => ({
    side,
    heights: new Float32Array(side * side).fill(y),
    image: {} as HTMLImageElement,
  });
  const terrain = makeTerrain({ layer, detail, overview: raster(97, 10) }, 4);
  const valley = new Map([[0, raster(193, 11)]]);
  const fine = new Map([[0, raster(257, 15)]]);
  terrain.update(valley, fine);
  expect(terrain.height({ x: 256, z: 256 })).toBe(15);
  expect(terrain.height({ x: 512, z: 256 })).toBe(11);
  expect(terrain.height({ x: 1300, z: 256 })).toBe(10);
  expect(terrain.update(valley, fine)).toBe(false);
  fine.set(1, raster(257, 15));
  terrain.update(valley, fine);
  expect(terrain.height({ x: 512, z: 256 })).toBe(15);
  expect(terrain.height({ x: 960, z: 256 })).toBe(15);
  terrain.update(valley, new Map());
  expect(terrain.height({ x: 256, z: 256 })).toBe(11);
  terrain.dispose();
});
