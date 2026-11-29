// The one door the game knocks on for sound. It owns the lazy AudioContext (created on the first
// click, because browsers refuse audio before a gesture), the master gain, the mute state and the
// rate limits that keep a collapsing bridge from turning into a wall of noise. Every call is wrapped
// so a browser without WebAudio, or a context that fails to start, leaves the game completely silent
// but completely playable.
//
// The twist is audible: creak(stability) groans louder as a block loses its hold, and the ambient
// pad opens up while tremors are close.

import { createAmbientPad } from './ambient-pad.js';
import { createSynthVoices } from './synth-voices.js';
import { creakLevel, deliveryChord, mineCue, placeCue, stepCue } from './sound-cues.js';

const MASTER_VOLUME = 0.5;
const CREAK_INTERVAL = 0.42;
const STEP_COOLDOWN = 0.3;

/** True when this browser can plausibly run WebAudio. */
export function audioSupported() {
  return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
}

/** Create the engine. Nothing is constructed until `start()` runs from a user gesture. */
export function createSoundEngine() {
  let context = null;
  let master = null;
  let voices = null;
  let pad = null;
  let started = false;
  let muted = false;
  let failed = false;
  let creakTimer = 0;
  let stepTimer = 0;

  /** Build the graph inside a try/catch: a failure only ever means silence. */
  function boot() {
    if (context || failed) return Boolean(context);
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = muted ? 0 : MASTER_VOLUME;
      master.connect(context.destination);
      voices = createSynthVoices(context, master);
      pad = createAmbientPad(context, master);
      return true;
    } catch {
      failed = true;
      context = null;
      return false;
    }
  }

  /** Called from the first real click: builds and resumes the context, fades in the pad. */
  function start() {
    if (failed) return false;
    if (!boot()) return false;
    const resume = context.state === 'suspended' ? context.resume() : Promise.resolve();
    Promise.resolve(resume).catch(() => {});
    if (!started) {
      started = true;
      pad?.setRunning(!muted);
    }
    return true;
  }

  /** Wrap every voice so one bad node can never break the frame. */
  function safe(fn) {
    if (!started || muted || !context || context.state !== 'running') return;
    try {
      fn();
    } catch {
      // silence is an acceptable failure
    }
  }

  /** Master mute, toggled by M; also lowers the pad so mute is immediate. */
  function setMuted(next) {
    muted = Boolean(next);
    if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, context.currentTime, 0.03);
    pad?.setRunning(!muted);
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  // ---- One-shot events ---------------------------------------------------------------------
  function mine(kindName) {
    safe(() => voices.mine(mineCue(kindName)));
  }
  function place(kindName) {
    safe(() => voices.place(placeCue(kindName)));
  }
  function step(surfaceName) {
    if (!started || muted) return;
    if (stepTimer > 0) return;
    stepTimer = STEP_COOLDOWN;
    safe(() => voices.step(stepCue(surfaceName)));
  }
  /** Creaks are rate-limited so a whole failing bridge groans once, not sixty times a second. */
  function creak(stability, dt) {
    creakTimer = Math.max(0, creakTimer - dt);
    const level = creakLevel(stability);
    if (level <= 0.08 || creakTimer > 0) return;
    creakTimer = CREAK_INTERVAL - level * 0.2;
    safe(() => voices.creak(level));
  }
  function tremorStart() {
    safe(() => {
      voices.rumble(1);
      pad?.setTension(1);
    });
  }
  function tremorEnd() {
    safe(() => pad?.setTension(0));
  }
  function crash() {
    safe(() => voices.crash());
  }
  function collect() {
    safe(() => voices.collect());
  }
  function forge() {
    safe(() => voices.forge());
  }
  function deliver(count) {
    safe(() => voices.deliver(deliveryChord(count)));
  }
  function hurt() {
    safe(() => voices.hurt());
  }
  function fanfare() {
    safe(() => voices.fanfare());
  }
  function defeat() {
    safe(() => voices.defeat());
  }
  function click() {
    safe(() => voices.click());
  }

  /** Advance cooldowns and the pad; called once per frame. */
  function update(dt) {
    stepTimer = Math.max(0, stepTimer - dt);
    if (started && !muted) {
      try {
        pad?.update(dt);
      } catch {
        // ignore
      }
    }
  }

  return {
    start,
    setMuted,
    toggleMute,
    mine,
    place,
    step,
    creak,
    tremorStart,
    tremorEnd,
    crash,
    collect,
    forge,
    deliver,
    hurt,
    fanfare,
    defeat,
    click,
    update,
    get muted() {
      return muted;
    },
    get ready() {
      return started && Boolean(context);
    },
    get failed() {
      return failed;
    },
  };
}
