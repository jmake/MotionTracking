import {
  FilesetResolver,
  PoseLandmarker
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { CONFIG } from "../core/config.js";

export const POSE_CONNECTIONS = PoseLandmarker.POSE_CONNECTIONS;

export async function createPoseLandmarker({
  wasmUrl = CONFIG.wasmUrl,
  modelUrl = CONFIG.modelUrl,
  delegate = "CPU",
  minConfidence = 0.3
} = {}) {
  const vision = await FilesetResolver.forVisionTasks(wasmUrl);
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: minConfidence,
    minPosePresenceConfidence: minConfidence,
    minTrackingConfidence: minConfidence
  });
}
