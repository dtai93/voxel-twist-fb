// Voxel ray traversal (Amanatides & Woo). Step the grid from the eye, cell by cell, and stop at the
// first block that is not air; report the face that was entered so mining and placing agree. Pure
// simulation, so the Node tests can aim without a browser.

import { AIR } from './blocks.js';

/**
 * Trace a ray through the block grid. `origin` and `direction` are {x, y, z}; the direction is
 * normalised here. Returns the touched block with its entered face normal and the distance, or null.
 *
 * @returns {{x: number, y: number, z: number, nx: number, ny: number, nz: number,
 *            block: number, distance: number} | null}
 */
export function raycastVoxel(world, origin, direction, maxDistance = 6) {
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
  const dx = direction.x / length;
  const dy = direction.y / length;
  const dz = direction.z / length;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  // Distance travelled while crossing one whole cell on each axis.
  const strideX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const strideY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const strideZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  // Distance to the first cell boundary on each axis.
  let nextX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(dx);
  let nextY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(dy);
  let nextZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(dz);

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let distance = 0;

  while (distance <= maxDistance) {
    const block = world.get(x, y, z);
    if (block !== AIR) return { x, y, z, nx, ny, nz, block, distance };

    if (nextX <= nextY && nextX <= nextZ) {
      x += stepX;
      distance = nextX;
      nextX += strideX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (nextY <= nextZ) {
      y += stepY;
      distance = nextY;
      nextY += strideY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      distance = nextZ;
      nextZ += strideZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }
  return null;
}
