import { createTrailBuffer } from "./trails.js";

export function drawPadGrid(ctx, width, height) {
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1;
  const divisions = 4;

  for (let i = 1; i < divisions; i += 1) {
    const x = (width * i) / divisions;
    const y = (height * i) / divisions;

    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

export function drawPadTrail(ctx, points, width, height, color, idx) {
  if (points.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";

  if (points.length >= 2) {
    const total = points.length - 1;
    for (let i = 1; i < points.length; i += 1) {
      const ratio = i / total;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.2 + ratio * 0.8;
      ctx.lineWidth = 1.5 + ratio * 2;
      ctx.beginPath();
      ctx.moveTo(points[i - 1].x * width, points[i - 1].y * height);
      ctx.lineTo(points[i].x * width, points[i].y * height);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  const first = points[0];
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(first.x * width, first.y * height, 4, 0, Math.PI * 2);
  ctx.stroke();

  const last = points[points.length - 1];
  const lx = last.x * width;
  const ly = last.y * height;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(lx, ly, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(lx, ly, 7.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.fillStyle = color;
  ctx.fillText(`#${idx}`, lx + 10, ly - 4);
  ctx.restore();
}

export function createTrajectoryPad(canvas, { getColor, maxPoints = 200 }) {
  const ctx = canvas.getContext("2d");
  const buffer = createTrailBuffer(maxPoints);

  function syncSize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.floor(rect.width));
    const h = Math.max(260, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function render(selectedSet) {
    const { w, h } = syncSize();
    drawPadGrid(ctx, w, h);

    const sortedIds = [...selectedSet].sort((a, b) => a - b);
    for (const idx of sortedIds) {
      drawPadTrail(ctx, buffer.get(idx), w, h, getColor(idx), idx);
    }
  }

  return {
    record(landmarks, selectedSet, minVisibility = 0.5) {
      buffer.record(landmarks, selectedSet, minVisibility);
      render(selectedSet);
    },
    render,
    clear(selectedSet) {
      buffer.clear();
      render(selectedSet);
    }
  };
}
