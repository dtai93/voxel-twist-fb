// The LOADSTONE rule, in numbers.
//
// Every solid cell holds a stability value from 0 to 100. A cell survives only if a neighbour can
// pass it enough of its own stability, after a loss set by the block kind and by the direction the
// load travels. Understone and the world floor are anchors at 100. Generated rock is monolithic and
// loses almost nothing; player-laid blocks follow strict span budgets (girders lean furthest,
// timber next, stone little, panes almost none; lanterns hang from above but cannot bridge).
// Below 1 a cell falls.
//
// Three operations keep the Uint8Array honest: computeAllStability (boot, a change of tremor scale,
// tests), recomputeStability (a local fixpoint seeded from an edit) and predictStability (the ghost
// preview). Pure JavaScript: the Node tests drive it without a browser.

import { AIR, BARK, BEDROCK, DIRT, FLAG, FORGE, GIRDER, GLASS, GRASS, HEARTSTONE, KEYSTONE, LANTERN, LEAF, ORE, SCAFFOLD, STONE, TIMBER } from './blocks.js';

/** Full load: an anchored cell. */
export const STABILITY_MAX = 100;
/** Anything under this is unsupported and leaves the world. */
export const UNSUPPORTED_BELOW = 1;
/** A build below this is visibly failing: the lens paints it red, the label says it will fall. */
export const FAILING_BELOW = 20;
/** At or above this a block is comfortable: the lens paints it green. */
export const SAFE_AT = 62;

/**
 * Points lost as load passes into a block, split by where the support comes from: `below` (it
 * rests on it), `side` (it cantilevers off it) or `above` (it hangs from it).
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
  // Heartstones are finds, not building stock: they sit where the valley grew them.
  [HEARTSTONE]: { below: 2, side: 30, above: 60 },
  [FORGE]: { below: 2, side: 26, above: 50 },
  [FLAG]: { below: 3, side: 34, above: 46 },
  // A keystone is the one block that gives support back: seated at a crown it locks the stone
  // around it, so a real arch beats a flat slab. Scaffold is cheap, quick and temporary.
  [KEYSTONE]: { below: 1, side: 3, above: 26 },
  [SCAFFOLD]: { below: 2, side: 20, above: 40 },
};

const FALLBACK_DECAY = { below: 22, side: 34, above: 55 };

/** Six neighbours in a fixed order, so every solve is deterministic. */
const NEIGHBOURS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
  [0, 1, 0],
];

/** How much stability a kind gives up for load arriving from one direction. */
export function decayFor(id, direction, natural = false, scale = 1) {
  const rule = SUPPORT_DECAY[id] ?? FALLBACK_DECAY;
  let base = rule[direction] ?? FALLBACK_DECAY[direction];
  // Undisturbed rock is one cast mass: pressing down is free, hanging off it nearly so. Cliffs and
  // caves therefore stand until a player cuts into them.
  if (natural) base = direction === 'below' ? 0 : Math.min(base, 2);
  if (base === 0) return 0;
  // A tremor shakes spans sideways, never the column underneath them: vertical loss is unscaled.
  if (direction === 'below') return base;
  return Math.ceil(base * scale);
}

/** Flat world index back to {x, y, z}. */
export function cellFromIndex(world, index) {
  const layer = world.width * world.depth;
  const y = Math.floor(index / layer);
  const rest = index - y * layer;
  const z = Math.floor(rest / world.width);
  return { x: rest - z * world.width, y, z };
}

/** A keystone is seated when at least two stones or keystones press against it like a crown. */
export function keystoneSeated(world, x, y, z) {
  let seated = 0;
  for (const [dx, dy, dz] of NEIGHBOURS) {
    const id = world.get(x + dx, y + dy, z + dz);
    if (id === STONE || id === KEYSTONE) seated += 1;
  }
  return seated >= 2;
}

/** Anchors: understone, anything on the world floor, and a seated keystone. */
export function isAnchor(world, x, y, z, id) {
  if (id === AIR) return false;
  if (id === BEDROCK || y === 0) return true;
  return id === KEYSTONE && keystoneSeated(world, x, y, z);
}

/** Allocate a load field beside a world's block array (all zeros until solved). */
export function createStabilityField(world) {
  return {
    world,
    values: new Uint8Array(world.data.length),
    scale: 1,
    version: 0,
    anchors: 0,
    keystones: 0,
    lastWork: 0,
  };
}

/** Stored stability at a cell; 0 for air or off-grid. */
export function stabilityAt(field, x, y, z) {
  if (!field.world.inBounds(x, y, z)) return 0;
  return field.values[field.world.indexOf(x, y, z)];
}

/**
 * The best stability a kind can borrow from its six neighbours right now, one step only. This is
 * the whole rule in one function: the global and local passes below both use it, and so does the
 * ghost preview.
 */
export function supportForCell(world, values, x, y, z, id, natural, scale = 1) {
  const { width, depth, data } = world;
  let best = 0;
  for (let n = 0; n < NEIGHBOURS.length; n += 1) {
    const [dx, dy, dz] = NEIGHBOURS[n];
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= width || nz >= depth || ny < 0 || ny >= world.height) continue;
    const ni = nx + width * (nz + depth * ny);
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

/** Raise values outward from seed cells, never lowering one. */
function relaxValues(field, seeds, scale) {
  const { world, values } = field;
  const { data, width, depth } = world;
  const queue = [...new Set(seeds)];
  let guard = 0;
  while (queue.length > 0 && guard < 6000) {
    guard += 1;
    const i = queue.pop();
    const id = data[i];
    if (id === AIR) continue;
    const y = Math.floor(i / (width * depth));
    const rest = i - y * width * depth;
    const z = Math.floor(rest / width);
    const x = rest - z * width;
    const value = supportForCell(world, values, x, y, z, id, world.natural[i] === 1, scale);
    if (value <= values[i]) continue;
    values[i] = value;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= width || nz >= depth || ny < 0 || ny >= world.height) continue;
      queue.push(nx + width * (nz + depth * ny));
    }
  }
}

/**
 * A seated keystone locks its crown: it becomes an anchor and passes high support to the laid
 * stones around it, which then carry on normally. This is what makes a real arch the best bridge.
 */
export function applyKeystoneLocks(field) {
  const { world, values } = field;
  const { data, width, depth } = world;
  const seeds = [];
  let found = 0;
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] !== KEYSTONE) continue;
    found += 1;
    const y = Math.floor(i / (width * depth));
    const rest = i - y * width * depth;
    const z = Math.floor(rest / width);
    const x = rest - z * width;
    if (!keystoneSeated(world, x, y, z)) continue;
    values[i] = STABILITY_MAX;
    seeds.push(i);
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dy = 0; dy <= 2; dy += 1) {
          const distance = Math.abs(dx) + Math.abs(dz) + dy;
          if (distance > 2 || distance === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          const nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= width || nz >= depth || ny >= world.height) continue;
          const ni = nx + width * (nz + depth * ny);
          if (data[ni] !== STONE || world.natural[ni] === 1) continue;
          const candidate = 92 - 7 * distance;
          if (candidate > values[ni]) {
            values[ni] = candidate;
            seeds.push(ni);
          }
        }
      }
    }
  }
  field.keystones = found;
  if (seeds.length > 0) relaxValues(field, seeds, field.scale);
  return found;
}

/**
 * Solve the whole field outward from the anchors.
 *
 * Bucket queue (Dial's algorithm): sweep levels from 100 down to 1, finalising cells as their best
 * reachable value is found. A transfer never gains load, so each cell enters the queue only a few
 * times and the world solves in one near-linear pass instead of repeated relaxation.
 */
export function computeAllStability(field, { scale = 1 } = {}) {
  const { world, values } = field;
  const { data, width, depth } = world;
  const layer = width * depth;
  values.fill(0);
  field.scale = scale;

  const buckets = Array.from({ length: STABILITY_MAX + 1 }, () => []);
  let anchors = 0;
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] === AIR) continue;
    if (data[i] === BEDROCK || Math.floor(i / layer) === 0) {
      values[i] = STABILITY_MAX;
      buckets[STABILITY_MAX].push(i);
      anchors += 1;
    } else if (data[i] === KEYSTONE) {
      const cell = cellFromIndex(world, i);
      if (keystoneSeated(world, cell.x, cell.y, cell.z)) {
        values[i] = STABILITY_MAX;
        buckets[STABILITY_MAX].push(i);
        anchors += 1;
      }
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
      for (let n = 0; n < NEIGHBOURS.length; n += 1) {
        const [dx, dy, dz] = NEIGHBOURS[n];
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= width || nz >= depth || ny < 0 || ny >= world.height) continue;
        const ni = nx + width * (nz + depth * ny);
        const nid = data[ni];
        if (nid === AIR) continue;
        // The offset runs source → neighbour, so a neighbour overhead takes support from below.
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
  applyKeystoneLocks(field);
  return field;
}

/**
 * Re-solve only what an edit can reach: seed the queue with the changed cells, then let any value
 * that really moves push its neighbours. Every transfer loses at least one point, so the flood dies
 * out within a span's worth of cells instead of crossing the world.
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
    for (let n = 0; n < NEIGHBOURS.length; n += 1) {
      const [dx, dy, dz] = NEIGHBOURS[n];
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
  if ((field.keystones ?? 0) > 0 || changedCells.some((cell) => world.get(cell.x, cell.y, cell.z) === KEYSTONE)) {
    applyKeystoneLocks(field);
  }
  return touched;
}

/** Every solid cell below the unsupported threshold, as flat indices in ascending order. */
export function scanUnsupported(field) {
  const { world, values } = field;
  const { data } = world;
  const found = [];
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] !== AIR && values[i] < UNSUPPORTED_BELOW) found.push(i);
  }
  return found;
}

/**
 * Delete loose generated blocks (a noise cave can cut a stone free) and re-solve until the terrain
 * is honest. Runs once at boot so nothing floats before the player touches anything.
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
 * What a block placed at this cell would score right now: the best support from its neighbours
 * under the strict rules for a laid block. Neighbours are not re-solved, which is all a builder
 * needs from a preview and cheap enough to run every frame.
 */
export function predictStability(field, x, y, z, id) {
  const { world, values } = field;
  if (!world.inBounds(x, y, z) || id === AIR) return 0;
  if (isAnchor(world, x, y, z, id)) return STABILITY_MAX;
  return supportForCell(world, values, x, y, z, id, false, field.scale);
}

/** Bucket a stability number for the HUD and the lens. */
export function stabilityVerdict(value) {
  if (value < UNSUPPORTED_BELOW) return 'falls';
  if (value < FAILING_BELOW) return 'failing';
  if (value < SAFE_AT) return 'watch';
  return 'safe';
}

/** Player-facing line for the aimed block, e.g. "Stability 74% — holds". */
export function stabilityLabel(value) {
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  if (value < FAILING_BELOW) return `Stability ${percent}% — will fall`;
  if (value < SAFE_AT) return `Stability ${percent}% — barely holds`;
  return `Stability ${percent}% — holds`;
}
