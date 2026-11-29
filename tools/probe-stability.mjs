#!/usr/bin/env node
// Headless probe for the twist (no browser): generate seed-7 terrain, solve the load field and time
// it, report whether any generated block starts unsupported, do the same at tremor scale, then time
// a scripted timber collapse frame by frame.
//
//   node tools/probe-stability.mjs
//   node tools/probe-stability.mjs 7

import { AIR, GIRDER, TIMBER, blockKind } from '../game/src/sim/blocks.js';
import { createCollapseSystem } from '../game/src/sim/collapse.js';
import {
  computeAllStability,
  createStabilityField,
  pruneUnsupported,
  scanUnsupported,
} from '../game/src/sim/stability.js';
import { createWorld } from '../game/src/sim/world.js';
import { generateWorld } from '../game/src/sim/worldgen.js';

const seed = Number.parseInt(process.argv[2] ?? '7', 10) || 7;

/** Unsupported blocks grouped by kind. */
function census(field) {
  const counts = new Map();
  for (const index of scanUnsupported(field)) {
    const key = blockKind(field.world.data[index]).key;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries([...counts].sort());
}

function ms(start) {
  return (performance.now() - start).toFixed(1);
}

const world = createWorld(seed);
let started = performance.now();
const info = generateWorld(world, seed);
console.log(`generated seed ${seed} in ${ms(started)} ms (${world.width}x${world.height}x${world.depth})`);

const field = createStabilityField(world);
started = performance.now();
computeAllStability(field, { scale: 1 });
console.log(`calm load solve: ${ms(started)} ms, ${field.lastWork} cells visited, ${field.anchors} anchors`);
console.log(`loose generation blocks before pruning: ${JSON.stringify(census(field))}`);
const pruned = pruneUnsupported(world, field);
console.log(`pruned ${pruned} loose generation blocks; unsupported now: ${JSON.stringify(census(field))}`);

started = performance.now();
computeAllStability(field, { scale: 2.2 });
console.log(`tremor load solve (x2.2): ${ms(started)} ms, unsupported: ${JSON.stringify(census(field))}`);
computeAllStability(field, { scale: 1 });

// A scripted span from the west lip: girders first, then timber. The timber half should come down.
const lip = (() => {
  for (let x = info.chasm.centerX; x > info.chasm.centerX - 30; x -= 1) {
    if (world.topSolidY(x, info.spawn.z) >= 26) return { x, y: world.topSolidY(x, info.spawn.z) };
  }
  return { x: info.chasm.centerX - 14, y: 30 };
})();
const z = Math.round(info.spawn.z);
for (let i = 1; i <= 12; i += 1) world.set(lip.x + i, lip.y, z, GIRDER);
for (let i = 13; i <= 18; i += 1) world.set(lip.x + i, lip.y, z, TIMBER);

const collapse = createCollapseSystem({ world, field, seed, onEvent: () => {} });
collapse.refreshAll({ scale: 1 });
const frameTimes = [];
started = performance.now();
for (let frame = 0; frame < 240; frame += 1) {
  const frameStart = performance.now();
  collapse.update(1 / 60, null);
  frameTimes.push(performance.now() - frameStart);
  if (collapse.pendingCount() === 0 && collapse.debris.length === 0) break;
}
const worst = frameTimes.reduce((best, value) => Math.max(best, value), 0);
console.log(
  `timber span: ${collapse.stats.collapsed} blocks fell, ${frameTimes.length} frames, ` +
    `worst frame ${worst.toFixed(2)} ms, total ${ms(started)} ms`,
);
console.log(`remaining unsupported: ${JSON.stringify(census(field))}`);
console.log(`block at the far tip is now ${world.get(lip.x + 18, lip.y, z) === AIR ? 'gone' : 'still there'}`);
