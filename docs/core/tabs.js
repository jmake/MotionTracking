export function createTabController(buttons, panels, { onChange } = {}) {
  let activeId = buttons[0]?.dataset.tab ?? null;

  function activate(tabId) {
    const targetBtn = buttons.find((btn) => btn.dataset.tab === tabId);
    if (!targetBtn || targetBtn.disabled) return;

    activeId = tabId;
    buttons.forEach((btn) => {
      const isActive = btn.dataset.tab === tabId;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    panels.forEach((panel) => {
      panel.classList.toggle("active", panel.dataset.tabPanel === tabId);
    });

    onChange?.(tabId);
  }

  function setLocked(locked, tabIds) {
    const idSet = new Set(tabIds);
    buttons.forEach((btn) => {
      if (idSet.has(btn.dataset.tab)) {
        btn.disabled = locked;
      }
    });
    if (locked && idSet.has(activeId)) {
      const firstEnabled = buttons.find((btn) => !btn.disabled);
      if (firstEnabled) activate(firstEnabled.dataset.tab);
    }
  }

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => activate(btn.dataset.tab));
  });

  if (activeId) activate(activeId);

  return {
    activate,
    setLocked,
    getActive: () => activeId
  };
}
