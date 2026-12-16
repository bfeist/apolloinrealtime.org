import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Raycaster,
  RingGeometry,
  type Vector2,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FollowTarget, Frame, Location } from "./tracks.js";

type Height = (p: Location) => number;
export type Vehicle = "Rover" | "LM";

export async function loadVehicle(name: Vehicle, signal: AbortSignal) {
  const response = await fetch("/15/models/" + (name === "LM" ? "falcon" : "rover") + ".glb", {
    signal,
  });
  if (!response.ok) throw new Error("Vehicle model unavailable");
  const { scene } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
  const mesh = scene.children[0];
  if (
    !(mesh instanceof Mesh) ||
    !(mesh.geometry instanceof BufferGeometry) ||
    !(mesh.material instanceof MeshStandardMaterial)
  )
    throw new Error("Invalid surface vehicle");
  return new Mesh(mesh.geometry, mesh.material);
}
export type VehicleMesh = Awaited<ReturnType<typeof loadVehicle>>;

function roverHeading(frame: Frame) {
  const path = frame.tracks.Rover;
  for (let i = path.length - 1; i > 0; i--) {
    const a = path[i - 1],
      b = path[i];
    if (!a?.visible || !b?.visible || a.get > frame.get) continue;
    if (a.x !== b.x || a.z !== b.z) return Math.atan2(b.x - a.x, b.z - a.z);
  }
  return 0;
}

export function makeMarkers() {
  const group = new Group();
  const sun = new DirectionalLight(0xffffff, 2.3);
  sun.position.set(5, 7, 3);
  group.add(sun, new AmbientLight(0xffffff, 1.45));
  const box = new BoxGeometry();
  const cylinder = new CylinderGeometry(0.5, 0.5, 1, 12);
  const gold = new MeshLambertMaterial({ color: 0xefaf47, flatShading: true });
  const silver = new MeshLambertMaterial({ color: 0xf4f6f8, flatShading: true });
  const dark = new MeshLambertMaterial({ color: 0x252c33, flatShading: true });
  const red = new MeshBasicMaterial({ color: 0xff2720 });
  const white = new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide });

  function part(
    parent: Group,
    material: MeshLambertMaterial | MeshBasicMaterial,
    size: [number, number, number],
    position: [number, number, number],
    shape: BoxGeometry | CylinderGeometry = box,
  ) {
    const mesh = new Mesh(shape, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  }
  function walker(stripe: MeshBasicMaterial) {
    const person = new Group();
    part(person, dark, [0.76, 1.86, 0.68], [0, 0.93, 0]);
    part(person, silver, [0.78, 0.84, 0.7], [0, 0.62, 0]);
    part(person, stripe, [0.8, 0.41, 0.72], [0, 1.48, 0]);
    part(person, stripe, [0.36, 0.03, 0.68], [0, 1.87, 0]);
    return person;
  }
  const Rover = new Group();
  part(Rover, gold, [1.55, 0.35, 3], [0, 0.58, 0]);
  for (const side of [-1, 1]) {
    part(Rover, silver, [0.65, 0.65, 0.17], [side * 0.4, 1.06, -0.4]);
    for (const end of [-1, 1]) {
      part(Rover, dark, [0.86, 0.36, 0.86], [side * 0.91, 0.41, end * 1.1], cylinder).rotation.z =
        Math.PI / 2;
    }
  }
  part(Rover, silver, [0.08, 1.4, 0.08], [-0.62, 1.4, 1.1]);
  part(Rover, gold, [0.75, 0.12, 0.75], [-0.62, 2.1, 1.1], cylinder).rotation.x = 0.85;

  const LM = new Group();
  part(LM, gold, [4.4, 1.85, 4.4], [0, 2.02, 0], cylinder);
  part(LM, silver, [3.4, 2.65, 3.4], [0, 4.25, 0], cylinder);
  part(LM, dark, [2.8, 0.68, 1.2], [0, 4.7, 1]);
  part(LM, silver, [2.15, 0.56, 2.15], [0, 5.78, 0]);
  for (let i = 0; i < 4; i++) {
    const leg = new Group();
    leg.rotation.y = (i * Math.PI) / 2;
    part(leg, silver, [0.24, 3.72, 0.24], [0, 1.42, 3.05]).rotation.x = -0.76;
    part(leg, gold, [1, 0.26, 1], [0, 0.11, 4.35], cylinder);
    LM.add(leg);
  }

  const models = { LM, Rover, CDR: walker(red), LMP: walker(white) };
  const names = ["LM", "Rover", "CDR", "LMP"] as const;
  const loaded = new Map<Vehicle, VehicleMesh>();
  group.add(...Object.values(models));
  const sides = 64;
  const rings = {
    LM: new Mesh(new RingGeometry(0.9, 1, sides), white),
    Rover: new Mesh(new RingGeometry(0.9, 1, sides), white),
  };
  group.add(rings.LM, rings.Rover);
  const up = new Vector3(0, 1, 0);

  return {
    group,
    pick(ray: Raycaster, point: Vector2, width: number, height: number, tolerance: number) {
      let hit: FollowTarget | undefined;
      let nearby: FollowTarget | undefined;
      let closest = Infinity;
      for (const name of names) {
        const model = models[name];
        if (!model.visible) continue;
        const intersections = ray.intersectObject(model);
        if ((name === "LM" || name === "Rover") && rings[name].visible)
          ray.intersectObject(rings[name], false, intersections);
        const first = intersections[0];
        if (first && first.distance < closest) {
          hit = name;
          closest = first.distance;
        }
        // Allow small misses on the narrow walkers and in gaps in the vehicle meshes.
        const center = model.position.clone();
        center.y += model.scale.y * (name === "LM" ? 3 : 0.9);
        center.project(ray.camera);
        if (Math.abs(center.z) > 1) continue;
        const pixels = Math.hypot((center.x - point.x) * width, (center.y - point.y) * height) / 2;
        if (pixels < tolerance) {
          nearby = name;
          tolerance = pixels;
        }
      }
      return hit ?? nearby;
    },
    // Keep the simple vehicles while their GLBs load, or if a request fails.
    setVehicle(name: Vehicle, mesh: VehicleMesh) {
      if (loaded.get(name) === mesh) return;
      loaded.set(name, mesh);
      models[name].clear().add(mesh.clone());
    },
    update(frame: Frame, height: Height, metresPerPixel: number) {
      for (const name of names) {
        const model = models[name];
        const point = frame.markers[name];
        const y = point ? height(point) : NaN;
        model.visible = Number.isFinite(y);
        const vehicle = name === "LM" || name === "Rover";
        if (vehicle) rings[name].visible = model.visible;
        if (!point || !model.visible) continue;
        const { x, z } = point;
        model.position.set(x, y, z);
        // Keep the symbols readable at valley scale without shifting their anchors.
        const scale = Math.max(1, metresPerPixel * (name === "LM" ? 2 : name === "Rover" ? 5 : 8));
        model.scale.setScalar(scale);
        if (!vehicle) continue;
        const d = (name === "LM" ? 3 : 1) * scale;
        const normal = new Vector3(
          height({ x: x - d, z }) - height({ x: x + d, z }),
          2 * d,
          height({ x, z: z - d }) - height({ x, z: z + d }),
        );
        model.quaternion.setFromUnitVectors(
          up,
          Number.isFinite(normal.lengthSq()) ? normal.normalize() : up,
        );
        // Turn the shared LM ladder from +Z to west (-X) for both Eagle and Falcon.
        model.rotateY(name === "Rover" ? roverHeading(frame) : -Math.PI / 2);

        // Conform the outline to the same surface as the feet and wheels.
        const ring = rings[name];
        const positions = ring.geometry.getAttribute("position");
        const radius = (name === "LM" ? 5.6 : 2.55) * scale;
        for (let i = 0; i < positions.count; i++) {
          const angle = ((i % (sides + 1)) * 2 * Math.PI) / sides;
          const r = i <= sides ? radius - metresPerPixel * 1.5 : radius;
          const p = { x: x + r * Math.cos(angle), z: z + r * Math.sin(angle) };
          const h = height(p);
          if (!Number.isFinite(h)) ring.visible = false;
          positions.setXYZ(i, p.x, h + 0.06, p.z);
        }
        positions.needsUpdate = true;
        if (ring.visible) ring.geometry.computeBoundingSphere();
      }
    },
    dispose() {
      for (const mesh of loaded.values()) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      for (const resource of [
        box,
        cylinder,
        silver,
        dark,
        gold,
        white,
        red,
        rings.LM.geometry,
        rings.Rover.geometry,
      ])
        resource.dispose();
    },
  };
}
