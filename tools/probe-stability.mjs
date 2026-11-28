#!/usr/bin/env node
// Headless probe for the twist (no browser): generate the seed-7 world, solve the load field, report
// how long that takes and whether any natural block starts unsupported, then do the same at tremor
// scale and finally time a scripted timber collapse frame by frame.
//
//   node tools/probe-stability.mjs
//   node tools/probe-stability.mjs 7

import { AIR, GIRDER, TIMBER, blockKind } from '../game/src/sim/blocks.js';
import { createCollapseSystem } from '../game/src/sim/collapse.js';
import { createStabilityField, computeAllStability, pruneUnsupported, scanUnsupported } from '../game/src/sim/stability.js';
import { createWorld } from '../game/src/sim/world.js';
import { generateWorld } from '../game/src/sim/worldgen.js';

const seed = Number.parseInt(process.argv[2] ?? '7', 10) || 7;

function census(field) {
  const counts = new Map();
  for (const index of scanUnsupported(field)) {
    const id = field.world.data[index];
    counts.set(blockKind(id).key, (counts.get(blockKind(id).key) ?? 0) + 1);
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

// A scripted timber span from the west lip: the far half should come down on its own.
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
const frames = [];
started = performance.now();
for (let frame = 0; frame < 240; frame += 1) {
  const frameStart = performance.now();
  collapse.update(1 / 60, null);
  frames.push(performance.now() - frameStart);
  if (collapse.pendingCount() === 0 && collapse.debris.length === 0) break;
}
const worst = frames.reduce((best, value) => Math.max(best, value), 0);
console.log(`timber span: ${collapse.stats.collapsed} blocks fell, ${frames.length} frames, ` +
  `worst frame ${worst.toFixed(2)} ms, total ${ms(started)} ms`);
console.log(`remaining unsupported: ${JSON.stringify(census(field))}`);
console.log(`block at the far tip is now ${world.get(lip.x + 18, lip.y, z) === AIR ? 'gone' : 'still there'}`);
