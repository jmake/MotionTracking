import { CONFIG, getLandmarkColor } from "./core/config.js";
import {
  captureTabStream,
  sendYouTubeCommand,
  subscribeYouTubeTime,
  parseVideoUrl
} from "./core/capture.js";
import { createStreamRecorder } from "./core/recorder.js";
import {
  createLandmarkSmoother,
  createSpeedTracker,
  computeSpeeds,
  resolveWorldLandmarks
} from "./core/filters.js";
import { createTabController } from "./core/tabs.js";
import { createPoseLandmarker, POSE_CONNECTIONS } from "./analysis/pose-engine.js";
import { renderPose, findNearestLandmark } from "./analysis/pose-2d.js";
import { createCanvas3DViewer } from "./analysis/pose-3d-canvas.js";
import { createThree3DViewer } from "./analysis/pose-3d-three.js";
import { mountVideoColumn, mountPose2DView, mountPose3DView } from "./analysis/view.js";
import { renderLandmarkPicker, renderMetricsTable } from "./landmarks/picker-table.js";
import { createLandmarkChart } from "./landmarks/chart.js";
import { createTrailBuffer, drawMotionTrails } from "./landmarks/trails.js";
import { createTrajectoryPad } from "./landmarks/trajectory-pad.js";
import { computeJointAngles, drawJointAngles } from "./landmarks/angles.js";
import {
  mountChartTab,
  mountGlobalLandmarksPanel,
  mountTrajectoryPadTab
} from "./landmarks/view.js";

const ANALYSIS_TABS = ["landmarks", "pad-2d", "pose-3d"];

export function initApp({
  workspace,
  toggleLandmarksBtn,
  videoColumn,
  tabPose2D,
  tabLandmarks,
  tabPad2D,
  tabPose3D,
  globalLandmarksRoot
}) {
  const videoUI = mountVideoColumn(videoColumn);
  const pose2DUI = mountPose2DView(tabPose2D);
  const chartUI = mountChartTab(tabLandmarks);
  const landmarksUI = mountGlobalLandmarksPanel(globalLandmarksRoot);
  const padUI = mountTrajectoryPadTab(tabPad2D);
  const pose3DUI = mountPose3DView(tabPose3D);

  const ctx = pose2DUI.canvas.getContext("2d");
  const smoother = createLandmarkSmoother();
  const worldSmoother = createLandmarkSmoother();
  const speedTracker = createSpeedTracker();
  const selected = new Set(CONFIG.defaultSelected);

  const chart = createLandmarkChart(chartUI.chartCanvas, {
    landmarkNames: CONFIG.landmarkNames,
    initialMetric: chartUI.chartMetric.value
  });
  const overlayTrails = createTrailBuffer(60);
  const trajectoryPad = createTrajectoryPad(padUI.trajectoryPad, {
    getColor: getLandmarkColor,
    maxPoints: 200
  });

  const viewerOptions = {
    connections: POSE_CONNECTIONS,
    getColor: getLandmarkColor,
    minVisibility: CONFIG.minVisibility
  };
  const canvas3D = createCanvas3DViewer(pose3DUI.canvas3D, viewerOptions);
  const three3D = createThree3DViewer(pose3DUI.three3D, viewerOptions);

  const supportsTabCapture = Boolean(navigator.mediaDevices?.getDisplayMedia);

  const state = {
    landmarker: null,
    stream: null,
    recorder: null,
    rafId: null,
    running: false,
    lastVideoTime: -1,
    lastTimestampMs: 0,
    currentLandmarks: null,
    currentWorldLandmarks: null,
    lastSpeeds: new Map(),
    provider: "youtube",
    localObjectUrl: null,
    recordedBlob: null,
    recordedDurationSec: null,
    isPaused: false
  };

  function isNativeVideo(provider = state.provider) {
    return provider === "local" || provider === "direct";
  }

  function syncVideoPanelVisibility(activeTab = tabs?.getActive()) {
    const hideDuplicate =
      activeTab === "pose-2d" && isNativeVideo() && (state.running || state.recordedBlob !== null);
    videoUI.videoPanel.classList.toggle("is-offscreen", hideDuplicate);
  }

  const tabs = createTabController(
    [...document.querySelectorAll(".tab-btn")],
    [...document.querySelectorAll(".tab-panel")],
    {
      onChange(tabId) {
        if (tabId === "landmarks") chart.render(selected);
        if (tabId === "pad-2d") trajectoryPad.render(selected);
        if (tabId === "pose-3d") {
          canvas3D.render();
          three3D.resize();
        }
        syncVideoPanelVisibility(tabId);
      }
    }
  );

  function getActiveVideo() {
    return isNativeVideo() ? videoUI.localPlayer : videoUI.captureVideo;
  }

  function syncStartAvailability(updateMessage = false) {
    if (state.running) {
      videoUI.startBtn.disabled = true;
      return;
    }
    const unavailable = !isNativeVideo() && !supportsTabCapture;
    videoUI.startBtn.disabled = unavailable;
    if (unavailable && updateMessage) {
      setStatus("Tab capture is unavailable on this browser. Select a local or GitHub video.");
    }
  }

  function setStatus(text) {
    videoUI.statusEl.textContent = text;
  }

  function refreshPicker() {
    renderLandmarkPicker(landmarksUI.landmarkPicker, selected, toggleLandmark);
  }

  function refresh3DViewers() {
    canvas3D.update(state.currentWorldLandmarks, selected);
    three3D.update(state.currentWorldLandmarks, selected);
  }

  function refreshMetrics() {
    if (state.currentLandmarks) {
      renderMetricsTable(landmarksUI.metricsBody, state.currentLandmarks, selected, state.lastSpeeds);
    } else if (selected.size === 0) {
      landmarksUI.metricsBody.innerHTML =
        '<tr><td colspan="8" class="metrics-empty">No landmarks selected.</td></tr>';
    }
  }

  function syncTrailPairCheckboxes() {
    pose2DUI.trailPairInputs.forEach((input) => {
      const ids = CONFIG.landmarkPairs[input.dataset.trailPair] ?? [];
      const activeCount = ids.filter((id) => selected.has(id)).length;
      input.checked = activeCount === ids.length && ids.length > 0;
      input.indeterminate = activeCount > 0 && activeCount < ids.length;
    });
  }

  function refreshSelectionViews() {
    refreshPicker();
    syncTrailPairCheckboxes();
    refreshMetrics();
    chart.render(selected);
    overlayTrails.prune(selected);
    trajectoryPad.render(selected);
    refresh3DViewers();
  }

  function toggleLandmark(idx) {
    if (selected.has(idx)) {
      selected.delete(idx);
      speedTracker.delete(idx);
      state.lastSpeeds.delete(idx);
    } else {
      selected.add(idx);
    }
    refreshSelectionViews();
  }

  function setSelection(ids) {
    selected.clear();
    speedTracker.clear();
    state.lastSpeeds.clear();
    ids.forEach((id) => selected.add(id));
    refreshSelectionViews();
  }

  function syncCanvasSize(video) {
    const { videoWidth, videoHeight } = video;
    if (pose2DUI.canvas.width !== videoWidth || pose2DUI.canvas.height !== videoHeight) {
      pose2DUI.canvas.width = videoWidth;
      pose2DUI.canvas.height = videoHeight;
    }
  }

  function clearSessionData() {
    state.lastVideoTime = -1;
    state.currentLandmarks = null;
    state.currentWorldLandmarks = null;
    state.lastSpeeds.clear();
    smoother.reset();
    worldSmoother.reset();
    speedTracker.clear();
    overlayTrails.clear();
    chart.clear(selected);
    trajectoryPad.clear(selected);
    refresh3DViewers();
    landmarksUI.metricsBody.innerHTML =
      '<tr><td colspan="8" class="metrics-empty">Start pose analysis to see live landmark metrics.</td></tr>';
  }

  function loadRecordedBlob(blob, durationSec) {
    if (state.localObjectUrl) {
      URL.revokeObjectURL(state.localObjectUrl);
    }
    state.recordedBlob = blob;
    state.localObjectUrl = URL.createObjectURL(blob);
    state.recordedDurationSec = durationSec;
    videoUI.localPlayer.src = state.localObjectUrl;
    videoUI.saveBtn.disabled = false;
    resetTrimRange();
    if (durationSec) updateTrimDuration(durationSec);
    applyProviderMode("local");
    videoUI.urlInput.value = "Recorded clip (.webm)";
    syncVideoPanelVisibility();
  }

  function saveRecordedVideo() {
    if (!state.recordedBlob) return;
    const url = URL.createObjectURL(state.recordedBlob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    link.href = url;
    link.download = `pose-clip-${stamp}.webm`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function stop({ clearData = false } = {}) {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }

    const activeRecorder = state.recorder;
    state.recorder = null;

    if (state.provider === "youtube") {
      sendYouTubeCommand(videoUI.ytPlayer, "pauseVideo");
    } else if (isNativeVideo()) {
      videoUI.localPlayer.pause();
    }

    state.running = false;
    state.lastVideoTime = -1;
    state.isPaused = false;

    let recorded = null;
    if (activeRecorder) {
      recorded = await activeRecorder.stop();
    }

    if (state.stream) {
      state.stream.getTracks().forEach((track) => track.stop());
      state.stream = null;
    }
    videoUI.captureVideo.srcObject = null;

    if (clearData) {
      clearSessionData();
      tabs.setLocked(true, ANALYSIS_TABS);
    }

    let promotedToLocal = false;
    if (!clearData && recorded?.blob && recorded.blob.size > 0) {
      loadRecordedBlob(recorded.blob, recorded.durationSec);
      promotedToLocal = true;
    }

    videoUI.pauseBtn.disabled = true;
    videoUI.pauseBtn.textContent = "Pause";
    videoUI.stopBtn.disabled = true;
    syncStartAvailability(false);
    syncVideoPanelVisibility();
    setStatus(
      promotedToLocal
        ? "Recorded clip ready (local). Use Speed/Trim or click Start to re-analyze."
        : !isNativeVideo() && !supportsTabCapture
          ? "Tab capture is unavailable on this browser. Select a local or GitHub video."
          : "Stopped. Recorded data remains available in all tabs."
    );
  }

  let lastLoopSeekMs = 0;
  let videoDuration = 60;
  let hasRealDuration = false;

  function getTrimRange() {
    const startSec = Math.max(0, Number(videoUI.trimStart.value) || 0);
    const maxSec = Number(videoUI.trimEnd.max) || videoDuration;
    const rawEnd = Number(videoUI.trimEnd.value);
    const isFull = !Number.isFinite(rawEnd) || rawEnd >= maxSec - 0.01;
    const endSec = isFull ? null : Math.max(startSec + 0.5, rawEnd);
    return { startSec, endSec, rawEnd: isFull ? maxSec : endSec, maxSec, isFull };
  }

  function syncTrimUI() {
    const { startSec, rawEnd, maxSec, isFull } = getTrimRange();
    const leftPct = (startSec / maxSec) * 100;
    const widthPct = Math.max(0, ((rawEnd - startSec) / maxSec) * 100);
    videoUI.trimFill.style.left = `${leftPct}%`;
    videoUI.trimFill.style.width = `${widthPct}%`;
    videoUI.trimLabel.textContent = `${startSec.toFixed(1)}s – ${
      isFull ? "Full" : `${rawEnd.toFixed(1)}s`
    }`;
  }

  function updateTrimDuration(duration) {
    if (!Number.isFinite(duration) || duration <= 0) return;
    if (hasRealDuration && Math.abs(duration - videoDuration) < 0.5) return;

    const prevMax = Number(videoUI.trimEnd.max) || videoDuration;
    const wasFull = Number(videoUI.trimEnd.value) >= prevMax - 0.01;
    videoDuration = Math.ceil(duration * 2) / 2;
    hasRealDuration = true;

    videoUI.trimStart.max = String(videoDuration);
    videoUI.trimEnd.max = String(videoDuration);
    if (wasFull || Number(videoUI.trimEnd.value) > videoDuration) {
      videoUI.trimEnd.value = String(videoDuration);
    }
    if (Number(videoUI.trimStart.value) >= Number(videoUI.trimEnd.value)) {
      videoUI.trimStart.value = "0";
    }
    syncTrimUI();
  }

  function resetTrimRange() {
    videoDuration = 60;
    hasRealDuration = false;
    videoUI.trimStart.max = "60";
    videoUI.trimEnd.max = "60";
    videoUI.trimStart.value = "0";
    videoUI.trimEnd.value = "60";
    syncTrimUI();
  }

  function applyPlaybackSpeed() {
    const rate = Number(videoUI.playbackSpeed.value) || 1;
    videoUI.localPlayer.playbackRate = rate;
  }

  function applyProviderMode(provider) {
    state.provider = provider;
    const native = isNativeVideo(provider);
    const supportsTrim = provider === "youtube" || native;

    videoUI.ytPlayer.classList.toggle("is-hidden", native);
    videoUI.localPlayer.classList.toggle("is-hidden", !native);
    videoUI.speedControl.classList.toggle("is-hidden", !native);
    if (native) applyPlaybackSpeed();

    videoUI.trimSection.classList.toggle("is-disabled", !supportsTrim);
    videoUI.trimStart.disabled = !supportsTrim;
    videoUI.trimEnd.disabled = !supportsTrim;
    videoUI.trimLoop.disabled = !supportsTrim;
    videoUI.trimStepBtns.forEach((btn) => {
      btn.disabled = !supportsTrim;
    });
    if (!supportsTrim) {
      videoUI.trimLabel.textContent = "Manual playback (Instagram)";
    } else {
      syncTrimUI();
    }
    syncStartAvailability(true);
    syncVideoPanelVisibility();
  }

  function setPaused(paused, statusText) {
    if (!state.running) return;
    state.isPaused = paused;

    if (state.isPaused) {
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      if (state.provider === "youtube") {
        sendYouTubeCommand(videoUI.ytPlayer, "pauseVideo");
      } else if (isNativeVideo()) {
        videoUI.localPlayer.pause();
      }
      state.recorder?.pause();
      videoUI.pauseBtn.textContent = "Resume";
      setStatus(statusText ?? "Paused.");
    } else {
      if (state.provider === "youtube") {
        sendYouTubeCommand(videoUI.ytPlayer, "playVideo");
      } else if (isNativeVideo()) {
        videoUI.localPlayer.play();
      }
      state.recorder?.resume();
      videoUI.pauseBtn.textContent = "Pause";
      setStatus(statusText ?? "Running pose analysis...");
      state.rafId = requestAnimationFrame(renderLoop);
    }
  }

  function togglePause() {
    setPaused(!state.isPaused);
  }

  const ytTimeSub = subscribeYouTubeTime(videoUI.ytPlayer, (currentTime, duration) => {
    if (state.provider !== "youtube") return;
    if (duration) updateTrimDuration(duration);
    if (!state.running || state.isPaused) return;
    const { startSec, endSec } = getTrimRange();
    if (endSec === null || currentTime < endSec) return;

    if (videoUI.trimLoop.checked) {
      const now = performance.now();
      if (now - lastLoopSeekMs < 600) return;
      lastLoopSeekMs = now;
      sendYouTubeCommand(videoUI.ytPlayer, "seekTo", [startSec, true]);
      sendYouTubeCommand(videoUI.ytPlayer, "playVideo");
    } else {
      setPaused(true, `Reached end (${endSec.toFixed(1)}s).`);
    }
  });

  function renderLoop() {
    if (!state.running || !state.landmarker || state.isPaused) return;

    const video = getActiveVideo();
    if (isNativeVideo()) {
      const { startSec, endSec } = getTrimRange();
      if (endSec !== null && video.currentTime >= endSec) {
        if (videoUI.trimLoop.checked) {
          video.currentTime = startSec;
          video.play();
        } else {
          setPaused(true, `Reached end (${endSec.toFixed(1)}s).`);
          return;
        }
      }
    }

    if (video.readyState >= 2 && video.videoWidth > 0) {
      syncCanvasSize(video);

      if (video.currentTime !== state.lastVideoTime) {
        state.lastVideoTime = video.currentTime;
        const now = Math.max(performance.now(), state.lastTimestampMs + 1);
        state.lastTimestampMs = now;

        ctx.clearRect(0, 0, pose2DUI.canvas.width, pose2DUI.canvas.height);
        ctx.drawImage(video, 0, 0, pose2DUI.canvas.width, pose2DUI.canvas.height);

        const result = state.landmarker.detectForVideo(pose2DUI.canvas, now);

        if (result.landmarks?.length > 0) {
          state.currentLandmarks = smoother.update(result.landmarks[0]);
          const rawWorld = resolveWorldLandmarks(result, state.currentLandmarks);
          state.currentWorldLandmarks = worldSmoother.update(rawWorld);
          state.lastSpeeds = computeSpeeds(state.currentLandmarks, selected, speedTracker, now);

          overlayTrails.record(state.currentLandmarks, selected, CONFIG.minVisibility);
          if (pose2DUI.trailsToggle.checked) {
            drawMotionTrails(ctx, pose2DUI.canvas, overlayTrails, selected, getLandmarkColor);
          }

          const visibleCount = renderPose(ctx, pose2DUI.canvas, state.currentLandmarks, selected);

          if (pose2DUI.anglesToggle.checked) {
            const enabledGroups = pose2DUI.angleGroupInputs
              .filter((input) => input.checked)
              .map((input) => input.dataset.angleGroup);
            const angles = computeJointAngles(
              state.currentLandmarks,
              enabledGroups,
              CONFIG.minVisibility
            );
            drawJointAngles(ctx, pose2DUI.canvas, state.currentLandmarks, angles);
          }

          refreshMetrics();
          chart.record(state.currentLandmarks, selected, state.lastSpeeds, now);
          trajectoryPad.record(state.currentLandmarks, selected, CONFIG.minVisibility);
          refresh3DViewers();
          setStatus(`Tracking pose (${visibleCount}/${state.currentLandmarks.length} visible landmarks).`);
        } else {
          state.currentLandmarks = null;
          state.currentWorldLandmarks = null;
          state.lastSpeeds.clear();
          smoother.reset();
          worldSmoother.reset();
          speedTracker.clear();
          chart.recordGap(selected, now);
          refresh3DViewers();
          setStatus("Capturing — no pose detected.");
        }
      }
    }

    state.rafId = requestAnimationFrame(renderLoop);
  }

  async function start() {
    if (!isNativeVideo() && !supportsTabCapture) {
      syncStartAvailability(true);
      return;
    }

    videoUI.startBtn.disabled = true;
    try {
      if (!state.landmarker) {
        setStatus("Loading MediaPipe Pose model...");
        state.landmarker = await createPoseLandmarker();
      }

      if (isNativeVideo()) {
        clearSessionData();
        applyPlaybackSpeed();
        const { startSec } = getTrimRange();
        videoUI.localPlayer.currentTime = startSec;
        await videoUI.localPlayer.play();
      } else {
        setStatus("Select this browser tab to capture...");
        state.stream = await captureTabStream(videoUI.videoContainer);
        state.stream.getVideoTracks()[0].addEventListener("ended", () => stop());
        state.recorder = createStreamRecorder(state.stream);

        clearSessionData();
        videoUI.captureVideo.srcObject = state.stream;
        await videoUI.captureVideo.play();

        if (state.provider === "youtube") {
          const { startSec } = getTrimRange();
          ytTimeSub.handshake();
          sendYouTubeCommand(videoUI.ytPlayer, "seekTo", [startSec, true]);
          sendYouTubeCommand(videoUI.ytPlayer, "playVideo");
        }
      }

      state.running = true;
      state.isPaused = false;
      videoUI.pauseBtn.disabled = false;
      videoUI.pauseBtn.textContent = "Pause";
      videoUI.stopBtn.disabled = false;
      tabs.setLocked(false, ANALYSIS_TABS);
      syncVideoPanelVisibility();
      setStatus(
        state.provider === "instagram"
          ? "Capturing Instagram — press Play inside the video."
          : "Running pose analysis..."
      );
      state.rafId = requestAnimationFrame(renderLoop);
    } catch (err) {
      stop();
      setStatus(`Error: ${err.message}`);
    }
  }

  pose2DUI.trailsToggle.addEventListener("change", () => {
    const enabled = pose2DUI.trailsToggle.checked;
    pose2DUI.trailGroupsEl.classList.toggle("is-disabled", !enabled);
    pose2DUI.trailPairInputs.forEach((input) => {
      input.disabled = !enabled;
    });
  });

  pose2DUI.trailPairInputs.forEach((input) => {
    input.addEventListener("change", () => {
      const ids = CONFIG.landmarkPairs[input.dataset.trailPair] ?? [];
      ids.forEach((id) => {
        if (input.checked) {
          selected.add(id);
        } else {
          selected.delete(id);
          speedTracker.delete(id);
          state.lastSpeeds.delete(id);
        }
      });
      refreshSelectionViews();
    });
  });

  pose2DUI.anglesToggle.addEventListener("change", () => {
    const enabled = pose2DUI.anglesToggle.checked;
    pose2DUI.angleGroupsEl.classList.toggle("is-disabled", !enabled);
    pose2DUI.angleGroupInputs.forEach((input) => {
      input.disabled = !enabled;
    });
  });

  pose2DUI.canvas.addEventListener("click", (event) => {
    const idx = findNearestLandmark(pose2DUI.canvas, event, state.currentLandmarks, selected);
    if (idx !== -1) toggleLandmark(idx);
  });

  landmarksUI.selectKeyBtn.addEventListener("click", () => setSelection(CONFIG.keyJoints));
  landmarksUI.selectAllBtn.addEventListener("click", () =>
    setSelection(CONFIG.landmarkNames.map((_, idx) => idx))
  );
  landmarksUI.clearSelBtn.addEventListener("click", () => setSelection([]));

  chartUI.chartMetric.addEventListener("change", (event) => {
    chart.setMetric(event.target.value, selected);
  });
  chartUI.clearChartBtn.addEventListener("click", () => chart.clear(selected));

  function setLandmarksOpen(open) {
    workspace.classList.toggle("sidebar-collapsed", !open);
    toggleLandmarksBtn.classList.toggle("active", open);
    toggleLandmarksBtn.setAttribute("aria-expanded", String(open));
  }

  function toggleLandmarksSidebar() {
    setLandmarksOpen(workspace.classList.contains("sidebar-collapsed"));
  }

  toggleLandmarksBtn.addEventListener("click", toggleLandmarksSidebar);
  landmarksUI.toggleSidebarBtn.addEventListener("click", () => setLandmarksOpen(false));
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !workspace.classList.contains("sidebar-collapsed")) {
      setLandmarksOpen(false);
    }
  });
  padUI.clearPadBtn.addEventListener("click", () => {
    overlayTrails.clear();
    trajectoryPad.clear(selected);
  });

  pose3DUI.resetCanvas3DBtn.addEventListener("click", () => canvas3D.resetView());
  pose3DUI.resetThree3DBtn.addEventListener("click", () => three3D.resetView());

  function renderExamples(activeId) {
    videoUI.historySelect.innerHTML = CONFIG.defaultVideos
      .map((item) => {
        const provider = item.provider ?? "youtube";
        const tag =
          provider === "instagram" ? "[IG]" : provider === "direct" ? "[GH]" : "[YT]";
        return `<option value="${item.url}"${item.id === activeId ? " selected" : ""}>${tag} ${item.id}</option>`;
      })
      .join("");
  }

  function applyAspect(isShort) {
    videoUI.videoContainer.classList.toggle("is-landscape", !isShort);
    pose2DUI.canvasContainer.classList.toggle("is-landscape", !isShort);
  }

  function loadVideo(rawInput) {
    const parsed = parseVideoUrl(rawInput);
    if (!parsed) {
      setStatus("Invalid YouTube, Instagram, or GitHub video URL.");
      return;
    }

    stop({ clearData: true });
    state.recordedBlob = null;
    state.recordedDurationSec = null;
    videoUI.saveBtn.disabled = true;
    if (parsed.provider === "direct") {
      if (state.localObjectUrl) {
        URL.revokeObjectURL(state.localObjectUrl);
        state.localObjectUrl = null;
      }
      videoUI.localPlayer.src = parsed.videoUrl;
      resetTrimRange();
      applyProviderMode("direct");
      renderExamples(parsed.id);
      videoUI.urlInput.value = parsed.url;
      setStatus(`Loaded ${parsed.source === "github" ? "GitHub" : "direct"} video: ${parsed.id}. Click "Start".`);
      return;
    }

    videoUI.ytPlayer.src = parsed.embedUrl;
    applyAspect(parsed.isShort);
    resetTrimRange();
    applyProviderMode(parsed.provider);
    renderExamples(parsed.id);
    videoUI.urlInput.value = parsed.url;
    if (supportsTabCapture) {
      setStatus(
        parsed.provider === "instagram"
          ? `Loaded Instagram ${parsed.id}. Click "Start", then Play inside the embed.`
          : `Loaded YouTube ${parsed.id} (${parsed.isShort ? "9:16" : "16:9"}). Click "Start".`
      );
    }
  }

  function loadLocalVideo(file) {
    if (!file) return;
    stop({ clearData: true });
    if (state.localObjectUrl) {
      URL.revokeObjectURL(state.localObjectUrl);
    }
    state.recordedBlob = null;
    state.recordedDurationSec = null;
    videoUI.saveBtn.disabled = true;
    state.localObjectUrl = URL.createObjectURL(file);
    videoUI.localPlayer.src = state.localObjectUrl;
    resetTrimRange();
    applyProviderMode("local");
    videoUI.urlInput.value = file.name;
    setStatus(`Loaded local video: ${file.name}. Click "Start".`);
  }

  videoUI.localPlayer.addEventListener("loadedmetadata", () => {
    const { videoWidth, videoHeight, duration } = videoUI.localPlayer;
    if (videoWidth > 0 && videoHeight > 0) {
      applyAspect(videoHeight >= videoWidth);
    }
    const resolvedDuration =
      Number.isFinite(duration) && duration > 0 ? duration : state.recordedDurationSec;
    if (resolvedDuration) updateTrimDuration(resolvedDuration);
    applyPlaybackSpeed();
  });

  videoUI.playbackSpeed.addEventListener("change", applyPlaybackSpeed);

  videoUI.localPlayer.addEventListener("ended", () => {
    if (!state.running || !isNativeVideo()) return;
    if (videoUI.trimLoop.checked) {
      const { startSec } = getTrimRange();
      videoUI.localPlayer.currentTime = startSec;
      videoUI.localPlayer.play();
    } else {
      setPaused(true, "Video ended.");
    }
  });

  videoUI.localVideoBtn.addEventListener("click", () => {
    videoUI.localVideoInput.click();
  });

  videoUI.localVideoInput.addEventListener("change", (event) => {
    const [file] = event.target.files ?? [];
    if (file) loadLocalVideo(file);
    event.target.value = "";
  });

  videoUI.trimStart.addEventListener("input", () => {
    const startVal = Number(videoUI.trimStart.value);
    const endVal = Number(videoUI.trimEnd.value);
    if (startVal >= endVal - 0.5) {
      videoUI.trimStart.value = String(Math.max(0, endVal - 0.5));
    }
    syncTrimUI();
  });

  videoUI.trimEnd.addEventListener("input", () => {
    const startVal = Number(videoUI.trimStart.value);
    const endVal = Number(videoUI.trimEnd.value);
    if (endVal <= startVal + 0.5) {
      videoUI.trimEnd.value = String(Math.min(Number(videoUI.trimEnd.max), startVal + 0.5));
    }
    syncTrimUI();
  });

  videoUI.trimStepBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.trimStep;
      const delta = Number(btn.dataset.delta);
      const maxVal = Number(videoUI.trimEnd.max) || videoDuration;
      const startVal = Number(videoUI.trimStart.value);
      const endVal = Number(videoUI.trimEnd.value);

      if (target === "start") {
        const next = Math.max(0, Math.min(endVal - 0.5, startVal + delta));
        videoUI.trimStart.value = String(next);
      } else {
        const next = Math.min(maxVal, Math.max(startVal + 0.5, endVal + delta));
        videoUI.trimEnd.value = String(next);
      }
      syncTrimUI();
    });
  });

  videoUI.loadVideoBtn.addEventListener("click", () => loadVideo(videoUI.urlInput.value));
  videoUI.urlInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") loadVideo(videoUI.urlInput.value);
  });
  videoUI.historySelect.addEventListener("change", (event) => {
    loadVideo(event.target.value);
  });

  videoUI.startBtn.addEventListener("click", start);
  videoUI.pauseBtn.addEventListener("click", togglePause);
  videoUI.stopBtn.addEventListener("click", () => stop());
  videoUI.saveBtn.addEventListener("click", saveRecordedVideo);

  renderExamples(CONFIG.defaultVideos[0].id);
  applyProviderMode(CONFIG.defaultVideos[0].provider);
  tabs.setLocked(true, ANALYSIS_TABS);
  refreshPicker();
  syncTrailPairCheckboxes();
  chart.render(selected);
  trajectoryPad.render(selected);

  return { start, stop, togglePause, toggleLandmark, setSelection, loadVideo, tabs };
}

initApp({
  workspace: document.getElementById("workspace"),
  toggleLandmarksBtn: document.getElementById("toggle-landmarks-btn"),
  videoColumn: document.getElementById("video-column"),
  tabPose2D: document.getElementById("tab-pose-2d"),
  tabLandmarks: document.getElementById("tab-landmarks"),
  tabPad2D: document.getElementById("tab-pad-2d"),
  tabPose3D: document.getElementById("tab-pose-3d"),
  globalLandmarksRoot: document.getElementById("global-landmarks-root")
});
