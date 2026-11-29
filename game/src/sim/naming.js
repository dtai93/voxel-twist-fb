// Every valley gets a name of its own, generated from its seed: a rift number and a two-word
// epithet drawn from the game's own vocabulary of load, stone and patient work. The title card, the
// HUD and the end cards all read the same name for the same seed, so a shared screenshot and a
// played run always agree. Pure and deterministic: no three.js, no DOM.

const EPITHETS = [
  'The Amber Vigil',
  'The Patient Arch',
  'The Long Carrying',
  'The Quiet Span',
  'The Golden Debt',
  'The Last Keystone',
  'The Weighted Hour',
  'The Far Ledger',
  'The Steady Hand',
  'The Slow Crossing',
  'The Borrowed Weight',
  'The Honest Joint',
];

const PREFIXES = ['Rift', 'Reach', 'Cut', 'Draw', 'Gap'];

/** A stable hash of the seed to a non-negative 32-bit integer. */
export function seedHash(seed) {
  let h = Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The expedition's name for a seed, e.g. "Rift 417 · The Patient Arch". */
export function expeditionName(seed) {
  const h = seedHash(seed);
  const number = 100 + (h % 900);
  const prefix = PREFIXES[h % PREFIXES.length];
  const epithet = EPITHETS[Math.floor(h / PREFIXES.length) % EPITHETS.length];
  return `${prefix} ${number} · ${epithet}`;
}

/** The daily seed: the same number for every player on a UTC calendar day. */
export function dailySeed(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  return seedHash(year * 10000 + month * 100 + day) % 1_000_000;
}
