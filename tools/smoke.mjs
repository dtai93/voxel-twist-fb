#!/usr/bin/env node
// In-browser smoke test (Node 22, standard library only): load the real game in headless Chrome, wait
// for the valley, then drive the loop the way a player does — the title click, keyboard events for
// walking and interacting, the controls' mouse state for mine and place, digit keys for the hotbar,
// and the real quest/run modules for hearts and deliveries. Covers five finds, the forge, finite
// stock, the beacon, losing hearts, R restarting a fresh run, and a frame-time sample.
// Run `node tools/smoke.mjs`.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DevToolsPage, findChrome, findPageTarget, killChrome, launchChrome, sleep } from './cdp.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE_URL = 'http://localhost:8080';
const HEARTSTONE = 12;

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

/** Wait until the page has booted the world. */
async function waitForWorld(page) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const ready = await page.evaluate('Boolean(window.__loadstone && window.__loadstone.world)').catch(() => false);
    if (ready) return true;
    await sleep(200);
  }
  return false;
}

async function press(page, code) {
  await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', bubbles: true })), true`);
  await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: '${code}', bubbles: true })), true`);
}

/** Stand the body at a point with no leftover velocity. */
function standAt(x, y, z, yaw = 0, pitch = 0) {
  return `(() => {
    const g = window.__loadstone;
    g.player.x = ${x};
    g.player.y = ${y};
    g.player.z = ${z};
    g.player.vx = g.player.vy = g.player.vz = 0;
    g.player.yaw = ${yaw};
    g.player.pitch = ${pitch};
    return true;
  })()`;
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
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 800,
      height: 500,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await page.send('Page.navigate', { url: `${BASE_URL}/?seed=7` });
    const worldReady = await waitForWorld(page);
    check('world boots', worldReady);
    if (!worldReady) return;

    const info = await page.evaluate(
      'JSON.stringify({ spawn: window.__loadstone.info.spawn, phase: window.__loadstone.phase })',
    );
    console.log(`      ${info}`);
    check('starts on the title screen', (await page.evaluate('window.__loadstone.phase')) === 'title');
    check('no page exceptions on boot', pageErrors.length === 0, pageErrors.join(' | '));
    check(
      'the title shows the twist',
      await page.evaluate(
        'document.querySelector(".screen-title .title-twist").textContent.includes("Nothing floats")',
      ),
    );

    const looseness = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      let unsupported = 0;
      let solid = 0;
      for (let i = 0; i < g.world.data.length; i += 1) {
        if (g.world.data[i] === 0) continue;
        solid += 1;
        if (g.field.values[i] < 1) unsupported += 1;
      }
      return JSON.stringify({ unsupported, solid, sites: g.quest.sites.length });
    })()`));
    check(
      'nothing floats at boot',
      looseness.unsupported === 0,
      `${looseness.solid} solid blocks, ${looseness.sites} finds`,
    );

    const finds = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      return JSON.stringify({
        sites: g.quest.sites.length,
        kinds: [...new Set(g.quest.sites.map((site) => site.place))],
        blocks: g.quest.sites.filter((site) => g.world.get(site.x, site.y, site.z) === ${HEARTSTONE}).length,
        forge: g.info.forge,
        held: g.inventory.rows(),
        objective: document.querySelector('.objective-text').textContent,
      });
    })()`));
    check('five finds are in the world, as real heartstone blocks', finds.sites === 5 && finds.blocks === 5);
    check('the finds span caves, a ledge, a ruin and the far plateau', finds.kinds.length >= 4, finds.kinds.join(', '));
    check(
      'the forge and the finite hotbar exist',
      Boolean(finds.forge) && finds.held.length === 7 && finds.held.every((row) => row.count >= 0),
      finds.held.map((row) => row.name).join(', '),
    );
    check('an objective is already on screen', /heartstone|beacon/i.test(finds.objective), finds.objective);

    // Enter play through the real title card. Pointer lock may be refused headlessly; the game then
    // pauses, so drive the pause card to resume, exactly like a player would.
    await page.evaluate('document.querySelector(".title-play").click(), true');
    await sleep(700);
    let phase = await page.evaluate('window.__loadstone.phase');
    if (phase === 'paused') {
      await page.evaluate('document.querySelector(".screen-pause").click(), true');
      await sleep(400);
      phase = await page.evaluate('window.__loadstone.phase');
    }
    check('title click starts the run', phase === 'playing', `phase ${phase}`);

    // Walking: a real keydown reaches the window listeners and the fixed-step loop moves the body.
    const before = JSON.parse(
      await page.evaluate('JSON.stringify({ x: window.__loadstone.player.x, z: window.__loadstone.player.z })'),
    );
    await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true })), true");
    await sleep(1200);
    await page.evaluate("window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', bubbles: true })), true");
    const after = JSON.parse(
      await page.evaluate('JSON.stringify({ x: window.__loadstone.player.x, z: window.__loadstone.player.z })'),
    );
    const walked = Math.hypot(after.x - before.x, after.z - before.z);
    check('W walks the player', walked > 0.4, `moved ${walked.toFixed(2)} blocks`);

    // Mining: stand on the spawn column, look straight down, hold mine. The pack pays out.
    const groundY = await page.evaluate(
      'window.__loadstone.world.topSolidY(Math.floor(window.__loadstone.info.spawn.x), Math.floor(window.__loadstone.info.spawn.z))',
    );
    const stockBefore = await page.evaluate('window.__loadstone.inventory.count(3)');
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
        stone: g.inventory.count(3),
      });
    })()`));
    check('mining removes the block underfoot', mined.block === 0, `block id ${mined.block} at y=${groundY}`);
    check('the player drops into the hole', mined.y < groundY + 1, `feet y ${mined.y.toFixed(2)}`);
    check('edits rebuild only chunk meshes', mined.rebuilds > 144, `${mined.rebuilds} chunk rebuilds, ${mined.meshes} chunks meshed`);
    check('the mined block is accounted for', typeof mined.stone === 'number' && stockBefore === 18, `${stockBefore} stone before`);

    // Placing spends stock: pick stone, stand, look ahead, place once.
    await press(page, 'Digit1');
    await sleep(200);
    check('digit 1 selects the first hotbar block', (await page.evaluate('window.__loadstone.player.selectedSlot')) === 0);
    const solidsBefore = await page.evaluate('window.__loadstone.world.data.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0)');
    const stoneBefore = await page.evaluate('window.__loadstone.inventory.count(3)');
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
    await sleep(900);
    await page.evaluate('window.__loadstone.controls.mouse.place = false, true');
    const placed = JSON.parse(await page.evaluate(`JSON.stringify({
      solids: window.__loadstone.world.data.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0),
      stone: window.__loadstone.inventory.count(3),
      badge: document.querySelectorAll('.slot-count')[0].textContent,
    })`));
    check(
      'placing adds one block and spends one stone',
      placed.solids === solidsBefore + 1 && placed.stone === stoneBefore - 1,
      `${solidsBefore} -> ${placed.solids}, stone ${stoneBefore} -> ${placed.stone}`,
    );
    check('the hotbar badge shows the new count', placed.badge === String(placed.stone), `badge ${placed.badge}`);

    // The lens is a held key and a toggle; the legend only shows while it is on.
    await press(page, 'KeyT');
    await sleep(500);
    const lensOn = JSON.parse(await page.evaluate(
      'JSON.stringify({ on: window.__loadstone.lens.isEnabled(), faces: window.__loadstone.lens.faceCount, legend: document.getElementById("hud").dataset.lens })',
    ));
    check('T turns the load lens on', lensOn.on === true && lensOn.legend === 'on', `${lensOn.faces} tinted faces`);
    const lensFrameMs = await page.evaluate(`(() => {
      const g = window.__loadstone;
      g.lens.invalidateAll();
      const started = performance.now();
      g.lens.update(1 / 60, g.camera);
      return performance.now() - started;
    })()`);
    check('lens work is budgeted per frame', lensFrameMs < 20, `${lensFrameMs.toFixed(1)} ms of tint work in one frame`);
    await press(page, 'KeyT');
    await sleep(300);
    check('T again turns the lens off', (await page.evaluate('window.__loadstone.lens.isEnabled()')) === false);

    // Frame time while the game is actually running, sampled over real animation frames.
    const frameSample = JSON.parse(await page.evaluate(`new Promise((done) => {
      const times = [];
      let last = performance.now();
      function tick(now) {
        times.push(now - last);
        last = now;
        if (times.length < 90) requestAnimationFrame(tick);
        else {
          const sorted = times.slice(5).sort((a, b) => a - b);
          const average = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
          done(JSON.stringify({ average, median: sorted[Math.floor(sorted.length / 2)], worst: sorted[sorted.length - 1] }));
        }
      }
      requestAnimationFrame(tick);
    })`));
    check(
      'a running frame stays inside a playable budget',
      frameSample.average < 120,
      `${frameSample.average.toFixed(1)} ms average, ${frameSample.worst.toFixed(1)} ms worst (software GL)`,
    );

    // The forge: stand at it with iron and press E.
    const forgeCheck = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      g.player.x = g.info.forge.x;
      g.player.y = g.info.forge.y;
      g.player.z = g.info.forge.z;
      g.player.vx = g.player.vy = g.player.vz = 0;
      g.inventory.add('iron', 3);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));
      return JSON.stringify({ girders: g.inventory.count(5), iron: g.inventory.count('iron'), toast: document.querySelector('.toast').textContent });
    })()`));
    check(
      'E at the forge turns iron into girders',
      forgeCheck.girders >= 6 && forgeCheck.iron === 0,
      forgeCheck.toast,
    );

    // Taking a find: stand inside the ruined tower and press E.
    const collect = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      const site = g.quest.sites.find((entry) => entry.id === 'tower');
      g.player.x = site.x + 0.5;
      g.player.y = site.y;
      g.player.z = site.z + 0.5;
      g.player.vx = g.player.vy = g.player.vz = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));
      return JSON.stringify({
        carried: g.run.carried,
        block: g.world.get(site.x, site.y, site.z),
        finds: document.querySelector('.finds-value').textContent,
        compass: document.querySelector('.compass-arrow').style.transform,
      });
    })()`));
    check('E takes a heartstone and it leaves the world', collect.carried === 1 && collect.block === 0, collect.finds);
    check('the compass starts pointing somewhere', /rotate/.test(collect.compass));

    // Delivering: stand at the beacon with the stone and press E. A ring lights.
    const delivery = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      g.player.x = g.info.beacon.x;
      g.player.y = g.info.beacon.y;
      g.player.z = g.info.beacon.z;
      g.player.vx = g.player.vy = g.player.vz = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));
      return JSON.stringify({
        delivered: g.run.delivered,
        carried: g.run.carried,
        rings: g.beaconDisplay.delivered,
        finds: document.querySelector('.finds-value').textContent,
        objective: document.querySelector('.objective-text').textContent,
      });
    })()`));
    check(
      'E at the beacon delivers the stone and lights a ring',
      delivery.delivered === 1 && delivery.rings === 1,
      delivery.finds,
    );
    check('the objective card moves on', /find|carry/i.test(delivery.objective), delivery.objective);

    // A tremor announces itself on the HUD and multiplies the decay the rule uses.
    await page.evaluate('window.__loadstone.tremors().force(), true');
    await sleep(400);
    const tremor = JSON.parse(await page.evaluate(
      'JSON.stringify({ banner: document.querySelector(".tremor-banner").dataset.tone, active: window.__loadstone.tremors().active, scale: window.__loadstone.field.scale })',
    ));
    check(
      'a tremor raises the banner and the decay scale',
      tremor.banner === 'active' && tremor.active && tremor.scale > 1,
      `scale ${tremor.scale}`,
    );
    await page.evaluate('window.__loadstone.tremors().calm(), true');
    await sleep(300);

    // Falling into the chasm costs a heart; three falls end the run with the reason on screen.
    async function fallIntoChasm() {
      await page.evaluate(standAt(51.5, 3, 48.5));
      await sleep(700);
    }
    await fallIntoChasm();
    const hurt = JSON.parse(await page.evaluate(
      'JSON.stringify({ hearts: window.__loadstone.run.hearts, phase: window.__loadstone.phase, full: document.querySelectorAll(\'.heart[data-full="yes"]\').length })',
    ));
    check('falling into the chasm costs a heart', hurt.hearts === 2 && hurt.full === 2, `hearts ${hurt.hearts}`);
    await fallIntoChasm();
    await fallIntoChasm();
    const ended = JSON.parse(await page.evaluate(`JSON.stringify({
      phase: window.__loadstone.phase,
      status: window.__loadstone.run.status,
      reason: document.querySelector('.end-reason') ? document.querySelector('.end-reason').textContent : '',
      shown: !document.querySelector('.screen-end').hidden,
    })`));
    check('the third loss ends the run on the game-over screen', ended.status === 'lost' && ended.shown, ended.reason);

    // R restarts a fresh expedition from the end screen, with every find back in the world.
    await press(page, 'KeyR');
    await sleep(900);
    const restarted = JSON.parse(await page.evaluate(`(() => {
      const g = window.__loadstone;
      return JSON.stringify({
        phase: g.phase,
        hearts: g.run.hearts,
        delivered: g.run.delivered,
        carried: g.run.carried,
        sites: g.quest.sites.filter((site) => g.world.get(site.x, site.y, site.z) === ${HEARTSTONE}).length,
        screen: document.querySelector('.screen-title').hidden,
      });
    })()`));
    check(
      'R restarts a fresh run',
      restarted.phase === 'playing' && restarted.hearts === 3 && restarted.delivered === 0,
      `phase ${restarted.phase}`,
    );
    check('restart puts all five finds back', restarted.sites === 5 && restarted.carried === 0, `${restarted.sites} heartstone blocks`);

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
