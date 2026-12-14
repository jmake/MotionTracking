export const PALETTE = [
  "#f59e0b", "#38bdf8", "#a855f7", "#22c55e",
  "#f43f5e", "#14b8a6", "#fb923c", "#e879f9",
  "#84cc16", "#60a5fa", "#facc15", "#fb7185"
];

export const CONFIG = {
  wasmUrl: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
  modelUrl:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task",
  youtubeEmbedUrl:
    "https://www.youtube.com/embed/y2pAyQlTqBY?mute=1&enablejsapi=1",
  smoothingAlpha: 0.6,
  minVisibility: 0.5,
  defaultSelected: [15, 16],
  keyJoints: [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28],
  landmarkNames: [
    "Nose", "Left Eye Inner", "Left Eye", "Left Eye Outer",
    "Right Eye Inner", "Right Eye", "Right Eye Outer",
    "Left Ear", "Right Ear", "Mouth Left", "Mouth Right",
    "Left Shoulder", "Right Shoulder", "Left Elbow", "Right Elbow",
    "Left Wrist", "Right Wrist", "Left Pinky", "Right Pinky",
    "Left Index", "Right Index", "Left Thumb", "Right Thumb",
    "Left Hip", "Right Hip", "Left Knee", "Right Knee",
    "Left Ankle", "Right Ankle", "Left Heel", "Right Heel",
    "Left Foot Index", "Right Foot Index"
  ]
};

export function getLandmarkColor(idx) {
  return PALETTE[idx % PALETTE.length];
}
