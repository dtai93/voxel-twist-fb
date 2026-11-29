// The twist made visible, in numbers: where does one block's weight actually go?
//
// Every solid cell is held by one neighbour (the one that passes it the most stability). Follow that
// link from a block, then from its supporter, and so on, and you get the load path: the chain of
// blocks that carries the weight down to bedrock or the world floor. A bridge that fails has a path
// that runs out of support in mid-air; the cell where it stops is the joint that needs a pillar.
//
// Pure simulation: no three.js, no DOM. render/load-path-flow.js turns these cells into particles.

import { AIR, blockKind } from './blocks.js';
import { decayFor } from './stability.js';

/** Six neighbours, in a fixed order so the same field always yields the same path. */
const NEIGHBOUR_STEPS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
  [0, 1, 0],
];

function valueAt(field, x, y, z) {
  if (!field.world.inBounds(x, y, z)) return 0;
  return field.values[field.world.indexOf(x, y, z)];
}

/**
 * The neighbour that holds this cell up, with how much stability it passes on. Ties keep the first
 * direction in NEIGHBOUR_STEPS, so a path is deterministic. Returns null at an anchor or when no
 * neighbour carries a positive load.
 */
export function supportStep(world, field, x, y, z) {
  const id = world.get(x, y, z);
  if (id === AIR) return null;
  const natural = world.naturalAt(x, y, z);
  let best = null;
  for (const [dx, dy, dz] of NEIGHBOUR_STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (!world.inBounds(nx, ny, nz)) continue;
    const neighbour = valueAt(field, nx, ny, nz);
    if (neighbour <= 0) continue;
    const direction = dy < 0 ? 'below' : dy > 0 ? 'above' : 'side';
    const carried = neighbour - decayFor(id, direction, natural, field.scale);
    if (carried > (best?.carried ?? 0)) best = { x: nx, y: ny, z: nz, carried, direction };
  }
  return best;
}

/**
 * Walk the supporting chain from a cell to its anchor. Returns
 * { cells, minStability, stress, anchored, length } where `cells` starts at the block and ends at
 * the last supporter found; `anchored` is false when the chain dies in mid-air (a failing joint).
 */
export function traceSupportPath(world, field, start, { maxSteps = 64 } = {}) {
  const cells = [];
  const seen = new Set();
  let current = { x: start.x, y: start.y, z: start.z };
  let minStability = 100;
  let anchored = false;

  for (let step = 0; step < maxSteps; step += 1) {
    const key = `${current.x},${current.y},${current.z}`;
    if (seen.has(key)) break;
    seen.add(key);
    const id = world.get(current.x, current.y, current.z);
    if (id === AIR) break;
    const value = valueAt(field, current.x, current.y, current.z);
    if (value < minStability) minStability = value;
    cells.push({ x: current.x, y: current.y, z: current.z, value });

    const isAnchor = current.y <= 0 || blockKind(id).key === 'bedrock' || value >= 100;
    if (isAnchor) {
      anchored = true;
      break;
    }
    const next = supportStep(world, field, current.x, current.y, current.z);
    if (!next || next.carried <= 0) break;
    current = { x: next.x, y: next.y, z: next.z };
  }

  const stress = Math.max(0, Math.min(1, 1 - minStability / 100));
  return { cells, minStability, stress, anchored, length: cells.length };
}

/**
 * Load paths for the blocks around a point, weakest first. Only laid blocks that are not held at
 * full strength are traced, so the picture shows the span being built rather than the whole valley.
 * Duplicate starts (several particles from one bridge) are dropped by the cell key.
 */
export function gatherLoadPaths(world, field, center, { radius = 24, maxPaths = 90, maxSteps = 48 } = {}) {
  const paths = [];
  const seenStarts = new Set();
  const minX = Math.max(0, Math.floor(center.x - radius));
  const maxX = Math.min(world.width - 1, Math.ceil(center.x + radius));
  const minZ = Math.max(0, Math.floor(center.z - radius));
  const maxZ = Math.min(world.depth - 1, Math.ceil(center.z + radius));
  const minY = Math.max(1, Math.floor(center.y - 14));
  const maxY = Math.min(world.height - 1, Math.ceil(center.y + 8));
  const radiusSq = radius * radius;

  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const dx = x + 0.5 - center.x;
        const dz = z + 0.5 - center.z;
        if (dx * dx + dz * dz > radiusSq) continue;
        if (world.naturalAt(x, y, z)) continue;
        const value = field.values[world.indexOf(x, y, z)];
        if (value <= 0 || value >= 100) continue;
        const key = `${x},${y},${z}`;
        if (seenStarts.has(key)) continue;
        seenStarts.add(key);
        const path = traceSupportPath(world, field, { x, y, z }, { maxSteps });
        if (path.cells.length < 2) continue;
        paths.push(path);
      }
    }
  }

  paths.sort((a, b) => a.minStability - b.minStability || b.length - a.length);
  return paths.slice(0, maxPaths);
}

/** The one joint a builder should add a pillar under: the weakest dead end, or the weakest cell. */
export function weakestJoint(paths) {
  let worst = null;
  for (const path of paths) {
    const last = path.cells[path.cells.length - 1];
    const candidate = path.anchored ? null : last;
    if (!candidate) continue;
    if (!worst || candidate.value < worst.value) {
      worst = { ...candidate, stress: path.stress, path };
    }
  }
  if (worst) return worst;
  for (const path of paths) {
    for (const cell of path.cells) {
      if (!worst || cell.value < worst.value) worst = { ...cell, stress: path.stress, path };
    }
  }
  return worst;
}

/** A red-to-green instrument colour for a path, each channel 0..1. */
export function loadPathColor(stress) {
  const t = Math.max(0, Math.min(1, stress));
  if (t < 0.45) {
    const k = t / 0.45;
    return [0.2 + 0.7 * k, 1 - 0.35 * k, 0.18];
  }
  const k = (t - 0.45) / 0.55;
  return [0.9 + 0.1 * k, 0.65 - 0.55 * k, 0.16 - 0.12 * k];
}
