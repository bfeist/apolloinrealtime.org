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
