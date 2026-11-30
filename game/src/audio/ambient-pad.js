// The valley's quiet bed: two detuned drones and a slow shimmer that rises when a tremor is close.
// Built lazily with the rest of the audio, faded in on the first click and out when the game is
// muted or paused. No samples, no network — a pair of oscillators, one filter and a slow LFO.

// F2 (the root), C3 (its fifth) and the calm/cold filter corners the tension sweeps between.
const ROOT_HZ = 87.31;
const FIFTH_HZ = 130.81;
const FILTER_CALM = 360;
const FILTER_HOT = 880;
const BED_BASE = 0.042;

/** Start a pad through `destination`; returns handles the engine can fade, tense and stop. */
export function createAmbientPad(context, destination) {
  const out = context.createGain();
  out.gain.setValueAtTime(0.0001, context.currentTime);
  out.connect(destination);

  const root = context.createOscillator();
  root.type = 'sine';
  root.frequency.setValueAtTime(ROOT_HZ, context.currentTime);

  const fifth = context.createOscillator();
  fifth.type = 'triangle';
  fifth.frequency.setValueAtTime(FIFTH_HZ, context.currentTime);

  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(420, context.currentTime);
  filter.Q.value = 0.6;

  const bed = context.createGain();
  bed.gain.value = 0.05;

  // A very slow wobble keeps the drone from sounding like a test tone.
  const wobble = context.createOscillator();
  wobble.type = 'sine';
  wobble.frequency.setValueAtTime(0.07, context.currentTime);
  const wobbleDepth = context.createGain();
  wobbleDepth.gain.value = 0.012;
  wobble.connect(wobbleDepth).connect(bed.gain);

  root.connect(filter);
  fifth.connect(filter);
  filter.connect(bed).connect(out);
  for (const oscillator of [root, fifth, wobble]) oscillator.start();

  let running = false;
  let tension = 0;
  let clock = 0;

  /** Fade the pad in (on) or to silence (off). */
  function setRunning(on) {
    running = Boolean(on);
    const now = context.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(running ? 1 : 0.0001, now, running ? 0.8 : 0.4);
  }

  /** 0 calm .. 1 during a tremor: the filter opens and the drone leans sharp. */
  function setTension(next) {
    tension = Math.max(0, Math.min(1, next));
    const now = context.currentTime;
    filter.frequency.setTargetAtTime(FILTER_CALM + tension * (FILTER_HOT - FILTER_CALM), now, 0.35);
    fifth.detune.setTargetAtTime(tension * 22, now, 0.4);
    root.detune.setTargetAtTime(-tension * 14, now, 0.4);
  }

  /** Slow breathing motion; the engine calls this while playing. */
  function update(dt) {
    if (!running) return;
    clock += dt;
    const swell = BED_BASE - 0.008 + Math.sin(clock * 0.16) * 0.008 + tension * 0.02;
    bed.gain.setTargetAtTime(swell, context.currentTime, 0.6);
  }

  function dispose() {
    try {
      root.stop();
      fifth.stop();
      wobble.stop();
      out.disconnect();
    } catch {
      // already stopped
    }
  }

  return {
    setRunning,
    setTension,
    update,
    dispose,
    get running() { return running; },
    get tension() { return tension; },
  };
}
