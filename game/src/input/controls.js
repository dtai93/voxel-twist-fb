// Player input: pointer lock on the canvas, mouse look accumulated as deltas the simulation applies
// to yaw and pitch, WASD/sprint/jump held state, left and right mouse for mine and place, digits and
// the wheel for the hotbar, T and Q for the lens, E to interact, F for the proof load, R to restart.
// No three.js and no world access: the loop pulls input and hands it to the simulation.

const MOUSE_SENSITIVITY = 0.0023;
const LOOK_LIMIT = Math.PI / 2 - 0.02;

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

/**
 * Wire the DOM listeners once and return the state the loop reads. `onSlot` fires when a hotbar
 * index is chosen with a digit, `onSlotStep` for the wheel, `onToggleLens` for T, `onInteract` for E
 * and `onProofLoad` for F.
 */
export function createControls(canvas, {
  onSlot = () => {},
  onSlotStep = () => {},
  onLockChange = () => {},
  onToggleLens = () => {},
  onInteract = () => {},
  onProofLoad = () => {},
  onLockRefused = () => {},
} = {}) {
  const held = new Set();
  const lookDelta = { x: 0, y: 0 };
  const mouse = { mine: false, place: false };
  let pendingSlot = -1;
  let restartRequested = false;
  let locked = false;
  let lockFailed = false;

  function setLocked(next) {
    locked = next;
    if (!locked) {
      mouse.mine = false;
      mouse.place = false;
    }
    onLockChange(locked);
  }

  function onKeyDown(event) {
    if (event.repeat) {
      if (MOVE_KEYS.has(event.code)) event.preventDefault();
      return;
    }
    held.add(event.code);
    if (MOVE_KEYS.has(event.code)) event.preventDefault();
    if (event.code === 'KeyR') restartRequested = true;
    if (event.code === 'KeyT') onToggleLens();
    if (event.code === 'KeyE') onInteract();
    if (event.code === 'KeyF') onProofLoad();
    if (event.code.startsWith('Digit')) {
      const index = Number.parseInt(event.code.slice(5), 10) - 1;
      if (index >= 0 && index < 9) {
        pendingSlot = index;
        onSlot(index);
      }
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onMouseMove(event) {
    if (!locked) return;
    lookDelta.x += event.movementX || 0;
    lookDelta.y += event.movementY || 0;
  }

  function onMouseDown(event) {
    if (!locked) return;
    if (event.button === 0) mouse.mine = true;
    if (event.button === 2) mouse.place = true;
  }

  function onMouseUp(event) {
    if (event.button === 0) mouse.mine = false;
    if (event.button === 2) mouse.place = false;
  }

  function onWheel(event) {
    if (!locked) return;
    event.preventDefault();
    onSlotStep(event.deltaY > 0 ? 1 : -1);
  }

  function onPointerLockChange() {
    setLocked(document.pointerLockElement === canvas);
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function releaseAll() {
    held.clear();
    mouse.mine = false;
    mouse.place = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);

  /** Ask for pointer lock; browsers only honour this from a user gesture such as a click. */
  function requestLock() {
    if (locked) return;
    if (typeof canvas.requestPointerLock !== 'function') {
      lockFailed = true;
      onLockRefused();
      return;
    }
    try {
      const result = canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          lockFailed = true;
          onLockRefused();
        });
      }
    } catch {
      lockFailed = true;
      onLockRefused();
    }
  }

  /** Was pointer lock refused this session (a browser policy, not a crash)? */
  function wasLockRefused() {
    return lockFailed;
  }

  function isDown(...codes) {
    return codes.some((code) => held.has(code));
  }

  /** Walking and jumping state for one simulation step. */
  function readMovement() {
    return {
      forward: (isDown('KeyW', 'ArrowUp') ? 1 : 0) - (isDown('KeyS', 'ArrowDown') ? 1 : 0),
      strafe: (isDown('KeyD', 'ArrowRight') ? 1 : 0) - (isDown('KeyA', 'ArrowLeft') ? 1 : 0),
      jump: isDown('Space'),
      sprint: isDown('ShiftLeft', 'ShiftRight'),
    };
  }

  /** Holding Q peeks at the lens without pinning it. */
  function isPeeking() {
    return held.has('KeyQ');
  }

  /** Mouse-look pixels since the last call; clears them. */
  function takeLook() {
    const delta = { x: lookDelta.x, y: lookDelta.y };
    lookDelta.x = 0;
    lookDelta.y = 0;
    return delta;
  }

  /** Apply a look delta to a yaw/pitch pair, clamped so the view never flips. */
  function applyLook(yaw, pitch, delta) {
    return {
      yaw: yaw - delta.x * MOUSE_SENSITIVITY,
      pitch: Math.max(-LOOK_LIMIT, Math.min(LOOK_LIMIT, pitch - delta.y * MOUSE_SENSITIVITY)),
    };
  }

  function takeSlot() {
    const slot = pendingSlot;
    pendingSlot = -1;
    return slot;
  }

  /** R: a restart request, consumed once by the loop. Works from any screen. */
  function takeRestart() {
    const requested = restartRequested;
    restartRequested = false;
    return requested;
  }

  return {
    mouse,
    readMovement,
    takeLook,
    applyLook,
    takeSlot,
    takeRestart,
    wasLockRefused,
    isPeeking,
    requestLock,
    isLocked: () => locked,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    },
  };
}
