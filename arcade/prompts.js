// Control prompt strip helpers shared by the library and game stage.
// Prompt labels always come from shared/arcade-games.js / shared/games.js.

const ACTION_ORDER = ["A", "B", "X", "Y", "START", "SELECT"];

export function profilePrompts(profile) {
  if (!profile || typeof profile !== "object") return [];
  const buttons = Array.isArray(profile.buttons) ? profile.buttons : [];
  const labels = profile.labels && typeof profile.labels === "object" ? profile.labels : {};
  const hasDpad = ["UP", "DOWN", "LEFT", "RIGHT"].some((name) => buttons.includes(name));
  const prompts = [];
  if (hasDpad) {
    prompts.push({
      key: "D-PAD",
      label: labels.DPAD || labels["D-PAD"] || (profile.id === "arcade-library" ? "Select" : "Move"),
    });
  }
  for (const button of ACTION_ORDER) {
    if (!buttons.includes(button)) continue;
    prompts.push({
      key: button,
      label: labels[button] || button,
    });
  }
  return prompts;
}

export function renderPromptStrip(container, profile) {
  if (!container) return;
  const prompts = profilePrompts(profile);
  container.innerHTML = "";
  for (const prompt of prompts) {
    const chip = document.createElement("span");
    chip.className = "prompt-chip";
    const key = document.createElement("kbd");
    key.className = "prompt-key";
    key.textContent = prompt.key;
    const label = document.createElement("span");
    label.className = "prompt-label";
    label.textContent = prompt.label;
    chip.append(key, label);
    container.appendChild(chip);
  }
  if (profile?.hint) {
    container.setAttribute("aria-label", `${profile.hint}`);
  }
}
