// The INDEX companion renders in an open shadow root whose host spans a large
// transparent block over the lower-right corner. Let taps on that empty space
// reach the game while keeping the companion's own controls clickable.
const STYLE_ID = "gp-companion-touch";

export function enableCompanionTouchPassthrough() {
  const watchedRoots = new WeakSet();
  const apply = () => {
    const host = document.getElementById("idx-agent");
    const root = host?.shadowRoot;
    if (!root) return;
    if (!root.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
        :host { pointer-events: none !important; }
        button, a, input, select, textarea, [role="button"], .mascot { pointer-events: auto !important; }
      `;
      root.appendChild(style);
    }
    if (!watchedRoots.has(root)) {
      watchedRoots.add(root);
      new MutationObserver(apply).observe(root, { childList: true });
    }
  };

  apply();
  new MutationObserver(apply).observe(document.body, { childList: true, subtree: true });
}
