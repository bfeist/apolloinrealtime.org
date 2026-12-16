import { PerspectiveCamera, Raycaster, Vector2, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { drawOverlay } from "./overlay.js";
import { makeMarkers, type Vehicle, type VehicleMesh } from "./markers.js";
import { makeTrails } from "./trails.js";
import { makeTerrain } from "./valley.js";
import type { Raster, Surface } from "./terrain.js";
import type { Frame } from "./tracks.js";

export function createViewer(
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  surface: Surface,
) {
  const ctx = overlay.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const camera = new PerspectiveCamera(46, 1, 0.5, 30000);
  const eye = camera.clone();
  const distant = camera.clone();
  renderer.autoClear = false;
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minPolarAngle = 0.015;
  controls.minDistance = 20;
  controls.maxDistance = 9500;
  controls.rotateSpeed = 0.65;
  const terrain = makeTerrain(surface, renderer.capabilities.getMaxAnisotropy());
  // Eagle's ladder faces west (-X). The shared LM mesh has its ladder on +Z.
  const markers = makeMarkers(surface.walking ? -Math.PI / 2 : 0);
  const trails = makeTrails();
  terrain.scene.add(markers.group, trails.group);
  let frame: Frame | undefined;
  const raycaster = new Raycaster();
  let pending = 0;
  const draw = () => {
    pending = 0;
    if (!frame || !canvas.clientHeight) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    // Correct the rendered eye only. OrbitControls retains the requested angle
    // as the camera passes over rises or the crew moves onto a different slope.
    eye.position.copy(camera.position);
    const target = controls.target;
    const sample = new Vector3();
    for (let i = 1; i <= 64; i++) {
      const t = i / 64;
      sample.lerpVectors(target, camera.position, t);
      const ground = terrain.height(sample);
      if (Number.isFinite(ground)) {
        eye.position.y = Math.max(eye.position.y, target.y + (ground - target.y) / t + 1.6);
      }
    }
    eye.lookAt(target);
    const distance = eye.position.distanceTo(target);
    const metresPerPixel = (2 * distance * Math.tan((eye.fov * Math.PI) / 360)) / h;
    // At low angles, put the traverse below center to leave room for ridgelines.
    const shift = Math.max(0, 0.2 * (1 - (Math.PI / 2 - controls.getPolarAngle()) / 0.46));
    eye.near = Math.max(0.25, distance / 100);
    eye.setViewOffset(w, h, 0, -h * shift, w, h);
    markers.update(frame, terrain.height, metresPerPixel);
    trails.scale(metresPerPixel);
    renderer.clear();
    if (terrain.background) {
      // Keep foreground depth precision while including the 100+ km skyline.
      distant.copy(eye);
      distant.near = 20;
      distant.far = 200000;
      distant.updateProjectionMatrix();
      renderer.render(terrain.background, distant);
      renderer.clearDepth();
    }
    renderer.render(terrain.scene, eye);
    drawOverlay(ctx, w, h, metresPerPixel, controls.getAzimuthalAngle());
  };
  function invalidate() {
    if (!pending) pending = requestAnimationFrame(draw);
  }
  function reset() {
    camera.position.set(93, 32, -91).add(controls.target);
    controls.update();
  }
  function follow(next: Frame) {
    frame = next;
    const target = new Vector3(next.center.x, terrain.height(next.center), next.center.z);
    if (!target.equals(controls.target)) {
      // Translate eye and pivot together, preserving the user's orbit across seeks.
      camera.position.sub(controls.target).add(target);
      controls.target.copy(target);
      controls.update();
    }
    invalidate();
  }
  const resize = new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    overlay.width = Math.round(w * ratio);
    overlay.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (frame) follow(frame);
  });
  resize.observe(canvas);
  controls.addEventListener("change", invalidate);
  reset();
  return {
    reset,
    setVehicle(name: Vehicle, mesh: VehicleMesh) {
      markers.setVehicle(name, mesh);
      invalidate();
    },
    update(next: Frame, tiles: Map<number, Raster>, fine: Map<number, Raster>) {
      const changed = terrain.update(tiles, fine);
      trails.update(next, terrain.height, changed);
      follow(next);
    },
    pick(clientX: number, clientY: number, tolerance: number) {
      if (!frame) return;
      const { left, top, width, height } = canvas.getBoundingClientRect();
      const point = new Vector2(
        (2 * (clientX - left)) / width - 1,
        1 - (2 * (clientY - top)) / height,
      );
      // The rendered eye includes the horizon shift and terrain clearance.
      raycaster.setFromCamera(point, eye);
      return markers.pick(raycaster, point, width, height, tolerance);
    },
    zoom(factor: number) {
      camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      controls.update();
    },
    turn(x: number, y: number) {
      controls.rotateLeft(x);
      controls.rotateUp(y);
      controls.update();
    },
    dispose() {
      resize.disconnect();
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      cancelAnimationFrame(pending);
      markers.dispose();
      trails.dispose();
      terrain.dispose();
      renderer.dispose();
    },
  };
}
