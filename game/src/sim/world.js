// The voxel grid: a 96 x 64 x 96 slab of block ids in one flat Uint8Array, read and written by
// block coordinates, split into 16 cubed chunks for meshing. The world marks which chunks need a
// new mesh whenever a block changes, including the neighbour across a chunk border. Pure data
// structure: no three.js, no DOM.

import { AIR, BEDROCK, isOpaque, isSolid } from './blocks.js';

export const WORLD_SIZE_X = 96;
export const WORLD_SIZE_Y = 64;
export const WORLD_SIZE_Z = 96;
export const CHUNK_SIZE = 16;
export const CHUNKS_X = WORLD_SIZE_X / CHUNK_SIZE;
export const CHUNKS_Y = WORLD_SIZE_Y / CHUNK_SIZE;
export const CHUNKS_Z = WORLD_SIZE_Z / CHUNK_SIZE;

/** The key a chunk is stored under in a map or a dirty set. */
export function chunkKey(cx, cy, cz) {
  return `${cx},${cy},${cz}`;
}

/** The chunk a block belongs to. */
export function chunkOf(x, y, z) {
  return [
    Math.floor(x / CHUNK_SIZE),
    Math.floor(y / CHUNK_SIZE),
    Math.floor(z / CHUNK_SIZE),
  ];
}

/**
 * Create the block grid for `seed`. Generation is separate (sim/worldgen.js) so the storage stays
 * small: this only owns the array, bounds rules, chunk bookkeeping and the info the generator fills in.
 */
export function createWorld(seed) {
  const data = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
  // Which cells are untouched world generation. Natural rock is monolithic: it carries load through
  // itself almost without loss, while anything the player puts down obeys the stricter span rules.
  const natural = new Uint8Array(data.length);
  const dirty = new Set();
  const info = { seed, spawn: { x: 24, y: 32, z: 48 }, beacon: null, chasm: null };

  const indexOf = (x, y, z) => x + WORLD_SIZE_X * (z + WORLD_SIZE_Z * y);

  function inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < WORLD_SIZE_X && y < WORLD_SIZE_Y && z < WORLD_SIZE_Z;
  }

  /** The block at a cell; underground below the world reads as bedrock, open air beyond its sides. */
  function get(x, y, z) {
    if (y < 0) return BEDROCK;
    if (x < 0 || z < 0 || x >= WORLD_SIZE_X || z >= WORLD_SIZE_Z || y >= WORLD_SIZE_Y) return AIR;
    return data[indexOf(x, y, z)];
  }

  /** Mark the chunk holding a block, plus any chunk across a border the block touches. */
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

  /** Write a block and queue the affected chunk meshes. Returns false outside the world. */
  function set(x, y, z, id) {
    if (!inBounds(x, y, z)) return false;
    const at = indexOf(x, y, z);
    if (data[at] === id) return true;
    data[at] = id;
    natural[at] = 0;
    markDirtyNear(x, y, z);
    return true;
  }

  /** Write a block without touching the dirty set: world generation's bulk pass. */
  function setRaw(x, y, z, id) {
    if (!inBounds(x, y, z)) return;
    const at = indexOf(x, y, z);
    data[at] = id;
    natural[at] = id === AIR ? 0 : 1;
  }

  /** Whether a cell still holds the block world generation put there. */
  function naturalAt(x, y, z) {
    if (!inBounds(x, y, z)) return false;
    return natural[indexOf(x, y, z)] === 1;
  }

  function markAllDirty() {
    for (let cy = 0; cy < CHUNKS_Y; cy += 1) {
      for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
        for (let cx = 0; cx < CHUNKS_X; cx += 1) dirty.add(chunkKey(cx, cy, cz));
      }
    }
  }

  /** Every chunk waiting for a new mesh, as [cx, cy, cz] triples; clears the queue. */
  function takeDirtyChunks() {
    const list = [];
    for (const key of dirty) {
      const [cx, cy, cz] = key.split(',').map(Number);
      list.push([cx, cy, cz]);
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

  /** The highest solid block in a column, or -1 when the column is open. */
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
