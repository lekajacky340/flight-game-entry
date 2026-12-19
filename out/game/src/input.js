// Keyboard and pointer input. Held keys steer and pitch; throttle keys
// nudge the throttle; one-shot presses (start, pause, flaps, mute) are
// queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. The pointer steers too:
// holding the mouse (or a finger) banks toward its horizontal position and
// pitches toward its vertical one.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_FLAPS = 4;
export const ACTION_MUTE = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CLIMB = new Set(['ArrowUp', 'KeyW']);
const DESCEND = new Set(['ArrowDown', 'KeyS']);
const THROTTLE_UP = new Set(['Equal', 'NumpadAdd']);
const THROTTLE_DOWN = new Set(['Minus', 'NumpadSubtract']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const FLAPS = new Set(['KeyF']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let left = false;
  let right = false;
  let climb = false;
  let descend = false;
  let throttleUp = false;
  let throttleDown = false;
  let pointerSteer = null;
  let pointerClimb = null;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CLIMB.has(event.code)) climb = true;
    else if (DESCEND.has(event.code)) descend = true;
    else if (THROTTLE_UP.has(event.code)) throttleUp = true;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (FLAPS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_FLAPS;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (CLIMB.has(event.code)) climb = false;
    else if (DESCEND.has(event.code)) descend = false;
    else if (THROTTLE_UP.has(event.code)) throttleUp = false;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    climb = false;
    descend = false;
    throttleUp = false;
    throttleDown = false;
    pointerSteer = null;
    pointerClimb = null;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    pointerSteer = (event.clientX / window.innerWidth) * 2 - 1;
    pointerClimb = -((event.clientY / window.innerHeight) * 2 - 1);
  });
  target.addEventListener('pointermove', (event) => {
    if (pointerSteer === null) return;
    pointerSteer = (event.clientX / window.innerWidth) * 2 - 1;
    pointerClimb = -((event.clientY / window.innerHeight) * 2 - 1);
  });
  target.addEventListener('pointerup', () => {
    pointerSteer = null;
    pointerClimb = null;
  });

  return {
    /** The steering and pitch for this frame, keys winning over pointer. */
    controls() {
      const steer = left || right
        ? (right ? 1 : 0) - (left ? 1 : 0)
        : pointerSteer === null ? 0 : Math.max(-1, Math.min(1, pointerSteer * 1.6));
      const climbValue = climb || descend
        ? (climb ? 1 : 0) - (descend ? 1 : 0)
        : pointerClimb === null ? 0 : Math.max(-1, Math.min(1, pointerClimb * 1.6));
      return { steer, climb: climbValue, throttleUp, throttleDown, flaps: false };
    },
    /** One-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
