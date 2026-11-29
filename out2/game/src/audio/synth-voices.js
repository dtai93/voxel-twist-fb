// The voices of the valley, synthesised on the fly with WebAudio. Nothing is loaded and nothing is
// fetched: every sound is an oscillator, a filtered noise burst and an envelope built from the cue
// numbers in sound-cues.js. Each function returns quickly, so a busy frame never waits on audio.

/** A small deterministic noise buffer, built once per context: the base of thunks, crashes and steps. */
function createNoiseBuffer(context, seconds = 1.2) {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x9e3779b9;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  return buffer;
}

/** One shaped oscillator: a quick attack, exponential decay, optional pitch slide. */
function tone(context, destination, options) {
  const {
    frequency,
    type = 'sine',
    gain = 0.1,
    attack = 0.005,
    duration = 0.2,
    slideTo = null,
    delay = 0,
  } = options;
  const now = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const amp = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(amp).connect(destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

/** One shaped noise burst through a filter: the body of every impact. */
function noiseBurst(context, destination, buffer, options) {
  const { gain = 0.2, duration = 0.15, filter = 900, type = 'lowpass', delay = 0 } = options;
  const now = context.currentTime + delay;
  const source = context.createBufferSource();
  const filterNode = context.createBiquadFilter();
  const amp = context.createGain();
  source.buffer = buffer;
  filterNode.type = type;
  filterNode.frequency.setValueAtTime(filter, now);
  amp.gain.setValueAtTime(Math.max(0.0002, gain), now);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  source.connect(filterNode).connect(amp).connect(destination);
  source.start(now);
  source.stop(now + duration + 0.02);
}

/**
 * Build every one-shot voice against `context` and `destination`. The engine owns the destination
 * (a master gain), so muting is one gain change rather than a bookkeeping job per node.
 */
export function createSynthVoices(context, destination) {
  const noise = createNoiseBuffer(context);

  return {
    /** A block giving way under the pick. */
    mine(cue) {
      noiseBurst(context, destination, noise, { gain: cue.gain, duration: cue.duration, filter: cue.pitch * 9 });
      tone(context, destination, {
        frequency: cue.pitch,
        type: 'triangle',
        gain: cue.gain * 0.55,
        duration: cue.duration * 1.4,
        slideTo: cue.pitch * 0.62,
      });
    },

    /** A block set down on a face. */
    place(cue) {
      noiseBurst(context, destination, noise, { gain: cue.gain * 0.7, duration: cue.duration, filter: 1800, type: 'bandpass' });
      tone(context, destination, { frequency: cue.pitch, type: 'square', gain: cue.gain * 0.28, duration: cue.duration });
    },

    /** A footstep: quiet enough to sit under the pad. */
    step(cue) {
      noiseBurst(context, destination, noise, { gain: cue.gain, duration: cue.duration, filter: 520, type: 'bandpass' });
      tone(context, destination, { frequency: cue.pitch, type: 'sine', gain: cue.gain * 0.35, duration: cue.duration });
    },

    /** The twist you can hear: a low groan while a block is about to lose its hold. */
    creak(level) {
      if (level <= 0.05) return;
      tone(context, destination, {
        frequency: 78 + level * 22,
        type: 'sawtooth',
        gain: 0.012 + level * 0.05,
        attack: 0.05,
        duration: 0.28 + level * 0.3,
        slideTo: 60,
      });
    },

    /** Tremor: a long, low roll with a stone rattle on top. */
    rumble(strength) {
      const weight = Math.max(0.2, Math.min(1, strength));
      noiseBurst(context, destination, noise, { gain: 0.24 * weight, duration: 1.7, filter: 110 });
      noiseBurst(context, destination, noise, {
        gain: 0.1 * weight,
        duration: 1.1,
        filter: 420,
        type: 'bandpass',
        delay: 0.08,
      });
      tone(context, destination, { frequency: 46, type: 'sine', gain: 0.16 * weight, attack: 0.08, duration: 1.9, slideTo: 34 });
    },

    /** Debris hitting the canyon floor. */
    crash() {
      noiseBurst(context, destination, noise, { gain: 0.26, duration: 0.5, filter: 460 });
      noiseBurst(context, destination, noise, { gain: 0.12, duration: 0.28, filter: 1500, type: 'bandpass', delay: 0.03 });
    },

    /** Picking up a heartstone: a clean two-note lift. */
    collect() {
      tone(context, destination, { frequency: 659.25, type: 'sine', gain: 0.16, duration: 0.22 });
      tone(context, destination, { frequency: 987.77, type: 'sine', gain: 0.14, duration: 0.34, delay: 0.08 });
    },

    /** Working the forge: an anvil ring over a rush of heat. */
    forge() {
      noiseBurst(context, destination, noise, { gain: 0.16, duration: 0.5, filter: 1300, type: 'bandpass' });
      tone(context, destination, { frequency: 392, type: 'square', gain: 0.05, duration: 0.18 });
      tone(context, destination, { frequency: 1174, type: 'sine', gain: 0.09, duration: 0.5, delay: 0.02 });
    },

    /** Handing a stone over: a ring that climbs with each delivery. */
    deliver(chord) {
      chord.forEach((frequency, index) => {
        tone(context, destination, { frequency, type: 'sine', gain: 0.12, duration: 0.55, delay: index * 0.07 });
        tone(context, destination, { frequency: frequency * 2, type: 'sine', gain: 0.04, duration: 0.4, delay: index * 0.07 + 0.01 });
      });
    },

    /** A lost heart: a dull, downward knock. */
    hurt() {
      noiseBurst(context, destination, noise, { gain: 0.2, duration: 0.2, filter: 320 });
      tone(context, destination, { frequency: 210, type: 'triangle', gain: 0.12, duration: 0.28, slideTo: 96 });
    },

    /** Winning fanfare: a rising major arpeggio, then a held chord. */
    fanfare() {
      const melody = [523.25, 659.25, 783.99, 1046.5];
      melody.forEach((frequency, index) => {
        tone(context, destination, { frequency, type: 'triangle', gain: 0.13, duration: 0.3, delay: index * 0.13 });
      });
      for (const frequency of [261.63, 329.63, 392, 523.25]) {
        tone(context, destination, { frequency, type: 'sine', gain: 0.05, duration: 1.5, attack: 0.05, delay: 0.52 });
      }
    },

    /** The run ending badly: three descending notes in a minor colour. */
    defeat() {
      [392, 311.13, 233.08].forEach((frequency, index) => {
        tone(context, destination, { frequency, type: 'triangle', gain: 0.1, duration: 0.5, delay: index * 0.18 });
      });
    },

    /** A tiny interface click for menus and the mute key. */
    click() {
      tone(context, destination, { frequency: 880, type: 'square', gain: 0.035, duration: 0.04 });
    },
  };
}
