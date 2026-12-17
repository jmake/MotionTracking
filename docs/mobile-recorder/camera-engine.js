const VIDEO_ONLY_MIMES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm"
];

const VIDEO_AUDIO_MIMES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm"
];

export function getSupportedMimeTypes(hasAudio = false) {
  if (typeof MediaRecorder === "undefined") return [];
  const list = hasAudio ? VIDEO_AUDIO_MIMES : VIDEO_ONLY_MIMES;
  return list.filter((type) => MediaRecorder.isTypeSupported(type));
}

export function getFileExtension(mimeType) {
  return mimeType && mimeType.includes("mp4") ? "mp4" : "webm";
}

export async function listVideoDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === "videoinput");
}

export async function openCameraStream({
  deviceId = null,
  facingMode = "environment",
  width = 1280,
  height = 720,
  frameRate = 30,
  audio = false
} = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera API unavailable (requires HTTPS or localhost).");
  }

  const videoConstraints = {
    width: { ideal: width },
    height: { ideal: height },
    frameRate: { ideal: frameRate }
  };

  if (deviceId) {
    videoConstraints.deviceId = { exact: deviceId };
  } else {
    videoConstraints.facingMode = { ideal: facingMode };
  }

  return navigator.mediaDevices.getUserMedia({
    video: videoConstraints,
    audio
  });
}

export function drawHeartRateBadge(ctx, width, height, bpm) {
  if (bpm === null || bpm === undefined) return;

  const scale = Math.max(0.85, Math.min(2, width / 720));
  const padX = Math.round(14 * scale);
  const padY = Math.round(8 * scale);
  const margin = Math.round(16 * scale);
  const fontSize = Math.round(22 * scale);

  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const text = `♥ ${bpm} BPM`;
  const textW = ctx.measureText(text).width;
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const x = width - boxW - margin;
  const y = margin;
  const r = boxH / 2;

  ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
  ctx.strokeStyle = "#f43f5e";
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, r);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f43f5e";
  ctx.textBaseline = "middle";
  ctx.fillText("♥", x + padX, y + boxH / 2 + 1);

  const heartW = ctx.measureText("♥ ").width;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${bpm} BPM`, x + padX + heartW, y + boxH / 2 + 1);
  ctx.restore();
}

export function createHudRecordingStream(videoEl, rawStream, { getBpm, frameRate = 30 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = videoEl.videoWidth || 1280;
  canvas.height = videoEl.videoHeight || 720;
  const ctx = canvas.getContext("2d");

  let active = true;
  let rafId = null;

  function drawFrame() {
    if (!active) return;
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      if (canvas.width !== videoEl.videoWidth || canvas.height !== videoEl.videoHeight) {
        canvas.width = videoEl.videoWidth;
        canvas.height = videoEl.videoHeight;
      }
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const bpm = getBpm?.();
      if (bpm !== null && bpm !== undefined) {
        drawHeartRateBadge(ctx, canvas.width, canvas.height, bpm);
      }
    }
    rafId = requestAnimationFrame(drawFrame);
  }

  drawFrame();

  const canvasStream = canvas.captureStream(frameRate);
  const tracks = [
    ...canvasStream.getVideoTracks(),
    ...rawStream.getAudioTracks()
  ];
  const combinedStream = new MediaStream(tracks);

  return {
    stream: combinedStream,
    stop() {
      active = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvasStream.getVideoTracks().forEach((t) => t.stop());
    }
  };
}

export function createWakeLockController() {
  let sentinel = null;
  let wanted = false;

  async function request() {
    if (!wanted || !navigator.wakeLock?.request) return;
    try {
      sentinel = await navigator.wakeLock.request("screen");
      sentinel.addEventListener("release", () => {
        sentinel = null;
      });
    } catch {
      sentinel = null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wanted && !sentinel) {
      request();
    }
  });

  return {
    async acquire() {
      wanted = true;
      await request();
    },
    async release() {
      wanted = false;
      if (sentinel) {
        try {
          await sentinel.release();
        } catch {
          // Ignore release errors
        }
        sentinel = null;
      }
    }
  };
}

export function createVideoRecorder(stream) {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("MediaRecorder is not supported on this browser.");
  }

  const hasAudio = stream.getAudioTracks().length > 0;
  const candidates = [...getSupportedMimeTypes(hasAudio), ""];
  let recorder = null;
  let chosenMime = "";
  let lastError = null;
  const chunks = [];

  for (const mimeType of candidates) {
    try {
      const candidate = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      candidate.addEventListener("dataavailable", (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      });
      candidate.start(250);
      recorder = candidate;
      chosenMime = candidate.mimeType || mimeType || "";
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!recorder) {
    throw lastError ?? new Error("Could not start MediaRecorder.");
  }

  return {
    mimeType: chosenMime || "default",
    pause() {
      if (recorder.state === "recording") recorder.pause();
    },
    resume() {
      if (recorder.state === "paused") recorder.resume();
    },
    stop() {
      return new Promise((resolve) => {
        const finalize = () => {
          const chunkMime = chunks.find((c) => c.type)?.type || "";
          const finalMime = recorder.mimeType || chunkMime || chosenMime || "video/mp4";
          const blob = chunks.length > 0 ? new Blob(chunks, { type: finalMime }) : null;
          resolve({ blob, mimeType: finalMime, ext: getFileExtension(finalMime) });
        };

        if (recorder.state === "inactive") {
          finalize();
          return;
        }
        recorder.addEventListener("stop", finalize, { once: true });
        recorder.stop();
      });
    }
  };
}
