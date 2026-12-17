import {
  listVideoDevices,
  openCameraStream,
  createHudRecordingStream,
  createWakeLockController,
  createVideoRecorder
} from "./camera-engine.js";
import { createHeartRateClient } from "./ble-heart-rate.js";

const PRESETS = {
  "720p30": { width: 1280, height: 720, frameRate: 30 },
  "720p60": { width: 1280, height: 720, frameRate: 60 },
  "1080p30": { width: 1920, height: 1080, frameRate: 30 },
  "1080p60": { width: 1920, height: 1080, frameRate: 60 }
};

const el = {
  preview: document.getElementById("camera-preview"),
  cameraGuides: document.getElementById("camera-guides"),
  recBadge: document.getElementById("rec-badge"),
  timerText: document.getElementById("timer-text"),
  hrBadge: document.getElementById("hr-badge"),
  hrValue: document.getElementById("hr-value"),
  countdownOverlay: document.getElementById("countdown-overlay"),
  presetSelect: document.getElementById("preset-select"),
  countdownSelect: document.getElementById("countdown-select"),
  audioToggle: document.getElementById("audio-toggle"),
  guidesToggle: document.getElementById("guides-toggle"),
  switchCamBtn: document.getElementById("switch-cam-btn"),
  bleBtn: document.getElementById("ble-btn"),
  recordBtn: document.getElementById("record-btn"),
  pauseBtn: document.getElementById("pause-btn"),
  stopBtn: document.getElementById("stop-btn"),
  status: document.getElementById("status"),
  bleStatus: document.getElementById("ble-status"),
  installBtn: document.getElementById("install-btn"),
  clipCard: document.getElementById("clip-card"),
  clipPlayer: document.getElementById("clip-player"),
  clipMeta: document.getElementById("clip-meta"),
  saveBtn: document.getElementById("save-btn"),
  saveCsvBtn: document.getElementById("save-csv-btn"),
  discardBtn: document.getElementById("discard-btn")
};

const wakeLock = createWakeLockController();

const state = {
  stream: null,
  hudStream: null,
  recorder: null,
  devices: [],
  deviceIdx: -1,
  facingMode: "environment",
  isRecording: false,
  isPaused: false,
  countdownTimerId: null,
  elapsedMs: 0,
  tickStart: 0,
  timerId: null,
  recordedBlob: null,
  recordedExt: "webm",
  clipUrl: null,
  bpm: null,
  hrSamples: []
};

function setStatus(text) {
  el.status.textContent = text;
}

function formatTimer(ms) {
  const totalSec = Math.floor(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function getCurrentElapsedSec() {
  const current = state.isPaused
    ? state.elapsedMs
    : state.elapsedMs + (performance.now() - state.tickStart);
  return Math.max(0, current / 1000);
}

function updateTimer() {
  el.timerText.textContent = formatTimer(getCurrentElapsedSec() * 1000);
}

function cancelCountdown() {
  if (state.countdownTimerId !== null) {
    clearInterval(state.countdownTimerId);
    state.countdownTimerId = null;
  }
  el.countdownOverlay.classList.remove("is-active");
  el.countdownOverlay.textContent = "";
}

function stopStream() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  el.preview.srcObject = null;
}

async function startCamera() {
  stopStream();
  const preset = PRESETS[el.presetSelect.value] ?? PRESETS["720p30"];
  const deviceId =
    state.deviceIdx >= 0 && state.devices[state.deviceIdx]
      ? state.devices[state.deviceIdx].deviceId
      : null;

  try {
    setStatus("Opening camera...");
    state.stream = await openCameraStream({
      deviceId,
      facingMode: state.facingMode,
      audio: el.audioToggle.checked,
      ...preset
    });
    el.preview.srcObject = state.stream;
    await el.preview.play();

    state.devices = await listVideoDevices();
    const activeTrack = state.stream.getVideoTracks()[0];
    const settings = activeTrack?.getSettings?.() ?? {};
    if (settings.deviceId) {
      const idx = state.devices.findIndex((d) => d.deviceId === settings.deviceId);
      if (idx !== -1) state.deviceIdx = idx;
    }

    el.switchCamBtn.disabled = state.devices.length <= 1;
    el.recordBtn.disabled = false;
    const camName = activeTrack?.label || "Camera";
    const resTag = settings.width && settings.height ? `${settings.width}×${settings.height}` : "Ready";
    const fpsTag = settings.frameRate ? ` @ ${Math.round(settings.frameRate)}fps` : "";
    const idxTag = state.devices.length > 1 && state.deviceIdx >= 0
      ? ` [${state.deviceIdx + 1}/${state.devices.length}]`
      : "";
    setStatus(`${camName} (${resTag}${fpsTag})${idxTag}`);
  } catch (err) {
    el.recordBtn.disabled = true;
    setStatus(`Camera error: ${err.message}`);
  }
}

function beginRecording() {
  if (!state.stream || state.isRecording) return;
  try {
    const preset = PRESETS[el.presetSelect.value] ?? PRESETS["720p30"];
    let recordTarget = state.stream;
    if (hrClient.isConnected()) {
      state.hudStream = createHudRecordingStream(el.preview, state.stream, {
        getBpm: () => state.bpm,
        frameRate: preset.frameRate
      });
      recordTarget = state.hudStream.stream;
    }

    state.recorder = createVideoRecorder(recordTarget);
    state.isRecording = true;
    state.isPaused = false;
    state.elapsedMs = 0;
    state.tickStart = performance.now();
    state.hrSamples = state.bpm !== null ? [{ t: 0, bpm: state.bpm }] : [];
    wakeLock.acquire();

    el.timerText.textContent = "00:00";
    el.recBadge.classList.add("is-active");
    el.timerId = setInterval(updateTimer, 200);

    el.recordBtn.disabled = true;
    el.pauseBtn.disabled = false;
    el.pauseBtn.textContent = "Pause";
    el.stopBtn.disabled = false;
    el.switchCamBtn.disabled = true;
    el.presetSelect.disabled = true;
    el.countdownSelect.disabled = true;
    el.audioToggle.disabled = true;
    setStatus(
      state.hudStream
        ? `Recording with HR overlay (${state.recorder.mimeType})...`
        : `Recording (${state.recorder.mimeType})...`
    );
  } catch (err) {
    if (state.hudStream) {
      state.hudStream.stop();
      state.hudStream = null;
    }
    wakeLock.release();
    setStatus(`Recorder error: ${err.message}`);
  }
}

function startRecording() {
  if (!state.stream || state.isRecording || state.countdownTimerId !== null) return;
  const delaySec = Number(el.countdownSelect.value) || 0;
  if (delaySec <= 0) {
    beginRecording();
    return;
  }

  let remaining = delaySec;
  el.recordBtn.disabled = true;
  el.stopBtn.disabled = false;
  el.countdownSelect.disabled = true;
  el.presetSelect.disabled = true;
  el.switchCamBtn.disabled = true;
  el.countdownOverlay.textContent = String(remaining);
  el.countdownOverlay.classList.add("is-active");
  setStatus(`Starting in ${remaining}s...`);

  state.countdownTimerId = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      cancelCountdown();
      beginRecording();
    } else {
      el.countdownOverlay.textContent = String(remaining);
      setStatus(`Starting in ${remaining}s...`);
    }
  }, 1000);
}

function togglePause() {
  if (!state.recorder || !state.isRecording) return;
  state.isPaused = !state.isPaused;
  if (state.isPaused) {
    state.elapsedMs += performance.now() - state.tickStart;
    state.recorder.pause();
    el.pauseBtn.textContent = "Resume";
    el.recBadge.classList.add("is-paused");
    setStatus("Recording paused.");
  } else {
    state.tickStart = performance.now();
    state.recorder.resume();
    el.pauseBtn.textContent = "Pause";
    el.recBadge.classList.remove("is-paused");
    setStatus("Recording...");
  }
}

async function stopRecording() {
  if (state.countdownTimerId !== null) {
    cancelCountdown();
    el.recordBtn.disabled = false;
    el.stopBtn.disabled = true;
    el.countdownSelect.disabled = false;
    el.presetSelect.disabled = false;
    el.switchCamBtn.disabled = state.devices.length <= 1;
    setStatus("Countdown cancelled.");
    return;
  }

  if (!state.recorder || !state.isRecording) return;
  clearInterval(state.timerId);
  state.timerId = null;

  const active = state.recorder;
  state.recorder = null;
  state.isRecording = false;
  state.isPaused = false;
  el.recBadge.classList.remove("is-active", "is-paused");

  const { blob, mimeType, ext } = await active.stop();
  if (state.hudStream) {
    state.hudStream.stop();
    state.hudStream = null;
  }
  await wakeLock.release();

  el.recordBtn.disabled = false;
  el.pauseBtn.disabled = true;
  el.pauseBtn.textContent = "Pause";
  el.stopBtn.disabled = true;
  el.switchCamBtn.disabled = state.devices.length <= 1;
  el.presetSelect.disabled = false;
  el.countdownSelect.disabled = false;
  el.audioToggle.disabled = false;

  if (!blob || blob.size === 0) {
    setStatus("No video data captured.");
    return;
  }

  if (state.clipUrl) URL.revokeObjectURL(state.clipUrl);
  state.recordedBlob = blob;
  state.recordedExt = ext;
  state.clipUrl = URL.createObjectURL(blob);
  el.clipPlayer.src = state.clipUrl;
  el.clipCard.classList.remove("is-hidden");
  el.saveCsvBtn.disabled = state.hrSamples.length === 0;

  const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
  const hrNote = state.hrSamples.length > 0 ? ` · ${state.hrSamples.length} HR samples` : "";
  el.clipMeta.textContent = `${ext.toUpperCase()} · ${sizeMb} MB${hrNote}`;
  setStatus("Clip ready. Preview or tap Save.");
}

function isMobileBrowser() {
  return (
    /iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}

async function saveFile(blob, filename) {
  const cleanType = (blob.type || "application/octet-stream").split(";")[0].trim();
  const file = new File([blob], filename, { type: cleanType });
  let shareFailed = false;
  let shareDiag = "";

  if (isMobileBrowser()) {
    if (typeof navigator.share !== "function") {
      shareFailed = true;
      shareDiag = "Web Share unavailable";
    } else {
      const canShareFiles = !navigator.canShare || navigator.canShare({ files: [file] });
      if (!canShareFiles) {
        shareFailed = true;
        shareDiag = `Cannot share ${cleanType}`;
      } else {
        try {
          await navigator.share({ files: [file], title: filename });
          setStatus(`Shared / saved ${filename}.`);
          return true;
        } catch (err) {
          if (err.name === "AbortError") {
            setStatus("Save cancelled.");
            return false;
          }
          shareFailed = true;
          shareDiag = `Share failed (${err.name})`;
        }
      }
    }

    if (shareFailed) {
      try {
        const cleanBlob = new Blob([blob], { type: cleanType });
        const dataUrl = await blobToDataUrl(cleanBlob);
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = filename;
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setStatus(`${shareDiag} — opened Data URI fallback for ${filename}.`);
        return true;
      } catch (err) {
        setStatus(`${shareDiag}; Data URI fallback failed: ${err.message}`);
        return false;
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  setStatus(`Saved ${filename}.`);
  return true;
}

async function saveClip() {
  if (!state.recordedBlob) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  await saveFile(state.recordedBlob, `camera-clip-${stamp}.${state.recordedExt}`);
}

async function saveHrCsv() {
  if (state.hrSamples.length === 0) return;
  const csvText =
    ["time_s,bpm", ...state.hrSamples.map((s) => `${s.t.toFixed(2)},${s.bpm}`)].join("\n") + "\n";
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const saved = await saveFile(blob, `heart-rate-${stamp}.csv`);
  if (!saved && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(csvText);
      setStatus("HR CSV copied to clipboard.");
    } catch {
      // Ignore clipboard permission errors
    }
  }
}

function discardClip() {
  if (state.clipUrl) {
    URL.revokeObjectURL(state.clipUrl);
    state.clipUrl = null;
  }
  state.recordedBlob = null;
  state.hrSamples = [];
  el.saveCsvBtn.disabled = true;
  el.clipPlayer.removeAttribute("src");
  el.clipPlayer.load();
  el.clipCard.classList.add("is-hidden");
  setStatus("Clip discarded. Camera ready.");
}

el.switchCamBtn.addEventListener("click", () => {
  if (state.devices.length > 1) {
    state.deviceIdx = (state.deviceIdx + 1) % state.devices.length;
  } else {
    state.facingMode = state.facingMode === "environment" ? "user" : "environment";
  }
  startCamera();
});

el.presetSelect.addEventListener("change", () => {
  if (!state.isRecording) startCamera();
});

el.audioToggle.addEventListener("change", () => {
  if (!state.isRecording) startCamera();
});

el.guidesToggle.addEventListener("change", () => {
  el.cameraGuides.classList.toggle("is-hidden", !el.guidesToggle.checked);
});

function setBleStatus(text) {
  el.bleStatus.textContent = text;
  el.bleStatus.classList.toggle("is-hidden", !text);
}

const hrClient = createHeartRateClient({
  onBpm(bpm) {
    state.bpm = bpm;
    el.hrValue.textContent = `${bpm} BPM`;
    if (state.isRecording && !state.isPaused) {
      state.hrSamples.push({ t: getCurrentElapsedSec(), bpm });
    }
  },
  onConnectionChange(connected, deviceName) {
    el.bleBtn.classList.toggle("is-connected", connected);
    el.bleBtn.textContent = connected ? "Disconnect HR" : "Connect HR";
    el.hrBadge.classList.toggle("is-active", connected);
    if (connected) {
      el.hrValue.textContent = "-- BPM";
      setBleStatus(`Connected to ${deviceName}. Heart rate will be burned into recordings.`);
    } else {
      state.bpm = null;
      el.hrValue.textContent = "-- BPM";
      setBleStatus(deviceName ? `Disconnected from ${deviceName}.` : "");
    }
  }
});

if (!hrClient.supported) {
  el.bleBtn.disabled = true;
  setBleStatus("Web Bluetooth is not supported on this device/browser.");
}

el.bleBtn.addEventListener("click", async () => {
  if (!hrClient.supported) return;
  if (hrClient.isConnected()) {
    await hrClient.disconnect();
    return;
  }
  el.bleBtn.disabled = true;
  try {
    if (navigator.bluetooth.getAvailability) {
      const available = await navigator.bluetooth.getAvailability();
      if (!available) {
        setBleStatus("No Bluetooth adapter available (check BlueZ / Chrome Bluetooth permissions).");
        return;
      }
    }
    setBleStatus("Select your heart-rate monitor...");
    await hrClient.connect();
  } catch (err) {
    setBleStatus(`BLE ${err.name}: ${err.message}`);
  } finally {
    el.bleBtn.disabled = false;
  }
});

el.recordBtn.addEventListener("click", startRecording);
el.pauseBtn.addEventListener("click", togglePause);
el.stopBtn.addEventListener("click", stopRecording);
el.saveBtn.addEventListener("click", saveClip);
el.saveCsvBtn.addEventListener("click", saveHrCsv);
el.discardBtn.addEventListener("click", discardClip);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  el.installBtn.classList.remove("is-hidden");
});

el.installBtn.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  el.installBtn.classList.add("is-hidden");
});

startCamera();
