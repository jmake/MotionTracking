import { CONFIG } from "./config.js";

export function createLandmarkSmoother(alpha = CONFIG.smoothingAlpha) {
  let previous = null;

  return {
    update(rawLandmarks) {
      if (!previous || previous.length !== rawLandmarks.length) {
        previous = rawLandmarks.map((lm) => ({ ...lm }));
        return previous;
      }
      previous = rawLandmarks.map((lm, i) => ({
        x: alpha * lm.x + (1 - alpha) * previous[i].x,
        y: alpha * lm.y + (1 - alpha) * previous[i].y,
        z: alpha * lm.z + (1 - alpha) * previous[i].z,
        visibility: lm.visibility
      }));
      return previous;
    },
    reset() {
      previous = null;
    }
  };
}

export function createSpeedTracker() {
  const history = new Map();

  return {
    compute(idx, lm, nowMs) {
      const prev = history.get(idx);
      let speed = 0;
      if (prev && nowMs > prev.t) {
        speed = Math.hypot(lm.x - prev.x, lm.y - prev.y) / ((nowMs - prev.t) / 1000);
      }
      history.set(idx, { x: lm.x, y: lm.y, t: nowMs });
      return speed;
    },
    delete(idx) {
      history.delete(idx);
    },
    clear() {
      history.clear();
    }
  };
}

export function computeSpeeds(landmarks, selectedSet, speedTracker, nowMs) {
  const speeds = new Map();
  for (const idx of selectedSet) {
    const lm = landmarks[idx];
    if (lm) speeds.set(idx, speedTracker.compute(idx, lm, nowMs));
  }
  return speeds;
}

export function resolveWorldLandmarks(result, normalizedLandmarks) {
  const world = result.worldLandmarks?.[0];
  if (
    world &&
    world.length === normalizedLandmarks.length &&
    Number.isFinite(world[0]?.x) &&
    Number.isFinite(world[0]?.y) &&
    Number.isFinite(world[0]?.z)
  ) {
    return world.map((lm, i) => {
      const normVis = normalizedLandmarks[i]?.visibility ?? 1;
      const vis = lm.visibility > 0 ? lm.visibility : normVis;
      return { x: lm.x, y: lm.y, z: lm.z, visibility: vis };
    });
  }

  const lHip = normalizedLandmarks[23];
  const rHip = normalizedLandmarks[24];
  const cx = lHip && rHip ? (lHip.x + rHip.x) / 2 : 0.5;
  const cy = lHip && rHip ? (lHip.y + rHip.y) / 2 : 0.5;
  const cz = lHip && rHip ? (lHip.z + rHip.z) / 2 : 0;
  const scale = 1.8;

  return normalizedLandmarks.map((lm) => ({
    x: (lm.x - cx) * scale,
    y: (lm.y - cy) * scale,
    z: (lm.z - cz) * scale,
    visibility: lm.visibility ?? 1
  }));
}
