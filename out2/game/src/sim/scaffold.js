// Scaffold timber is the builder's cheat with a clock: it holds while you place the real stone, then
// drops away. This module owns only that clock — a ledger of placed cells and the run time at which
// each gives way. The caller removes the blocks and lets the load field re-solve.
//
// Pure simulation: no three.js, no DOM, testable under node --test.

/** Seconds a scaffold block lasts after it is placed. */
export const SCAFFOLD_LIFETIME = 20;
/** A short warning before it goes, so the player is never surprised. */
export const SCAFFOLD_WARNING = 4;

/** Create an empty ledger. Times are seconds on the run clock. */
export function createScaffoldLedger({ lifetime = SCAFFOLD_LIFETIME } = {}) {
  const timers = new Map();

  const keyOf = (cell) => `${cell.x},${cell.y},${cell.z}`;

  /** Record a freshly placed scaffold block. */
  function add(cell, now) {
    timers.set(keyOf(cell), { x: cell.x, y: cell.y, z: cell.z, expiresAt: now + lifetime });
  }

  /** Forget a block (mined, or the site reset). Returns whether it was in the ledger. */
  function remove(cell) {
    return timers.delete(keyOf(cell));
  }

  /** Cells that have just expired; each leaves the ledger. Call once per step. */
  function update(now) {
    const expired = [];
    for (const [key, entry] of timers) {
      if (now < entry.expiresAt) continue;
      expired.push({ x: entry.x, y: entry.y, z: entry.z });
      timers.delete(key);
    }
    return expired;
  }

  /** Seconds left on a cell, or null when it is not scaffold. Negative once it is due. */
  function remaining(cell, now) {
    const entry = timers.get(keyOf(cell));
    return entry ? entry.expiresAt - now : null;
  }

  /** Cells that are within `seconds` of giving way, for a dust/creak warning. */
  function aboutToGo(now, seconds = SCAFFOLD_WARNING) {
    const soon = [];
    for (const entry of timers.values()) {
      const left = entry.expiresAt - now;
      if (left > 0 && left <= seconds) soon.push({ x: entry.x, y: entry.y, z: entry.z, seconds: left });
    }
    return soon;
  }

  function clear() {
    timers.clear();
  }

  return {
    add,
    remove,
    update,
    remaining,
    aboutToGo,
    clear,
    size: () => timers.size,
    entries: () => [...timers.values()].map((entry) => ({ ...entry })),
  };
}
