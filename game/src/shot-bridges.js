// The voxel bridges staged for the screenshots: girder stubs, the cover trestle and the stone arch.
// Each is built from real blocks anchored into solid ground, so the load rule treats them like any
// player bridge. Pure helpers used by game/src/shots.js; no three.js, no DOM.

import { AIR, GIRDER, LANTERN, STONE } from './sim/blocks.js';
import { CHASM_CENTER_X, PLATEAU_HEIGHT } from './sim/worldgen.js';
import { computeAllStability } from './sim/stability.js';

const CHASM_SHOT_Z = 48;

/** Walk out from the canyon's middle until the first column back at plateau height: a rim. */
export function findLip(world, z, startX, direction) {
  for (let step = 0; step < 26; step += 1) {
    const x = startX + step * direction;
    const top = world.topSolidY(x, z);
    if (top >= PLATEAU_HEIGHT - 4) return { x, top };
  }
  return { x: startX, top: world.topSolidY(startX, z) };
}

/** Two short girder stubs out over the chasm for the lens shot. */
export function buildBridgeStubs(world) {
  const startLip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, 1);
  const y = startLip.top;

  for (let i = 1; i <= 6; i += 1) {
    const x = startLip.x + i;
    if (world.get(x, y, CHASM_SHOT_Z) === AIR) world.set(x, y, CHASM_SHOT_Z, GIRDER);
  }

  const farY = farLip.top;
  for (let i = 1; i <= 2; i += 1) {
    const x = farLip.x - i;
    if (world.get(x, farY, CHASM_SHOT_Z) === AIR) world.set(x, farY, CHASM_SHOT_Z, GIRDER);
  }
  world.set(farLip.x - 2, farY + 1, CHASM_SHOT_Z, LANTERN);

  return { startLipX: startLip.x, startLipY: startLip.top, farLipX: farLip.x, farLipY: farLip.top };
}

/**
 * One half of the cover's split story: a span walked out from a lip, as many blocks as asked, at the
 * chasm's deck height. `direction` -1 builds from the west lip eastward, +1 the reverse.
 */
export function buildStorySpan(world, z, direction, length, kind = GIRDER) {
  const west = findLip(world, z, CHASM_CENTER_X, -1);
  const east = findLip(world, z, CHASM_CENTER_X, 1);
  const deck = Math.max(west.top, east.top);
  const first = direction < 0 ? west.x + 1 : east.x - 1;
  const cells = [];
  for (let i = 0; i < length; i += 1) {
    const x = first + direction * i;
    for (let zz = z - 1; zz <= z + 1; zz += 1) {
      if (world.get(x, deck, zz) === AIR) world.set(x, deck, zz, kind);
      cells.push({ x, y: deck, z: zz });
    }
    if (i % 3 === 0 && world.get(x, deck + 1, z - 1) === AIR) world.set(x, deck + 1, z - 1, LANTERN);
  }
  return {
    x0: Math.min(first, first + direction * (length - 1)),
    x1: Math.max(first, first + direction * (length - 1)),
    deck,
    z,
    span: length,
    cells,
  };
}

/** The cover's girder trestle on one stone pier. */
export function buildCoverBridge(world, z = CHASM_SHOT_Z) {
  const startLip = findLip(world, z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, z, CHASM_CENTER_X, 1);
  const deck = Math.max(startLip.top, farLip.top);
  const midX = Math.round((startLip.x + farLip.x) / 2);

  let floor = 0;
  for (let y = 1; y < deck; y += 1) {
    if (world.solidAt(midX, y, z)) floor = y;
  }
  for (let y = floor + 1; y <= deck - 1; y += 1) {
    for (let zz = z - 1; zz <= z + 1; zz += 1) world.set(midX, y, zz, STONE);
  }

  for (let x = startLip.x + 1; x <= farLip.x - 1; x += 1) {
    for (let zz = z - 1; zz <= z + 1; zz += 1) {
      if (world.get(x, deck, zz) === AIR) world.set(x, deck, zz, GIRDER);
    }
  }
  for (const x of [startLip.x + 1, farLip.x - 1]) {
    world.set(x, deck + 1, z - 1, LANTERN);
    world.set(x, deck + 1, z + 1, LANTERN);
  }
  world.set(midX, deck + 1, z - 1, LANTERN);
  return { x0: startLip.x + 1, x1: farLip.x - 1, deck, z, span: farLip.x - 1 - (startLip.x + 1) + 1 };
}

/** The victory scene's stone arch bridge. */
export function buildStoneArchBridge(world, field) {
  const z = CHASM_SHOT_Z;
  const startLip = findLip(world, z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, z, CHASM_CENTER_X, 1);
  const deck = farLip.top;
  const x0 = startLip.x + 1;
  const x1 = farLip.x - 1;

  const floors = new Map();
  for (let x = x0; x <= x1; x += 1) floors.set(x, world.topSolidY(x, z - 1));

  for (let x = x0; x <= x1; x += 1) {
    for (let y = floors.get(x) + 1; y <= deck - 1; y += 1) {
      if (world.get(x, y, z - 1) === AIR) world.set(x, y, z - 1, STONE);
    }
  }

  const archLeft = x0 + 3;
  const archProfile = [10, 8, 6, 4, 6, 8, 10];
  for (let i = 0; i < archProfile.length; i += 1) {
    const x = archLeft + i;
    const keep = archProfile[i];
    for (const face of [z - 1, z + 1]) {
      for (let y = floors.get(x) + 1; y <= deck - keep - 1; y += 1) world.set(x, y, face, AIR);
      const rim = deck - keep;
      if (world.get(x, rim, face) === STONE) world.set(x, rim, face, LANTERN);
    }
  }

  for (let x = startLip.x; x <= farLip.x; x += 1) {
    for (let zz = z - 2; zz <= z + 1; zz += 1) {
      if (world.get(x, deck, zz) === AIR) world.set(x, deck, zz, STONE);
    }
    for (const edge of [z - 2, z + 1]) {
      if (world.get(x, deck + 1, edge) === AIR) world.set(x, deck + 1, edge, STONE);
    }
  }
  for (const x of [x0 + 1, x0 + 5, x1 - 1]) {
    if (world.get(x, deck + 2, z + 1) === AIR) world.set(x, deck + 2, z + 1, LANTERN);
  }
  if (field) computeAllStability(field, { scale: 1 });
  return { x0, x1, deck, z, span: x1 - x0 + 1 };
}