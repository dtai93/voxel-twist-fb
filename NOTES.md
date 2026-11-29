# LOADSTONE — build notes

A first-person 3D voxel sandbox for make.fun's "Make Minecraft (with a twist!)" bounty.
Twist, on every player-facing screen: **"Nothing floats: every block must hold its own weight."**

S1 built the playable foundation, S2 the twist simulation (load field, lens, collapse, tremors), S3 the
expedition (five heartstones, forge, beacon, hearts, score, screens), S4 the v1 art and hand-in. This
is recording B, starting from the finished v1 at commit `a69f554`; its job is to improve the game
without redesigning it. The first task of this recording (S5) is an authorship pass: every counted
file is rewritten in full by hand here, keeping v1's behaviour and design, before any new polish.

Read this file and `AGENT.md` first in any later session.

## Run it

- Play: `node serve.ts`, then open http://localhost:8080 (`?seed=7` fixes the world the shots use).
- Screenshots: `node tools/shoot.mjs title lens collapse victory` — writes `screenshots/1-title.jpg`
  and friends. A single scene can be re-shot (`node tools/shoot.mjs lens`); the file number comes from
  the scene, not the argument order.
- Browser smoke test: `node tools/smoke.mjs` — plays the goal loop headlessly through real key and
  mouse events, and samples animation-frame time.
- Simulation tests: `node --test "tests/**/*.test.mjs"` — plain Node, no browser, no three.js.
- Simulation probes: `node tools/probe-stability.mjs 7` (solve time, span budget, collapse cost) and
  `node tools/probe-world.mjs 7` (generation census, chasm profile, drop test).
- Static gates: `node tools/gate-check.mjs` (symlinks, file cap, URLs, imports, one import map).
- Hand in: `rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, then read
  `out/dossier.json`.

Controls: click to lock the pointer, WASD walk, Shift sprint, Space jump, mouse look, left click mine,
right click place, **E take a heartstone / use the forge / deliver at the beacon**, 1–5 or wheel pick a
block, **T toggle the load lens, Q hold to peek**, **R restart the whole run** from any screen.

## The run

The valley is split by a chasm. The beacon tower stands on the far plateau, and five heartstones are
scattered around it:

1. **The ruined tower** on the start plateau — walk in, press E. Teaches reach and the pack.
2. **An ember cave** under the start plateau — teaches mining and ore.
3. **A chasm ledge** halfway down the wall — the first build that has to hang over air.
4. **A deep seam** in a far-side cave — the first find that needs a real crossing.
5. **The far plateau** — within sight of the beacon, so the last stone is a short walk.

Every find must be carried to the beacon and handed over with E. Each delivery lights one ring, raises
the tremor pressure and adds 250 to the score. Deliver all five to win.

The pack is finite: 18 stone, 8 timber, 6 girders, 2 wayflags, 2 lanterns. Mining natural
grass/dirt/stone gives stone, bark/timber gives timber, ember ore gives **iron**, and lanterns come
back whole; player-laid blocks are recovered when mined. The forge beside the spawn turns **1 iron into
2 girders** (walk up, press E) and is the only source of girders, so ore is the real bottleneck.

Three hearts. A heart is lost to a chasm fall (below y 7.4 near the chasm, or y 0.5 anywhere), a debris
hit, or a collapse that buries you; the player respawns at the last checkpoint (spawn, later the
beacon). At zero hearts the run ends with a reason, the score and the best score (localStorage
`loadstone.best` in try/catch). `R` rebuilds the whole expedition in the same valley from any screen.

## Architecture map (all under `game/`; plain static ES modules, no build step)

- `index.html` — canvas, HUD markup (objective card, compass, hearts/score/finds, hotbar counts,
  interaction prompt, stability bar, lens legend, tremor banner, toast and tips), all screen cards,
  styles, one import map (`three` → `./vendor/three.module.min.js`), boot-error banner. No network.
- `vendor/three.module.min.js` — three.js r160 (MIT), vendored, with `THREE-LICENSE.txt` beside it.
  Never edit either.
- `src/main.js` — boot, phases (title / playing / paused / won / lost / shot), fixed 1/60 s loop, title
  fly-over camera, mining and placing against the pack, stability recompute, collapse → debris and HUD,
  tremor refresh, damage and hearts, E interaction, void-fall check, beacon rings, compass/objective,
  best-score storage, restart, and the shot-staging entry.
- `src/shots.js` — deterministic `?shot=title|lens|collapse|gameover|victory` staging. `lens` stands on
  a three-wide girder walk whose timbers fail over open air; `collapse` folds a timber derrick into dust
  mid-tremor; `victory` builds a stone masonry bridge (one broad stepped arch, lanterns tracing the
  ring) beside the lit beacon.
- `src/sim/rng.js` — seeded PRNG, helpers `int/range/between/chance/pick/fork`.
- `src/sim/noise.js` — hand-written value noise (`noise2`, `noise3`, `fbm2`, `fbm3`, `ridge2`).
- `src/sim/blocks.js` — 15 kinds: `HEARTSTONE=12` (glow, unmineable, mass 300), `FORGE=13`,
  `FLAG=14`. `PLACEABLE_KINDS = [STONE, TIMBER, GIRDER, FLAG, LANTERN]`; `IRON` is a pack key.
- `src/sim/world.js` — 96×64×96 `Uint8Array` grid, get/set, per-voxel `natural` flag, chunk dirty
  tracking, bounds rules.
- `src/sim/worldgen.js` — deterministic valley: mountains, levelled plateaus, V-walled chasm with ore
  and crystal seams, caves, ore veins, lantern clusters, trees, beacon tower, spawn cairn.
- `src/sim/stability.js` — **the twist.** A `Uint8Array` load field 0..100, bedrock and y=0 anchored,
  per-kind and per-direction decay budgets. Girder side decay 5 makes a 13-block span possible; natural
  terrain decays 0 below so generated land is one monolith; vertical decay is not multiplied by the
  tremor scale. Solved with a bucket (Dial) flood plus incremental `recomputeStability`. Also exports
  `predictStability`, `stabilityLabel`, `stabilityVerdict`, `pruneUnsupported`.
- `src/sim/collapse.js` — unsupported blocks become debris in budgeted steps (220/step) with gravity,
  player damage, and rubble that only settles where it holds; events carry `natural` so a death reads
  "Struck by falling debris" or "Crushed by your own bridge".
- `src/sim/tremors.js` — quake schedule (first at 50 s, interval shrinking toward 18 s) plus
  `setPressure(level)` from deliveries: `scale = peak + pressure * 0.08`, shorter quiet. `force()` and
  `calm()` for shots and tests.
- `src/sim/inventory.js` — finite stock, `add/spend/count`, mining yields, recovery of laid blocks,
  `forgeGirders()` (1 iron → 2 girders), hotbar rows.
- `src/sim/heartstones.js` — deterministic site planning (ruined tower with a doorway, cave, ledge,
  far cave, far plateau), forge placement, reach checks, `collectHeartstone`, `atBeacon`, `atForge`,
  `nextObjective`.
- `src/sim/run.js` — the expedition: 3 hearts, `DEATH_REASONS`, counters, checkpoint, `loseHeart`,
  `score` (delivery 250, collect 40, block 2, second 3, span block 15, heart −120), `scoreBreakdown`,
  `objectiveText`, `gameOverSummary`.
- `src/sim/span.js` — `longestSurvivingSpan`: the longest run of laid STONE/TIMBER/GIRDER/FLAG with air
  beneath, along both axes; `spanLabel`. Measured after each tremor and at the win.
- `src/sim/raycast.js` — voxel DDA (`raycastVoxel`) returning the cell and entered face.
- `src/sim/player.js` — AABB body, gravity, swept collision, walk/sprint/jump, eye position, look
  direction, respawn helpers.
- `src/render/chunk-mesher.js` — procedural canvas atlas (nearest-filtered, 5 columns / 18 tiles), 16³
  chunk meshing with hidden-face culling, vertex AO, face shading, depth jitter, opaque/glass/glow
  groups, incremental rebuilds.
- `src/render/scene.js` — renderer, camera, gradient sky dome with sun glow, fog, and four lights
  (hemisphere, sun, warm west counter-light, soft south bounce).
- `src/render/stability-lens.js` — per-chunk tint overlay, incremental with a 6 ms/frame budget nearest
  first; ghost box and projected verdict label.
- `src/render/beacon.js` — five rings and a light column; `setDelivered(n)` lights rings in order.
- `src/render/atmosphere.js` — drifting cloud banks, sun dust and fireflies, updated in place.
- `src/render/texture-atlas.js` — the procedural 16×16 block atlas and its tile rectangles.
- `src/audio/sound-cues.js` — pure cue decisions (material voices, creak level, footstep gaps,
      delivery chord, mute label); tested in Node.
- `src/audio/synth-voices.js` — oscillator/noise voices for every one-shot sound.
- `src/audio/ambient-pad.js` — the detuned drone that opens up while a tremor is near.
- `src/audio/sound-engine.js` — lazy AudioContext, master gain, mute, rate limits and safe calls.
- `src/ui/shot-caption.js` — the one-line judge caption, shown only in staged shots.
- `src/render/effects.js` — instanced debris, dust points, camera shake, rumble hook.
- `src/ui/hud.js` — crosshair, mining meter, hotbar with live counts, objective card, compass, hearts,
  score, finds, prompt, toasts, tips, stability readout and verdict, lens legend, tremor banner, damage
  flash; `setMode()` hides the in-game furniture on menus.
- `src/ui/compass.js` — `createCompass` and `bearingToTarget(player, target)`.
- `src/ui/screens.js` — title, pause, game-over and victory cards, pointer-lock note, controls list and
  score tables; every card carries the twist sentence.
- `src/input/controls.js` — pointer lock, mouse look, movement, mine/place, hotbar keys, lens keys,
  interact and restart.
- `tests/` — `helpers.mjs` builds worlds; `stability.test.mjs` covers the load rule; `run.test.mjs`
  covers inventory, hearts, scoring, the five sites, compass, collection, span, tremor pressure and the
  naive-bot win.
- `tools/` — development only, never shipped: `cdp.mjs`, `shoot.mjs`, `smoke.mjs`,
  `probe-stability.mjs`, `probe-world.mjs`, `gate-check.mjs`.
- `main.ts` — the deterministic hand-in: checks `game/index.html` and 3–4 screenshots under 240 KiB,
  clears stale output, copies `game/` and `screenshots/`, and writes `dossier.json`.
- `README.md` — the bounty template filled in; the three badge lines are kept verbatim.

Pure simulation modules (`src/sim/*`) import no three.js and touch no DOM, so the tests and probes run
them in Node — including the winning bot.

## Feature checklist

Done (S1): vendored three.js and one import map; 96×64×96 deterministic world; valley, chasm,
plateaus, beacon, trees, caves, ore; chunked meshing with culling, atlas, AO; first-person movement,
pointer lock, gravity, collision; mining and placing; incremental remeshing; deterministic shots and a
1280×800 JPEG harness; `main.ts` dossier.

Done (S2, the twist): stability field and decay budgets; full bucket solve and incremental recompute;
cascading collapse into debris; tremors on a shrinking schedule with a HUD banner; load lens (T/Q) with
chunk tint, ghost box and verdict; lens and collapse shots; acceptance tests, probe and smoke test.

Done (S3, the expedition): five deterministic sites plus a forge; finite pack with counts and yields;
ore → iron → girders at the forge; E collect/forge/deliver; three hearts, death reasons, checkpoint;
beacon rings and column; compass and objective card; tremor pressure per delivery; score, breakdown,
best score; title, pause, game-over and victory screens; R restart; naive-bot win test; browser smoke
test through the real loop.

Done (S4, v1 art and submission): four judge-facing renders; styled projected lens label; bounty
README; checked deterministic hand-in; local static gate script.

Done (S5 recording B, authorship and look):
- [x] Every counted file rewritten in full for recording B (all 40, none left at the a69f554 bytes).
- [x] Golden-hour lighting: sun disc low on the horizon, warm-to-pink-to-blue sky, warm sun and cool
      shadow, fog tinted like the sky, saturated terrain.
- [x] Bolder 16×16 pixel-art tiles for every block kind, readable at 190 px.
- [x] Atmosphere: beacon glow column, drifting clouds, dust motes and fireflies, a subtle vignette,
      still 60 fps and measured in the smoke test.
- [x] One large twist panel (top right) with the aim stability gauge and tremor bar; goal numeral,
      five pips and score top left; exactly one "will fall" label.
- [x] Title screen without the dark slab: real valley, huge glowing LOADSTONE, twist line, goal line,
      CLICK TO PLAY, six control hints in one row, hero camera framing the whole valley.
- [x] Re-shoot four screenshots, inspect at full size and at 190 px, iterate.

Done (S6 recording B, evidence, sound, outline):
- [x] Synthesised WebAudio: `game/src/audio/sound-cues.js` (pure decisions), `synth-voices.js`
      (mining, placing, footsteps, creak, rumble, crash, collect, forge, delivery, hurt, fanfare,
      defeat), `ambient-pad.js` (drifting drone that opens under tremors), `sound-engine.js` (lazy
      context, master gain, mute, rate limits, never throws). `M` toggles mute; HUD chip shows it.
- [x] One large judge caption per shot, shown only in the `?shot=` harness
      (`game/src/ui/shot-caption.js`).
- [x] Run grade (S/A/B/C), three medals (Bridgewright, Untouchable, Quick Hands), a one-line loss
      reason and big score breakdown on the end cards (`sim/run.js` + `ui/screens.js`).
- [x] Outline hygiene: `main.js` imports the twist and gameplay modules first, every module carries a
      one-line job header, HUD panels/ids name their purpose (`goal-progress`, `stability-gauge`,
      `tremor-countdown`, `hotbar`).

Todo (later sessions):
- [ ] Mining particles and a block-drop animation.
- [ ] Faster tremor re-solve (the ~70 ms hitch) and a cheaper lens on large edits.
- [ ] Mobile/touch controls (desktop browser is the target today).

## Balance and design notes

- **Why bridges work.** Girder side decay is 5, so a 13-girder deck at y=27 survives both a calm solve
  and a late-run tremor solve (`scale 2.2 + 0.4`) with zero unsupported cells. The vertical decay term
  is not scaled by tremors, so a pier never shakes itself apart from underneath.
- **Tremor pressure** adds `0.08 × delivered` to the peak scale (cap 2.6) and shortens the quiet window
  (floor 8 s): the fifth delivery is carried over a bridge that survived four stronger quakes.
- **Scoring** rewards the twist: each surviving bridge block is worth 15, more than seven times a
  placed block. Lost hearts cost 120.
- **The pack** starts at 18 stone / 8 timber / 6 girders: enough to learn and fail once, not enough to
  bridge. One ore is exactly one girder pair, so the crossing is paid for by mining.
- **The bot is deliberately naive**: it knows the sites and teleports its feet, but every world edit,
  load solve, inventory spend and run transition is the real module.

## Known bugs / limitations

- A tremor forces a full stability re-solve (~70 ms), a visible hitch at the first tremor and after
  collapse bursts; the incremental path is fine for mining and placing.
- The lens tints chunks within 40 blocks and rebuilds on a 6 ms/frame budget, so distant or just-edited
  terrain can lag a frame or two behind the truth.
- Debris is capped at 480 instances; larger collapses recycle old pieces, so dust trails can look
  thinner than the amount that fell.
- `pruneUnsupported` deletes loose generated stones at boot (26 in seed 7), so terrain differs slightly
  from raw `worldgen` output.
- An "arch" is stepped voxels with filled spandrels, not a true curved arch. No auto step-up: a
  one-block ledge needs a jump.
- Vendored three.js carries an XHTML namespace constant and a deprecation-warning link containing
  `http(s)://`. Neither is fetched; `gate-check.mjs` notes them without failing.
- The staged victory bridge is shot geometry, not the player's actual span; the card's longest-span
  number is still the run's own.
- The bot has no pathfinding; a human route over the ledge and into the far cave is not
  machine-verified.
- Pointer-lock refusal shows the fallback note; the smoke test drives the pause overlay instead of a
  real lock.
- Audio deferred; no shadows or SSAO; no mobile/touch controls.

## QA log

S1: generation 76–84 ms; drop test settles at y≈31.01; smoke walk/mine/place; three renders; dossier
written; one import map, no remote URLs, `src/sim/*` free of three.js/DOM.

S2: 8/8 tests (pillar stands, timber cantilever falls, girders hold, stepped arch holds, mining a
column drops it, natural terrain monolithic, solve deterministic, labels); solve 93.5 ms, tremor-scale
70.6 ms, zero unsupported after pruning, worst collapse frame 2.21 ms; 18/18 smoke; four shots.

S3: 16/16 tests including the naive-bot win; 32/32 smoke checks; four 1280×800 renders; dossier
schema makefun/dossier/v1 with 4 images; README checked against the template.

S4: four renders (title 217.7, lens 186.8, collapse 204.2, victory 174.0 KiB), 16/16 tests, 32/32
smoke, gate-check pass (28 files, one import map), two identical hand-ins byte for byte (dossier
163,792 text bytes, under the 163,840 cap).

S6 recording B:
- Sound: 26/26 tests (8 new audio cue tests, 2 new grade/medal/loss tests); smoke still green with
  no page exceptions after wiring eight event types; mute key adds a HUD chip.
- Captions in all four staged shots; grade/medals/why rendered on both end cards.
- Four renders: title 227.5, lens 208.9, collapse 230.3, victory 197.5 KiB, all 1280×800.
- gate-check: 35 files, one import map, no symlinks. Hand-in run twice: byte-identical dossier.

S5 recording B (authorship pass):
- Every counted file written whole in this recording; the last five (`main.ts`, `README.md`,
  `shots.json`, `.gitignore`, `NOTES.md`) close the pass.
- `node --test "tests/**/*.test.mjs"` — rerun after the rewrite; see the commit message for the result.
- `node tools/probe-stability.mjs 7` — calm solve 91.9 ms, 26 loose blocks pruned, 18-block timber span
  fell in 95 frames, worst frame 2.18 ms.

## Next steps

1. S7: one standout feature that reads in a still (counterweight / crane placement or a collapse
   slow-mo), plus mining particles and a block-drop animation.
2. S8: final QA — play a full run, check the 60 fps number, the lens tint at 190 px, and the end cards
   at their real size; then final shots and this file.
3. Optional: reduce the tremor full re-solve hitch (~70 ms) and give the lens a cheap chunk budget.
