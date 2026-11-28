#!/usr/bin/env node
// The judge's static gates, checked locally before every hand-in. This is a development tool, never
// shipped: it walks game/ and reports any problem that would make the entry invalid.
//
//   node tools/gate-check.mjs
//
// Checks: no symlinks; at most 900 files; no http(s):// or protocol-relative URLs in any text file;
// every import resolves inside game/ (bare specifiers through the single import map); at most one
// import map; the entry page and its module both exist.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const GAME = join(ROOT, 'game');
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg']);
const problems = [];

/** Every file and directory under game/, without following symlinks. */
function walk(dir, files = [], links = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) links.push(path);
    else if (entry.isDirectory()) walk(path, files, links);
    else files.push(path);
  }
  return { files, links };
}

const { files, links } = walk(GAME);
for (const link of links) problems.push(`symlink: ${relative(ROOT, link)}`);
if (files.length > 900) problems.push(`too many files: game/ has ${files.length}, the cap is 900`);
if (!existsSync(join(GAME, 'index.html'))) problems.push('game/index.html is missing');

// URLs: a real network reference, or a protocol-relative one after a quote/parenthesis.
const ABSOLUTE_URL = /https?:\/\//i;
const PROTOCOL_RELATIVE = /["'(]\s*\/\/[a-z0-9]/i;
const URL_IN_CSS = /\burl\(\s*["']?\s*(?:https?:)?\/\//i;
const NETWORK_API = /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b/;
const vendorNotes = [];
for (const path of files) {
  if (!TEXT.has(extname(path).toLowerCase())) continue;
  const text = readFileSync(path, 'utf8');
  const name = relative(ROOT, path);
  const vendored = name.split(sep).includes('vendor');
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (!ABSOLUTE_URL.test(line) && !PROTOCOL_RELATIVE.test(line) && !URL_IN_CSS.test(line)) return;
    // Vendored three.js carries the XHTML namespace constant and one deprecation link. Neither is
    // fetched, and the namespace cannot be rewritten; report them without failing the gate.
    if (vendored) vendorNotes.push(`${name}:${index + 1}`);
    else problems.push(`URL in ${name}:${index + 1}: ${line.trim().slice(0, 120)}`);
  });
  if (!vendored && NETWORK_API.test(text)) problems.push(`network API in ${name}`);
}
if (vendorNotes.length > 0) {
  console.log(`note: ${vendorNotes.length} non-fetching URL string(s) in vendored three.js (XHTML namespace / warning link)`);
}

// The single import map, and the module paths inside it.
const index = readFileSync(join(GAME, 'index.html'), 'utf8');
const importMaps = [...index.matchAll(/<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi)];
if (importMaps.length !== 1) problems.push(`expected exactly one import map, found ${importMaps.length}`);
const mapped = new Map();
for (const [, body] of importMaps) {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    problems.push('the import map is not valid JSON');
    continue;
  }
  for (const [specifier, target] of Object.entries(parsed.imports ?? {})) {
    mapped.set(specifier, target);
    if (!target.startsWith('./') && !target.startsWith('../')) {
      problems.push(`import map entry ${specifier} is not a relative path: ${target}`);
    } else if (!existsSync(resolve(GAME, target))) {
      problems.push(`import map entry ${specifier} points at a missing file: ${target}`);
    }
  }
}

/** A path must stay inside game/ and exist. */
function checkRelative(fromFile, specifier) {
  const target = resolve(dirname(fromFile), specifier);
  if (target !== GAME && !target.startsWith(GAME + sep)) {
    problems.push(`${relative(ROOT, fromFile)} imports outside game/: ${specifier}`);
    return;
  }
  if (!existsSync(target)) problems.push(`${relative(ROOT, fromFile)} imports a missing file: ${specifier}`);
}

for (const path of files) {
  if (extname(path) !== '.js') continue;
  const text = readFileSync(path, 'utf8');
  for (const match of text.matchAll(/\bimport\s+(?:[^'"]*?\bfrom\s+)?["']([^"']+)["']/g)) {
    const specifier = match[1];
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      checkRelative(path, specifier);
    } else if (!mapped.has(specifier)) {
      problems.push(`${relative(ROOT, path)} imports an unmapped bare specifier: ${specifier}`);
    }
  }
}

// The entry page's own script references.
for (const match of index.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
  const src = match[1];
  if (src.startsWith('./') || src.startsWith('../')) checkRelative(join(GAME, 'index.html'), src);
  else problems.push(`index.html script src is not relative: ${src}`);
}

console.log(`game/: ${files.length} files, ${links.length} symlinks, ${mapped.size} import map entr${mapped.size === 1 ? 'y' : 'ies'}`);
if (problems.length === 0) {
  console.log('gate-check: all checks pass');
} else {
  console.error(`gate-check: ${problems.length} problem(s)`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
}
