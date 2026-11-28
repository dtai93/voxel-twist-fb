// The in-game screen furniture, drawn with plain DOM over the canvas: crosshair and mining meter,
// the five-slot hotbar with finite counts, the objective card, the compass, the tremor banner, the
// hearts and score, the load readout and the lens legend, the interaction prompt, a short tips line
// that fades after the first minute, and the damage flash. No three.js: the HUD only reads block
// definitions so its swatches match the world. The four full screens live in ui/screens.js.

import { PLACEABLE_KINDS, blockKind } from '../sim/blocks.js';
import { MAX_HEARTS } from '../sim/run.js';
import { stabilityLabel, stabilityVerdict } from '../sim/stability.js';
import { createCompass } from './compass.js';

/** The rule every player-facing screen repeats, in one sentence. */
export const TWIST_SENTENCE = 'Nothing floats: every block must hold its own weight.';

const TIPS = 'WASD walk · Space jump · Left click mine · Right click place · E interact · R restart';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Build the HUD inside `root` and return the setters the game loop uses. */
export function createHud(root) {
  root.className = 'hud';
  root.dataset.mode = 'title';
  root.replaceChildren();

  const brand = element('div', 'hud-brand', 'LOADSTONE');
  const twist = element('div', 'hud-twist', TWIST_SENTENCE);

  const objective = element('div', 'objective');
  objective.append(element('div', 'objective-label', 'Objective'));
  const objectiveText = element('div', 'objective-text', 'Find the five heartstones.');
  objective.appendChild(objectiveText);

  const compass = createCompass(root);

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

  const hearts = element('div', 'hearts');
  const heartPips = Array.from({ length: MAX_HEARTS }, () => {
    const pip = element('span', 'heart', '♥');
    hearts.appendChild(pip);
    return pip;
  });
  hearts.setAttribute('aria-label', 'hearts');

  const score = element('div', 'score');
  score.append(element('span', 'score-label', 'Score'), element('span', 'score-value', '0'));
  const scoreValue = score.querySelector('.score-value');

  const finds = element('div', 'finds');
  finds.append(element('span', 'finds-icon', '◆'), element('span', 'finds-value', '0 / 5'));
  const findsValue = finds.querySelector('.finds-value');

  const statRow = element('div', 'stat-row');
  statRow.append(hearts, score, finds);

  const prompt = element('div', 'prompt');
  prompt.hidden = true;

  const toast = element('div', 'toast');
  toast.hidden = true;

  const tips = element('div', 'tips', TIPS);

  const damageFlash = element('div', 'damage-flash');

  const hotbar = element('div', 'hotbar');
  hotbar.setAttribute('role', 'toolbar');
  hotbar.setAttribute('aria-label', 'Block palette');
  const slots = PLACEABLE_KINDS.map((id, index) => {
    const kind = blockKind(id);
    const button = element('button', 'slot');
    button.type = 'button';
    button.dataset.slot = String(index);
    button.setAttribute('aria-label', `${kind.name}, key ${index + 1}`);
    const swatch = element('span', 'slot-swatch');
    swatch.style.background = kind.color;
    const count = element('span', 'slot-count', '0');
    const name = element('span', 'slot-name', kind.name);
    const key = element('span', 'slot-key', String(index + 1));
    button.append(key, swatch, count, name);
    hotbar.appendChild(button);
    return { button, count, name };
  });

  const hint = element('div', 'hint', 'Left click mine · Right click place · E interact · 1 – 5 pick · T load lens · Q peek · R restart');

  root.append(
    brand,
    twist,
    objective,
    crosshair,
    mining,
    stability,
    legend,
    tremorBanner,
    statRow,
    prompt,
    toast,
    tips,
    damageFlash,
    hint,
    hotbar,
  );

  let slot = 0;
  function setSlot(index) {
    slot = index;
    slots.forEach((row, i) => row.button.setAttribute('aria-selected', i === index ? 'true' : 'false'));
  }

  function setMode(mode) {
    root.dataset.mode = mode;
    const playing = mode === 'playing' || mode === 'shot';
    objective.style.display = playing || mode === 'paused' ? 'block' : 'none';
    crosshair.style.display = playing ? 'block' : 'none';
    mining.style.display = playing ? 'block' : 'none';
    stability.style.display = playing ? 'block' : 'none';
    tremorBanner.style.display = playing ? 'block' : 'none';
    statRow.style.display = playing ? 'flex' : 'none';
    hotbar.style.display = playing ? 'flex' : 'none';
    hint.style.display = playing ? 'block' : 'none';
    tips.style.display = playing ? 'block' : 'none';
    compass.root.style.display = playing ? 'flex' : 'none';
    damageFlash.style.display = playing ? 'block' : 'none';
  }

  function setObjective(text) {
    objectiveText.textContent = text;
  }

  function setScore(value) {
    scoreValue.textContent = String(Math.round(value));
  }

  function setHearts(value) {
    heartPips.forEach((pip, index) => {
      pip.dataset.full = index < value ? 'yes' : 'no';
    });
  }

  /** Finds: delivered out of five, and how many are being carried right now. */
  function setFinds(delivered, carried = 0, total = 5) {
    const carry = carried > 0 ? ` · carrying ${carried}` : '';
    findsValue.textContent = `${delivered} / ${total}${carry}`;
    finds.dataset.carrying = carried > 0 ? 'yes' : 'no';
  }

  /** The five hotbar rows: name, count, and whether the pack can afford one. */
  function setInventory(rows) {
    rows.forEach((row, index) => {
      const entry = slots[index];
      if (!entry) return;
      entry.count.textContent = String(row.count);
      entry.button.dataset.empty = row.count > 0 ? 'no' : 'yes';
      entry.button.setAttribute('aria-label', `${row.name}, key ${index + 1}, ${row.count} left`);
    });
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

  /** A red pulse over the screen when debris connects or a fall bites. */
  function flashDamage() {
    damageFlash.classList.remove('is-hit');
    damageFlash.style.opacity = '';
    // Force a reflow so the animation restarts on a second hit.
    void damageFlash.offsetWidth;
    damageFlash.classList.add('is-hit');
  }

  /** Hold the damage vignette at a fixed strength so a staged scene can catch the wound. */
  function setDamageVignette(strength = 0) {
    const held = Math.max(0, Math.min(1, strength));
    damageFlash.classList.remove('is-hit');
    damageFlash.style.opacity = held > 0 ? String(held) : '';
  }

  /** A one-line interaction prompt above the hotbar: "E — take the heartstone". */
  function setPrompt(text) {
    if (!text) {
      prompt.hidden = true;
      return;
    }
    prompt.textContent = text;
    prompt.hidden = false;
  }

  /** A short-lived message near the centre, for pickups, deliveries and the forge. */
  let toastTimer = null;
  function showToast(text, tone = 'info') {
    toast.textContent = text;
    toast.dataset.tone = tone;
    toast.hidden = false;
    toast.classList.remove('is-fresh');
    void toast.offsetWidth;
    toast.classList.add('is-fresh');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2600);
  }

  /** The controls tip line fades out after the first minute of a run. */
  function setTipsVisible(visible) {
    tips.dataset.visible = visible ? 'yes' : 'no';
  }

  /** Show or hide the lens legend and the lens-only chrome. */
  function setLensActive(active) {
    root.dataset.lens = active ? 'on' : 'off';
  }

  let slotHandler = null;

  slots.forEach((row, index) => {
    row.button.addEventListener('click', () => slotHandler?.(index));
  });

  setSlot(0);
  setHearts(MAX_HEARTS);
  setFinds(0, 0);
  setMode('title');

  return {
    root,
    compass,
    setMode,
    setSlot,
    setObjective,
    setScore,
    setHearts,
    setFinds,
    setInventory,
    setMiningProgress,
    setStability,
    setTremor,
    flashDamage,
    setDamageVignette,
    setPrompt,
    showToast,
    setTipsVisible,
    setLensActive,
    onSlotClick: (handler) => {
      slotHandler = handler;
    },
    get slot() {
      return slot;
    },
  };
}
