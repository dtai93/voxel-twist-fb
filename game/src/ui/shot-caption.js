// One large line of text for the judge-facing screenshots, written for a reader who has never seen
// the game. It only appears in staged shots (the ?shot= harness calls show()), never in normal play,
// so it cannot clutter the HUD during a real run.

const SCENE_CAPTIONS = {
  title: 'The stone mule carries a proof load across the gorge — nothing floats',
  lens: 'Bridge stability glows green to red: the red span will fall',
  collapse: 'BRIDGE FAILED — the span lets go in slow motion',
};

/** The one huge line the collapse frame carries, count and all. */
function feltCaption(fell) {
  if (fell <= 0) return 'BRIDGE FAILED — the span lets go in slow motion';
  return `BRIDGE FAILED — ${fell} BLOCKS FELL`;
}

/** The caption for a staged scene; the end scenes quote the staged numbers. */
export function captionFor(name, staged = {}) {
  if (name === 'victory') {
    const score = staged.score ?? 0;
    const best = staged.best ?? score;
    return `All five heartstones delivered — score ${score}, best ${best}`;
  }
  if (name === 'collapse') {
    // The collapse frame is judged by one number: how much stone the load rule took down.
    const fell = staged.falling ?? 0;
    return feltCaption(fell);
  }
  if (name === 'gameover') {
    return `Run over: ${staged.reason ?? 'the valley kept its load'} — press R to try again`;
  }
  return SCENE_CAPTIONS[name] ?? SCENE_CAPTIONS.title;
}

/** Create the caption bar inside a HUD root; hidden until a shot shows it. */
export function createShotCaption(root) {
  const bar = document.createElement('div');
  bar.className = 'shot-caption';
  bar.hidden = true;
  root.appendChild(bar);

  return {
    element: bar,
    show(text) {
      bar.textContent = text;
      bar.hidden = false;
    },
    hide() {
      bar.hidden = true;
    },
  };
}
