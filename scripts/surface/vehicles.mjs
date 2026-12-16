// From the repo root, run node scripts/surface/vehicles.mjs [path-to-Apollo-3D-models].
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Texture,
  Uint8BufferAttribute,
  Vector3,
} from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { TDSLoader } from "three/addons/loaders/TDSLoader.js";

const root = process.argv[2] ?? "N:/Projects/Apollo/Apollo 17 Project/Apollo 3D/models";
const output = "public/15/models";
mkdirSync(output, { recursive: true });

// GLTFExporter uses FileReader to assemble binary blobs in the browser.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

function rover() {
  const base = join(root, "Apollo Lunar Moon Rover/OBJ/rover");
  const model = new OBJLoader().parse(readFileSync(base + ".obj", "utf8"));
  const materials = new MTLLoader().parse(readFileSync(base + ".mtl", "utf8"), "").materialsInfo;
  for (const mesh of model.children) {
    for (const mat of [mesh.material].flat()) {
      mat.color.setRGB(...materials[mat.name].kd, SRGBColorSpace);
      // Preserve contrast on the mesh tires and seats without the source textures.
      if (mat.name === "wheel1") mat.color.setHex(0x3b4146);
      if (mat.name === "seat") mat.color.setHex(0xeeeae1);
    }
  }
  // SketchUp export in inches, with the antenna and instrument panel towards -Z.
  model.rotation.y = Math.PI;
  model.scale.setScalar(0.0254);
  return model;
}

// TDSLoader normally assumes each material's faces are contiguous. The
// Carbajal 3DS uses interleaved face lists, so regroup its indices explicitly.
class LanderLoader extends TDSLoader {
  readMap() {
    return new Texture();
  }
  readMaterialGroup(chunk) {
    const group = super.readMaterialGroup(chunk);
    this.faces.push(...group.index);
    return group;
  }
  readFaceArray(chunk, mesh) {
    this.faces = [];
    super.readFaceArray(chunk, mesh);
    const indices = mesh.geometry.index.array;
    if (indices.length !== 3 * this.faces.length) throw new Error("Unassigned faces");
    mesh.geometry.setIndex(
      this.faces.flatMap((i) => Array.from(indices.subarray(3 * i, 3 * i + 3))),
    );
  }
}

function falcon() {
  const bytes = readFileSync(join(root, "lunarlandernofoil-c/lunarlandernofoil_carbajal.3ds"));
  const model = new LanderLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
  model.rotation.x = -Math.PI / 2;
  for (const mesh of [...model.children]) {
    // Omit the untextured decal planes and two displaced duplicate indicator lamps.
    if (/^pPlane|^pSphere[45] /.test(mesh.name)) model.remove(mesh);
  }
  model.scale.setScalar(9.4 / new Box3().setFromObject(model).getSize(new Vector3()).x);
  return model;
}

// One indexed, vertex-colored primitive per vehicle. Keep material boundaries
// while welding coincident vertices. Omit normals for flat shading in glTF.
async function exportVehicle(name, model, targetFaces) {
  const box = new Box3().setFromObject(model);
  const origin = box.getCenter(new Vector3());
  origin.y = box.min.y;
  const p = new Vector3();
  const vertices = new Map();
  const positions = [],
    colors = [],
    indices = [];
  for (const mesh of model.children) {
    const geometry = mesh.geometry;
    const positionsAttr = geometry.attributes.position;
    const materials = [mesh.material].flat();
    const groups = geometry.groups.length
      ? geometry.groups
      : [{ start: 0, count: positionsAttr.count, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const color = materials[materialIndex].color;
      const rgb = color.toArray().map((c) => Math.round(c * 255));
      for (let i = start; i < start + count; i++) {
        const index = geometry.index?.getX(i) ?? i;
        p.fromBufferAttribute(positionsAttr, index).applyMatrix4(mesh.matrixWorld).sub(origin);
        const key = [
          Math.round(p.x * 10000),
          Math.round(p.y * 10000),
          Math.round(p.z * 10000),
          ...rgb,
        ].join(",");
        if (!vertices.has(key)) {
          vertices.set(key, vertices.size);
          positions.push(p.x, p.y, p.z);
          colors.push(...rgb, 255);
        }
        indices.push(vertices.get(key));
      }
    }
  }
  await MeshoptSimplifier.ready;
  const [faces] = MeshoptSimplifier.simplify(
    new Uint32Array(indices),
    new Float32Array(positions),
    3,
    Math.min(targetFaces * 3, indices.length),
    0.001,
  );
  const [remap, count] = MeshoptSimplifier.compactMesh(faces);
  const position = new Float32BufferAttribute(count * 3, 3);
  const color = new Uint8BufferAttribute(count * 4, 4, true);
  for (let i = 0; i < remap.length; i++) {
    if (remap[i] >= count) continue;
    position.array.set(positions.slice(i * 3, i * 3 + 3), remap[i] * 3);
    color.array.set(colors.slice(i * 4, i * 4 + 4), remap[i] * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", color);
  geometry.setIndex(Array.from(faces));
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ vertexColors: true, side: DoubleSide }),
  );
  mesh.name = name;
  const glb = await new GLTFExporter().parseAsync(mesh, { binary: true });
  writeFileSync(join(output, name + ".glb"), new Uint8Array(glb));
  console.log(
    name,
    faces.length / 3,
    "triangles,",
    glb.byteLength,
    "bytes",
    new Box3().setFromObject(mesh),
  );
}

await exportVehicle("rover", rover(), 7500);
await exportVehicle("falcon", falcon(), 18000);
