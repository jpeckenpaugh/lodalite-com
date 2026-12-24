// Best-effort WebAudio square blips for Retro Arcade. Any missing audio
// support, suspended context, or browser autoplay block is ignored silently.

let audioContext = null;
let masterGain = null;

function getAudioContext() {
  if (audioContext) return audioContext;
  try {
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctor !== "function") return null;
    audioContext = new Ctor();
    masterGain = audioContext.createGain();
    masterGain.gain.value = 1;
    masterGain.connect(audioContext.destination);
    return audioContext;
  } catch {
    audioContext = null;
    masterGain = null;
    return null;
  }
}

// Call from a local pointer/key gesture to unlock WebAudio on browsers that
// require a user gesture. Safe to call repeatedly.
export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      const result = ctx.resume();
      if (result && typeof result.catch === "function") result.catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export function beep(freq = 440, duration = 0.06, opts = {}) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      // Try to resume; if still suspended, skip scheduling so no errors surface.
      try {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
      } catch {
        return false;
      }
    }
    const now = ctx.currentTime;
    const dur = Math.max(0.01, Number(duration) || 0.06);
    const startFreq = Math.max(1, Number(freq) || 440);
    const endFreq = Number.isFinite(Number(opts.slide)) ? Math.max(1, Number(opts.slide)) : null;
    const peak = Math.max(0, Math.min(0.5, Number(opts.gain ?? opts.volume ?? 0.035)));
    if (peak === 0) return false;

    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = opts.type || "square";
    oscillator.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== null) {
      oscillator.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    oscillator.connect(gain);
    gain.connect(masterGain || ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + dur + 0.02);
    oscillator.onended = () => {
      try {
        oscillator.disconnect();
        gain.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
    };
    return true;
  } catch {
    return false;
  }
}
