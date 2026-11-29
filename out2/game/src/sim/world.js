// The voxel grid: 96 x 64 x 96 block ids in one flat Uint8Array, cut into 16-cube chunks for
// meshing. Writing a cell marks its own chunk and every neighbour chunk across a touched face, so
// the renderer rebuilds exactly what changed. Storage and bookkeeping only — no three.js.

import { AIR, BEDROCK, isOpaque, isSolid } from './blocks.js';

export const WORLD_SIZE_X = 96;
export const WORLD_SIZE_Y = 64;
export const WORLD_SIZE_Z = 96;
export const CHUNK_SIZE = 16;
export const CHUNKS_X = WORLD_SIZE_X / CHUNK_SIZE;
export const CHUNKS_Y = WORLD_SIZE_Y / CHUNK_SIZE;
export const CHUNKS_Z = WORLD_SIZE_Z / CHUNK_SIZE;

/** Set key for a chunk coordinate. */
export function chunkKey(cx, cy, cz) {
  return `${cx},${cy},${cz}`;
}

/** Which chunk holds a block. */
export function chunkOf(x, y, z) {
  return [Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
}

/**
 * Allocate the grid. World generation lives in worldgen.js; this object owns storage, bounds, the
 * natural/laid flag per cell, dirty chunk bookkeeping and the world info record.
 */
export function createWorld(seed) {
  const data = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Y * WORLD_SIZE_Z);
  // 1 where the cell still holds generated rock. Natural terrain acts as one cast mass under load;
  // anything the player lays follows the strict span budgets instead.
  const natural = new Uint8Array(data.length);
  // Visual dip under a proof-load mule, in blocks (0 to -0.18). Never read by the load field: this
  // is the deck's response to cargo, not a change in what holds it up.
  const sag = new Float32Array(data.length);
  const dirty = new Set();
  const info = { seed, spawn: { x: 24, y: 32, z: 48 }, beacon: null, chasm: null };

  const indexOf = (x, y, z) => x + WORLD_SIZE_X * (z + WORLD_SIZE_Z * y);

  function inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < WORLD_SIZE_X && y < WORLD_SIZE_Y && z < WORLD_SIZE_Z;
  }

  /** Read a cell. Below the floor reads as understone; past the sides or roof reads as air. */
  function get(x, y, z) {
    if (y < 0) return BEDROCK;
    if (x < 0 || z < 0 || x >= WORLD_SIZE_X || z >= WORLD_SIZE_Z || y >= WORLD_SIZE_Y) return AIR;
    return data[indexOf(x, y, z)];
  }

  /** Queue a cell's own chunk and any chunk whose faces that cell touches. */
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

  /** Lay a block and queue the meshes. Off-grid writes are ignored; returns whether it stuck. */
  function set(x, y, z, id) {
    if (!inBounds(x, y, z)) return false;
    const at = indexOf(x, y, z);
    if (data[at] === id) return true;
    data[at] = id;
    natural[at] = 0;
    sag[at] = 0;
    markDirtyNear(x, y, z);
    return true;
  }

  /** Bulk write for generation: no dirty flags, and the cell counts as natural rock. */
  function setRaw(x, y, z, id) {
    if (!inBounds(x, y, z)) return;
    const at = indexOf(x, y, z);
    data[at] = id;
    natural[at] = id === AIR ? 0 : 1;
  }

  /** Did this cell keep whatever the generator placed there? */
  function naturalAt(x, y, z) {
    if (!inBounds(x, y, z)) return false;
    return natural[indexOf(x, y, z)] === 1;
  }

  /** Queue every chunk: the first build, or a wholesale edit. */
  /** How far this cell's mesh is dipped by a proof load. */
  function sagAt(x, y, z) {
    if (!inBounds(x, y, z)) return 0;
    return sag[indexOf(x, y, z)];
  }

  /** Dip or lift a cell's mesh a little; queues a rebuild only when the amount actually moves. */
  function setSag(x, y, z, amount) {
    if (!inBounds(x, y, z)) return;
    const at = indexOf(x, y, z);
    const next = Math.max(-0.18, Math.min(0, amount));
    if (Math.abs(sag[at] - next) < 0.004) return;
    sag[at] = next;
    markDirtyNear(x, y, z);
  }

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
      const [cx, cy, cz] = key.split(',');
      list.push([Number(cx), Number(cy), Number(cz)]);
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

  /** Highest solid cell in a column, or -1 when the column is empty. */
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
    sagAt,
    setSag,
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
