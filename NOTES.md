# LOADSTONE — build notes

A first-person 3D voxel sandbox for make.fun's "Make Minecraft (with a twist!)" bounty.
Twist, on every player-facing screen: **"Nothing floats: every block must hold its own weight."**

v1 was built in four sessions; v2a (recordings A/B) added the golden-hour look, the twist gauge,
synthesised sound, judge captions and the grade screens and ranked 3 of 723 in round 2. This is
**v2b, recording C**: an authorship pass over every counted file, then the standout features the
round-2 feedback asks for, then final QA and four new screenshots. Read this file and `AGENT.md`
first in any later session.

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
right click place, **E take a heartstone / use the forge / deliver at the beacon**, 1–5 or wheel pick
a block, **T toggle the load lens, Q hold to peek**, **F send the proof-load mule**, **M mute**,
**R restart**, **Esc pause**.

## The run

The valley is split by a chasm. The beacon tower stands on the far plateau, five heartstones are
scattered around it, and every find must be carried to the beacon and handed over with E. Each
delivery lights one ring, adds 250 to the score and raises the tremor pressure. Deliver all five to
win. Three hearts; a heart is lost to a chasm fall, a debris hit, or a collapse that buries you.

The pack is finite: 18 stone, 8 timber, 6 girders, 2 wayflags, 2 lanterns. Mining natural rock gives
stone, bark/timber gives timber, ember ore gives **iron**, and the forge turns 1 iron into 2 girders.
Three hearts, a checkpoint and a score that only makes sense at the end.

## Architecture map (all under `game/`; plain static ES modules, no build step)

- `index.html` — canvas, HUD mount, every screen's style, one import map (`three` →
  `./vendor/three.module.min.js`), boot-error banner. No network.
- `vendor/three.module.min.js` — three.js r160 (MIT), vendored. Never edit.
- `src/main.js` — boot, phases (title / playing / paused / won / lost / shot), fixed 1/60 s loop,
  title fly-over, mining and placing, stability recompute, collapse → debris and HUD, tremor refresh,
  damage and hearts, E interaction, void-fall check, beacon rings, compass/objective, best score,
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
  pruning, verdict/label.
- `src/sim/collapse.js` — unsupported blocks become debris in budgeted steps with gravity, player
  damage, and rubble that only settles where it holds.
- `src/sim/tremors.js` — quake schedule plus delivery pressure; forced/calmed states for shots/tests.
- `src/sim/inventory.js` — finite stock, yields, recovery, forge, hotbar rows.
- `src/sim/heartstones.js` — five deterministic sites, forge placement, reach checks, next objective.
- `src/sim/run.js` — hearts, death reasons, score weights, breakdown, grade, medals, loss line.
- `src/sim/span.js` — `longestSurvivingSpan`, the bridge measure.
- `src/sim/raycast.js` — voxel DDA.
- `src/sim/player.js` — AABB body with gravity, swept collision, walk/sprint/jump.
- `src/render/chunk-mesher.js` — 16³ chunk meshing, face culling, vertex AO, opaque/glass/glow groups.
- `src/render/texture-atlas.js` — procedural 16×16 atlas, every tile hand-painted in code.
- `src/render/scene.js` — renderer, camera, gradient sky with sun disc, fog, four lights.
- `src/render/stability-lens.js` — incremental tint overlay, ghost box, projected verdict label.
- `src/render/beacon.js` — five rings and a light column.
- `src/render/atmosphere.js` — cloud banks, sun dust, fireflies.
- `src/render/effects.js` — instanced debris, dust points, camera shake, rumble hook.
- `src/audio/sound-cues.js` — pure cue decisions (tested in Node).
- `src/audio/synth-voices.js` — oscillator/noise voices for every one-shot.
- `src/audio/ambient-pad.js` — the drone that opens while a tremor is near.
- `src/audio/sound-engine.js` — lazy AudioContext, master gain, mute, rate limits, safe calls.
- `src/ui/hud.js` — the two big panels, crosshair, hotbar, compass, prompts, toasts, stability gauge.
- `src/ui/screens.js` — title, pause, game-over and victory cards; the twist on every card.
- `src/ui/compass.js` — `createCompass`, `bearingToTarget`.
- `src/ui/shot-caption.js` — one-line judge caption, staged shots only.
- `src/input/controls.js` — pointer lock, look, movement, mine/place, hotbar, lens, interact, restart.
- `tests/` — helpers, stability tests, run tests (including the naive-bot win), audio cue tests.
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
forge; hearts, checkpoints, score, grades, medals; title/pause/end screens; golden-hour sky and
lights; generated cloud/dust/firefly atmosphere; synthesised sound; judge captions.

Done (v2b step A, recording C):
- [x] Every counted file written whole in this recording (sim, render, audio, ui, input, main,
      shots, tests, tools, index.html, main.ts, README, shots.json, NOTES).
- [x] `node --test` green (26 tests) and `tools/smoke.mjs` green (33 checks) after the rewrite.

Todo (v2b step B, in priority order):
- [ ] 1. Load-path flow (`render/load-path-flow.js`): glowing particles/arrows down each span's
      supporting path to the ground, brighter and faster with stress, red and trembling near failure.
- [ ] 2. Proof load (`sim/proof-load.js` + `render/proof-load-cart.js` + UI): a stone mule sent across
      a bridge with F; deck sags under it, spans flash; CERTIFIED tag with span and load rating pays
      score and a stamp, or FAILED when the bridge breaks.
- [ ] 3. Keystone and scaffold (`sim/blocks.js`, `sim/stability.js`, tests): keystone raises nearby
      stone stability, making real arches the best bridges; scaffold timber holds ~20 s then vanishes.
- [ ] 4. Contracts (`sim/contracts.js` + `ui/contract-card.js`): three optional builds with a
      coloured outline, score and perk, progress beside the goal panel.
- [ ] 5. Collapse cinematic: 0.4× for ~1.2 s, camera shake, debris trails, caption BRIDGE FAILED;
      respects prefers-reduced-motion.
- [ ] New action cover + lens shot showing load-path flow and the mule's tag; four images kept.

Todo (v2b step C):
- [ ] Onboarding hints by action, tremor ramp with calm windows, aftershock and one announced big
      quake with a forecast line on the tremor panel.
- [ ] Three named zones with palettes and landmarks; seed on the title with a daily seed (D);
      personal-best table in localStorage; compass reveal (N).
- [ ] Extended smoke (console errors, exceptions, frame stats) and a large-collapse soak.
- [ ] Final four shots, README/gate check, two byte-identical hand-ins.

Todo (round-2 gaps, after step C):
- [ ] Cover shot is an in-world action frame (mule + load path + CERTIFIED/FAILED), with a compact
      wordmark, the twist line and one huge caption; the menu stays in the game but not on shot 1.
- [ ] Twist readable at 190 px: bold particles, one WEAK POINT callout with a suggested pillar cell,
      cracks and dust on failing blocks, max-span badges on the hotbar, a seismograph banner.
- [ ] Fail screen as strong as victory: BRIDGE FAILED card with grade, score, longest span, Rebuild
      and New Seed, and a line spoken by the Beacon.
- [ ] Expedition name on title and HUD; crepuscular sun shafts in the existing palette.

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

v2b recording C (step A): every counted file rewritten whole; 26/26 tests and 33/33 smoke checks
after the render/UI pass; authorship script reports the unchanged list shrinking to zero after the
remaining files; then features continue below.

## Next steps

1. Finish the v2b step-A rewrite of the last tools and docs (this commit).
2. Build the load-path flow and the proof-load mule; retarget the cover and lens shots around them.
3. Keystone/scaffold, contracts, collapse cinematic.
4. Onboarding, tremor ramp, zones, daily seed, best table; extended smoke; final four shots.
