// The decisions behind every sound, with no WebAudio and no DOM, so the tests can read them in
// Node. Given a block kind or a surface, these answer what a hit should sound like — pitch, weight,
// duration — and how loud the stone creak should be at a given load. The engine only turns these
// numbers into oscillators and noise.
//
// The twist is audible here: creakLevel() rises as a block's hold falls, so a failing span groans
// before it drops, and mineCue() is heavier for slate than for timber.

/** How each material rings when struck: base pitch in Hz, weight 0..1, and noise 0..1. */
const MATERIAL_VOICES = {
  grass: { pitch: 150, weight: 0.3, noise: 0.5 },
  dirt: { pitch: 130, weight: 0.35, noise: 0.6 },
  stone: { pitch: 96, weight: 0.8, noise: 0.75 },
  slate: { pitch: 88, weight: 0.85, noise: 0.7 },
  bedrock: { pitch: 74, weight: 1, noise: 0.8 },
  timber: { pitch: 190, weight: 0.4, noise: 0.55 },
  bark: { pitch: 172, weight: 0.38, noise: 0.5 },
  girder: { pitch: 260, weight: 0.65, noise: 0.35 },
  glass: { pitch: 520, weight: 0.25, noise: 0.2 },
  lantern: { pitch: 640, weight: 0.3, noise: 0.15 },
  ore: { pitch: 210, weight: 0.7, noise: 0.45 },
  crystal: { pitch: 700, weight: 0.3, noise: 0.2 },
  heartstone: { pitch: 820, weight: 0.25, noise: 0.15 },
  flag: { pitch: 240, weight: 0.3, noise: 0.4 },
  forge: { pitch: 110, weight: 0.9, noise: 0.5 },
};

/** A strike on `kindName`: heavier blocks are lower, louder and shorter. */
export function mineCue(kindName) {
  const voice = MATERIAL_VOICES[kindName] ?? MATERIAL_VOICES.stone;
  return {
    pitch: voice.pitch,
    gain: 0.16 + voice.weight * 0.24,
    noise: voice.noise,
    duration: 0.07 + voice.weight * 0.09,
  };
}

/** Setting a block down: a drier, higher version of the same material. */
export function placeCue(kindName) {
  const strike = mineCue(kindName);
  return { pitch: strike.pitch * 1.7, gain: strike.gain * 0.7, noise: strike.noise * 0.6, duration: 0.05 };
}

/** A footstep on `surfaceName`; sod is a soft brush, slate a short tick, timber a knock. */
export function stepCue(surfaceName) {
  if (surfaceName === 'grass' || surfaceName === 'dirt') {
    return { pitch: 120, gain: 0.045, noise: 0.9, duration: 0.045 };
  }
  if (surfaceName === 'timber' || surfaceName === 'bark' || surfaceName === 'flag') {
    return { pitch: 230, gain: 0.05, noise: 0.35, duration: 0.035 };
  }
  if (surfaceName === 'girder') return { pitch: 420, gain: 0.04, noise: 0.3, duration: 0.03 };
  return { pitch: 180, gain: 0.055, noise: 0.5, duration: 0.04 };
}

/** 0 while a block is solid, rising to 1 as it loses its hold: the creak's volume and rate. */
export function creakLevel(stability) {
  if (!Number.isFinite(stability)) return 0;
  return Math.max(0, Math.min(1, (46 - stability) / 46));
}

/** Seconds between footsteps: quicker while sprinting. */
export function footstepInterval(secondsSinceStep, sprinting) {
  return sprinting ? 0.32 : 0.46;
}

/** A short label for the mute state shown on the HUD. */
export function muteLabel(muted) {
  return muted ? 'SOUND OFF (M)' : 'SOUND ON (M)';
}

/** The notes a delivery chime climbs through, one per stone delivered. */
export function deliveryChord(count) {
  const scale = [523.25, 659.25, 783.99, 987.77, 1174.66];
  return scale.slice(0, Math.max(1, Math.min(scale.length, count)));
}
