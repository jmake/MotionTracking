import { CONFIG } from "../core/config.js";

export function mountVideoColumn(container) {
  container.innerHTML = `
    <div class="panel-card column-card">
      <div class="video-card">
        <div class="url-bar">
          <input
            id="yt-url-input"
            type="text"
            placeholder="YouTube, Instagram, or GitHub .mp4 URL..."
            aria-label="Video URL"
          >
          <button id="load-video-btn" type="button">Load</button>
        </div>

        <div class="source-row">
          <select id="yt-history" class="history-select" aria-label="Example videos"></select>
          <button id="local-video-btn" class="local-btn" type="button">Select</button>
          <input id="local-video-input" type="file" accept="video/*" hidden>
        </div>

        <div id="video-panel" class="video-panel">
          <div id="video-container" class="video-container">
            <iframe
              id="yt-player"
              src="${CONFIG.youtubeEmbedUrl}"
              title="YouTube Video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerpolicy="strict-origin-when-cross-origin"
              allowfullscreen
            ></iframe>
            <video id="local-player" class="local-player is-hidden" crossorigin="anonymous" playsinline muted controls></video>
          </div>
        </div>
      </div>

      <div class="card-section controls-card">
        <div class="section-header">
          <h2>Controls</h2>
        </div>
        <div class="controls">
          <button id="start-btn" type="button">Start</button>
          <button id="pause-btn" type="button" disabled>Pause</button>
          <button id="stop-btn" type="button" disabled>Stop</button>
          <button id="save-btn" type="button" disabled>Save</button>
        </div>
        <div id="trim-section" class="trim-section">
          <div class="trim-header">
            <span id="trim-label" class="trim-label">0.0s – Full</span>
            <div class="trim-meta">
              <label id="speed-control" class="speed-control is-hidden">
                Speed
                <select id="playback-speed" aria-label="Playback speed">
                  <option value="0.1">0.1x</option>
                  <option value="0.25">0.25x</option>
                  <option value="0.5">0.5x</option>
                  <option value="0.75">0.75x</option>
                  <option value="1" selected>1x</option>
                  <option value="1.5">1.5x</option>
                  <option value="2">2x</option>
                </select>
              </label>
              <label class="toggle-label">
                <input id="trim-loop" type="checkbox">
                Loop
              </label>
            </div>
          </div>
          <div class="dual-range">
            <div class="dual-range-track"></div>
            <div id="trim-fill" class="dual-range-fill"></div>
            <input id="trim-start" type="range" min="0" max="60" step="0.5" value="0" aria-label="Start time">
            <input id="trim-end" type="range" min="0" max="60" step="0.5" value="60" aria-label="End time">
          </div>
          <div class="trim-steppers">
            <div class="trim-stepper-group">
              <span>Start</span>
              <button type="button" class="step-btn" data-trim-step="start" data-delta="-0.5" aria-label="Decrease start">−</button>
              <button type="button" class="step-btn" data-trim-step="start" data-delta="0.5" aria-label="Increase start">+</button>
            </div>
            <div class="trim-stepper-group">
              <span>End</span>
              <button type="button" class="step-btn" data-trim-step="end" data-delta="-0.5" aria-label="Decrease end">−</button>
              <button type="button" class="step-btn" data-trim-step="end" data-delta="0.5" aria-label="Increase end">+</button>
            </div>
          </div>
        </div>
        <p id="status" class="status-text">Ready. Click "Start" and select this tab.</p>
      </div>
    </div>

    <video id="capture-video" autoplay playsinline muted></video>
  `;

  return {
    urlInput: container.querySelector("#yt-url-input"),
    loadVideoBtn: container.querySelector("#load-video-btn"),
    historySelect: container.querySelector("#yt-history"),
    localVideoBtn: container.querySelector("#local-video-btn"),
    localVideoInput: container.querySelector("#local-video-input"),
    localPlayer: container.querySelector("#local-player"),
    startBtn: container.querySelector("#start-btn"),
    pauseBtn: container.querySelector("#pause-btn"),
    stopBtn: container.querySelector("#stop-btn"),
    saveBtn: container.querySelector("#save-btn"),
    trimSection: container.querySelector("#trim-section"),
    trimStart: container.querySelector("#trim-start"),
    trimEnd: container.querySelector("#trim-end"),
    trimFill: container.querySelector("#trim-fill"),
    trimLabel: container.querySelector("#trim-label"),
    trimLoop: container.querySelector("#trim-loop"),
    trimStepBtns: [...container.querySelectorAll("[data-trim-step]")],
    speedControl: container.querySelector("#speed-control"),
    playbackSpeed: container.querySelector("#playback-speed"),
    statusEl: container.querySelector("#status"),
    videoPanel: container.querySelector("#video-panel"),
    videoContainer: container.querySelector("#video-container"),
    ytPlayer: container.querySelector("#yt-player"),
    captureVideo: container.querySelector("#capture-video")
  };
}

export function mountPose2DView(container) {
  container.innerHTML = `
    <div class="panel-card column-card">
      <div>
        <div class="section-header">
          <h2>Live 2D Pose (click joints to toggle tracking)</h2>
        </div>
        <div id="canvas-container" class="canvas-container">
          <canvas id="pose-canvas"></canvas>
        </div>
      </div>

      <div class="card-section">
        <div class="section-header">
          <h2>Overlay Options</h2>
        </div>
        <div class="pose-options">
          <div class="option-row">
            <label class="toggle-label">
              <input id="trails-toggle" type="checkbox" checked>
              Trails
            </label>

            <div id="trail-groups" class="angle-groups">
              <label class="toggle-label">
                <input type="checkbox" data-trail-pair="shoulders" checked>
                Shoulders
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-trail-pair="elbows" checked>
                Elbows
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-trail-pair="wrists" checked>
                Wrists
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-trail-pair="hips" checked>
                Hips
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-trail-pair="knees" checked>
                Knees
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-trail-pair="ankles" checked>
                Ankles
              </label>
            </div>
          </div>

          <div class="option-row">
            <label class="toggle-label">
              <input id="angles-toggle" type="checkbox" checked>
              Angles
            </label>

            <div id="angle-groups" class="angle-groups">
              <label class="toggle-label">
                <input type="checkbox" data-angle-group="elbows" checked>
                Elbows
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-angle-group="shoulders" checked>
                Shoulders
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-angle-group="hips" checked>
                Hips
              </label>
              <label class="toggle-label">
                <input type="checkbox" data-angle-group="knees" checked>
                Knees
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  return {
    canvasContainer: container.querySelector("#canvas-container"),
    canvas: container.querySelector("#pose-canvas"),
    trailsToggle: container.querySelector("#trails-toggle"),
    trailGroupsEl: container.querySelector("#trail-groups"),
    trailPairInputs: [...container.querySelectorAll("[data-trail-pair]")],
    anglesToggle: container.querySelector("#angles-toggle"),
    angleGroupsEl: container.querySelector("#angle-groups"),
    angleGroupInputs: [...container.querySelectorAll("[data-angle-group]")]
  };
}

export function mountPose3DView(container) {
  container.innerHTML = `
    <div class="panel-card column-card">
      <div class="viewers-grid">
        <div class="viewer-pane">
          <div class="section-header">
            <h2>3D Skeleton (Canvas 2D)</h2>
            <div class="section-actions">
              <button id="reset-canvas-3d-btn" type="button">Reset View</button>
            </div>
          </div>
          <div class="viewer-box">
            <canvas id="pose-3d-canvas"></canvas>
          </div>
        </div>

        <div class="viewer-pane">
          <div class="section-header">
            <h2>3D Skeleton (Three.js)</h2>
            <div class="section-actions">
              <button id="reset-three-3d-btn" type="button">Reset View</button>
            </div>
          </div>
          <div id="pose-3d-three" class="viewer-box"></div>
        </div>
      </div>
    </div>
  `;

  return {
    canvas3D: container.querySelector("#pose-3d-canvas"),
    three3D: container.querySelector("#pose-3d-three"),
    resetCanvas3DBtn: container.querySelector("#reset-canvas-3d-btn"),
    resetThree3DBtn: container.querySelector("#reset-three-3d-btn")
  };
}
