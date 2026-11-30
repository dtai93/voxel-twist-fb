# LOADSTONE — build notes

A first-person 3D voxel sandbox for make.fun's "Make Minecraft (with a twist!)" bounty.
Twist, on every player-facing screen: **"Nothing floats: every block must hold its own weight."**

v1 was built in four sessions. v2a (recordings A/B) added the golden-hour look, the twist gauge,
synthesised sound, judge captions and the grade screens, and ranked 3 of 723. v2b (recording C) added
the load-path flow, the proof-load mule, keystones and scaffold, contracts and the collapse
cinematic, and ranked 1 of 871 with a score of 837499. This is **v3, recording D**, built on v2b at
commit 45117de: a full authorship pass over every counted file, then three ordered features (collapse
shot and fail card, certified orbit cover, victory time-lapse and Span Code), then final QA and four
fresh screenshots. Read `AGENT.md` first in any later session.

## Run it

- Play: `node serve.ts`, then open http://localhost:8080 (`?seed=7` fixes the world the shots use).
- Screenshots: `node tools/shoot.mjs title lens collapse victory` — writes the four JPEGs.
  A single scene can be re-shot (`node tools/shoot.mjs lens`).
- Browser smoke test: `node tools/smoke.mjs` — plays the goal loop headlessly through real key and
  mouse events, and samples animation-frame time.
- Simulation tests: `node --test "tests/**/*.test.mjs"` — plain Node, no browser, no three.js.
- Simulation probes: `node tools/probe-stability.mjs 7`, `node tools/probe-world.mjs 7`.
- Static gates: `node tools/gate-check.mjs` (symlinks, file cap, URLs, imports, one import map).
- Hand in: `rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, then read
  `out/dossier.json`.

Controls: click to lock the pointer, WASD walk, Shift sprint, Space jump, mouse look, left click mine,
right click place, **E take a heartstone / use the forge / deliver at the beacon**, 1–7 or wheel pick
a block, **T toggle the load lens, Q hold to peek**, **F send the proof-load mule**, **M mute**,
**R restart**, **Esc pause**.

## The run

The valley is split by a chasm. The beacon tower stands on the far plateau, five heartstones are
scattered around it, and every find must be carried to the beacon and handed over with E. Each
delivery lights one ring, adds 250 to the score and raises the tremor pressure. Deliver all five to
win. Three hearts; a heart is lost to a chasm fall, a debris hit, or a collapse that buries you.

The pack is finite: 18 stone, 8 timber, 6 girders, 2 wayflags, 2 lanterns. Mining natural rock gives
stone, bark or timber gives timber, ember ore gives **iron**, and the forge turns one iron into two
girders (three iron also casts a keystone).

## Architecture map (all under `game/`; plain static ES modules, no build step)

- `index.html` — canvas, HUD mount, every screen's style, one import map (`three` →
  `./vendor/three.module.min.js`), boot-error banner. No network.
- `vendor/three.module.min.js` — three.js r160 (MIT), vendored. Never edit.
- `src/main.js` — boot, phases (title / playing / paused / won / lost / shot), fixed 1/60 s loop,
  title fly-over, mining and placing, stability recompute, collapse → debris and HUD, tremor refresh,
  damage and hearts, E interaction, void-fall check, beacon rings, compass and objective, best score,
  restart, shot staging entry.
- `src/shots.js` — deterministic `?shot=title|lens|collapse|gameover|victory` staging, including the
  stone mule action cover and the load-lens span.
- `src/sim/rng.js` — seeded PRNG (`hashSeed`, `createRng` with int/range/between/chance/pick/fork).
- `src/sim/noise.js` — hand-written value noise (`noise2`, `noise3`, `fbm2`, `fbm3`, `ridge2`).
- `src/sim/blocks.js` — 15 kinds with mass, span, hardness and atlas tiles; hotbar palette.
- `src/sim/world.js` — 96×64×96 `Uint8Array`, natural flags, dirty chunk set, bounds rules.
- `src/sim/worldgen.js` — deterministic valley: plateaus, V-walled chasm, caves, ore, lanterns, trees,
  beacon tower, spawn cairn.
- `src/sim/stability.js` — **the twist.** A `Uint8Array` load field 0..100, bedrock and y=0 anchors,
  per-kind and per-direction decay budgets, bucket solve, incremental recompute, ghost prediction,
  pruning, verdict and label.
- `src/sim/collapse.js` — unsupported blocks become debris in budgeted steps with gravity, player
  damage, and rubble that only settles where it holds.
- `src/sim/tremors.js` — quake schedule plus delivery pressure; forced and calmed states for shots.
- `src/sim/inventory.js` — finite stock, yields, recovery, forge, hotbar rows.
- `src/sim/heartstones.js` — five deterministic sites, forge placement, reach checks, next objective.
- `src/sim/run.js` — hearts, death reasons, score weights, breakdown, grade, medals, loss line.
- `src/sim/span.js` — `longestSurvivingSpan`, the bridge measure.
- `src/sim/load-path.js` — support-chain tracer and weakest-joint pick, used by the lens.
- `src/sim/proof-load.js` — span discovery, the mule's crossing, rating and labels.
- `src/sim/scaffold.js` — the twenty-second ledger behind scaffold timber.
- `src/sim/contracts.js` — optional span and keystone contracts.
- `src/sim/zones.js` — the three named stretches of the valley.
- `src/sim/naming.js` — generated expedition name and daily seed.
- `src/sim/raycast.js` — voxel DDA.
- `src/sim/player.js` — AABB body with gravity, swept collision, walk/sprint/jump.
- `src/render/chunk-mesher.js` — 16³ chunk meshing, face culling, vertex AO, opaque/glass/glow groups.
- `src/render/texture-atlas.js` — procedural 16×16 atlas, every tile hand-painted in code.
- `src/render/scene.js` — renderer, camera, gradient sky with sun disc, fog, four lights.
- `src/render/stability-lens.js` — incremental tint overlay, ghost box, projected verdict label.
- `src/render/load-path-flow.js` — weight-flow particles and crack decals.
- `src/render/proof-load-cart.js` — the stone mule and its deck sag.
- `src/render/beacon.js` — five rings and a light column.
- `src/render/atmosphere.js` — cloud banks, sun dust, fireflies.
- `src/render/effects.js` — instanced debris, dust points, camera shake, rumble hook.
- `src/audio/sound-cues.js` — pure cue decisions (tested in Node).
- `src/audio/synth-voices.js` — oscillator and noise voices for every one-shot.
- `src/audio/ambient-pad.js` — the drone that opens while a tremor is near.
- `src/audio/sound-engine.js` — lazy AudioContext, master gain, mute, rate limits, safe calls.
- `src/ui/hud.js` — the two big panels, crosshair, hotbar, compass, prompts, toasts, stability gauge.
- `src/ui/screens.js` — title, pause, game-over and victory cards; the twist on every card.
- `src/ui/compass.js` — `createCompass`, `bearingToTarget`.
- `src/ui/shot-caption.js` — one-line judge caption, staged shots only.
- `src/ui/proof-tag.js`, `src/ui/weak-callout.js`, `src/ui/contract-card.js` — the projected plates.
- `src/input/controls.js` — pointer lock, look, movement, mine and place, hotbar, lens, interact.
- `tests/` — helpers, stability, run (with the naive-bot win), audio, keystone, load-path, proof-load.
- `tools/` — development only: `cdp.mjs`, `shoot.mjs`, `smoke.mjs`, two probes, `gate-check.mjs`.
- `main.ts` — deterministic hand-in: checks inputs, copies `game/` and `screenshots/`, writes
  `dossier.json` with `buildDossier`.
- `README.md` — the bounty template filled in; the three badge lines are verbatim.

Pure simulation modules (`src/sim/*`) import no three.js and touch no DOM, so tests and probes run
them in Node — including the winning bot.

## Feature checklist

Done (S1–S6, v1 and v2a): vendored three.js and one import map; deterministic 96³ world; chunked
meshing and a procedural atlas; first-person movement; mining and placing; the stability field and
decay budgets; cascading collapse; tremors; the load lens; five finds and a beacon; finite pack and
forge; hearts, checkpoints, score, grades, medals; title, pause and end screens; golden-hour sky and
lights; generated cloud, dust and firefly atmosphere; synthesised sound; judge captions.

Done (v2b step A, recording C): every counted file written whole; tests 26 → 43.

Done (v2b step B):
- [x] 1. Load-path flow, plus hairline cracks and dust on cells about to drop. Six tests.
- [x] 2. Proof load: the mule crosses the longest deck under real load conditions, applauded by a gold
      CERTIFIED / red FAILED plate; the deck sags under the cargo. F sends it. Six tests.
- [x] 3. Keystone and scaffold: a seated keystone anchors the arch it sits in; scaffold holds 20 s.
- [x] 4. Contracts: span 8, certify, seat a keystone — sealed contracts pay score.
- [x] 5. Collapse cinematic: ~1.2 s at 0.45× with shake, skipped under `prefers-reduced-motion`.

Done (v2b step C and round-2 gaps): action cover with the mule mid-crossing; twist legible at small
size; BRIDGE FAILED card; generated expedition name and daily seed; three named zones.

Done (v3 step A, recording D):
- [x] Every counted file written whole in this recording (sim, render, audio, ui, input, main, shots,
      tests, tools, index.html, main.ts, README, shots.json, NOTES, .gitignore).
- [x] README H1 replaced with a descriptive one-liner; the three badge lines kept verbatim.

Done (v3 step B, recording D):
- [x] 1. Collapse shot and fail card: 3-collapse is a tight frame on the tearing arm with real debris,
      a WEAK POINT callout, the LOAD RULE text stepped aside and one huge caption with the falling
      count ("BRIDGE FAILED — 7 BLOCKS FELL"); in play the count arrives as a toast once the air is
      quiet, the slow motion still skips under `prefers-reduced-motion`, and a lost run's card draws
      a ghost of the broken span between the reason and the Beacon line.
- [x] 2. Certified orbit cover: the cover camera is one fixed bearing of a low orbit around the mule
      mid-crossing the certified trestle, pulled in so the mule and the CERTIFIED · SPAN 13 · HOLDS
      4 t plate read at 768x480; wordmark, caption, golden hour, HUD, hotbar and SOUND ON kept, no
      menu in frame.
- [x] 3. Victory time-lapse and Span Code: `sim/span-code.js` formats and parses `LS-7-SPAN13-H4`,
      builds the six-still trail (deck, span, mule, stamp, hearts, beacon) and samples the deck's
      real stability for the sparkline; the code prints on the stamp line, the HUD and the card, and
      `?span=` restores that valley without touching `?seed=`. Seven pure-sim tests.

Remaining ideas (not required for this hand-in):
- [ ] Onboarding hint chain beyond the timed tips; aftershock forecast line.
- [ ] Per-zone palettes and a landmark set; a personal-best table rather than one best score.
- [ ] Extended smoke soak for a very large collapse; contract perks beyond score.

## Balance and design notes

- **Why bridges work.** Girder side decay is 5, so a 13-girder deck at y≈27 survives calm and a late
  tremor (`scale 2.2 + 0.4`). Vertical decay is not scaled by tremors, so a pier never shakes itself
  apart from underneath.
- **Tremor pressure** adds `0.08 × delivered` to the peak scale (cap 2.6) and shortens the quiet
  window (floor 8 s).
- **Scoring** rewards the twist: each surviving bridge block is worth 15, over seven times a placed
  block. Lost hearts cost 120.
- **The pack** starts at 18/8/6: enough to learn and fail once, not enough to bridge.

## Known bugs / limitations

- A tremor forces a full stability re-solve (~70 ms), a visible hitch at the first tremor.
- The lens tints within 40 blocks and rebuilds on a 6 ms/frame budget, so distant terrain can lag.
- Debris is capped at 480 instances; bigger collapses recycle pieces.
- `pruneUnsupported` removes loose generated stones at boot (26 in seed 7).
- An "arch" is stepped voxels with filled spandrels, not a true curve. No auto step-up: a one-block
  ledge needs a jump.
- Vendored three.js carries an XHTML namespace constant and a warning link; neither is fetched and
  `gate-check.mjs` notes them without failing.
- Pointer-lock refusal shows the fallback note; the smoke test drives the pause overlay instead.

## QA log

S1: generation 76–84 ms; drop test settles at y≈31.01; smoke walk/mine/place; three renders; dossier
written; one import map, no remote URLs, `src/sim/*` free of three.js/DOM.

S2: 8/8 tests; solve 93.5 ms; tremor-scale 70.6 ms; worst collapse frame 2.21 ms.

S3: 16/16 tests including the naive-bot win; 32/32 smoke checks; four 1280×800 renders.

S4: four renders (217.7, 186.8, 204.2, 174.0 KiB), 16/16 tests, 32/32 smoke, gate-check pass,
two identical hand-ins byte for byte.

S6 recording B: 26/26 tests; sound across eight event types; four renders under 240 KiB; gate-check
35 files; two byte-identical hand-ins.

v2b recording C (step A): every counted file rewritten whole; tests grew from 26 to 43 and smoke to
33 checks, all green; gate-check 46 files, one import map, no symlinks; authorship script: UNCHANGED
none, authored ~88%.

v2b final: four renders at 1280×800 under 240 KiB (1-title 214.5, 2-lens 230.6, 3-collapse 229.4,
4-victory 204.9); two byte-identical `main.ts` hand-ins; smoke green; gate-check green.

v3 recording D (step A): every counted file rewritten whole; 43/43 tests, smoke green; four renders
re-shot under 240 KiB; two byte-identical hand-ins.

v3 recording D (step B): 50/50 tests (Span Code suite added), smoke green, gate-check green (46 files,
one import map); four renders at 1280x800 under 240 KiB (1-title 213.8, 2-lens 230.6, 3-collapse
227.6, 4-victory 218.2); authorship script UNCHANGED none, authored ~89%; two byte-identical
hand-ins.

## Next steps

1. Watch a first-time player: the contract card and keystone rule need one more in-world hint.
2. Fill the remaining round-4 ideas above (zone palettes, best table, bigger-collapse soak).
3. Keep the four shots under 240 KiB and re-run the authorship script after any counted-file edit.
