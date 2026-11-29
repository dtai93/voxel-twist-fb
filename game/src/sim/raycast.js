// Voxel ray traversal (Amanatides & Woo). Walk the grid cell by cell from the eye and stop on the
// first block that is not air; report which face we came in through so mining and placing agree.
// Pure simulation, so the Node tests can aim without a browser.

import { AIR } from './blocks.js';

/**
 * Trace a ray through the block grid. `origin` and `direction` are {x, y, z}; the direction is
 * normalised here. Returns the touched block, its entered face normal and the distance, or null.
 *
 * @returns {{x: number, y: number, z: number, nx: number, ny: number, nz: number,
 *            block: number, distance: number} | null}
 */
export function raycastVoxel(world, origin, direction, maxDistance = 6) {
  const len = Math.hypot(direction.x, direction.y, direction.z) || 1;
  const dx = direction.x / len;
  const dy = direction.y / len;
  const dz = direction.z / len;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const sz = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  // Distance the ray covers to cross a whole cell on each axis.
  const dxCell = sx === 0 ? Infinity : Math.abs(1 / dx);
  const dyCell = sy === 0 ? Infinity : Math.abs(1 / dy);
  const dzCell = sz === 0 ? Infinity : Math.abs(1 / dz);

  // Distance to the first cell boundary on each axis.
  let nextX = sx === 0 ? Infinity : (sx > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(dx);
  let nextY = sy === 0 ? Infinity : (sy > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(dy);
  let nextZ = sz === 0 ? Infinity : (sz > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(dz);

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let distance = 0;

  while (distance <= maxDistance) {
    const block = world.get(x, y, z);
    if (block !== AIR) return { x, y, z, nx, ny, nz, block, distance };

    if (nextX <= nextY && nextX <= nextZ) {
      x += sx;
      distance = nextX;
      nextX += dxCell;
      nx = -sx;
      ny = 0;
      nz = 0;
    } else if (nextY <= nextZ) {
      y += sy;
      distance = nextY;
      nextY += dyCell;
      nx = 0;
      ny = -sy;
      nz = 0;
    } else {
      z += sz;
      distance = nextZ;
      nextZ += dzCell;
      nx = 0;
      ny = 0;
      nz = -sz;
    }
  }
  return null;
}
