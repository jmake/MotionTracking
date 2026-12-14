import { getLandmarkColor } from "../core/config.js";

export function createSeriesBuffer(maxSamples = 120) {
  const series = new Map();

  return {
    push(id, sample) {
      let list = series.get(id);
      if (!list) {
        list = [];
        series.set(id, list);
      }
      list.push(sample);
      if (list.length > maxSamples) list.shift();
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

export function drawChartGrid(ctx, width, height, pad, minVal, maxVal) {
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, width, height);

  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const steps = 4;

  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#9ca3af";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = pad.top + t * plotH;
    const val = maxVal - t * (maxVal - minVal);

    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();

    ctx.fillText(val.toFixed(2), pad.left - 8, y);
  }
}

export function drawSeries(ctx, samples, metric, maxSamples, width, height, pad, minVal, maxVal, color) {
  if (samples.length < 2) return;

  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const range = maxVal - minVal || 1;
  const startX = pad.left + ((maxSamples - samples.length) / (maxSamples - 1)) * plotW;
  const stepX = plotW / (maxSamples - 1);

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();

  samples.forEach((sample, i) => {
    const x = startX + i * stepX;
    const normalized = (sample[metric] - minVal) / range;
    const y = pad.top + (1 - normalized) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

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

export function createLandmarkChart(
  canvas,
  { landmarkNames, maxSamples = 120, initialMetric = "magnitude" }
) {
  const ctx = canvas.getContext("2d");
  const buffer = createSeriesBuffer(maxSamples);
  const pad = { top: 28, right: 14, bottom: 16, left: 46 };
  let metric = initialMetric;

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

    drawChartGrid(ctx, w, h, pad, min, max);
    drawLegend(ctx, selectedIds, landmarkNames, pad, w);

    for (const id of selectedIds) {
      drawSeries(
        ctx,
        buffer.get(id),
        metric,
        maxSamples,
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
    record(landmarks, selectedSet, speeds) {
      buffer.prune(selectedSet);
      for (const id of selectedSet) {
        const lm = landmarks[id];
        if (!lm) continue;
        buffer.push(id, {
          x: lm.x,
          y: lm.y,
          z: lm.z,
          magnitude: Math.hypot(lm.x, lm.y, lm.z),
          speed: speeds.get(id) ?? 0
        });
      }
      render(selectedSet);
    },
    render,
    setMetric(nextMetric, selectedSet) {
      metric = nextMetric;
      render(selectedSet);
    },
    clear(selectedSet) {
      buffer.clear();
      render(selectedSet);
    }
  };
}
