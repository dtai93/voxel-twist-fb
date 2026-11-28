// The screen furniture, drawn with plain DOM over the canvas: crosshair with a mining meter, the
// six-slot hotbar, the top-left name and twist line, the title screen and the pause note. No
// three.js here: the HUD only reads block definitions so its swatches match the world.

import { BLOCK_KINDS, PLACEABLE_KINDS } from '../sim/blocks.js';
import { stabilityLabel, stabilityVerdict } from '../sim/stability.js';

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
  ['T', 'load lens'],
  ['Q', 'peek at load'],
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

  // The aimed block's load: a bar and a plain sentence, the twist's answer to a reticle.
  const stability = element('div', 'stability-readout');
  const stabilityBar = element('div', 'stability-bar');
  const stabilityFill = element('span');
  stabilityBar.appendChild(stabilityFill);
  const stabilityText = element('div', 'stability-text', 'Stability —');
  stability.append(stabilityBar, stabilityText);

  // The lens legend: three dots, one sentence, only while the lens is on.
  const legend = element('div', 'lens-legend');
  for (const [tone, caption] of [['safe', 'held'], ['watch', 'working'], ['falls', 'will fall']]) {
    const item = element('span', 'legend-item');
    const dot = element('span', `legend-dot legend-dot-${tone}`);
    item.append(dot, document.createTextNode(caption));
    legend.appendChild(item);
  }

  const tremorBanner = element('div', 'tremor-banner');
  tremorBanner.dataset.tone = 'calm';

  const health = element('div', 'health');
  const healthLabel = element('span', 'health-label', 'Body');
  const healthBar = element('div', 'health-bar');
  const healthFill = element('span');
  healthBar.appendChild(healthFill);
  health.append(healthLabel, healthBar);

  const damageFlash = element('div', 'damage-flash');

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

  const hint = element('div', 'hint', 'Click to look around · WASD walk · Space jump · Left click mine · Right click place · T load lens · R return');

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

  root.append(brand, twist, crosshair, mining, stability, legend, tremorBanner, health, damageFlash, hint, hotbar, titleScreen, pauseNote);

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
    stability.style.display = mode === 'playing' ? 'block' : 'none';
    health.style.display = mode === 'playing' ? 'flex' : 'none';
    tremorBanner.style.display = mode === 'playing' ? 'block' : 'none';
    hint.textContent =
      mode === 'playing'
        ? 'Left click mine · Right click place · 1 – 6 pick · T load lens · Q peek · R return'
        : 'Click to look around · WASD walk · Space jump · Left click mine · Right click place · R return';
  }

  function setMiningProgress(progress) {
    const clamped = Math.max(0, Math.min(1, progress));
    miningFill.style.width = `${Math.round(clamped * 100)}%`;
    // An empty meter is just a stray line under the crosshair; only show it while digging.
    mining.style.opacity = clamped > 0 ? '1' : '0';
  }

  /** Show the aimed block's stability, or hide the readout when nothing is under the crosshair. */
  function setStability(value) {
    if (value == null) {
      stability.style.opacity = '0';
      return;
    }
    stability.style.opacity = '1';
    const verdict = stabilityVerdict(value);
    stability.dataset.verdict = verdict;
    stabilityFill.style.width = `${Math.max(0, Math.min(100, Math.round(value)))}%`;
    stabilityText.textContent = stabilityLabel(value);
  }

  /** The tremor banner: countdown before, "hold on" during. */
  function setTremor({ text, tone }) {
    tremorBanner.textContent = text;
    tremorBanner.dataset.tone = tone;
  }

  /** Body integrity, 0..100. */
  function setHealth(value) {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    healthFill.style.width = `${clamped}%`;
    health.dataset.tone = clamped <= 30 ? 'low' : 'ok';
  }

  /** A red pulse over the screen when debris connects. */
  function flashDamage() {
    damageFlash.classList.remove('is-hit');
    // Force a reflow so the animation restarts on a second hit.
    void damageFlash.offsetWidth;
    damageFlash.classList.add('is-hit');
  }

  /** Show or hide the lens legend and the lens-only chrome. */
  function setLensActive(active) {
    root.dataset.lens = active ? 'on' : 'off';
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
    setStability,
    setTremor,
    setHealth,
    flashDamage,
    setLensActive,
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
