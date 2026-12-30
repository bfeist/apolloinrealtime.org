import { readFileSync } from "node:fs";
import { BufferGeometry, PerspectiveCamera, Points, Vector2, Vector3 } from "three";
import { expect, test } from "vitest";
import {
  makePhotoMarkers,
  photosAt,
  type SurfacePhoto,
  type Exposure,
} from "../../src/components/surface/photos.js";
import { photoInterval, photoSequence, largeGap } from "../../src/components/surface/photoMode.js";
import { photoLink } from "../../src/components/surface/overlay.js";
import { makeFlight, scanFov } from "../../src/components/surface/photoView.js";
import { buildTracks, position, type CrewRecord } from "../../src/components/surface/tracks.js";
import { secondsToTimeId, timeStrToSeconds } from "../../src/shell/clock.js";

const index = "public/15/indexes/";
const rows = JSON.parse(readFileSync(index + "surfacePhotos.json", "utf8")) as SurfacePhoto[];
const t = timeStrToSeconds("145:29:29");

test("all assigned photos use the Photography GET and their documented position source", () => {
  const times = new Map(
    readFileSync(index + "photoData.csv", "utf8")
      .split("\n")
      .map((line) => {
        const [stamp, id] = line.split("|");
        return [id, stamp];
      }),
  );
  const crew = JSON.parse(readFileSync(index + "surfaceCrew.json", "utf8")) as CrewRecord[];
  const paths = buildTracks(
    {
      originLonLat: [3.6333, 26.13239],
      metresPerDegreeXZ: [27254.446825068877, -30323.35042414948],
    },
    crew,
    [1, 2, 3].map((eva) => ({ eva, points: [[0, 0, 0, true]] })),
  );
  expect(new Set(rows.map((p) => p.id)).size).toBe(rows.length);
  expect(rows).toHaveLength(1153);
  expect(rows.filter((p) => p.mount === "disputed").map((p) => p.id)).toEqual(
    [11867, 11868, 11869, 11870, 11871].map((n) => `AS15-88-${String(n)}`),
  );
  expect(rows.filter((p) => p.mount !== "disputed" && !p.view)).toHaveLength(350);
  expect(rows.filter((p) => p.view)).toHaveLength(798);
  for (const p of rows) {
    expect(times.get(p.id)).toBe(secondsToTimeId(p.get));
    if (p.mount === "disputed") {
      expect(p).not.toHaveProperty("x");
      expect(p).not.toHaveProperty("z");
      expect(p).not.toHaveProperty("view");
      expect(photosAt(rows, p.eva, p.get).some((shot) => shot.id === p.id)).toBe(false);
      continue;
    }
    if (p.mount === "window" || p.mount === "hatch") {
      expect([p.x, p.z, p.height]).toEqual([0, 0, p.mount === "window" ? 5 : 7]);
      continue;
    }
    if (p.mount === "rover") {
      if (p.id === "AS15-85-11472") expect([p.x, p.z]).toEqual([658.084, 3213.279]);
      continue;
    }
    if (p.mount === "panorama") {
      expect([p.x, p.z]).toEqual([916, 4519]);
      expect(p.id).toMatch(/^AS15-90-122(0[1-9]|1[0-9]|2[0-2])$/);
      continue;
    }
    if (p.mount === "wheelbase") {
      expect([p.x, p.z]).toEqual([-65.484, -44.878]);
      continue;
    }
    const path = paths.get(p.eva)?.[p.person === "Irwin" ? "LMP" : "CDR"];
    const fix = position(path ?? [], p.positionGet ?? p.get);
    expect(fix?.x).toBeCloseTo(p.x, 3);
    expect(fix?.z).toBeCloseTo(p.z, 3);
  }
});

test("both hatch magazines, 500 mm targets and shadow transfers have views", () => {
  const hatch = rows.filter((p) => p.mount === "hatch");
  expect(hatch).toHaveLength(78);
  expect(hatch.every((p) => p.view)).toBe(true);
  const view = (id: string) => rows.find((p) => p.id === id)?.view;
  expect(view("AS15-85-11376")?.bearing).toBeCloseTo(209.91, 1);
  expect(view("AS15-84-11241")?.bearing).toBeCloseTo(308.1, 0);
  expect(view("AS15-82-11134")).toMatchObject({ approximate: true, shadow: true });
  for (const n of [12246, 12247, 12248]) expect(view("AS15-90-" + String(n))).toBeDefined();
});

test("the Station 7 sweep appears in order with distinct calibrated views", () => {
  const now = photosAt(rows, 2, t);
  const start = timeStrToSeconds("145:28:12");
  expect(now.length - photosAt(rows, 2, start - 0.01).length).toBe(22);
  expect(photosAt(rows, 2, start).at(-1)?.id).toBe("AS15-90-12201");
  const sweep = now.filter((p) => p.id >= "AS15-90-12201" && p.id <= "AS15-90-12222");
  expect(new Set(sweep.map((p) => p.get)).size).toBe(22);
  expect(sweep.filter((p) => p.view && p.mount === "panorama")).toHaveLength(22);
  const bearings = sweep.map((p) => p.view?.bearing ?? NaN);
  const steps = bearings.map((bearing, i) => {
    const next = bearings[(i + 1) % bearings.length] ?? NaN;
    return (next - bearing + 360) % 360;
  });
  expect(steps.every((step) => step > 0 && step < 30)).toBe(true);
  expect(steps.reduce((sum, step) => sum + step, 0)).toBeCloseTo(360);

  const views = rows.filter((p) => p.view);
  for (const { view } of views) {
    if (!view) throw new Error("Missing measurement");
    const [axis, ...corners] = view.rays;
    const center = new Vector3(...axis);
    expect(((Math.atan2(center.x, -center.z) * 180) / Math.PI + 360) % 360).toBeCloseTo(
      view.bearing,
      4,
    );
    expect(center.length()).toBeCloseTo(1, 5);
    for (const ray of corners) expect(center.dot(new Vector3(...ray))).toBeCloseTo(1, 5);
  }
});

test("rebuild markers on new terrain and clear future geometry on reverse seeks", () => {
  const layer = makePhotoMarkers();
  const current = photosAt(rows, 2, t).filter(
    (p) => p.id >= "AS15-90-12201" && p.id <= "AS15-90-12222",
  );
  const before = photosAt(current, 2, timeStrToSeconds("145:28:22"));
  const draw = (shots: Exposure[], ground: number) => {
    layer.update(shots, shots.find((p) => p.view)?.id, () => ground, true);
    layer.scale(new Vector3(916, 100, 4525), 0.2, 1);
    const points = layer.group.children.find((c) => c instanceof Points);
    if (!(points instanceof Points)) throw new Error("Missing camera points");
    const positions = (points.geometry as BufferGeometry).getAttribute("position");
    expect(positions.count).toBe(shots.length);
    if (shots.length) expect(positions.getY(0)).toBeCloseTo(ground + 1.4);
    expect(layer.pinPosition()?.y).toBe(shots.length ? ground + 1.4 : undefined);
    let faces = 0;
    layer.group.traverse((obj) => {
      if (obj.type === "Mesh") faces++;
    });
    return faces;
  };
  expect(draw(current, 11)).toBe(1);
  expect(draw(before, 12)).toBe(1);
  expect(draw(current, 12)).toBe(1);
  expect(draw([], 12)).toBe(0);
  layer.dispose();
});

test("photo hits use the rendered positions and prefer the selected exposure at a shared pin", () => {
  const markers = makePhotoMarkers();
  const camera = new PerspectiveCamera(60, 2, 0.1, 100);
  camera.setViewOffset(800, 400, 0, -50, 800, 400);
  camera.updateMatrixWorld();
  const base: Exposure = { id: "A", get: 1, eva: 1, person: "Scott", mount: "walk", x: 0, z: -20 };
  const second = { ...base, id: "B", get: 2 };
  const side = { ...base, id: "C", x: 5 };
  const group = [{ ...base, x: 99 }, base, second, side, { ...base, id: "behind", z: 20 }];
  const hit = (x: number) => markers.pick(camera, new Vector2(x, -0.25), 800, 400, 9);
  const update = (focus?: string) => {
    markers.update(group, focus, (p) => (p.x === 99 ? NaN : -1.4), false);
  };
  update("A");
  expect(hit(0)).toBe(base);
  expect(hit(0.217)).toBe(side);
  expect(hit(0.1)).toBeUndefined();
  update();
  expect(hit(0)).toBe(second);
  markers.group.visible = false;
  expect(hit(0)).toBeUndefined();
  markers.group.visible = true;
  markers.update([], undefined, () => 0, false);
  expect(hit(0)).toBeUndefined();
  markers.dispose();
});

test("the inset connector stops at the pin rim and keeps the pin clear when enlarged", () => {
  const link = photoLink(450, 480, 511, 420, 780);
  expect(link.shift).toBe(0);
  expect(Math.hypot(link.startX - 450, link.startY - 480)).toBeCloseTo(6);
  expect([link.endX, link.endY]).toEqual([514, 417]);
  const large = photoLink(450, 480, 150, 705, 780);
  expect(large.shift).toBe(265);
  expect(large.startY).toBe(739);
  expect(large.endX).toBe(450);
  expect(large.endY).toBe(702);
});

test("the measured frame fits around the optical axis in landscape and portrait", () => {
  for (const { view } of rows) {
    if (!view) continue;
    for (const aspect of [376 / 652, 913 / 803, 1.78]) {
      const camera = new PerspectiveCamera(scanFov(view, aspect), aspect, 0.05, 30000);
      const [axis, ...corners] = view.rays;
      camera.lookAt(new Vector3(...axis));
      camera.updateMatrixWorld();
      const center = new Vector3(...axis).project(camera);
      expect(Math.hypot(center.x, center.y)).toBeLessThan(1e-6);
      const frame = corners.map((ray) => new Vector3(...ray).project(camera));
      const extent = Math.max(...frame.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
      expect(extent).toBeCloseTo(0.72, 5);
      expect(frame.map((p) => [Math.sign(p.x), Math.sign(p.y)])).toEqual([
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ]);
    }
  }
});

test("photo playback reaches every surface scan in GET order without retiming batches", () => {
  const views = rows;
  let at = photoSequence(views, 0);
  expect(at.current).toBeUndefined();
  expect(at.previous).toBeUndefined();
  for (const [i, photo] of views.entries()) {
    expect(at.next).toBe(photo);
    if (at.nextAt === undefined) throw new Error("Missing playback time");
    expect(at.nextAt).toBeGreaterThanOrEqual(photo.get);
    at = photoSequence(views, at.nextAt);
    expect(at.current).toBe(photo);
    expect(at.previous).toBe(views[i - 1]);
    expect(photoSequence(views, photo.get, photo.id).current).toBe(photo);
  }
  expect(at.next).toBeUndefined();
  const window = timeStrToSeconds("107:31:57");
  expect(photoSequence(views, window + 4).current?.id).toBe("AS15-85-11384");
  expect(photoSequence(views, window + 4, "AS15-85-11385").current?.id).toBe("AS15-85-11386");
});

test("a break in coverage returns to terrain, including before the first and after the last frame", () => {
  const views = rows;
  const end = timeStrToSeconds("145:29:29");
  expect(photoSequence(views, end + 7).current?.id).toBe("AS15-90-12222");
  const gap = photoSequence(views, end + 8);
  expect(gap.current).toBeUndefined();
  expect(gap.previous?.id).toBe("AS15-90-12222");
  expect(gap.next?.id).toBe("AS15-86-11662");
  expect(photoSequence(views, end + 306).current).toBe(gap.next);
  expect(photoSequence(views, end - 3).current?.id).toBe("AS15-90-12221");
  expect(photoSequence(views, timeStrToSeconds("170:00:00")).current).toBeUndefined();
  const a = views[0];
  if (!a || a.mount === "disputed") throw new Error("No views");
  expect(largeGap(a, { ...a, get: a.get + 60, x: a.x + 100 })).toBe(false);
  expect(largeGap(a, { ...a, get: a.get + 61 })).toBe(true);
  expect(largeGap(a, { ...a, x: a.x - 101 })).toBe(true);
});

test("Playback holds Irwin’s last panorama frame until the next nearby exposure", () => {
  const stamp = timeStrToSeconds("122:15:00");
  const at = photoSequence(rows, stamp);
  expect(at.current?.id).toBe("AS15-85-11415");
  expect(at.current?.view).toBeDefined();
  expect(at.nextAt).toBe(stamp + 25);
  expect(photoSequence(rows, stamp + 24.99).current).toBe(at.current);
  expect(photoSequence(rows, stamp + 25).current?.id).toBe("AS15-85-11416");
});

test("photo timers track both neighbours through gaps and shared exposure times", () => {
  const stamp = timeStrToSeconds("145:09:54");
  const at = photoSequence(rows, stamp);
  expect(at.current?.id).toBe("AS15-90-12195");
  expect(at.previousAt).toBe(stamp - 36);
  expect(at.nextAt).toBe(stamp + 36);
  expect(photoInterval(35.8)).toBe("00:36");
  expect(photoInterval(3661)).toBe("61:01");
  const held = photoSequence(rows, stamp + 8);
  expect(held.current).toBe(at.current);
  expect(held.previousAt).toBe(stamp - 36);
  expect(held.nextAt).toBe(stamp + 36);
  const end = timeStrToSeconds("145:29:29");
  const gap = photoSequence(rows, end + 8);
  expect(gap.previousAt).toBe(end);
  expect(gap.nextAt).toBe(end + 306);
  const group = timeStrToSeconds("107:31:57");
  expect(photoSequence(rows, group + 9).previousAt).toBe(group + 4);
  expect(photoSequence(rows, group + 9).nextAt).toBe(group + 12);
  const stereo = photoSequence(rows, timeStrToSeconds("145:12:20"));
  expect(stereo.current?.view?.bearing).toBeCloseTo(303.97, 2);
  expect(stereo.next?.view?.bearing).toBeCloseTo(301.12, 2);
});

test("flights interpolate the actual eye, preserve interrupted poses, and rise over large gaps", () => {
  const flight = makeFlight();
  const start = new PerspectiveCamera(40);
  start.position.set(0, 2, 0);
  start.setViewOffset(100, 100, 0, -10, 100, 100);
  const end = new PerspectiveCamera(60);
  end.position.set(20, 4, 0);
  end.rotation.y = Math.PI / 2;
  flight.begin(start, 0, false, 500);
  const eye = end.clone();
  expect(flight.apply(eye, 250, 0)).toEqual({ moving: true, shift: 0.05 });
  expect(eye.position.toArray()).toEqual([10, 3, 0]);
  expect(eye.fov).toBe(50);
  expect(eye.rotation.y).toBeCloseTo(Math.PI / 4);
  flight.begin(eye, 250, true, 1000);
  const interrupted = start.clone();
  flight.apply(interrupted, 250, 0);
  expect(interrupted.position).toEqual(eye.position);
  const top = start.clone();
  flight.apply(top, 750, 0);
  expect(top.position.y).toBeGreaterThan(180);
  expect(top.getWorldDirection(new Vector3()).y).toBeCloseTo(-1);
  expect(flight.apply(start, 1250, 0.1).moving).toBe(false);
  expect(start.position.toArray()).toEqual([0, 2, 0]);
  flight.begin(start, 1300, true, 0);
  expect(flight.apply(end, 1300, 0).moving).toBe(false);
  expect(end.position.toArray()).toEqual([20, 4, 0]);
});
