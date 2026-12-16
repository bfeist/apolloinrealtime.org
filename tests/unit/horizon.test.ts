import { expect, test } from "vitest";
import { Mesh } from "three";
import { curvedHeight, makeHorizon } from "../../src/components/surface/horizon.js";

test("curvature drops the ground about 259 metres at 30 km in any direction", () => {
  expect(curvedHeight(0, 0, -1900)).toBe(-1900);
  expect(curvedHeight(18000, 24000, 0)).toBeCloseTo(-259.01, 1);
});

test("a coarse outer ring shares the inner boundary and omits duplicate cells", () => {
  const region = makeHorizon(
    {
      origin: [0.5 / 512, -0.5 / 512],
      centerPixel: [0, 0],
      vertices: 81 + 80,
      levels: [
        { step: 1, half: 4, inner: 0 },
        { step: 2, half: 4, inner: 1 },
      ],
      heights: new Float32Array(161).fill(-1900),
    },
    { west: -50, north: -50, size: 100 },
  );
  expect(region.edgeHeight(0, 0)).toBe(-1900);
  const mesh = region.scene.children[0];
  if (!(mesh instanceof Mesh)) throw new Error("Missing mesh");
  const terrain = mesh as Mesh;
  expect(terrain.geometry.index?.count).toBe((64 + 64 - 16) * 6);
  region.dispose();
});
