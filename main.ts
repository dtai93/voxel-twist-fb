// LOADSTONE's hand-in (Node 22, standard library only).
//
// The game lives in game/: plain static files a desktop browser loads offline (index.html, its own
// ES modules, three.js r160 vendored under game/vendor/ behind one import map). This program copies
// game/ and screenshots/ from beside itself into the output directory and writes dossier.json, the
// summary the judge reads, using the vendored make.fun library.
//
// LOADSTONE is a first-person voxel expedition in a mountain valley split by a chasm, under one
// twist: nothing floats, because every block must hold its own weight. Four JPEG renders of the real
// game live in screenshots/, the first by name being the cover.
//
// The hand-in is deterministic: the same game/ and screenshots/ write the same dossier bytes, and
// stale copies in the output directory are cleared first so a second run cannot inherit old files.
// Serve locally with `node serve.ts` and open http://localhost:8080. Outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

// Check the two inputs the dossier is made of before writing anything.
if (!existsSync(join(gameDir, 'index.html'))) {
  throw new Error('LOADSTONE hand-in: game/index.html is missing; the game was not copied.');
}
if (!existsSync(shotsDir)) {
  throw new Error('LOADSTONE hand-in: screenshots/ is missing; the cover would have no image.');
}

const IMAGE_NAME = /\.(jpe?g|png)$/i;
const images = readdirSync(shotsDir).filter((name) => IMAGE_NAME.test(name)).sort();
if (images.length < 3 || images.length > 4) {
  throw new Error(`LOADSTONE hand-in: screenshots/ must hold 3 or 4 images, found ${images.length}.`);
}
for (const name of images) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes === 0) throw new Error(`LOADSTONE hand-in: screenshots/${name} is empty.`);
  if (bytes > 240 * 1024) {
    throw new Error(
      `LOADSTONE hand-in: screenshots/${name} is ${(bytes / 1024).toFixed(1)} KiB, over the 240 KiB cap.`,
    );
  }
}

mkdirSync(out, { recursive: true });
// Old copies must not survive under a new run: an extra screenshot would break the four-image cap,
// and a stale game file would make two hand-ins differ.
rmSync(join(out, 'game'), { recursive: true, force: true });
rmSync(join(out, 'screenshots'), { recursive: true, force: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): text_max_bytes shapes the dossier bytes, and the rest
// refuse an entry the scorer would refuse anyway.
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
