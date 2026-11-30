// LOADSTONE's hand-in: Node 22, standard library only, no build step anywhere.
//
// game/ holds the game as static files a desktop browser loads offline: index.html, its own ES
// modules, and three.js r160 vendored under game/vendor/ behind a single import map. Beside this file
// sit the screenshots the judge looks at. This program clears any earlier output, copies game/ and
// screenshots/ into the output directory, and writes dossier.json with the vendored make.fun
// library, which is the only thing the scorer actually reads.
//
// Two runs over the same inputs must produce the same bytes, so the output directory is emptied of
// its game/ and screenshots/ copies first: a leftover screenshot would break the four-image cap and a
// leftover module would make two hand-ins differ.
//
// To play it locally, `node serve.ts` and open http://localhost:8080. Outside the grader's container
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

// Check both inputs before writing anything: a hand-in without a game or a cover is worse than a
// loud failure here.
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
