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
 * The play scene: the player stands out on the unfinished span, lens on, with a weak timber end
 * painted red, the compass pointing at the ruined tower, two finds delivered and the beacon rings
 * glowing across the gap. All real state: the lens reads the real load field.
 */
function stagePlayShot(context) {
  const { world, player, hud, camera, screens, info, lens, field, run, inventory, quest, beaconDisplay } = context;
  const bridge = buildBridgeStubs(world);
  const deck = bridge.startLipY;

  // A girder walkway reaching out over the gorge, a weak timber segment past its end.
  for (let i = 1; i <= 8; i += 1) world.set(bridge.startLipX + i, deck, CHASM_SHOT_Z, GIRDER);
  world.set(bridge.startLipX + 3, deck + 1, CHASM_SHOT_Z, TIMBER);
  world.set(bridge.startLipX + 3, deck + 2, CHASM_SHOT_Z, LANTERN);
  world.set(bridge.startLipX + 9, deck, CHASM_SHOT_Z, TIMBER);

  computeAllStability(field, { scale: 1 });
  const weakValue = stabilityAt(field, bridge.startLipX + 9, deck, CHASM_SHOT_Z);
  const ghostCell = { x: bridge.startLipX + 9, y: deck + 1, z: CHASM_SHOT_Z };
  const ghostValue = predictStability(field, ghostCell.x, ghostCell.y, ghostCell.z, GIRDER);

  placePlayer(player, camera, bridge.startLipX + 2.5, deck + 1, CHASM_SHOT_Z + 0.5, -1.62, -0.18, 2);
  // A side-on view over the gorge: the span crosses the frame, the weak timber end sits where the
  // red tint reads, and the far beacon is visible past the gap the player still has to bridge.
  aimCamera(
    camera,
    { x: bridge.startLipX + 3.5, y: deck + 3.8, z: CHASM_SHOT_Z - 9 },
    { x: bridge.startLipX + 7.5, y: deck + 0.4, z: CHASM_SHOT_Z - 1 },
  );
  hud.setSlot(2);

  run.hearts = 2;
  run.lostHearts = 1;
  run.delivered = 2;
  run.collected = 2;
  run.carried = 1;
  run.elapsed = 128;
  run.blocksPlaced = 46;
  run.longestSpan = 7;
  inventory.add(GIRDER, 7);
  inventory.add(STONE, 11);
  inventory.add(TIMBER, 5);
  inventory.add('iron', 2);

  dressHud(hud, run, inventory, quest);
  hud.setTremor({ text: 'Next tremor in 26s', tone: 'calm' });
  hud.setStability(weakValue);
  hud.setPrompt(null);
  beaconDisplay.setDelivered(run.delivered);

  const site = quest.sites.find((entry) => !entry.collected) ?? { label: 'The Beacon', x: info.beacon.x, y: info.beacon.y, z: info.beacon.z, kind: 'beacon' };
  aimCompass(hud, player, { ...site, label: site.kind === 'beacon' ? 'The Beacon' : site.label, kind: site.kind });

  lens.setEnabled(true, camera);
  // No ghost box in this shot: the camera looks along the span, and the tint, the readout and the
  // legend already tell the story without a label clipped at the frame edge.
  lens.setGhost(null, 0);
  lens.rebuild(camera.position);
  lens.update(0, camera);
  hud.setLensActive(true);
  screens.setScreen(null);

  return {
    name: 'play',
    bridge,
    weakValue,
    ghostValue,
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
  for (let step = 0; step < 10; step += 1) collapse.update(1 / 60, player);
  for (let step = 0; step < 4; step += 1) effects.update(1 / 60, collapse.debris);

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

/** The victory scene: five rings lit, the real breakdown card over the far plateau. */
function stageVictoryShot({ world, player, hud, camera, screens, run, inventory, quest, info, beaconDisplay }) {
  run.status = 'won';
  run.hearts = 2;
  run.lostHearts = 1;
  run.delivered = 5;
  run.collected = 5;
  run.carried = 0;
  run.elapsed = 402.6;
  run.blocksPlaced = 148;
  run.longestSpan = 13;
  run.endReason = 'The beacon burns';
  const breakdown = scoreBreakdown(run);

  const beacon = info.beacon;
  placePlayer(player, camera, beacon.x - 6.5, beacon.y + 1, beacon.z + 8.5, -2.5, 0.12, 4);
  // Low and to the south west, so the five lit rings stand clear of the breakdown card.
  aimCamera(
    camera,
    { x: beacon.x - 8, y: beacon.y + 6, z: beacon.z + 10 },
    { x: beacon.x - 3, y: beacon.y + 4, z: beacon.z - 9 },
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

  if (name === 'play') return stagePlayShot(context);
  if (name === 'collapse') return stageCollapseShot(context);
  if (name === 'gameover') return stageGameOverShot(context);
  if (name === 'victory') return stageVictoryShot(context);
  if (name === 'title') return stageTitleShot(context);
  hud.setMode('title');
  return stageTitleShot(context);
}
