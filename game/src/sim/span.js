// Measuring the bridge. A "span" is a run of blocks the player laid that hangs over open air: the
// exact thing the twist is about, and the number the victory card brags about. It is measured at
// the end of every tremor and at the win, so only spans that actually stood the shaking count.
//
// Player-laid only, building stock only (no lantern chain, no leaves), and only cells with air
// underneath: a deck, not a wall. Pure simulation.

import { AIR, FLAG, GIRDER, STONE, TIMBER } from './blocks.js';

/** Kinds that can make a bridge worth counting. */
export const BRIDGE_KINDS = Object.freeze(new Set([STONE, TIMBER, GIRDER, FLAG]));

/** Is this a player-placed bridge block with air under it? */
export function isBridgeCell(world, x, y, z) {
  if (!world.inBounds(x, y, z)) return false;
  if (!BRIDGE_KINDS.has(world.get(x, y, z))) return false;
  if (world.naturalAt(x, y, z)) return false;
  return world.get(x, y - 1, z) === AIR;
}

/**
 * Longest continuous run of bridge cells, scanned along X and then along Z. Returns the length in
 * blocks, 0 when nothing hangs.
 */
export function longestSurvivingSpan(world) {
  let longest = 0;
  const { width, height, depth } = world;

  for (let y = 2; y < height; y += 1) {
    for (let z = 0; z < depth; z += 1) {
      let run = 0;
      for (let x = 0; x < width; x += 1) {
        run = isBridgeCell(world, x, y, z) ? run + 1 : 0;
        if (run > longest) longest = run;
      }
    }
  }

  for (let y = 2; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let run = 0;
      for (let z = 0; z < depth; z += 1) {
        run = isBridgeCell(world, x, y, z) ? run + 1 : 0;
        if (run > longest) longest = run;
      }
    }
  }

  return longest;
}

/** HUD wording for a span: "bridge span 9 blocks", or "no bridge yet". */
export function spanLabel(length) {
  if (!Number.isFinite(length) || length <= 0) return 'no bridge yet';
  const n = Math.round(length);
  return `bridge span ${n} block${n === 1 ? '' : 's'}`;
}
