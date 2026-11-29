// The pack. Blocks are finite: a placement spends one, a mine returns one, and girders only come
// out of the forge. Iron is a carried resource, never a block id, so it lives under the string key
// 'iron'. Pure arithmetic: no DOM, no three.js.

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

/** Opening stock: enough to learn the rules, not enough to bridge the chasm. */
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

/** One ember ore is one iron; the forge turns one iron into two girders. */
export const IRON_PER_ORE = 1;
export const GIRDERS_PER_IRON = 2;

/** What a mine pulls out of natural blocks. Player-laid blocks are recovered whole. */
const NATURAL_YIELDS = {
  [STONE]: { kind: STONE, count: 1 },
  [ORE]: { kind: IRON, count: IRON_PER_ORE },
  [TIMBER]: { kind: TIMBER, count: 1 },
  [BARK]: { kind: TIMBER, count: 1 },
  [LANTERN]: { kind: LANTERN, count: 1 },
};

/** Building stock: comes back whole when the player mines their own block. */
const RECOVERABLE = new Set([STONE, TIMBER, GIRDER, KEYSTONE, SCAFFOLD, FLAG, LANTERN, GLASS, FORGE, HEARTSTONE]);

/** A fresh pack. Counts are whole numbers, never negative. */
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

  /** Spend one block of a kind; false (and nothing spent) when the stack is empty. */
  function spend(id) {
    if (!canPlace(id)) return false;
    counts[id] -= 1;
    return true;
  }

  /**
   * What a mined block leaves behind: ore gives iron, natural stone and timber give themselves,
   * the player's own blocks come back whole, loam and leaves give nothing.
   */
  function mineYield(id, { natural = true } = {}) {
    if (id === 0 || id === undefined) return null;
    if (!natural) return RECOVERABLE.has(id) ? { kind: id, count: 1 } : null;
    const naturalYield = NATURAL_YIELDS[id];
    return naturalYield ? { ...naturalYield } : null;
  }

  /** Mine straight into the pack; returns what arrived, or null. */
  function harvest(id, options) {
    const yieldInfo = mineYield(id, options);
    if (yieldInfo) add(yieldInfo.kind, yieldInfo.count);
    return yieldInfo;
  }

  /**
   * The forge: burn every iron on hand for girders in one visit, and every three iron also casts a
   * keystone. Returns what this visit made, so the HUD can say exactly that.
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

  /** Hotbar rows: id, name, count and whether it can be placed. */
  function rows() {
    return PLACEABLE_KINDS.map((id) => ({
      id,
      name: blockKind(id).name,
      count: count(id),
      placeable: canPlace(id),
    }));
  }

  /** Compact one-line log for the HUD and tests. */
  function summary() {
    return rows().map((row) => `${row.name} ${row.count}`).join(' · ');
  }

  return { counts, count, add, canPlace, spend, mineYield, harvest, forgeGirders, rows, summary };
}

/** Is this id part of the building palette the HUD shows? */
export function isStockKind(id) {
  return PLACEABLE_KINDS.includes(id);
}
