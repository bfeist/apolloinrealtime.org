import { PerspectiveCamera, type Scene, type Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { currentGet } from "../../store/missionStore.js";
import { pointing, type TvDisplay, type TvMoment, type TvSession } from "./tv.js";
import { TvPlayback } from "./tvPlayback.js";
import { aimTv, TvView, type TvPose } from "./tvView.js";

// On entry during a break, orient the terrain using a neighbouring known
// direction at this pivot. This never supplies a pose to a video texture.
function terrainDirection(session: TvSession, time: number): TvPose | undefined {
  const runs = session.shots.flatMap((shot) => shot.runs);
  const prior = runs
    .slice()
    .reverse()
    .find((run) => run.start <= time);
  const p = prior ? prior.poses.at(-1) : runs[0]?.poses[0];
  if (p) return { az: p[0], pitch: p[1], roll: p[2], focal: p[3] };
}

export function makeTvCamera(
  canvas: HTMLCanvasElement,
  scene: Scene,
  root: string,
  invalidate: () => void,
) {
  const player = new TvPlayback(root);
  const tv = new TvView(scene);
  // The second decoder only opens on hover. Neither seeking it nor changing
  // its site can affect the playback texture, clock or visited panorama.
  const probe = new TvPlayback(root);
  const overlay = new TvView(scene, true);
  const direction = new PerspectiveCamera();
  const controls = new OrbitControls(direction, canvas);
  controls.enabled = false;
  controls.enablePan = false;
  controls.rotateSpeed = -0.45;
  controls.minDistance = 0.12;
  controls.maxDistance = 2.5;
  controls.addEventListener("change", invalidate);
  let state: TvDisplay | undefined;
  let last: TvPose | undefined;
  let label = "";
  function explore() {
    if (state?.follow) state.explore();
  }
  controls.addEventListener("start", explore);
  function update(next?: TvDisplay) {
    // A seek directly into a loss uses the local background direction.
    // During continuous playback keep the eye at the last displayed frame.
    if (
      state &&
      next?.follow &&
      (next.playback.time < state.playback.time || next.playback.time - state.playback.time > 1)
    ) {
      last = undefined;
    }
    if (state?.playback.session !== next?.playback.session) {
      last = undefined;
      tv.suspend();
    }
    if (!next?.playback.clip) player.clear();
    if (!next?.preview?.clip) {
      probe.clear();
      overlay.suspend();
    }
    state = next;
    controls.enabled = !!state;
    invalidate();
  }
  function center(pose: TvPose) {
    direction.rotation.set((pose.pitch * Math.PI) / 180, (-pose.az * Math.PI) / 180, 0, "YXZ");
    direction.position.set(0, 0, 1).applyQuaternion(direction.quaternion);
    controls.update();
  }

  function draw(
    { time, session, shot, clip }: TvMoment,
    decoder: TvPlayback,
    layer: TvView,
    playing: boolean,
    trail: boolean,
  ) {
    const now = playing ? currentGet() : time;
    const skip = layer === overlay && (!shot || !clip || !pointing(shot, now, clip.rate));
    const video = clip && !skip && decoder.update(clip, now, playing);
    // Sample the presented picture between GET ticks. During a seek use
    // mission time for the background eye until the decoder catches up.
    const get = video && playing ? clip.start + (decoder.frameTime - clip.offset) / clip.rate : now;
    const pose = shot && clip ? pointing(shot, get, clip.rate) : undefined;
    const id = String(session?.start);
    const message = !shot
      ? "No recording"
      : !clip || decoder.error
        ? "TV unavailable"
        : !pose
          ? "No terrain fix"
          : !video
            ? "Loading TV…"
            : pose.ridge
              ? "Skyline match"
              : "Estimated view";
    if (video && pose) layer.show(video, pose, get, id, trail);
    else if (session) layer.hide(get, id, trail);
    if (!skip && clip && !decoder.error && (!video || playing)) invalidate();
    return { pose, message };
  }

  function apply(eye: PerspectiveCamera, aspect: number, height: (p: Vector3) => number) {
    if (!state) return false;
    const { playback, preview, playing, trail, follow, status } = state;
    const live = draw(playback, player, tv, playing, trail);
    const { session, time } = preview ?? playback;
    const same = session === playback.session;
    tv.visible = same && !!session;
    const sample = preview && draw(preview, probe, overlay, false, false);
    const message = sample ? "Preview · " + sample.message : live.message;
    if (message !== label) {
      label = message;
      status(label);
    }
    if (playback.session && !playback.session.moving) {
      const base = live.pose ?? last ?? terrainDirection(playback.session, playback.time);
      if (base && (follow || !last)) center(base);
      last = base;
    }
    if (!session || session.moving) return false;
    const view = sample?.pose ?? (same ? last : terrainDirection(session, time));
    if (!view) return false;
    eye.position.set(session.x, 0, session.z);
    eye.position.y = height(eye.position) + (session.height ?? 1.6);
    if (!Number.isFinite(eye.position.y)) return false;
    aimTv(eye, view, aspect);
    if (!follow && same) {
      eye.quaternion.copy(direction.quaternion);
      eye.fov =
        (360 / Math.PI) *
        Math.atan(Math.tan((direction.fov * Math.PI) / 360) * direction.position.length());
    } else if (!sample) direction.fov = eye.fov;
    tv.update(eye);
    overlay.update(eye);
    return true;
  }
  return {
    controls,
    update,
    apply,
    explore,
    reset() {
      if (last) center(last);
    },
    dispose() {
      controls.removeEventListener("start", explore);
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      player.dispose();
      probe.dispose();
      tv.dispose();
      overlay.dispose();
    },
  };
}
