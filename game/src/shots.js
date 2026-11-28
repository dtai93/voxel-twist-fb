// The scenes behind ?shot=title and ?shot=play. Both start from the seeded world and apply a fixed
// set of edits and a fixed camera, so a screenshot is identical every run: the title looks across
// the valley at the chasm and the beacon, and the play shot stands on the lip beside a half-built
// girder span. This is staging only; it drives the real world and the real camera.

import { AIR, GIRDER, LANTERN, PLACEABLE_KINDS } from './sim/blocks.js';
import { CHASM_CENTER_X, PLATEAU_HEIGHT } from './sim/worldgen.js';
import { PLAYER_EYE_HEIGHT } from './sim/player.js';

const CHASM_SHOT_Z = 48;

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

/**
 * Stage `name` and return what was staged. `title` shows the title overlay over the canyon view;
 * `play` stands the player on the unbuilt span; `depth` looks along the canyon from its floor.
 */
export function stageShot(name, { world, player, hud, camera }) {
  const bridge = buildBridgeStubs(world);

  if (name === 'depth') {
    // Down on the canyon floor, where a fall leaves you: the walls rise on both sides, the half-built
    // span is a thin line far above, and heartstone crystals glow out of the rock.
    const z = CHASM_SHOT_Z + 14;
    const x = CHASM_CENTER_X;
    const ground = world.topSolidY(x, z);
    player.x = x + 0.5;
    player.y = ground + 1;
    player.z = z + 0.5;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = Math.PI;
    player.pitch = 0.06;
    player.onGround = true;
    player.selectedSlot = 5;
    hud.setSlot(5);
    hud.setMode('playing');
    camera.position.set(player.x, player.y + PLAYER_EYE_HEIGHT, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    return { name, bridge, floorY: ground };
  }

  if (name === 'play') {
    // Stand out on the unfinished span itself: the steel underfoot, the drop on both sides, the far
    // rim and its beacon ahead. Everything here is real world state, not a painted backdrop.
    const standX = bridge.startLipX + 3.5;
    player.x = standX;
    player.y = bridge.startLipY + 1;
    player.z = CHASM_SHOT_Z + 0.5;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = -1.74;
    player.pitch = -0.27;
    player.onGround = true;
    player.selectedSlot = 3;
    hud.setSlot(3);
    hud.setMode('playing');
    camera.position.set(player.x, player.y + PLAYER_EYE_HEIGHT, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    return { name, bridge, slotBlock: PLACEABLE_KINDS[player.selectedSlot] };
  }

  hud.setMode('title');
  frameTitleView(camera, world);
  return { name: 'title', bridge };
}
