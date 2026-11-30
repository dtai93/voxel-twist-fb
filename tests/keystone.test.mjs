// Keystone and scaffold, simulated headless: a crown stone seated between stones turns into an
// anchor that locks the arch it sits in, and scaffold timber keeps a twenty-second clock.

import test from 'node:test';
import assert from 'node:assert/strict';

import { KEYSTONE, STONE } from '../game/src/sim/blocks.js';
import {
  applyKeystoneLocks,
  computeAllStability,
  createStabilityField,
  stabilityAt,
} from '../game/src/sim/stability.js';
import { SCAFFOLD_LIFETIME, createScaffoldLedger } from '../game/src/sim/scaffold.js';
import { createInventory } from '../game/src/sim/inventory.js';
import { createTestWorld, fillBox } from './helpers.mjs';

const Z = 48;

/** Two piers and a beam between them at y = 6, optionally crowned with a keystone. */
function laidBeam({ crown = false } = {}) {
  const world = createTestWorld(7);
  fillBox(world, STONE, 40, 40, 1, 5, Z);
  fillBox(world, STONE, 48, 48, 1, 5, Z);
  for (let x = 41; x <= 47; x += 1) world.set(x, 6, Z, STONE);
  if (crown) world.set(44, 6, Z, KEYSTONE);
  const field = createStabilityField(world);
  computeAllStability(field);
  return { world, field };
}

test('a plain stone beam runs out of hold before it reaches the far pier', () => {
  const { field } = laidBeam();
  assert.ok(stabilityAt(field, 47, 6, Z) < 1, 'the far stone cannot hang on its own');
});

test('the same beam with a keystone at the crown holds all the way across', () => {
  const { world, field } = laidBeam({ crown: true });
  assert.equal(world.get(44, 6, Z), KEYSTONE);
  assert.ok(stabilityAt(field, 44, 6, Z) >= 99, 'the crown becomes an anchor');
  assert.ok(stabilityAt(field, 47, 6, Z) >= 20, `the far stone is locked in, got ${stabilityAt(field, 47, 6, Z)}`);
  assert.ok(stabilityAt(field, 45, 6, Z) > stabilityAt(field, 47, 6, Z));
});

test('a keystone not seated between stones stays ordinary', () => {
  const world = createTestWorld(7);
  world.set(44, 7, Z, KEYSTONE);
  const field = createStabilityField(world);
  computeAllStability(field);
  assert.equal(stabilityAt(field, 44, 7, Z), 0);
  assert.equal(applyKeystoneLocks(field), 1);
});

test('mining a keystone back out refunds it, and scaffold too', () => {
  const inventory = createInventory();
  assert.deepEqual(inventory.mineYield(KEYSTONE, { natural: false }), { kind: KEYSTONE, count: 1 });
  assert.deepEqual(inventory.mineYield(16, { natural: false }), { kind: 16, count: 1 });
});

test('scaffold timber holds for its lifetime then reports itself as expired', () => {
  const ledger = createScaffoldLedger();
  const cell = { x: 4, y: 9, z: 12 };
  ledger.add(cell, 100);
  assert.equal(ledger.size(), 1);
  assert.equal(ledger.remaining(cell, 105), SCAFFOLD_LIFETIME - 5);
  assert.deepEqual(ledger.aboutToGo(115), []);
  assert.deepEqual(ledger.aboutToGo(117), [{ ...cell, seconds: 3 }]);
  assert.deepEqual(ledger.update(119), []);
  assert.deepEqual(ledger.update(120), [cell]);
  assert.equal(ledger.size(), 0);
  assert.equal(ledger.remaining(cell, 121), null);
});
