// Layered value noise for LOADSTONE's terrain. Integer lattice corners are hashed to [0,1) and
// faded together, then stacked in octaves. It is small, seedable and stateless, so the same seed
// always carves the same valley. Pure JavaScript: no three.js, no DOM.

/** Hash a 2D lattice corner to [0, 1). */
function hash2d(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hash a 3D lattice corner to [0, 1). */
function hash3d(ix, iy, iz, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Quintic fade: zero slope at both ends, so cells join without visible creases. */
function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

/** Create one seeded noise field. All outputs are normalised to [0, 1). */
export function createNoise(seed) {
  const s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;

  /** Smooth 2D value noise, bilinearly blended. */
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

  /** Smooth 3D value noise, trilinearly blended: caves and ore pockets. */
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
    const near = mix(mix(c000, c100, fx), mix(c010, c110, fx), fy);
    const far = mix(mix(c001, c101, fx), mix(c011, c111, fx), fy);
    return mix(near, far, fz);
  }

  /** Octave stack of 2D noise: low octaves shape the land, high octaves roughen it. */
  function fbm2(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
    let sum = 0;
    let norm = 0;
    let amplitude = 1;
    let px = x;
    let py = y;
    for (let i = 0; i < octaves; i += 1) {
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
    for (let i = 0; i < octaves; i += 1) {
      sum += noise3(px, py, pz) * amplitude;
      norm += amplitude;
      amplitude *= gain;
      px *= lacunarity;
      py *= lacunarity;
      pz *= lacunarity;
    }
    return sum / norm;
  }

  /** Ridged noise: sharp mountain crests where the base field crosses its middle. */
  function ridge2(x, y, octaves = 4) {
    let sum = 0;
    let norm = 0;
    let amplitude = 0.5;
    let px = x;
    let py = y;
    for (let i = 0; i < octaves; i += 1) {
      const crest = 1 - Math.abs(noise2(px, py) * 2 - 1);
      sum += crest * crest * amplitude;
      norm += amplitude;
      amplitude *= 0.5;
      px *= 2.03;
      py *= 2.03;
    }
    return sum / norm;
  }

  return { seed: s, noise2, noise3, fbm2, fbm3, ridge2 };
}
