import {
  VITPOSE_MODELS,
  createViTPoseEngine,
  computeBoxFromPose,
  drawViTPose
} from "./vitpose-engine.js";

function toRawGitHubUrl(input) {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (host === "github.com" && parts.length >= 5 && parts[2] === "blob") {
    return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts.slice(3).join("/")}`;
  }
  return parsed.href;
}

const EXAMPLE_VIDEOS = [
  {
    label: "[GH] ScreenRecording 10-36-41_1.mov",
    url: "https://github.com/jmake/MotionTracking/blob/main/videos/ScreenRecording_12-15-2026%2010-36-41_1.mov"
  },
  {
    label: "[GH] ScreenRecording 10-44-14_1.mov",
    url: "https://github.com/jmake/MotionTracking/blob/main/videos/ScreenRecording_12-15-2026%2010-44-14_1.mov"
  }
];

const el = {
  modelSelect: document.getElementById("model-select"),
  exampleSelect: document.getElementById("example-select"),
  fileInput: document.getElementById("file-input"),
  urlInput: document.getElementById("url-input"),
  loadUrlBtn: document.getElementById("load-url-btn"),
  playBtn: document.getElementById("play-btn"),
  stepBtn: document.getElementById("step-btn"),
  speedSelect: document.getElementById("speed-select"),
  autoRoiToggle: document.getElementById("auto-roi-toggle"),
  multiAngleToggle: document.getElementById("multi-angle-toggle"),
  clearRoiBtn: document.getElementById("clear-roi-btn"),
  status: document.getElementById("status"),
  metrics: document.getElementById("metrics"),
  video: document.getElementById("source-video"),
  canvas: document.getElementById("output-canvas")
};

const ctx = el.canvas.getContext("2d");
const workCanvas = document.createElement("canvas");
const workCtx = workCanvas.getContext("2d");

const state = {
  engine: null,
  loadedModelId: null,
  loading: false,
  busy: false,
  running: false,
  objectUrl: null,
  activeBox: null
};

function setStatus(text) {
  el.status.textContent = text;
}

async function ensureEngine() {
  const targetModelId = el.modelSelect.value;
  if (state.engine && state.loadedModelId === targetModelId) return state.engine;
  if (state.loading) return null;

  state.loading = true;
  setStatus(`Downloading ${targetModelId}...`);
  try {
    state.engine = await createViTPoseEngine({
      modelId: targetModelId,
      onProgress(info) {
        if (info.status === "progress" && Number.isFinite(info.progress)) {
          setStatus(`Loading ${info.file ?? "model"}: ${info.progress.toFixed(0)}%`);
        }
      }
    });
    state.loadedModelId = targetModelId;
    setStatus(`Ready: ${targetModelId} (${state.engine.device.toUpperCase()}).`);
    return state.engine;
  } catch (err) {
    setStatus(`Load error: ${err.message}`);
    return null;
  } finally {
    state.loading = false;
  }
}

function syncCanvasSize() {
  const { videoWidth, videoHeight } = el.video;
  if (!videoWidth || !videoHeight) return false;
  if (el.canvas.width !== videoWidth || el.canvas.height !== videoHeight) {
    el.canvas.width = videoWidth;
    el.canvas.height = videoHeight;
    workCanvas.width = videoWidth;
    workCanvas.height = videoHeight;
  }
  return true;
}

async function analyzeCurrentFrame() {
  if (state.busy || el.video.readyState < 2 || !syncCanvasSize()) return;
  const engine = await ensureEngine();
  if (!engine) return;

  state.busy = true;
  try {
    workCtx.drawImage(el.video, 0, 0, workCanvas.width, workCanvas.height);

    const t0 = performance.now();
    const box = el.autoRoiToggle.checked ? state.activeBox : null;
    const pose = await engine.detect(workCanvas, box, {
      multiAngle: el.multiAngleToggle.checked
    });
    const ms = performance.now() - t0;

    ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
    ctx.drawImage(workCanvas, 0, 0);
    const visible = drawViTPose(ctx, pose, box);

    if (el.autoRoiToggle.checked) {
      state.activeBox = computeBoxFromPose(pose, workCanvas.width, workCanvas.height);
    }

    const angleTag = pose ? `${pose.angle}°` : "—";
    const confTag = pose ? `${(pose.meanScore * 100).toFixed(0)}%` : "0%";
    el.metrics.textContent = `${engine.device.toUpperCase()} | ${ms.toFixed(0)} ms | rot ${angleTag} (${confTag}) | ${visible}/17 kpts | t=${el.video.currentTime.toFixed(2)}s`;
  } catch (err) {
    setStatus(`Inference error: ${err.message}`);
  } finally {
    state.busy = false;
  }
}

async function loop() {
  if (!state.running) return;
  if (!el.video.paused && !el.video.ended) {
    await analyzeCurrentFrame();
  }
  if (state.running) {
    requestAnimationFrame(loop);
  }
}

function setPlaying(play) {
  if (play) {
    el.video.playbackRate = Number(el.speedSelect.value) || 0.25;
    el.video.play();
    state.running = true;
    el.playBtn.textContent = "Pause";
    requestAnimationFrame(loop);
  } else {
    el.video.pause();
    state.running = false;
    el.playBtn.textContent = "Play";
  }
}

function loadVideoSource(src, label) {
  setPlaying(false);
  state.activeBox = null;
  el.video.src = src;
  el.playBtn.disabled = false;
  el.stepBtn.disabled = false;
  setStatus(`Loaded ${label}. Click Play or Step Frame.`);
}

el.fileInput.addEventListener("change", (event) => {
  const [file] = event.target.files ?? [];
  if (!file) return;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = URL.createObjectURL(file);
  loadVideoSource(state.objectUrl, file.name);
});

el.loadUrlBtn.addEventListener("click", () => {
  const url = toRawGitHubUrl(el.urlInput.value);
  if (!url) {
    setStatus("Enter a valid direct .mp4/.webm or GitHub URL.");
    return;
  }
  loadVideoSource(url, url.split("/").pop() || "video");
});

el.playBtn.addEventListener("click", () => setPlaying(!state.running));

el.stepBtn.addEventListener("click", async () => {
  setPlaying(false);
  el.video.currentTime = Math.min(
    el.video.duration || Infinity,
    el.video.currentTime + 1 / 30
  );
  await new Promise((resolve) => el.video.addEventListener("seeked", resolve, { once: true }));
  await analyzeCurrentFrame();
});

el.speedSelect.addEventListener("change", () => {
  el.video.playbackRate = Number(el.speedSelect.value) || 0.25;
});

el.clearRoiBtn.addEventListener("click", () => {
  state.activeBox = null;
  setStatus("Auto-ROI box reset to full frame.");
});

el.video.addEventListener("loadeddata", () => {
  if (syncCanvasSize()) {
    ctx.drawImage(el.video, 0, 0, el.canvas.width, el.canvas.height);
  }
});

el.video.addEventListener("ended", () => setPlaying(false));

el.modelSelect.innerHTML = VITPOSE_MODELS.map(
  (m, idx) => `<option value="${m.id}"${idx === 0 ? " selected" : ""}>${m.label}</option>`
).join("");

el.modelSelect.addEventListener("change", () => {
  setPlaying(false);
  state.engine = null;
  state.loadedModelId = null;
  state.activeBox = null;
  setStatus(`Selected ${el.modelSelect.value}. Click Play or Step +1 Frame to load.`);
});

el.exampleSelect.innerHTML = EXAMPLE_VIDEOS.map(
  (item, idx) => `<option value="${item.url}"${idx === 0 ? " selected" : ""}>${item.label}</option>`
).join("");

el.exampleSelect.addEventListener("change", (event) => {
  const url = toRawGitHubUrl(event.target.value);
  if (url) {
    el.urlInput.value = event.target.value;
    loadVideoSource(url, decodeURIComponent(url.split("/").pop() || "video"));
  }
});

const initialExample = EXAMPLE_VIDEOS[0];
if (initialExample) {
  el.urlInput.value = initialExample.url;
  loadVideoSource(
    toRawGitHubUrl(initialExample.url),
    initialExample.label
  );
}
