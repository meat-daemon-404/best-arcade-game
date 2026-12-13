// Void Harvest — keyboard + mouse input, read once per frame.
// Keys: WASD or arrows to move, Shift to dash, Space to fire (and to confirm),
// P or Esc to pause, M to mute, R to restart. The mouse aims the cannon and
// a held click fires. One-shot actions are edges: the loop consumes them once,
// so holding a key never re-triggers a confirm or a pause.

export const ACTION_CONFIRM = 1 << 0;
export const ACTION_PAUSE = 1 << 1;
export const ACTION_RESTART = 1 << 2;
export const ACTION_MUTE = 1 << 3;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/** `toField` converts a client (page) point into field coordinates. */
export function createInput(canvas, toField) {
  const held = new Set();
  let actions = 0;
  let dashEdge = false;
  let mouseX = 640;
  let mouseY = 360;
  let mouseHeld = false;

  function aimFromEvent(event) {
    const point = toField(event.clientX, event.clientY);
    mouseX = point.x;
    mouseY = point.y;
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    if (MOVE_KEYS[event.code]) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      dashEdge = true;
      return;
    }
    if (event.code === 'Space' || event.code === 'Enter') {
      if (event.code === 'Space') held.add(event.code);
      actions |= ACTION_CONFIRM;
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') {
      actions |= ACTION_PAUSE;
      return;
    }
    if (event.code === 'KeyR') {
      actions |= ACTION_RESTART;
      return;
    }
    if (event.code === 'KeyM') {
      actions |= ACTION_MUTE;
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onMouseMove(event) {
    aimFromEvent(event);
  }

  function onMouseDown(event) {
    aimFromEvent(event);
    mouseHeld = true;
    actions |= ACTION_CONFIRM;
    event.preventDefault();
  }

  function onMouseUp() {
    mouseHeld = false;
  }

  function onBlur() {
    held.clear();
    mouseHeld = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', onBlur);
  // Keep the page from scrolling on arrows/space while the game has focus.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Normalised move direction for this frame, { x, y } in [-1, 1]. */
    direction() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const d = MOVE_KEYS[code];
        if (d) {
          x += d[0];
          y += d[1];
        }
      }
      const mag = Math.hypot(x, y);
      if (mag > 0.001) {
        x /= mag;
        y /= mag;
      }
      return { x, y };
    },
    /** Aim point in field coordinates. */
    aim() {
      return { x: mouseX, y: mouseY };
    },
    /** True while the trigger is held (mouse button or Space). */
    firing() {
      return mouseHeld || held.has('Space');
    },
    /** True once, on the frame Shift was pressed. Consumed by the caller. */
    takeDash() {
      const d = dashEdge;
      dashEdge = false;
      return d;
    },
    /** One-shot actions pressed since the last read; reading clears them. */
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
  };
}
