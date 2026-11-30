// The pack, and the only ledger in the game that goes down as well as up.
//
// Blocks are finite: placing spends one, mining returns one, and girders exist only because a forge
// made them. Iron is carried stock rather than a block, so it is stored under the string key
// 'iron'. Nothing here knows about meshes or screens.

import {
  BARK,
  FLAG,
  FORGE,
  GIRDER,
  GLASS,
  HEARTSTONE,
  IRON,
  KEYSTONE,
  LANTERN,
  ORE,
  PLACEABLE_KINDS,
  SCAFFOLD,
  STONE,
  TIMBER,
  blockKind,
} from './blocks.js';

/** What an expedition starts with: enough to learn the rule, not enough to bridge the gorge. */
export const STARTING_STOCK = {
  [STONE]: 18,
  [TIMBER]: 8,
  [GIRDER]: 6,
  [KEYSTONE]: 1,
  [SCAFFOLD]: 6,
  [FLAG]: 2,
  [LANTERN]: 2,
  [IRON]: 0,
};

/** One ember ore yields one iron; one iron casts two girders. */
export const IRON_PER_ORE = 1;
export const GIRDERS_PER_IRON = 2;

/** What a mine pulls out of natural ground. The player's own blocks come back whole instead. */
const NATURAL_YIELDS = {
  [STONE]: { kind: STONE, count: 1 },
  [ORE]: { kind: IRON, count: IRON_PER_ORE },
  [TIMBER]: { kind: TIMBER, count: 1 },
  [BARK]: { kind: TIMBER, count: 1 },
  [LANTERN]: { kind: LANTERN, count: 1 },
};

/** Building stock: recoverable whole when mined back out of the valley. */
const RECOVERABLE = new Set([STONE, TIMBER, GIRDER, KEYSTONE, SCAFFOLD, FLAG, LANTERN, GLASS, FORGE, HEARTSTONE]);

/** Start a fresh pack. Every count is a whole number and never negative. */
export function createInventory(stock = STARTING_STOCK) {
  const counts = {};
  for (const id of PLACEABLE_KINDS) counts[id] = 0;
  counts[IRON] = 0;
  for (const [key, value] of Object.entries(stock)) {
    counts[key] = Math.max(0, Math.floor(value));
  }

  function count(kind) {
    return counts[kind] ?? 0;
  }

  function add(kind, amount = 1) {
    if (!Number.isFinite(amount) || amount === 0) return count(kind);
    counts[kind] = Math.max(0, count(kind) + Math.trunc(amount));
    return counts[kind];
  }

  function canPlace(id) {
    return count(id) > 0;
  }

  /** Spend one block of a kind; false, with nothing spent, when that stack is empty. */
  function spend(id) {
    if (!canPlace(id)) return false;
    counts[id] -= 1;
    return true;
  }

  /**
   * What a mined block leaves behind: ore gives iron, natural slate and timber give themselves, the
   * player's own building stock comes back whole, and loam or canopy gives nothing at all.
   */
  function mineYield(id, { natural = true } = {}) {
    if (id === 0 || id === undefined) return null;
    if (!natural) return RECOVERABLE.has(id) ? { kind: id, count: 1 } : null;
    const naturalYield = NATURAL_YIELDS[id];
    return naturalYield ? { ...naturalYield } : null;
  }

  /** Mine straight into the pack and report what arrived, or null for nothing. */
  function harvest(id, options) {
    const yieldInfo = mineYield(id, options);
    if (yieldInfo) add(yieldInfo.kind, yieldInfo.count);
    return yieldInfo;
  }

  /**
   * Work the forge: burn every iron on hand for girders in one visit, and every three iron also
   * casts a keystone. Returns exactly what this visit produced, so the HUD can repeat it.
   */
  function forgeGirders() {
    const ironUsed = count(IRON);
    if (ironUsed <= 0) return { ironUsed: 0, girders: 0, keystones: 0 };
    const girders = ironUsed * GIRDERS_PER_IRON;
    const keystones = Math.floor(ironUsed / 3);
    counts[IRON] = 0;
    add(GIRDER, girders);
    if (keystones > 0) add(KEYSTONE, keystones);
    return { ironUsed, girders, keystones };
  }

  /** Hotbar rows, in palette order: id, name, count and whether it can be placed. */
  function rows() {
    return PLACEABLE_KINDS.map((id) => ({
      id,
      name: blockKind(id).name,
      count: count(id),
      placeable: canPlace(id),
    }));
  }

  /** One compact line for the HUD and the tests. */
  function summary() {
    return rows().map((row) => `${row.name} ${row.count}`).join(' · ');
  }

  return { counts, count, add, canPlace, spend, mineYield, harvest, forgeGirders, rows, summary };
}

/** Is this id part of the building palette the HUD shows? */
export function isStockKind(id) {
  return PLACEABLE_KINDS.includes(id);
}
