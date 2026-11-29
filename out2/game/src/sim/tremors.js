// The valley answers back.
//
// Tremors run on simulation time alone: the first at about fifty seconds, then with shrinking gaps,
// so a build that was safe early becomes a gamble later. While one runs, every support decay in the
// load rule is multiplied by the peak scale and weak spans shed pieces. A warning counts down
// first. No randomness and no browser clock, so a replay shakes the same way.

export const TREMOR_PEAK_SCALE = 2.2;
export const TREMOR_DURATION = 6;
export const TREMOR_WARNING = 8;

/**
 * Create the tremor clock. `update(dt)` advances it and returns the HUD snapshot, including the
 * one-frame `started` / `ended` flags the game uses to re-solve stability exactly when the scale
 * changes.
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
  // Every heartstone delivered to the beacon raises the pressure: a higher peak multiplier and a
  // shorter quiet between quakes. A fresh run starts at zero.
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
    // The flags are cleared only after they are reported, so a forced or calmed tremor is never lost.
    started = false;
    ended = false;
    return snapshot;
  }

  /** What the banner and the effects read right now. */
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
      // What the HUD bar fills with: quake remaining while shaking, countdown otherwise.
      seconds: active ? Math.ceil(untilEnd) : Math.ceil(untilStart),
      progress: active
        ? Math.max(0, Math.min(1, untilEnd / duration))
        : Math.max(0, Math.min(1, 1 - untilStart / 60)),
      started,
      ended,
    };
  }

  /** Set the delivery pressure (0..5): stronger peaks, less quiet. */
  function setPressure(level) {
    pressure = Math.max(0, Math.min(5, Math.trunc(level) || 0));
    return state();
  }

  /** Start a tremor right now: the collapse shot and the tests use this. */
  function force() {
    if (!active) begin();
    else ended = false;
    return state();
  }

  /** End the current tremor early (tests and shot staging). */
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

/** Banner wording: "Tremor in 7s", "TREMOR — hold on", "Next tremor in 31s". */
export function tremorBanner(state) {
  const seconds = state.seconds ?? Math.ceil(state.untilStart);
  const progress = state.progress ?? 0;
  if (state.active) return { text: 'TREMOR — hold on', tone: 'active', seconds, progress };
  if (state.warning) return { text: `Tremor in ${Math.max(1, seconds)}s`, tone: 'warning', seconds, progress };
  return { text: `Next tremor in ${seconds}s`, tone: 'calm', seconds, progress };
}
