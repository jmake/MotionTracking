import { CONFIG, getLandmarkColor } from "../core/config.js";

export function renderLandmarkPicker(container, selectedSet, onToggle) {
  container.innerHTML = "";
  CONFIG.landmarkNames.forEach((name, idx) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `landmark-chip${selectedSet.has(idx) ? " active" : ""}`;
    chip.textContent = `${idx}: ${name}`;
    chip.addEventListener("click", () => onToggle(idx));
    container.appendChild(chip);
  });
}

export function renderMetricsTable(tbody, landmarks, selectedSet, speeds) {
  if (selectedSet.size === 0) {
    tbody.innerHTML =
      '<tr><td colspan="8" class="metrics-empty">No landmarks selected.</td></tr>';
    return;
  }

  const rows = [...selectedSet]
    .sort((a, b) => a - b)
    .map((idx) => {
      const lm = landmarks[idx];
      const mag = Math.hypot(lm.x, lm.y, lm.z);
      const speed = speeds.get(idx) ?? 0;
      const visPct = `${((lm.visibility ?? 0) * 100).toFixed(0)}%`;
      const color = getLandmarkColor(idx);
      return `<tr>
        <td><span class="color-dot" style="background-color:${color}"></span>${idx}</td>
        <td>${CONFIG.landmarkNames[idx]}</td>
        <td>${lm.x.toFixed(3)}</td>
        <td>${lm.y.toFixed(3)}</td>
        <td>${lm.z.toFixed(3)}</td>
        <td>${mag.toFixed(3)}</td>
        <td>${visPct}</td>
        <td>${speed.toFixed(2)}</td>
      </tr>`;
    });

  tbody.innerHTML = rows.join("");
}
