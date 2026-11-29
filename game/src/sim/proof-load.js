// The proof load: a stone mule sent across a bridge the player actually built.
//
// This is a second, optional challenge loop. It finds the longest bridge deck hanging over air,
// rolls a mule from one end to the other, and asks the real load field at every step whether the
// deck still holds. If it reaches the far end, the run earns a CERTIFIED stamp with the span and a
// load rating ("SPAN 13 · HOLDS 4 t"); if a deck block vanishes or loses its hold under the cargo,
// it fails and the mule falls with the debris.
//
// Pure simulation: no three.js, no DOM. test able under node --test.

import { AIR } from './blocks.js';
import { isBridgeCell } from './span.js';

/** How fast the mule walks, in blocks per second. */
export const MULE_SPEED = 2.3;
/** Shortest deck worth certifying. */
export const MIN_PROOF_SPAN = 3;

/** Tonnes a certified span is rated to carry: a short span carries more per block. */
export function loadRatingForSpan(span) {
  return Math.max(1, Math.round(span * 0.33));
}

/** The tag a good crossing earns. */
export function certifiedLabel(span, rating = loadRatingForSpan(span)) {
  return `CERTIFIED · SPAN ${span} · HOLDS ${rating} t`;
}

/** The tag a broken crossing earns. */
export function failedLabel(span) {
  return `FAILED · SPAN ${span}`;
}

/**
 * The longest deck of player-laid bridge blocks with air beneath, scanned along X and then Z.
 * Returns { axis, y, from, to, cells, span } or null. Ties prefer the X scan, then the lower deck.
 */
export function findProofSpan(world) {
  let best = null;

  const consider = (cells) => {
    if (cells.length < MIN_PROOF_SPAN) return;
    const span = cells.length;
    const candidate = {
      axis: cells[0].z === cells[cells.length - 1].z ? 'x' : 'z',
      y: cells[0].y,
      from: { ...cells[0] },
      to: { ...cells[cells.length - 1] },
      cells,
      span,
    };
    if (!best || candidate.span > best.span || (candidate.span === best.span && candidate.y < best.y)) {
      best = candidate;
    }
  };

  const { width, height, depth } = world;
  for (let y = 2; y < height; y += 1) {
    for (let z = 0; z < depth; z += 1) {
      let run = [];
      for (let x = 0; x < width; x += 1) {
        if (isBridgeCell(world, x, y, z)) run.push({ x, y, z });
        else {
          consider(run);
          run = [];
        }
      }
      consider(run);
    }
  }
  for (let y = 2; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let run = [];
      for (let z = 0; z < depth; z += 1) {
        if (isBridgeCell(world, x, y, z)) run.push({ x, y, z });
        else {
          consider(run);
          run = [];
        }
      }
      consider(run);
    }
  }
  return best;
}

/** The end of a span nearest a standing player, and whether they are close enough to send the mule. */
export function spanEndNearPlayer(span, player, { reach = 3.4 } = {}) {
  if (!span) return null;
  const candidates = [
    { end: 'from', point: span.from },
    { end: 'to', point: span.to },
  ];
  let best = null;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.point.x + 0.5 - player.x, candidate.point.y + 1 - player.y, candidate.point.z + 0.5 - player.z);
    if (distance > reach) continue;
    if (!best || distance < best.distance) best = { ...candidate, distance };
  }
  return best;
}

/**
 * One proof-load run. `begin(span, fromEnd)` starts at the given end; `update(dt)` advances and
 * returns the state. The caller feeds the real world and load field in, so the crossing obeys the
 * same rule as the rest of the game.
 */
export function createProofLoad({ speed = MULE_SPEED } = {}) {
  let state = 'idle';
  let span = null;
  let forward = true;
  let progress = 0;
  let rating = 0;
  let result = null;
  let failureCell = null;

  function begin(nextSpan, fromEnd = 'from') {
    if (!nextSpan || nextSpan.span < MIN_PROOF_SPAN) {
      state = 'none';
      span = null;
      result = null;
      return snapshot();
    }
    span = nextSpan;
    forward = fromEnd !== 'to';
    progress = 0;
    rating = loadRatingForSpan(nextSpan.span);
    result = null;
    failureCell = null;
    state = 'rolling';
    return snapshot();
  }

  function fail(cell) {
    state = 'failed';
    result = 'failed';
    failureCell = cell;
    return snapshot();
  }

  /** Walk to the far end, checking the deck cell under the mule at every step. */
  function update(dt, world, field) {
    if (state !== 'rolling' || !span) return snapshot();
    progress = Math.min(1, progress + (speed * dt) / Math.max(1, span.span - 1));
    const index = Math.min(span.span - 1, Math.round(progress * (span.span - 1)));
    const cell = forward ? span.cells[index] : span.cells[span.span - 1 - index];
    if (!cell || world.get(cell.x, cell.y, cell.z) === AIR) return fail(cell ?? span.to);
    if (field) {
      const value = field.values[world.indexOf(cell.x, cell.y, cell.z)];
      if (value < 1) return fail(cell);
    }
    if (progress >= 1) {
      state = 'certified';
      result = 'certified';
    }
    return snapshot();
  }

  /** Where the mule is right now, in world units (its feet on the deck). */
  function position() {
    if (!span) return null;
    const t = forward ? progress : 1 - progress;
    const from = span.from;
    const to = span.to;
    return {
      x: from.x + 0.5 + (to.x - from.x) * t,
      y: from.y + 1,
      z: from.z + 0.5 + (to.z - from.z) * t,
    };
  }

  /** The deck cells near the mule: the ones that should visibly sag under the cargo. */
  function loadedCells() {
    if (!span || state !== 'rolling') return [];
    const index = Math.min(span.span - 1, Math.round(progress * (span.span - 1)));
    const cells = [];
    for (let offset = -1; offset <= 1; offset += 1) {
      const cell = span.cells[index + offset];
      if (cell) cells.push({ ...cell, weight: offset === 0 ? 1 : 0.55 });
    }
    return cells;
  }

  function snapshot() {
    return {
      state,
      span: span ? span.span : 0,
      rating,
      progress,
      forward,
      result,
      failureCell,
      label:
        state === 'certified'
          ? certifiedLabel(span.span, rating)
          : state === 'failed'
            ? failedLabel(span.span)
            : span
              ? `PROOF LOAD · SPAN ${span.span} · HOLDS ${rating} t`
              : '',
    };
  }

  function reset() {
    state = 'idle';
    span = null;
    progress = 0;
    result = null;
    failureCell = null;
    rating = 0;
  }

  return { begin, update, reset, position, loadedCells, snapshot, get state() { return state; }, get spanValue() { return span; } };
}
