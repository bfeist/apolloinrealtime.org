import { PerspectiveCamera, Raycaster, Vector2, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { drawOverlay, drawPhotoLink, photoLink } from "./overlay.js";
import { makeMarkers, type Vehicle, type VehicleMesh } from "./markers.js";
import { makePhotoMarkers, type Exposure, type SurfacePhoto } from "./photos.js";
import { makePhotoView } from "./photoView.js";
import { makeTvCamera } from "./tvCamera.js";
import type { TvDisplay } from "./tv.js";
import { makeTrails } from "./trails.js";
import { makeTerrain } from "./valley.js";
import type { Raster, Surface } from "./terrain.js";
import type { Frame } from "./tracks.js";

export function createViewer(
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  surface: Surface,
  videoRoot?: string,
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
  const markers = makeMarkers();
  const trails = makeTrails();
  const photos = makePhotoMarkers();
  const lens = makePhotoView(canvas, invalidate);
  terrain.scene.add(markers.group, trails.group, photos.group, lens.plate);
  const tv = videoRoot ? makeTvCamera(canvas, terrain.scene, videoRoot, invalidate) : undefined;
  const activeControls = () =>
    tv?.controls.enabled ? tv.controls : lens.controls.enabled ? lens.controls : controls;
  let savedOrbit: Vector3 | undefined;
  let frame: Frame | undefined;
  let shrink: HTMLElement | null = null;
  let inset: HTMLElement | null = null;
  const insetResize = new ResizeObserver(invalidate);
  const raycaster = new Raycaster();
  let pending = 0;
  const draw = () => {
    pending = 0;
    if (!frame || !canvas.clientHeight) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    // Correct the rendered eye only. OrbitControls retains the requested angle
    // as the camera passes over rises or the crew moves onto a different slope.
    eye.fov = camera.fov;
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
    if (tv?.controls.enabled) lens.plate.visible = false;
    const pose = tv?.controls.enabled
      ? tv.apply(eye, w / h, terrain.height)
        ? { orbit: false, shift: 0 }
        : { orbit: true, shift }
      : lens.apply(eye, w / h, terrain.height, shift);
    eye.setViewOffset(w, h, 0, -h * pose.shift, w, h);
    markers.group.visible = trails.group.visible = photos.group.visible = pose.orbit;
    markers.update(frame, terrain.height, metresPerPixel);
    trails.scale(metresPerPixel);
    photos.scale(eye.position, metresPerPixel, renderer.getPixelRatio());
    const pin = inset && photos.pinPosition();
    let link;
    if (pin && inset) {
      // Use the same terrain height, orbit and projection as the WebGL dot.
      eye.updateMatrixWorld();
      pin.project(eye);
      if (Math.abs(pin.z) <= 1) {
        const x = ((1 + pin.x) * w) / 2;
        const y = ((1 - pin.y) * h) / 2;
        link = photoLink(x, y, inset.offsetLeft, inset.offsetTop + inset.offsetHeight, h);
        if (link.shift) eye.setViewOffset(w, h, 0, -h * pose.shift - link.shift, w, h);
      }
    }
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
    if (shrink && pose.corner) {
      // Anchor the HTML control to the calibrated top-right corner, including
      // film roll and camera motion. CSS keeps it reachable outside the frame.
      const corner = pose.corner.project(eye);
      const behind = corner.z > 1;
      const x = behind ? w : ((1 + corner.x) * w) / 2;
      const y = behind ? 0 : ((1 - corner.y) * h) / 2;
      shrink.style.setProperty("--corner-x", String(Math.min(x, w - (y < 132 ? 54 : 6))) + "px");
      shrink.style.setProperty("--corner-y", String(y) + "px");
    }
    if (!pose.orbit) ctx.clearRect(0, 0, w, h);
    else {
      drawOverlay(ctx, w, h, metresPerPixel, controls.getAzimuthalAngle());
      if (link) drawPhotoLink(ctx, link);
    }
  };
  function invalidate() {
    if (!pending) pending = requestAnimationFrame(draw);
  }
  function reset() {
    if (tv?.controls.enabled) {
      tv.reset();
      return;
    }
    if (lens.controls.enabled) {
      lens.reset();
      return;
    }
    if (savedOrbit) camera.position.set(0, 200, 4).add(controls.target);
    else camera.position.set(93, 32, -91).add(controls.target);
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
    update(
      next: Frame,
      tiles: Map<number, Raster>,
      fine: Map<number, Raster>,
      exposures: Exposure[],
      focus: string | undefined,
    ) {
      const changed = terrain.update(tiles, fine);
      trails.update(next, terrain.height, changed);
      photos.update(exposures, focus, terrain.height, changed);
      follow(next);
    },
    viewTv(state?: TvDisplay) {
      tv?.update(state);
      controls.enabled = !state && !lens.controls.enabled;
    },
    viewPhoto(
      photo: SurfacePhoto | undefined,
      projection:
        { image: HTMLImageElement | undefined; shrink: HTMLButtonElement | null } | undefined,
      opacity: number,
      step: boolean,
      windowElement: HTMLElement | null,
    ) {
      if (inset !== windowElement) {
        insetResize.disconnect();
        inset = windowElement;
        if (inset) insetResize.observe(inset);
        invalidate();
      }
      shrink = projection?.shrink ?? null;
      controls.enabled = !projection && !tv?.controls.enabled;
      if (photo && !savedOrbit) {
        savedOrbit = camera.position.clone().sub(controls.target);
        camera.position.set(0, 200, 4).add(controls.target);
        controls.update();
      } else if (!photo && savedOrbit) {
        camera.position.copy(savedOrbit).add(controls.target);
        savedOrbit = undefined;
        controls.update();
      }
      lens.update(eye, photo, projection?.image, opacity, !!projection, step);
    },
    pick(clientX: number, clientY: number, tolerance: number) {
      if (!frame || !markers.group.visible || !controls.enabled) return;
      const { left, top, width, height } = canvas.getBoundingClientRect();
      const point = new Vector2(
        (2 * (clientX - left)) / width - 1,
        1 - (2 * (clientY - top)) / height,
      );
      // The rendered eye includes the horizon shift and terrain clearance.
      const photo = photos.pick(eye, point, width, height, tolerance);
      if (photo) return photo;
      raycaster.setFromCamera(point, eye);
      return markers.pick(raycaster, point, width, height, tolerance);
    },
    zoom(factor: number) {
      tv?.explore();
      const orbit = activeControls();
      orbit.object.position.sub(orbit.target).multiplyScalar(factor).add(orbit.target);
      orbit.update();
    },
    turn(x: number, y: number) {
      tv?.explore();
      const orbit = activeControls();
      orbit.rotateLeft(x);
      orbit.rotateUp(y);
      orbit.update();
    },
    dispose() {
      resize.disconnect();
      insetResize.disconnect();
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      cancelAnimationFrame(pending);
      markers.dispose();
      trails.dispose();
      photos.dispose();
      lens.dispose();
      tv?.dispose();
      terrain.dispose();
      renderer.dispose();
    },
  };
}
