const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const IG_CODE_RE = /^[A-Za-z0-9_-]{5,}$/;

export function buildYouTubeEmbedUrl(id) {
  return `https://www.youtube.com/embed/${id}?mute=1&enablejsapi=1`;
}

export function parseYouTubeUrl(input) {
  const raw = (input ?? "").trim();
  if (!raw) return null;

  if (VIDEO_ID_RE.test(raw)) {
    return {
      provider: "youtube",
      id: raw,
      isShort: false,
      url: `https://www.youtube.com/watch?v=${raw}`,
      embedUrl: buildYouTubeEmbedUrl(raw)
    };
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
    return {
      provider: "youtube",
      id: parts[0],
      isShort: false,
      url: raw,
      embedUrl: buildYouTubeEmbedUrl(parts[0])
    };
  }

  if (host === "youtube.com" || host === "m.youtube.com") {
    if (parts[0] === "shorts" && parts[1] && VIDEO_ID_RE.test(parts[1])) {
      return {
        provider: "youtube",
        id: parts[1],
        isShort: true,
        url: raw,
        embedUrl: buildYouTubeEmbedUrl(parts[1])
      };
    }
    if ((parts[0] === "embed" || parts[0] === "live") && parts[1] && VIDEO_ID_RE.test(parts[1])) {
      return {
        provider: "youtube",
        id: parts[1],
        isShort: false,
        url: raw,
        embedUrl: buildYouTubeEmbedUrl(parts[1])
      };
    }
    const v = parsed.searchParams.get("v");
    if (v && VIDEO_ID_RE.test(v)) {
      return {
        provider: "youtube",
        id: v,
        isShort: false,
        url: raw,
        embedUrl: buildYouTubeEmbedUrl(v)
      };
    }
  }

  return null;
}

export function parseInstagramUrl(input) {
  const raw = (input ?? "").trim();
  if (!raw) return null;

  let parsed;
  try {
    parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, "");
  if (host !== "instagram.com" && host !== "m.instagram.com" && host !== "instagr.am") {
    return null;
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  const type = parts[0];
  const code = parts[1];
  if (!["reel", "reels", "p", "tv"].includes(type) || !code || !IG_CODE_RE.test(code)) {
    return null;
  }

  const embedType = type === "reels" ? "reel" : type;
  return {
    provider: "instagram",
    id: code,
    isShort: true,
    url: raw,
    embedUrl: `https://www.instagram.com/${embedType}/${code}/embed/`
  };
}

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogg)$/i;

export function parseDirectVideoUrl(input) {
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
    const filePath = parts.slice(3).join("/");
    if (!VIDEO_EXT_RE.test(filePath)) return null;
    const videoUrl = `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${filePath}`;
    return {
      provider: "direct",
      source: "github",
      id: decodeURIComponent(parts[parts.length - 1]),
      isShort: true,
      url: raw,
      videoUrl
    };
  }

  if (VIDEO_EXT_RE.test(parsed.pathname)) {
    return {
      provider: "direct",
      source: host === "raw.githubusercontent.com" ? "github" : "direct",
      id: decodeURIComponent(parts[parts.length - 1] || "video"),
      isShort: true,
      url: raw,
      videoUrl: parsed.href
    };
  }

  return null;
}

export function parseVideoUrl(input) {
  return parseYouTubeUrl(input) ?? parseInstagramUrl(input) ?? parseDirectVideoUrl(input);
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
