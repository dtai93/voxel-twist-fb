// Layered value noise, hand-written for LOADSTONE's terrain.
//
// Integer lattice corners are hashed into [0, 1), faded and blended; octave stacks build hills,
// caves and ore pockets. Stateless and seedable, so the same seed carves the same valley. No
// three.js, no DOM — the Node probes call it directly.

/** Hash a 2D lattice corner to [0, 1). */
function corner2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hash a 3D lattice corner to [0, 1). */
function corner3(ix, iy, iz, seed) {
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Quintic fade: flat slope at both ends, so neighbouring cells join without a crease. */
function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * One seeded noise field. Every output lies in [0, 1): noise2/noise3 are single cells, fbm2/fbm3
 * stack octaves, ridge2 folds the field into sharp crests for mountains.
 */
export function createNoise(seed) {
  const base = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;

  /** Smooth 2D value noise. */
  function noise2(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const near = lerp(corner2(x0, y0, base), corner2(x0 + 1, y0, base), fx);
    const far = lerp(corner2(x0, y0 + 1, base), corner2(x0 + 1, y0 + 1, base), fx);
    return lerp(near, far, fy);
  }

  /** Smooth 3D value noise: caves, seams and floating pockets. */
  function noise3(x, y, z) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const z0 = Math.floor(z);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const fz = fade(z - z0);
    const near = lerp(
      lerp(corner3(x0, y0, z0, base), corner3(x0 + 1, y0, z0, base), fx),
      lerp(corner3(x0, y0 + 1, z0, base), corner3(x0 + 1, y0 + 1, z0, base), fx),
      fy,
    );
    const far = lerp(
      lerp(corner3(x0, y0, z0 + 1, base), corner3(x0 + 1, y0, z0 + 1, base), fx),
      lerp(corner3(x0, y0 + 1, z0 + 1, base), corner3(x0 + 1, y0 + 1, z0 + 1, base), fx),
      fy,
    );
    return lerp(near, far, fz);
  }

  /** Octave stack of 2D noise. Low octaves make the land, high octaves roughen it. */
  function fbm2(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
    let sum = 0;
    let norm = 0;
    let amplitude = 1;
    let px = x;
    let py = y;
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += noise2(px, py) * amplitude;
      norm += amplitude;
      amplitude *= gain;
      px *= lacunarity;
      py *= lacunarity;
    }
    return sum / norm;
  }

  /** Octave stack of 3D noise. */
  function fbm3(x, y, z, octaves = 3, lacunarity = 2, gain = 0.5) {
    let sum = 0;
    let norm = 0;
    let amplitude = 1;
    let px = x;
    let py = y;
    let pz = z;
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += noise3(px, py, pz) * amplitude;
      norm += amplitude;
      amplitude *= gain;
      px *= lacunarity;
      py *= lacunarity;
      pz *= lacunarity;
    }
    return sum / norm;
  }

  /** Ridged stack: crests where the base field crosses its middle. */
  function ridge2(x, y, octaves = 4) {
    let sum = 0;
    let norm = 0;
    let amplitude = 0.5;
    let px = x;
    let py = y;
    for (let octave = 0; octave < octaves; octave += 1) {
      const crest = 1 - Math.abs(noise2(px, py) * 2 - 1);
      sum += crest * crest * amplitude;
      norm += amplitude;
      amplitude *= 0.5;
      px *= 2.03;
      py *= 2.03;
    }
    return sum / norm;
  }

  return { seed: base, noise2, noise3, fbm2, fbm3, ridge2 };
}
