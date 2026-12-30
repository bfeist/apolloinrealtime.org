import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  SRGBColorSpace,
  Texture,
  Vector3,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { largeGap } from "./photoMode.js";
import { lensHeight, type Exposure, type SurfacePhoto } from "./photos.js";

type Field = NonNullable<Exposure["view"]>;

export async function loadScan(url: string, signal: AbortSignal) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  const cancel = () => {
    image.removeAttribute("src");
  };
  signal.addEventListener("abort", cancel);
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

// Leave the horizon level. The measured corners carry film roll and scan skew.
// Fit the entire scan with some landscape around it even on a portrait screen.
export function scanFov(field: Field, aspect: number) {
  const [axis, ...corners] = field.rays;
  const forward = new Vector3(...axis).normalize();
  const right = forward
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const up = right.clone().cross(forward);
  let extent = 0;
  for (const corner of corners) {
    const ray = new Vector3(...corner);
    extent = Math.max(extent, Math.abs(ray.dot(right)) / aspect, Math.abs(ray.dot(up)));
  }
  return 2 * MathUtils.radToDeg(Math.atan(extent / 0.72));
}

// Start from the last rendered pose, including a partially completed flight.
// The destination stays live as the terrain refines or the user turns the lens.
export function makeFlight() {
  const from = new PerspectiveCamera();
  const overhead = new PerspectiveCamera(46, 1, 0.5);
  overhead.rotation.x = -Math.PI / 2;
  let started = 0;
  let duration = 0;
  let viaOverhead = false;
  let oldShift = 0;
  return {
    begin(eye: PerspectiveCamera, now: number, detour: boolean, durationMs: number) {
      from.copy(eye);
      oldShift = eye.view?.enabled ? -eye.view.offsetY / eye.view.fullHeight : 0;
      started = now;
      viaOverhead = detour;
      duration = durationMs;
    },
    apply(eye: PerspectiveCamera, now: number, shift: number) {
      if (!duration || now >= started + duration) {
        duration = 0;
        return { moving: false, shift };
      }
      let t = (now - started) / duration;
      let source = from;
      if (viaOverhead) {
        const distance = from.position.distanceTo(eye.position);
        overhead.position.lerpVectors(from.position, eye.position, 0.5);
        overhead.position.y = Math.max(from.position.y, eye.position.y) + Math.max(180, distance);
        if (t < 0.5) {
          eye.position.copy(overhead.position);
          eye.quaternion.copy(overhead.quaternion);
          eye.fov = overhead.fov;
          eye.near = overhead.near;
          t *= 2;
        } else {
          source = overhead;
          t = 2 * t - 1;
        }
      }
      const weight = 1 - MathUtils.smoothstep(t, 0, 1);
      eye.position.lerp(source.position, weight);
      eye.quaternion.slerp(source.quaternion, weight);
      eye.fov = MathUtils.lerp(eye.fov, source.fov, weight);
      eye.near = MathUtils.lerp(eye.near, source.near, weight);
      return { moving: true, shift: MathUtils.lerp(shift, oldShift, weight) };
    },
  };
}

export function makePhotoView(canvas: HTMLCanvasElement, invalidate: () => void) {
  // Use a unit orbit purely for direction and zoom. Dragging never moves the
  // eye away from the exposure and never changes the saved traverse orbit.
  const direction = new PerspectiveCamera();
  const controls = new OrbitControls(direction, canvas);
  controls.enabled = false;
  controls.enablePan = false;
  controls.rotateSpeed = -0.45;
  controls.minDistance = 0.2;
  controls.maxDistance = 1.65;
  controls.addEventListener("change", invalidate);
  const material = new MeshBasicMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    forceSinglePass: true,
  });
  const plate = new Mesh(new BufferGeometry(), material);
  plate.visible = false;
  const origin = new Vector3();
  let active: SurfacePhoto | undefined;
  let field: Field | undefined;
  const flight = makeFlight();
  let opacity = 1;
  let appeared: number | undefined;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  function reset() {
    if (!field) return;
    direction.position
      .set(...field.rays[0])
      .normalize()
      .negate();
    controls.update();
  }
  return {
    plate,
    controls,
    reset,
    update(
      eye: PerspectiveCamera,
      photo: SurfacePhoto | undefined,
      image: HTMLImageElement | undefined,
      alpha: number,
      project: boolean,
      step: boolean,
    ) {
      const nextField = project ? photo?.view : undefined;
      if (photo !== active || field !== nextField) {
        // Explicit photo navigation goes straight to the requested lens.
        // Playback and timeline seeks still use the overhead gap rule.
        const detour = !!(
          !step &&
          active &&
          photo &&
          (field ?? nextField) &&
          largeGap(active, photo)
        );
        // Keep the map and pin steady as a batch of scans changes in place.
        const samePoint =
          active &&
          photo &&
          !field &&
          !nextField &&
          active.mount !== "disputed" &&
          photo.mount !== "disputed" &&
          active.x === photo.x &&
          active.z === photo.z &&
          active.eva === photo.eva;
        if (!samePoint) {
          const duration = detour ? 1700 : active && photo ? 480 : 850;
          flight.begin(eye, performance.now(), detour, reduce.matches || !eye.view ? 0 : duration);
        }
        appeared = undefined;
        active = photo;
        field = nextField;
        controls.enabled = !!field;
        if (field) {
          reset();
          plate.geometry.dispose();
          const geometry = new BufferGeometry();
          geometry.setAttribute(
            "position",
            new Float32BufferAttribute(field.rays.slice(1).flat(), 3),
          );
          geometry.setAttribute("uv", new Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
          geometry.setIndex([0, 1, 2, 0, 2, 3]);
          plate.geometry = geometry;
        }
      }
      if (material.map?.image !== image) {
        material.map?.dispose();
        material.map = image ? new Texture(image) : null;
        if (material.map) {
          material.map.colorSpace = SRGBColorSpace;
          material.map.needsUpdate = true;
        }
        material.needsUpdate = true;
      }
      opacity = alpha;
      invalidate();
    },
    apply(
      eye: PerspectiveCamera,
      aspect: number,
      height: (point: Vector3) => number,
      shift: number,
    ) {
      plate.visible = false;
      const now = performance.now();
      if (active && active.mount !== "disputed" && !field) {
        // Keep the pin clear of the corner inset on small screens.
        shift = Math.max(shift, 0.12);
      }
      if (active && active.mount !== "disputed" && field) {
        origin.set(active.x, 0, active.z);
        origin.y = height(origin) + (active.height ?? lensHeight);
        if (!Number.isFinite(origin.y)) return { orbit: true, shift };
        eye.position.copy(origin);
        eye.quaternion.copy(direction.quaternion);
        const half = MathUtils.degToRad(scanFov(field, aspect) / 2);
        eye.fov = 2 * MathUtils.radToDeg(Math.atan(Math.tan(half) * direction.position.length()));
        eye.near = 0.05;
        shift = 0;
      }
      const pose = flight.apply(eye, now, shift);
      if (pose.moving) {
        const floor = height(eye.position);
        if (Number.isFinite(floor)) eye.position.y = Math.max(eye.position.y, floor + lensHeight);
        invalidate();
      } else if (field && material.map) {
        // The four rays register the scan only at the lens, never in flight.
        appeared ??= now;
        const fade = reduce.matches ? 1 : MathUtils.smoothstep(now - appeared, 0, 160);
        if (fade < 1) invalidate();
        plate.position.copy(origin);
        material.opacity = opacity * fade;
        plate.visible = material.opacity > 0;
      }
      const corner = field && !pose.moving ? new Vector3(...field.rays[2]).add(origin) : undefined;
      return { orbit: !field && !pose.moving, shift: pose.shift, corner };
    },
    dispose() {
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      plate.geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
  };
}
