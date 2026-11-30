// The Span Code and the victory trail, tested headless: the code is short, stable and round-trips,
// junk codes are refused, the six stills follow the run's own numbers, and the sparkline samples the
// real load field along the deck the player actually built.

import test from 'node:test';
import assert from 'node:assert/strict';

import { GIRDER, STONE } from '../game/src/sim/blocks.js';
import { parseSpanCode, encodeSpanCode, spanProfile, trailFor } from '../game/src/sim/span-code.js';
import { createTestWorld, fillBox, solve } from './helpers.mjs';

test('a code names the valley, the span and the certified rating', () => {
  assert.equal(encodeSpanCode({ seed: 7, span: 13, rating: 4 }), 'LS-7-SPAN13-H4');
  assert.equal(encodeSpanCode({ seed: 1042, span: 9, rating: 2 }), 'LS-42-SPAN9-H2');
});

test('a code reads back exactly, and junk never parses', () => {
  const code = encodeSpanCode({ seed: 7, span: 13, rating: 4 });
  const parsed = parseSpanCode(code);
  assert.equal(parsed.seed, 7);
  assert.equal(parsed.span, 13);
  assert.equal(parsed.rating, 4);
  assert.equal(parsed.code, code);
  assert.equal(parseSpanCode('LS-7-SPAN13-H4'.toLowerCase()).code, code, 'case is forgiven');
  assert.equal(parseSpanCode('not a code'), null);
  assert.equal(parseSpanCode('LS-7-SPAN-H4'), null);
  assert.equal(parseSpanCode('LS-7-SPAN13'), null);
  assert.equal(parseSpanCode(null), null);
});

test('?seed= and a span code can never fight: the code only carries its valley seed', () => {
  // The screenshots use ?seed=7; a 7 valley's verdict still round-trips as the same valley.
  const parsed = parseSpanCode('LS-7-SPAN13-H4');
  assert.equal(parsed.seed, 7);
  assert.equal(encodeSpanCode({ seed: parsed.seed, span: parsed.span, rating: parsed.rating }), 'LS-7-SPAN13-H4');
});

test('the trail is six stills in run order, quoting the run', () => {
  const trail = trailFor({
    blocksPlaced: 148,
    longestSpan: 13,
    proofLoads: 1,
    certifiedRating: 4,
    heartsLost: 1,
    delivered: 5,
  });
  assert.equal(trail.length, 6);
  assert.deepEqual(trail.map((stage) => stage.label), ['Deck', 'Span', 'Mule', 'Stamp', 'Hearts', 'Beacon']);
  assert.match(trail[0].detail, /148/);
  assert.match(trail[1].detail, /13/);
  assert.match(trail[3].detail, /4 t/);
  assert.match(trail[5].detail, /5 \/ 5/);
  for (let i = 1; i < trail.length; i += 1) assert.ok(trail[i].step > trail[i - 1].step);
});

test('a run with nothing built still yields six honest stages', () => {
  const trail = trailFor({});
  assert.equal(trail.length, 6);
  assert.match(trail[2].detail, /none sent/);
  assert.match(trail[3].detail, /not certified/);
  assert.match(trail[4].detail, /all kept/);
});

test('the sparkline samples the real deck along its length', () => {
  const world = createTestWorld(7);
  fillBox(world, STONE, 40, 40, 1, 4, 48);
  for (let x = 41; x <= 50; x += 1) world.set(x, 4, 48, GIRDER);
  const field = solve(world);
  const spark = spanProfile(world, field, 8);
  assert.ok(spark.length >= 2, `expected a sampled deck, got ${spark.length} points`);
  for (const value of spark) {
    assert.ok(value >= 0 && value <= 100, `stability out of range: ${value}`);
  }
  assert.ok(spark[0] >= spark[spark.length - 1], 'the anchored end carries at least as much as the tip');
});

test('no deck means no sparkline', () => {
  const world = createTestWorld(7);
  const field = solve(world);
  assert.deepEqual(spanProfile(world, field), []);
});
