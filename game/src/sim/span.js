// The bridge measure. A "span" here is a run of blocks the player laid that hangs over open air:
// exactly what the twist cares about, and exactly what the victory screen brags about. Measured at
// the end of every tremor (and at the win), so the number only counts spans that actually survived
// the valley shaking.
//
// Only player-laid blocks count (world.natural === 0), only building stock (not a lantern chain or a
// handful of leaves), and only cells with air beneath them: a bridge, not a wall. Pure simulation.

import { AIR, FLAG, GIRDER, STONE, TIMBER } from './blocks.js';

/** Kinds that can make a bridge worth measuring. */
export const BRIDGE_KINDS = Object.freeze(new Set([STONE, TIMBER, GIRDER, FLAG]));

/** Whether a cell is a player-laid bridge block hanging over air. */
export function isBridgeCell(world, x, y, z) {
  if (!world.inBounds(x, y, z)) return false;
  const id = world.get(x, y, z);
  if (!BRIDGE_KINDS.has(id)) return false;
  if (world.naturalAt(x, y, z)) return false;
  return world.get(x, y - 1, z) === AIR;
}

/**
 * The longest continuous bridge run in the world, measured along both horizontal axes. Returns the
 * length in blocks (0 when nothing hangs over air).
 */
export function longestSurvivingSpan(world) {
  let longest = 0;

  for (let y = 2; y < world.height; y += 1) {
    for (let z = 0; z < world.depth; z += 1) {
      let run = 0;
      for (let x = 0; x < world.width; x += 1) {
        if (isBridgeCell(world, x, y, z)) {
          run += 1;
          if (run > longest) longest = run;
        } else {
          run = 0;
        }
      }
    }
  }

  for (let y = 2; y < world.height; y += 1) {
    for (let x = 0; x < world.width; x += 1) {
      let run = 0;
      for (let z = 0; z < world.depth; z += 1) {
        if (isBridgeCell(world, x, y, z)) {
          run += 1;
          if (run > longest) longest = run;
        } else {
          run = 0;
        }
      }
    }
  }

  return longest;
}

/** A short HUD line for the span: "bridge span 9 blocks" or "no bridge yet". */
export function spanLabel(length) {
  if (!Number.isFinite(length) || length <= 0) return 'no bridge yet';
  return `bridge span ${Math.round(length)} block${Math.round(length) === 1 ? '' : 's'}`;
}
