import {
  env,
  AutoModel,
  AutoImageProcessor,
  RawImage,
  Tensor
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";

env.allowLocalModels = false;

export const VITPOSE_MODELS = [
  { id: "onnx-community/vitpose-base-simple", label: "ViTPose Base Simple (~86M)", plus: false },
  { id: "onnx-community/vitpose-plus-small-ONNX", label: "ViTPose++ Small (~24M)", plus: true },
  { id: "onnx-community/vitpose-plus-base-ONNX", label: "ViTPose++ Base (~86M)", plus: true },
  { id: "onnx-community/vitpose-plus-huge-ONNX", label: "ViTPose++ Huge (~600M)", plus: true }
];

export const MODEL_ID = VITPOSE_MODELS[0].id;

export const COCO_KEYPOINTS = [
  "Nose", "L Eye", "R Eye", "L Ear", "R Ear",
  "L Shoulder", "R Shoulder", "L Elbow", "R Elbow",
  "L Wrist", "R Wrist", "L Hip", "R Hip",
  "L Knee", "R Knee", "L Ankle", "R Ankle"
];

export const COCO_CONNECTIONS = [
  [0, 1], [0, 2], [1, 3], [2, 4],
  [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
  [5, 11], [6, 12], [11, 12],
  [11, 13], [13, 15], [12, 14], [14, 16]
];

const ROTATION_ANGLES = [0, 180, 90, 270];

function inverseRotateNorm(uR, vR, angle) {
  if (angle === 90) return [vR, 1 - uR];
  if (angle === 180) return [1 - uR, 1 - vR];
  if (angle === 270) return [1 - vR, uR];
  return [uR, vR];
}

export function decodeHeatmaps(heatmaps, box, angle = 0) {
  const [, numJoints, hmH, hmW] = heatmaps.dims;
  const data = heatmaps.data;
  const [bx, by, bw, bh] = box;
  const planeSize = hmH * hmW;

  const keypoints = [];
  const scores = [];
  let scoreSum = 0;

  for (let j = 0; j < numJoints; j += 1) {
    const offset = j * planeSize;
    let maxVal = -Infinity;
    let maxIdx = 0;

    for (let i = 0; i < planeSize; i += 1) {
      const val = data[offset + i];
      if (val > maxVal) {
        maxVal = val;
        maxIdx = i;
      }
    }

    let col = maxIdx % hmW;
    let row = Math.floor(maxIdx / hmW);

    if (col > 0 && col < hmW - 1) {
      const diffX = data[offset + maxIdx + 1] - data[offset + maxIdx - 1];
      col += Math.sign(diffX) * 0.25;
    }
    if (row > 0 && row < hmH - 1) {
      const diffY = data[offset + maxIdx + hmW] - data[offset + maxIdx - hmW];
      row += Math.sign(diffY) * 0.25;
    }

    const uR = (col + 0.5) / hmW;
    const vR = (row + 0.5) / hmH;
    const [u, v] = inverseRotateNorm(uR, vR, angle);

    keypoints.push([bx + u * bw, by + v * bh]);
    scores.push(maxVal);
    scoreSum += maxVal;
  }

  return { keypoints, scores, angle, meanScore: scoreSum / numJoints };
}

function drawRotatedCrop(sourceCanvas, box, angle, targetCanvas, targetCtx) {
  const [bx, by, bw, bh] = box;
  const cw = Math.max(16, Math.round(bw));
  const ch = Math.max(16, Math.round(bh));
  const swap = angle === 90 || angle === 270;
  const tw = swap ? ch : cw;
  const th = swap ? cw : ch;

  if (targetCanvas.width !== tw || targetCanvas.height !== th) {
    targetCanvas.width = tw;
    targetCanvas.height = th;
  }

  targetCtx.save();
  targetCtx.clearRect(0, 0, tw, th);

  if (angle === 90) {
    targetCtx.translate(ch, 0);
    targetCtx.rotate(Math.PI / 2);
  } else if (angle === 180) {
    targetCtx.translate(cw, ch);
    targetCtx.rotate(Math.PI);
  } else if (angle === 270) {
    targetCtx.translate(0, cw);
    targetCtx.rotate(-Math.PI / 2);
  }

  targetCtx.drawImage(sourceCanvas, bx, by, bw, bh, 0, 0, cw, ch);
  targetCtx.restore();
}

export async function createViTPoseEngine({ modelId = MODEL_ID, onProgress } = {}) {
  const hasWebGPU = typeof navigator !== "undefined" && Boolean(navigator.gpu);
  const device = hasWebGPU ? "webgpu" : "wasm";
  const isPlus = modelId.includes("vitpose-plus");

  const processor = await AutoImageProcessor.from_pretrained(modelId);
  const model = await AutoModel.from_pretrained(modelId, {
    device,
    progress_callback: onProgress
  });

  const datasetIndex = isPlus ? new Tensor("int64", BigInt64Array.from([0n]), [1]) : null;
  const rotCanvas = document.createElement("canvas");
  const rotCtx = rotCanvas.getContext("2d");
  let lastAngle = 0;

  async function detectAtAngle(canvas, box, angle) {
    drawRotatedCrop(canvas, box, angle, rotCanvas, rotCtx);
    const image = RawImage.fromCanvas(rotCanvas);
    const inputs = await processor(image);
    const modelInputs = datasetIndex ? { ...inputs, dataset_index: datasetIndex } : inputs;
    const outputs = await model(modelInputs);
    if (!outputs?.heatmaps) return null;
    return decodeHeatmaps(outputs.heatmaps, box, angle);
  }

  async function detect(canvas, box, { multiAngle = true, retryThreshold = 0.55 } = {}) {
    const activeBox = box ?? [0, 0, canvas.width, canvas.height];

    if (!multiAngle) {
      lastAngle = 0;
      return detectAtAngle(canvas, activeBox, 0);
    }

    let best = await detectAtAngle(canvas, activeBox, lastAngle);
    if (best && best.meanScore >= retryThreshold) {
      return best;
    }

    for (const angle of ROTATION_ANGLES) {
      if (angle === lastAngle) continue;
      const candidate = await detectAtAngle(canvas, activeBox, angle);
      if (candidate && (!best || candidate.meanScore > best.meanScore)) {
        best = candidate;
      }
    }

    if (best) lastAngle = best.angle;
    return best;
  }

  return { device, detect };
}

export function computeBoxFromPose(pose, width, height, minScore = 0.25, padRatio = 0.35) {
  if (!pose?.keypoints?.length) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;

  pose.keypoints.forEach(([x, y], i) => {
    if ((pose.scores?.[i] ?? 0) < minScore) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    count += 1;
  });

  if (count < 4) return null;

  const bw = Math.max(40, maxX - minX);
  const bh = Math.max(40, maxY - minY);
  const padX = bw * padRatio;
  const padY = bh * padRatio;

  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const w = Math.min(width - x, bw + padX * 2);
  const h = Math.min(height - y, bh + padY * 2);

  return [x, y, w, h];
}

export function drawViTPose(ctx, pose, box, minScore = 0.25) {
  if (box) {
    ctx.save();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(box[0], box[1], box[2], box[3]);
    ctx.restore();
  }

  if (!pose?.keypoints?.length) return 0;

  ctx.save();
  ctx.strokeStyle = "#22c55e";
  ctx.lineWidth = 3;

  for (const [a, b] of COCO_CONNECTIONS) {
    if ((pose.scores[a] ?? 0) < minScore || (pose.scores[b] ?? 0) < minScore) continue;
    const [ax, ay] = pose.keypoints[a];
    const [bx, by] = pose.keypoints[b];
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  let visible = 0;
  ctx.fillStyle = "#f59e0b";
  pose.keypoints.forEach(([x, y], i) => {
    if ((pose.scores[i] ?? 0) < minScore) return;
    visible += 1;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
  return visible;
}
