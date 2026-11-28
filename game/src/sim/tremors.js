// The valley answers back. Tremors are scheduled purely from simulation time: the first arrives
// after about fifty seconds, then the gaps shrink as the run goes on, so a build that was safe early
// becomes a gamble. While a tremor is on, every support decay in the load rule is multiplied by
// `peakScale`, which makes weak spans shed pieces; a warning counts down before each one. No
// randomness, no browser clock: the same run always shakes on the same seconds.

export const TREMOR_PEAK_SCALE = 2.2;
export const TREMOR_DURATION = 6;
export const TREMOR_WARNING = 8;

/**
 * The tremor clock. `update(dt)` advances it and reports the state for the HUD, plus one-frame flags
 * `started` and `ended` so the game can re-solve stability exactly when the decay scale changes.
 */
export function createTremorSchedule({
  firstAt = 50,
  baseInterval = 50,
  intervalStep = 4,
  minInterval = 18,
  duration = TREMOR_DURATION,
  warning = TREMOR_WARNING,
  peakScale = TREMOR_PEAK_SCALE,
} = {}) {
  let elapsed = 0;
  let nextStart = firstAt;
  let endsAt = 0;
  let active = false;
  let index = 0;
  let started = false;
  let ended = false;
  // Every heartstone handed to the beacon makes the valley harder: the peak load multiplier climbs
  // and the quiet between tremors gets shorter. Fresh runs start at pressure 0.
  let pressure = 0;

  function begin() {
    active = true;
    started = true;
    endsAt = elapsed + duration;
    index += 1;
  }

  function finish() {
    active = false;
    ended = true;
    const quiet = Math.max(8, minInterval - pressure * 1.5);
    nextStart = elapsed + Math.max(quiet, baseInterval - intervalStep * index - pressure * 2);
  }

  function update(dt) {
    elapsed += dt;
    if (active && elapsed >= endsAt) finish();
    if (!active && elapsed >= nextStart) begin();
    const snapshot = state();
    // The one-frame flags survive until they have actually been reported, so a tremor forced or
    // calmed between steps is never lost.
    started = false;
    ended = false;
    return snapshot;
  }

  /** The current snapshot: what the HUD banner and the effects read each frame. */
  function state() {
    const untilStart = active ? 0 : Math.max(0, nextStart - elapsed);
    const untilEnd = active ? Math.max(0, endsAt - elapsed) : 0;
    return {
      active,
      index,
      elapsed,
      scale: active ? peakScale + pressure * 0.08 : 1,
      pressure,
      untilStart,
      untilEnd,
      warning: !active && untilStart <= warning,
      started,
      ended,
    };
  }

  /** Set how many heartstones the beacon has taken: stronger peak load, less quiet between tremors. */
  function setPressure(level) {
    pressure = Math.max(0, Math.min(5, Math.trunc(level) || 0));
    return state();
  }

  /** Start a tremor immediately: used by the collapse shot and the tests. */
  function force() {
    if (!active) begin();
    else ended = false;
    return state();
  }

  /** Stop the current tremor early (tests and staging). */
  function calm() {
    if (active) finish();
    return state();
  }

  return {
    update,
    state,
    force,
    calm,
    setPressure,
    get active() { return active; },
    get nextStart() { return nextStart; },
    get elapsed() { return elapsed; },
    get pressure() { return pressure; },
  };
}

/** A short, human countdown string for the banner: "TREMOR IN 7s", "TREMOR — hold on". */
export function tremorBanner(state) {
  if (state.active) return { text: 'TREMOR — hold on', tone: 'active' };
  if (state.warning) return { text: `Tremor in ${Math.max(1, Math.ceil(state.untilStart))}s`, tone: 'warning' };
  return { text: `Next tremor in ${Math.ceil(state.untilStart)}s`, tone: 'calm' };
}
