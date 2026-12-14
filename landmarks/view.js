export function mountLandmarksTab(container) {
  container.innerHTML = `
    <div class="panel-card">
      <div class="section-header">
        <h2>Tracked Landmarks</h2>
        <div class="section-actions">
          <button id="select-key-btn" type="button">Key Joints</button>
          <button id="select-all-btn" type="button">All 33</button>
          <button id="clear-sel-btn" type="button">Clear</button>
        </div>
      </div>

      <div id="landmark-picker" class="landmark-picker"></div>

      <div class="table-wrap">
        <table class="metrics-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Landmark</th>
              <th>X</th>
              <th>Y</th>
              <th>Z</th>
              <th>Mag</th>
              <th>Visibility</th>
              <th>Speed (/s)</th>
            </tr>
          </thead>
          <tbody id="metrics-body">
            <tr>
              <td colspan="8" class="metrics-empty">Start pose analysis to see live landmark metrics.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="chart-section">
        <div class="section-header">
          <h2>Time-Series Chart</h2>
          <div class="chart-controls section-actions">
            <select id="chart-metric" aria-label="Chart metric">
              <option value="magnitude" selected>Magnitude (|X,Y,Z|)</option>
              <option value="y">Y (Vertical)</option>
              <option value="x">X (Horizontal)</option>
              <option value="z">Z (Depth)</option>
              <option value="speed">Speed (/s)</option>
            </select>
            <button id="clear-chart-btn" type="button">Clear Chart</button>
          </div>
        </div>
        <canvas id="landmark-chart"></canvas>
      </div>
    </div>
  `;

  return {
    landmarkPicker: container.querySelector("#landmark-picker"),
    metricsBody: container.querySelector("#metrics-body"),
    selectKeyBtn: container.querySelector("#select-key-btn"),
    selectAllBtn: container.querySelector("#select-all-btn"),
    clearSelBtn: container.querySelector("#clear-sel-btn"),
    chartCanvas: container.querySelector("#landmark-chart"),
    chartMetric: container.querySelector("#chart-metric"),
    clearChartBtn: container.querySelector("#clear-chart-btn")
  };
}

export function mountTrajectoryPadTab(container) {
  container.innerHTML = `
    <div class="panel-card">
      <div class="section-header">
        <h2>2D Trajectory Pad</h2>
        <div class="section-actions">
          <button id="clear-pad-btn" type="button">Clear Pad</button>
        </div>
      </div>
      <div class="viewer-box pad-box">
        <canvas id="trajectory-pad"></canvas>
      </div>
    </div>
  `;

  return {
    trajectoryPad: container.querySelector("#trajectory-pad"),
    clearPadBtn: container.querySelector("#clear-pad-btn")
  };
}
