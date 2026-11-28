#!/usr/bin/env node
// An in-browser smoke test (Node 22, standard library only): load the real game page in headless
// Chrome, wait for the world, then drive it through the same paths a player does — keyboard events
// for walking, the controls' mouse state for mine and place, hotbar digit keys — and check that the
// world changed, the player collides, and chunk meshes were rebuilt. Run `node tools/smoke.mjs`.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DevToolsPage, findChrome, findPageTarget, killChrome, launchChrome, sleep } from './cdp.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE_URL = 'http://localhost:8080';

let failures = 0;

function check(name, condition, detail = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) failures += 1;
}

async function urlIsUp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await urlIsUp(BASE_URL)) return null;
  const child = spawn(process.execPath, [resolve(ROOT, 'serve.ts')], { cwd: ROOT, stdio: 'ignore' });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await urlIsUp(BASE_URL)) return child;
    await sleep(200);
  }
  throw new Error('serve.ts did not start');
}

/** Wait until the page has booted the world (or give up). */
async function waitForWorld(page) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const ready = await page.evaluate('Boolean(window.__loadstone && window.__loadstone.world)').catch(() => false);
    if (ready) return true;
    await sleep(200);
  }
  return false;
}

async function main() {
  const server = await ensureServer();
  const chrome = await launchChrome(findChrome(), { width: 800, height: 500 });
  let page = null;
  const pageErrors = [];
  try {
    const target = await findPageTarget(chrome.debugPort);
    page = await DevToolsPage.connect(target.webSocketDebuggerUrl);
    page.on('Runtime.exceptionThrown', (params) => pageErrors.push(params.exceptionDetails.text));
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 500, deviceScaleFactor: 1, mobile: false });

    await page.send('Page.navigate', { url: `${BASE_URL}/?seed=7` });
    const worldReady = await waitForWorld(page);
    check('world boots', worldReady);
    if (!worldReady) return;

    const info = await page.evaluate('JSON.stringify({ spawn: window.__loadstone.info.spawn, phase: window.__loadstone.phase })');
    console.log(`      ${info}`);
    check('starts on the title screen', (await page.evaluate('window.__loadstone.phase')) === 'title');
    check('no page exceptions on boot', pageErrors.length === 0, pageErrors.join(' | '));

    const looseness = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      let unsupported = 0;
      let solid = 0;
      for (let i = 0; i < g.world.data.length; i += 1) {
        if (g.world.data[i] === 0) continue;
        solid += 1;
        if (g.field.values[i] < 1) unsupported += 1;
      }
      return JSON.stringify({ unsupported, solid, pruned: g.prunedLooseBlocks });
    })()`));
    check('nothing floats at boot', looseness.unsupported === 0, `${looseness.solid} solid blocks, ${looseness.pruned} pruned loose stones`);

    // Enter play: the title click handler is the real entry point. Pointer lock may not be granted
    // headlessly, so if that leaves the game paused, click the pause note to resume.
    await page.evaluate('document.querySelector(".title-screen").click(), true');
    await page.evaluate('window.__loadstone.controls.requestLock(), true');
    await sleep(600);
    let phase = await page.evaluate('window.__loadstone.phase');
    if (phase === 'paused') {
      await page.evaluate('document.querySelector(".pause-note").click(), true');
      await sleep(400);
      phase = await page.evaluate('window.__loadstone.phase');
    }
    check('title click starts the game', phase === 'playing', `phase ${phase}`);

    // Walking: a real keydown reaches the window listeners and the fixed-step loop moves the body.
    const before = JSON.parse(await page.evaluate('JSON.stringify({ x: window.__loadstone.player.x, z: window.__loadstone.player.z })'));
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true })), true`);
    await sleep(1200);
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', bubbles: true })), true`);
    const after = JSON.parse(await page.evaluate('JSON.stringify({ x: window.__loadstone.player.x, z: window.__loadstone.player.z })'));
    const walked = Math.hypot(after.x - before.x, after.z - before.z);
    check('W walks the player', walked > 0.4, `moved ${walked.toFixed(2)} blocks`);

    // Mining: stand on the spawn column, look straight down, hold mine. The grass there is 0.35 s.
    const groundY = await page.evaluate('window.__loadstone.world.topSolidY(Math.floor(window.__loadstone.info.spawn.x), Math.floor(window.__loadstone.info.spawn.z))');
    await page.evaluate(`(() => {
      const g = window.__loadstone;
      g.player.x = g.info.spawn.x;
      g.player.z = g.info.spawn.z;
      g.player.y = g.info.spawn.y;
      g.player.vx = g.player.vy = g.player.vz = 0;
      g.player.yaw = 0;
      g.player.pitch = -1.5;
      g.controls.mouse.mine = true;
      return true;
    })()`);
    await sleep(1800);
    await page.evaluate('window.__loadstone.controls.mouse.mine = false, true');
    const mined = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      return JSON.stringify({
        block: g.world.get(Math.floor(g.info.spawn.x), ${groundY}, Math.floor(g.info.spawn.z)),
        y: g.player.y,
        rebuilds: g.chunks.stats.rebuilds,
        meshes: g.chunks.chunks.size,
      });
    })()`));
    check('mining removes the block underfoot', mined.block === 0, `block id ${mined.block} at y=${groundY}`);
    check('the player drops into the hole', mined.y < groundY + 1, `feet y ${mined.y.toFixed(2)}`);
    check('edits rebuild only chunk meshes', mined.rebuilds > 144, `${mined.rebuilds} chunk rebuilds, ${mined.meshes} chunks meshed`);

    // Placing: pick stone with a digit key, stand up and look a little ahead, then press place. The
    // target is a face ahead of the body, so the new block may not overlap it.
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true })), true`);
    await sleep(200);
    check('digit 1 selects the first hotbar block', (await page.evaluate('window.__loadstone.player.selectedSlot')) === 0);
    const solidsBefore = await page.evaluate('window.__loadstone.world.data.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0)');
    await page.evaluate(`(() => {
      const g = window.__loadstone;
      g.player.x = g.info.spawn.x;
      g.player.z = g.info.spawn.z;
      g.player.y = ${groundY} + 1;
      g.player.vx = g.player.vy = g.player.vz = 0;
      g.player.yaw = 0;
      g.player.pitch = -1.05;
      g.controls.mouse.place = true;
      return true;
    })()`);
    await sleep(1000);
    await page.evaluate('window.__loadstone.controls.mouse.place = false, true');
    const solidsAfter = await page.evaluate('window.__loadstone.world.data.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0)');
    check('placing adds a block to the world', solidsAfter === solidsBefore + 1, `${solidsBefore} -> ${solidsAfter} solid blocks`);

    // The lens is a held key and a toggle; the legend only shows while it is on.
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', bubbles: true })), true`);
    await sleep(500);
    const lensOn = JSON.parse(await page.evaluate('JSON.stringify({ on: window.__loadstone.lens.isEnabled(), faces: window.__loadstone.lens.faceCount, legend: document.getElementById("hud").dataset.lens })'));
    check('T turns the load lens on', lensOn.on === true && lensOn.legend === 'on', `${lensOn.faces} tinted faces`);
    const lensFrameMs = await page.evaluate(`(() => {
      const g = window.__loadstone;
      g.lens.invalidateAll();
      const started = performance.now();
      g.lens.update(1 / 60, g.camera);
      return performance.now() - started;
    })()`);
    check('lens work is budgeted per frame', lensFrameMs < 20, `${lensFrameMs.toFixed(1)} ms of tint work in one frame`);
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', bubbles: true })), true`);
    await sleep(300);
    check('T again turns the lens off', (await page.evaluate('window.__loadstone.lens.isEnabled()')) === false);

    // A block placed into mid-air has no support: the collapse system must take it down.
    await page.evaluate(`(() => {
      const g = window.__loadstone;
      const x = Math.floor(g.info.spawn.x) + 3;
      const z = Math.floor(g.info.spawn.z) + 3;
      const y = g.world.topSolidY(x, z) + 4;
      g.world.set(x, y, z, 5);
      g.collapse.notifyEdit(x, y, z);
      window.__testCell = { x, y, z };
      return true;
    })()`);
    await sleep(1200);
    const floatingGone = await page.evaluate('window.__loadstone.world.get(window.__testCell.x, window.__testCell.y, window.__testCell.z) === 0');
    check('a block with nothing under it falls', floatingGone === true);

    // A tremor announces itself on the HUD and multiplies the decay the rule uses.
    await page.evaluate('window.__loadstone.tremors.force(), true');
    await sleep(400);
    const tremor = JSON.parse(await page.evaluate('JSON.stringify({ banner: document.querySelector(".tremor-banner").dataset.tone, active: window.__loadstone.tremors.active, scale: window.__loadstone.field.scale })'));
    check('a tremor raises the banner and the decay scale', tremor.banner === 'active' && tremor.active && tremor.scale > 1, `scale ${tremor.scale}`);
    await page.evaluate('window.__loadstone.tremors.calm(), true');
    await sleep(400);

    // Collision: drop the player onto a fresh column and confirm the body settles on top of it.
    const drop = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      const x = Math.floor(g.info.spawn.x) + 6, z = Math.floor(g.info.spawn.z) + 6;
      const top = g.world.topSolidY(x, z);
      g.player.x = x + 0.5;
      g.player.z = z + 0.5;
      g.player.y = top + 7;
      g.player.vx = g.player.vy = g.player.vz = 0;
      return JSON.stringify({ top });
    })()`));
    await sleep(1800);
    const settled = JSON.parse(await page.evaluate('JSON.stringify({ y: window.__loadstone.player.y, onGround: window.__loadstone.player.onGround })'));
    check('gravity settles the player on the ground', settled.onGround && Math.abs(settled.y - (drop.top + 1)) < 0.05, `y ${settled.y.toFixed(2)} vs column top ${drop.top}`);

    check('no page exceptions during play', pageErrors.length === 0, pageErrors.join(' | '));
  } finally {
    page?.close();
    if (chrome?.child) killChrome(chrome.child);
    if (server) server.kill();
  }
  console.log(failures === 0 ? '\nall smoke checks passed' : `\n${failures} smoke check(s) failed`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(`smoke failed: ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
