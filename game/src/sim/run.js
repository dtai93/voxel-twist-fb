// One expedition, as a small state machine: three hearts, five finds to carry home, a clock, a
// checkpoint and a score that only makes sense at the end. Victories and losses are decided here,
// away from the renderer, so a bot can play by the same rules under `node --test`.
//
// The game loop reports events (a heart lost, a find picked up, a delivery, blocks placed or mined,
// a span that outlived a tremor). This module owns the arithmetic and turns numbers into lines.

export const MAX_HEARTS = 3;
export const DELIVERIES_TO_WIN = 5;

/** Why a heart was lost, worded the way the game-over screen says it. */
export const DEATH_REASONS = Object.freeze({
  bridge: 'Crushed by your own bridge',
  debris: 'Struck by falling debris',
  chasm: 'Fell into the chasm',
  unknown: 'The valley took you',
});

/** Every score weight, in one table, so the victory card and the tests cannot disagree. */
export const SCORE_WEIGHTS = Object.freeze({
  delivery: 250,
  collect: 40,
  blockPlaced: 2,
  second: 3,
  spanBlock: 15,
  proofLoad: 150,
  contract: 100,
  heartLost: 120,
});

/** A fresh run at a spawn. `checkpoint` is where a lost heart puts the player back. */
export function createRunState(spawn) {
  return {
    status: 'running',
    hearts: MAX_HEARTS,
    lostHearts: 0,
    carried: 0,
    collected: 0,
    delivered: 0,
    blocksPlaced: 0,
    blocksMined: 0,
    oresMined: 0,
    elapsed: 0,
    longestSpan: 0,
    proofLoads: 0,
    certifiedSpan: 0,
    certifiedRating: 0,
    contractsDone: 0,
    contractPoints: 0,
    keystonesSeated: 0,
    checkpoint: { x: spawn.x, y: spawn.y, z: spawn.z },
    lastDeath: '',
    endReason: '',
    endedAt: 0,
  };
}

/** Advance the clock while the run is alive. */
export function tickRun(run, dt) {
  if (run.status !== 'running') return;
  run.elapsed += dt;
}

/** Take a heart. Returns true when that was the last one. */
export function loseHeart(run, reason = DEATH_REASONS.unknown) {
  if (run.status !== 'running') return run.status === 'lost';
  run.hearts = Math.max(0, run.hearts - 1);
  run.lostHearts += 1;
  run.lastDeath = reason;
  if (run.hearts === 0) {
    run.status = 'lost';
    run.endReason = reason;
    run.endedAt = run.elapsed;
    return true;
  }
  return false;
}

/** Note a find: carried and counted; the caller removes the voxel. */
export function collectHeartstone(run) {
  if (run.status !== 'running') return false;
  run.carried += 1;
  run.collected += 1;
  return true;
}

/** Hand one carried find to the beacon. True on the delivery that wins. */
export function deliverHeartstone(run) {
  if (run.status !== 'running' || run.carried <= 0) return false;
  run.carried -= 1;
  run.delivered += 1;
  if (run.delivered >= DELIVERIES_TO_WIN) {
    run.status = 'won';
    run.endReason = 'The beacon burns';
    run.endedAt = run.elapsed;
    return true;
  }
  return false;
}

/** One more block laid. */
export function noteBlockPlaced(run) {
  if (run.status !== 'running') return;
  run.blocksPlaced += 1;
}

/** One more block mined; ore is counted separately for the forge prompt and score sheet. */
export function noteBlockMined(run, { ore = false } = {}) {
  if (run.status !== 'running') return;
  run.blocksMined += 1;
  if (ore) run.oresMined += 1;
}

/** Record the longest bridge span that stood through a tremor. */
export function noteSpan(run, span) {
  if (run.status === 'won' || run.status === 'lost') return;
  if (Number.isFinite(span) && span > run.longestSpan) run.longestSpan = span;
}

/** Move the respawn point (spawn at the start, then the beacon once it is reached). */
export function setCheckpoint(run, position) {
  run.checkpoint = { x: position.x, y: position.y, z: position.z };
}

/** The score, live or final. Never negative. */
export function score(run) {
  return Math.max(0, Math.round(rawScore(run)));
}

function rawScore(run) {
  return (
    run.delivered * SCORE_WEIGHTS.delivery +
    run.collected * SCORE_WEIGHTS.collect +
    run.blocksPlaced * SCORE_WEIGHTS.blockPlaced +
    run.elapsed * SCORE_WEIGHTS.second +
    run.longestSpan * SCORE_WEIGHTS.spanBlock +
    run.proofLoads * SCORE_WEIGHTS.proofLoad +
    run.contractPoints -
    run.lostHearts * SCORE_WEIGHTS.heartLost
  );
}

/** The end card's itemised score, already summed. */
export function scoreBreakdown(run) {
  return {
    heartstones: run.delivered,
    heartstonePoints: run.delivered * SCORE_WEIGHTS.delivery,
    collectedPoints: run.collected * SCORE_WEIGHTS.collect,
    blocksPlaced: run.blocksPlaced,
    placedPoints: run.blocksPlaced * SCORE_WEIGHTS.blockPlaced,
    seconds: Math.round(run.elapsed),
    timePoints: Math.round(run.elapsed * SCORE_WEIGHTS.second),
    longestSpan: run.longestSpan,
    spanPoints: run.longestSpan * SCORE_WEIGHTS.spanBlock,
    proofLoads: run.proofLoads,
    proofPoints: run.proofLoads * SCORE_WEIGHTS.proofLoad,
    contractsDone: run.contractsDone,
    contractPoints: run.contractPoints,
    certifiedSpan: run.certifiedSpan,
    heartsLost: run.lostHearts,
    heartPenalty: run.lostHearts * SCORE_WEIGHTS.heartLost,
    total: score(run),
  };
}

/** A mule reached the far pier: bank the stamp, keeping the best span for the end card. */
export function creditContract(run, reward) {
  run.contractsDone += 1;
  run.contractPoints += reward;
  return reward;
}

/** A mule reached the far pier: bank the stamp, keeping the best span for the end card. */
export function certifyProofLoad(run, span, rating) {
  run.proofLoads += 1;
  if (span > run.certifiedSpan) run.certifiedSpan = span;
  if (rating > run.certifiedRating) run.certifiedRating = rating;
  return SCORE_WEIGHTS.proofLoad;
}

/** The one-line objective on the HUD card. */
export function objectiveText(run, { total = DELIVERIES_TO_WIN } = {}) {
  if (run.status === 'won') return 'All five heartstones burn in the beacon.';
  if (run.status === 'lost') return 'The valley keeps what it drops.';
  if (run.delivered >= total) return 'The beacon is lit.';
  if (run.carried > 0) {
    const carried = run.carried === 1 ? 'the heartstone' : `${run.carried} heartstones`;
    return `Carry ${carried} to the beacon on the far side.`;
  }
  const left = total - run.collected;
  if (left > 0) return `Find ${left} more heartstone${left === 1 ? '' : 's'} and bring them to the beacon.`;
  return 'Bring every heartstone to the beacon.';
}

/** The game-over card's summary: reason, score, deliveries, time. */
export function gameOverSummary(run) {
  return {
    reason: run.endReason || run.lastDeath || DEATH_REASONS.unknown,
    score: score(run),
    delivered: run.delivered,
    seconds: Math.round(run.elapsed),
  };
}

/** Letter grades for a finished run, high to low; the first band a score reaches wins. */
export const GRADE_BANDS = [
  { grade: 'S', minimum: 3200, blurb: 'The valley tells stories about this one.' },
  { grade: 'A', minimum: 2400, blurb: 'A clean expedition, well carried.' },
  { grade: 'B', minimum: 1500, blurb: 'The beacon burned; the bridge held.' },
  { grade: 'C', minimum: 0, blurb: 'Every rule was learned the hard way.' },
];

/** The letter grade for a score. */
export function runGrade(points) {
  return GRADE_BANDS.find((band) => points >= band.minimum) ?? GRADE_BANDS[GRADE_BANDS.length - 1];
}

/** Three medals a run can earn, each tied to one of the game's ideas. */
export function medalsFor(run) {
  return [
    {
      id: 'bridgewright',
      label: 'Bridgewright',
      earned: run.longestSpan >= 8,
      note: `longest span ${run.longestSpan}`,
    },
    {
      id: 'untouchable',
      label: 'Untouchable',
      earned: run.lostHearts === 0,
      note: run.lostHearts === 0 ? 'no hearts lost' : `${run.lostHearts} heart${run.lostHearts === 1 ? '' : 's'} lost`,
    },
    {
      id: 'quick-hands',
      label: 'Quick Hands',
      earned: run.elapsed <= 300,
      note: `${Math.round(run.elapsed)}s`,
    },
  ];
}

/** One honest sentence on why the run ended, for the game-over card. */
export function lossExplanation(run) {
  const reason = (run.endReason || run.lastDeath || '').toLowerCase();
  if (reason.includes('chasm') || reason.includes('fell')) {
    return `You fell into the chasm after delivering ${run.delivered} of 5.`;
  }
  if (reason.includes('bridge') || reason.includes('crush')) {
    return `Your ${run.longestSpan}-block bridge was too long for its material.`;
  }
  if (reason.includes('debris') || reason.includes('struck') || reason.includes('falling')) {
    return 'Falling blocks caught you under a span that could not hold.';
  }
  return 'The valley keeps whatever loses its hold.';
}
