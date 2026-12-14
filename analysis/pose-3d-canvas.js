export function rotatePoint3D(point, yaw, pitch) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = point.x * cosY - point.z * sinY;
  const z1 = point.x * sinY + point.z * cosY;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const y2 = point.y * cosP - z1 * sinP;
  const z2 = point.y * sinP + z1 * cosP;

  return { x: x1, y: y2, z: z2 };
}

export function projectPoint3D(point, width, height, fov, cameraDist) {
  const depth = cameraDist + point.z;
  if (depth <= 0.1) return null;
  const scale = fov / depth;
  return {
    x: width / 2 + point.x * scale,
    y: height / 2 - point.y * scale,
    depth,
    scale
  };
}

export function toWorldPoint(lm) {
  return { x: lm.x, y: -lm.y, z: -lm.z };
}

export function drawFloorGrid3D(ctx, width, height, view) {
  const { yaw, pitch, fov, cameraDist } = view;
  const floorY = -1.0;
  const size = 1.2;
  const step = 0.3;

  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 1;

  for (let v = -size; v <= size + 0.001; v += step) {
    const a1 = projectPoint3D(rotatePoint3D({ x: v, y: floorY, z: -size }, yaw, pitch), width, height, fov, cameraDist);
    const b1 = projectPoint3D(rotatePoint3D({ x: v, y: floorY, z: size }, yaw, pitch), width, height, fov, cameraDist);
    if (a1 && b1) {
      ctx.beginPath();
      ctx.moveTo(a1.x, a1.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.stroke();
    }

    const a2 = projectPoint3D(rotatePoint3D({ x: -size, y: floorY, z: v }, yaw, pitch), width, height, fov, cameraDist);
    const b2 = projectPoint3D(rotatePoint3D({ x: size, y: floorY, z: v }, yaw, pitch), width, height, fov, cameraDist);
    if (a2 && b2) {
      ctx.beginPath();
      ctx.moveTo(a2.x, a2.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.stroke();
    }
  }
}

export function drawAxes3D(ctx, width, height, view) {
  const { yaw, pitch, fov, cameraDist } = view;
  const origin = projectPoint3D(rotatePoint3D({ x: 0, y: 0, z: 0 }, yaw, pitch), width, height, fov, cameraDist);
  if (!origin) return;

  const axes = [
    { vec: { x: 0.35, y: 0, z: 0 }, color: "#ef4444" },
    { vec: { x: 0, y: 0.35, z: 0 }, color: "#22c55e" },
    { vec: { x: 0, y: 0, z: 0.35 }, color: "#3b82f6" }
  ];

  ctx.lineWidth = 2;
  for (const axis of axes) {
    const end = projectPoint3D(rotatePoint3D(axis.vec, yaw, pitch), width, height, fov, cameraDist);
    if (!end) continue;
    ctx.strokeStyle = axis.color;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }
}

export function createCanvas3DViewer(canvas, { connections, getColor, minVisibility = 0.5 }) {
  const ctx = canvas.getContext("2d");
  const defaultView = { yaw: 0.4, pitch: -0.2, fov: 360, cameraDist: 2.6 };
  const view = { ...defaultView };

  let currentLandmarks = null;
  let currentSelected = new Set();
  let dragging = false;
  let lastPointer = { x: 0, y: 0 };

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

  function render() {
    const { w, h } = syncSize();
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, h);

    drawFloorGrid3D(ctx, w, h, view);
    drawAxes3D(ctx, w, h, view);

    if (!currentLandmarks) return;

    const projected = currentLandmarks.map((lm) => {
      const rotated = rotatePoint3D(toWorldPoint(lm), view.yaw, view.pitch);
      const p = projectPoint3D(rotated, w, h, view.fov, view.cameraDist);
      return p ? { ...p, visibility: lm.visibility ?? 1 } : null;
    });

    const bones = [];
    for (const { start, end } of connections) {
      const a = projected[start];
      const b = projected[end];
      if (!a || !b) continue;
      if (a.visibility < minVisibility || b.visibility < minVisibility) continue;
      bones.push({ a, b, depth: (a.depth + b.depth) / 2 });
    }
    bones.sort((u, v) => v.depth - u.depth);

    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2.5;
    for (const { a, b } of bones) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    const joints = projected
      .map((p, idx) => (p ? { p, idx } : null))
      .filter(Boolean)
      .sort((u, v) => v.p.depth - u.p.depth);

    for (const { p, idx } of joints) {
      const isSelected = currentSelected.has(idx);
      if (p.visibility < minVisibility && !isSelected) continue;

      const color = isSelected ? getColor(idx) : "#ef4444";
      const radius = Math.max(2.5, Math.min(8, (isSelected ? 5.5 : 3.5) * (2.5 / p.depth)));

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();

      if (isSelected) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 3, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = "bold 11px system-ui, sans-serif";
        ctx.fillStyle = color;
        ctx.fillText(`#${idx}`, p.x + radius + 5, p.y - 3);
      }
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastPointer = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    view.yaw += dx * 0.01;
    view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + dy * 0.01));
    render();
  });

  canvas.addEventListener("pointerup", (e) => {
    dragging = false;
    canvas.releasePointerCapture(e.pointerId);
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      view.cameraDist = Math.max(1.2, Math.min(6, view.cameraDist + e.deltaY * 0.002));
      render();
    },
    { passive: false }
  );

  render();

  return {
    update(worldLandmarks, selectedSet) {
      currentLandmarks = worldLandmarks;
      currentSelected = new Set(selectedSet);
      render();
    },
    render,
    resetView() {
      Object.assign(view, defaultView);
      render();
    }
  };
}
