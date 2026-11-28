// LOADSTONE's hand-in (Node 22, standard library only). The game is this directory's game/ folder:
// plain static files a desktop browser loads offline (index.html, its own ES modules, and three.js
// r160 vendored under game/vendor/, with one import map), and this program hands it in. It copies
// game/ and screenshots/ from beside this file to /output and writes /output/dossier.json, the
// summary the judge reads, with the vendored make.fun library. LOADSTONE is a first-person voxel
// expedition in a mountain valley split by a wide chasm, under one twist: nothing floats, because
// every block must hold its own weight. Three or four JPEG renders of the real game live in
// screenshots/ (the first by name is the cover). The output is deterministic: the same game/ and
// screenshots/ always write the same dossier bytes, and stale copies in the output directory are
// removed before each run so a second hand-in cannot inherit old files.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

// The two inputs the dossier is made of, checked before anything is written.
if (!existsSync(join(gameDir, 'index.html'))) {
  throw new Error('LOADSTONE hand-in: game/index.html is missing; the game was not copied.');
}
if (!existsSync(shotsDir)) {
  throw new Error('LOADSTONE hand-in: screenshots/ is missing; the cover would have no image.');
}
const IMAGE = /\.(jpe?g|png)$/i;
const images = readdirSync(shotsDir).filter((name) => IMAGE.test(name)).sort();
if (images.length < 3 || images.length > 4) {
  throw new Error(`LOADSTONE hand-in: screenshots/ must hold 3 or 4 images, found ${images.length}.`);
}
for (const name of images) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes === 0) throw new Error(`LOADSTONE hand-in: screenshots/${name} is empty.`);
  if (bytes > 240 * 1024) {
    throw new Error(`LOADSTONE hand-in: screenshots/${name} is ${(bytes / 1024).toFixed(1)} KiB, over the 240 KiB cap.`);
  }
}

mkdirSync(out, { recursive: true });
// A previous run's copies must not survive under a new run: extra screenshots would break the
// dossier's four-image cap, and stale game files would make the two outputs differ.
rmSync(join(out, 'game'), { recursive: true, force: true });
rmSync(join(out, 'screenshots'), { recursive: true, force: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
