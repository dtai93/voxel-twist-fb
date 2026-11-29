// The voxel grid: a 96 x 64 x 96 box of block ids in one flat Uint8Array, addressed by block
// coordinates and cut into 16-cube chunks for meshing. Writing a block marks that chunk (and any
// neighbour chunk across the face it touches) as needing a new mesh. Pure data, no three.js.

import { AIR, BEDROCK, isOpaque, isSolid } from './blocks.js';

export const WORLD_SIZE_X = 96;
export const WORLD_SIZE_Y = 64;
export const WORLD_SIZE_Z = 96;
export const CHUNK_SIZE = 16;
export const CHUNKS_X = WORLD_SIZE_X / CHUNK_SIZE;
export const CHUNKS_Y = WORLD_SIZE_Y / CHUNK_SIZE;
export const CHUNKS_Z = WORLD_SIZE_Z / CHUNK_SIZE;

/** Map key for a chunk coordinate. */
export function chunkKey(cx, cy, cz) {
  return `${cx},${cy},${cz}`;
}

/** Which chunk holds a block. */
export function chunkOf(x, y, z) {
  const size = CHUNK_SIZE;
  return [Math.floor(x / size), Math.floor(y / size), Math.floor(z / size)];
}

/**
 * Allocate the grid. World generation lives in sim/worldgen.js; this object only owns storage,
 * bounds, the natural/laid flag per cell, chunk dirty bookkeeping and the world's info record.
 */
export function createWorld(seed) {
  const data = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
  // 1 where the cell still holds generated rock. Generated terrain behaves as one monolith under
  // load; anything the player lays down follows the strict span budgets instead.
  const natural = new Uint8Array(data.length);
  const dirty = new Set();
  const info = { seed, spawn: { x: 24, y: 32, z: 48 }, beacon: null, chasm: null };

  const indexOf = (x, y, z) => x + WORLD_SIZE_X * (z + WORLD_SIZE_Z * y);

  function inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < WORLD_SIZE_X && y < WORLD_SIZE_Y && z < WORLD_SIZE_Z;
  }

  /** Read a cell. Below the floor reads as bedrock; past the sides and roof reads as air. */
  function get(x, y, z) {
    if (y < 0) return BEDROCK;
    if (x < 0 || z < 0 || x >= WORLD_SIZE_X || z >= WORLD_SIZE_Z || y >= WORLD_SIZE_Y) return AIR;
    return data[indexOf(x, y, z)];
  }

  /** Queue the own chunk of a cell and every chunk whose faces it touches. */
  function markDirtyNear(x, y, z) {
    const lx = x % CHUNK_SIZE;
    const ly = y % CHUNK_SIZE;
    const lz = z % CHUNK_SIZE;
    const [cx, cy, cz] = chunkOf(x, y, z);
    dirty.add(chunkKey(cx, cy, cz));
    if (lx === 0 && cx > 0) dirty.add(chunkKey(cx - 1, cy, cz));
    if (lx === CHUNK_SIZE - 1 && cx < CHUNKS_X - 1) dirty.add(chunkKey(cx + 1, cy, cz));
    if (ly === 0 && cy > 0) dirty.add(chunkKey(cx, cy - 1, cz));
    if (ly === CHUNK_SIZE - 1 && cy < CHUNKS_Y - 1) dirty.add(chunkKey(cx, cy + 1, cz));
    if (lz === 0 && cz > 0) dirty.add(chunkKey(cx, cy, cz - 1));
    if (lz === CHUNK_SIZE - 1 && cz < CHUNKS_Z - 1) dirty.add(chunkKey(cx, cy, cz + 1));
  }

  /** Lay a block and queue the meshes. A cell outside the grid is ignored; returns whether it stuck. */
  function set(x, y, z, id) {
    if (!inBounds(x, y, z)) return false;
    const at = indexOf(x, y, z);
    if (data[at] === id) return true;
    data[at] = id;
    natural[at] = 0;
    markDirtyNear(x, y, z);
    return true;
  }

  /** Bulk write for world generation: no dirty flags, and the cell counts as natural rock. */
  function setRaw(x, y, z, id) {
    if (!inBounds(x, y, z)) return;
    const at = indexOf(x, y, z);
    data[at] = id;
    natural[at] = id === AIR ? 0 : 1;
  }

  /** Did this cell keep the block the generator placed there? */
  function naturalAt(x, y, z) {
    if (!inBounds(x, y, z)) return false;
    return natural[indexOf(x, y, z)] === 1;
  }

  /** Queue every chunk (first build, or a wholesale edit). */
  function markAllDirty() {
    for (let cy = 0; cy < CHUNKS_Y; cy += 1) {
      for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
        for (let cx = 0; cx < CHUNKS_X; cx += 1) dirty.add(chunkKey(cx, cy, cz));
      }
    }
  }

  /** Drain the dirty set as [cx, cy, cz] triples. */
  function takeDirtyChunks() {
    const list = [];
    for (const key of dirty) {
      const parts = key.split(',');
      list.push([Number(parts[0]), Number(parts[1]), Number(parts[2])]);
    }
    dirty.clear();
    return list;
  }

  function solidAt(x, y, z) {
        return isSolid(get(x, y, z));
  }

  function opaqueAt(x, y, z) {
    return isOpaque(get(x, y, z));
  }

  /** Highest solid cell in a column, or -1 for an empty column. */
  function topSolidY(x, z) {
    for (let y = WORLD_SIZE_Y - 1; y >= 0; y -= 1) if (solidAt(x, y, z)) return y;
    return -1;
  }

  return {
    seed,
    data,
    natural,
    info,
    get,
    set,
    setRaw,
    naturalAt,
    inBounds,
    indexOf,
    markAllDirty,
    markDirtyNear,
    takeDirtyChunks,
    solidAt,
    opaqueAt,
    topSolidY,
    width: WORLD_SIZE_X,
    height: WORLD_SIZE_Y,
    depth: WORLD_SIZE_Z,
    chunkSize: CHUNK_SIZE,
    dirtyCount: () => dirty.size,
  };
}
