// The player's body: an axis-aligned box that walks, sprints, jumps and falls, with gravity and
// per-axis collision against solid blocks. Pure simulation — no camera, no DOM — so the tests can
// walk a body around without a browser.

export const PLAYER_RADIUS = 0.3;
export const PLAYER_HEIGHT = 1.78;
export const PLAYER_EYE_HEIGHT = 1.62;
export const WALK_SPEED = 4.6;
export const SPRINT_SPEED = 7.2;
export const JUMP_SPEED = 8.6;
export const GRAVITY = 26;
export const TERMINAL_FALL = 58;
export const RESPAWN_Y = 1.5;

// A box exactly touching a block rests on it rather than being inside it: probe a hair smaller.
const EPSILON = 1e-4;

/** A fresh player at a spawn, facing yaw radians with the given pitch. */
export function createPlayer(spawn, yaw = 0, pitch = 0) {
  return {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    pitch,
    onGround: false,
    sprinting: false,
    miningProgress: 0,
    miningTarget: null,
    selectedSlot: 0,
    health: 100,
  };
}

/** Put the player back at a spawn, at rest. */
export function respawnPlayer(player, spawn) {
  player.x = spawn.x;
  player.y = spawn.y;
  player.z = spawn.z;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.onGround = false;
  player.miningProgress = 0;
  player.miningTarget = null;
}

/** Would the body at this position overlap any solid block? */
export function isBlocked(world, x, y, z) {
  const minX = Math.floor(x - PLAYER_RADIUS + EPSILON);
  const maxX = Math.floor(x + PLAYER_RADIUS - EPSILON);
  const minY = Math.floor(y + EPSILON);
  const maxY = Math.floor(y + PLAYER_HEIGHT - EPSILON);
  const minZ = Math.floor(z - PLAYER_RADIUS + EPSILON);
  const maxZ = Math.floor(z + PLAYER_RADIUS - EPSILON);
  for (let by = minY; by <= maxY; by += 1) {
    for (let bz = minZ; bz <= maxZ; bz += 1) {
      for (let bx = minX; bx <= maxX; bx += 1) {
        if (world.solidAt(bx, by, bz)) return true;
      }
    }
  }
  return false;
}

/** Would one block cell overlap the body? Used to refuse placing a block inside yourself. */
export function blockOverlapsPlayer(player, x, y, z) {
  return (
    x + 1 > player.x - PLAYER_RADIUS + EPSILON && x < player.x + PLAYER_RADIUS - EPSILON &&
    y + 1 > player.y + EPSILON && y < player.y + PLAYER_HEIGHT - EPSILON &&
    z + 1 > player.z - PLAYER_RADIUS + EPSILON && z < player.z + PLAYER_RADIUS - EPSILON
  );
}

/** Where the camera sits and where rays start. */
export function eyePosition(player) {
  return { x: player.x, y: player.y + PLAYER_EYE_HEIGHT, z: player.z };
}

/** Unit look vector for a yaw/pitch pair (yaw 0 faces -Z, positive pitch looks up). */
export function lookDirection(yaw, pitch) {
  const cosPitch = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cosPitch, y: Math.sin(pitch), z: -Math.cos(yaw) * cosPitch };
}

function approach(value, target, maxDelta) {
  if (value < target) return Math.min(value + maxDelta, target);
  return Math.max(value - maxDelta, target);
}

/** Move along one axis in small slices, stopping at the first collision. */
function sweepAxis(player, world, axis, amount) {
  if (amount === 0) return false;
  const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.05));
  const slice = amount / steps;
  for (let i = 0; i < steps; i += 1) {
    const before = player[axis];
    player[axis] = before + slice;
    if (isBlocked(world, player.x, player.y, player.z)) {
      player[axis] = before;
      return true;
    }
  }
  return false;
}

/**
 * Advance the body by dt seconds. `input` carries forward/strafe in -1..1 plus jump and sprint;
 * movement is relative to player.yaw and gravity always pulls down. Returns what happened, so the
 * caller can play landing dust and footsteps.
 */
export function stepPlayer(player, world, input, dt) {
  const forward = Math.max(-1, Math.min(1, input.forward ?? 0));
  const strafe = Math.max(-1, Math.min(1, input.strafe ?? 0));
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);

  let wishX = -sin * forward + cos * strafe;
  let wishZ = -cos * forward - sin * strafe;
  const wishLength = Math.hypot(wishX, wishZ);
  if (wishLength > 1e-4) {
    wishX /= wishLength;
    wishZ /= wishLength;
  } else {
    wishX = 0;
    wishZ = 0;
  }

  player.sprinting = Boolean(input.sprint) && wishLength > 1e-4;
  const speed = player.sprinting ? SPRINT_SPEED : WALK_SPEED;
  const accel = player.onGround ? 42 : 11;
  player.vx = approach(player.vx, wishX * speed, accel * dt);
  player.vz = approach(player.vz, wishZ * speed, accel * dt);

  if (input.jump && player.onGround) {
    player.vy = JUMP_SPEED;
    player.onGround = false;
  }
  player.vy = Math.max(player.vy - GRAVITY * dt, -TERMINAL_FALL);

  const blockedX = sweepAxis(player, world, 'x', player.vx * dt);
  if (blockedX) player.vx = 0;
  const blockedZ = sweepAxis(player, world, 'z', player.vz * dt);
  if (blockedZ) player.vz = 0;

  player.onGround = false;
  const blockedY = sweepAxis(player, world, 'y', player.vy * dt);
  if (blockedY) {
    if (player.vy < 0) player.onGround = true;
    player.vy = 0;
  }

  return { onGround: player.onGround, blockedX, blockedZ, blockedY, falling: player.vy < -18 };
}
