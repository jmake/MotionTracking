export const ANGLE_GROUPS = {
  elbows: [
    { key: "l_elbow", label: "L Elbow", points: [11, 13, 15] },
    { key: "r_elbow", label: "R Elbow", points: [12, 14, 16] }
  ],
  shoulders: [
    { key: "l_shoulder", label: "L Shoulder", points: [13, 11, 23] },
    { key: "r_shoulder", label: "R Shoulder", points: [14, 12, 24] }
  ],
  hips: [
    { key: "l_hip", label: "L Hip", points: [11, 23, 25] },
    { key: "r_hip", label: "R Hip", points: [12, 24, 26] }
  ],
  knees: [
    { key: "l_knee", label: "L Knee", points: [23, 25, 27] },
    { key: "r_knee", label: "R Knee", points: [24, 26, 28] }
  ]
};

export function computeAngleDeg(a, b, c) {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);
  if (len1 === 0 || len2 === 0) return null;

  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function computeJointAngles(landmarks, enabledGroups, minVisibility = 0.5) {
  const results = [];

  for (const group of enabledGroups) {
    const defs = ANGLE_GROUPS[group];
    if (!defs) continue;

    for (const def of defs) {
      const [aIdx, bIdx, cIdx] = def.points;
      const a = landmarks[aIdx];
      const b = landmarks[bIdx];
      const c = landmarks[cIdx];
      if (!a || !b || !c) continue;
      if (
        (a.visibility ?? 1) < minVisibility ||
        (b.visibility ?? 1) < minVisibility ||
        (c.visibility ?? 1) < minVisibility
      ) {
        continue;
      }

      const degrees = computeAngleDeg(a, b, c);
      if (degrees === null) continue;
      results.push({ ...def, aIdx, bIdx, cIdx, degrees });
    }
  }

  return results;
}

export function drawJointAngles(ctx, canvas, landmarks, angles) {
  ctx.save();
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textBaseline = "middle";

  for (const item of angles) {
    const a = landmarks[item.aIdx];
    const b = landmarks[item.bIdx];
    const c = landmarks[item.cIdx];

    const bx = b.x * canvas.width;
    const by = b.y * canvas.height;
    const ang1 = Math.atan2(a.y * canvas.height - by, a.x * canvas.width - bx);
    const ang2 = Math.atan2(c.y * canvas.height - by, c.x * canvas.width - bx);

    let diff = ang2 - ang1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx, by, 18, ang1, ang1 + diff, diff < 0);
    ctx.stroke();

    const text = `${Math.round(item.degrees)}°`;
    const tx = bx + 12;
    const ty = by + 12;
    const textW = ctx.measureText(text).width;

    ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
    ctx.fillRect(tx - 4, ty - 9, textW + 8, 18);
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(text, tx, ty);
  }

  ctx.restore();
}
