import { getLandmarkColor } from "../core/config.js";

export function createSeriesBuffer() {
  const series = new Map();

  return {
    push(id, sample) {
      let list = series.get(id);
      if (!list) {
        list = [];
        series.set(id, list);
      }
      if (sample.gap && list[list.length - 1]?.gap) return;
      list.push(sample);
    },
    get(id) {
      return series.get(id) ?? [];
    },
    prune(allowedSet) {
      for (const id of series.keys()) {
        if (!allowedSet.has(id)) series.delete(id);
      }
    },
    clear() {
      series.clear();
    }
  };
}

export function getMetricRange(metric, buffer, selectedIds) {
  if (metric === "x" || metric === "y") return { min: 0, max: 1 };

  let min = Infinity;
  let max = -Infinity;
  for (const id of selectedIds) {
    for (const sample of buffer.get(id)) {
      if (sample.gap) continue;
      const v = sample[metric];
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    if (metric === "speed") return { min: 0, max: 2 };
    if (metric === "magnitude") return { min: 0, max: 1.5 };
    return { min: -1, max: 1 };
  }

  if (metric === "speed" || metric === "magnitude") {
    return { min: 0, max: Math.max(1, max * 1.15) };
  }

  const span = Math.max(0.2, max - min);
  return { min: min - span * 0.1, max: max + span * 0.1 };
}

export function drawChartGrid(ctx, width, height, pad, minVal, maxVal, maxTimeSec) {
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, width, height);

  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const ySteps = 4;
  const xSteps = 4;

  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#9ca3af";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (let i = 0; i <= ySteps; i += 1) {
    const t = i / ySteps;
    const y = pad.top + t * plotH;
    const val = maxVal - t * (maxVal - minVal);

    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();

    ctx.fillText(val.toFixed(2), pad.left - 8, y);
  }

  const timeSpan = Math.max(1, maxTimeSec);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  for (let i = 0; i <= xSteps; i += 1) {
    const ratio = i / xSteps;
    const x = pad.left + ratio * plotW;
    const sec = ratio * timeSpan;

    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, pad.top + plotH);
    ctx.stroke();

    ctx.fillText(`${sec.toFixed(1)}s`, x, pad.top + plotH + 6);
  }
}

export function drawSeries(ctx, samples, metric, maxTimeSec, width, height, pad, minVal, maxVal, color) {
  if (samples.length < 2) return;

  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const range = maxVal - minVal || 1;
  const timeSpan = Math.max(1, maxTimeSec);

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();

  let drawing = false;
  for (const sample of samples) {
    if (sample.gap) {
      drawing = false;
      continue;
    }

    const x = pad.left + (sample.t / timeSpan) * plotW;
    const normalized = (sample[metric] - minVal) / range;
    const y = pad.top + (1 - normalized) * plotH;

    if (!drawing) {
      ctx.moveTo(x, y);
      drawing = true;
    } else {
      ctx.lineTo(x, y);
    }
  }

  ctx.stroke();
}

export function drawLegend(ctx, selectedIds, landmarkNames, pad, width) {
  let x = pad.left;
  const y = 14;
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  for (const id of selectedIds) {
    const label = `#${id} ${landmarkNames[id]}`;
    const itemW = ctx.measureText(label).width + 22;
    if (x + itemW > width - pad.right) break;

    ctx.fillStyle = getLandmarkColor(id);
    ctx.fillRect(x, y - 4, 10, 8);
    ctx.fillStyle = "#e5e7eb";
    ctx.fillText(label, x + 14, y);
    x += itemW;
  }
}

export function createLandmarkChart(canvas, { landmarkNames, initialMetric = "magnitude" }) {
  const ctx = canvas.getContext("2d");
  const buffer = createSeriesBuffer();
  const pad = { top: 28, right: 16, bottom: 24, left: 46 };
  let metric = initialMetric;
  let sessionStartMs = null;
  let maxTimeSec = 0;

  function syncSize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(160, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function render(selectedSet) {
    const { w, h } = syncSize();
    const selectedIds = [...selectedSet].sort((a, b) => a - b);
    const { min, max } = getMetricRange(metric, buffer, selectedIds);

    drawChartGrid(ctx, w, h, pad, min, max, maxTimeSec);
    drawLegend(ctx, selectedIds, landmarkNames, pad, w);

    for (const id of selectedIds) {
      drawSeries(
        ctx,
        buffer.get(id),
        metric,
        maxTimeSec,
        w,
        h,
        pad,
        min,
        max,
        getLandmarkColor(id)
      );
    }
  }

  return {
    record(landmarks, selectedSet, speeds, nowMs = performance.now()) {
      if (sessionStartMs === null) sessionStartMs = nowMs;
      const t = Math.max(0, (nowMs - sessionStartMs) / 1000);
      if (t > maxTimeSec) maxTimeSec = t;

      buffer.prune(selectedSet);
      for (const id of selectedSet) {
        const lm = landmarks[id];
        if (!lm) continue;
        buffer.push(id, {
          t,
          x: lm.x,
          y: lm.y,
          z: lm.z,
          magnitude: Math.hypot(lm.x, lm.y, lm.z),
          speed: speeds.get(id) ?? 0
        });
      }
      render(selectedSet);
    },
    recordGap(selectedSet, nowMs = performance.now()) {
      if (sessionStartMs === null) return;
      const t = Math.max(0, (nowMs - sessionStartMs) / 1000);
      for (const id of selectedSet) {
        buffer.push(id, { t, gap: true });
      }
    },
    render,
    setMetric(nextMetric, selectedSet) {
      metric = nextMetric;
      render(selectedSet);
    },
    clear(selectedSet) {
      buffer.clear();
      sessionStartMs = null;
      maxTimeSec = 0;
      render(selectedSet);
    }
  };
}
