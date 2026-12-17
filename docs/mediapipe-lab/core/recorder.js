const MIME_CANDIDATES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm"
];

export function getSupportedVideoMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export function createStreamRecorder(stream) {
  if (typeof MediaRecorder === "undefined") return null;

  const mimeType = getSupportedVideoMimeType();
  const options = mimeType ? { mimeType } : undefined;
  const recorder = new MediaRecorder(stream, options);
  const chunks = [];
  let startedAt = performance.now();
  let pausedMs = 0;
  let pauseStart = null;

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  });

  recorder.start(250);

  return {
    pause() {
      if (recorder.state === "recording") {
        recorder.pause();
        pauseStart = performance.now();
      }
    },
    resume() {
      if (recorder.state === "paused") {
        if (pauseStart !== null) {
          pausedMs += performance.now() - pauseStart;
          pauseStart = null;
        }
        recorder.resume();
      }
    },
    stop() {
      return new Promise((resolve) => {
        if (recorder.state === "inactive") {
          const durationSec = Math.max(0.5, (performance.now() - startedAt - pausedMs) / 1000);
          const blob = chunks.length > 0 ? new Blob(chunks, { type: mimeType || "video/webm" }) : null;
          resolve({ blob, durationSec });
          return;
        }

        recorder.addEventListener(
          "stop",
          () => {
            if (pauseStart !== null) {
              pausedMs += performance.now() - pauseStart;
              pauseStart = null;
            }
            const durationSec = Math.max(0.5, (performance.now() - startedAt - pausedMs) / 1000);
            const blob =
              chunks.length > 0 ? new Blob(chunks, { type: mimeType || "video/webm" }) : null;
            resolve({ blob, durationSec });
          },
          { once: true }
        );

        recorder.stop();
      });
    }
  };
}
