// LOADSTONE's valley, carved deterministically from a seed: mountains ringing a rolling plateau,
// split west from east by a sheer-sided chasm, with caves, ore veins, glowing lanterns, stands of
// timber and a beacon tower across the gap. Pure simulation: same seed, same world, every time.

import { AIR, BARK, BEDROCK, DIRT, GIRDER, GRASS, LANTERN, LEAF, ORE, STONE, TIMBER } from './blocks.js';
import { createNoise } from './noise.js';
import { createRng } from './rng.js';
import { WORLD_SIZE_X, WORLD_SIZE_Y, WORLD_SIZE_Z } from './world.js';

/** The chasm runs the whole z length of the valley around this x. */
export const CHASM_CENTER_X = 51;
/** Both plateaus are levelled near this height, so the canyon walls read as cliffs. */
export const PLATEAU_HEIGHT = 30;
/** Player start, and the far plateau where the beacon stands. */
export const SPAWN_POINT = { x: 22, z: 48 };
export const BEACON_POINT = { x: 70, z: 48 };

const CAVE_THRESHOLD = 0.655;
const CHASM_FLOOR_Y = 4;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Let a height relax toward `target` within `radius` blocks of a point. */
function levelAround(height, x, z, cx, cz, radius, target) {
  const distance = Math.hypot(x - cx, z - cz);
  if (distance >= radius) return height;
  const weight = 1 - smoothstep(radius * 0.35, radius, distance);
  return height + (target - height) * weight;
}

/** Half width of the chasm at a z: jagged, wide enough to read as a canyon rather than a ditch. */
function chasmHalfWidth(z, noise) {
  return 5.2 + noise.noise2(z * 0.055, 4.2) * 3;
}

/**
 * Build a world in place: terrain, chasm, caves, minerals, flora, landmarks. Fills world.info
 * (spawn, beacon, chasm shape, lantern finds, vein count) and marks every chunk dirty.
 */
export function generateWorld(world, seed = world.seed) {
  const noise = createNoise(seed);
  const rng = createRng(seed);
  const heights = new Int16Array(WORLD_SIZE_X * WORLD_SIZE_Z);
  const heightAt = (x, z) =>
    heights[clamp(x, 0, WORLD_SIZE_X - 1) + clamp(z, 0, WORLD_SIZE_Z - 1) * WORLD_SIZE_X];

  /** Raw mountain-valley height at a column, before levelling. */
  function rawHeight(x, z) {
    const broad = noise.fbm2(x * 0.028, z * 0.028, 4);
    const detail = noise.fbm2(x * 0.085, z * 0.085, 2);
    const edge = Math.min(x, WORLD_SIZE_X - 1 - x, z, WORLD_SIZE_Z - 1 - z);
    const mountain =
      Math.pow(clamp(1 - edge / 30, 0, 1), 1.5) * (8 + noise.ridge2(x * 0.03, z * 0.03, 4) * 22);
    return 24 + broad * 7 + detail * 2 + mountain;
  }

  // 1. Surface heights: rolling floor, mountains at every edge, levelled at spawn and at the tower.
  for (let z = 0; z < WORLD_SIZE_Z; z += 1) {
    for (let x = 0; x < WORLD_SIZE_X; x += 1) {
      let height = rawHeight(x, z);
      height = levelAround(height, x, z, SPAWN_POINT.x, SPAWN_POINT.z, 16, PLATEAU_HEIGHT);
      height = levelAround(height, x, z, BEACON_POINT.x, BEACON_POINT.z, 13, PLATEAU_HEIGHT);
      heights[x + z * WORLD_SIZE_X] = Math.round(clamp(height, 8, WORLD_SIZE_Y - 14));
    }
  }

  // 2. Ground columns: bedrock base, stone body, a loam crust, a sod cap.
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

  // 3. The chasm. The gorge narrows as it deepens, stepping in ledges rather than one flat slab,
  //    and it never overhangs, so no rock is left hanging over the drop.
  for (let z = 0; z < WORLD_SIZE_Z; z += 1) {
    const baseHalf = chasmHalfWidth(z, noise);
    const reach = Math.ceil(baseHalf) + 1;
    for (let x = Math.floor(CHASM_CENTER_X - reach); x <= Math.ceil(CHASM_CENTER_X + reach); x += 1) {
      if (x < 0 || x >= WORLD_SIZE_X) continue;
      const top = heightAt(x, z);
      for (let y = CHASM_FLOOR_Y + 1; y <= top + 3; y += 1) {
        const rise = clamp((y - CHASM_FLOOR_Y) / 16, 0, 1);
        const half = baseHalf * (0.38 + 0.62 * rise);
        if (Math.abs(x - CHASM_CENTER_X) > half) continue;
        world.setRaw(x, y, z, AIR);
      }
      for (let y = 2; y <= CHASM_FLOOR_Y; y += 1) {
        if (Math.abs(x - CHASM_CENTER_X) > baseHalf) continue;
        world.setRaw(x, y, z, y === CHASM_FLOOR_Y ? STONE : BEDROCK);
      }
    }
  }
  // Rubble and dropped lantern crystals on the narrow canyon floor.
  for (let z = 2; z < WORLD_SIZE_Z - 2; z += 3) {
    if (!rng.chance(0.6)) continue;
    const floorHalf = Math.max(1, Math.round(chasmHalfWidth(z, noise) * 0.42) - 1);
    const x = Math.round(CHASM_CENTER_X + rng.range(-floorHalf, floorHalf));
    world.setRaw(x, CHASM_FLOOR_Y + 1, z, rng.chance(0.3) ? LANTERN : STONE);
  }

  // 4. Caves: two stacked noise fields cut tunnels below the crust, always leaving four blocks of
  //    roof so the surface never breaks open.
  for (let z = 1; z < WORLD_SIZE_Z - 1; z += 1) {
    for (let x = 1; x < WORLD_SIZE_X - 1; x += 1) {
      const top = heightAt(x, z);
      for (let y = 6; y <= top - 4; y += 1) {
        if (Math.abs(x - CHASM_CENTER_X) < 1) continue;
        if (noise.fbm3(x * 0.075, y * 0.1, z * 0.075, 3) > CAVE_THRESHOLD) world.setRaw(x, y, z, AIR);
      }
    }
  }

  // 4b. Gorge cliff faces: ore seams and lanterns, converted only from stone that already touches
  //     open air, so nothing is ever placed floating.
  for (let z = 2; z < WORLD_SIZE_Z - 2; z += 1) {
    const top = heightAt(CHASM_CENTER_X, z);
    for (let x = CHASM_CENTER_X - 12; x <= CHASM_CENTER_X + 12; x += 1) {
      for (let y = 6; y < top + 2; y += 1) {
        if (world.get(x, y, z) !== STONE) continue;
        const exposed =
          world.get(x + 1, y, z) === AIR ||
          world.get(x - 1, y, z) === AIR ||
          world.get(x, y, z + 1) === AIR ||
          world.get(x, y, z - 1) === AIR ||
          world.get(x, y + 1, z) === AIR ||
          world.get(x, y - 1, z) === AIR;
        if (!exposed) continue;
        if (y > 8 && y < 20 && rng.chance(0.009)) world.setRaw(x, y, z, LANTERN);
        else if (y < 21 && rng.chance(0.022)) world.setRaw(x, y, z, ORE);
      }
    }
  }

  // 5. Ore veins in the stone: short blobs, so they read as deposits rather than speckle.
  let veins = 0;
  for (let attempt = 0; attempt < 900 && veins < 70; attempt += 1) {
    const x = rng.between(3, WORLD_SIZE_X - 4);
    const z = rng.between(3, WORLD_SIZE_Z - 4);
    const top = heightAt(x, z);
    if (top < 16) continue;
    const y = rng.between(6, top - 6);
    if (world.get(x, y, z) !== STONE) continue;
    const size = rng.between(3, 7);
    for (let blob = 0; blob < size; blob += 1) {
      const ox = x + rng.between(-1, 1);
      const oy = y + rng.between(-1, 1);
      const oz = z + rng.between(-1, 1);
      if (world.get(ox, oy, oz) === STONE) world.setRaw(ox, oy, oz, ORE);
    }
    veins += 1;
  }

  // 6. Lantern clusters on cave walls: the only light underground, and a reason to go in.
  const crystals = [];
  for (let attempt = 0; attempt < 2600 && crystals.length < 14; attempt += 1) {
    const x = rng.between(5, WORLD_SIZE_X - 6);
    const z = rng.between(5, WORLD_SIZE_Z - 6);
    const top = heightAt(x, z);
    if (top < 20) continue;
    const y = rng.between(8, Math.min(top - 5, 26));
    if (world.get(x, y, z) !== AIR) continue;
    let againstWall = false;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      if (world.get(x + dx, y + dy, z + dz) === STONE) againstWall = true;
    }
    if (!againstWall) continue;
    crystals.push({ x, y, z });
    world.setRaw(x, y, z, LANTERN);
    for (let extra = 0; extra < rng.between(1, 3); extra += 1) {
      const ox = x + rng.between(-1, 1);
      const oy = y + rng.between(-1, 1);
      const oz = z + rng.between(-1, 1);
      if (world.get(ox, oy, oz) === AIR) world.setRaw(ox, oy, oz, LANTERN);
    }
  }

  // 7. Timber stands, kept off the chasm lip and away from the landmarks.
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
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      slope = Math.max(slope, Math.abs(heightAt(x + dx, z + dz) - top));
    }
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
          if (world.get(x + dx, crownY + dy, z + dz) === AIR) {
            world.setRaw(x + dx, crownY + dy, z + dz, LEAF);
          }
        }
      }
    }
    planted += 1;
  }

  // 8. The beacon: a stone plinth with girder legs and a lantern crown, the lure across the chasm.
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
      const rim = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      world.setRaw(BEACON_POINT.x + dx, beaconGround + 1, BEACON_POINT.z + dz, rim ? STONE : GIRDER);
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

  // 9. A waymark cairn near the spawn, so the first view has a fixed landmark.
  const markX = SPAWN_POINT.x + 4;
  const markZ = SPAWN_POINT.z - 4;
  const markGround = heights[markX + markZ * WORLD_SIZE_X];
  world.setRaw(markX, markGround + 1, markZ, STONE);
  world.setRaw(markX, markGround + 2, markZ, STONE);
  world.setRaw(markX, markGround + 3, markZ, LANTERN);

  // 10. Hand the landmarks to the rest of the game and open the spawn cell.
  const spawnGround = heights[SPAWN_POINT.x + SPAWN_POINT.z * WORLD_SIZE_X];
  for (let dy = 1; dy <= 2; dy += 1) world.setRaw(SPAWN_POINT.x, spawnGround + dy, SPAWN_POINT.z, AIR);
  world.info = {
    seed,
    spawn: { x: SPAWN_POINT.x + 0.5, y: spawnGround + 1, z: SPAWN_POINT.z + 0.5 },
    beacon: { x: BEACON_POINT.x, y: beaconGround, z: BEACON_POINT.z },
    chasm: { centerX: CHASM_CENTER_X, floorY: CHASM_FLOOR_Y },
    crystals,
    oreVeins: veins,
  };
  world.markAllDirty();
  return world.info;
}
