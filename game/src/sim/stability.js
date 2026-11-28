// The LOADSTONE rule, as numbers: every solid cell carries a stability of 0..100, and a cell is
// only held up if some neighbour can pass it enough of its own stability after a loss that depends
// on the block kind and on the direction the load travels. Understone (bedrock) and the world floor
// are anchors at 100; natural rock is monolithic and barely loses anything; player-laid blocks obey
// strict span budgets (girders cantilever furthest, timber next, stone little, glass almost none,
// lanterns hang from above but barely bridge sideways). Anything under 1 falls.
//
// The field is a plain Uint8Array alongside the world's block array. Three operations keep it true:
// computeAllStability (boot, tremor changes, tests), recomputeStability (a local fixpoint seeded only
// from the cells an edit touched, never the whole world), and predictStability (the ghost preview).
// No three.js, no DOM: this runs in Node under `node --test`.

import { AIR, BARK, BEDROCK, DIRT, FLAG, FORGE, GIRDER, GLASS, GRASS, HEARTSTONE, LANTERN, LEAF, ORE, STONE, TIMBER } from './blocks.js';

/** The top of the scale: an anchored cell carries the full load of the world. */
export const STABILITY_MAX = 100;
/** A cell whose stability is below this is unsupported and falls. */
export const UNSUPPORTED_BELOW = 1;
/** Below this a build is visibly failing: the lens paints it red and the label says it will fall. */
export const FAILING_BELOW = 20;
/** At or above this a block is comfortably held: the lens paints it green. */
export const SAFE_AT = 62;

/**
 * Stability lost when load passes into a block, per direction of support, for player-laid blocks:
 * `below` = the block rests on the supporter, `side` = the block hangs off a horizontal neighbour,
 * `above` = the block hangs from a neighbour overhead. The numbers are ordered by the block's span,
 * so a span-12 girder keeps 12 blocks of cantilever at 100 and a span-1 pane barely one.
 */
export const SUPPORT_DECAY = {
  [GRASS]: { below: 2, side: 34, above: 60 },
  [DIRT]: { below: 2, side: 40, above: 62 },
  [STONE]: { below: 2, side: 24, above: 48 },
  [TIMBER]: { below: 3, side: 22, above: 44 },
  [GIRDER]: { below: 2, side: 5, above: 40 },
  [GLASS]: { below: 6, side: 46, above: 70 },
  [LANTERN]: { below: 4, side: 44, above: 8 },
  [ORE]: { below: 2, side: 24, above: 48 },
  [BEDROCK]: { below: 0, side: 0, above: 0 },
  [LEAF]: { below: 8, side: 12, above: 26 },
  [BARK]: { below: 2, side: 10, above: 22 },
  // A heartstone is a find, not a building material: it sits on the rock it was found on.
  [HEARTSTONE]: { below: 2, side: 30, above: 60 },
  [FORGE]: { below: 2, side: 26, above: 50 },
  [FLAG]: { below: 3, side: 34, above: 46 },
};

const FALLBACK_DECAY = { below: 22, side: 34, above: 55 };

/** The six neighbours, in a fixed order so every pass is deterministic. */
const NEIGHBOUR_OFFSETS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
  [0, 1, 0],
];

/** The stability a block kind loses for load arriving from one side. */
export function decayFor(id, direction, natural = false, scale = 1) {
  const rule = SUPPORT_DECAY[id] ?? FALLBACK_DECAY;
  let base = rule[direction] ?? FALLBACK_DECAY[direction];
  // Natural rock behaves as one cast mass: pressing straight down costs nothing and even hanging
  // off undisturbed stone is nearly free, so caves and cliffs stand until a player cuts into them.
  if (natural) base = direction === 'below' ? 0 : Math.min(base, 2);
  if (base === 0) return 0;
  // A tremor shakes spans, not stacks: vertical load is not multiplied, so a pier the player raises
  // from the canyon floor keeps standing while the bridge it carries sheds pieces.
  if (direction === 'below') return base;
  return Math.ceil(base * scale);
}

/** Break a flat world index back into its cell coordinates. */
export function cellFromIndex(world, index) {
  const layer = world.width * world.depth;
  const y = Math.floor(index / layer);
  const rest = index - y * layer;
  const z = Math.floor(rest / world.width);
  return { x: rest - z * world.width, y, z };
}

/** Anchors: the bedrock mass and everything touching the world floor carry 100. */
export function isAnchor(world, x, y, z, id) {
  if (id === AIR) return false;
  return id === BEDROCK || y === 0;
}

/** Create the load field for a world (all zero until computed). */
export function createStabilityField(world) {
  return {
    world,
    values: new Uint8Array(world.data.length),
    scale: 1,
    version: 0,
    anchors: 0,
    lastWork: 0,
  };
}

/** The stored stability at a cell, 0 for air or out of bounds. */
export function stabilityAt(field, x, y, z) {
  if (!field.world.inBounds(x, y, z)) return 0;
  return field.values[field.world.indexOf(x, y, z)];
}

/**
 * The best stability a block of kind `id` could borrow from its six neighbours at a cell, assuming
 * the cell itself held `id`. Pure: this is the whole rule in one function, used by the passes below
 * and by the ghost preview. `natural` marks whether the block is undisturbed terrain.
 */
export function supportForCell(world, values, x, y, z, id, natural, scale = 1) {
  const { width, depth, data } = world;
  const layer = width * depth;
  let best = 0;
  for (let n = 0; n < NEIGHBOUR_OFFSETS.length; n += 1) {
    const [dx, dy, dz] = NEIGHBOUR_OFFSETS[n];
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= world.width || nz >= world.depth || ny < 0 || ny >= world.height) continue;
    const ni = x + dx + width * (z + dz + depth * (y + dy));
    if (data[ni] === AIR) continue;
    const neighbour = values[ni];
    if (neighbour <= 0) continue;
    const direction = dy < 0 ? 'below' : dy > 0 ? 'above' : 'side';
    const carried = neighbour - decayFor(id, direction, natural, scale);
    if (carried > best) best = carried;
    if (best >= STABILITY_MAX) return STABILITY_MAX;
  }
  return best > 0 ? Math.min(STABILITY_MAX, best) : 0;
}

/** Recompute the whole field from the anchors: boot, a tremor changing the decay scale, and tests. */
export function computeAllStability(field, { scale = 1 } = {}) {
  const { world, values } = field;
  const { data, width, depth } = world;
  const layer = width * depth;
  values.fill(0);
  field.scale = scale;

  // Bucket queue (Dial's algorithm): walk stability levels from 100 down to 1 and finalise every
  // cell at its best reachable value. Because a transfer never gains load, a cell is written once
  // (or a handful of times) instead of being re-relaxed again and again: the whole world solves in
  // one near-linear sweep rather than seconds of churn.
  const buckets = Array.from({ length: STABILITY_MAX + 1 }, () => []);
  let anchors = 0;
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] === AIR) continue;
    const y = Math.floor(i / layer);
    if (data[i] === BEDROCK || y === 0) {
      values[i] = STABILITY_MAX;
      buckets[STABILITY_MAX].push(i);
      anchors += 1;
    }
  }

  let visited = 0;
  for (let level = STABILITY_MAX; level >= 1; level -= 1) {
    const bucket = buckets[level];
    for (let cursor = 0; cursor < bucket.length; cursor += 1) {
      const i = bucket[cursor];
      if (values[i] !== level) continue;
      visited += 1;
      const y = Math.floor(i / layer);
      const rest = i - y * layer;
      const z = Math.floor(rest / width);
      const x = rest - z * width;
      for (let n = 0; n < NEIGHBOUR_OFFSETS.length; n += 1) {
        const [dx, dy, dz] = NEIGHBOUR_OFFSETS[n];
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= width || nz >= depth || ny < 0 || ny >= world.height) continue;
        const ni = nx + width * (nz + depth * ny);
        const nid = data[ni];
        if (nid === AIR) continue;
        // Offset runs source -> neighbour, so a neighbour overhead receives support from below.
        const direction = dy > 0 ? 'below' : dy < 0 ? 'above' : 'side';
        const candidate = level - decayFor(nid, direction, world.natural[ni] === 1, scale);
        if (candidate >= 1 && candidate > values[ni]) {
          values[ni] = candidate;
          buckets[candidate].push(ni);
        }
      }
    }
    bucket.length = 0;
  }

  field.anchors = anchors;
  field.lastWork = visited;
  return field;
}

/**
 * Recompute only the cells an edit can reach: seed the queue with the changed cells, then let any
 * value that actually moves push its neighbours. Because every transfer loses at least one point,
 * the flood dies out after a span's worth of cells instead of crossing the world.
 */
export function recomputeStability(field, changedCells, { scale = field.scale } = {}) {
  if (scale !== field.scale) return computeAllStability(field, { scale });
  const { world, values } = field;
  const { data, width, depth } = world;
  const layer = width * depth;
  const queue = [];
  const queued = new Set();
  const touched = new Set();
  let visited = 0;

  for (const cell of changedCells) {
    if (!world.inBounds(cell.x, cell.y, cell.z)) continue;
    const i = cell.x + width * (cell.z + depth * cell.y);
    if (queued.has(i)) continue;
    queued.add(i);
    queue.push(i);
  }

  while (queue.length > 0) {
    const i = queue.pop();
    queued.delete(i);
    visited += 1;
    const id = data[i];
    const y = Math.floor(i / layer);
    const rest = i - y * layer;
    const z = Math.floor(rest / width);
    const x = rest - z * width;
    let value = 0;
    if (id !== AIR) {
      value = isAnchor(world, x, y, z, id)
        ? STABILITY_MAX
        : supportForCell(world, values, x, y, z, id, world.natural[i] === 1, scale);
    }
    if (value === values[i]) continue;
    values[i] = value;
    touched.add(i);
    field.version += 1;
    for (let n = 0; n < NEIGHBOUR_OFFSETS.length; n += 1) {
      const [dx, dy, dz] = NEIGHBOUR_OFFSETS[n];
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= width || nz >= depth || ny < 0 || ny >= world.height) continue;
      const ni = nx + width * (nz + depth * ny);
      if (queued.has(ni)) continue;
      queued.add(ni);
      queue.push(ni);
    }
  }
  field.lastWork = visited;
  return touched;
}

/** Every solid cell currently below the unsupported threshold, as flat indices, sorted. */
export function scanUnsupported(field) {
  const { world, values } = field;
  const found = [];
  for (let i = 0; i < world.data.length; i += 1) {
    if (world.data[i] !== AIR && values[i] < UNSUPPORTED_BELOW) found.push(i);
  }
  return found;
}

/**
 * Remove blocks that world generation left with nothing holding them (noise caves can cut a stone
 * loose), then re-solve. Called once at boot so the world starts honest: nothing floats.
 */
export function pruneUnsupported(world, field, { naturalOnly = true, passes = 4 } = {}) {
  let removed = 0;
  for (let pass = 0; pass < passes; pass += 1) {
    const loose = scanUnsupported(field);
    const targets = naturalOnly ? loose.filter((index) => world.natural[index] === 1) : loose;
    if (targets.length === 0) break;
    for (const index of targets) {
      const cell = cellFromIndex(world, index);
      world.set(cell.x, cell.y, cell.z, AIR);
      removed += 1;
    }
    computeAllStability(field, { scale: field.scale });
  }
  return removed;
}

/**
 * What a block would show if it were placed at a cell right now: the best support its six
 * neighbours could pass it, with the strict rules of a player-laid block. It is a one-step lookahead
 * (the neighbours are not re-solved), which is exactly what a builder wants from a preview and is
 * cheap enough to run every frame for the ghost.
 */
export function predictStability(field, x, y, z, id) {
  const { world, values } = field;
  if (!world.inBounds(x, y, z) || id === AIR) return 0;
  if (isAnchor(world, x, y, z, id)) return STABILITY_MAX;
  return supportForCell(world, values, x, y, z, id, false, field.scale);
}

/** Classify a stability number for the HUD and the lens: safe, watch, failing, or falling. */
export function stabilityVerdict(value) {
  if (value < UNSUPPORTED_BELOW) return 'falls';
  if (value < FAILING_BELOW) return 'failing';
  if (value < SAFE_AT) return 'watch';
  return 'safe';
}

/** Player-facing one-liner for a ghost or aimed block, e.g. "Stability 74% — holds". */
export function stabilityLabel(value) {
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  if (value < FAILING_BELOW) return `Stability ${percent}% — will fall`;
  if (value < SAFE_AT) return `Stability ${percent}% — barely holds`;
  return `Stability ${percent}% — holds`;
}
