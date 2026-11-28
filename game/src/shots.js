// The scenes behind ?shot=. Each starts from the seeded world, applies a fixed set of edits and a
// fixed camera, and returns what it staged, so a screenshot is identical every run. `title`, `play`
// and `depth` show the S1 foundation; `lens` shows a half-built girder span with the load lens on and
// one weak timber segment glowing red; `collapse` stages a timber derrick, trips a tremor and runs
// the real collapse system for two thirds of a second, leaving real debris in the air. This is
// staging only: it drives the real world, the real rule and the real camera.

import { AIR, GIRDER, LANTERN, PLACEABLE_KINDS, STONE, TIMBER } from './sim/blocks.js';
import { CHASM_CENTER_X, PLATEAU_HEIGHT } from './sim/worldgen.js';
import { PLAYER_EYE_HEIGHT } from './sim/player.js';
import { computeAllStability, predictStability, stabilityAt } from './sim/stability.js';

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

  // A shorter, higher return on the far side, so the gap reads as a span waiting to be finished.
  const farY = farLip.top;
  for (let i = 1; i <= 2; i += 1) {
    const x = farLip.x - i;
    if (world.get(x, farY, CHASM_SHOT_Z) === AIR) world.set(x, farY, CHASM_SHOT_Z, GIRDER);
  }
  world.set(farLip.x - 2, farY + 1, CHASM_SHOT_Z, LANTERN);

  return { startLipX: startLip.x, startLipY: startLip.top, farLipX: farLip.x, farLipY: farLip.top };
}

/** The fixed title-screen view: above the canyon, looking down its length toward the mountains. */
export function frameTitleView(camera, world) {
  const lip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const from = { x: CHASM_CENTER_X, y: lip.top + 13, z: CHASM_SHOT_Z - 16 };
  const to = { x: CHASM_CENTER_X + 2, y: lip.top - 14, z: CHASM_SHOT_Z + 34 };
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

/**
 * The load-lens scene: a girder walkway reaching out over the gorge, one weak timber segment past
 * the end of the girders (red, unsupported), and the ghost of a block above it reading "will fall".
 */
function stageLensShot({ world, player, hud, camera, lens, field }) {
  const lip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const deck = lip.top;
  for (let i = 1; i <= 9; i += 1) world.set(lip.x + i, deck, CHASM_SHOT_Z, GIRDER);
  // A lantern post two girders in, so the walkway reads as a built thing rather than a strip.
  world.set(lip.x + 3, deck + 1, CHASM_SHOT_Z, TIMBER);
  world.set(lip.x + 3, deck + 2, CHASM_SHOT_Z, LANTERN);
  // The weak segment: timber cannot cantilever as far as a girder, and the rule shows it.
  world.set(lip.x + 10, deck, CHASM_SHOT_Z, TIMBER);

  computeAllStability(field, { scale: 1 });
  const weakValue = stabilityAt(field, lip.x + 10, deck, CHASM_SHOT_Z);
  const ghostCell = { x: lip.x + 10, y: deck + 1, z: CHASM_SHOT_Z };
  const ghostValue = predictStability(field, ghostCell.x, ghostCell.y, ghostCell.z, GIRDER);

  // Side-on from over the gorge: the span crosses the frame, the drop is under it, and the weak
  // segment sits at the far end where the red tint and the ghost label both read.
  placePlayer(player, camera, lip.x + 2.5, lip.top + 1, CHASM_SHOT_Z + 0.5, -Math.PI / 2, -0.1, 3);
  aimCamera(
    camera,
    { x: lip.x + 3.5, y: lip.top + 3.4, z: CHASM_SHOT_Z - 7 },
    { x: lip.x + 5.5, y: lip.top + 0.2, z: CHASM_SHOT_Z },
  );

  lens.setEnabled(true, camera);
  // A screenshot has one frame to show the whole lens, so fill it in now rather than over frames.
  lens.rebuild(camera.position);
  lens.setGhost(ghostCell, ghostValue);
  lens.update(0, camera);
  hud.setMode('playing');
  hud.setLensActive(true);
  hud.setStability(weakValue);
  hud.setTremor({ text: 'Next tremor in 34s', tone: 'calm' });
  hud.setHealth(100);

  return { name: 'lens', deck, weakValue, ghostValue, lensFaces: lens.faceCount };
}

/**
 * The collapse scene: a timber derrick on the lip with a girder arm out over the gap and stone
 * counterweights on the tip. A tremor multiplies the decay, the arm gives way, and the collapse
 * system is run for 40 fixed steps so the shot catches real debris and dust in the air.
 */
function stageCollapseShot({ world, player, hud, camera, info, lens, field, collapse, effects }) {
  const lip = findLip(world, CHASM_SHOT_Z, CHASM_CENTER_X, -1);
  const base = lip.top;
  const towerX = lip.x - 2;

  for (let height = 1; height <= 6; height += 1) world.set(towerX, base + height, CHASM_SHOT_Z, TIMBER);
  for (let i = 0; i <= 8; i += 1) world.set(towerX + i, base + 7, CHASM_SHOT_Z, GIRDER);
  for (const [dx, dy] of [[6, 8], [7, 8], [8, 8], [8, 9]]) {
    world.set(towerX + dx, base + dy, CHASM_SHOT_Z, STONE);
  }
  // A second, shorter post gives the failure a silhouette to fall past.
  for (let height = 1; height <= 4; height += 1) world.set(towerX + 2, base + height, CHASM_SHOT_Z + 2, TIMBER);

  lens.setEnabled(false, camera);
  hud.setLensActive(false);
  collapse.reset();
  const queued = collapse.refreshAll({ scale: TREMOR_SHOT_SCALE });
  // Ten steps (~0.17 s): the arm has just let go, so the derrick still reads as a derrick.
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

  hud.setMode('playing');
  hud.setTremor({ text: 'TREMOR — hold on', tone: 'active' });
  hud.setHealth(72);
  hud.setStability(null);

  return {
    name: 'collapse',
    queued,
    collapsed: collapse.stats.collapsed,
    debris: collapse.debris.length,
    lensFaces: lens.faceCount,
  };
}

/**
 * Stage `name` and return what was staged. `title` shows the title overlay over the canyon view;
 * `play` stands the player on the unbuilt span; `depth` looks along the canyon from its floor;
 * `lens` and `collapse` are the twist scenes above.
 */
export function stageShot(name, context) {
  const { world, player, hud, camera, lens, field, collapse, effects, info } = context;

  if (name === 'lens') return stageLensShot(context);
  if (name === 'collapse') return stageCollapseShot(context);

  const bridge = buildBridgeStubs(world);
  if (field) computeAllStability(field, { scale: 1 });
  if (lens) lens.setEnabled(false, camera);

  if (name === 'depth') {
    // Down on the canyon floor, where a fall leaves you: the walls rise on both sides, the half-built
    // span is a thin line far above, and heartstone crystals glow out of the rock.
    const z = CHASM_SHOT_Z + 14;
    const x = CHASM_CENTER_X;
    const ground = world.topSolidY(x, z);
    placePlayer(player, camera, x + 0.5, ground + 1, z + 0.5, Math.PI, 0.06, 5);
    hud.setSlot(5);
    hud.setMode('playing');
    hud.setLensActive(false);
    hud.setHealth(100);
    hud.setStability(null);
    return { name, bridge, floorY: ground };
  }

  if (name === 'play') {
    // Stand out on the unfinished span itself: the steel underfoot, the drop on both sides, the far
    // rim and its beacon ahead. Everything here is real world state, not a painted backdrop.
    const standX = bridge.startLipX + 3.5;
    placePlayer(player, camera, standX, bridge.startLipY + 1, CHASM_SHOT_Z + 0.5, -1.74, -0.27, 3);
    hud.setSlot(3);
    hud.setMode('playing');
    hud.setLensActive(false);
    hud.setHealth(100);
    hud.setStability(null);
    return { name, bridge, slotBlock: PLACEABLE_KINDS[player.selectedSlot] };
  }

  hud.setMode('title');
  frameTitleView(camera, world);
  return { name: 'title', bridge };
}
