// The five heartstones and the two places that make a run: the forge by the spawn and the beacon on
// the far plateau. This module owns WHERE the finds are and how close the player must stand, and it
// writes the finds into the voxel grid so the mesher and the load rule see them like anything else.
// Placement is deterministic and always on solid rock: a heartstone never floats. Pure simulation.
//
// Sites, in the order the run is built to teach them:
//   1. the ruined tower on the start plateau   (walk in, take it)
//   2. an ember cave crystal under the start plateau
//   3. a ledge halfway down the chasm wall     (build out or down to it)
//   4. a deeper cave seam on the far side
//   5. the far plateau, within sight of the beacon

import { AIR, FORGE, HEARTSTONE, STONE, blockKind } from './blocks.js';
import { BEACON_POINT, CHASM_CENTER_X, SPAWN_POINT } from './worldgen.js';

/** How close a player must stand to take a heartstone, in blocks. */
export const COLLECT_RANGE = 3.4;
/** How close a player must stand to the beacon to hand one over. */
export const DELIVER_RANGE = 5.5;
/** How close a player must stand to a forge to use it. */
export const FORGE_RANGE = 3.4;

const TOWER_HALF = 2;
const TOWER_HEIGHT = 7;

function isSolidGround(world, x, y, z) {
  const below = world.get(x, y - 1, z);
  return below !== AIR && world.solidAt(x, y - 1, z);
}

/** Clear a box to air through the world's edit path (dirty chunks, player-laid rules). */
function clearBox(world, x0, x1, y0, y1, z0, z1) {
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (world.inBounds(x, y, z) && world.get(x, y, z) !== AIR) world.set(x, y, z, AIR);
      }
    }
  }
}

/** The ground height of a column, searched outward from a preferred point. */
function groundNear(world, preferX, preferZ, radius = 10) {
  for (let ring = 0; ring <= radius; ring += 1) {
    for (let dz = -ring; dz <= ring; dz += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const x = preferX + dx;
        const z = preferZ + dz;
        if (!world.inBounds(x, 4, z)) continue;
        const top = world.topSolidY(x, z);
        if (top > 20 && world.solidAt(x, top, z)) return { x, y: top, z };
      }
    }
  }
  return null;
}

/** A flat 5x5 patch of ground with sky above, for the ruined tower. */
function findTowerSite(world, info) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const angle = attempt * 2.399;
    const distance = 13 + (attempt % 6);
    const x = Math.round(SPAWN_POINT.x + Math.cos(angle) * distance);
    const z = Math.round(SPAWN_POINT.z + Math.sin(angle) * distance);
    if (Math.abs(x - CHASM_CENTER_X) < 11) continue;
    if (!world.inBounds(x - 3, 4, z - 3) || !world.inBounds(x + 3, 40, z + 3)) continue;
    if (Math.hypot(x - BEACON_POINT.x, z - BEACON_POINT.z) < 9) continue;
    const base = world.topSolidY(x, z);
    if (base < 22) continue;
    let flat = true;
    for (let dz = -TOWER_HALF; dz <= TOWER_HALF && flat; dz += 1) {
      for (let dx = -TOWER_HALF; dx <= TOWER_HALF; dx += 1) {
        const top = world.topSolidY(x + dx, z + dz);
        if (Math.abs(top - base) > 1) {
          flat = false;
          break;
        }
        for (let y = top + 1; y <= base + TOWER_HEIGHT + 2; y += 1) {
          if (world.get(x + dx, y, z + dz) !== AIR) flat = false;
        }
        if (!flat) break;
      }
    }
    if (flat) return { x, y: base, z };
  }
  const fallback = groundNear(world, info.spawn.x + 12, info.spawn.z - 12, 14);
  return fallback ? { x: fallback.x, y: fallback.y, z: fallback.z } : { x: 22, y: 30, z: 36 };
}

/**
 * A broken stone tower: a 5x5 shell, a doorway, a collapsed corner, and a heartstone standing on
 * the floor inside. Every wall block rests on the one below it, so the ruin is stable as built.
 */
function buildRuinedTower(world, site) {
  const { x, y, z } = site;
  // Level the whole footprint up to the chosen floor height first: on a rolling plateau one corner
  // can sit a block lower, and a wall raised from the average would start with a block of air under
  // it — exactly the floating ruin this game is about not having.
  for (let dz = -TOWER_HALF; dz <= TOWER_HALF; dz += 1) {
    for (let dx = -TOWER_HALF; dx <= TOWER_HALF; dx += 1) {
      const top = world.topSolidY(x + dx, z + dz);
      for (let level = top + 1; level <= y; level += 1) world.set(x + dx, level, z + dz, STONE);
    }
  }
  clearBox(world, x - TOWER_HALF, x + TOWER_HALF, y + 1, y + TOWER_HEIGHT + 1, z - TOWER_HALF, z + TOWER_HALF);
  // Dress the floor so the inside reads as a floor rather than a grass patch.
  for (let dz = -TOWER_HALF + 1; dz <= TOWER_HALF - 1; dz += 1) {
    for (let dx = -TOWER_HALF + 1; dx <= TOWER_HALF - 1; dx += 1) world.set(x + dx, y, z + dz, STONE);
  }
  for (let dz = -TOWER_HALF; dz <= TOWER_HALF; dz += 1) {
    for (let dx = -TOWER_HALF; dx <= TOWER_HALF; dx += 1) {
      if (Math.abs(dx) !== TOWER_HALF && Math.abs(dz) !== TOWER_HALF) continue;
      // Ruined: the north-east corner stops after two courses, and the top course is gone in places.
      const corner = dx === TOWER_HALF && dz === -TOWER_HALF;
      const maxHeight = corner ? 2 : TOWER_HEIGHT - ((dx + dz + 6) % 3 === 0 ? 2 : 0);
      for (let level = 1; level <= maxHeight; level += 1) {
        if (level === TOWER_HEIGHT && (dx + dz) % 2 === 0) continue;
        world.set(x + dx, y + level, z + dz, STONE);
      }
    }
  }
  // The doorway: two blocks of the south wall, centre.
  world.set(x, y + 1, z + TOWER_HALF, AIR);
  world.set(x, y + 2, z + TOWER_HALF, AIR);
  // A fallen lintel outside, so the ruin reads as collapsed rather than unfinished.
  world.set(x - 1, y + 1, z + TOWER_HALF + 1, STONE);
  world.set(x + 1, y + 1, z + TOWER_HALF + 2, STONE);

  const heartX = x;
  const heartY = y + 1;
  const heartZ = z;
  world.set(heartX, heartY, heartZ, HEARTSTONE);
  return { x: heartX, y: heartY, z: heartZ };
}

/**
 * A cave cell: open, with solid rock under it and headroom above, at least six blocks below the
 * surface and away from the chasm cut, touching a wall. Deterministic scan, starting from `prefer`.
 */
function findCaveShelf(world, prefer, { minY = 8, maxY = 26, minDistance = 14 } = {}) {
  let best = null;
  for (let x = 4; x < world.width - 4; x += 1) {
    for (let z = 4; z < world.depth - 4; z += 1) {
      const top = world.topSolidY(x, z);
      if (top < minY + 7) continue;
      if (Math.abs(x - CHASM_CENTER_X) < 4) continue;
      for (let y = Math.max(minY, 6); y <= Math.min(maxY, top - 5); y += 1) {
        if (world.get(x, y, z) !== AIR) continue;
        if (!isSolidGround(world, x, y, z)) continue;
        if (world.get(x, y + 1, z) !== AIR || world.get(x, y + 2, z) !== AIR) continue;
        let wall = 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (world.solidAt(x + dx, y, z + dz)) wall += 1;
        }
        if (wall < 1) continue;
        const distance = Math.hypot(x - prefer.x, z - prefer.z) + Math.abs(y - prefer.y) * 0.5;
        if (distance < minDistance) continue;
        if (!best || distance < best.distance) best = { x, y, z, distance };
        break;
      }
    }
  }
  return best;
}

/** A shelf on the chasm wall: open air with rock beneath, high enough to be a ledge, not the floor. */
function findChasmLedge(world, preferZ) {
  let best = null;
  for (let z = 8; z < world.depth - 8; z += 1) {
    for (let side = -1; side <= 1; side += 2) {
      for (let offset = 4; offset <= 13; offset += 1) {
        const x = CHASM_CENTER_X + side * offset;
        for (let y = 12; y <= 26; y += 1) {
          if (world.get(x, y, z) !== AIR) continue;
          if (!isSolidGround(world, x, y, z)) continue;
          if (world.get(x, y + 1, z) !== AIR || world.get(x, y + 2, z) !== AIR) continue;
          // A ledge is exposed: one side must fall away over the gorge.
          const openSides = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .filter(([dx, dz]) => world.get(x + dx, y - 1, z + dz) === AIR).length;
          if (openSides < 2) continue;
          const distance = Math.abs(z - preferZ) + Math.abs(y - 20) * 0.6;
          if (!best || distance < best.distance) best = { x, y, z, distance };
          break;
        }
      }
    }
  }
  return best;
}

/** The forge: one block of worked stone with coals in it, a few steps from the spawn cairn. */
function placeForge(world, info) {
  const spot = groundNear(world, Math.round(info.spawn.x) + 3, Math.round(info.spawn.z) + 3, 8);
  const base = spot ?? { x: Math.round(info.spawn.x) + 3, y: Math.round(info.spawn.y) - 1, z: Math.round(info.spawn.z) + 3 };
  const forge = { x: base.x, y: base.y + 1, z: base.z };
  // A slab to stand the forge on, so it is never a block perched on a slope.
  world.set(forge.x, base.y, forge.z, STONE);
  world.set(forge.x, forge.y, forge.z, FORGE);
  world.set(forge.x + 1, forge.y, forge.z, AIR);
  world.set(forge.x, forge.y, forge.z + 1, AIR);
  info.forge = { x: forge.x + 0.5, y: forge.y + 0.5, z: forge.z + 0.5 };
  return forge;
}

/**
 * Put the five finds, the ruined tower and the forge into a generated world. Returns the sites in
 * teaching order plus the forge cell, and fills `info.heartstones` / `info.forge`.
 */
export function placeHeartstones(world, info) {
  const sites = [];

  const towerSite = findTowerSite(world, info);
  const towerHeart = buildRuinedTower(world, towerSite);
  sites.push({ id: 'tower', label: 'The ruined tower', place: 'ruined tower', ...towerHeart });

  /** A last-resort find on open ground, so a seed can never ship fewer than five heartstones. */
  function groundSite(prefer, id, label, place) {
    const spot = groundNear(world, prefer.x, prefer.z, 16) ?? { x: prefer.x, y: 30, z: prefer.z };
    const cell = { x: spot.x, y: spot.y + 1, z: spot.z };
    world.set(cell.x, cell.y, cell.z, HEARTSTONE);
    sites.push({ id, label, place, ...cell });
  }

  const caveA = findCaveShelf(world, info.spawn, { minY: 8, maxY: 24, minDistance: 10 });
  if (caveA) {
    world.set(caveA.x, caveA.y, caveA.z, HEARTSTONE);
    sites.push({ id: 'cave-east', label: 'An ember cave', place: 'cave', x: caveA.x, y: caveA.y, z: caveA.z });
  } else {
    groundSite({ x: info.spawn.x - 9, z: info.spawn.z - 7 }, 'cave-east', 'An ember cave', 'cave');
  }

  const ledge = findChasmLedge(world, info.spawn.z + 6);
  if (ledge) {
    world.set(ledge.x, ledge.y, ledge.z, HEARTSTONE);
    sites.push({ id: 'ledge', label: 'A chasm ledge', place: 'ledge', x: ledge.x, y: ledge.y, z: ledge.z });
  } else {
    groundSite({ x: CHASM_CENTER_X - 9, z: info.spawn.z + 6 }, 'ledge', 'A chasm ledge', 'ledge');
  }

  const caveB = findCaveShelf(world, { x: CHASM_CENTER_X + 22, y: 12, z: 40 }, { minY: 8, maxY: 22, minDistance: 18 });
  if (caveB) {
    world.set(caveB.x, caveB.y, caveB.z, HEARTSTONE);
    sites.push({ id: 'cave-far', label: 'A deep seam', place: 'cave', x: caveB.x, y: caveB.y, z: caveB.z });
  } else {
    groundSite({ x: CHASM_CENTER_X + 15, z: 40 }, 'cave-far', 'A deep seam', 'cave');
  }

  const plateauSpot = groundNear(world, info.beacon.x - 8, info.beacon.z + 7, 9);
  const plateau = plateauSpot ?? { x: info.beacon.x - 8, y: info.beacon.y, z: info.beacon.z + 7 };
  const plateauCell = { x: plateau.x, y: plateau.y + 1, z: plateau.z };
  world.set(plateauCell.x, plateauCell.y, plateauCell.z, HEARTSTONE);
  sites.push({ id: 'plateau', label: 'The far plateau', place: 'far plateau', ...plateauCell });

  const forge = placeForge(world, info);
  for (const site of sites) site.collected = false;
  info.heartstones = sites;
  return { sites, forge };
}

/**
 * The target the compass points at: the nearest find still out in the world, or the beacon once
 * everything has been picked up, or null when the run is already won.
 */
export function nextObjective(sites, playerPosition, beacon, { delivered = 0, deliveredToWin = 5 } = {}) {
  if (delivered >= deliveredToWin) return null;
  let nearest = null;
  for (const site of sites) {
    if (site.collected) continue;
    const distance = Math.hypot(site.x + 0.5 - playerPosition.x, site.y + 0.5 - playerPosition.y, site.z + 0.5 - playerPosition.z);
    if (!nearest || distance < nearest.distance) nearest = { ...site, distance, kind: 'heartstone' };
  }
  if (nearest) return nearest;
  return {
    kind: 'beacon',
    label: 'The Beacon',
    x: beacon.x,
    y: beacon.y + 1,
    z: beacon.z,
    distance: Math.hypot(beacon.x - playerPosition.x, beacon.y - playerPosition.y, beacon.z - playerPosition.z),
  };
}

/** The nearest uncollected heartstone within reach of the player, or null. */
export function heartstoneInReach(sites, playerPosition) {
  let best = null;
  for (const site of sites) {
    if (site.collected) continue;
    const distance = Math.hypot(site.x + 0.5 - playerPosition.x, site.y + 0.5 - playerPosition.y, site.z + 0.5 - playerPosition.z);
    if (distance > COLLECT_RANGE) continue;
    if (!best || distance < best.distance) best = { site, distance };
  }
  return best ? best.site : null;
}

/** Take a find out of the world and mark it collected. Returns the site, or null if out of reach. */
export function collectHeartstone(world, sites, playerPosition) {
  const site = heartstoneInReach(sites, playerPosition);
  if (!site) return null;
  world.set(site.x, site.y, site.z, AIR);
  site.collected = true;
  return site;
}

/** Whether the player is standing close enough to the beacon to hand a heartstone over. */
export function atBeacon(beacon, playerPosition) {
  return Math.hypot(beacon.x - playerPosition.x, beacon.y - playerPosition.y, beacon.z - playerPosition.z) <= DELIVER_RANGE;
}

/** Whether the player is standing close enough to the forge to work it. */
export function atForge(forge, playerPosition) {
  if (!forge) return false;
  return Math.hypot(forge.x - playerPosition.x, forge.y - playerPosition.y, forge.z - playerPosition.z) <= FORGE_RANGE;
}

/** The five finds, in plain words, for the objective card and the victory screen. */
export function siteSummary(sites) {
  return sites.map((site) => `${blockKind(HEARTSTONE).name} — ${site.label}${site.collected ? ' (taken)' : ''}`);
}
