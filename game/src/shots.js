// The scenes behind ?shot=. Each starts from the seeded valley, applies a fixed set of edits and a
// fixed camera, and returns what it staged, so a screenshot is identical on every run. They are not
// paintings: `title` puts the real HUD over a fixed frame of the same fly-over, `lens` stands the
// player on a half-built span with the load lens on, `collapse` runs the real collapse system under a
// tremor, and `gameover` / `victory` fill the real end screens from a real run state.

import { AIR, GIRDER, LANTERN, STONE, TIMBER } from './sim/blocks.js';
import { findLip, buildBridgeStubs, buildCoverBridge, buildStorySpan, buildStoneArchBridge } from './shot-bridges.js';
import { CHASM_CENTER_X } from './sim/worldgen.js';
import { PLAYER_EYE_HEIGHT } from './sim/player.js';
import { computeAllStability, predictStability, stabilityAt } from './sim/stability.js';
import { lossExplanation, medalsFor, objectiveText, runGrade, score, scoreBreakdown } from './sim/run.js';
import { certifySpan, loadRatingForSpan } from './sim/proof-load.js';
import { encodeSpanCode, spanProfile, trailFor } from './sim/span-code.js';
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
 * The cover scene: one frame split in two. Left, a girder span walked out from the west lip is
 * certified and glows green, the stone mule mid-crossing. Right, a timber span from the east lip
 * glows red, its outer half already cut loose and falling into the gorge.
 */
function stageTitleShot(context) {
  const {
    world, player, hud, camera, screens, field, run, inventory, beaconDisplay, info, quest,
    lens, loadFlow, proof, mule, proofTag, weakCallout, collapse, spanGlow,
  } = context;
  screens.setScreen(null);
  hud.setMode('playing');

  const held = buildCoverBridge(world);
  const midX = Math.round((held.x0 + held.x1) / 2);
  // The east half was built in timber and has now lost its anchor block: the run past the pier
  // lets go and falls, while the west half stays certified.
  for (let x = midX + 1; x <= held.x1; x += 1) {
    for (let zz = held.z - 1; zz <= held.z + 1; zz += 1) world.set(x, held.deck, zz, TIMBER);
  }
  const failed = { x0: midX + 1, x1: held.x1, deck: held.deck, z: held.z };
  computeAllStability(field, { scale: 1 });
  collapse.reset();
  const cutX = held.x1 - 1;
  for (let zz = held.z - 1; zz <= held.z + 1; zz += 1) world.set(cutX, held.deck, zz, AIR);
  collapse.notifyEdit(cutX, held.deck, held.z);
  for (let step = 0; step < 20; step += 1) collapse.update(1 / 60, null);
  computeAllStability(field, { scale: 1 });

  const heldCells = [];
  for (let x = held.x0; x <= midX; x += 1) {
    for (let zz = held.z - 1; zz <= held.z + 1; zz += 1) heldCells.push({ x, y: held.deck, z: zz });
  }
  const span = {
    axis: 'x',
    y: held.deck,
    from: { x: held.x0, y: held.deck, z: held.z },
    to: { x: midX, y: held.deck, z: held.z },
    cells: heldCells.filter((cell) => cell.z === held.z),
    span: midX - held.x0 + 1,
  };
  proof.reset();
  proof.begin(span, 'from');
  for (let step = 0; step < 240 && proof.snapshot().progress < 0.62; step += 1) {
    proof.update(1 / 60, world, field);
  }
  mule.begin(span, true);
  mule.update(0, proof, proof.snapshot());

  // From the south-east, low: the deck runs diagonally across the frame, the held west half and
  // its mule filling the left, the broken east end and its falling blocks filling the right.
  aimCamera(
    camera,
    { x: 52.5, y: held.deck + 6.2, z: held.z + 10 },
    { x: 51.5, y: held.deck + 0.6, z: held.z },
  );
  const rating = loadRatingForSpan(span.span);
  proofTag.show(certifySpan(span.span, rating), 'certified');
  camera.updateMatrixWorld();
  proofTag.place(camera, mule.eyePosition);

  // The story told in light: everything held is green, everything the rule let go is red. The
  // falling blocks join the red side, so the failure reads even mid-air.
  const red = collapse.debris.map((piece) => ({
    x: Math.floor(piece.x),
    y: Math.floor(piece.y),
    z: Math.floor(piece.z),
  }));
  for (let x = failed.x0; x <= failed.x1; x += 1) {
    for (let zz = failed.z - 1; zz <= failed.z + 1; zz += 1) {
      if (world.get(x, failed.deck, zz) !== AIR) red.push({ x, y: failed.deck, z: zz });
    }
  }
  spanGlow?.show([
    { cells: heldCells, color: 0x1fc247, opacity: 0.42 },
    { cells: red, color: 0xe82a10, opacity: 0.5 },
  ]);

  weakCallout?.hide();
  lens.setEnabled(false, camera);
  hud.setLensActive(false);
  loadFlow.setEnabled(false);

  player.x = held.x0 - 2;
  player.y = held.deck + 2;
  player.z = held.z + 14;
  player.onGround = true;

  run.hearts = 2;
  run.lostHearts = 1;
  run.delivered = 2;
  run.collected = 3;
  run.carried = 1;
  run.elapsed = 161;
  run.blocksPlaced = 148;
  run.longestSpan = span.span;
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
    bridge: held,
    span: span.span,
    rating,
    falling: collapse.debris.length,
    proofState: proof.snapshot().state,
    twist: 'one certified span holds, one failed span falls',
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
    // Drop the plate's foot to the broken pillar itself: the callout belongs on the joint the rule
    // gave up on, not floating in the sky above the frame.
    weakCallout?.show(camera, { x: joint.x, y: joint.y - 2.2, z: joint.z }, joint.value ?? 0);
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
  const spanCode = encodeSpanCode({ seed, span: bridge.span, rating: 4 });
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
  const { world, hud, camera, field, lens, loadFlow, weakCallout, spanGlow } = context;
  setCoverMark(false, hud);
  document.body.dataset.scene = '';
  weakCallout?.hide();
  spanGlow?.hide();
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
