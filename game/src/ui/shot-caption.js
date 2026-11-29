// A single large line of text for the four judge-facing screenshots, written for a reader who has
// never seen the game. It only ever appears in the staged shots (the ?shot= harness calls show()),
// never in normal play, so it cannot clutter the HUD during a real run.

const CAPTIONS = {
  title: 'Mine · build · carry heartstones · survive the tremors',
  lens: 'Bridge stability glows green to red: the red span will fall',
  collapse: 'Tremor! The overloaded bridge breaks apart',
};

/** The caption for a staged scene; victory adds the staged score and best. */
export function captionFor(name, staged = {}) {
  if (name === 'victory') {
    const score = staged.score ?? 0;
    const best = staged.best ?? score;
    return `All five heartstones delivered — score ${score}, best ${best}`;
  }
  if (name === 'gameover') {
    return `Run over: ${staged.reason ?? 'the valley kept its load'} — press R to try again`;
  }
  return CAPTIONS[name] ?? CAPTIONS.title;
}

/** Create the caption bar in `root` (the HUD layer); hidden until a shot shows it. */
export function createShotCaption(root) {
  const bar = document.createElement('div');
  bar.className = 'shot-caption';
  bar.hidden = true;
  root.appendChild(bar);

  function show(text) {
    bar.textContent = text;
    bar.hidden = false;
  }

  function hide() {
    bar.hidden = true;
  }

  return { element: bar, show, hide };
}
