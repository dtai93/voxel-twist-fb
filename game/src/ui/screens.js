// The four screens that are not the game: title, pause, game over and victory, plus the small note
// shown when a browser refuses pointer lock. They are plain DOM over the live canvas, so the world
// keeps rendering behind them. This module owns their markup and text; the game loop owns when each
// one shows and what the numbers are.

import { TWIST_SENTENCE } from './hud.js';

const CONTROLS = [
  ['W A S D', 'walk'],
  ['Shift', 'sprint'],
  ['Space', 'jump'],
  ['Mouse', 'look'],
  ['Left click', 'mine'],
  ['Right click', 'place'],
  ['E', 'take a heartstone · forge · deliver'],
  ['1 – 5', 'pick a block'],
  ['T / Q', 'load lens / peek'],
  ['R', 'restart the run'],
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function controlList() {
  const keys = element('div', 'screen-keys');
  for (const [key, action] of CONTROLS) {
    const line = element('div', 'screen-key');
    line.append(element('b', null, key), document.createTextNode(` ${action}`));
    keys.appendChild(line);
  }
  return keys;
}

function statLine(label, value) {
  const row = element('div', 'score-row');
  row.append(element('span', 'score-label', label), element('span', 'score-value', value));
  return row;
}

/**
 * Build the screen stack inside `root`. Returns the setters and the click handlers the loop sets.
 */
export function createScreens(root) {
  const stack = element('div', 'screens');

  // ---- Title --------------------------------------------------------------------------------
  const title = element('div', 'screen screen-title');
  const titleCard = element('div', 'title-card');
  titleCard.append(element('div', 'title-kicker', 'A voxel expedition about weight'));
  titleCard.append(element('h1', 'title-name', 'LOADSTONE'));
  titleCard.append(element('div', 'title-rule'));
  titleCard.append(element('p', 'title-twist', TWIST_SENTENCE));
  titleCard.append(
    element(
      'p',
      'title-goal',
      'Five heartstones are lost in the valley. Carry them to the beacon on the far side of the chasm — and remember that no bridge holds itself up.',
    ),
  );
  const playButton = element('button', 'title-play', 'Click to begin');
  playButton.type = 'button';
  titleCard.appendChild(playButton);
  titleCard.appendChild(controlList());
  title.appendChild(titleCard);

  // ---- Pause ---------------------------------------------------------------------------------
  const pause = element('div', 'screen screen-pause');
  const pauseCard = element('div', 'pause-card');
  pauseCard.append(element('h2', null, 'Paused'));
  pauseCard.append(element('p', 'screen-twist', TWIST_SENTENCE));
  pauseCard.appendChild(controlList());
  const pauseButtons = element('div', 'screen-buttons');
  const resumeButton = element('button', 'screen-button', 'Click to keep playing');
  resumeButton.type = 'button';
  const pauseRestart = element('button', 'screen-button screen-button-quiet', 'Restart run (R)');
  pauseRestart.type = 'button';
  pauseButtons.append(resumeButton, pauseRestart);
  pauseCard.appendChild(pauseButtons);
  pause.appendChild(pauseCard);

  // ---- Game over -----------------------------------------------------------------------------
  const gameover = element('div', 'screen screen-end');
  const overCard = element('div', 'end-card');
  overCard.dataset.tone = 'lost';
  overCard.append(element('div', 'end-kicker', 'The valley keeps its load'));
  overCard.append(element('h2', 'end-title', 'Run over'));
  const overReason = element('p', 'end-reason', 'Fell into the chasm');
  const overScore = element('div', 'end-score');
  const overScoreValue = element('span', 'end-score-value', '0');
  const overBest = element('span', 'end-best', 'best 0');
  overScore.append(overScoreValue, overBest);
  const overStats = element('div', 'score-table');
  const overRestart = element('p', 'end-restart', 'Press R to restart');
  overCard.append(overReason, overScore, overStats, element('p', 'screen-twist', TWIST_SENTENCE), overRestart);
  gameover.appendChild(overCard);

  // ---- Victory -------------------------------------------------------------------------------
  const victory = element('div', 'screen screen-end screen-victory');
  const winCard = element('div', 'end-card');
  winCard.dataset.tone = 'won';
  winCard.append(element('div', 'end-kicker', 'The beacon answers'));
  winCard.append(element('h2', 'end-title', 'All five burn'));
  winCard.append(element('p', 'end-reason', 'You carried the heartstones across the chasm and lit the tower.'));
  const winScore = element('div', 'end-score');
  const winScoreValue = element('span', 'end-score-value', '0');
  const winBest = element('span', 'end-best', 'best 0');
  winScore.append(winScoreValue, winBest);
  const winStats = element('div', 'score-table');
  const winRestart = element('p', 'end-restart', 'Press R to run again');
  winCard.append(winScore, winStats, element('p', 'screen-twist', TWIST_SENTENCE), winRestart);
  victory.appendChild(winCard);

  // ---- Pointer-lock note ---------------------------------------------------------------------
  const lockNote = element('div', 'lock-note', 'The browser refused pointer lock. Click the view to look around.');
  lockNote.hidden = true;

  stack.append(title, pause, gameover, victory);
  root.append(stack, lockNote);

  const screens = { title, pause, gameover, victory };
  let onPlay = () => {};
  let onResume = () => {};
  let onRestart = () => {};

  title.addEventListener('click', (event) => {
    if (event.target === pauseRestart) return;
    onPlay();
  });
  pause.addEventListener('click', (event) => {
    if (event.target === pauseRestart) return;
    onResume();
  });
  pauseRestart.addEventListener('click', (event) => {
    event.stopPropagation();
    onRestart();
  });
  gameover.addEventListener('click', () => onRestart());
  victory.addEventListener('click', () => onRestart());

  /** Show exactly one screen, or none (null) while playing. */
  function setScreen(name) {
    for (const [key, node] of Object.entries(screens)) node.hidden = key !== name;
  }

  /** Fill the game-over card: the reason, the score, the best, and what the run did. */
  function setGameOver({ reason, score, best, delivered, seconds, collected = 0 }) {
    overReason.textContent = reason;
    overScoreValue.textContent = String(score);
    overBest.textContent = `best ${best}`;
    overStats.replaceChildren(
      statLine('Heartstones delivered', `${delivered} / 5`),
      statLine('Heartstones found', String(collected)),
      statLine('Run time', `${seconds}s`),
    );
  }

  /** Fill the victory card from the breakdown the run module produces. */
  function setVictory({ breakdown, best, seconds }) {
    winScoreValue.textContent = String(breakdown.total);
    winBest.textContent = `best ${best}`;
    winStats.replaceChildren(
      statLine('Heartstones delivered', `${breakdown.heartstones} × 250 = ${breakdown.heartstonePoints}`),
      statLine('Blocks placed', `${breakdown.blocksPlaced} × 2 = ${breakdown.placedPoints}`),
      statLine('Longest bridge span', `${breakdown.longestSpan} blocks = ${breakdown.spanPoints}`),
      statLine('Run time', `${seconds}s = ${breakdown.timePoints}`),
      statLine('Hearts lost', `${breakdown.heartsLost} × 120 = -${breakdown.heartPenalty}`),
      statLine('Score', String(breakdown.total)),
    );
  }

  /** The pointer-lock fallback: shown only when a lock attempt was refused. */
  function setLockNote(text) {
    if (!text) {
      lockNote.hidden = true;
      return;
    }
    lockNote.textContent = text;
    lockNote.hidden = false;
  }

  setScreen('title');

  return {
    root: stack,
    setScreen,
    setGameOver,
    setVictory,
    setLockNote,
    onPlay: (handler) => {
      onPlay = handler;
    },
    onResume: (handler) => {
      onResume = handler;
    },
    onRestart: (handler) => {
      onRestart = handler;
    },
  };
}
