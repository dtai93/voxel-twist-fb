// The valley's quiet bed: two detuned drones and a slow shimmer that rises when a tremor is close.
// Built lazily with the rest of the audio, faded in on the first click and out when the game is
// muted or paused. No samples, no network — a pair of oscillators, a filter and a slow LFO.

/** Start a pad through `destination`; returns handles the engine can fade and detune. */
export function createAmbientPad(context, destination) {
  const padGain = context.createGain();
  padGain.gain.setValueAtTime(0.0001, context.currentTime);
  padGain.connect(destination);

  const low = context.createOscillator();
  low.type = 'sine';
  low.frequency.setValueAtTime(87.31, context.currentTime); // F2

  const fifth = context.createOscillator();
  fifth.type = 'triangle';
  fifth.frequency.setValueAtTime(130.81, context.currentTime); // C3

  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(420, context.currentTime);
  filter.Q.value = 0.6;

  const bedGain = context.createGain();
  bedGain.gain.value = 0.05;

  // A very slow wobble keeps the drone from sounding like a test tone.
  const lfo = context.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(0.07, context.currentTime);
  const lfoDepth = context.createGain();
  lfoDepth.gain.value = 0.012;
  lfo.connect(lfoDepth).connect(bedGain.gain);

  low.connect(filter);
  fifth.connect(filter);
  filter.connect(bedGain).connect(padGain);
  low.start();
  fifth.start();
  lfo.start();

  let running = false;
  let tension = 0;
  let clock = 0;

  /** Fade the pad in (on) or to silence (off). */
  function setRunning(on) {
    running = Boolean(on);
    const now = context.currentTime;
    padGain.gain.cancelScheduledValues(now);
    padGain.gain.setTargetAtTime(running ? 1 : 0.0001, now, running ? 0.8 : 0.4);
  }

  /** 0 calm .. 1 during a tremor: the filter opens and the drone leans sharp. */
  function setTension(next) {
    tension = Math.max(0, Math.min(1, next));
    const now = context.currentTime;
    filter.frequency.setTargetAtTime(360 + tension * 520, now, 0.35);
    fifth.detune.setTargetAtTime(tension * 22, now, 0.4);
    low.detune.setTargetAtTime(-tension * 14, now, 0.4);
  }

  /** Slow breathing motion; the engine calls this while playing. */
  function update(dt) {
    if (!running) return;
    clock += dt;
    const swell = 0.042 + Math.sin(clock * 0.16) * 0.008 + tension * 0.02;
    bedGain.gain.setTargetAtTime(swell, context.currentTime, 0.6);
  }

  function dispose() {
    try {
      low.stop();
      fifth.stop();
      lfo.stop();
      padGain.disconnect();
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
