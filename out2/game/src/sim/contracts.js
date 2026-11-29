// Three optional building contracts, offered every expedition: throw a long span, certify it with the
// mule, and seat a keystone crown. They are not required to win — they are the game showing a player
// what to try next. Progress is read from the run's own counters, so the card can never disagree
// with the simulation. Pure and deterministic: no DOM, no three.js.

import { SCORE_WEIGHTS } from './run.js';

/** The contract list. `progress` reads a run; `reward` is paid once when it completes. */
export const CONTRACTS = Object.freeze([
  {
    id: 'long-span',
    label: 'Throw a span of 8',
    hint: 'Lay a bridge that hangs eight blocks over air.',
    goal: 8,
    reward: 150,
    progress: (run) => Math.min(8, run.longestSpan),
    note: (run) => `${Math.min(8, run.longestSpan)} / 8 blocks`,
  },
  {
    id: 'certify',
    label: 'Certify a proof load',
    hint: 'Send the stone mule across a deck you built.',
    goal: 1,
    reward: 150,
    progress: (run) => Math.min(1, run.proofLoads),
    note: (run) => (run.proofLoads > 0 ? 'certified' : 'not yet'),
  },
  {
    id: 'crown',
    label: 'Seat a keystone',
    hint: 'Set a keystone between two stones, at the crown of an arch.',
    goal: 1,
    reward: 120,
    progress: (run) => Math.min(1, run.keystonesSeated ?? 0),
    note: (run) => ((run.keystonesSeated ?? 0) > 0 ? 'seated' : 'not yet'),
  },
]);

/** A contract row ready for the HUD: label, progress fraction, note and reward. */
export function contractRows(run) {
  return CONTRACTS.map((contract) => {
    const progress = contract.progress(run);
    return {
      id: contract.id,
      label: contract.label,
      hint: contract.hint,
      note: contract.note(run),
      reward: contract.reward,
      done: progress >= contract.goal,
      fraction: Math.max(0, Math.min(1, progress / contract.goal)),
    };
  });
}

/**
 * Which contracts have just completed? The caller keeps the set it has already paid, so a contract
 * never pays twice. Returns the newly finished rows.
 */
export function newlyCompleted(run, paid = new Set()) {
  return contractRows(run).filter((row) => row.done && !paid.has(row.id));
}

/** Points for a completed contract (kept beside the run weights so the end card can explain it). */
export function contractReward(id) {
  return CONTRACTS.find((contract) => contract.id === id)?.reward ?? SCORE_WEIGHTS.contract;
}
