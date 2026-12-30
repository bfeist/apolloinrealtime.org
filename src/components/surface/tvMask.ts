import { Matrix4, type Object3D } from "three";

/** Keep ground observed twice at different raster locations. Work only on
 * the archive copy. Raw RGB remains available to check the next stamp. */
export function maskTrail(
  rgba: Uint8ClampedArray,
  prior: Uint8ClampedArray | undefined,
  width: number,
  height: number,
  previousFromCurrent?: Matrix4,
) {
  const m = previousFromCurrent?.elements;
  const invalid = new Uint8Array(width * height);
  // Local stamp geometry has unit optical depth before the X and Y scale.
  // Map pixel centres into the earlier plate, dividing by its forward depth.
  for (let y = 0; y < height; y++) {
    const v = 0.5 - (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      invalid[i] = 1;
      if (!m || !prior) continue;
      const u = (x + 0.5) / width - 0.5;
      const depth = 1 - (m[2] * u + m[6] * v + m[14]);
      if (depth <= 0.1) continue;
      const a = Math.floor(width * (0.5 + (m[0] * u + m[4] * v + m[12]) / depth));
      const b = Math.floor(height * (0.5 - (m[1] * u + m[5] * v + m[13]) / depth));
      if (a < 0.04 * width || b < 0.055 * height || a >= 0.94 * width || b >= 0.93 * height)
        continue;
      if ((x - a) ** 2 + (y - b) ** 2 < 100) continue;
      const j = 4 * (b * width + a);
      const k = 4 * i;
      const l = ((rgba[k] ?? 0) + 2 * (rgba[k + 1] ?? 0) + (rgba[k + 2] ?? 0)) / 4;
      const p = ((prior[j] ?? 0) + 2 * (prior[j + 1] ?? 0) + (prior[j + 2] ?? 0)) / 4;
      // The pink horizontal dropout can be as bright as the ground.
      // Reject chroma changes even when luma agrees.
      const red = (rgba[k] ?? 0) - (prior[j] ?? 0);
      const green = (rgba[k + 1] ?? 0) - (prior[j + 1] ?? 0);
      const blue = (rgba[k + 2] ?? 0) - (prior[j + 2] ?? 0);
      const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (Math.abs(l - p) <= 32 && Math.max(l, p) < 213 && chroma < 38) invalid[i] = 0;
    }
  }
  // Expand clusters around bright suits and raster tears, tolerating isolated
  // noisy pixels. A summed area table bounds the cost during continuous pans.
  const stride = width + 1;
  const sum = new Int32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let x = 0; x < width; x++) {
      n += invalid[y * width + x] ?? 0;
      sum[(y + 1) * stride + x + 1] = n + (sum[y * stride + x + 1] ?? 0);
    }
  }
  for (let y = 0; y < height; y++) {
    const t = Math.max(0, y - 6) * stride;
    const b = Math.min(height, y + 7) * stride;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const l = Math.max(0, x - 6);
      const r = Math.min(width, x + 7);
      const n = (sum[b + r] ?? 0) - (sum[t + r] ?? 0) - (sum[b + l] ?? 0) + (sum[t + l] ?? 0);
      rgba[4 * i + 3] = invalid[i] ? 0 : Math.round(255 * Math.max(0, Math.min(1, (47 - n) / 25)));
    }
  }
}

export function plateTransform(previous: Object3D, current: Object3D) {
  previous.updateMatrix();
  current.updateMatrix();
  return new Matrix4().copy(previous.matrix).invert().multiply(current.matrix);
}
