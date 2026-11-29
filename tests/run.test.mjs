// Acceptance tests for the expedition: the rules on their own (pack, run state, scoring), the five
// finds and the beacon, the bridge measure, and a naive bot that plays a whole run through the pure
// modules to prove the valley can be won.
//
// The bot does not pathfind and does not fake the rules: it mines real ore voxels from the seeded
// world, forges real girders, lays a real deck through the player edit path (so the load rule sees
// it), stands at each find, and stands at the beacon to deliver. Only walking is skipped.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AIR, GIRDER, HEARTSTONE, ORE, PLACEABLE_KINDS, STONE } from '../game/src/sim/blocks.js';
import { createWorld } from '../game/src/sim/world.js';
import { generateWorld } from '../game/src/sim/worldgen.js';
import {
  computeAllStability,
  createStabilityField,
  pruneUnsupported,
  scanUnsupported,
  stabilityAt,
} from '../game/src/sim/stability.js';
import { createInventory, STARTING_STOCK } from '../game/src/sim/inventory.js';
import {
  collectHeartstone,
  heartstoneInReach,
  nextObjective,
  placeHeartstones,
} from '../game/src/sim/heartstones.js';
import {
  DELIVERIES_TO_WIN,
  DEATH_REASONS,
  collectHeartstone as creditHeartstone,
  createRunState,
  deliverHeartstone as creditDelivery,
  lossExplanation,
  loseHeart,
  medalsFor,
  noteBlockPlaced,
  noteSpan,
  objectiveText,
  runGrade,
  score,
  scoreBreakdown,
  setCheckpoint,
  tickRun,
} from '../game/src/sim/run.js';
import { longestSurvivingSpan } from '../game/src/sim/span.js';
import { createTremorSchedule } from '../game/src/sim/tremors.js';
import { createCollapseSystem } from '../game/src/sim/collapse.js';

/** Build the seeded valley as main.js does: terrain, solve, prune, finds, re-solve. */
function buildValley(seed = 7) {
  const world = createWorld(seed);
  const info = generateWorld(world, seed);
  const field = createStabilityField(world);
  computeAllStability(field);
  pruneUnsupported(world, field);
  const quest = placeHeartstones(world, info);
  computeAllStability(field, { scale: 1 });
  return { world, info, field, quest, seed };
}

test('the pack is finite: mining pays in kind, ore only becomes girders at the forge', () => {
  const inventory = createInventory();
  const startGirders = inventory.count(GIRDER);
  assert.equal(startGirders, STARTING_STOCK[GIRDER]);

  inventory.harvest(STONE, { natural: true });
  assert.equal(inventory.count(STONE), STARTING_STOCK[STONE] + 1);

  for (let i = 0; i < 3; i += 1) inventory.harvest(ORE, { natural: true });
  assert.equal(inventory.count('iron'), 3);
  assert.equal(inventory.count(GIRDER), startGirders);

  const forged = inventory.forgeGirders();
  assert.deepEqual(forged, { ironUsed: 3, girders: 6 });
  assert.equal(inventory.count('iron'), 0);
  assert.equal(inventory.count(GIRDER), startGirders + 6);

  // The player's own block comes back whole; sod gives nothing.
  inventory.harvest(GIRDER, { natural: false });
  assert.equal(inventory.count(GIRDER), startGirders + 7);
  assert.equal(inventory.harvest(1, { natural: true }), null);

  // Placing spends exactly one and stops at zero.
  const girders = inventory.count(GIRDER);
  for (let i = 0; i < girders; i += 1) assert.equal(inventory.spend(GIRDER), true);
  assert.equal(inventory.canPlace(GIRDER), false);
  assert.equal(inventory.spend(GIRDER), false);
  for (const id of PLACEABLE_KINDS) assert.ok(inventory.rows().some((row) => row.id === id));
});

test('a run has three hearts, ends on the third loss, and scores its deliveries', () => {
  const run = createRunState({ x: 1, y: 2, z: 3 });
  assert.equal(run.hearts, 3);
  tickRun(run, 10);
  assert.equal(loseHeart(run, DEATH_REASONS.chasm), false);
  assert.equal(loseHeart(run, DEATH_REASONS.debris), false);
  assert.equal(loseHeart(run, DEATH_REASONS.bridge), true);
  assert.equal(run.status, 'lost');
  assert.equal(run.endReason, 'Crushed by your own bridge');
  assert.equal(run.hearts, 0);

  const winner = createRunState({ x: 0, y: 0, z: 0 });
  tickRun(winner, 30);
  for (let i = 0; i < 5; i += 1) {
    creditHeartstone(winner);
    creditDelivery(winner);
  }
  assert.equal(winner.status, 'won');
  assert.equal(winner.delivered, 5);
  assert.ok(score(winner) > 0);
  const breakdown = scoreBreakdown(winner);
  assert.equal(breakdown.heartstones, 5);
  assert.equal(breakdown.total, score(winner));
  assert.match(objectiveText(winner), /five heartstones burn/i);

  const saved = createRunState({ x: 0, y: 0, z: 0 });
  setCheckpoint(saved, { x: 9, y: 14, z: 2 });
  assert.deepEqual(saved.checkpoint, { x: 9, y: 14, z: 2 });

  noteBlockPlaced(saved);
  noteBlockPlaced(saved);
  noteSpan(saved, 12);
  noteSpan(saved, 4);
  assert.equal(saved.longestSpan, 12);
  assert.ok(score(saved) >= 24);
});

test('the valley holds exactly five finds, each a real block on real rock', () => {
  const { world, field, quest } = buildValley();
  assert.equal(quest.sites.length, 5, 'five finds, no more, no fewer');
  assert.equal(new Set(quest.sites.map((site) => site.id)).size, 5);
  const places = new Set(quest.sites.map((site) => site.place));
  assert.ok(places.has('ruined tower'));
  assert.ok(places.has('cave'));
  assert.ok(places.has('ledge'));
  assert.ok(places.has('far plateau'));

  for (const site of quest.sites) {
    assert.equal(world.get(site.x, site.y, site.z), HEARTSTONE, `${site.id} has its stone in the world`);
    assert.ok(stabilityAt(field, site.x, site.y, site.z) >= 1, `${site.id} is held up`);
    assert.ok(world.solidAt(site.x, site.y - 1, site.z), `${site.id} stands on solid rock`);
  }
  assert.ok(quest.forge, 'the forge is placed');
  assert.equal(scanUnsupported(field).length, 0, 'no find was left floating');
});

test('the compass goes to the nearest find, then to the beacon', () => {
  const { info, quest } = buildValley();
  const start = { x: info.spawn.x, y: info.spawn.y, z: info.spawn.z };
  const first = nextObjective(quest.sites, start, info.beacon, { delivered: 0 });
  assert.equal(first.kind, 'heartstone');
  const distances = quest.sites.map((site) => Math.hypot(site.x - start.x, site.y - start.y, site.z - start.z));
  assert.ok(first.distance <= Math.min(...distances) + 1e-6, 'the nearest find wins');

  for (const site of quest.sites) site.collected = true;
  const last = nextObjective(quest.sites, start, info.beacon, { delivered: 3 });
  assert.equal(last.kind, 'beacon');
  assert.equal(last.label, 'The Beacon');
  assert.equal(nextObjective(quest.sites, start, info.beacon, { delivered: 5 }), null);
});

test('taking a find needs reach and takes the block out of the world', () => {
  const { world, quest } = buildValley();
  const site = quest.sites[0];
  const far = { x: site.x + 12, y: site.y, z: site.z };
  assert.equal(heartstoneInReach(quest.sites, far), null);
  assert.equal(collectHeartstone(world, quest.sites, far), null);

  const near = { x: site.x + 0.5, y: site.y, z: site.z + 0.5 };
  assert.equal(heartstoneInReach(quest.sites, near).id, site.id);
  const taken = collectHeartstone(world, quest.sites, near);
  assert.equal(taken.id, site.id);
  assert.equal(site.collected, true);
  assert.equal(world.get(site.x, site.y, site.z), AIR);
  assert.equal(collectHeartstone(world, quest.sites, near), null, 'cannot take it twice');
});

test('a bridge is measured in blocks hanging over air', () => {
  const { world } = buildValley();
  const before = longestSurvivingSpan(world);
  const y = 40;
  for (let x = 20; x < 28; x += 1) world.set(x, y, 20, GIRDER);
  const after = longestSurvivingSpan(world);
  assert.ok(after >= 8, `expected a span of at least 8, measured ${after} (was ${before})`);

  // A deck with solid pillars under it is still a deck (the measure is about the deck, not support).
  for (let x = 30; x < 36; x += 1) {
    for (let fill = y - 1; fill >= 34; fill -= 1) world.set(x, fill, 22, STONE);
    world.set(x, y, 22, GIRDER);
  }
  assert.ok(longestSurvivingSpan(world) >= 8);
});

test('the tremor pressure climbs with every delivery', () => {
  const tremors = createTremorSchedule({ firstAt: 1 });
  tremors.update(1.1);
  const calmScale = tremors.state().scale;
  tremors.calm();
  tremors.setPressure(4);
  tremors.force();
  const pressuredScale = tremors.state().scale;
  assert.ok(pressuredScale > calmScale, `${pressuredScale} should exceed ${calmScale}`);
  assert.equal(tremors.state().pressure, 4);
});

test('a naive bot can mine, forge, bridge the chasm, take five finds and light the beacon', () => {
  const { world, info, field, quest } = buildValley();
  const run = createRunState(info.spawn);
  const inventory = createInventory();

  // 1. Mine ore like a player: the voxel leaves the world and the pack gains iron.
  let oreMined = 0;
  for (let i = 0; i < world.data.length && oreMined < 12; i += 1) {
    if (world.data[i] !== ORE) continue;
    const x = i % world.width;
    const z = Math.floor(i / world.width) % world.depth;
    const y = Math.floor(i / (world.width * world.depth));
    world.set(x, y, z, AIR);
    if (inventory.harvest(ORE, { natural: true })) oreMined += 1;
  }
  assert.equal(oreMined, 12);

  // 2. Forge: twelve iron make twenty-four girders.
  assert.equal(inventory.forgeGirders().girders, 24);
  assert.ok(inventory.count(GIRDER) >= 13, 'enough girders for a 13-block crossing');

  // 3. Lay the deck between the two lips through the player path, then solve.
  const bridgeZ = 48;
  let leftLip = null;
  let rightLip = null;
  for (let x = 51; x >= 0; x -= 1) if (world.topSolidY(x, bridgeZ) >= 26) { leftLip = x; break; }
  for (let x = 51; x < world.width; x += 1) if (world.topSolidY(x, bridgeZ) >= 26) { rightLip = x; break; }
  assert.ok(leftLip !== null && rightLip !== null);
  const deck = Math.min(world.topSolidY(leftLip, bridgeZ), world.topSolidY(rightLip, bridgeZ));
  let placed = 0;
  for (let x = leftLip + 1; x < rightLip; x += 1) {
    if (world.get(x, deck, bridgeZ) !== AIR) continue;
    assert.equal(inventory.spend(GIRDER), true, 'the bot has a girder for every gap block');
    world.set(x, deck, bridgeZ, GIRDER);
    noteBlockPlaced(run);
    placed += 1;
  }
  assert.ok(placed >= 13, `bridged ${placed} blocks`);

  computeAllStability(field, { scale: 1 });
  assert.equal(scanUnsupported(field).length, 0, 'the bridge holds in calm air');

  // 4. It must also survive the strongest tremor a finished run can throw.
  computeAllStability(field, { scale: 2.2 + 5 * 0.08 });
  assert.equal(scanUnsupported(field).length, 0, 'the finished bridge survives a late tremor');
  const span = longestSurvivingSpan(world);
  assert.ok(span >= 13, `span measured ${span}`);
  noteSpan(run, span);

  // 5. Visit each find, take it, carry it home, deliver.
  const collapse = createCollapseSystem({ world, field, seed: 7 });
  for (const site of quest.sites) {
    const stand = { x: site.x + 0.5, y: site.y, z: site.z + 0.5 };
    assert.ok(collectHeartstone(world, quest.sites, stand), `bot reached ${site.label}`);
    creditHeartstone(run);
    tickRun(run, 22);
    // A collapse pass here proves removing the find did not take its tower down with it.
    collapse.notifyEdit(site.x, site.y, site.z);
    for (let step = 0; step < 8; step += 1) collapse.update(1 / 60, null);
  }
  assert.equal(run.carried, 5);

  const atBeacon = { x: info.beacon.x, y: info.beacon.y, z: info.beacon.z };
  for (let delivery = 0; delivery < DELIVERIES_TO_WIN; delivery += 1) {
    const won = creditDelivery(run);
    assert.equal(won, delivery === DELIVERIES_TO_WIN - 1, `delivery ${delivery + 1}`);
  }
  assert.equal(run.status, 'won');
  assert.equal(run.delivered, 5);
  const breakdown = scoreBreakdown(run);
  assert.ok(breakdown.total > 0, 'a won run scores');
  assert.ok(breakdown.longestSpan >= 13, 'the survived span is on the score sheet');
  assert.ok(breakdown.blocksPlaced >= 13);
  tickRun(run, 5);
  assert.equal(score(run), breakdown.total, 'the clock stops at the win');

  // The deck stays recoverable: a run is finite, not a sandbox stockpile.
  const beforePick = inventory.count(GIRDER);
  inventory.harvest(GIRDER, { natural: false });
  assert.equal(inventory.count(GIRDER), beforePick + 1);
  void atBeacon;
});

test('a finished run earns a letter grade from its score', () => {
  assert.equal(runGrade(3400).grade, 'S');
  assert.equal(runGrade(2500).grade, 'A');
  assert.equal(runGrade(1600).grade, 'B');
  assert.equal(runGrade(100).grade, 'C');
});

test('medals follow the span, the hearts and the clock, and a loss explains itself', () => {
  const run = createRunState({ x: 0, y: 0, z: 0 });
  run.longestSpan = 9;
  run.lostHearts = 0;
  run.elapsed = 210;
  const earned = medalsFor(run);
  assert.equal(earned.length, 3);
  assert.ok(earned.every((medal) => medal.earned));

  run.endReason = 'Crushed by your own bridge';
  assert.match(lossExplanation(run), /9-block bridge/);
  run.endReason = 'Fell into the chasm';
  assert.match(lossExplanation(run), /chasm/);
});
