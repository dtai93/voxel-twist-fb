// Shared scaffolding for LOADSTONE's headless tests: a bare world (bedrock floor, open air),
// building through the player edit path so blocks follow laid-block rules, a full load solve, and a
// loop that runs the collapse system until the air is quiet. Pure sim modules only, exactly like the
// game's own src/sim/ folder.

import { AIR, BEDROCK } from '../game/src/sim/blocks.js';
import { createWorld } from '../game/src/sim/world.js';
import { computeAllStability, createStabilityField, scanUnsupported } from '../game/src/sim/stability.js';

/** Flat world: bedrock across y = 0, air everywhere else. */
export function createTestWorld(seed = 1) {
  const world = createWorld(seed);
  world.data.fill(AIR);
  world.natural.fill(0);
  for (let z = 0; z < world.depth; z += 1) {
    for (let x = 0; x < world.width; x += 1) world.setRaw(x, 0, z, BEDROCK);
  }
  return world;
}

/** Lay one block the way the player does, so it follows laid-block rules. */
export function place(world, id, x, y, z) {
  world.set(x, y, z, id);
}

/** Fill an inclusive box on one z plane through the player path. */
export function fillBox(world, id, x0, x1, y0, y1, z) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) world.set(x, y, z, id);
  }
}

/** Solve the whole load field and return it. */
export function solve(world) {
  const field = createStabilityField(world);
  computeAllStability(field);
  return field;
}

/** How many solid cells are currently unsupported: should be 0 once a scene has settled. */
export function unsupportedCount(field) {
  return scanUnsupported(field).length;
}

/** Step the collapse system until nothing is pending and no debris flies. Returns frames used. */
export function settle(collapse, { frames = 400, dt = 1 / 60, player = null } = {}) {
  for (let frame = 0; frame < frames; frame += 1) {
    collapse.update(dt, player);
    if (collapse.pendingCount() === 0 && collapse.debris.length === 0) return frame + 1;
  }
  return frames;
}
