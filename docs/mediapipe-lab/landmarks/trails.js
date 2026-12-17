export function createTrailBuffer(maxPoints = 60) {
  const trails = new Map();

  return {
    record(landmarks, selectedSet, minVisibility = 0.5) {
      this.prune(selectedSet);
      for (const idx of selectedSet) {
        const lm = landmarks[idx];
        if (!lm || (lm.visibility ?? 1) < minVisibility) continue;

        let pts = trails.get(idx);
        if (!pts) {
          pts = [];
          trails.set(idx, pts);
        }
        pts.push({ x: lm.x, y: lm.y });
        if (pts.length > maxPoints) pts.shift();
      }
    },
    get(idx) {
      return trails.get(idx) ?? [];
    },
    prune(allowedSet) {
      for (const idx of trails.keys()) {
        if (!allowedSet.has(idx)) trails.delete(idx);
      }
    },
    clear() {
      trails.clear();
    }
  };
}

export function drawMotionTrails(ctx, canvas, trailBuffer, selectedSet, getColor) {
  ctx.save();
  ctx.lineCap = "round";

  for (const idx of selectedSet) {
    const pts = trailBuffer.get(idx);
    if (pts.length < 2) continue;

    const color = getColor(idx);
    const total = pts.length - 1;

    for (let i = 1; i < pts.length; i += 1) {
      const ratio = i / total;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.15 + ratio * 0.8;
      ctx.lineWidth = 1.5 + ratio * 2.5;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x * canvas.width, pts[i - 1].y * canvas.height);
      ctx.lineTo(pts[i].x * canvas.width, pts[i].y * canvas.height);
      ctx.stroke();
    }
  }

  ctx.restore();
}
