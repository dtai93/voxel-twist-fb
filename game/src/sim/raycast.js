// A voxel raycast (Amanatides & Woo's grid traversal): walk the ray cell by cell and stop at the
// first block that is not air. Pure simulation, so both the game and a Node test can use it.

import { AIR } from './blocks.js';

/**
 * Cast a ray through the block grid. `origin` and `direction` are {x, y, z}; the direction is
 * normalised here. Returns the first non-air block and the face it was entered through, or null.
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

  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(dx);
  let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(dy);
  let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(dz);

  let normalX = 0;
  let normalY = 0;
  let normalZ = 0;
  let distance = 0;

  while (distance <= maxDistance) {
    const block = world.get(x, y, z);
    if (block !== AIR) {
      return { x, y, z, nx: normalX, ny: normalY, nz: normalZ, block, distance };
    }
    if (maxX <= maxY && maxX <= maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normalX = -stepX;
      normalY = 0;
      normalZ = 0;
    } else if (maxY <= maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normalX = 0;
      normalY = -stepY;
      normalZ = 0;
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normalX = 0;
      normalY = 0;
      normalZ = -stepZ;
    }
  }
  return null;
}
