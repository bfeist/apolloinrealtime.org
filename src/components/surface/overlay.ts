export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  metresPerPixel: number,
  heading: number,
) {
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 12px 'Roboto Mono',monospace";
  ctx.shadowColor = "black";
  ctx.shadowBlur = 3;
  ctx.fillStyle = ctx.strokeStyle = "white";
  ctx.save();
  ctx.translate(34, h - 37);
  ctx.rotate(heading);
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(-6, 9);
  ctx.lineTo(0, 5);
  ctx.lineTo(6, 9);
  ctx.closePath();
  ctx.fill();
  ctx.translate(0, -23);
  ctx.rotate(-heading);
  ctx.fillText("N", 0, 0);
  ctx.restore();
  const scale =
    [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
      .filter((m) => m / metresPerPixel <= 110)
      .at(-1) ?? 1;
  const length = scale / metresPerPixel;
  ctx.fillText(String(scale) + " m", w - 22 - length / 2, h - 34);
  ctx.beginPath();
  ctx.moveTo(w - 22 - length, h - 23);
  ctx.lineTo(w - 22 - length, h - 18);
  ctx.lineTo(w - 22, h - 18);
  ctx.lineTo(w - 22, h - 23);
  ctx.stroke();
}

// Keep the pin below the window when a resize would cover it. Ease the
// clearance in as the corner approaches from the right.
export function photoLink(x: number, y: number, left: number, bottom: number, height: number) {
  const overlap = Math.min(1, Math.max(0, (x + 44 - left) / 44));
  const shift = Math.max(0, Math.min(height - 16, bottom + 40) - y) * overlap;
  const pinY = y + shift;
  // End just inside the border so the window clips the line cleanly.
  const endX = Math.max(x, left + 3);
  const endY = Math.min(pinY, bottom - 3);
  const length = Math.hypot(endX - x, endY - pinY);
  const trim = Math.min(1, 6 / length);
  return { startX: x + (endX - x) * trim, startY: pinY + (endY - pinY) * trim, endX, endY, shift };
}

export function drawPhotoLink(ctx: CanvasRenderingContext2D, link: ReturnType<typeof photoLink>) {
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(link.startX, link.startY);
  ctx.lineTo(link.endX, link.endY);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#061f29d9";
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#3bedff";
  ctx.stroke();
  ctx.restore();
}
