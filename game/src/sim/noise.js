// Value noise, written by hand for the valley.
//
// Each integer lattice corner is hashed to [0, 1), the four (or eight) corners are faded and
// blended, and octave stacks turn the flat field into hills, caves and ore pockets. Stateless apart
// from the seed, so no three.js and no DOM: the Node probes call it directly.

/** 2D corner hash, in [0, 1). */
function corner2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 3D corner hash, in [0, 1). */
function corner3(ix, iy, iz, seed) {
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Quintic fade: zero slope at both ends, so cells meet without a visible crease. */
function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * One seeded noise field. Every sample is in [0, 1): noise2/noise3 are single cells, fbm2/fbm3
 * stack octaves, and ridge2 folds the field into crests for the rim mountains.
 */
export function createNoise(seed) {
  const base = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;

  /** Smooth 2D value noise. */
  function noise2(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const low = lerp(corner2(x0, y0, base), corner2(x0 + 1, y0, base), fx);
    const high = lerp(corner2(x0, y0 + 1, base), corner2(x0 + 1, y0 + 1, base), fx);
    return lerp(low, high, fy);
  }

  /** Smooth 3D value noise: caves, seams, pockets that would otherwise float. */
  function noise3(x, y, z) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const z0 = Math.floor(z);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const fz = fade(z - z0);
    const front = lerp(
      lerp(corner3(x0, y0, z0, base), corner3(x0 + 1, y0, z0, base), fx),
      lerp(corner3(x0, y0 + 1, z0, base), corner3(x0 + 1, y0 + 1, z0, base), fx),
      fy,
    );
    const back = lerp(
      lerp(corner3(x0, y0, z0 + 1, base), corner3(x0 + 1, y0, z0 + 1, base), fx),
      lerp(corner3(x0, y0 + 1, z0 + 1, base), corner3(x0 + 1, y0 + 1, z0 + 1, base), fx),
      fy,
    );
    return lerp(front, back, fz);
  }

  /** Octave stack of 2D noise. Low octaves lay the land out; high ones roughen it. */
  function fbm2(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
    let total = 0;
    let weight = 0;
    let amplitude = 1;
    let px = x;
    let py = y;
    for (let octave = 0; octave < octaves; octave += 1) {
      total += noise2(px, py) * amplitude;
      weight += amplitude;
      amplitude *= gain;
      px *= lacunarity;
      py *= lacunarity;
    }
    return total / weight;
  }

  /** Octave stack of 3D noise. */
  function fbm3(x, y, z, octaves = 3, lacunarity = 2, gain = 0.5) {
    let total = 0;
    let weight = 0;
    let amplitude = 1;
    let px = x;
    let py = y;
    let pz = z;
    for (let octave = 0; octave < octaves; octave += 1) {
      total += noise3(px, py, pz) * amplitude;
      weight += amplitude;
      amplitude *= gain;
      px *= lacunarity;
      py *= lacunarity;
      pz *= lacunarity;
    }
    return total / weight;
  }

  /** Ridged stack: crests wherever the base field crosses its middle. */
  function ridge2(x, y, octaves = 4) {
    let total = 0;
    let weight = 0;
    let amplitude = 0.5;
    let px = x;
    let py = y;
    for (let octave = 0; octave < octaves; octave += 1) {
      const crest = 1 - Math.abs(noise2(px, py) * 2 - 1);
      total += crest * crest * amplitude;
      weight += amplitude;
      amplitude *= 0.5;
      px *= 2.03;
      py *= 2.03;
    }
    return total / weight;
  }

  return { seed: base, noise2, noise3, fbm2, fbm3, ridge2 };
}
