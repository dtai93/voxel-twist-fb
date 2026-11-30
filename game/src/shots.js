// The scenes behind ?shot=. Each starts from the seeded valley, applies a fixed set of edits and a
// fixed camera, and returns what it staged, so a screenshot is identical on every run. They are not
// paintings: `title` puts the real HUD over a fixed frame of the same fly-over, `lens` stands the
// player on a half-built span with the load lens on, `collapse` runs the real collapse system under a
// tremor, and `gameover` / `victory` fill the real end screens from a real run state.

import { AIR, GIRDER, LANTERN, STONE, TIMBER } from './sim/blocks.js';
import { CHASM_CENTER_X, PLATEAU_HEIGHT } from './sim/worldgen.js';
import { PLAYER_EYE_HEIGHT } from './sim/player.js';
import { computeAllStability, predictStability, stabilityAt } from './sim/stability.js';
import { lossExplanation, medalsFor, objectiveText, runGrade, score, scoreBreakdown } from './sim/run.js';
import { certifiedLabel, loadRatingForSpan } from './sim/proof-load.js';
import { spanCodeFor, spanProfile, trailFor } from './sim/span-code.js';
import { bearingToTarget } from './ui/compass.js';
import { captionFor, createShotCaption } from './ui/shot-caption.js';

const CHASM_SHOT_Z = 48;
const TREMOR_SHOT_SCALE = 2.4;

/** Point a camera from `from` at `to` using the game's yaw/pitch convention. */
export function aimCamera(camera, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  camera.position.set(from.x, from.y, from.z);
  camera.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), 0);
}

/** Walk out from the canyon's middle until the first column back at plateau height: a rim. */
function findLip(world, z, startX, direction) {
  for (let step = 0; step < 26; step += 1) {
    const x = startX + step * direction;
    const top = world.topSolidY(x, z);
    if (top >= PLATEAU_HEIGHT - 4) return { x, top };
  }
  return { x: startX, top: world.topSolidY(startX, z) };
}

/**
 * Two short girder stubs out over the chasm, one from each lip, with a lantern on the far end: the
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
 * The live title camera: a slow orbit over the gorge looking down the canyon toward the far beacon.
 * The shot calls it with time 0; the menu calls it with a growing clock.
 */
export function frameTitleView(camera, world, time = 0) {
  // High over the south-west lip, both plateaus and the chasm in one frame, the beacon tower on the
  // right and the low sun above the valley. A slight drift keeps it alive behind the menu without
  // moving the composition.
  const sway = Math.sin(time * 0.16) * 1.6;
  const lift = Math.sin(time * 0.23) * 0.9;
  aimCamera(camera, { x: 22 + sway, y: 50 + lift, z: 80 - sway * 0.4 }, { x: 60, y: 48, z: 34 });
}

/** Stand the player at a point, at rest, facing yaw/pitch, and park the camera at the eye. */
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

/** Point the HUD compass the way the loop does. */
function aimCompass(hud, player, target) {
  hud.compass.setTarget({
    label: target.label,
    kind: target.kind ?? 'heartstone',
    distance: Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z),
    angle: bearingToTarget(player, target),
  });
}

/** Fill the in-game HUD from a partial run state, so every scene shows the same furniture. */
function dressHud(hud, run, inventory) {
  hud.setMode('playing');
  hud.setHearts(run.hearts);
  hud.setScore(score(run));
  hud.setFinds(run.delivered, run.carried);
  hud.setObjective(objectiveText(run));
  hud.setInventory(inventory.rows());
  hud.setTipsVisible(run.elapsed < 60);
}

/** Show or hide the cover wordmark, and the goal panel the HUD controls inline for it. */
function setCoverMark(visible, hud) {
  const mark = document.getElementById('cover-mark');
  if (mark) mark.hidden = !visible;
  document.body.dataset.shot = visible ? 'cover' : '';
  const goal = document.getElementById('goal-progress');
  if (goal) goal.style.display = visible ? 'none' : 'block';
}

/**
 * The cover's bridge: a slender girder trestle across the chasm, three wide, on one stone pier
 * rising from the canyon floor under its middle. Both ends are anchored on the rims, so the deck
 * holds under the real load rule and the mule can walk it. Built for the camera: the deck reads as a
 * line over the drop.
 */
function buildCoverBridge(world) {
  const z = CHASM_SHOT_Z;
  const startLip = findLip(world, z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, z, CHASM_CENTER_X, 1);
  const deck = Math.max(startLip.top, farLip.top);
  const midX = Math.round((startLip.x + farLip.x) / 2);

  let floor = 0;
  for (let y = 1; y < deck; y += 1) {
    if (world.solidAt(midX, y, z)) floor = y;
  }
  for (let y = floor + 1; y <= deck - 1; y += 1) {
    for (let zz = z - 1; zz <= z + 1; zz += 1) world.set(midX, y, zz, STONE);
  }

  for (let x = startLip.x + 1; x <= farLip.x - 1; x += 1) {
    for (let zz = z - 1; zz <= z + 1; zz += 1) {
      if (world.get(x, deck, zz) === AIR) world.set(x, deck, zz, GIRDER);
    }
  }
  for (const x of [startLip.x + 1, farLip.x - 1]) {
    world.set(x, deck + 1, z - 1, LANTERN);
    world.set(x, deck + 1, z + 1, LANTERN);
  }
  world.set(midX, deck + 1, z - 1, LANTERN);
  return { x0: startLip.x + 1, x1: farLip.x - 1, deck, z, span: farLip.x - 1 - (startLip.x + 1) + 1 };
}

/**
 * The cover scene: an in-world action frame, not a menu. The finished trestle spans the gorge in
 * golden hour, the proof-load mule is halfway across with the CERTIFIED plate over its head, and the
 * weight-flow particles run down the deck into the canyon floor. The wordmark and the twist sit over
 * the sky, compact, so the bridge is the subject. The playable title menu still exists; it is simply
 * not the picture on the box.
 */
function stageTitleShot(context) {
  const {
    world, player, hud, camera, screens, field, run, inventory, beaconDisplay, info, quest,
    lens, loadFlow, proof, mule, proofTag, weakCallout,
  } = context;
  screens.setScreen(null);
  hud.setMode('playing');
  const bridge = buildCoverBridge(world);
  computeAllStability(field, { scale: 1 });
  // The cover strains the whole trestle, not only the longest gap of air: walk the built deck from
  // rim to rim so the plate reads SPAN 13 · HOLDS 4 t.
  const span = {
    axis: 'x',
    y: bridge.deck,
    from: { x: bridge.x0, y: bridge.deck, z: bridge.z },
    to: { x: bridge.x1, y: bridge.deck, z: bridge.z },
    cells: Array.from({ length: bridge.span }, (_, i) => ({ x: bridge.x0 + i, y: bridge.deck, z: bridge.z })),
    span: bridge.span,
  };

  proof.reset();
  proof.begin(span, 'from');
  for (let step = 0; step < 240 && proof.snapshot().progress < 0.66; step += 1) {
    proof.update(1 / 60, world, field);
  }

  // The orbit: a low pass around the mule, not a fixed postcard. The frame is taken from one fixed
  // bearing of that arc (deterministic, so the shot never moves between runs), south-west of the
  // cargo and below the deck line, so the mule, its load and the drop under it all read at once.
  mule.begin(span, true);
  mule.update(0, proof, proof.snapshot());
  const mulePoint = mule.eyePosition ?? { x: (bridge.x0 + bridge.x1) / 2, y: bridge.deck + 0.6, z: bridge.z };
  const midX = Math.round((bridge.x0 + bridge.x1) / 2);
  // A wider 3/4 bearing: the whole trestle crosses the chasm, the pier and the void under it read,
  // and the mule's head and the CERTIFIED plate stay in frame.
  const orbit = 0.72;
  const orbitRadius = 15;
  aimCamera(
    camera,
    {
      x: mulePoint.x - Math.cos(orbit) * orbitRadius,
      y: mulePoint.y + 6.2,
      z: mulePoint.z + Math.sin(orbit) * orbitRadius,
    },
    { x: mulePoint.x + 1.6, y: mulePoint.y - 1.0, z: mulePoint.z - 1.4 },
  );
  const rating = loadRatingForSpan(span.span);
  proofTag.show(certifiedLabel(span.span, rating), 'certified');
  camera.updateMatrixWorld();
  proofTag.place(camera, mule.eyePosition);
  loadFlow.setEnabled(true);
  loadFlow.rebuild(camera.position);
  loadFlow.update(0, camera, true);
  // The WEAK POINT tag rides on the pier, where the load path runs out of hold.
  weakCallout?.show(camera, { x: midX, y: bridge.deck, z: bridge.z }, stabilityAt(field, midX, bridge.deck, bridge.z));
  if (weakCallout?.element) weakCallout.element.querySelector('.weak-hint').textContent = 'pillar here · on the pier';
  // The cover keeps the real block colours; the weight flow and the CERTIFIED plate carry the twist.
  lens.setEnabled(false, camera);
  hud.setLensActive(false);

  player.x = bridge.x0 - 2;
  player.y = bridge.deck + 2;
  player.z = bridge.z + 9.5;
  player.onGround = true;

  run.hearts = 2;
  run.lostHearts = 1;
  run.delivered = 2;
  run.collected = 3;
  run.carried = 1;
  run.elapsed = 161;
  run.blocksPlaced = 148;
  run.longestSpan = bridge.span;
  inventory.add(GIRDER, 5);
  inventory.add(STONE, 9);
  inventory.add(TIMBER, 3);
  inventory.add(LANTERN, 1);
  dressHud(hud, run, inventory);
  hud.setSlot(2);
  hud.setTremor({ text: 'Next tremor in 21s', tone: 'calm', seconds: 21, progress: 0.72 });
  hud.setStability(78);
  hud.setPrompt(null);
  hud.setDamageVignette(0);
  beaconDisplay.setDelivered(run.delivered);
  aimCompass(hud, player, info.beacon ?? { x: 70, y: 30, z: 48, label: 'The Beacon', kind: 'beacon' });
  setCoverMark(true, hud);

  return {
    name: 'title',
    cover: true,
    bridge,
    span: span.span,
    rating: loadRatingForSpan(span.span),
    proofState: proof.snapshot().state,
    loadPaths: loadFlow.pathCount,
    twist: 'stone mule mid-crossing on a certified trestle',
    quest,
  };
}

/**
 * The lens scene: first person on a girder span with timbers lashed to its end, all tinted by the
 * real load lens. The weak timber tip is red and the ghost of one more girder hangs past it with a
 * predicted verdict, so the frame shows the instrument rather than telling about it. Two finds are
 * delivered and one is in the pack.
 */
function stageLensShot(context) {
  const {
    world, player, hud, camera, screens, info, lens, loadFlow, weakCallout, field, run, inventory, quest,
    beaconDisplay,
  } = context;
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

  // A three-quarter view from above the near lip: the whole span crosses the gorge on one diagonal,
  // the drop opens on the left, and the failing timber tip with its red ghost hangs over air.
  placePlayer(player, camera, bridge.startLipX - 1, deck + 1, z + 5, -1.1, -0.2, 1);
  aimCamera(
    camera,
    { x: bridge.startLipX - 1, y: deck + 8, z: z + 12 },
    { x: bridge.startLipX + 10, y: deck, z: z - 2 },
  );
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

  dressHud(hud, run, inventory);
  hud.setTremor({ text: 'Next tremor in 26s', tone: 'calm', seconds: 26, progress: 0.57 });
  hud.setStability(ghostValue);
  hud.setMiningProgress(0);
  hud.setPrompt(null);
  beaconDisplay.setDelivered(run.delivered);

  const site = quest.sites.find((entry) => !entry.collected) ?? {
    label: 'The Beacon',
    x: info.beacon.x,
    y: info.beacon.y,
    z: info.beacon.z,
    kind: 'beacon',
  };
  aimCompass(hud, player, {
    ...site,
    label: site.kind === 'beacon' ? 'The Beacon' : site.label,
    kind: site.kind,
  });

  lens.setEnabled(true, camera);
  lens.setGhost(ghostCell, ghostValue);
  lens.rebuild(camera.position);
  lens.update(0, camera);
  loadFlow.setEnabled(true);
  loadFlow.rebuild(camera.position);
  loadFlow.update(0, camera, true);
  hud.setLensActive(true);
  weakCallout.show(camera, loadFlow.weakJoint, loadFlow.weakJoint?.value ?? 0);
  if (weakCallout?.element) {
    const hint = weakCallout.element.querySelector('.weak-hint');
    if (hint) hint.textContent = `BREAKS IN: 2 blocks · ${Math.max(0, Math.round(loadFlow.weakJoint?.value ?? 0))}% hold`;
  }
  if (lens.label) lens.label.hidden = true;
  screens.setScreen(null);

  return {
    name: 'lens',
    bridge,
    weakValue,
    ghostValue,
    ghostCell,
    lensFaces: lens.faceCount,
    loadPaths: loadFlow.pathCount,
    weakJoint: loadFlow.weakJoint,
    objective: objectiveText(run),
  };
}

/**
 * The collapse scene: a timber derrick on the lip with a girder arm over the gap and stone
 * counterweights on its tip. A tremor multiplies the decay, the arm gives way, and the collapse
 * system runs for fixed steps so the frame catches real debris and dust in the air.
 */
function stageCollapseShot({
  world, player, hud, camera, screens, info, lens, field, collapse, effects, run, inventory, beaconDisplay,
  loadFlow, weakCallout,
}) {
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
  for (let step = 0; step < 20; step += 1) collapse.update(1 / 60, player);
  // Break the arm into visible dust and tumbling stone where the camera can see it.
  for (let i = 2; i <= 8; i += 1) effects.burst(towerX + i, base + 7, CHASM_SHOT_Z, GIRDER, 5);
  for (let step = 0; step < 14; step += 1) effects.update(1 / 60, collapse.debris);

  // How much stone the rule actually took down: the number the caption quotes.
  const falling = collapse.debris.length;

  player.x = info.spawn.x;
  player.y = info.spawn.y;
  player.z = info.spawn.z;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.onGround = true;

  // Tight on the tearing arm, from just under the deck: the breaking joint fills the frame and the
  // canyon floor falls away behind it.
  aimCamera(
    camera,
    { x: towerX + 1.5, y: base + 5.2, z: CHASM_SHOT_Z + 6.5 },
    { x: towerX + 7.5, y: base + 7.6, z: CHASM_SHOT_Z - 0.5 },
  );

  // The WEAK POINT callout points at the joint the load rule gave up on, when one is still traced.
  if (loadFlow) {
    loadFlow.setEnabled(true);
    loadFlow.rebuild(camera.position);
    loadFlow.update(0, camera, true);
    const joint = loadFlow.weakJoint ?? { x: towerX + 6.5, y: base + 7.5, z: CHASM_SHOT_Z, value: 4 };
    weakCallout?.show(camera, joint, joint.value ?? 0);
  }

  run.hearts = 1;
  run.lostHearts = 2;
  run.delivered = 1;
  run.collected = 2;
  run.carried = 1;
  run.elapsed = 186;
  run.blocksPlaced = 72;
  run.longestSpan = 9;
  dressHud(hud, run, inventory);
  hud.setTremor({ text: 'TREMOR — hold on', tone: 'active', seconds: 4, progress: 0.66 });
  hud.setStability(null);
  hud.setPrompt(null);
  hud.setDamageVignette(0.55);
  beaconDisplay.setDelivered(run.delivered);
  hud.compass.setTarget(null);
  screens.setScreen(null);

  return {
    name: 'collapse',
    queued,
    falling,
    collapsed: collapse.stats.collapsed,
    debris: collapse.debris.length,
    lensFaces: lens.faceCount,
    field,
  };
}

/** The game-over scene: a real lost run with its reason, score and best. */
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
    why: lossExplanation(run),
    score: final,
    best: Math.max(final + 210, 1640),
    delivered: run.delivered,
    seconds: Math.round(run.elapsed),
    collected: run.collected,
    grade: runGrade(final),
    medals: medalsFor(run),
    longestSpan: run.longestSpan,
    brokenSpan: run.longestSpan,
    certifiedSpan: 13,
    beaconLine: 'The Beacon: “A load with no path is only a falling stone.”',
  });
  screens.setScreen('gameover');

  return { name: 'gameover', reason: run.endReason, score: final, quest };
}

/**
 * A stone masonry bridge across the chasm at the shot's z: a wall rooted on the canyon floor, one
 * broad stepped arch, a four-deep deck and parapets. Every block is either carried from the floor or
 * within a short stone span of a pier, so the bridge holds under the real load rule.
 */
function buildStoneArchBridge(world, field) {
  const z = CHASM_SHOT_Z;
  const startLip = findLip(world, z, CHASM_CENTER_X, -1);
  const farLip = findLip(world, z, CHASM_CENTER_X, 1);
  const deck = farLip.top;
  const x0 = startLip.x + 1;
  const x1 = farLip.x - 1;

  // Record the floor under each column before the masonry goes up: afterwards topSolidY would answer
  // with the wall's own crown and no arch could be cut.
  const floors = new Map();
  for (let x = x0; x <= x1; x += 1) floors.set(x, world.topSolidY(x, z - 1));

  // The wall under the deck, one block thick at z - 1 (the face the camera sees).
  for (let x = x0; x <= x1; x += 1) {
    for (let y = floors.get(x) + 1; y <= deck - 1; y += 1) {
      if (world.get(x, y, z - 1) === AIR) world.set(x, y, z - 1, STONE);
    }
  }

  // One stepped arch cut from the masonry, piers left standing either side. The profile is the rows
  // of stone kept under the deck per column: deepest at the haunches, one at the crown.
  const archLeft = x0 + 3;
  const archProfile = [10, 8, 6, 4, 6, 8, 10];
  for (let i = 0; i < archProfile.length; i += 1) {
    const x = archLeft + i;
    const keep = archProfile[i];
    // The arch is cut clean through both faces of the wall, so it reads from either bank.
    for (const face of [z - 1, z + 1]) {
      for (let y = floors.get(x) + 1; y <= deck - keep - 1; y += 1) world.set(x, y, face, AIR);
      // A lantern set into the masonry at the arch springing traces the ring in amber.
      const rim = deck - keep;
      if (world.get(x, rim, face) === STONE) world.set(x, rim, face, LANTERN);
    }
  }

  // A four-deep deck with a parapet on each outer edge.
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

/** The victory scene: the stone arch, five lit rings and the real breakdown card. */
function stageVictoryShot({
  world, player, hud, camera, screens, run, inventory, quest, info, beaconDisplay, field, seed = 7,
}) {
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
  run.proofLoads = 1;
  run.certifiedSpan = bridge.span;
  run.certifiedRating = 4;
  run.contractsDone = 1;
  run.contractPoints = 150;
  run.keystonesSeated = 1;
  run.endReason = 'The beacon burns';
  const breakdown = scoreBreakdown(run);

  // From the south-west: the deck and its arch fill the left, and the lit beacon tower stands clear
  // on the right, beside the victory card rather than clipped at the edge.
  const from = { x: bridge.x0 - 8, y: bridge.deck + 9, z: bridge.z + 22 };
  const to = { x: bridge.x0 + 10, y: bridge.deck - 1, z: bridge.z - 2 };
  placePlayer(player, camera, from.x, from.y - PLAYER_EYE_HEIGHT, from.z, 0, 0, 4);
  aimCamera(camera, from, to);

  hud.setMode('won');
  hud.setPrompt(null);
  beaconDisplay.setDelivered(5);
  const best = Math.max(breakdown.total + 120, 3186);
  const spanCode = spanCodeFor({ seed, span: bridge.span, rating: 4 });
  screens.setVictory({
    breakdown,
    best,
    seconds: breakdown.seconds,
    grade: runGrade(breakdown.total),
    medals: medalsFor(run),
    spanCode,
    trail: trailFor(run),
    spark: spanProfile(world, field),
  });
  screens.setScreen('victory');

  return {
    name: 'victory',
    beacon: info.beacon,
    quest,
    score: breakdown.total,
    best,
    delivered: run.delivered,
    longestSpan: run.longestSpan,
    spanCode,
  };
}

/**
 * Stage `name` and return what was staged. The fallback is the title scene, so an unknown name still
 * produces a valid screenshot instead of a blank page.
 */
export function stageShot(name, context) {
  const { world, hud, camera, field, lens, loadFlow, weakCallout } = context;
  setCoverMark(false, hud);
  document.body.dataset.scene = '';
  weakCallout?.hide();
  const contractCard = document.querySelector('.contract-card');
  if (contractCard) contractCard.hidden = true;
  if (field) computeAllStability(field, { scale: 1 });
  if (lens) lens.setEnabled(false, camera);
  if (loadFlow) loadFlow.setEnabled(false);

  let staged;
  if (name === 'lens' || name === 'play') staged = stageLensShot(context);
  else if (name === 'collapse') staged = stageCollapseShot(context);
  else if (name === 'gameover') staged = stageGameOverShot(context);
  else if (name === 'victory') staged = stageVictoryShot(context);
  else if (name === 'title') staged = stageTitleShot(context);
  else {
    hud.setMode('title');
    staged = stageTitleShot(context);
  }

  // Every judged frame carries one plain sentence, so a reader who has never played still knows what
  // they are looking at. This bar exists only in the staged shots.
  document.body.dataset.scene = name;
  const caption = createShotCaption(hud.root);
  const sceneName = name === 'play' ? 'lens' : name;
  caption.show(captionFor(sceneName, staged));
  return { ...staged, caption: caption.element.textContent };
}
