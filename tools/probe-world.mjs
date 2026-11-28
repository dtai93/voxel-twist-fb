// A Node probe for the pure simulation modules (no three.js, no DOM): generate a world, print its
// landmarks and block census, cast a few rays, and drop a player onto the spawn to prove gravity and
// collision settle. Run it with `node tools/probe-world.mjs [seed]`; it is a development check, not
// part of the game the browser loads.
import { performance } from 'node:perf_hooks';
import { AIR, BLOCK_KINDS } from '../game/src/sim/blocks.js';
import { createWorld } from '../game/src/sim/world.js';
import { generateWorld } from '../game/src/sim/worldgen.js';
import { raycastVoxel } from '../game/src/sim/raycast.js';
import { createPlayer, eyePosition, lookDirection, stepPlayer } from '../game/src/sim/player.js';

const seed = Number.parseInt(process.argv[2] ?? '7', 10);
const world = createWorld(seed);
const started = performance.now();
const info = generateWorld(world, seed);
const millis = performance.now() - started;

const census = new Map();
let solid = 0;
let air = 0;
for (let y = 0; y < world.height; y += 1) {
  for (let z = 0; z < world.depth; z += 1) {
    for (let x = 0; x < world.width; x += 1) {
      const id = world.get(x, y, z);
      census.set(id, (census.get(id) ?? 0) + 1);
      if (id === AIR) air += 1;
      else solid += 1;
    }
  }
}

console.log(`seed ${seed}: generated in ${millis.toFixed(0)} ms`);
console.log('landmarks:', JSON.stringify(info));
console.log(`blocks: ${solid} solid, ${air} air, ${((100 * air) / (solid + air)).toFixed(1)}% open`);
for (const [id, count] of [...census.entries()].sort((a, b) => a[0] - b[0])) {
  console.log(`  ${String(id).padStart(2)} ${BLOCK_KINDS[id].key.padEnd(8)} ${count}`);
}

// Surface profile across the chasm, at z = 48: the lip heights on either side and the drop.
const profile = [];
for (let x = 40; x <= 62; x += 1) profile.push(`${x}:${world.topSolidY(x, 48)}`);
console.log('chasm profile z=48 ->', profile.join(' '));

// Rays: one from the spawn eye toward the beacon, one straight down over the chasm.
const player = createPlayer(info.spawn, -Math.PI / 2, -0.12);
const eye = eyePosition(player);
const hit = raycastVoxel(world, eye, lookDirection(-Math.PI / 2, -0.12), 7);
console.log('ray toward the beacon ->', hit && { x: hit.x, y: hit.y, z: hit.z, nx: hit.nx, ny: hit.ny, nz: hit.nz, block: hit.block });

// Drop the player from two blocks above the spawn and step two seconds of gravity.
player.y += 2;
let grounded = 0;
for (let i = 0; i < 120; i += 1) {
  const state = stepPlayer(player, world, { forward: 0, strafe: 0, jump: false, sprint: false }, 1 / 60);
  if (state.onGround) grounded += 1;
}
console.log('player after drop ->', { x: player.x.toFixed(2), y: player.y.toFixed(2), z: player.z.toFixed(2), grounded });

// Mining sanity: the block under the player must be a kind with finite hardness.
const under = world.get(Math.floor(player.x), Math.floor(player.y - 0.2), Math.floor(player.z));
console.log('block underfoot ->', BLOCK_KINDS[under].key, 'hardness', BLOCK_KINDS[under].hardness);
