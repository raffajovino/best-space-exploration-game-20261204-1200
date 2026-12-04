// Keyboard and pointer input. Held keys give a steering state every frame; one-shot presses
// (confirm, pause, scan, restart) are queued as bit flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice. A mouse click is reported
// once, with both its screen position and its position in the world, so the loop can decide
// whether it meant a waypoint, a scan or a mine.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;
export const ACTION_RESTART = 8;

const THRUST_KEYS = new Set(['KeyW', 'ArrowUp']);
const BRAKE_KEYS = new Set(['KeyS', 'ArrowDown']);
const TURN_LEFT_KEYS = new Set(['KeyA', 'ArrowLeft']);
const TURN_RIGHT_KEYS = new Set(['KeyD', 'ArrowRight']);
const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const SCAN_KEYS = new Set(['KeyE']);
const RESTART_KEYS = new Set(['KeyR']);

export function createInput(canvas, screenToWorld) {
  let thrust = false;
  let brake = false;
  let turnLeft = false;
  let turnRight = false;
  let actions = 0;
  let click = null;
  let mouse = { x: 0, y: 0 };

  window.addEventListener('keydown', (event) => {
    if (THRUST_KEYS.has(event.code)) thrust = true;
    else if (BRAKE_KEYS.has(event.code)) brake = true;
    else if (TURN_LEFT_KEYS.has(event.code)) turnLeft = true;
    else if (TURN_RIGHT_KEYS.has(event.code)) turnRight = true;
    else if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (SCAN_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (RESTART_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (THRUST_KEYS.has(event.code)) thrust = false;
    else if (BRAKE_KEYS.has(event.code)) brake = false;
    else if (TURN_LEFT_KEYS.has(event.code)) turnLeft = false;
    else if (TURN_RIGHT_KEYS.has(event.code)) turnRight = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    thrust = false;
    brake = false;
    turnLeft = false;
    turnRight = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    mouse = { x, y };
    click = { x, y, world: screenToWorld(x, y) };
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The held steering state: thrust, brake and turn (-1, 0, 1) for this frame. */
    steering() {
      return { thrust, brake, turn: (turnRight ? 1 : 0) - (turnLeft ? 1 : 0) };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click since the last call, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** The mouse position in screen pixels, for hover hints. */
    mousePosition() {
      return mouse;
    },
    /** True while the player is holding any manual steering key. */
    hasManualInput() {
      return thrust || brake || turnLeft || turnRight;
    },
  };
}
