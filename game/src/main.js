// LOADSTONE's boot and its one loop. It builds a seeded world, meshes it, puts a player on the start
// plateau, and then every frame reads input, advances the simulation in fixed 1/60 s steps, rebuilds
// only the chunk meshes a block edit dirtied, and paints. Title, playing and paused are the three
// screens; ?shot=title|play stages a deterministic scene and sets window.__shotReady after two
// painted frames so tools/shoot.mjs can capture it.

import * as THREE from 'three';
import { AIR, PLACEABLE_KINDS, blockKind, isMineable } from './sim/blocks.js';
import { createWorld } from './sim/world.js';
import { generateWorld } from './sim/worldgen.js';
import { raycastVoxel } from './sim/raycast.js';
import {
  blockOverlapsPlayer,
  createPlayer,
  eyePosition,
  lookDirection,
  respawnPlayer,
  stepPlayer,
} from './sim/player.js';
import { createRenderScene } from './render/scene.js';
import { createChunkMeshManager } from './render/chunk-mesher.js';
import { createHud } from './ui/hud.js';
import { createControls } from './input/controls.js';
import { stageShot, frameTitleView } from './shots.js';

const FIXED_STEP = 1 / 60;
const MAX_FRAME_TIME = 0.1;
const MINE_REACH = 6;
const PLACE_COOLDOWN = 0.22;
const SPAWN_FALL_LIMIT = 0.4;

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 1_000_000);
const shotName = params.get('shot');

const canvas = document.getElementById('view');
const hudRoot = document.getElementById('hud');

const world = createWorld(seed);
const info = generateWorld(world, seed);
const player = createPlayer(info.spawn, -Math.PI / 2, -0.06);

const view = createRenderScene(canvas);
const chunks = createChunkMeshManager(view.scene, world);
chunks.rebuildAll();
world.takeDirtyChunks();

const hud = createHud(hudRoot);

// A thin outline around the block under the crosshair.
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
  new THREE.LineBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.6 }),
);
highlight.visible = false;
highlight.renderOrder = 2;
view.scene.add(highlight);

let phase = shotName ? 'shot' : 'title';
let accumulator = 0;
let lastFrameTime = performance.now();
let titleClock = 0;
let miningKey = null;
let miningProgress = 0;
let placeCooldown = 0;

const controls = createControls(canvas, {
  onSlot: (index) => selectSlot(index),
  onSlotStep: (step) => selectSlot((player.selectedSlot + step + PLACEABLE_KINDS.length) % PLACEABLE_KINDS.length),
  onLockChange: (locked) => {
    if (phase === 'shot') return;
    if (locked && phase !== 'playing') setPhase('playing');
    else if (!locked && phase === 'playing') setPhase('paused');
  },
});

hud.onPlay(() => {
  controls.requestLock();
  if (phase !== 'shot') setPhase('playing');
});
hud.onPauseResume(() => {
  controls.requestLock();
});
hud.onSlotClick((index) => selectSlot(index));
selectSlot(0);

canvas.addEventListener('click', () => {
  if (phase === 'playing' && !controls.isLocked()) controls.requestLock();
});
window.addEventListener('resize', () => view.resize());

function selectSlot(index) {
  const slot = Math.max(0, Math.min(PLACEABLE_KINDS.length - 1, index));
  player.selectedSlot = slot;
  hud.setSlot(slot);
}

function setPhase(next) {
  phase = next;
  hud.setMode(next);
  if (next !== 'playing') {
    controls.mouse.mine = false;
    controls.mouse.place = false;
    miningKey = null;
    miningProgress = 0;
    hud.setMiningProgress(0);
    highlight.visible = false;
  }
}

function returnToSpawn() {
  respawnPlayer(player, info.spawn);
  player.yaw = -Math.PI / 2;
  player.pitch = -0.06;
}

function positionCameraAtEye() {
  const eye = eyePosition(player);
  view.camera.position.set(eye.x, eye.y, eye.z);
  view.camera.rotation.set(player.pitch, player.yaw, 0);
}

/** Mine the block under the crosshair while the button is held; place on the face clicked. */
function updateInteraction(dt) {
  const eye = eyePosition(player);
  const direction = lookDirection(player.yaw, player.pitch);
  const hit = raycastVoxel(world, eye, direction, MINE_REACH);

  if (hit) {
    highlight.visible = true;
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  } else {
    highlight.visible = false;
  }

  if (hit && controls.mouse.mine && isMineable(hit.block)) {
    const key = `${hit.x},${hit.y},${hit.z}`;
    if (key !== miningKey) {
      miningKey = key;
      miningProgress = 0;
    }
    miningProgress += dt;
    const hardness = blockKind(hit.block).hardness;
    hud.setMiningProgress(miningProgress / hardness);
    if (miningProgress >= hardness) {
      world.set(hit.x, hit.y, hit.z, AIR);
      miningKey = null;
      miningProgress = 0;
      hud.setMiningProgress(0);
    }
  } else {
    miningKey = null;
    miningProgress = 0;
    hud.setMiningProgress(0);
  }

  placeCooldown = Math.max(0, placeCooldown - dt);
  if (hit && controls.mouse.place && placeCooldown === 0) {
    const px = hit.x + hit.nx;
    const py = hit.y + hit.ny;
    const pz = hit.z + hit.nz;
    const block = PLACEABLE_KINDS[player.selectedSlot];
    const open = world.inBounds(px, py, pz) && world.get(px, py, pz) === AIR;
    if (open && !blockOverlapsPlayer(player, px, py, pz)) {
      world.set(px, py, pz, block);
      placeCooldown = PLACE_COOLDOWN;
    } else {
      placeCooldown = 0.12;
    }
  }
}

/** One fixed simulation step while playing. */
function stepSimulation(dt) {
  const look = controls.takeLook();
  if (look.x !== 0 || look.y !== 0) {
    const turned = controls.applyLook(player.yaw, player.pitch, look);
    player.yaw = turned.yaw;
    player.pitch = turned.pitch;
  }

  if (controls.takeRespawn()) returnToSpawn();
  stepPlayer(player, world, controls.readMovement(), dt);
  if (player.y < SPAWN_FALL_LIMIT) returnToSpawn();

  updateInteraction(dt);
}

/** The interactive title screen: the same fixed vantage as the title shot, with a slow drift. */
function updateTitleCamera(dt) {
  titleClock += dt;
  frameTitleView(view.camera, world);
  view.camera.position.y += Math.sin(titleClock * 0.35) * 0.8;
  view.camera.rotation.x += 0.02 + Math.sin(titleClock * 0.22) * 0.012;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastFrameTime) / 1000, MAX_FRAME_TIME);
  lastFrameTime = now;

  if (phase === 'playing') {
    accumulator = Math.min(accumulator + dt, 0.25);
    while (accumulator >= FIXED_STEP) {
      stepSimulation(FIXED_STEP);
      accumulator -= FIXED_STEP;
    }
    positionCameraAtEye();
  } else if (phase === 'title') {
    controls.takeLook();
    updateTitleCamera(dt);
  } else {
    controls.takeLook();
  }

  chunks.update(world.takeDirtyChunks());
  view.render();
}

// Hands for debugging and for the screenshot harness.
window.__loadstone = { world, player, info, camera: view.camera, chunks, controls, seed, get phase() { return phase; } };

if (shotName) {
  const staged = stageShot(shotName, { world, player, info, hud, camera: view.camera });
  chunks.update(world.takeDirtyChunks());
  view.resize();
  window.__loadstone.staged = staged;
  let painted = 0;
  const paintShot = () => {
    view.render();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paintShot);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paintShot);
} else {
  setPhase('title');
  requestAnimationFrame(frame);
}
