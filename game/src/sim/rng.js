// Reusable seeded randomness for LOADSTONE. Everything that needs "a random number" goes through
// here so a seed reproduces the same valley, the same ore seams and the same staged screenshots.
// No clock, no Math.random, no globals.

/** Fold any integer or string into a well-spread unsigned 32-bit seed. */
export function hashSeed(seed) {
  let n = 2166136261;
  const text = String(seed);
  for (let i = 0; i < text.length; i += 1) {
    n ^= text.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  n ^= n >>> 16;
  n = Math.imul(n, 2246822507);
  n ^= n >>> 13;
  return n >>> 0;
}

/**
 * Build a generator around a mulberry32 core. The state stays private: callers only get draws.
 * Returns `next` (float in [0,1)) plus the convenience draws the world code keeps wanting.
 */
export function createRng(seed) {
  let state = hashSeed(seed);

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

  /** A uniformly picked element of a non-empty array. */
  function pick(items) {
    return items[int(items.length)];
  }

  /** A child generator keyed by label, so adding a feature cannot shift older features' draws. */
  function fork(label) {
    return createRng(`${seed}:${label}`);
  }

  return { seed, next, int, range, between, chance, pick, fork };
}
