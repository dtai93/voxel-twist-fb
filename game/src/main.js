// LOADSTONE's boot and its one loop. It builds a seeded valley, solves the load field, sets down the
// five finds, the forge and the beacon, then runs one expedition: three hearts, finite blocks, a
// compass to the next find, and a beacon that only lights if the player can carry five stones across
// a chasm that will not hold up a careless bridge.
//
// Screens: title (a slow fly-over of the real valley), playing, paused (Esc), game over and victory.
// R rebuilds the expedition in the same valley from any screen. ?shot=... stages a deterministic
// scene for tools/shoot.mjs, which captures it once window.__shotReady is set.

// Twist and gameplay first: the rule, the failures it causes, the quakes, the finds and the run.
import * as THREE from 'three';
import {
  computeAllStability,
  createStabilityField,
  predictStability,
  pruneUnsupported,
  stabilityAt,
  keystoneSeated,
} from './sim/stability.js';
import { createCollapseSystem } from './sim/collapse.js';
import { createTremorSchedule, tremorBanner } from './sim/tremors.js';
import {
  atBeacon,
  atForge,
  collectHeartstone,
  heartstoneInReach,
  nextObjective,
  placeHeartstones,
} from './sim/heartstones.js';
import {
  DEATH_REASONS,
  collectHeartstone as creditHeartstone,
  createRunState,
  deliverHeartstone as creditDelivery,
  gameOverSummary,
  lossExplanation,
  loseHeart,
  medalsFor,
  noteBlockMined,
  noteBlockPlaced,
  noteSpan,
  objectiveText,
  runGrade,
  score,
  scoreBreakdown,
  certifyProofLoad,
  creditContract,
  setCheckpoint,
  tickRun,
} from './sim/run.js';
import { longestSurvivingSpan, spanLabel } from './sim/span.js';
import { AIR, FLAG, KEYSTONE, ORE, PLACEABLE_KINDS, SCAFFOLD, blockKind, isMineable } from './sim/blocks.js';
import { createWorld } from './sim/world.js';
import { CHASM_CENTER_X, generateWorld } from './sim/worldgen.js';
import {
  blockOverlapsPlayer,
  createPlayer,
  eyePosition,
  lookDirection,
  respawnPlayer,
  stepPlayer,
} from './sim/player.js';
import { raycastVoxel } from './sim/raycast.js';
import { createInventory } from './sim/inventory.js';
// Then the picture, the furniture, the sound and the input.
import { createRenderScene, SUN_DIRECTION } from './render/scene.js';
import { createChunkMeshManager } from './render/chunk-mesher.js';
import { createEffects } from './render/effects.js';
import { createStabilityLens } from './render/stability-lens.js';
import { createLoadPathFlow } from './render/load-path-flow.js';
import { createProofMule } from './render/proof-load-cart.js';
import { createProofLoad, findProofSpan, spanEndNearPlayer } from './sim/proof-load.js';
import { createProofTag } from './ui/proof-tag.js';
import { createScaffoldLedger } from './sim/scaffold.js';
import { dailySeed, expeditionName } from './sim/naming.js';
import { parseSpanCode, encodeSpanCode, spanProfile, trailFor } from './sim/span-code.js';
import { contractRows, newlyCompleted } from './sim/contracts.js';
import { zoneAt } from './sim/zones.js';
import { createContractCard } from './ui/contract-card.js';
import { createWeakCallout } from './ui/weak-callout.js';
import { createBeaconDisplay } from './render/beacon.js';
import { createSpanGlow } from './render/span-glow.js';
import { createAtmosphere } from './render/atmosphere.js';
import { createHud } from './ui/hud.js';
import { createScreens } from './ui/screens.js';
import { bearingToTarget } from './ui/compass.js';
import { createSoundEngine } from './audio/sound-engine.js';
import { createControls } from './input/controls.js';
import { stageShot, frameTitleView } from './shots.js';

const FIXED_STEP = 1 / 60;
const MAX_FRAME_TIME = 0.1;
const MINE_REACH = 6;
const PLACE_COOLDOWN = 0.22;
const VOID_Y = 7.4;
const BEST_SCORE_KEY = 'loadstone.best';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
// ?span=LS-7-SPAN13-H4 restores the valley a code came from; ?seed= still wins nothing and is kept.
const restoredSpan = parseSpanCode(params.get('span') ?? '');
let seed = restoredSpan
  ? restoredSpan.seed
  : Number.isInteger(seedParam)
    ? seedParam
    : Math.floor(Math.random() * 1_000_000);
let spanCode = restoredSpan ? restoredSpan.code : '';
const shotName = params.get('shot');

const canvas = document.getElementById('view');
const hudRoot = document.getElementById('hud');

const world = createWorld(seed);
let info = generateWorld(world, seed);
const player = createPlayer(info.spawn, -Math.PI / 2, -0.06);

// The twist before the first frame: solve the load field, drop the stones the caves cut loose, and
// only then place the finds, so the valley starts honest before anything is meshed.
const field = createStabilityField(world);
computeAllStability(field);
pruneUnsupported(world, field);

let quest = placeHeartstones(world, info);
computeAllStability(field, { scale: 1 });

const view = createRenderScene(canvas);
const chunks = createChunkMeshManager(view.scene, world);
chunks.rebuildAll();
world.takeDirtyChunks();

const hud = createHud(hudRoot);
const screens = createScreens(hudRoot);
const sound = createSoundEngine();
hud.setSoundMuted(false);

const effects = createEffects({ scene: view.scene });
const atmosphere = createAtmosphere({ scene: view.scene, world, sunDirection: SUN_DIRECTION });
const lens = createStabilityLens({ scene: view.scene, world, field, labelRoot: hudRoot });
const loadFlow = createLoadPathFlow({ scene: view.scene, world, field });
const proof = createProofLoad();
const mule = createProofMule({ scene: view.scene });
const proofTag = createProofTag(hudRoot);
const weakCallout = createWeakCallout(hudRoot);
const saggedCells = new Map();
const scaffolds = createScaffoldLedger();
const contractCard = createContractCard(hudRoot);
const paidContracts = new Set();
let contractClock = 0;
let cinematicSeconds = 0;
let cinematicBanner = false;
let collapsedSinceQuiet = 0;
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
let lastProofState = 'idle';
let proofTipClock = 0;
let proofHinted = false;
const collapse = createCollapseSystem({ world, field, seed, onEvent: handleCollapseEvent });
const beaconDisplay = createBeaconDisplay({ scene: view.scene, beacon: info.beacon });
const spanGlow = createSpanGlow({ scene: view.scene });
let tremors = createTremorSchedule();

let run = createRunState(info.spawn);
let inventory = createInventory();

let lensPinned = false;
let phase = shotName ? 'shot' : 'title';
let accumulator = 0;
let lastFrameTime = performance.now();
let titleClock = 0;
let miningKey = null;
let miningProgress = 0;
let placeCooldown = 0;
let bestScore = readBestScore();
let runCount = 0;

// A thin outline around the block under the crosshair.
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
  new THREE.LineBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.6 }),
);
highlight.visible = false;
highlight.renderOrder = 2;
view.scene.add(highlight);

const controls = createControls(canvas, {
  onSlot: (index) => selectSlot(index),
  onSlotStep: (step) =>
    selectSlot((player.selectedSlot + step + PLACEABLE_KINDS.length) % PLACEABLE_KINDS.length),
  onLockChange: (locked) => {
    if (phase === 'shot') return;
    if (locked && phase === 'paused') setPhase('playing');
    else if (!locked && phase === 'playing') setPhase('paused');
  },
  onLockRefused: () => {
    if (phase === 'shot') return;
    screens.setLockNote(
      'Pointer lock was refused. Click the view to look around — WASD and the hotbar still work.',
    );
  },
  onToggleLens: () => {
    if (phase !== 'playing') return;
    lensPinned = !lensPinned;
    syncLens(controls.isPeeking());
  },
  onInteract: () => interact(),
  onProofLoad: () => sendProofLoad(),
});

/** Dip the three deck cells under the mule and lift them again as it moves on. */
function applyProofSag() {
  const loaded = proof.loadedCells();
  const keep = new Set();
  for (const cell of loaded) {
    keep.add(`${cell.x},${cell.y},${cell.z}`);
    world.setSag(cell.x, cell.y, cell.z, -0.15 * cell.weight);
  }
  for (const [key, cell] of saggedCells) {
    if (keep.has(key)) continue;
    world.setSag(cell.x, cell.y, cell.z, 0);
    saggedCells.delete(key);
  }
  for (const cell of loaded) saggedCells.set(`${cell.x},${cell.y},${cell.z}`, cell);
}

function clearProofSag() {
  for (const cell of saggedCells.values()) world.setSag(cell.x, cell.y, cell.z, 0);
  saggedCells.clear();
}

/** F: send the stone mule across the longest deck the player has built. */
function sendProofLoad() {
  if (phase !== 'playing') return;
  const span = findProofSpan(world);
  const end = spanEndNearPlayer(span, player);
  if (!span || !end) {
    hud.showToast('Stand at the end of a bridge deck to send the proof-load mule.', 'warn');
    return;
  }
  const started = proof.begin(span, end.end);
  mule.begin(span, started.forward);
  proofTag.show(started.label, 'rolling');
  lastProofState = 'rolling';
  sound.click();
}

/** Advance the mule, its tag and the deck's sag; bank a stamp when it certifies. */
function updateProof(dt) {
  const snap = proof.snapshot();
  if (snap.state === 'idle' || snap.state === 'none') {
    proofTag.hide();
    mule.hide();
    return;
  }
  const next = proof.update(dt, world, field);
  mule.update(dt, proof, next);
  applyProofSag();

  const tone = next.state === 'certified' ? 'certified' : next.state === 'failed' ? 'failed' : 'rolling';
  proofTag.show(next.label, tone);
  proofTag.place(view.camera, mule.eyePosition);

  if (next.state !== lastProofState) {
    if (next.state === 'certified') {
      const gained = certifyProofLoad(run, next.span, next.rating);
      sound.deliver(3);
      hud.showToast(`CERTIFIED — span ${next.span}, holds ${next.rating} t (+${gained}).`, 'good');
      hud.setFinds(run.delivered, run.carried);
    } else if (next.state === 'failed') {
      sound.crash();
      hud.showToast('The deck gave way under the mule. Add a pier and try again.', 'warn');
    }
    lastProofState = next.state;
  }
}

/** Offer the proof load once, when the player first stands at the end of their own bridge. */
function offerProofLoad(dt) {
  if (proofHinted) return;
  proofTipClock -= dt;
  if (proofTipClock > 0) return;
  proofTipClock = 0.7;
  if (proof.state === 'rolling') return;
  const span = findProofSpan(world);
  if (!span || !spanEndNearPlayer(span, player)) return;
  proofHinted = true;
  hud.showToast(`Press F · send the stone mule across your span of ${span.span}.`, 'info');
}

screens.onPlay(() => {
  startRun();
  controls.requestLock();
});
screens.onResume(() => {
  screens.setLockNote(null);
  controls.requestLock();
});
screens.onRestart(() => {
  restartRun();
});
screens.onNewSeed(() => {
  // A different valley, same rules: step the seed and let the restart path regenerate everything.
  seed = (seed * 7919 + 104729) % 1_000_000;
  restartRun();
  applyExpeditionName();
});
screens.onDaily(() => {
  seed = dailySeed();
  restartRun();
  applyExpeditionName();
});

let lastZone = '';

/** Put the generated valley name on the HUD and the title, and the saved best beside them. */
function applyExpeditionName() {
  const name = expeditionName(seed);
  hud.setExpedition(spanCode ? `${name} · ${spanCode}` : name);
  screens.setExpedition(name);
  screens.setBest(bestScore);
  lastZone = '';
}

hud.onSlotClick((index) => selectSlot(index));
selectSlot(0);
hud.setObjective(objectiveText(run));
hud.setFinds(0, 0);
hud.setHearts(run.hearts);
hud.setInventory(inventory.rows());

canvas.addEventListener('click', () => {
  sound.start();
  if (phase === 'playing' && !controls.isLocked()) controls.requestLock();
});
// Browsers only allow audio after a gesture, so the first click or key press boots the engine.
window.addEventListener('pointerdown', () => sound.start(), { once: true });
window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyM' && !event.repeat) {
    hud.setSoundMuted(sound.toggleMute());
    sound.click();
  }
  if (event.code === 'KeyD' && !event.repeat && phase === 'title') {
    seed = dailySeed();
    restartRun();
    applyExpeditionName();
  }
});
window.addEventListener('resize', () => view.resize());

function readBestScore() {
  try {
    const stored = Number.parseInt(window.localStorage.getItem(BEST_SCORE_KEY) ?? '0', 10);
    return Number.isFinite(stored) && stored > 0 ? stored : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(value) {
  if (!Number.isFinite(value) || value <= bestScore) return;
  bestScore = Math.round(value);
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
  } catch {
    // Private browsing can refuse storage; the run still ends and still shows its score.
  }
}

function selectSlot(index) {
  const slot = Math.max(0, Math.min(PLACEABLE_KINDS.length - 1, index));
  player.selectedSlot = slot;
  hud.setSlot(slot);
}

/** The lens is on while pinned with T, or peeked at with Q held. */
function syncLens(peeking) {
  const active = lensPinned || peeking;
  if (active !== lens.isEnabled()) {
    lens.setEnabled(active, view.camera);
    hud.setLensActive(active);
  }
}

function setPhase(next) {
  phase = next;
  hud.setMode(next);
  if (next !== 'playing') {
    hud.setLensActive(false);
    lens.setEnabled(false, view.camera);
    loadFlow.setEnabled(false);
    controls.mouse.mine = false;
    controls.mouse.place = false;
    miningKey = null;
    miningProgress = 0;
    hud.setMiningProgress(0);
    hud.setPrompt(null);
    highlight.visible = false;
  }
  if (next === 'title') {
    screens.setScreen('title');
    applyExpeditionName();
  }
  else if (next === 'paused') screens.setScreen('pause');
  else if (next === 'playing') screens.setScreen(null);
}

/** Put the player at a point, facing a direction, with no leftover velocity. */
function placePlayerAt(point, yaw = player.yaw, pitch = player.pitch) {
  respawnPlayer(player, point);
  player.yaw = yaw;
  player.pitch = pitch;
  player.health = 100;
  accumulator = 0;
}

/** Start (or resume) the expedition already loaded. */
function startRun() {
  setPhase('playing');
  hud.setObjective(objectiveText(run));
  hud.setFinds(run.delivered, run.carried);
  hud.setHearts(run.hearts);
  hud.setTremor(tremorBanner(tremors.state()));
  if (!controls.isLocked()) screens.setLockNote(null);
}

/** R: rebuild the expedition in the same valley. Fresh blocks, finds, hearts, clock and tremors. */
function restartRun() {
  runCount += 1;
  world.data.fill(AIR);
  world.natural.fill(0);
  world.info = { seed, spawn: { x: 24, y: 32, z: 48 }, beacon: null, chasm: null };
  info = generateWorld(world, seed);
  computeAllStability(field, { scale: 1 });
  pruneUnsupported(world, field);
  quest = placeHeartstones(world, info);
  computeAllStability(field, { scale: 1 });
  chunks.rebuildAll();
  world.takeDirtyChunks();
  beaconDisplay.group.position.set(info.beacon.x + 0.5, info.beacon.y, info.beacon.z + 0.5);
  beaconDisplay.setDelivered(0);
  collapse.reset();
  lens.setEnabled(false, view.camera);
  loadFlow.setEnabled(false);
  proof.reset();
  mule.hide();
  proofTag.hide();
  clearProofSag();
  lastProofState = 'idle';
  proofHinted = false;
  scaffolds.clear();
  paidContracts.clear();
  contractClock = 0;
  lens.invalidateAll();
  lensPinned = false;
  hud.setLensActive(false);
  hud.setPrompt(null);
  hud.setStability(null);
  tremors = createTremorSchedule();
  spanCode = restoredSpan ? restoredSpan.code : '';
  run = createRunState(info.spawn);
  inventory = createInventory();
  placePlayerAt(info.spawn, -Math.PI / 2, -0.06);
  placeCooldown = 0;
  miningKey = null;
  miningProgress = 0;
  hud.setInventory(inventory.rows());
  hud.setHearts(run.hearts);
  hud.setFinds(0, 0);
  hud.setScore(0);
  hud.setObjective(objectiveText(run));
  hud.setTremor(tremorBanner(tremors.state()));
  applyExpeditionName();
  updateContracts();
  setPhase('playing');
  controls.requestLock();
  hud.showToast(`Expedition ${runCount + 1}: five heartstones, one beacon.`, 'info');
}

/** Collapse events: dust, debris landing, and debris that finds the player. */
function handleCollapseEvent(event) {
  if (event.type === 'collapse') {
    effects.blockCollapsed(event.x, event.y, event.z, event.id);
  } else if (event.type === 'shatter' || event.type === 'land') {
    effects.burst(event.x, event.y, event.z, event.id, 4);
  } else if (event.type === 'hit') {
    if (phase !== 'playing') return;
    takeDamage(event.natural ? DEATH_REASONS.debris : DEATH_REASONS.bridge, {
      x: event.x,
      y: event.y,
      z: event.z,
    });
    effects.burst(event.x, event.y, event.z, event.id, 6);
  }
}

/**
 * Lose one heart, flash the HUD, then put the player back on the last checkpoint or end the run.
 * Called from debris hits and from falling into the chasm.
 */
function takeDamage(reason, at = null) {
  if (phase !== 'playing' || run.status !== 'running') return;
  hud.flashDamage();
  effects.addShake(0.55);
  sound.hurt();
  const ended = loseHeart(run, reason);
  hud.setHearts(run.hearts);
  hud.setScore(score(run));
  if (ended) {
    endRun('lost', reason);
    return;
  }
  hud.showToast(`${reason} — one heart gone`, 'bad');
  placePlayerAt(run.checkpoint, -Math.PI / 2, -0.06);
  if (at) effects.burst(at.x, at.y, at.z, 0, 8);
}

/** Freeze the expedition and put up the matching screen. */
function endRun(result, reason) {
  run.longestSpan = Math.max(run.longestSpan, longestSurvivingSpan(world));
  if (result === 'won') {
    sound.fanfare();
    const breakdown = scoreBreakdown(run);
    saveBestScore(breakdown.total);
    screens.setVictory({
      breakdown,
      best: bestScore,
      seconds: breakdown.seconds,
      grade: runGrade(breakdown.total),
      medals: medalsFor(run),
      spanCode: finishSpanCode(),
      trail: trailFor(run),
      spark: spanProfile(world, field),
    });
  } else {
    sound.defeat();
    const summary = gameOverSummary(run);
    saveBestScore(summary.score);
    screens.setGameOver({
      ...summary,
      why: lossExplanation(run),
      best: bestScore,
      collected: run.collected,
      longestSpan: run.longestSpan,
      certifiedSpan: run.certifiedSpan,
      beaconLine: 'The Beacon: “A load with no path is only a falling stone.”',
      brokenSpan: run.longestSpan,
      grade: runGrade(summary.score),
      medals: medalsFor(run),
    });
  }
  setPhase(result);
  screens.setScreen(result === 'won' ? 'victory' : 'gameover');
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  hud.showToast(result === 'won' ? 'The beacon burns.' : reason, result === 'won' ? 'good' : 'bad');
}

/** The code this victory earns, printed on the card and put back on the HUD. */
function finishSpanCode() {
  spanCode = encodeSpanCode({
    seed,
    span: run.longestSpan || run.certifiedSpan || 0,
    rating: run.certifiedRating || 4,
  });
  applyExpeditionName();
  return spanCode;
}

function positionCameraAtEye() {
  const eye = eyePosition(player);
  view.camera.position.set(eye.x, eye.y, eye.z);
  view.camera.rotation.set(player.pitch, player.yaw, 0);
}

/** E: take a find, work the forge, or hand a stone to the beacon — whichever is in reach. */
function interact() {
  if (phase !== 'playing' || run.status !== 'running') return;
  const position = player;
  const site = heartstoneInReach(quest.sites, position);
  if (site) {
    const taken = collectHeartstone(world, quest.sites, position);
    if (taken) {
      creditHeartstone(run);
      hud.setFinds(run.delivered, run.carried);
      hud.setObjective(objectiveText(run));
      hud.showToast('Heartstone taken — carry it to the beacon.', 'good');
      effects.burst(taken.x, taken.y, taken.z, 12, 10);
      sound.collect();
    }
    return;
  }
  if (atForge(info.forge, position)) {
    const result = inventory.forgeGirders();
    hud.setInventory(inventory.rows());
    if (result.ironUsed > 0) {
      const cast = result.keystones > 0 ? ` and ${result.keystones} keystone${result.keystones === 1 ? '' : 's'}` : '';
      hud.showToast(`Forge: ${result.ironUsed} iron → ${result.girders} girders${cast}.`, 'good');
      sound.forge();
    } else {
      hud.showToast('The forge is cold: mine ember ore for iron.', 'info');
    }
    return;
  }
  if (atBeacon(info.beacon, position)) {
    if (run.carried === 0) {
      hud.showToast('The beacon waits for a heartstone.', 'info');
      return;
    }
    const won = creditDelivery(run);
    hud.setFinds(run.delivered, run.carried);
    hud.setScore(score(run));
    beaconDisplay.setDelivered(run.delivered);
    tremors.setPressure(run.delivered);
    hud.setObjective(objectiveText(run));
    sound.deliver(run.delivered);
    if (won) {
      endRun('won', 'The beacon burns');
    } else {
      hud.showToast(`Delivered ${run.delivered} of 5 — the valley shakes harder.`, 'good');
      effects.addShake(0.4);
    }
    return;
  }
  hud.showToast('Nothing to use here.', 'info');
}

/** The prompt above the hotbar, recomputed every frame from what is in reach. */
function updatePrompt() {
  if (phase !== 'playing') return;
  if (heartstoneInReach(quest.sites, player)) {
    hud.setPrompt('E — take the heartstone');
    return;
  }
  if (atForge(info.forge, player)) {
    const iron = inventory.count('iron');
    hud.setPrompt(
      iron > 0 ? `E — forge ${iron} iron into ${iron * 2} girders` : 'E — forge (mine ember ore for iron)',
    );
    return;
  }
  if (atBeacon(info.beacon, player)) {
    hud.setPrompt(
      run.carried > 0
        ? `E — deliver a heartstone (${run.carried} carried)`
        : 'E — the beacon waits for a heartstone',
    );
    return;
  }
  hud.setPrompt(null);
}

/** The compass points at the nearest find, then at the beacon. */
function updateCompass() {
  if (phase !== 'playing' || run.status !== 'running') {
    hud.compass.setTarget(null);
    return;
  }
  const target = nextObjective(quest.sites, player, info.beacon, { delivered: run.delivered });
  if (!target) {
    hud.compass.setTarget(null);
    return;
  }
  hud.compass.setTarget({
    label: target.kind === 'beacon' ? 'The Beacon' : target.label,
    kind: target.kind,
    distance: Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z),
    angle: bearingToTarget(player, target),
  });
}

/** Mine the block under the crosshair while the button is held; place on the face clicked. */
function updateInteraction(dt) {
  const eye = eyePosition(player);
  const hit = raycastVoxel(world, eye, lookDirection(player.yaw, player.pitch), MINE_REACH);

  if (hit) {
    highlight.visible = true;
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  } else {
    highlight.visible = false;
  }

  // The aimed block's own load, and the ghost of what would go on the face under the crosshair.
  const aimedStability = hit ? stabilityAt(field, hit.x, hit.y, hit.z) : null;
  hud.setStability(aimedStability);
  hud.setAimTooltip(
    hit
      ? `${blockKind(hit.block).name} · max span ${blockKind(hit.block).span} · ${Math.round(aimedStability)}% ${aimedStability < 20 ? 'will fall' : aimedStability < 62 ? 'barely holds' : 'holds'}`
      : null,
  );
  sound.playStressCreak(aimedStability, dt);
  let ghostCell = null;
  let ghostValue = 0;
  if (hit) {
    const gx = hit.x + hit.nx;
    const gy = hit.y + hit.ny;
    const gz = hit.z + hit.nz;
    const block = PLACEABLE_KINDS[player.selectedSlot];
    const open = world.inBounds(gx, gy, gz) && world.get(gx, gy, gz) === AIR;
    if (open && !blockOverlapsPlayer(player, gx, gy, gz)) {
      ghostCell = { x: gx, y: gy, z: gz };
      ghostValue = predictStability(field, gx, gy, gz, block);
    }
  }
  lens.setGhost(ghostCell, ghostValue);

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
      const wasNatural = world.naturalAt(hit.x, hit.y, hit.z);
      world.set(hit.x, hit.y, hit.z, AIR);
      const gained = inventory.harvest(hit.block, { natural: wasNatural });
      if (hit.block === SCAFFOLD) scaffolds.remove(hit);
      noteBlockMined(run, { ore: wasNatural && hit.block === ORE });
      if (gained) {
        hud.setInventory(inventory.rows());
        if (gained.kind === 'iron') hud.showToast('Ember ore → 1 iron. Take it to the forge.', 'good');
      }
      collapse.notifyEdit(hit.x, hit.y, hit.z);
      lens.invalidateCell(hit.x, hit.y, hit.z);
      effects.burst(hit.x, hit.y, hit.z, hit.block, 6);
      sound.mine(blockKind(hit.block).key);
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
    if (!open || blockOverlapsPlayer(player, px, py, pz)) {
      placeCooldown = 0.12;
    } else if (!inventory.canPlace(block)) {
      hud.showToast(`No ${blockKind(block).name.toLowerCase()} left — mine or forge more.`, 'bad');
      placeCooldown = 0.4;
    } else {
      inventory.spend(block);
      world.set(px, py, pz, block);
      noteBlockPlaced(run);
      hud.setInventory(inventory.rows());
      if (block === KEYSTONE && keystoneSeated(world, px, py, pz)) {
        run.keystonesSeated = Math.max(1, run.keystonesSeated);
      }
      if (block === SCAFFOLD) {
        scaffolds.add({ x: px, y: py, z: pz }, run.elapsed);
        hud.showToast('Scaffold up — it holds for twenty seconds.', 'info');
      }
      if (block === FLAG) {
        setCheckpoint(run, { x: px + 0.5, y: py + 0.1, z: pz + 0.5 });
        hud.showToast('Wayflag planted — a lost heart comes back here.', 'good');
      }
      collapse.notifyEdit(px, py, pz);
      lens.invalidateCell(px, py, pz);
      sound.place(blockKind(block).key);
      placeCooldown = PLACE_COOLDOWN;
    }
  }
}

/** Falling into the chasm, or off the bottom of the valley, costs a heart. */
function checkVoidFall() {
  if (run.status !== 'running') return;
  const insideGorge = Math.abs(player.x - CHASM_CENTER_X) <= 16;
  if (player.y < VOID_Y && (insideGorge || player.y < 0.5)) {
    takeDamage(DEATH_REASONS.chasm);
  }
}

/** Refresh the optional contract card, and pay the first time each one is sealed. */
function updateContracts() {
  contractCard.update(contractRows(run));
  for (const row of newlyCompleted(run, paidContracts)) {
    paidContracts.add(row.id);
    creditContract(run, row.reward);
    hud.showToast(`Contract sealed: ${row.label} (+${row.reward}).`, 'good');
    sound.collect();
  }
}

/** Scaffold gives way when its twenty seconds are up; the deck above must already hold. */
function updateScaffolds() {
  const expired = scaffolds.update(run.elapsed);
  for (const cell of expired) {
    if (world.get(cell.x, cell.y, cell.z) !== SCAFFOLD) continue;
    world.set(cell.x, cell.y, cell.z, AIR);
    collapse.notifyEdit(cell.x, cell.y, cell.z);
    lens.invalidateCell(cell.x, cell.y, cell.z);
    effects.burst(cell.x, cell.y, cell.z, SCAFFOLD, 5);
  }
  if (expired.length > 0) {
    hud.showToast('The scaffold gives way — the stone must carry itself now.', 'warn');
    sound.mine('timber');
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

  tickRun(run, dt);
  stepPlayer(player, world, controls.readMovement(), dt);
  const moving = player.onGround && Math.hypot(player.vx, player.vz) > 0.4;
  if (moving) {
    const under = world.get(Math.floor(player.x), Math.floor(player.y - 0.2), Math.floor(player.z));
    sound.step(blockKind(under).key);
  }
  checkVoidFall();
  if (run.status !== 'running' || phase !== 'playing') return;

  updateInteraction(dt);
  updatePrompt();
  updateCompass();
  updateScaffolds();
  const zone = zoneAt(player.x);
  if (zone.id !== lastZone) {
    lastZone = zone.id;
    hud.setZone(zone.name);
  }
  contractClock -= dt;
  if (contractClock <= 0) {
    contractClock = 0.5;
    updateContracts();
  }

  // Tremors: re-solve at the new decay scale when one starts or ends, then let the collapse system
  // work through whatever lost its hold, at a fixed budget per step.
  const tremor = tremors.update(dt);
  hud.setTremor(tremorBanner(tremor));
  if (tremor.started || tremor.ended) {
    const unsupported = collapse.refreshAll({ scale: tremor.scale });
    if (tremor.started && unsupported >= 6 && !reducedMotion) cinematicSeconds = 1.25;
    lens.invalidateAll();
    effects.addShake(tremor.started ? 0.9 : 0.25);
    effects.triggerRumble(tremor.started ? 1 : 0.35);
    if (tremor.started) sound.tremorStart();
    if (tremor.ended) sound.tremorEnd();
    if (unsupported > 0) effects.addShake(Math.min(0.4, unsupported * 0.01));
  }
  if (tremor.ended) {
    const span = longestSurvivingSpan(world);
    const previous = run.longestSpan;
    noteSpan(run, span);
    if (span > previous && span >= 3) hud.showToast(`Bridge held: ${spanLabel(span)}`, 'good');
  }
  const removed = collapse.update(dt, player);
  if (removed > 0) {
    lens.invalidateAll();
    effects.addShake(Math.min(0.5, removed * 0.012));
    sound.crash();
    collapsedSinceQuiet += removed;
  }
  // One shout per collapse, with the count of blocks the rule took down, once the air is quiet.
  if (collapsedSinceQuiet > 0 && collapse.pendingCount() === 0) {
    if (collapsedSinceQuiet >= 5) hud.showToast(`BRIDGE FAILED — ${collapsedSinceQuiet} BLOCKS FELL`, 'bad');
    collapsedSinceQuiet = 0;
  }
  syncLens(controls.isPeeking());

  hud.setScore(score(run));
  hud.setFinds(run.delivered, run.carried);
  hud.setTipsVisible(run.elapsed < 60);
  hud.setObjective(objectiveText(run));
  if (run.status !== 'running') endRun(run.status, run.endReason);
}

/** The title screen's slow fly-over of the real valley. */
function updateTitleCamera(dt) {
  titleClock += dt;
  frameTitleView(view.camera, world, titleClock);
}

function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min((now - lastFrameTime) / 1000, MAX_FRAME_TIME);
  lastFrameTime = now;
  // A big bridge failure gets about a second of slow motion, unless the player asked for less.
  const dt = cinematicSeconds > 0 ? realDt * 0.45 : realDt;
  if (cinematicSeconds > 0) cinematicSeconds = Math.max(0, cinematicSeconds - realDt);
  // The tutorial line steps aside while a collapse plays, then comes back.
  const cinematicNow = cinematicSeconds > 0;
  if (cinematicNow !== cinematicBanner) {
    cinematicBanner = cinematicNow;
    document.body.dataset.cinematic = cinematicNow ? 'yes' : '';
  }

  if (controls.takeRestart()) restartRun();

  if (phase === 'playing') {
    accumulator = Math.min(accumulator + dt, 0.25);
    while (accumulator >= FIXED_STEP) {
      stepSimulation(FIXED_STEP);
      accumulator -= FIXED_STEP;
    }
    positionCameraAtEye();
    const shake = effects.shakeOffset();
    view.camera.position.x += shake.x;
    view.camera.position.y += shake.y;
    view.camera.position.z += shake.z;
  } else if (phase === 'title') {
    controls.takeLook();
    updateTitleCamera(dt);
  } else {
    controls.takeLook();
  }

  if (phase === 'playing') {
    updateProof(dt);
    offerProofLoad(dt);
  }
  chunks.update(world.takeDirtyChunks());
  effects.update(phase === 'playing' ? dt : 0, collapse.debris);
  lens.update(phase === 'playing' ? dt : 0, view.camera);
  loadFlow.update(dt, view.camera, lens.isEnabled());
  if (lens.isEnabled() && loadFlow.weakJoint) {
    weakCallout.show(view.camera, loadFlow.weakJoint, loadFlow.weakJoint.value);
    if (lens.label) lens.label.hidden = true;
  } else {
    weakCallout.hide();
  }
  beaconDisplay.update(dt);
  atmosphere.update(dt);
  sound.update(dt);
  view.render();
}

// Hands for debugging and for the screenshot harness.
window.__loadstone = {
  world,
  player,
  get info() { return info; },
  get quest() { return quest; },
  get run() { return run; },
  get inventory() { return inventory; },
  camera: view.camera,
  render: () => view.render(),
  chunks,
  controls,
  screens,
  hud,
  seed,
  field,
  collapse,
  tremors: () => tremors,
  lens,
  loadFlow,
  proof,
  mule,
  proofTag,
  weakCallout,
  sendProofLoad: () => sendProofLoad(),
  effects,
  beaconDisplay,
  get phase() { return phase; },
  get bestScore() { return bestScore; },
  stabilityAt: (x, y, z) => stabilityAt(field, x, y, z),
  longestSpan: () => longestSurvivingSpan(world),
  restart: () => restartRun(),
};

if (shotName) {
  const staged = stageShot(shotName, {
    world,
    player,
    info,
    quest,
    run,
    inventory,
    hud,
    screens,
    camera: view.camera,
    render: () => view.render(),
    field,
    lens,
    loadFlow,
    proof,
    mule,
    proofTag,
    weakCallout,
    runProof: (dt) => updateProof(dt),
    collapse,
    effects,
    tremors,
    beaconDisplay,
    spanGlow,
    seed,
  });
  chunks.update(world.takeDirtyChunks());
  view.resize();
  window.__loadstone.staged = staged;
  let painted = 0;
  const paintShot = () => {
    effects.update(0, collapse.debris);
    lens.update(0, view.camera);
    if (shotName === 'lens' && lens.label) lens.label.hidden = true;
    beaconDisplay.update(0.016);
    atmosphere.update(0.5);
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
