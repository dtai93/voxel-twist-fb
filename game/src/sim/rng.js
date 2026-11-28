// A small seeded pseudo-random number generator. Pure JavaScript, no globals and no clock: the
// same seed always yields the same stream, so worlds and staged screenshots are reproducible.

/** Mix any integer (or a string) into a well spread 32-bit seed. */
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
 * Create a generator: `next()` in [0, 1), plus the small helpers generation code keeps needing.
 * The core is a mulberry32 step with its state kept private.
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

  /** Integer in [0, max). */
  function int(max) {
    return Math.floor(next() * max);
  }

  /** Float in [min, max). */
  function range(min, max) {
    return min + next() * (max - min);
  }

  /** Integer in [min, max], both ends included. */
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

  /** A separate generator, so one feature's draws cannot shift another's. */
  function fork(label) {
    return createRng(`${seed}:${label}`);
  }

  return { seed, next, int, range, between, chance, pick, fork };
}
