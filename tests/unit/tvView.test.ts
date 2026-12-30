import { Matrix4, PerspectiveCamera, Scene, Vector3 } from "three";
import { afterEach, expect, test, vi } from "vitest";
import { makeTvCamera } from "../../src/components/surface/tvCamera.js";
import type { TvMoment, TvSession } from "../../src/components/surface/tv.js";
import { maskTrail } from "../../src/components/surface/tvMask.js";
import { aimTv, TvView } from "../../src/components/surface/tvView.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

const pose = { az: 90, pitch: 0, roll: 7, focal: 879 };
const frame = {
  readyState: 4,
  HAVE_CURRENT_DATA: 2,
  seeking: false,
  paused: true,
};
const video = frame as HTMLVideoElement;

function setup() {
  const scene = new Scene();
  const tv = new TvView(scene);
  const group = scene.children[0];
  if (!group) throw new Error("Missing TV projection");
  const draw = vi.fn();
  vi.stubGlobal("document", {
    createElement(tag: string) {
      if (tag === "video")
        return {
          ...frame,
          HAVE_METADATA: 1,
          currentTime: 0,
          pause: vi.fn(),
          load: vi.fn(),
          removeAttribute: vi.fn(),
        };
      return {
        getContext() {
          return {
            canvas: this,
            drawImage: draw,
            getImageData: () => ({ data: new Uint8ClampedArray(384 * 288 * 4) }),
            putImageData: vi.fn(),
          };
        },
      };
    },
  });
  return { scene, tv, group, draw };
}

test("only confirmed displaced pixels enter the trail", () => {
  const prior = new Uint8ClampedArray(100 * 80 * 4).fill(106);
  const sample = prior.slice();
  const offset = (x: number, y: number) => 4 * (100 * y + x);
  for (let y = 25; y < 47; y++)
    for (let x = 30; x < 42; x++) {
      sample.fill(190, offset(x, y), offset(x, y) + 3);
    }
  sample.set([163, 72, 117], offset(55, 25));
  sample.fill(255, offset(65, 50), offset(65, 50) + 3);
  maskTrail(sample, prior, 100, 80, new Matrix4().makeTranslation(0.15, 0, 0));
  expect(sample[offset(36, 30) + 3]).toBe(0);
  expect(sample[offset(55, 25) + 3]).toBe(0);
  expect(sample[offset(65, 50) + 3]).toBe(0);
  expect(sample[offset(64, 40) + 3]).toBe(255);
  expect(sample[offset(90, 40) + 3]).toBe(0);
  expect(sample[offset(36, 30)]).toBe(190);
  maskTrail(sample, prior, 100, 80, new Matrix4());
  expect(sample[offset(64, 40) + 3]).toBe(0);
});

test("TV and the level viewer point east from the same terrain eye", () => {
  const { tv, group } = setup();
  const eye = new PerspectiveCamera();
  eye.position.set(915, 2, 4527);
  aimTv(eye, pose, 4 / 3);
  eye.updateProjectionMatrix();
  eye.updateMatrixWorld();
  tv.update(eye);
  tv.show(video, pose, 5, "7", true);
  group.updateMatrixWorld();
  const live = group.children[0];
  if (!live) throw new Error("Missing live frame");
  const center = live.getWorldPosition(new Vector3());
  expect(center.distanceTo(new Vector3(916, 2, 4527))).toBeLessThan(1e-8);
  const corner = live.localToWorld(new Vector3(0.5, 0.5, 0)).project(eye);
  expect(corner.x).toBeGreaterThan(0);
  expect(corner.y).toBeCloseTo(0.65);
  tv.dispose();
});

test("only visited fields survive panning, zooming, rewind and site changes", () => {
  const { scene, tv, group, draw } = setup();
  const visible = () => group.children.filter((m) => m.visible).length;
  tv.show(video, pose, 10, "7", true);
  tv.show(video, pose, 11, "7", true);
  tv.show(video, { ...pose, az: 103 }, 12, "7", true);
  tv.show(video, { ...pose, az: 103, focal: 2200 }, 13, "7", true);
  expect(draw).toHaveBeenCalledTimes(3);
  expect(visible()).toBe(4);
  tv.hide(14, "7", false);
  expect(visible()).toBe(0);
  tv.hide(11, "7", true);
  expect(visible()).toBe(1);
  tv.hide(14, "7", true);
  expect(visible()).toBe(1);
  tv.suspend();
  expect(visible()).toBe(0);
  tv.show(video, pose, 15, "8", false);
  expect(group.children).toHaveLength(1);
  expect(visible()).toBe(1);
  tv.dispose();
  expect(scene.children).toHaveLength(0);
});

test("hover layers a separate frame over playback and retains its trail and terrain eye through gaps", () => {
  const { scene, tv, draw } = setup();
  tv.dispose();
  const canvas = {
    style: {},
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ownerDocument: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
  } as unknown as HTMLCanvasElement;
  const camera = makeTvCamera(canvas, scene, "/video", vi.fn());
  const eye = new PerspectiveCamera();
  const clip = {
    id: "a",
    title: "a",
    file: "a.mp4",
    start: 10,
    end: 20,
    offset: 0,
    rate: 1,
    duration: 10,
  };
  const session: TvSession = {
    name: "Falcon",
    x: 1,
    z: 3,
    start: 10,
    end: 25,
    shots: [
      {
        id: "a",
        start: 10,
        end: 20,
        runs: [
          { start: 10, poses: [[50, 0, 0, 879, 2]] },
          { start: 12, poses: [[80, 3, 0, 879, 1]] },
        ],
      },
    ],
  };
  const moment = (time: number, site = session): TvMoment => ({
    time,
    session: site,
    shot: time < 20 ? site.shots[0] : undefined,
    clip: time < 20 ? clip : undefined,
  });
  const status = vi.fn();
  function show(time: number, preview?: TvMoment) {
    camera.update({
      playback: moment(time),
      preview,
      playing: false,
      follow: true,
      trail: true,
      status,
      explore: vi.fn(),
    });
    // First draw requests the seek, second sees the paused decoder ready.
    for (let i = 0; i < 2; i++) expect(camera.apply(eye, 1, () => 0)).toBe(true);
  }
  show(10);
  show(12);
  const [live, hover] = scene.children;
  if (!live || !hover) throw Error("Missing TV layers");
  const saved = [...live.children];
  expect(saved).toHaveLength(3);
  const before = eye.quaternion.clone();
  show(12, moment(10));
  expect(hover.children).toHaveLength(1);
  expect(hover.children[0]?.renderOrder).toBeGreaterThan(saved[0]?.renderOrder ?? Infinity);
  expect(live.visible).toBe(true);
  expect(saved.every((m) => m.visible)).toBe(true);
  expect(eye.quaternion.equals(before)).toBe(false);
  show(12, moment(10, { ...session, x: 25 }));
  expect(live.visible).toBe(false);
  expect(eye.position.x).toBe(25);
  show(12);
  expect(hover.children).toHaveLength(0);
  expect(live.visible).toBe(true);
  expect(eye.quaternion.equals(before)).toBe(true);
  expect(live.children.map((m) => m.uuid)).toEqual(saved.map((m) => m.uuid));
  show(18);
  expect(status).toHaveBeenLastCalledWith("No terrain fix");
  expect(saved[0]?.visible).toBe(false);
  expect(live.children.filter((m) => m.visible)).toHaveLength(2);
  show(22);
  expect(status).toHaveBeenLastCalledWith("No recording");
  expect(eye.quaternion.equals(before)).toBe(true);
  expect(draw).toHaveBeenCalledTimes(2);
  camera.dispose();
  expect(scene.children).toHaveLength(0);
});
