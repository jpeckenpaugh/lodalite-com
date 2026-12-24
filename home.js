(() => {
  const button = document.getElementById("fullscreen-btn");
  if (!button) return;

  const root = document.documentElement;

  const sync = () => {
    const active = Boolean(document.fullscreenElement);
    const label = active ? "Exit fullscreen" : "Enter fullscreen";
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  };

  button.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else if (root.requestFullscreen) {
        await root.requestFullscreen();
      }
    } catch {
      // Fullscreen can be blocked by browser policy; leave the lobby usable.
    }
  });

  document.addEventListener("fullscreenchange", sync);
  sync();
})();
