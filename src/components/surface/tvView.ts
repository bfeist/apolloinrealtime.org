import {
  CanvasTexture,
  Group,
  LinearFilter,
  MathUtils,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  VideoTexture,
  type PerspectiveCamera,
  type Scene,
} from "three";
import { maskTrail, plateTransform } from "./tvMask.js";

/** Clockwise from north, positive up, right edge up, and 640 × 480 display pixels. */
export interface TvPose {
  az: number;
  pitch: number;
  roll: number;
  focal: number;
}

const rad = MathUtils.degToRad;

// Keep the viewer level, fitting even the raised corners of the tilted image.
export function aimTv(eye: PerspectiveCamera, pose: TvPose, aspect: number, fov?: number) {
  const c = Math.abs(Math.cos(rad(pose.roll)));
  const s = Math.abs(Math.sin(rad(pose.roll)));
  const extent = Math.max((320 * c + 240 * s) / aspect, 240 * c + 320 * s);
  eye.rotation.set(rad(pose.pitch), -rad(pose.az), 0, "YXZ");
  eye.near = 0.05;
  eye.fov = fov ?? 2 * MathUtils.radToDeg(Math.atan(extent / (pose.focal * 0.65)));
}

function picture(
  geometry: PlaneGeometry,
  source: CanvasTexture | VideoTexture,
  live: boolean,
  preview = false,
) {
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { sourceMap: { value: source }, live: { value: live }, preview: { value: preview } },
    vertexShader: `
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    // Both textures carry display RGB. Mask the analogue blanking margins in
    // place so the crop cannot move the optical axis. Feather only the trail.
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D sourceMap;
      uniform bool live;
      uniform bool preview;
      void main() {
        vec2 edge = min(st - vec2(.016, .018), vec2(.961, .965) - st)
          / max(fwidth(st), vec2(.00001));
        float d = min(edge.x, edge.y);
        vec4 sampleColor = texture2D(sourceMap, st);
        vec3 rgb = sampleColor.rgb;
        if (live) {
          // The crop is inside the plane, so MSAA can't smooth its silhouette.
          // Blend a pixel of coverage at both edges and the ends of the brackets.
          float coverage = clamp(d + .5, 0., 1.);
          float corner = clamp(16.5 - max(edge.x, edge.y), 0., 1.);
          float line = mix(clamp(1.75 - d, 0., 1.), clamp(3.5 - d, 0., 1.), corner);
          vec3 border = preview ? vec3(.36, .9, 1.) : vec3(1., .72, .38);
          gl_FragColor = vec4(mix(rgb, border, line), coverage);
        } else {
          if (d < 0.) discard;
          float luma = dot(rgb, vec3(.299, .587, .114));
          float alpha = sampleColor.a * smoothstep(.124, .186, luma) * smoothstep(0., 9., d);
          vec3 archive = mix(vec3(luma), rgb, .74) * vec3(.83, .87, .90);
          gl_FragColor = vec4(archive, alpha);
        }
      }`,
  });
  return new Mesh(geometry, material);
}

type Plate = ReturnType<typeof picture>;

// A plane at unit optical depth gives the same per-pixel rays as the tracker.
// The group's origin follows the terrain eye even when finer DEM tiles arrive.
function place(mesh: Plate, pose: TvPose) {
  mesh.rotation.set(rad(pose.pitch), -rad(pose.az), rad(pose.roll), "YXZ");
  mesh.position.set(0, 0, -1).applyQuaternion(mesh.quaternion);
  mesh.scale.set(640 / pose.focal, 480 / pose.focal, 1);
}

interface Stamp {
  mesh: Plate;
  texture: CanvasTexture;
  context: CanvasRenderingContext2D;
  pixels?: Uint8ClampedArray;
  time: number;
}

// At the wide setting, one sample roughly every 6° covers a full turn.
// Recycle canvases and textures after 64 frames (~27 MiB of RGBA per copy).
const capacity = 64;

export class TvView {
  private readonly group = new Group();
  private readonly geometry = new PlaneGeometry();
  private readonly trail: Stamp[] = [];
  private live?: { mesh: Plate; texture: VideoTexture };
  private session = "";

  constructor(
    scene: Scene,
    private readonly preview = false,
  ) {
    scene.add(this.group);
  }

  set visible(value: boolean) {
    this.group.visible = value;
  }

  update(eye: PerspectiveCamera) {
    this.group.position.copy(eye.position);
  }

  private stamp(video: HTMLVideoElement, current: Plate, time: number) {
    const previous = this.trail.at(-1);
    if (previous) {
      const turn = previous.mesh.quaternion.angleTo(current.quaternion);
      const zoom = Math.abs(Math.log(previous.mesh.scale.x / current.scale.x));
      if (time - previous.time < 0.15 || (turn < current.scale.x * 0.15 && zoom < 0.18)) return;
    }
    // Refresh an overlapping stamp on a return sweep before evicting a view
    // elsewhere on the horizon. Keep wide views behind the zoomed-in detail.
    const overlap = this.trail.findIndex(
      ({ mesh }) =>
        mesh.quaternion.angleTo(current.quaternion) < current.scale.x * 0.1 &&
        Math.abs(Math.log(mesh.scale.x / current.scale.x)) < 0.12,
    );
    let frame =
      overlap >= 0 || this.trail.length >= capacity
        ? this.trail.splice(Math.max(0, overlap), 1)[0]
        : undefined;
    if (!frame) {
      const canvas = document.createElement("canvas");
      canvas.width = 384;
      canvas.height = 288;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      const texture = new CanvasTexture(canvas);
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      const mesh = picture(this.geometry, texture, false);
      this.group.add(mesh);
      frame = { mesh, texture, context, time };
    }
    const { context, mesh } = frame;
    context.drawImage(video, 0, 0, context.canvas.width, context.canvas.height);
    const { width, height } = context.canvas;
    const archive = context.getImageData(0, 0, width, height);
    maskTrail(
      archive.data,
      previous?.pixels,
      width,
      height,
      previous && plateTransform(previous.mesh, current),
    );
    context.putImageData(archive, 0, 0);
    frame.pixels = archive.data;
    frame.time = time;
    frame.texture.needsUpdate = true;
    mesh.position.copy(current.position);
    mesh.quaternion.copy(current.quaternion);
    mesh.scale.copy(current.scale);
    this.trail.push(frame);
  }

  private rewind(time: number) {
    while ((this.trail.at(-1)?.time ?? -Infinity) > time) {
      const frame = this.trail.pop();
      if (!frame) break;
      frame.mesh.removeFromParent();
      frame.mesh.material.dispose();
      frame.texture.dispose();
      frame.context.canvas.width = 0;
    }
  }

  private select(time: number, session: string, trail: boolean) {
    if (this.session !== session) {
      this.clear();
      this.session = session;
    }
    this.rewind(time);
    for (const frame of this.trail) frame.mesh.visible = trail;
  }

  show(video: HTMLVideoElement, pose: TvPose, time: number, session: string, trail: boolean) {
    this.select(time, session, trail);
    if (this.live?.texture.image !== video) {
      this.releaseLive();
      const texture = new VideoTexture(video);
      const mesh = picture(this.geometry, texture, true, this.preview);
      mesh.renderOrder = capacity + (this.preview ? 2 : 1);
      this.group.add(mesh);
      this.live = { mesh, texture };
    }
    const { mesh, texture } = this.live;
    mesh.visible = !video.seeking && video.readyState >= video.HAVE_CURRENT_DATA;
    if (mesh.visible) {
      // A paused seek may have finished before VideoTexture registered its
      // first frame callback. Playback updates arrive from the texture itself.
      if (!texture.version || video.paused) texture.needsUpdate = true;
      place(mesh, pose);
      if (trail && !this.preview) this.stamp(video, mesh, time);
    }
    this.trail.forEach((frame, i) => {
      frame.mesh.renderOrder = i + 1;
    });
  }

  hide(time?: number, session = this.session, trail = true) {
    if (time !== undefined) this.select(time, session, trail);
    if (this.live) this.live.mesh.visible = false;
  }

  private releaseLive() {
    if (!this.live) return;
    this.live.mesh.removeFromParent();
    this.live.mesh.material.dispose();
    this.live.texture.dispose();
    delete this.live;
  }

  suspend() {
    this.releaseLive();
    for (const frame of this.trail) frame.mesh.visible = false;
  }

  clear() {
    this.releaseLive();
    this.rewind(-Infinity);
    this.session = "";
  }

  dispose() {
    this.clear();
    this.group.removeFromParent();
    this.geometry.dispose();
  }
}
