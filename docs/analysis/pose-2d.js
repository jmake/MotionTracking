import { CONFIG, getLandmarkColor } from "../core/config.js";
import { POSE_CONNECTIONS } from "./pose-engine.js";

export function renderPose(ctx, canvas, landmarks, selectedSet, minVisibility = CONFIG.minVisibility) {
  ctx.strokeStyle = "#22c55e";
  ctx.lineWidth = 3;

  for (const { start, end } of POSE_CONNECTIONS) {
    const a = landmarks[start];
    const b = landmarks[end];
    if ((a.visibility ?? 1) < minVisibility || (b.visibility ?? 1) < minVisibility) continue;

    ctx.beginPath();
    ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
    ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
    ctx.stroke();
  }

  let visibleCount = 0;
  landmarks.forEach((lm, idx) => {
    const isVisible = (lm.visibility ?? 1) >= minVisibility;
    const isSelected = selectedSet.has(idx);
    if (!isVisible && !isSelected) return;
    if (isVisible) visibleCount += 1;

    const px = lm.x * canvas.width;
    const py = lm.y * canvas.height;
    const color = isSelected ? getLandmarkColor(idx) : "#ef4444";

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, isSelected ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();

    if (isSelected) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.fillStyle = color;
      ctx.fillText(`#${idx}`, px + 11, py - 4);
    }
  });

  return visibleCount;
}

export function findNearestLandmark(
  canvas,
  event,
  landmarks,
  selectedSet,
  minVisibility = CONFIG.minVisibility,
  maxDist = 0.05
) {
  if (!landmarks || canvas.width === 0 || canvas.height === 0) return -1;

  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
  const renderedW = canvas.width * scale;
  const renderedH = canvas.height * scale;
  const offsetX = (rect.width - renderedW) / 2;
  const offsetY = (rect.height - renderedH) / 2;

  const nx = (event.clientX - rect.left - offsetX) / renderedW;
  const ny = (event.clientY - rect.top - offsetY) / renderedH;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return -1;

  let closestIdx = -1;
  let minDist = maxDist;

  landmarks.forEach((lm, idx) => {
    if ((lm.visibility ?? 1) < minVisibility && !selectedSet.has(idx)) return;
    const dist = Math.hypot(lm.x - nx, lm.y - ny);
    if (dist < minDist) {
      minDist = dist;
      closestIdx = idx;
    }
  });

  return closestIdx;
}
