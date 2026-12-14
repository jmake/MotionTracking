const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeUrl(input) {
  const raw = (input ?? "").trim();
  if (!raw) return null;

  if (VIDEO_ID_RE.test(raw)) {
    return { id: raw, isShort: false, url: `https://www.youtube.com/watch?v=${raw}` };
  }

  let parsed;
  try {
    parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, "");
  const parts = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" && parts[0] && VIDEO_ID_RE.test(parts[0])) {
    return { id: parts[0], isShort: false, url: raw };
  }

  if (host === "youtube.com" || host === "m.youtube.com") {
    if (parts[0] === "shorts" && parts[1] && VIDEO_ID_RE.test(parts[1])) {
      return { id: parts[1], isShort: true, url: raw };
    }
    if ((parts[0] === "embed" || parts[0] === "live") && parts[1] && VIDEO_ID_RE.test(parts[1])) {
      return { id: parts[1], isShort: false, url: raw };
    }
    const v = parsed.searchParams.get("v");
    if (v && VIDEO_ID_RE.test(v)) {
      return { id: v, isShort: false, url: raw };
    }
  }

  return null;
}

export function buildYouTubeEmbedUrl(id) {
  return `https://www.youtube.com/embed/${id}?mute=1&enablejsapi=1`;
}

export function createVideoHistory(storageKey = "pose_yt_history", maxItems = 10) {
  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  function write(items) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }

  return {
    list() {
      return read();
    },
    add(entry) {
      const items = read().filter((item) => item.id !== entry.id);
      items.unshift(entry);
      const trimmed = items.slice(0, maxItems);
      write(trimmed);
      return trimmed;
    }
  };
}

export async function captureTabStream(cropElement, frameRate = 30) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: frameRate } },
    audio: false,
    preferCurrentTab: true
  });

  const [videoTrack] = stream.getVideoTracks();
  if (cropElement && "CropTarget" in window && typeof videoTrack.cropTo === "function") {
    try {
      const target = await CropTarget.fromElement(cropElement);
      await videoTrack.cropTo(target);
    } catch {
      // Fallback to uncropped capture
    }
  }
  return stream;
}

export function sendYouTubeCommand(iframe, func, args = []) {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: "command", func, args }),
    "https://www.youtube.com"
  );
}

export function subscribeYouTubeTime(iframe, onTime) {
  function handshake() {
    iframe?.contentWindow?.postMessage(
      JSON.stringify({ event: "listening" }),
      "https://www.youtube.com"
    );
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== "https://www.youtube.com") return;
    if (event.source !== iframe.contentWindow) return;

    let data;
    try {
      data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
    } catch {
      return;
    }

    if (typeof data?.info?.currentTime === "number") {
      onTime(data.info.currentTime, data.info.duration);
    }
  });

  iframe.addEventListener("load", handshake);
  handshake();

  return { handshake };
}
