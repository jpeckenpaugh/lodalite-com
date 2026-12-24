// Shell-facing input buffer for Retro Arcade.
// The console shell owns the held bitmask (controller + local keyboard) and
// calls setHeld()/clear(). Each fixed update consumes one InputFrame snapshot.
// Short taps that go down and up between fixed updates are preserved by the
// pressed/released latches until the next consume.
import { BUTTON_BITS, BUTTON_MASK } from "../../shared/protocol.js";

const { UP, DOWN, LEFT, RIGHT } = BUTTON_BITS;

function createInputFrame(held, pressed, released) {
  const active = held | pressed;
  return Object.freeze({
    held,
    pressed,
    released,
    active,
    down(bit) {
      return (held & bit) !== 0;
    },
    hit(bit) {
      return (pressed & bit) !== 0;
    },
    axisX() {
      const left = (active & LEFT) !== 0;
      const right = (active & RIGHT) !== 0;
      if (left === right) return 0;
      return left ? -1 : 1;
    },
    axisY() {
      const up = (active & UP) !== 0;
      const down = (active & DOWN) !== 0;
      if (up === down) return 0;
      return up ? -1 : 1;
    },
  });
}

export function createArcadeInput() {
  let held = 0;
  let pressed = 0;
  let released = 0;

  function setHeld(mask) {
    const next = Number.isFinite(mask) ? (mask | 0) & BUTTON_MASK : 0;
    const previous = held;
    pressed |= next & ~previous;
    released |= previous & ~next;
    held = next;
  }

  function clear() {
    held = 0;
    pressed = 0;
    released = 0;
  }

  function clearLatches() {
    pressed = 0;
    released = 0;
  }

  function snapshot() {
    const frame = createInputFrame(held, pressed, released);
    pressed = 0;
    released = 0;
    return frame;
  }

  return {
    setHeld,
    clear,
    clearLatches,
    snapshot,
    // Alias kept for callers that prefer step() naming.
    step: snapshot,
    getHeld: () => held,
    getPressed: () => pressed,
    getReleased: () => released,
    peek: () => createInputFrame(held, pressed, released),
  };
}
