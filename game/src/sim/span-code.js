// The Span Code and the victory trail.
//
// A finished run gets one short string that names the valley it was won in, the span it bragged
// about and how many tonnes the proof load certified: `LS-7-SPAN13-H4`. It is printed on the stamp,
// on the HUD and on the victory card, and `?span=` restores the valley from it. Everything here is
// pure simulation: no three.js, no DOM, so the tests can hold the format still.

import { stabilityAt } from './stability.js';
import { isBridgeCell } from './span.js';

/** Build the code from the parts a run actually earned. */
export function encodeSpanCode({ seed = 0, span = 0, rating = 0 } = {}) {
  const valley = Math.abs(Math.round(seed)) % 1000;
  const blocks = Math.max(0, Math.round(span));
  const holds = Math.max(0, Math.min(9, Math.round(rating)));
  return `LS-${valley}-SPAN${blocks}-H${holds}`;
}

/** Read a code back. Anything that is not one of ours returns null. */
export function parseSpanCode(code) {
  if (typeof code !== 'string') return null;
  const match = /^LS-(\d{1,3})-SPAN(\d{1,2})-H(\d)$/i.exec(code.trim());
  if (!match) return null;
  const seed = Number.parseInt(match[1], 10);
  const span = Number.parseInt(match[2], 10);
  const rating = Number.parseInt(match[3], 10);
  if (!Number.isFinite(seed) || !Number.isFinite(span) || !Number.isFinite(rating)) return null;
  return { seed, span, rating, code: encodeSpanCode({ seed, span, rating }) };
}

/**
 * Six stills of the expedition, in the order a run happens: the deck, the span that held, the mule
 * that proved it, the stamp, the hearts it cost and the beacon. `step` runs 0..1 and tints the strip.
 */
export function trailFor(run = {}) {
  const blocks = Math.round(run.blocksPlaced ?? 0);
  const span = Math.round(run.longestSpan ?? 0);
  const loads = Math.round(run.proofLoads ?? 0);
  const rating = Math.round(run.certifiedRating ?? 0);
  const lost = Math.round(run.heartsLost ?? 0);
  const delivered = Math.round(run.delivered ?? 0);
  return [
    { label: 'Deck', detail: `${blocks} blocks`, step: 0.08 },
    { label: 'Span', detail: `${span} over air`, step: 0.26 },
    { label: 'Mule', detail: loads > 0 ? `${loads} crossing${loads === 1 ? '' : 's'}` : 'none sent', step: 0.44 },
    { label: 'Stamp', detail: rating > 0 ? `holds ${rating} t` : 'not certified', step: 0.62 },
    { label: 'Hearts', detail: lost > 0 ? `${lost} lost` : 'all kept', step: 0.8 },
    { label: 'Beacon', detail: `${delivered} / 5 lit`, step: 1 },
  ];
}

/**
 * The stability of the player's longest deck, sampled along it: the sparkline on the card. Finds the
 * best run of bridge cells the way sim/span.js measures it, then reads the load field at up to
 * `samples` evenly spaced cells. Returns [] when no deck survives.
 */
export function spanProfile(world, field, samples = 12) {
  let best = { length: 0, cells: [] };
  const { width, height, depth } = world;

  const consider = (cells) => {
    if (cells.length > best.length) best = { length: cells.length, cells };
  };

  for (let y = 2; y < height; y += 1) {
    for (let z = 0; z < depth; z += 1) {
      let run = [];
      for (let x = 0; x < width; x += 1) {
        if (isBridgeCell(world, x, y, z)) {
          run.push({ x, y, z });
        } else {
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
        if (isBridgeCell(world, x, y, z)) {
          run.push({ x, y, z });
        } else {
          consider(run);
          run = [];
        }
      }
      consider(run);
    }
  }

  if (best.cells.length === 0) return [];
  const count = Math.min(samples, best.cells.length);
  const values = [];
  for (let i = 0; i < count; i += 1) {
    const index = count === 1 ? 0 : Math.round((i * (best.cells.length - 1)) / (count - 1));
    const cell = best.cells[index];
    values.push(Math.max(0, Math.min(100, Math.round(stabilityAt(field, cell.x, cell.y, cell.z)))));
  }
  return values;
}
