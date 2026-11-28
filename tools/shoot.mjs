#!/usr/bin/env node
// The screenshot harness (Node 22, standard library only): start game/ on a local port if it is not
// already up, launch desktop Chrome headless with SwiftShader, drive the page over the Chrome
// DevTools Protocol using Node's global WebSocket, wait for the game to set window.__shotReady, and
// capture a 1280x800 JPEG. Quality steps down until the file fits the entry's 240 KB cap.
//
//   node tools/shoot.mjs                              capture title, lens, collapse and victory
//   node tools/shoot.mjs lens                         capture just one scene
//   node tools/shoot.mjs title play victory --seed 7  choose the seed and scene list
//
// Files are numbered in the order given (1-title.jpg, 2-play.jpg, ...) so the first is the cover.
//
// The Chrome binary is found at the usual Windows path, with CHROME_PATH to override it.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DevToolsPage, findChrome, findPageTarget, killChrome, launchChrome, sleep } from './cdp.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = join(ROOT, 'screenshots');
const MAX_BYTES = 240 * 1024;
const WIDTH = 1280;
const HEIGHT = 800;
const QUALITY_LADDER = [90, 84, 78, 72, 66, 60, 54, 48, 42];
/** Fixed cover-first names, so a single scene can be re-shot without renumbering the entry. */
const SCREEN_NUMBERS = { title: 1, lens: 2, collapse: 3, victory: 4 };

function parseArgs(argv) {
  const names = [];
  let seed = 7;
  let baseUrl = 'http://localhost:8080';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--seed') seed = Number.parseInt(argv[++i], 10);
    else if (arg === '--url') baseUrl = argv[++i];
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else names.push(arg);
  }
  return { names: names.length > 0 ? names : ['title', 'lens', 'collapse', 'victory'], seed, baseUrl };
}

async function urlIsUp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

/** Start serve.ts unless something already answers on the base URL. */
async function ensureServer(baseUrl) {
  if (await urlIsUp(baseUrl)) return { child: null };
  const port = Number.parseInt(new URL(baseUrl).port || '8080', 10);
  const child = spawn(process.execPath, [join(ROOT, 'serve.ts'), '--port', String(port)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => process.stderr.write(`[serve] ${chunk}`));
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await urlIsUp(baseUrl)) return { child };
    await sleep(200);
  }
  throw new Error(`serve.ts did not answer on ${baseUrl}`);
}

/** Read the pixel size of a JPEG from its start-of-frame marker. */
function jpegSize(buffer) {
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) throw new Error('capture is not a JPEG');
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  throw new Error('JPEG has no frame header');
}

async function waitForShotReady(page) {
  const started = Date.now();
  let lastState = '';
  while (Date.now() - started < 180_000) {
    const state = JSON.parse(await page.evaluate(`JSON.stringify({
      ready: Boolean(window.__shotReady),
      phase: window.__loadstone ? window.__loadstone.phase : null,
      staged: window.__loadstone && window.__loadstone.staged ? window.__loadstone.staged.name : null,
      error: (function () { var box = document.getElementById('boot-error'); return box && !box.hidden ? box.textContent : null; })()
    })`));
    if (state.error) throw new Error(`page reported: ${state.error}`);
    if (state.ready) return state;
    const summary = `ready=${state.ready} phase=${state.phase} staged=${state.staged}`;
    if (summary !== lastState) {
      process.stdout.write(`  waiting: ${summary}\n`);
      lastState = summary;
    }
    await sleep(300);
  }
  throw new Error('window.__shotReady never became true');
}

async function captureShot(page, url, filePath) {
  const loaded = new Promise((done) => page.on('Page.loadEventFired', done));
  await page.send('Page.navigate', { url });
  await Promise.race([loaded, sleep(30_000)]);
  const state = await waitForShotReady(page);
  process.stdout.write(`  staged ${state.staged ?? '(none)'}\n`);

  for (const quality of QUALITY_LADDER) {
    const { data } = await page.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality,
      fromSurface: true,
      captureBeyondViewport: false,
    });
    const buffer = Buffer.from(data, 'base64');
    if (buffer.length > MAX_BYTES) {
      process.stdout.write(`  quality ${quality}: ${(buffer.length / 1024).toFixed(1)} KiB, stepping down\n`);
      continue;
    }
    const size = jpegSize(buffer);
    if (size.width !== WIDTH || size.height !== HEIGHT) {
      throw new Error(`capture is ${size.width}x${size.height}, expected ${WIDTH}x${HEIGHT}`);
    }
    writeFileSync(filePath, buffer);
    process.stdout.write(`  wrote ${filePath} (${(buffer.length / 1024).toFixed(1)} KiB, quality ${quality}, ${size.width}x${size.height})\n`);
    return { bytes: buffer.length, quality, ...size };
  }
  throw new Error(`could not get ${filePath} under ${MAX_BYTES} bytes`);
}

async function main() {
  const { names, seed, baseUrl } = parseArgs(process.argv.slice(2));
  mkdirSync(OUT_DIR, { recursive: true });
  const chromePath = findChrome();
  process.stdout.write(`chrome: ${chromePath}\n`);

  const server = await ensureServer(baseUrl);
  const chrome = await launchChrome(chromePath, { width: WIDTH, height: HEIGHT });
  let page = null;
  try {
    const target = await findPageTarget(chrome.debugPort);
    page = await DevToolsPage.connect(target.webSocketDebuggerUrl);
    page.on('Runtime.exceptionThrown', (params) => {
      const detail = params.exceptionDetails;
      process.stderr.write(`[page error] ${detail.text}: ${detail.exception?.description ?? ''}\n`);
    });
    page.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') process.stderr.write(`[console] ${params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')}\n`);
    });
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: WIDTH,
      screenHeight: HEIGHT,
    });

    const results = [];
    for (const [order, name] of names.entries()) {
      const url = `${baseUrl}/?shot=${encodeURIComponent(name)}&seed=${seed}`;
      const number = SCREEN_NUMBERS[name] ?? order + 1;
      const fileName = `${number}-${name}.jpg`;
      process.stdout.write(`shot ${name}: ${url}\n`);
      results.push({ name, fileName, ...(await captureShot(page, url, join(OUT_DIR, fileName))) });
    }
    process.stdout.write(`\ncaptured ${results.length} shot(s):\n`);
    for (const result of results) {
      process.stdout.write(`  ${result.fileName} ${result.width}x${result.height} ${(result.bytes / 1024).toFixed(1)} KiB\n`);
    }
  } finally {
    page?.close();
    killChrome(chrome.child);
    if (server.child) server.child.kill();
  }
}

main().catch((error) => {
  process.stderr.write(`shoot failed: ${error.stack ?? error.message}\n`);
  process.exitCode = 1;
});
