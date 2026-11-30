// Seeded randomness.
//
// One generator serves the whole game: terrain, ore, trees, staged screenshots. Reads the seed and
// nothing else — no clock, no Math.random — so a seed is a promise that the same valley returns.

/** FNV-1a over the seed's text, then an avalanche, so neighbouring seeds land far apart. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Build a generator (mulberry32 core) with the draws the world builder keeps asking for. The core
 * state stays private; callers only ever see results.
 */
export function createRng(seed) {
  let state = hashSeed(seed);

  /** Next float in [0, 1). */
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Whole number in [0, max). */
  function int(max) {
    return Math.floor(next() * max);
  }

  /** Float in [min, max). */
  function range(min, max) {
    return min + next() * (max - min);
  }

  /** Whole number in [min, max], both ends included. */
  function between(min, max) {
    return min + int(max - min + 1);
  }

  /** True with probability p. */
  function chance(p) {
    return next() < p;
  }

  /** One member of a non-empty array. */
  function pick(items) {
    return items[int(items.length)];
  }

  /**
   * A child stream keyed by a label. Each feature draws from its own stream, so a feature added
   * later cannot shift the numbers an older one already depends on.
   */
  function fork(label) {
    return createRng(`${seed}:${label}`);
  }

  return { seed, next, int, range, between, chance, pick, fork };
}
