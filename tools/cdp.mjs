// Development-only plumbing shared by tools/shoot.mjs and tools/smoke.mjs: locate a desktop Chrome,
// start it headless on SwiftShader, grab its first page target and talk the DevTools Protocol over
// Node's built-in WebSocket. Standard library only; none of this is shipped inside game/.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe') : null,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

/** The Chrome binary to drive: CHROME_PATH first, then the usual install locations. */
export function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Chrome not found. Set CHROME_PATH to chrome.exe (tried: ${CHROME_CANDIDATES.join(', ')})`);
}

/** Ask the OS for a free TCP port. */
export function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.unref();
    probe.on('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
}

/** Launch headless Chrome with SwiftShader and a throwaway profile. */
export async function launchChrome(chromePath, { width = 1280, height = 800 } = {}) {
  const debugPort = await freePort();
  const profile = mkdtempSync(join(tmpdir(), 'loadstone-chrome-'));
  const args = [
    '--headless=new',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-gpu',
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--force-device-scale-factor=1',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ];
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.setEncoding('utf8');
  let chromeLog = '';
  child.stderr.on('data', (chunk) => {
    chromeLog += chunk;
  });

  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`, {
        signal: AbortSignal.timeout(1000),
      });
      await response.json();
      return { child, debugPort, profile };
    } catch {
      await sleep(200);
    }
  }
  killChrome(child);
  throw new Error(`Chrome's DevTools endpoint did not open on port ${debugPort}\n${chromeLog.slice(-2000)}`);
}

/** End a Chrome tree, including its renderers, on every platform. */
export function killChrome(child) {
  if (!child || child.killed) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGKILL');
  }
}

/** The first page target Chrome exposes. */
export async function findPageTarget(debugPort) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`, {
      signal: AbortSignal.timeout(1000),
    });
    const targets = await response.json();
    const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
    if (page) return page;
    await sleep(200);
  }
  throw new Error('Chrome opened no page target');
}

/** One CDP page session: promise-based requests plus event handlers. */
export class DevToolsPage {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    socket.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data);
      const message = JSON.parse(raw);
      const outstanding = message.id ? this.pending.get(message.id) : null;
      if (outstanding) {
        this.pending.delete(message.id);
        if (message.error) outstanding.reject(new Error(`${message.error.message} ${message.error.data ?? ''}`));
        else outstanding.resolve(message.result);
        return;
      }
      for (const handler of this.handlers.get(message.method) ?? []) handler(message.params);
    });
  }

  static async connect(webSocketUrl) {
    const socket = new WebSocket(webSocketUrl);
    await new Promise((done, fail) => {
      socket.addEventListener('open', done, { once: true });
      socket.addEventListener('error', () => fail(new Error('DevTools WebSocket failed')), { once: true });
    });
    return new DevToolsPage(socket);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((done, fail) => {
      this.pending.set(id, { resolve: done, reject: fail });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }

  /** Evaluate an expression in the page and return its JSON value. */
  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(`page evaluation failed: ${exceptionDetails.text}`);
    return result.value;
  }

  close() {
    this.socket.close();
  }
}
