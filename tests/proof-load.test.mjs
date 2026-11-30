// The proof load, headless: a girder deck between two piers certifies, a deck block pulled out from
// under the mule fails the crossing, the rating follows the span, and a missing span starts nothing.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AIR, GIRDER, STONE } from '../game/src/sim/blocks.js';
import { computeAllStability, createStabilityField } from '../game/src/sim/stability.js';
import {
  certifiedLabel,
  createProofLoad,
  failedLabel,
  findProofSpan,
  loadRatingForSpan,
  spanEndNearPlayer,
} from '../game/src/sim/proof-load.js';
import { createTestWorld, fillBox } from './helpers.mjs';

const Z = 48;

function buildBridge({ removeAt = null } = {}) {
  const world = createTestWorld(7);
  fillBox(world, STONE, 40, 40, 1, 6, Z);
  fillBox(world, STONE, 52, 52, 1, 6, Z);
  for (let x = 41; x <= 51; x += 1) world.set(x, 6, Z, GIRDER);
  if (removeAt !== null) world.set(removeAt, 6, Z, AIR);
  const field = createStabilityField(world);
  computeAllStability(field);
  return { world, field };
}

test('a girder deck over a gap is found as a proof span', () => {
  const { world } = buildBridge();
  const span = findProofSpan(world);
  assert.ok(span, 'a span exists');
  assert.equal(span.axis, 'x');
  assert.equal(span.span, 11);
  assert.equal(span.y, 6);
});

test('a mule crosses a sound span and earns the CERTIFIED label', () => {
  const { world, field } = buildBridge();
  const span = findProofSpan(world);
  const proof = createProofLoad();
  assert.equal(proof.begin(span).state, 'rolling');
  for (let step = 0; step < 600 && proof.state === 'rolling'; step += 1) proof.update(1 / 30, world, field);
  const done = proof.snapshot();
  assert.equal(done.state, 'certified');
  assert.equal(done.rating, loadRatingForSpan(11));
  assert.match(done.label, /CERTIFIED/);
  assert.equal(done.label, certifiedLabel(11));
});

test('losing a deck block under the mule fails the crossing', () => {
  const { world, field } = buildBridge();
  const span = findProofSpan(world);
  const proof = createProofLoad();
  proof.begin(span);
  proof.update(0.4, world, field);
  world.set(47, 6, Z, AIR);
  for (let step = 0; step < 600 && proof.state === 'rolling'; step += 1) proof.update(1 / 30, world, field);
  const done = proof.snapshot();
  assert.equal(done.state, 'failed');
  assert.match(done.label, /FAILED/);
  assert.equal(done.label, failedLabel(11));
  assert.ok(done.failureCell, 'the failing cell is reported');
});

test('the rating grows with the span and the tag names both', () => {
  assert.equal(loadRatingForSpan(3), 1);
  assert.equal(loadRatingForSpan(13), 4);
  assert.equal(certifiedLabel(13), 'CERTIFIED · SPAN 13 · HOLDS 4 t');
});

test('the mule only starts from a span end within reach', () => {
  const { world } = buildBridge();
  const span = findProofSpan(world);
  const near = spanEndNearPlayer(span, { x: 41.5, y: 7, z: 48.5 });
  assert.ok(near, 'standing at the west end is close enough');
  const far = spanEndNearPlayer(span, { x: 20, y: 7, z: 48.5 });
  assert.equal(far, null);
});

test('no bridge means no proof load', () => {
  const world = createTestWorld(7);
  assert.equal(findProofSpan(world), null);
  const proof = createProofLoad();
  assert.equal(proof.begin(null).state, 'none');
});
