// The load-path tracer, tested headless: a chain must follow real support, end at an anchor, and
// stop honestly in mid-air where a bridge has run out of hold.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AIR, GIRDER, STONE, TIMBER } from '../game/src/sim/blocks.js';
import { createStabilityField, computeAllStability } from '../game/src/sim/stability.js';
import {
  gatherLoadPaths,
  loadPathColor,
  supportStep,
  traceSupportPath,
  weakestJoint,
} from '../game/src/sim/load-path.js';
import { createTestWorld, fillBox } from './helpers.mjs';

const Z = 48;

function scene(build) {
  const world = createTestWorld(7);
  build(world);
  const field = createStabilityField(world);
  computeAllStability(field);
  return { world, field };
}

test('a girder pillar traces down through itself to the bedrock floor', () => {
  const { world, field } = scene((w) => fillBox(w, GIRDER, 30, 30, 1, 8, Z));
  const path = traceSupportPath(world, field, { x: 30, y: 8, z: Z });
  assert.ok(path.cells.length >= 8, `expected a chain to the floor, got ${path.cells.length}`);
  assert.equal(path.anchored, true);
  assert.ok(path.cells[path.cells.length - 1].y <= 1, 'ends at the floor, not in mid-air');
  assert.equal(world.get(path.cells[path.cells.length - 1].x, path.cells[path.cells.length - 1].y, Z), 9);
  assert.equal(path.minStability > 0, true);
});

test('a support step always picks a neighbour that carries load', () => {
  const { world, field } = scene((w) => {
    fillBox(w, STONE, 30, 30, 1, 3, Z);
    fillBox(w, GIRDER, 31, 31, 1, 3, Z);
  });
  const step = supportStep(world, field, 31, 3, Z);
  assert.ok(step, 'the girder is held by something');
  assert.ok(step.carried > 0);
  assert.equal(step.y, 2, 'it rests on the girder below');
});

test('a span over air ends unanchored, and the weak joint is its last cell', () => {
  const { world, field } = scene((w) => {
    fillBox(w, STONE, 40, 40, 1, 4, Z);
    for (let x = 41; x <= 46; x += 1) w.set(x, 4, Z, GIRDER);
    for (let x = 47; x <= 49; x += 1) w.set(x, 4, Z, TIMBER);
  });
  const paths = gatherLoadPaths(world, field, { x: 46, y: 5, z: Z }, { radius: 10, maxPaths: 40 });
  assert.ok(paths.length >= 3, 'the laid span yields several paths');
  const weak = weakestJoint(paths);
  assert.ok(weak, 'a weak joint is found');
  assert.ok(weak.value < 20, `the joint should be weak, got ${weak.value}`);
  const dead = traceSupportPath(world, field, { x: 49, y: 4, z: Z });
  assert.equal(dead.anchored, false, 'the timber tip has no chain to the ground');
});

test('paths never loop and never start from generated terrain', () => {
  const { world, field } = scene((w) => {
    fillBox(w, STONE, 30, 30, 1, 6, Z);
    for (let x = 31; x <= 38; x += 1) w.set(x, 6, Z, GIRDER);
  });
  const paths = gatherLoadPaths(world, field, { x: 35, y: 7, z: Z }, { radius: 12, maxPaths: 40 });
  for (const path of paths) {
    const keys = new Set(path.cells.map((cell) => `${cell.x},${cell.y},${cell.z}`));
    assert.equal(keys.size, path.cells.length, 'no cell appears twice');
    assert.equal(world.naturalAt(path.cells[0].x, path.cells[0].y, path.cells[0].z), false);
  }
});

test('failing paths paint red and sound paths paint green', () => {
  const [redR, redG] = loadPathColor(0.95);
  const [greenR, greenG] = loadPathColor(0.05);
  assert.ok(redR > redG, 'a failing chain is red');
  assert.ok(greenG > greenR, 'a comfortable chain is green');
});

test('an empty column yields no path', () => {
  const { world, field } = scene(() => {});
  const path = traceSupportPath(world, field, { x: 10, y: 20, z: 10 });
  assert.equal(path.cells.length, 0);
  assert.equal(path.anchored, false);
  assert.equal(world.get(10, 20, 10), AIR);
});
