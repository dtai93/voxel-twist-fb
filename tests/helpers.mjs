// Helpers shared by the LOADSTONE Node tests: a bare test world (a bedrock floor, nothing else),
// block placement through the player path (so blocks are not "natural"), a full stability solve, and
// a loop that runs collapses until the air is empty. Pure simulation modules only, like the game's
// own sim/ folder.

import { AIR, BEDROCK } from '../game/src/sim/blocks.js';
import { createWorld } from '../game/src/sim/world.js';
import { computeAllStability, createStabilityField, scanUnsupported } from '../game/src/sim/stability.js';

/** A flat world with a bedrock floor at y = 0 and open air above it. */
export function createTestWorld(seed = 1) {
  const world = createWorld(seed);
  world.data.fill(AIR);
  world.natural.fill(0);
  for (let z = 0; z < world.depth; z += 1) {
    for (let x = 0; x < world.width; x += 1) world.setRaw(x, 0, z, BEDROCK);
  }
  return world;
}

/** Put blocks down the way the player does: player-laid rules, not natural rock. */
export function place(world, id, x, y, z) {
  world.set(x, y, z, id);
}

/** Fill an inclusive box down the player path. */
export function fillBox(world, id, x0, x1, y0, y1, z) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) world.set(x, y, z, id);
  }
}

/** Solve the whole load field for a world and return it. */
export function solve(world) {
  const field = createStabilityField(world);
  computeAllStability(field);
  return field;
}

/** Every solid block currently below the unsupported threshold: should be empty after settling. */
export function unsupportedCount(field) {
  return scanUnsupported(field).length;
}

/** Run collapse steps until nothing is queued and no debris is in the air. Returns frames used. */
export function settle(collapse, { frames = 400, dt = 1 / 60, player = null } = {}) {
  for (let frame = 0; frame < frames; frame += 1) {
    collapse.update(dt, player);
    if (collapse.pendingCount() === 0 && collapse.debris.length === 0) return frame + 1;
  }
  return frames;
}
