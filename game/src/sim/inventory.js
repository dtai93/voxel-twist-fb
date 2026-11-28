// What the player is carrying. Blocks are finite: every placement spends one, every mine returns one,
// and girder stock only comes out of the forge. Iron is a raw resource and never a block id, so it
// lives under the string key 'iron'. Pure data and arithmetic: no DOM, no three.js.

import {
  BARK,
  FLAG,
  FORGE,
  GIRDER,
  GLASS,
  HEARTSTONE,
  IRON,
  LANTERN,
  ORE,
  PLACEABLE_KINDS,
  STONE,
  TIMBER,
  blockKind,
} from './blocks.js';

/** The stock a run starts with: enough to learn the rules, not enough to bridge the chasm. */
export const STARTING_STOCK = {
  [STONE]: 18,
  [TIMBER]: 8,
  [GIRDER]: 6,
  [FLAG]: 2,
  [LANTERN]: 2,
  [IRON]: 0,
};

/** One ember ore gives one iron; the forge turns one iron into two girders. */
export const IRON_PER_ORE = 1;
export const GIRDERS_PER_IRON = 2;

/** Natural blocks a mine can put in the pack, and how many. Player-laid blocks give themselves back. */
const NATURAL_YIELDS = {
  [STONE]: { kind: STONE, count: 1 },
  [ORE]: { kind: IRON, count: IRON_PER_ORE },
  [TIMBER]: { kind: TIMBER, count: 1 },
  [BARK]: { kind: TIMBER, count: 1 },
  [LANTERN]: { kind: LANTERN, count: 1 },
};

/** Kinds that are building stock: mined back whole when the player takes their own block down. */
const RECOVERABLE = new Set([STONE, TIMBER, GIRDER, FLAG, LANTERN, GLASS, FORGE, HEARTSTONE]);

/** A fresh pack from a stock table. Counts are clamped to whole numbers of zero or more. */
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

  /** Whether one block of this kind can be placed right now. */
  function canPlace(id) {
    return count(id) > 0;
  }

  /** Spend one placeable block. Returns false (and spends nothing) when the pack is empty. */
  function spend(id) {
    if (!canPlace(id)) return false;
    counts[id] -= 1;
    return true;
  }

  /**
   * What mining a block leaves in the pack. Natural ember ore gives iron; natural stone and timber
   * give their own kind; the player's own blocks come back whole; mud and leaves give nothing.
   */
  function mineYield(id, { natural = true } = {}) {
    if (id === 0 || id === undefined) return null;
    if (!natural) {
      if (RECOVERABLE.has(id)) return { kind: id, count: 1 };
      return null;
    }
    const naturalYield = NATURAL_YIELDS[id];
    if (!naturalYield) return null;
    return { ...naturalYield };
  }

  /** Mine a block straight into the pack and report what arrived (null when it yields nothing). */
  function harvest(id, options) {
    const yieldInfo = mineYield(id, options);
    if (yieldInfo) add(yieldInfo.kind, yieldInfo.count);
    return yieldInfo;
  }

  /**
   * The forge: spend every iron on hand for girders. Returns what the visit produced, so the HUD can
   * say "smelted 3 iron into 6 girders" and the game can stay a single keypress.
   */
  function forgeGirders() {
    const ironUsed = count(IRON);
    if (ironUsed <= 0) return { ironUsed: 0, girders: 0 };
    const girders = ironUsed * GIRDERS_PER_IRON;
    counts[IRON] = 0;
    add(GIRDER, girders);
    return { ironUsed, girders };
  }

  /** The hotbar rows: id, name, count, selected, placeable. */
  function rows() {
    return PLACEABLE_KINDS.map((id) => ({
      id,
      name: blockKind(id).name,
      count: count(id),
      placeable: canPlace(id),
    }));
  }

  /** A compact log line for the HUD and tests. */
  function summary() {
    return rows().map((row) => `${row.name} ${row.count}`).join(' · ');
  }

  return { counts, count, add, canPlace, spend, mineYield, harvest, forgeGirders, rows, summary };
}

/** Whether a block id is building stock the HUD should show. */
export function isStockKind(id) {
  return PLACEABLE_KINDS.includes(id);
}
