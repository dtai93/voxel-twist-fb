// Value noise written for LOADSTONE: integer lattice points are hashed to a number in [0, 1) and
// smoothly blended, then stacked in octaves (fractional Brownian motion) and ridged for mountains.
// Pure JavaScript, seedable, no state between calls, so terrain is identical on every run.

/** Hash a 2D lattice point to [0, 1). */
function hash2d(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hash a 3D lattice point to [0, 1). */
function hash3d(ix, iy, iz, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smoothstep fade curve: flat at both ends so lattice cells blend without creases. */
function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

/** A seeded noise field: `noise2` and `noise3` in [0, 1), `fbm2`/`fbm3`, `ridge2` in [0, 1). */
export function createNoise(seed) {
  const s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;

  /** Bilinearly blended 2D value noise. */
  function noise2(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const a = hash2d(x0, y0, s);
    const b = hash2d(x0 + 1, y0, s);
    const c = hash2d(x0, y0 + 1, s);
    const d = hash2d(x0 + 1, y0 + 1, s);
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
  }

  /** Trilinearly blended 3D value noise. */
  function noise3(x, y, z) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const z0 = Math.floor(z);
    const fx = fade(x - x0);
    const fy = fade(y - y0);
    const fz = fade(z - z0);
    const c000 = hash3d(x0, y0, z0, s);
    const c100 = hash3d(x0 + 1, y0, z0, s);
    const c010 = hash3d(x0, y0 + 1, z0, s);
    const c110 = hash3d(x0 + 1, y0 + 1, z0, s);
    const c001 = hash3d(x0, y0, z0 + 1, s);
    const c101 = hash3d(x0 + 1, y0, z0 + 1, s);
    const c011 = hash3d(x0, y0 + 1, z0 + 1, s);
    const c111 = hash3d(x0 + 1, y0 + 1, z0 + 1, s);
    const front = mix(mix(c000, c100, fx), mix(c010, c110, fx), fy);
    const back = mix(mix(c001, c101, fx), mix(c011, c111, fx), fy);
    return mix(front, back, fz);
  }

  /**
   * Octave-stacked 2D noise, normalised to [0, 1): the low octaves lay out valleys, the high ones
   * roughen the surface.
   */
  function fbm2(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
    let sum = 0;
    let amplitude = 1;
    let norm = 0;
    let fx = x;
    let fy = y;
    for (let i = 0; i < octaves; i += 1) {
      sum += noise2(fx, fy) * amplitude;
      norm += amplitude;
      amplitude *= gain;
      fx *= lacunarity;
      fy *= lacunarity;
    }
    return sum / norm;
  }

  /** Octave-stacked 3D noise, normalised to [0, 1): caves and mineral pockets. */
  function fbm3(x, y, z, octaves = 3, lacunarity = 2, gain = 0.5) {
    let sum = 0;
    let amplitude = 1;
    let norm = 0;
    let fx = x;
    let fy = y;
    let fz = z;
    for (let i = 0; i < octaves; i += 1) {
      sum += noise3(fx, fy, fz) * amplitude;
      norm += amplitude;
      amplitude *= gain;
      fx *= lacunarity;
      fy *= lacunarity;
      fz *= lacunarity;
    }
    return sum / norm;
  }

  /** Ridged noise in [0, 1): sharp crests where the base noise crosses its middle. */
  function ridge2(x, y, octaves = 4) {
    let sum = 0;
    let amplitude = 0.5;
    let norm = 0;
    let fx = x;
    let fy = y;
    for (let i = 0; i < octaves; i += 1) {
      const n = 1 - Math.abs(noise2(fx, fy) * 2 - 1);
      sum += n * n * amplitude;
      norm += amplitude;
      amplitude *= 0.5;
      fx *= 2.03;
      fy *= 2.03;
    }
    return sum / norm;
  }

  return { seed: s, noise2, noise3, fbm2, fbm3, ridge2 };
}
