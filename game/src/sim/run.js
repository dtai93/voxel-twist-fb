// One run of LOADSTONE, as a small state machine: three hearts, five finds to carry home, a clock, a
// checkpoint, and a score that only makes sense at the end. Victories and losses are decided here,
// away from the renderer, so the same rules can be played by a bot in Node under `node --test`.
//
// The game loop reports what happened (a heart lost, a heartstone picked up, a delivery, blocks
// placed or mined, a span that came through a tremor). This module owns the arithmetic and turns the
// numbers into the lines the screens show.

export const MAX_HEARTS = 3;
export const DELIVERIES_TO_WIN = 5;

/** Why a heart was lost, in the words the game-over screen uses. */
export const DEATH_REASONS = Object.freeze({
  bridge: 'Crushed by your own bridge',
  debris: 'Struck by falling debris',
  chasm: 'Fell into the chasm',
  unknown: 'The valley took you',
});

/** Score weights, kept in one table so the victory breakdown and the tests agree. */
export const SCORE_WEIGHTS = Object.freeze({
  delivery: 250,
  collect: 40,
  blockPlaced: 2,
  second: 3,
  spanBlock: 15,
  heartLost: 120,
});

/** A new run standing at a spawn point. `checkpoint` is where a lost heart sends the player back. */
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
    checkpoint: { x: spawn.x, y: spawn.y, z: spawn.z },
    lastDeath: '',
    endReason: '',
    endedAt: 0,
  };
}

/** Advance the run clock while the run is alive. */
export function tickRun(run, dt) {
  if (run.status !== 'running') return;
  run.elapsed += dt;
}

/** Note a heart lost. Returns true when that was the last one. */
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

/** Sign in a find: carried, counted, and no longer out in the world. */
export function collectHeartstone(run) {
  if (run.status !== 'running') return false;
  run.carried += 1;
  run.collected += 1;
  return true;
}

/** Hand one carried heartstone to the beacon. Returns true on the delivery that wins the run. */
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

/** Remember that a block went down, and whether it was a find (delivered separately). */
export function noteBlockPlaced(run) {
  if (run.status !== 'running') return;
  run.blocksPlaced += 1;
}

/** Remember a mined block; ore is counted on its own for the forge prompt and the score sheet. */
export function noteBlockMined(run, { ore = false } = {}) {
  if (run.status !== 'running') return;
  run.blocksMined += 1;
  if (ore) run.oresMined += 1;
}

/** The longest bridge span that survived a tremor, measured in blocks. */
export function noteSpan(run, span) {
  if (run.status === 'won' || run.status === 'lost') return;
  if (Number.isFinite(span) && span > run.longestSpan) run.longestSpan = span;
}

/** Where a lost heart sends the player. */
export function setCheckpoint(run, position) {
  run.checkpoint = { x: position.x, y: position.y, z: position.z };
}

/** The score so far, live and at the end. Never negative. */
export function score(run) {
  return Math.max(0, Math.round(rawScore(run)));
}

function rawScore(run) {
  return (
    run.delivered * SCORE_WEIGHTS.delivery +
    run.collected * SCORE_WEIGHTS.collect +
    run.blocksPlaced * SCORE_WEIGHTS.blockPlaced +
    run.elapsed * SCORE_WEIGHTS.second +
    run.longestSpan * SCORE_WEIGHTS.spanBlock -
    run.lostHearts * SCORE_WEIGHTS.heartLost
  );
}

/** The victory screen's breakdown, with the final score already summed. */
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
    heartsLost: run.lostHearts,
    heartPenalty: run.lostHearts * SCORE_WEIGHTS.heartLost,
    total: score(run),
  };
}

/** A one-line objective for the HUD card, always visible and always about the twist's real work. */
export function objectiveText(run, { total = DELIVERIES_TO_WIN } = {}) {
  if (run.status === 'won') return 'All five heartstones burn in the beacon.';
  if (run.status === 'lost') return 'The valley keeps what it drops.';
  if (run.delivered >= total) return 'The beacon is lit.';
  if (run.carried > 0) {
    return `Carry ${run.carried === 1 ? 'the heartstone' : `${run.carried} heartstones`} to the beacon on the far side.`;
  }
  const left = total - run.collected;
  if (left > 0) return `Find ${left} more heartstone${left === 1 ? '' : 's'} and bring them to the beacon.`;
  return 'Bring every heartstone to the beacon.';
}

/** A warm one-line result for the game-over screen: the reason plus what the run was worth. */
export function gameOverSummary(run) {
  return {
    reason: run.endReason || run.lastDeath || DEATH_REASONS.unknown,
    score: score(run),
    delivered: run.delivered,
    seconds: Math.round(run.elapsed),
  };
}
