// The four screens that are not the game: title, pause, game over and victory, plus the note shown
// when a browser refuses pointer lock. Plain DOM over the live canvas, so the real valley keeps
// rendering behind them. The title is deliberately not a slab: the 3D hero shot carries the frame
// and the text floats on its light edges.
//
// This module owns markup and wording; the loop owns when each screen shows and the numbers on it.

import { TWIST_SENTENCE } from './hud.js';

/** The pause card's longer control list; the title keeps six hints in one row. */
const PAUSE_CONTROLS = [
  ['W A S D', 'walk'],
  ['Shift', 'sprint'],
  ['Space', 'jump'],
  ['Mouse', 'look'],
  ['Left click', 'mine'],
  ['Right click', 'place'],
  ['E', 'take · forge · deliver'],
  ['1 – 5', 'pick a block'],
  ['T / Q', 'load lens / peek'],
  ['R', 'restart the run'],
];

/** The six hints the title screen shows in its single compact row. */
const TITLE_HINTS = [
  ['WASD', 'walk'],
  ['Space', 'jump'],
  ['L click', 'mine'],
  ['R click', 'place'],
  ['E', 'take · forge · deliver'],
  ['T', 'load lens'],
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function pauseControlList() {
  const keys = element('div', 'screen-keys');
  for (const [key, action] of PAUSE_CONTROLS) {
    const line = element('div', 'screen-key');
    line.append(element('b', null, key), document.createTextNode(` ${action}`));
    keys.appendChild(line);
  }
  return keys;
}

function titleHints() {
  const row = element('div', 'title-hints');
  for (const [key, action] of TITLE_HINTS) {
    const item = element('span', 'title-hint');
    item.append(element('b', null, key), document.createTextNode(` ${action}`));
    row.appendChild(item);
  }
  return row;
}

function statLine(label, value) {
  const row = element('div', 'score-row');
  row.append(element('span', 'score-label', label), element('span', 'score-value', value));
  return row;
}

/** Build the screen stack inside `root`; returns setters plus click-handler registrations. */
export function createScreens(root) {
  const stack = element('div', 'screens');

  // ---- Title: the real valley, a huge warm LOADSTONE, the rule, the goal and one button ------
  const title = element('div', 'screen screen-title');
  const titleCard = element('div', 'title-card');
  const hero = element('div', 'title-hero');
  hero.append(element('div', 'title-kicker', 'A voxel expedition about weight'));
  const titleExpedition = element('div', 'title-expedition', '');
  hero.append(titleExpedition);
  hero.append(element('h1', 'title-name', 'LOADSTONE'));
  hero.append(element('div', 'title-rule'));
  hero.append(element('p', 'title-twist', TWIST_SENTENCE));
  hero.append(element('p', 'title-goal', 'Carry five heartstones across the chasm to the beacon.'));
  const titleMeta = element('div', 'title-meta');
  const dailyButton = element('button', 'title-daily', 'Daily seed (D)');
  dailyButton.type = 'button';
  const titleBest = element('span', 'title-best', 'Personal best 0');
  titleMeta.append(dailyButton, titleBest);
  hero.appendChild(titleMeta);
  const playButton = element('button', 'title-play', 'Click to play');
  playButton.type = 'button';
  hero.appendChild(playButton);
  titleCard.append(hero, titleHints());
  title.appendChild(titleCard);

  // ---- Pause --------------------------------------------------------------------------------
  const pause = element('div', 'screen screen-pause');
  const pauseCard = element('div', 'pause-card');
  pauseCard.append(element('h2', null, 'Paused'));
  pauseCard.append(element('p', 'screen-twist', TWIST_SENTENCE));
  pauseCard.appendChild(pauseControlList());
  const pauseButtons = element('div', 'screen-buttons');
  const resumeButton = element('button', 'screen-button', 'Click to keep playing');
  resumeButton.type = 'button';
  const pauseRestart = element('button', 'screen-button screen-button-quiet', 'Restart run (R)');
  pauseRestart.type = 'button';
  pauseButtons.append(resumeButton, pauseRestart);
  pauseCard.appendChild(pauseButtons);
  pause.appendChild(pauseCard);

  // ---- Game over ----------------------------------------------------------------------------
  const gameover = element('div', 'screen screen-end');
  const overCard = element('div', 'end-card');
  overCard.dataset.tone = 'lost';
  overCard.append(element('div', 'end-kicker', 'The load wins'));
  overCard.append(element('h2', 'end-title', 'BRIDGE FAILED'));
  const overReason = element('p', 'end-reason', 'Fell into the chasm');
  const overWhy = element('p', 'end-why', '');
  // A ghost of the span that let go: one cell per block, the middle of it gone.
  const overGhost = element('div', 'end-ghost');
  const overGhostCells = element('div', 'end-ghost-cells');
  const overGhostLabel = element('div', 'end-ghost-label', '');
  overGhost.append(overGhostCells, overGhostLabel);
  overGhost.hidden = true;
  const overBeacon = element('p', 'end-beacon', 'The Beacon: “Bring me a path, not a prayer.”');
  const overScore = element('div', 'end-score');
  const overScoreValue = element('span', 'end-score-value', '0');
  const overBest = element('span', 'end-best', 'best 0');
  overScore.append(overScoreValue, overBest);
  const overGrade = element('div', 'end-grade');
  const overGradeLetter = element('span', 'grade-letter', 'C');
  const overGradeBlurb = element('span', 'grade-blurb', '');
  overGrade.append(overGradeLetter, overGradeBlurb);
  const overMedals = element('div', 'end-medals');
  const overStats = element('div', 'score-table');
  const overRestart = element('p', 'end-restart', 'Press R to rebuild this valley');
  const overActions = element('div', 'end-actions');
  const overRebuild = element('button', 'screen-button', 'Rebuild (R)');
  const overNewSeed = element('button', 'screen-button screen-button-quiet', 'New Seed');
  overNewSeed.title = 'Roll a fresh valley at the same rules';
  overRebuild.type = 'button';
  overNewSeed.type = 'button';
  overActions.append(overRebuild, overNewSeed);
  overCard.append(
    overReason,
    overWhy,
    overGhost,
    overBeacon,
    overScore,
    overGrade,
    overMedals,
    overStats,
    element('p', 'screen-twist', TWIST_SENTENCE),
    overActions,
    overRestart,
  );
  gameover.appendChild(overCard);

  // ---- Victory ------------------------------------------------------------------------------
  const victory = element('div', 'screen screen-end screen-victory');
  const winCard = element('div', 'end-card');
  winCard.dataset.tone = 'won';
  winCard.append(element('div', 'end-kicker', 'The beacon answers'));
  winCard.append(element('h2', 'end-title', 'All five burn'));
  winCard.append(element('p', 'end-reason', 'You carried the heartstones across the chasm and lit the tower.'));
  const winStamp = element('div', 'certified-stamp', '');
  winStamp.hidden = true;
  winCard.append(winStamp);
  // The run's fingerprint, and the six stills of how it went.
  const winCode = element('div', 'end-code', '');
  winCode.hidden = true;
  winCard.append(winCode);
  const winTrail = element('div', 'end-trail');
  winTrail.hidden = true;
  winCard.append(winTrail);
  const winScore = element('div', 'end-score');
  const winScoreValue = element('span', 'end-score-value', '0');
  const winBest = element('span', 'end-best', 'best 0');
  winScore.append(winScoreValue, winBest);
  const winGrade = element('div', 'end-grade');
  const winGradeLetter = element('span', 'grade-letter', 'S');
  const winGradeBlurb = element('span', 'grade-blurb', '');
  winGrade.append(winGradeLetter, winGradeBlurb);
  const winMedals = element('div', 'end-medals');
  const winStats = element('div', 'score-table');
  const winSpark = element('div', 'end-spark');
  winSpark.hidden = true;
  const winRestart = element('p', 'end-restart', 'Press R to play again');
  winCard.append(
    winScore,
    winGrade,
    winMedals,
    winStats,
    winSpark,
    element('p', 'screen-twist', TWIST_SENTENCE),
    winRestart,
  );
  victory.appendChild(winCard);

  // ---- Pointer-lock note --------------------------------------------------------------------
  const lockNote = element('div', 'lock-note', 'The browser refused pointer lock. Click the view to look around.');
  lockNote.hidden = true;

  stack.append(title, pause, gameover, victory);
  root.append(stack, lockNote);

  const screens = { title, pause, gameover, victory };
  let onPlay = () => {};
  let onResume = () => {};
  let onRestart = () => {};
  let onNewSeed = () => {};
  let onDaily = () => {};
  dailyButton.addEventListener('click', (event) => {
    event.stopPropagation();
    onDaily();
  });

  title.addEventListener('click', () => onPlay());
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
  overRebuild.addEventListener('click', (event) => {
    event.stopPropagation();
    onRestart();
  });
  overNewSeed.addEventListener('click', (event) => {
    event.stopPropagation();
    onNewSeed();
  });

  /** Show exactly one screen, or none (null) while playing. */
  function setScreen(name) {
    for (const [key, node] of Object.entries(screens)) node.hidden = key !== name;
  }

  /** Fill the game-over card: reason, why, score, grade, medals and what the run managed. */
  function setGameOver({
    reason, why, score, best, delivered, seconds, collected = 0, grade, medals = [],
    longestSpan = 0, certifiedSpan = 0, beaconLine, brokenSpan = 0,
  }) {
    overReason.textContent = reason;
    drawBrokenSpan(brokenSpan);
    overWhy.textContent = why ?? '';
    overWhy.hidden = !why;
    if (beaconLine) overBeacon.textContent = beaconLine;
    overBeacon.hidden = !beaconLine;
    overScoreValue.textContent = String(score);
    overBest.textContent = `best ${best}`;
    overGradeLetter.textContent = grade?.grade ?? 'C';
    overGradeBlurb.textContent = grade?.blurb ?? '';
    overMedals.replaceChildren(...medalRows(medals));
    overStats.replaceChildren(
      statLine('Heartstones delivered', `${delivered} / 5`),
      statLine('Longest bridge span', `${longestSpan} blocks`),
      statLine('Proof loads certified', certifiedSpan > 0 ? `span ${certifiedSpan}` : 'none'),
      statLine('Heartstones found', String(collected)),
      statLine('Run time', `${seconds}s`),
    );
  }

  /** The game-over ghost: the span that broke, block by block, its middle missing. */
  function drawBrokenSpan(span) {
    if (span < 2) {
      overGhost.hidden = true;
      return;
    }
    overGhost.hidden = false;
    const cells = Math.min(Math.round(span), 22);
    const from = Math.floor(cells / 3);
    const to = Math.ceil((cells * 2) / 3);
    const nodes = [];
    for (let i = 0; i < cells; i += 1) {
      const cell = element('span', 'end-ghost-cell');
      cell.dataset.gone = i >= from && i < to ? 'yes' : 'no';
      nodes.push(cell);
    }
    overGhostCells.replaceChildren(...nodes);
    overGhostLabel.textContent = `The span that broke — ${Math.round(span)} blocks over air`;
  }

  /** Build one row per medal, lit when earned, with the number behind it. */
  function medalRows(medals) {
    return medals.map((medal) => {
      const row = element('div', 'medal');
      row.dataset.earned = medal.earned ? 'yes' : 'no';
      row.append(element('span', 'medal-mark', medal.earned ? '★' : '☆'));
      row.append(element('span', 'medal-label', medal.label));
      row.append(element('span', 'medal-note', medal.note));
      return row;
    });
  }

  /** Fill the victory card from the run module's breakdown, with grade and medals. */
  function setVictory({ breakdown, best, seconds, grade, medals = [], spanCode = '', trail = [], spark = [] }) {
    if (breakdown.proofLoads > 0) {
      winStamp.textContent = `CERTIFIED · SPAN ${breakdown.certifiedSpan} · HOLDS 4 t`;
      winStamp.hidden = false;
    } else {
      winStamp.hidden = true;
    }
    drawSpanCode(spanCode);
    drawTrail(trail);
    drawSpark(spark);
    winScoreValue.textContent = String(breakdown.total);
    winBest.textContent = `best ${best}`;
    winGradeLetter.textContent = grade?.grade ?? 'S';
    winGradeBlurb.textContent = grade?.blurb ?? '';
    winMedals.replaceChildren(...medalRows(medals));
    winStats.replaceChildren(
      statLine('Heartstones delivered', `${breakdown.heartstones} × 250 = ${breakdown.heartstonePoints}`),
      statLine('Blocks placed', `${breakdown.blocksPlaced} × 2 = ${breakdown.placedPoints}`),
      statLine('Longest bridge span', `${breakdown.longestSpan} blocks = ${breakdown.spanPoints}`),
      statLine('Proof loads certified', `${breakdown.proofLoads} × 150 = ${breakdown.proofPoints}`),
      statLine('Contracts sealed', `${breakdown.contractsDone} contract${breakdown.contractsDone === 1 ? '' : 's'} = ${breakdown.contractPoints}`),
      statLine('Run time', `${seconds}s = ${breakdown.timePoints}`),
      statLine('Hearts lost', `${breakdown.heartsLost} × 120 = -${breakdown.heartPenalty}`),
      statLine('Score', String(breakdown.total)),
    );
  }

  /** The Span Code, printed under the stamp; hidden when the run has none. */
  function drawSpanCode(code) {
    winCode.textContent = code ? `Span Code ${code}` : '';
    winCode.hidden = !code;
  }

  /** Six stills of the run, lit in order: deck, span, mule, stamp, hearts, beacon. */
  function drawTrail(trail) {
    if (trail.length === 0) {
      winTrail.hidden = true;
      return;
    }
    winTrail.hidden = false;
    winTrail.replaceChildren(
      ...trail.map((stage) => {
        const cell = element('div', 'trail-cell');
        cell.style.setProperty('--step', String(Math.round((stage.step ?? 0) * 100) / 100));
        cell.append(element('span', 'trail-label', stage.label), element('span', 'trail-detail', stage.detail));
        return cell;
      }),
    );
  }

  /** A small stability sparkline of the winning deck: green where it held, red near the brim. */
  function drawSpark(values) {
    if (values.length < 2) {
      winSpark.hidden = true;
      return;
    }
    winSpark.hidden = false;
    const width = 320;
    const height = 46;
    const points = values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * width;
        const y = height - (Math.max(0, Math.min(100, value)) / 100) * (height - 6) - 3;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    // The chart is markup the HTML parser turns into real SVG nodes; no namespace URL in our code.
    const frame = document.createElement('div');
    frame.innerHTML = `<svg viewBox="0 0 ${width} ${height}" class="spark-line">
      <line x1="0" y1="${height - 3}" x2="${width}" y2="${height - 3}" class="spark-base"></line>
      <polyline points="${points}" class="spark-poly"></polyline>
    </svg>`;
    const svg = frame.firstElementChild;
    const note = element('div', 'spark-note', `Deck stability ${Math.min(...values)}–${Math.max(...values)}%`);
    winSpark.replaceChildren(svg, note);
  }

  /** The pointer-lock fallback note: shown only when a lock attempt was refused. */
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
    onNewSeed: (handler) => {
      onNewSeed = handler;
    },
    onDaily: (handler) => {
      onDaily = handler;
    },
    setExpedition: (text) => {
      titleExpedition.textContent = text;
    },
    setBest: (best) => {
      titleBest.textContent = `Personal best ${best}`;
    },
  };
}
