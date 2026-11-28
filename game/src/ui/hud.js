// The screen furniture, drawn with plain DOM over the canvas: crosshair with a mining meter, the
// six-slot hotbar, the top-left name and twist line, the title screen and the pause note. No
// three.js here: the HUD only reads block definitions so its swatches match the world.

import { BLOCK_KINDS, PLACEABLE_KINDS } from '../sim/blocks.js';

/** The rule every player-facing screen repeats, in one sentence. */
export const TWIST_SENTENCE = 'Nothing floats: every block must hold its own weight.';

const KEY_HINTS = [
  ['W A S D', 'walk'],
  ['Shift', 'sprint'],
  ['Space', 'jump'],
  ['Mouse', 'look'],
  ['Left click', 'mine'],
  ['Right click', 'place'],
  ['1 – 6', 'pick a block'],
  ['R', 'return to spawn'],
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * Build the HUD inside `root` and return the setters the game loop uses. Every mode (title, playing,
 * paused) is a data attribute on the root, so the CSS in index.html decides what shows.
 */
export function createHud(root) {
  root.className = 'hud';
  root.dataset.mode = 'title';
  root.replaceChildren();

  const brand = element('div', 'hud-brand', 'LOADSTONE');
  const twist = element('div', 'hud-twist', TWIST_SENTENCE);

  const crosshair = element('div', 'crosshair');
  crosshair.appendChild(element('div', 'crosshair-dot'));

  const mining = element('div', 'mining-meter');
  const miningFill = element('span');
  mining.appendChild(miningFill);

  const hotbar = element('div', 'hotbar');
  hotbar.setAttribute('role', 'toolbar');
  hotbar.setAttribute('aria-label', 'Block palette');
  const slotButtons = PLACEABLE_KINDS.map((id, index) => {
    const kind = BLOCK_KINDS[id];
    const button = element('button', 'slot');
    button.type = 'button';
    button.dataset.slot = String(index);
    button.setAttribute('aria-label', `${kind.name}, key ${index + 1}`);
    const swatch = element('span', 'slot-swatch');
    swatch.style.background = kind.color;
    const name = element('span', 'slot-name', kind.name);
    const key = element('span', 'slot-key', String(index + 1));
    button.append(key, swatch, name);
    hotbar.appendChild(button);
    return button;
  });

  const hint = element('div', 'hint', 'Click to look around · WASD walk · Space jump · Left click mine · Right click place · R return');

  const titleScreen = element('div', 'title-screen');
  const titleCard = element('div', 'title-card');
  const kicker = element('div', 'title-kicker', 'A voxel sandbox in three dimensions');
  const name = element('h1', 'title-name', 'LOADSTONE');
  const rule = element('div', 'title-rule');
  const titleTwist = element('p', 'title-twist', TWIST_SENTENCE);
  const play = element('div', 'title-play', 'Click to play');
  const keys = element('div', 'title-keys');
  for (const [key, action] of KEY_HINTS) {
    const line = element('div');
    line.append(element('b', null, key), document.createTextNode(` ${action}`));
    keys.appendChild(line);
  }
  titleCard.append(kicker, name, rule, titleTwist, play, keys);
  titleScreen.appendChild(titleCard);

  const pauseNote = element('div', 'pause-note');
  pauseNote.hidden = true;
  const pauseCard = element('div', 'pause-card');
  const pauseTitle = element('h2', null, 'Paused');
  const pauseLine = element('p');
  pauseLine.append(document.createTextNode('Click to keep building. '), element('em', null, TWIST_SENTENCE));
  pauseCard.append(pauseTitle, pauseLine);
  pauseNote.appendChild(pauseCard);

  root.append(brand, twist, crosshair, mining, hint, hotbar, titleScreen, pauseNote);

  let slot = 0;
  function setSlot(index) {
    slot = index;
    slotButtons.forEach((button, i) => button.setAttribute('aria-selected', i === index ? 'true' : 'false'));
  }

  function setMode(mode) {
    root.dataset.mode = mode;
    titleScreen.hidden = mode !== 'title';
    pauseNote.hidden = mode !== 'paused';
    mining.style.display = mode === 'playing' ? 'block' : 'none';
    hint.textContent =
      mode === 'playing'
        ? 'Left click mine · Right click place · 1 – 6 pick · R return to spawn'
        : 'Click to look around · WASD walk · Space jump · Left click mine · Right click place · R return';
  }

  function setMiningProgress(progress) {
    miningFill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  }

  let playHandler = null;
  let pauseHandler = null;
  let slotHandler = null;

  titleScreen.addEventListener('click', () => playHandler?.());
  pauseNote.addEventListener('click', () => pauseHandler?.());
  slotButtons.forEach((button, index) => {
    button.addEventListener('click', () => slotHandler?.(index));
  });

  setSlot(0);
  setMode('title');

  return {
    root,
    setMode,
    setSlot,
    setMiningProgress,
    onPlay: (handler) => {
      playHandler = handler;
    },
    onPauseResume: (handler) => {
      pauseHandler = handler;
    },
    onSlotClick: (handler) => {
      slotHandler = handler;
    },
    get slot() {
      return slot;
    },
  };
}
