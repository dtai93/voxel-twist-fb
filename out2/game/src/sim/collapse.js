// Turning lost stability into motion.
//
// After an edit the load field is re-solved only around that edit (sim/stability.js); every cell
// that comes out unsupported leaves the grid and becomes a piece of debris with its own velocity.
// Debris can hit the player, and when it lands it either settles as rubble (if that spot would hold
// it) or shatters into dust. Mining a pillar therefore drops what it carried, and that fall can
// shake the next block loose: the cascade repeats until the region agrees with itself again.
//
// Work is budgeted: at most COLLAPSE_BUDGET blocks leave the world per step and the rest wait in a
// pending set, so a big failure never blows a frame. Cells and hashes are ordered, so identical
// edits always collapse identically.

import { AIR, GLASS, LANTERN, LEAF, blockKind } from './blocks.js';
import { blockOverlapsPlayer } from './player.js';
import {
  UNSUPPORTED_BELOW,
  cellFromIndex,
  computeAllStability,
  predictStability,
  recomputeStability,
  scanUnsupported,
} from './stability.js';

/** Blocks removed per simulation step; leftover falling cells wait for the next step. */
export const COLLAPSE_BUDGET = 220;
/** Debris pieces allowed in the air at once; any beyond this shatter on the spot. */
export const MAX_DEBRIS = 480;
export const DEBRIS_GRAVITY = 32;
export const DEBRIS_MAX_FALL = 48;
const LANDING_PROBE = 0.01;

/** Too brittle to survive a fall: these burst instead of becoming rubble. */
const SHATTER_KINDS = new Set([GLASS, LANTERN, LEAF]);

const NEIGHBOUR_STEPS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
  [0, 1, 0],
];

/** Deterministic 0..1 hash of a cell: debris scatter seeded by where the block stood. */
function cellHash(x, y, z, seed, salt) {
  let h =
    Math.imul(x + 17, 374761393) +
    Math.imul(y + 31, 668265263) +
    Math.imul(z + 47, 1442695041) +
    Math.imul(seed + salt, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * One collapse system per world/field pair. `onEvent` receives
 * { type: 'collapse' | 'land' | 'shatter' | 'hit', x, y, z, id, amount?, natural? }.
 */
export function createCollapseSystem({ world, field, seed = 1, onEvent = () => {} }) {
  const debris = [];
  const pending = new Set();
  const stats = { collapsed: 0, landed: 0, shattered: 0, checks: 0, batches: 0, dropped: 0 };

  function queueCell(x, y, z) {
    if (!world.inBounds(x, y, z)) return;
    pending.add(world.indexOf(x, y, z));
  }

  /** Report an edited cell: it and its six neighbours are re-checked next step. */
  function notifyEdit(x, y, z) {
    queueCell(x, y, z);
    for (const [dx, dy, dz] of NEIGHBOUR_STEPS) queueCell(x + dx, y + dy, z + dz);
  }

  function takePending() {
    if (pending.size === 0) return [];
    const indices = Array.from(pending).sort((a, b) => a - b);
    pending.clear();
    return indices.map((index) => cellFromIndex(world, index));
  }

  /**
   * Re-solve around the pending cells and remove everything that lost its hold, repeating as the
   * vacancy spreads, until the region settles or this step's budget is spent.
   */
  function collapsePass(budget = COLLAPSE_BUDGET) {
    let work = takePending();
    let removed = 0;
    let rounds = 0;
    while (work.length > 0 && removed < budget && rounds < 64) {
      rounds += 1;
      stats.checks += 1;
      // Seeded cells matter as much as moved values: a block already at zero (queued by a refresh
      // or left over from the last budget step) would otherwise never be noticed.
      const candidates = new Set();
      for (const cell of work) {
        if (world.inBounds(cell.x, cell.y, cell.z)) candidates.add(world.indexOf(cell.x, cell.y, cell.z));
      }
      for (const index of recomputeStability(field, work)) candidates.add(index);

      const falling = [];
      for (const index of candidates) {
        if (world.data[index] !== AIR && field.values[index] < UNSUPPORTED_BELOW) falling.push(index);
      }
      if (falling.length === 0) {
        work = [];
        break;
      }

      falling.sort((a, b) => a - b);
      const next = [];
      for (const index of falling) {
        if (removed >= budget) {
          pending.add(index);
          continue;
        }
        if (world.data[index] === AIR || field.values[index] >= UNSUPPORTED_BELOW) continue;
        const cell = cellFromIndex(world, index);
        const id = world.data[index];
        // Read the natural flag before world.set clears it: it decides whether a hit reads as the
        // valley's rock or as the player's own bridge coming down.
        const wasNatural = world.natural[index] === 1;
        world.set(cell.x, cell.y, cell.z, AIR);
        field.values[index] = 0;
        spawnDebris(cell, id, wasNatural);
        next.push(cell);
        for (const [dx, dy, dz] of NEIGHBOUR_STEPS) {
          next.push({ x: cell.x + dx, y: cell.y + dy, z: cell.z + dz });
        }
        removed += 1;
        stats.collapsed += 1;
      }
      work = next;
    }
    // Anything the budget could not reach goes back in the queue for the next step.
    for (const cell of work) queueCell(cell.x, cell.y, cell.z);
    if (removed > 0) stats.batches += 1;
    return removed;
  }

  function spawnDebris(cell, id, natural = true) {
    onEvent({ type: 'collapse', x: cell.x, y: cell.y, z: cell.z, id, natural });
    if (debris.length >= MAX_DEBRIS) {
      stats.dropped += 1;
      onEvent({ type: 'shatter', x: cell.x, y: cell.y, z: cell.z, id, natural });
      return;
    }
    const h1 = cellHash(cell.x, cell.y, cell.z, seed, 1);
    const h2 = cellHash(cell.x, cell.y, cell.z, seed, 2);
    const h3 = cellHash(cell.x, cell.y, cell.z, seed, 3);
    const h4 = cellHash(cell.x, cell.y, cell.z, seed, 4);
    const h5 = cellHash(cell.x, cell.y, cell.z, seed, 5);
    debris.push({
      x: cell.x + 0.5 + (h1 - 0.5) * 0.3,
      y: cell.y + 0.5,
      z: cell.z + 0.5 + (h2 - 0.5) * 0.3,
      vx: (h3 - 0.5) * 1.7,
      vy: 0.5 + h4 * 1.6,
      vz: (h5 - 0.5) * 1.7,
      id,
      natural,
      spin: (h1 - 0.5) * 5,
      rot: h2 * Math.PI * 2,
      age: 0,
      hitPlayer: false,
    });
  }

  /** Settle or shatter one piece on the first solid cell beneath it. */
  function land(index, piece, cellX, cellY, cellZ, player) {
    debris.splice(index, 1);
    const id = piece.id;
    const restY = cellY + 1;
    const open = world.inBounds(cellX, restY, cellZ) && world.get(cellX, restY, cellZ) === AIR;
    const wouldHold = open && predictStability(field, cellX, restY, cellZ, id) >= UNSUPPORTED_BELOW;
    const hitsPlayer = player ? blockOverlapsPlayer(player, cellX, restY, cellZ) : false;
    if (SHATTER_KINDS.has(id) || !open || !wouldHold || hitsPlayer) {
      stats.shattered += 1;
      onEvent({ type: 'shatter', x: piece.x, y: piece.y, z: piece.z, id });
      return;
    }
    world.set(cellX, restY, cellZ, id);
    queueCell(cellX, restY, cellZ);
    stats.landed += 1;
    onEvent({ type: 'land', x: cellX, y: restY, z: cellZ, id });
  }

  /** Move every piece; test the player, the ground and the world edges. */
  function updateDebris(dt, player) {
    for (let index = debris.length - 1; index >= 0; index -= 1) {
      const piece = debris[index];
      piece.age += dt;
      piece.vy = Math.max(piece.vy - DEBRIS_GRAVITY * dt, -DEBRIS_MAX_FALL);
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.z += piece.vz * dt;
      piece.rot += piece.spin * dt;

      const cellX = Math.floor(piece.x);
      const cellY = Math.floor(piece.y);
      const cellZ = Math.floor(piece.z);
      if (cellX < 0 || cellZ < 0 || cellX >= world.width || cellZ >= world.depth || cellY < 0) {
        debris.splice(index, 1);
        stats.shattered += 1;
        onEvent({ type: 'shatter', x: piece.x, y: piece.y, z: piece.z, id: piece.id });
        continue;
      }

      if (!piece.hitPlayer && player && blockOverlapsPlayer(player, cellX, cellY, cellZ)) {
        piece.hitPlayer = true;
        const amount = Math.min(34, Math.max(6, Math.round(4 - piece.vy * 0.5)));
        onEvent({ type: 'hit', amount, x: piece.x, y: piece.y, z: piece.z, id: piece.id, natural: piece.natural });
      }

      const belowY = Math.floor(piece.y - 0.5 - LANDING_PROBE);
      if (belowY >= 0 && world.solidAt(cellX, belowY, cellZ)) land(index, piece, cellX, belowY, cellZ, player);
      else if (world.solidAt(cellX, cellY, cellZ)) land(index, piece, cellX, cellY, cellZ, player);
    }
  }

  /** Advance one simulation step; returns how many blocks left the world. */
  function update(dt, player = null) {
    const removed = collapsePass(COLLAPSE_BUDGET);
    updateDebris(dt, player);
    return removed;
  }

  /**
   * Re-solve the whole field at a new decay scale (a tremor starting or ending) and queue every
   * block that no longer holds. Returns how many were newly unsupported.
   */
  function refreshAll({ scale = field.scale } = {}) {
    computeAllStability(field, { scale });
    const unsupported = scanUnsupported(field);
    for (const index of unsupported) pending.add(index);
    return unsupported.length;
  }

  /** Clear all debris and pending work (tests, and before staging a shot). */
  function reset() {
    debris.length = 0;
    pending.clear();
    stats.collapsed = 0;
    stats.landed = 0;
    stats.shattered = 0;
    stats.checks = 0;
    stats.batches = 0;
    stats.dropped = 0;
  }

  return {
    debris,
    stats,
    pendingCount: () => pending.size,
    notifyEdit,
    update,
    refreshAll,
    reset,
    kindOf: (id) => blockKind(id).name,
  };
}
