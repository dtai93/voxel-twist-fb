// The scenes behind ?shot=. Each starts from the seeded valley, applies a fixed set of edits and a
// fixed camera, and returns what it staged, so a screenshot is identical on every run. They are not
// paintings: `title` puts the title screen over a fixed frame of the same fly-over the menu uses,
// `play` stands the player on a half-built span with the load lens on and a real expedition HUD,
// `collapse` runs the real collapse system under a tremor, and `gameover` / `victory` fill the real
// end screens from a real run state. Staging only.

import { AIR, GIRDER, LANTERN, PLACEABLE_KINDS, STONE, TIMBER } from './sim/blocks.js';
import { CHASM_CENTER_X, PLATEAU_HEIGHT } from './sim/worldgen.js';
import { PLAYER_EYE_HEIGHT } from './sim/player.js';
import { computeAllStability, predictStability, stabilityAt } from './sim/stability.js';
import { objectiveText, score, scoreBreakdown } from './sim/run.js';
import { bearingToTarget } from './ui/compass.js';

const CHASM_SHOT_Z = 48;
const TREMOR_SHOT_SCALE = 2.4;

/** Point a camera from `from` at `to`, using the game's yaw/pitch convention. */
export function aimCamera(camera, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  camera.position.set(from.x, from.y, from.z);
  camera.rotation.set(pitch, yaw, 0);
}

/** The plateau rim walking out from the canyon's middle: the first column back at plateau height. */
function findLip(world, z, startX, direction) {
  for (let step = 0; step < 26; step += 1) {
    const x = startX + step * direction;
    const top = world.topSolidY(x, z);
    if (top >= PLATEAU_HEIGHT - 4) return { x, top };
  }
  return { x: startX, top: world.topSolidY(startX, z) };
}

/**
 * Lay two short girder stubs out over the chasm, one from each lip, with a lantern on each end: the
 * unfinished span the player is meant to bridge. Anchored into solid ground, nothing floating.
 */
function buildBridgeStubs(world) {
  const startLip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, 1);
  const y = startLip.top;

  for (let i = 1; i <= 6; i += 1) {
    const x = startLip.x + i;
    if (world.get(x, y, CHASM_SHOT_Z) === AIR) world.set(x, y, CHASM_SHOT_Z, GIRDER);
  }

  const farY = farLip.top;
  for (let i = 1; i <= 2; i += 1) {
    const x = farLip.x - i;
    if (world.get(x, farY, CHASM_SHOT_Z) === AIR) world.set(x, farY, CHASM_SHOT_Z, GIRDER);
  }
  world.set(farLip.x - 2, farY + 1, CHASM_SHOT_Z, LANTERN);

  return { startLipX: startLip.x, startLipY: startLip.top, farLipX: farLip.x, farLipY: farLip.top };
}

/**
 * The title screen's camera: a slow orbit over the gorge, looking down the canyon toward the far
 * beacon. Called with `time = 0` by the shot and with a growing clock by the live menu.
 */
export function frameTitleView(camera, world, time = 0) {
  const lip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const sway = Math.sin(time * 0.22) * 1.2;
  // Above the gorge looking down its length: the canyon cuts the frame, the far beacon sits beyond
  // it, and the fly-over drifts just enough to feel alive behind the title card.
  const from = { x: CHASM_CENTER_X - 3 + sway, y: lip.top + 14 + Math.sin(time * 0.3) * 1.1, z: CHASM_SHOT_Z - 17 };
  const to = { x: CHASM_CENTER_X + 3, y: lip.top - 11, z: CHASM_SHOT_Z + 34 };
  aimCamera(camera, from, to);
}

/** Stand the player at a point, at rest, facing `yaw`/`pitch`, and park the camera at the eye. */
function placePlayer(player, camera, x, y, z, yaw, pitch, slot) {
  player.x = x;
  player.y = y;
  player.z = z;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.yaw = yaw;
  player.pitch = pitch;
  player.onGround = true;
  player.selectedSlot = slot;
  camera.position.set(x, y + PLAYER_EYE_HEIGHT, z);
  camera.rotation.set(pitch, yaw, 0);
}

/** Point the HUD compass at a target the same way the loop does. */
function aimCompass(hud, player, target) {
  hud.compass.setTarget({
    label: target.label,
    kind: target.kind ?? 'heartstone',
    distance: Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z),
    angle: bearingToTarget(player, target),
  });
}

/** Fill the in-game HUD from a partial run state, so every scene shows the same furniture. */
function dressHud(hud, run, inventory, quest) {
  hud.setMode('playing');
  hud.setHearts(run.hearts);
  hud.setScore(score(run));
  hud.setFinds(run.delivered, run.carried);
  hud.setObjective(objectiveText(run));
  hud.setInventory(inventory.rows());
  hud.setTipsVisible(run.elapsed < 60);
}

/** The title scene: the real menu card over the real fly-over. */
function stageTitleShot({ world, player, camera, hud, screens, run, beaconDisplay }) {
  screens.setScreen('title');
  hud.setMode('title');
  beaconDisplay.setDelivered(0);
  frameTitleView(camera, world, 0);
  player.x = Math.round(world.width / 2);
  player.z = CHASM_SHOT_Z;
  return { name: 'title', twist: 'title screen over the valley fly-over' };
}

/**
 * The lens scene: a first-person view standing out on a girder span with four timbers lashed to its
 * end, all of it tinted by the real load lens. The weak timber tip is red; the ghost of the next
 * girder hangs past it with a predicted verdict, so the shot shows the instrument rather than telling
 * about it. Two finds are delivered and one is in the pack.
 */
function stageLensShot(context) {
  const { world, player, hud, camera, screens, info, lens, field, run, inventory, quest, beaconDisplay } = context;
  const bridge = buildBridgeStubs(world);
  const deck = bridge.startLipY;
  const z = CHASM_SHOT_Z;

  // Seven girders carry a three-wide walk, then three timbers hang off the end over open air: the
  // tint runs green to red at the tip, and the ghost of one more timber is predicted to fall.
  for (let i = 1; i <= 7; i += 1) {
    for (let zz = z - 1; zz <= z + 1; zz += 1) world.set(bridge.startLipX + i, deck, zz, GIRDER);
  }
  for (let i = 8; i <= 10; i += 1) {
    for (let zz = z - 1; zz <= z + 1; zz += 1) world.set(bridge.startLipX + i, deck, zz, TIMBER);
  }
  world.set(bridge.startLipX + 3, deck + 1, z + 1, LANTERN);

  computeAllStability(field, { scale: 1 });
  const weakValue = stabilityAt(field, bridge.startLipX + 10, deck, z);
  const ghostCell = { x: bridge.startLipX + 11, y: deck, z };
  const ghostValue = predictStability(field, ghostCell.x, ghostCell.y, ghostCell.z, TIMBER);

  // Stand on the second girder and look over the right edge of the deck, so the chasm's depth fills
  // the frame and the failing timber tip and its red ghost sit clear ahead.
  placePlayer(player, camera, bridge.startLipX + 3.5, deck + 1, z + 0.5, -1.3, -0.28, 1);
  hud.setSlot(1);

  run.hearts = 2;
  run.lostHearts = 1;
  run.delivered = 2;
  run.collected = 3;
  run.carried = 1;
  run.elapsed = 128;
  run.blocksPlaced = 46;
  run.longestSpan = 10;
  inventory.add(GIRDER, 7);
  inventory.add(STONE, 11);
  inventory.add(TIMBER, 4);
  inventory.add(LANTERN, 1);
  inventory.add('iron', 2);

  dressHud(hud, run, inventory, quest);
  hud.setTremor({ text: 'Next tremor in 26s', tone: 'calm' });
  hud.setStability(ghostValue);
  hud.setMiningProgress(0);
  hud.setPrompt(null);
  beaconDisplay.setDelivered(run.delivered);

  const site = quest.sites.find((entry) => !entry.collected) ?? { label: 'The Beacon', x: info.beacon.x, y: info.beacon.y, z: info.beacon.z, kind: 'beacon' };
  aimCompass(hud, player, { ...site, label: site.kind === 'beacon' ? 'The Beacon' : site.label, kind: site.kind });

  lens.setEnabled(true, camera);
  lens.setGhost(ghostCell, ghostValue);
  lens.rebuild(camera.position);
  lens.update(0, camera);
  hud.setLensActive(true);
  screens.setScreen(null);

  return {
    name: 'lens',
    bridge,
    weakValue,
    ghostValue,
    ghostCell,
    lensFaces: lens.faceCount,
    objective: objectiveText(run),
  };
}

/**
 * The collapse scene: a timber derrick on the lip with a girder arm out over the gap and stone
 * counterweights on the tip. A tremor multiplies the decay, the arm gives way, and the collapse
 * system is run for ten fixed steps so the shot catches real debris and dust in the air.
 */
function stageCollapseShot({ world, player, hud, camera, screens, info, lens, field, collapse, effects, run, inventory, quest, beaconDisplay }) {
  const lip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const base = lip.top;
  const towerX = lip.x - 2;

  for (let height = 1; height <= 6; height += 1) world.set(towerX, base + height, CHASM_SHOT_Z, TIMBER);
  for (let i = 0; i <= 8; i += 1) world.set(towerX + i, base + 7, CHASM_SHOT_Z, GIRDER);
  for (const [dx, dy] of [[6, 8], [7, 8], [8, 8], [8, 9]]) {
    world.set(towerX + dx, base + dy, CHASM_SHOT_Z, STONE);
  }
  for (let height = 1; height <= 4; height += 1) world.set(towerX + 2, base + height, CHASM_SHOT_Z + 2, TIMBER);

  lens.setEnabled(false, camera);
  hud.setLensActive(false);
  collapse.reset();
  const queued = collapse.refreshAll({ scale: TREMOR_SHOT_SCALE });
  for (let step = 0; step < 16; step += 1) collapse.update(1 / 60, player);
  for (let step = 0; step < 8; step += 1) effects.update(1 / 60, collapse.debris);

  player.x = info.spawn.x;
  player.y = info.spawn.y;
  player.z = info.spawn.z;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.onGround = true;

  aimCamera(
    camera,
    { x: lip.x + 1.5, y: base + 8, z: CHASM_SHOT_Z - 9 },
    { x: lip.x + 2, y: base + 3.5, z: CHASM_SHOT_Z },
  );

  run.hearts = 1;
  run.lostHearts = 2;
  run.delivered = 1;
  run.collected = 2;
  run.carried = 1;
  run.elapsed = 186;
  run.blocksPlaced = 72;
  run.longestSpan = 9;
  dressHud(hud, run, inventory, quest);
  hud.setTremor({ text: 'TREMOR — hold on', tone: 'active' });
  hud.setStability(null);
  hud.setPrompt(null);
  hud.setDamageVignette(1);
  beaconDisplay.setDelivered(run.delivered);
  hud.compass.setTarget(null);
  screens.setScreen(null);

  return {
    name: 'collapse',
    queued,
    collapsed: collapse.stats.collapsed,
    debris: collapse.debris.length,
    lensFaces: lens.faceCount,
  };
}

/** The game-over scene: a real lost run, with the reason, the score and the best score. */
function stageGameOverShot({ world, player, hud, camera, screens, run, inventory, quest, info, beaconDisplay }) {
  const lip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  buildBridgeStubs(world);

  run.status = 'lost';
  run.hearts = 0;
  run.lostHearts = 3;
  run.delivered = 2;
  run.collected = 2;
  run.carried = 0;
  run.elapsed = 214.4;
  run.blocksPlaced = 63;
  run.longestSpan = 9;
  run.endReason = 'Crushed by your own bridge';
  run.lastDeath = run.endReason;
  const final = Math.max(0, score(run));

  placePlayer(player, camera, lip.x - 6, lip.top + 1, CHASM_SHOT_Z + 7, -2.1, -0.12, 2);
  aimCamera(
    camera,
    { x: CHASM_CENTER_X - 9, y: lip.top + 12, z: CHASM_SHOT_Z + 20 },
    { x: CHASM_CENTER_X + 6, y: lip.top - 8, z: CHASM_SHOT_Z - 6 },
  );

  hud.setMode('lost');
  hud.setPrompt(null);
  beaconDisplay.setDelivered(run.delivered);
  screens.setGameOver({
    reason: run.endReason,
    score: final,
    best: Math.max(final + 210, 1640),
    delivered: run.delivered,
    seconds: Math.round(run.elapsed),
    collected: run.collected,
  });
  screens.setScreen('gameover');

  return { name: 'gameover', reason: run.endReason, score: final };
}

/**
 * A stone arch bridge across the chasm at the shot's z: a masonry wall rooted on the canyon floor,
 * three arched openings, a four-deep stone deck and parapets. Every block is either carried from the
 * floor below or within a short stone span of a pier, so the bridge holds under the real load rule.
 */
function buildStoneArchBridge(world, field) {
  const z = CHASM_SHOT_Z;
  const startLip = findLip(world, z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, z, CHASM_CENTER_X, 1);
  const deck = farLip.top;
  const x0 = startLip.x + 1;
  const x1 = farLip.x - 1;

  // The canyon floor under each column, recorded before the masonry goes up: once the wall is there,
  // topSolidY would answer with the wall's own crown and no arch could be cut.
  const floors = new Map();
  for (let x = x0; x <= x1; x += 1) floors.set(x, world.topSolidY(x, z - 1));

  // The masonry wall under the deck, one block thick at z - 1 (the face the camera sees).
  for (let x = x0; x <= x1; x += 1) {
    for (let y = floors.get(x) + 1; y <= deck - 1; y += 1) {
      if (world.get(x, y, z - 1) === AIR) world.set(x, y, z - 1, STONE);
    }
  }

  // One broad stepped arch, cut only from the masonry; the piers at 45-47 and 55-57 stay. The profile
  // is the number of stone rows kept under the deck at each column, deepest at the haunches and one at
  // the crown, so the soffit is a thick stepped curve rather than a post-and-lintel gap.
  const ARCH_LEFT = x0 + 3;
  const ARCH_PROFILE = [10, 8, 6, 4, 6, 8, 10];
  for (let i = 0; i < ARCH_PROFILE.length; i += 1) {
    const x = ARCH_LEFT + i;
    const keep = ARCH_PROFILE[i];
    for (let y = floors.get(x) + 1; y <= deck - keep - 1; y += 1) world.set(x, y, z - 1, AIR);
    // A lantern set into the masonry at the arch springing traces the ring in amber.
    const rim = deck - keep;
    if (world.get(x, rim, z - 1) === STONE) world.set(x, rim, z - 1, LANTERN);
  }

  // The deck is four blocks deep, with a parapet on each outer edge.
  for (let x = startLip.x; x <= farLip.x; x += 1) {
    for (let zz = z - 2; zz <= z + 1; zz += 1) {
      if (world.get(x, deck, zz) === AIR) world.set(x, deck, zz, STONE);
    }
    for (const edge of [z - 2, z + 1]) {
      if (world.get(x, deck + 1, edge) === AIR) world.set(x, deck + 1, edge, STONE);
    }
  }
  for (const x of [x0 + 1, x0 + 5, x1 - 1]) {
    if (world.get(x, deck + 2, z + 1) === AIR) world.set(x, deck + 2, z + 1, LANTERN);
  }
  computeAllStability(field, { scale: 1 });
  return { x0, x1, deck, z, span: x1 - x0 + 1 };
}

/** The victory scene: the stone arch bridge, five lit rings, and the real breakdown card. */
function stageVictoryShot({ world, player, hud, camera, screens, run, inventory, quest, info, beaconDisplay, field }) {
  const bridge = buildStoneArchBridge(world, field);
  run.status = 'won';
  run.hearts = 2;
  run.lostHearts = 1;
  run.delivered = 5;
  run.collected = 5;
  run.carried = 0;
  run.elapsed = 402.6;
  run.blocksPlaced = 148;
  run.longestSpan = bridge.span;
  run.endReason = 'The beacon burns';
  const breakdown = scoreBreakdown(run);

  const beacon = info.beacon;
  // South of the bridge and a little above it: the deck and its three arches fill the lower left,
  // the lit tower stands clear of the card on the right.
  placePlayer(player, camera, 50, bridge.deck + 8, 72, 0, -0.34, 4);
  aimCamera(
    camera,
    { x: 50, y: bridge.deck + 8, z: 72 },
    { x: 51, y: bridge.deck - 4, z: 47 },
  );

  hud.setMode('won');
  hud.setPrompt(null);
  beaconDisplay.setDelivered(5);
  screens.setVictory({ breakdown, best: Math.max(breakdown.total + 120, 3180), seconds: breakdown.seconds });
  screens.setScreen('victory');

  return { name: 'victory', score: breakdown.total, delivered: run.delivered, longestSpan: run.longestSpan };
}

/**
 * Stage `name` and return what was staged. The fallback is the title scene, so an unknown name still
 * produces a valid screenshot instead of a blank page.
 */
export function stageShot(name, context) {
  const { world, hud, camera, field, lens } = context;
  if (field) computeAllStability(field, { scale: 1 });
  if (lens) lens.setEnabled(false, camera);

  if (name === 'lens' || name === 'play') return stageLensShot(context);
  if (name === 'collapse') return stageCollapseShot(context);
  if (name === 'gameover') return stageGameOverShot(context);
  if (name === 'victory') return stageVictoryShot(context);
  if (name === 'title') return stageTitleShot(context);
  hud.setMode('title');
  return stageTitleShot(context);
}
