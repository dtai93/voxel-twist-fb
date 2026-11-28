// Deterministic generation of the LOADSTONE valley from a seed: a bowl of mountains around a rolling
// plateau, split east from west by a wide sheer-sided chasm, with caves under the stone (ore veins
// and glowing heartstone crystals), stands of timber, and a lantern beacon on the far plateau.
// Imports only pure simulation modules: no three.js, no DOM, same seed and same world every run.

import { AIR, BARK, BEDROCK, DIRT, GIRDER, GRASS, LANTERN, LEAF, ORE, STONE, TIMBER } from './blocks.js';
import { createNoise } from './noise.js';
import { createRng } from './rng.js';
import { WORLD_SIZE_X, WORLD_SIZE_Y, WORLD_SIZE_Z } from './world.js';

/** The chasm splits the valley around this x, running the full length of z. */
export const CHASM_CENTER_X = 51;
/** Both plateaus are levelled to roughly this height so the canyon walls read as cliffs. */
export const PLATEAU_HEIGHT = 30;
/** Where the player starts, and where the far beacon tower stands. */
export const SPAWN_POINT = { x: 22, z: 48 };
export const BEACON_POINT = { x: 70, z: 48 };

const CAVE_THRESHOLD = 0.655;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Pull a height toward `target` smoothly inside `radius` blocks of a point. */
function levelAround(height, x, z, cx, cz, radius, target) {
  const distance = Math.hypot(x - cx, z - cz);
  if (distance >= radius) return height;
  const weight = 1 - smoothstep(radius * 0.35, radius, distance);
  return height + (target - height) * weight;
}

/** Half the chasm's width at a given z: jagged, and wide enough to read as a canyon, not a ditch. */
function chasmHalfWidth(z, noise) {
  return 5.2 + noise.noise2(z * 0.055, 4.2) * 3;
}

/**
 * Build the world in place: terrain, chasm, caves, minerals, flora and landmarks. Fills
 * `world.info` with the spawn, the beacon site and the chasm's shape, and marks every chunk dirty.
 */
export function generateWorld(world, seed = world.seed) {
  const noise = createNoise(seed);
  const rng = createRng(seed);
  const heights = new Int16Array(WORLD_SIZE_X * WORLD_SIZE_Z);
  const heightAt = (x, z) => heights[clamp(x, 0, WORLD_SIZE_X - 1) + clamp(z, 0, WORLD_SIZE_Z - 1) * WORLD_SIZE_X];

  /** Raw mountain-valley height of the grass surface at a column, before any levelling. */
  function rawHeight(x, z) {
    const broad = noise.fbm2(x * 0.028, z * 0.028, 4);
    const detail = noise.fbm2(x * 0.085, z * 0.085, 2);
    const edge = Math.min(x, WORLD_SIZE_X - 1 - x, z, WORLD_SIZE_Z - 1 - z);
    const mountain = Math.pow(clamp(1 - edge / 30, 0, 1), 1.5) * (8 + noise.ridge2(x * 0.03, z * 0.03, 4) * 22);
    return 24 + broad * 7 + detail * 2 + mountain;
  }

  // 1. Surface heights: a rolling valley floor lifted into mountains at every edge, levelled where
  //    the player spawns and where the beacon tower will stand.
  for (let z = 0; z < WORLD_SIZE_Z; z += 1) {
    for (let x = 0; x < WORLD_SIZE_X; x += 1) {
      let h = rawHeight(x, z);
      h = levelAround(h, x, z, SPAWN_POINT.x, SPAWN_POINT.z, 16, PLATEAU_HEIGHT);
      h = levelAround(h, x, z, BEACON_POINT.x, BEACON_POINT.z, 13, PLATEAU_HEIGHT);
      heights[x + z * WORLD_SIZE_X] = Math.round(clamp(h, 8, WORLD_SIZE_Y - 14));
    }
  }

  // 2. Ground columns: bedrock floor, stone body, a dirt crust and a grass cap.
  world.data.fill(AIR);
  for (let z = 0; z < WORLD_SIZE_Z; z += 1) {
    for (let x = 0; x < WORLD_SIZE_X; x += 1) {
      const top = heightAt(x, z);
      world.setRaw(x, 0, z, BEDROCK);
      world.setRaw(x, 1, z, BEDROCK);
      for (let y = 2; y <= top; y += 1) {
        const depth = top - y;
        let id = STONE;
        if (depth === 0) id = GRASS;
        else if (depth <= 3) id = DIRT;
        world.setRaw(x, y, z, id);
      }
    }
  }

  // 3. The chasm: a jagged canyon cut down to a rubble floor, with heartstone veins glowing on its
  //    walls so the gap reads from far away.
  const chasmFloor = 4;
  for (let z = 0; z < WORLD_SIZE_Z; z += 1) {
    const baseHalf = chasmHalfWidth(z, noise);
    const reach = Math.ceil(baseHalf) + 1;
    for (let x = Math.floor(CHASM_CENTER_X - reach); x <= Math.ceil(CHASM_CENTER_X + reach); x += 1) {
      if (x < 0 || x >= WORLD_SIZE_X) continue;
      const top = heightAt(x, z);
      // The gorge narrows as it deepens, so its walls step in ledges instead of dropping as one flat
      // slab, and the profile never overhangs: no rock is left hanging over the drop.
      for (let y = chasmFloor + 1; y <= top + 3; y += 1) {
        const rise = clamp((y - chasmFloor) / 16, 0, 1);
        const half = baseHalf * (0.38 + 0.62 * rise);
        if (Math.abs(x - CHASM_CENTER_X) > half) continue;
        world.setRaw(x, y, z, AIR);
      }
      for (let y = 2; y <= chasmFloor; y += 1) {
        if (Math.abs(x - CHASM_CENTER_X) > baseHalf) continue;
        world.setRaw(x, y, z, y === chasmFloor ? STONE : BEDROCK);
      }
    }
  }
  // Rubble and a few dropped lantern crystals along the narrow canyon floor.
  for (let z = 2; z < WORLD_SIZE_Z - 2; z += 3) {
    if (!rng.chance(0.6)) continue;
    const floorHalf = Math.max(1, Math.round(chasmHalfWidth(z, noise) * 0.42) - 1);
    const x = Math.round(CHASM_CENTER_X + rng.range(-floorHalf, floorHalf));
    world.setRaw(x, chasmFloor + 1, z, rng.chance(0.3) ? LANTERN : STONE);
  }

  // 4. Caves: two stacked noise fields carve tunnels and chambers below the crust, but never break
  //    the surface (a column always keeps four blocks of roof).
  for (let z = 1; z < WORLD_SIZE_Z - 1; z += 1) {
    for (let x = 1; x < WORLD_SIZE_X - 1; x += 1) {
      const top = heightAt(x, z);
      for (let y = 6; y <= top - 4; y += 1) {
        if (Math.abs(x - CHASM_CENTER_X) < 1) continue;
        const tunnel = noise.fbm3(x * 0.075, y * 0.1, z * 0.075, 3);
        if (tunnel > CAVE_THRESHOLD) world.setRaw(x, y, z, AIR);
      }
    }
  }

  // 4b. Exposed cliff faces in the gorge: ore seams and heartstone crystals, only ever converted
  //     from stone that is already touching open air, so nothing is placed floating.
  for (let z = 2; z < WORLD_SIZE_Z - 2; z += 1) {
    const top = heightAt(CHASM_CENTER_X, z);
    for (let x = CHASM_CENTER_X - 12; x <= CHASM_CENTER_X + 12; x += 1) {
      for (let y = 6; y < top + 2; y += 1) {
        if (world.get(x, y, z) !== STONE) continue;
        const exposed =
          world.get(x + 1, y, z) === AIR || world.get(x - 1, y, z) === AIR ||
          world.get(x, y, z + 1) === AIR || world.get(x, y, z - 1) === AIR ||
          world.get(x, y + 1, z) === AIR || world.get(x, y - 1, z) === AIR;
        if (!exposed) continue;
        if (y > 8 && y < 20 && rng.chance(0.009)) world.setRaw(x, y, z, LANTERN);
        else if (y < 21 && rng.chance(0.022)) world.setRaw(x, y, z, ORE);
      }
    }
  }

  // 5. Ore veins in the stone: short blobs so they read as deposits rather than speckle.
  let veins = 0;
  for (let attempt = 0; attempt < 900 && veins < 70; attempt += 1) {
    const x = rng.between(3, WORLD_SIZE_X - 4);
    const z = rng.between(3, WORLD_SIZE_Z - 4);
    const top = heightAt(x, z);
    if (top < 16) continue;
    const y = rng.between(6, top - 6);
    if (world.get(x, y, z) !== STONE) continue;
    const size = rng.between(3, 7);
    for (let i = 0; i < size; i += 1) {
      const ox = x + rng.between(-1, 1);
      const oy = y + rng.between(-1, 1);
      const oz = z + rng.between(-1, 1);
      if (world.get(ox, oy, oz) === STONE) world.setRaw(ox, oy, oz, ORE);
    }
    veins += 1;
  }

  // 6. Heartstone crystals: lantern clusters tucked into cave walls, the only light underground.
  const crystals = [];
  for (let attempt = 0; attempt < 2600 && crystals.length < 14; attempt += 1) {
    const x = rng.between(5, WORLD_SIZE_X - 6);
    const z = rng.between(5, WORLD_SIZE_Z - 6);
    const top = heightAt(x, z);
    if (top < 20) continue;
    const y = rng.between(8, Math.min(top - 5, 26));
    if (world.get(x, y, z) !== AIR) continue;
    let wall = false;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      if (world.get(x + dx, y + dy, z + dz) === STONE) wall = true;
    }
    if (!wall) continue;
    crystals.push({ x, y, z });
    world.setRaw(x, y, z, LANTERN);
    for (let i = 0; i < rng.between(1, 3); i += 1) {
      const ox = x + rng.between(-1, 1);
      const oy = y + rng.between(-1, 1);
      const oz = z + rng.between(-1, 1);
      if (world.get(ox, oy, oz) === AIR) world.setRaw(ox, oy, oz, LANTERN);
    }
  }

  // 7. Timber stands on the plateaus, kept off the chasm lip and away from the landmarks.
  let planted = 0;
  for (let attempt = 0; attempt < 700 && planted < 26; attempt += 1) {
    const x = rng.between(4, WORLD_SIZE_X - 5);
    const z = rng.between(4, WORLD_SIZE_Z - 5);
    if (Math.abs(x - CHASM_CENTER_X) < 12) continue;
    if (Math.hypot(x - SPAWN_POINT.x, z - SPAWN_POINT.z) < 6) continue;
    if (Math.hypot(x - BEACON_POINT.x, z - BEACON_POINT.z) < 7) continue;
    const top = heightAt(x, z);
    if (world.get(x, top, z) !== GRASS) continue;
    if (world.get(x, top + 1, z) !== AIR || world.get(x, top + 2, z) !== AIR) continue;
    let slope = 0;
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) slope = Math.max(slope, Math.abs(heightAt(x + dx, z + dz) - top));
    if (slope > 3) continue;
    const trunk = rng.between(4, 6);
    world.setRaw(x, top + 1, z, BARK);
    for (let y = 2; y <= trunk; y += 1) world.setRaw(x, top + y, z, TIMBER);
    const crownY = top + trunk;
    const radius = rng.range(1.9, 2.5);
    const reach = Math.ceil(radius);
    for (let dy = -1; dy <= 2; dy += 1) {
      for (let dz = -reach; dz <= reach; dz += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          if (dx * dx + dy * dy * 1.6 + dz * dz > radius * radius) continue;
          if (dx === 0 && dz === 0 && dy <= 1) continue;
          if (world.get(x + dx, crownY + dy, z + dz) === AIR) world.setRaw(x + dx, crownY + dy, z + dz, LEAF);
        }
      }
    }
    planted += 1;
  }

  // 8. The far beacon: a stone plinth with girder legs and a lantern crown, the aiming point that
  //    lures a player across the chasm.
  const beaconGround = heights[BEACON_POINT.x + BEACON_POINT.z * WORLD_SIZE_X];
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const x = BEACON_POINT.x + dx;
      const z = BEACON_POINT.z + dz;
      world.setRaw(x, beaconGround, z, STONE);
      for (let y = 1; y <= 12; y += 1) world.setRaw(x, beaconGround + y, z, AIR);
    }
  }
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      world.setRaw(BEACON_POINT.x + dx, beaconGround + 1, BEACON_POINT.z + dz, edge ? STONE : GIRDER);
    }
  }
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    world.setRaw(BEACON_POINT.x + dx, beaconGround + 2, BEACON_POINT.z + dz, TIMBER);
    world.setRaw(BEACON_POINT.x + dx, beaconGround + 3, BEACON_POINT.z + dz, GIRDER);
    world.setRaw(BEACON_POINT.x + dx, beaconGround + 4, BEACON_POINT.z + dz, GIRDER);
  }
  world.setRaw(BEACON_POINT.x, beaconGround + 2, BEACON_POINT.z, GIRDER);
  world.setRaw(BEACON_POINT.x, beaconGround + 3, BEACON_POINT.z, GIRDER);
  world.setRaw(BEACON_POINT.x, beaconGround + 4, BEACON_POINT.z, TIMBER);
  world.setRaw(BEACON_POINT.x, beaconGround + 5, BEACON_POINT.z, LANTERN);

  // 9. A waymark cairn a few steps from the spawn, so the first view has a fixed landmark.
  const markX = SPAWN_POINT.x + 4;
  const markZ = SPAWN_POINT.z - 4;
  const markGround = heights[markX + markZ * WORLD_SIZE_X];
  world.setRaw(markX, markGround + 1, markZ, STONE);
  world.setRaw(markX, markGround + 2, markZ, STONE);
  world.setRaw(markX, markGround + 3, markZ, LANTERN);

  // 10. Hand the playable landmarks to the rest of the game.
  const spawnGround = heights[SPAWN_POINT.x + SPAWN_POINT.z * WORLD_SIZE_X];
  for (let dy = 1; dy <= 2; dy += 1) world.setRaw(SPAWN_POINT.x, spawnGround + dy, SPAWN_POINT.z, AIR);
  world.info = {
    seed,
    spawn: { x: SPAWN_POINT.x + 0.5, y: spawnGround + 1, z: SPAWN_POINT.z + 0.5 },
    beacon: { x: BEACON_POINT.x, y: beaconGround, z: BEACON_POINT.z },
    chasm: { centerX: CHASM_CENTER_X, floorY: chasmFloor },
    crystals,
    oreVeins: veins,
  };
  world.markAllDirty();
  return world.info;
}
