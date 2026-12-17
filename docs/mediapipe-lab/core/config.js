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
    "https://www.instagram.com/p/DfpavieNl5U/embed/",
  defaultVideos: [
    { provider: "instagram", id: "DfpavieNl5U", isShort: true, url: "https://www.instagram.com/p/DfpavieNl5U/" },
    { provider: "youtube", id: "N1n9UsQcZco", isShort: true, url: "https://youtube.com/shorts/N1n9UsQcZco" },
    { provider: "youtube", id: "ZUqEKt-ooFI", isShort: true, url: "https://youtube.com/shorts/ZUqEKt-ooFI" },
    { provider: "instagram", id: "DaksAtNN_18", isShort: true, url: "https://www.instagram.com/p/DaksAtNN_18/" },
    { provider: "instagram", id: "DRM9ZSnCCNc", isShort: true, url: "https://www.instagram.com/p/DRM9ZSnCCNc/" },
    { provider: "instagram", id: "DgBEhePzHD8", isShort: true, url: "https://www.instagram.com/reel/DgBEhePzHD8/" }
  ],
  smoothingAlpha: 0.6,
  minVisibility: 0.5,
  defaultSelected: [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28],
  landmarkPairs: {
    shoulders: [11, 12],
    elbows: [13, 14],
    wrists: [15, 16],
    hips: [23, 24],
    knees: [25, 26],
    ankles: [27, 28]
  },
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
