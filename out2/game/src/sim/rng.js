// Seeded randomness for LOADSTONE.
//
// Every draw in the game — the valley, ore seams, tree placement, the staged screenshots — comes
// from a generator made here. No clock, no Math.random, no module-level mutable state: a seed is a
// promise that the same world comes back.

/** Fold an integer or a string into a well-spread 32-bit seed (FNV-1a, then an avalanche). */
export function hashSeed(seed) {
  let h = 2166136261;
  const text = String(seed);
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
 * Create a generator: a mulberry32 core with the handful of draws the world builder keeps asking
 * for. The internal counter is private; callers only see results.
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

  /** Integer in [0, max). */
  function int(max) {
    return Math.floor(next() * max);
  }

  /** Float in [min, max). */
  function range(min, max) {
    return min + next() * (max - min);
  }

  /** Integer in [min, max], inclusive on both ends. */
  function between(min, max) {
    return min + int(max - min + 1);
  }

  /** True with probability p. */
  function chance(p) {
    return next() < p;
  }

  /** One element of a non-empty array. */
  function pick(items) {
    return items[int(items.length)];
  }

  /**
   * A child generator keyed by a label. Features draw from their own stream, so adding a new one
   * later cannot shift the numbers older features already depend on.
   */
  function fork(label) {
    return createRng(`${seed}:${label}`);
  }

  return { seed, next, int, range, between, chance, pick, fork };
}
