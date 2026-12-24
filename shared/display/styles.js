// Shared DOM styling for the display-side overlays (pairing, restart confirm,
// connection pill, toast, and fullscreen affordance). The game canvas itself
// stays untouched.
const STYLE_ID = "lodalite-display-styles";

const CSS = `
.lodalite-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.55);
  color: #111;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.lodalite-overlay[hidden] { display: none !important; }

.lodalite-card {
  box-sizing: border-box;
  width: min(660px, 100%);
  max-height: calc(100vh - 40px);
  max-height: calc(100dvh - 40px);
  overflow: auto;
  padding: clamp(16px, 3vw, 28px);
  border: 3px solid #000;
  border-radius: 14px;
  background: #fff;
  color: #000;
  box-shadow: 8px 8px 0 rgba(0, 0, 0, 0.35);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.lodalite-title {
  margin: 0 0 14px;
  font-size: clamp(20px, 3vw, 28px);
  font-weight: 800;
  text-align: center;
  letter-spacing: 0.04em;
}

.lodalite-pairing-grid {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(14px, 3vw, 28px);
  flex-wrap: wrap;
}

.lodalite-qr {
  box-sizing: border-box;
  flex: 0 0 auto;
  width: clamp(170px, 24vh, 240px);
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  border: 2px solid #000;
  background: #fff;
}
.lodalite-qr svg { display: block; width: 100%; height: 100%; }
.lodalite-qr-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 10px;
  box-sizing: border-box;
  color: #666;
  font-size: 14px;
  font-weight: 700;
  text-align: center;
  letter-spacing: 0.08em;
}
.lodalite-qr-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #167a3c;
  font-size: clamp(72px, 16vh, 140px);
  line-height: 1;
  font-weight: 800;
}

.lodalite-pairing-info {
  flex: 1 1 250px;
  min-width: min(260px, 100%);
  text-align: center;
}

.lodalite-status {
  margin-bottom: 8px;
  font-size: clamp(16px, 2.2vw, 20px);
  font-weight: 800;
  line-height: 1.25;
}
.lodalite-status[data-kind="connected"] { color: #167a3c; }
.lodalite-status[data-kind="reconnected"] { color: #a45a00; }
.lodalite-status[data-kind="expired"],
.lodalite-status[data-kind="error"],
.lodalite-status[data-kind="disconnected"] { color: #b00020; }

.lodalite-code {
  margin: 6px 0 10px;
  font-size: clamp(34px, 6vw, 52px);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 0.16em;
  user-select: all;
}

.lodalite-url {
  padding: 6px 8px;
  border: 1px solid #ccc;
  border-radius: 6px;
  background: #f2f2f2;
  font-size: 12px;
  line-height: 1.45;
  word-break: break-all;
  user-select: all;
}

.lodalite-hint {
  margin-top: 10px;
  color: #444;
  font-size: 12px;
  line-height: 1.45;
}

.lodalite-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 18px;
}

.lodalite-btn {
  min-height: 44px;
  padding: 10px 18px;
  border: 2px solid #000;
  border-radius: 999px;
  background: #fff;
  color: #000;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.lodalite-btn:hover:not(:disabled),
.lodalite-btn:focus-visible {
  background: #000;
  color: #fff;
  outline: 3px solid #3b82f6;
  outline-offset: 2px;
}
.lodalite-btn[hidden] { display: none !important; }
.lodalite-btn-primary {
  background: #000;
  color: #fff;
}
.lodalite-btn-primary:hover:not(:disabled) { background: #222; }

.lodalite-hud {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 54px);
  left: max(10px, env(safe-area-inset-left));
  z-index: 2147482000;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  max-width: calc(100vw - 20px);
  pointer-events: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.lodalite-hud.lodalite-hud-narrow {
  flex-wrap: wrap;
}

.lodalite-pill {
  display: inline-flex;
  flex: 0 1 auto;
  min-width: 0;
  align-items: center;
  gap: 8px;
  max-width: min(360px, calc(100vw - 100px));
  padding: 6px 10px;
  border: 1.5px solid #111;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: #111;
  font: 12px/1.25 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  pointer-events: none;
  cursor: default;
}
.lodalite-pill[hidden] { display: none !important; }
.lodalite-pill.clickable {
  pointer-events: auto;
  cursor: pointer;
}
.lodalite-pill.clickable:hover,
.lodalite-pill.clickable:focus-visible {
  background: #111;
  color: #fff;
  outline: 2px solid #3b82f6;
  outline-offset: 2px;
}
.lodalite-pill-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lodalite-pill-dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #888;
}
.lodalite-pill[data-state="connected"] .lodalite-pill-dot { background: #22c55e; }
.lodalite-pill[data-state="reconnected"] .lodalite-pill-dot { background: #f59e0b; }
.lodalite-pill[data-state="disconnected"] .lodalite-pill-dot,
.lodalite-pill[data-state="silent"] .lodalite-pill-dot { background: #ef4444; }

.lodalite-home-link,
.lodalite-fullscreen-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-height: 34px;
  padding: 5px 10px;
  border: 1.5px solid #111;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.9);
  color: #111;
  font: 12px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  cursor: pointer;
  touch-action: manipulation;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  white-space: nowrap;
}
.lodalite-home-link {
  text-decoration: none;
  font-weight: 700;
  flex: 0 0 auto;
}
.lodalite-fullscreen-btn { flex: 0 0 auto; }
.lodalite-home-link:hover,
.lodalite-home-link:focus-visible,
.lodalite-fullscreen-btn:hover,
.lodalite-fullscreen-btn:focus-visible {
  background: #111;
  color: #fff;
  outline: 2px solid #3b82f6;
  outline-offset: 2px;
}

@media (max-width: 480px) {
  .lodalite-home-link,
  .lodalite-fullscreen-btn {
    padding: 5px 8px;
    font-size: 11px;
  }
}

.lodalite-toast {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 54px);
  left: 50%;
  z-index: 2147483001;
  max-width: calc(100vw - 32px);
  padding: 8px 16px;
  border-radius: 999px;
  background: #111;
  color: #fff;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  font: 13px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  text-align: center;
  transform: translateX(-50%);
  opacity: 0;
  transition: opacity 0.18s ease;
  pointer-events: none;
}
.lodalite-toast.visible { opacity: 1; }
.lodalite-toast[hidden] { display: none !important; }

.lodalite-restart-card {
  width: min(420px, 100%);
  text-align: center;
}
.lodalite-restart-title {
  margin: 4px 0 10px;
  font-size: clamp(22px, 4vw, 30px);
  font-weight: 800;
}
.lodalite-restart-copy {
  margin: 0 0 6px;
  color: #444;
  font-size: 13px;
  line-height: 1.45;
}
`;

export function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
