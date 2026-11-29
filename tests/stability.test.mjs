// Acceptance tests for the twist, headless: `node --test "tests/**/*.test.mjs"`.
//
// Every case builds real blocks in a real world, solves the real load rule from sim/stability.js and,
// where something should fail, runs the real collapse system from sim/collapse.js until the air is
// quiet. Nothing here knows about three.js or the DOM.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AIR, GIRDER, STONE, TIMBER } from '../game/src/sim/blocks.js';
import { createCollapseSystem } from '../game/src/sim/collapse.js';
import { STABILITY_MAX, stabilityAt, stabilityLabel } from '../game/src/sim/stability.js';
import { createTestWorld, fillBox, place, settle, solve, unsupportedCount } from './helpers.mjs';

const Z = 48;

/** A fresh test world, built by `build`, with its load field solved. */
function buildScene(build) {
  const world = createTestWorld(7);
  build(world);
  return { world, field: solve(world) };
}

/** FNV-style digest over blocks, stability and surviving debris. */
function digestOf(scene, collapse) {
  let hash = 2166136261;
  const mix = (value) => {
    hash = Math.imul(hash ^ (value >>> 0), 16777619);
  };
  for (let i = 0; i < scene.world.data.length; i += 1) {
    mix(scene.world.data[i] + scene.field.values[i] * 257);
  }
  for (const piece of collapse.debris) {
    mix(Math.round(piece.x * 1000));
    mix(Math.round(piece.y * 1000));
    mix(Math.round(piece.z * 1000));
    mix(piece.id);
  }
  return hash >>> 0;
}

test('a stacked stone pillar holds its own weight', () => {
  const scene = buildScene((w) => fillBox(w, STONE, 30, 30, 1, 8, Z));
  for (let y = 1; y <= 8; y += 1) {
    const value = stabilityAt(scene.field, 30, y, Z);
    assert.ok(value > 0, `stone at y=${y} should be held, got ${value}`);
    assert.ok(value <= STABILITY_MAX);
  }
  assert.ok(stabilityAt(scene.field, 30, 1, Z) > stabilityAt(scene.field, 30, 8, Z), 'load thins with height');
  assert.equal(unsupportedCount(scene.field), 0);
});

test('a long timber cantilever sheds its far end', () => {
  const scene = buildScene((w) => {
    fillBox(w, STONE, 40, 40, 1, 4, Z);
    for (let x = 41; x <= 50; x += 1) place(w, TIMBER, x, 4, Z);
  });
  assert.equal(scene.field.values[scene.world.indexOf(50, 4, Z)], 0, 'the far tip carries no load');

  const collapse = createCollapseSystem({ world: scene.world, field: scene.field, seed: 7 });
  collapse.refreshAll();
  const frames = settle(collapse);
  assert.ok(frames < 400, 'the timber span should settle');
  assert.ok(collapse.stats.collapsed >= 5, `expected the far end to fall, only ${collapse.stats.collapsed} fell`);
  assert.equal(scene.world.get(50, 4, Z), AIR, 'the far tip is gone');
  assert.notEqual(scene.world.get(41, 4, Z), AIR, 'the anchored end remains');
  assert.equal(unsupportedCount(scene.field), 0, 'nothing may be left floating');
});

test('the same cantilever in girders holds', () => {
  const scene = buildScene((w) => {
    fillBox(w, STONE, 40, 40, 1, 4, Z);
    for (let x = 41; x <= 50; x += 1) place(w, GIRDER, x, 4, Z);
  });
  const collapse = createCollapseSystem({ world: scene.world, field: scene.field, seed: 7 });
  assert.equal(collapse.refreshAll(), 0, 'no girder should be unsupported');
  settle(collapse);
  assert.equal(collapse.stats.collapsed, 0, 'girders span the gap without losing a block');
  assert.ok(stabilityAt(scene.field, 50, 4, Z) > 0);
});

test('a stepped stone arch holds where a flat slab of the same span falls', () => {
  const leftPier = 41;
  const rightPier = leftPier + 12;
  const centre = Math.round((leftPier + rightPier) / 2);

  function buildPiers(w) {
    fillBox(w, STONE, leftPier, leftPier, 1, 6, Z);
    fillBox(w, STONE, rightPier, rightPier, 1, 6, Z);
  }

  const slab = buildScene((w) => {
    buildPiers(w);
    for (let x = leftPier + 1; x < rightPier; x += 1) place(w, STONE, x, 6, Z);
  });
  const slabCollapse = createCollapseSystem({ world: slab.world, field: slab.field, seed: 7 });
  slabCollapse.refreshAll();
  settle(slabCollapse);
  assert.ok(slabCollapse.stats.collapsed > 0, 'a flat stone slab cannot span eleven blocks');

  const arch = buildScene((w) => {
    buildPiers(w);
    for (let x = leftPier + 1; x < rightPier; x += 1) place(w, STONE, x, 6, Z);
    // The arch proper: courses stepping down from the crown, each resting on the course beneath it,
    // so the deck is carried by stone in compression rather than by a horizontal cantilever.
    for (let x = leftPier + 1; x < rightPier; x += 1) {
      const top = Math.min(5, 6 - Math.ceil(Math.abs(x - centre) * 0.9));
      for (let y = 1; y <= top; y += 1) place(w, STONE, x, y, Z);
    }
  });
  const archCollapse = createCollapseSystem({ world: arch.world, field: arch.field, seed: 7 });
  assert.equal(archCollapse.refreshAll(), 0, 'the arch should not start with loose blocks');
  settle(archCollapse);
  assert.equal(archCollapse.stats.collapsed, 0, 'the stepped arch keeps every block');
  assert.ok(stabilityAt(arch.field, centre, 6, Z) > 0, 'the crown is held');
});

test('mining the base of a pillar drops everything above it', () => {
  const scene = buildScene((w) => fillBox(w, GIRDER, 30, 30, 1, 8, Z));
  assert.ok(stabilityAt(scene.field, 30, 8, Z) > 0, 'the pillar starts stable');

  scene.world.set(30, 1, Z, AIR);
  const collapse = createCollapseSystem({ world: scene.world, field: scene.field, seed: 7 });
  collapse.notifyEdit(30, 1, Z);
  const frames = settle(collapse);
  assert.ok(frames < 400, 'the cascade should settle');
  assert.equal(scene.world.get(30, 8, Z), AIR, 'the top of the pillar comes down');
  assert.ok(collapse.stats.collapsed >= 7, `expected the whole column to fall, got ${collapse.stats.collapsed}`);
  assert.equal(unsupportedCount(scene.field), 0);
});

test('natural rock carries load without thinning out', () => {
  const scene = buildScene((w) => {
    for (let y = 1; y <= 40; y += 1) w.setRaw(20, y, Z, STONE);
  });
  assert.equal(stabilityAt(scene.field, 20, 40, Z), STABILITY_MAX, 'undisturbed terrain is monolithic');
});

test('the same seed and the same edits collapse identically', () => {
  function run(label) {
    const scene = buildScene((w) => {
      fillBox(w, STONE, 40, 40, 1, 4, Z);
      for (let x = 41; x <= 52; x += 1) place(w, TIMBER, x, 4, Z);
      fillBox(w, GIRDER, 44, 44, 5, 8, Z);
    });
    const collapse = createCollapseSystem({ world: scene.world, field: scene.field, seed: 11 });
    collapse.refreshAll();
    for (let frame = 0; frame < 90; frame += 1) collapse.update(1 / 60, null);
    scene.world.set(40, 1, Z, AIR);
    collapse.notifyEdit(40, 1, Z);
    for (let frame = 0; frame < 240; frame += 1) collapse.update(1 / 60, null);
    return { digest: digestOf(scene, collapse), stats: { ...collapse.stats }, label };
  }

  const first = run('a');
  const second = run('b');
  assert.equal(first.digest, second.digest, 'identical builds and edits give identical rubble');
  assert.deepEqual(first.stats, second.stats);
  assert.ok(first.stats.collapsed > 0, 'the scenario should actually collapse something');
});

test('a stability label reads like a player-facing verdict', () => {
  assert.match(stabilityLabel(84), /holds/);
  assert.match(stabilityLabel(12), /will fall/);
  assert.match(stabilityLabel(0), /will fall/);
});
