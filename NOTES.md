# LOADSTONE — build notes

A first-person 3D voxel sandbox for make.fun's "Make Minecraft (with a twist!)" bounty.
Twist, on every player-facing screen: **"Nothing floats: every block must hold its own weight."**

Session S1 built the playable foundation; S2 (this session) added the twist simulation, the stability
lens, collapsing debris, tremors, damage, and the acceptance tests.

Read this file and `AGENT.md` first in any later session.

## Run it

- Play: `node serve.ts` then open http://localhost:8080 (seed random; `?seed=7` fixes it).
- Screenshots: `node tools/shoot.mjs title lens collapse depth` — writes `screenshots/1-title.jpg` etc.
- Browser smoke test: `node tools/smoke.mjs` (walks, mines, places, checks the world holds up at boot).
- Simulation tests: `node --test "tests/**/*.test.mjs"` (plain Node, no browser, no three.js).
- Simulation probe: `node tools/probe-stability.mjs 7` (solve timings, span budgets, collapse frame cost).
- Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, then check `out/dossier.json`.

Controls: click to lock the pointer, WASD walk, Shift sprint, Space jump, mouse look, left click mine,
right click place, 1–6 or wheel pick a block, **T toggle the stability lens, Q hold to peek at it**,
R return to spawn.

## Architecture map (all under `game/`; plain static ES modules, no build step)

- `index.html` — canvas, HUD markup (stability bar, lens legend, tremor banner, health, damage flash),
  styles, one import map (`three` → `./vendor/three.module.min.js`), boot-error banner. No network.
- `vendor/three.module.min.js` — three.js r160 (MIT), vendored; `vendor/THREE-LICENSE.txt` beside it.
  Never edit either.
- `src/main.js` — boot, title/playing/paused phases, fixed 1/60 s loop, camera, highlight outline,
  mining/placing, dirty-chunk mesh updates, stability recompute on edits, collapse → debris/effects/HUD
  wiring, tremor refresh, lens sync, camera shake, shot staging entry.
- `src/shots.js` — deterministic `?shot=title|lens|collapse|depth` staging (fixed cameras, world edits:
  the half-built girder span, the 9-girder + 1-timber lens demo, the collapsing span).
- `src/sim/rng.js` — seeded PRNG (`createRng`, `hashSeed`), helpers `int/range/between/chance/pick/fork`.
- `src/sim/noise.js` — hand-written value noise (`createNoise`: `noise2`, `noise3`, `fbm2`, `fbm3`, `ridge2`).
- `src/sim/blocks.js` — the twelve block kinds (air, grass, dirt, stone, timber, girder, glass, lantern,
  ore, bedrock, leaf, bark) with colour, hardness, mass, span strength, texture slots; hotbar list.
- `src/sim/world.js` — 96×64×96 `Uint8Array` voxel storage, get/set, `natural` flag per voxel (set by
  generation, cleared by player edits), chunk dirty tracking, bounds rules.
- `src/sim/worldgen.js` — deterministic valley: mountains, levelled plateaus, V-walled chasm with ore
  and crystal seams, caves, ore veins, lantern clusters, trees, beacon tower, spawn cairn.
- `src/sim/stability.js` — **the twist.** A `Uint8Array` stability field 0..100. Bedrock and y=0 are
  anchors; every other block loses budget per kind and per direction (`SUPPORT_DECAY`, e.g. timber is
  cheap above/below but weak sideways, girder the reverse). Natural terrain decays 0 below and at most
  2 sideways/above, so generated land is one monolithic solid; player blocks obey real span budgets.
  Solved with a bucket-queue (Dial) flood — ~94 ms for the whole world — plus an incremental
  `recomputeStability` that only floods changed cells and their dependents. Anything below 1 is
  unsupported. Exports `predictStability`, `stabilityLabel`, `stabilityVerdict`, `pruneUnsupported`.
- `src/sim/collapse.js` — turns unsupported blocks into falling debris in budgeted steps (220 blocks per
  step), gravity for debris, player damage on hits, rubble that only re-places where it would hold and
  shatters otherwise (no fall/place loops), deterministic per-step stats.
- `src/sim/tremors.js` — quake schedule (first at 50 s, interval shrinks 4 s to a floor of 18 s, 6 s
  duration), `tremorBanner`, `force()`/`calm()` flags for shots and tests.
- `src/sim/raycast.js` — voxel DDA (`raycastVoxel`), returns the hit cell and entered face.
- `src/sim/player.js` — AABB body, gravity, per-axis swept collision, walk/sprint/jump, eye position,
  look direction, `health`, respawn helpers.
- `src/render/chunk-mesher.js` — procedural canvas texture atlas (nearest-filtered, 13 tiles),
  16³ chunk meshing with hidden-face culling, vertex AO + face shading + per-voxel depth jitter,
  opaque / translucent glass / unlit glow groups, incremental rebuilds.
- `src/render/scene.js` — renderer, camera, gradient sky dome shader with sun glow, fog, lights.
- `src/render/stability-lens.js` — the lens: a separate per-chunk tint overlay with vec4 vertex colours
  (subtle tint when safe, strong red when failing), rebuilt incrementally with a 6 ms per-frame budget,
  nearest chunks first; a ghost box and a projected text label for the aimed cell. Shots call
  `lens.rebuild` synchronously so the tint is complete at capture.
- `src/render/effects.js` — instanced debris mesh, dust points, camera shake, rumble hook.
- `src/ui/hud.js` — crosshair, mining meter, hotbar, title/pause, hint, twist line, stability readout bar
  and verdict text (coloured), lens legend, tremor banner, health bar, damage flash.
- `src/input/controls.js` — pointer lock, mouse look, movement keys, mine/place buttons, hotbar keys,
  `onToggleLens` (T), `isPeeking()` (Q held).
- `tests/` — required acceptance tests (`.mjs`, run with plain `node --test`): `helpers.mjs` builds a
  small world; `stability.test.mjs` covers pillar, cantilever, arch vs slab, mining the base of a
  column, natural monolith, determinism, and labels.
- `tools/` — development only, never shipped: `cdp.mjs`, `shoot.mjs`, `smoke.mjs`, `probe-stability.mjs`.

Pure simulation modules (`src/sim/*`) import no three.js and touch no DOM or browser globals, so the
tests and `tools/probe-stability.mjs` run them in Node.

## Feature checklist

Done (S1):
- [x] three.js r160 vendored + import map; 96×64×96 voxel world, deterministic seed-7 world.
- [x] Valley, chasm, plateaus, beacon tower, trees, caves, ore, glowing crystals.
- [x] Chunked meshing with culling, procedural atlas, vertex AO/shading, glass and glow groups.
- [x] First-person movement, pointer lock, gravity, AABB collision.
- [x] Mining (hardness/hold time) and placing (reach, collision, self-overlap guard).
- [x] Six-slot hotbar, crosshair, mining meter, target outline, title and pause screens.
- [x] Incremental remeshing from world dirty tracking.
- [x] Deterministic shot scenes and a 1280×800 JPEG harness under 240 KB.
- [x] `main.ts` hand-in writes `out/dossier.json`.

Done (S2, the twist):
- [x] Stability field + per-kind/per-direction decay budgets; bedrock/ground anchors; monolithic
      natural terrain; span budgets for player builds.
- [x] Full bucket-queue solve and incremental recompute on every mine/place; shoots loose generated
      stones at boot (`pruneUnsupported`) so the world starts with nothing floating.
- [x] Cascading collapse into gravity-driven debris with a per-step budget, rubble that only settles
      where it holds, shatter otherwise; player damage and respawn.
- [x] Tremors on a shrinking schedule, with a HUD banner and a stronger decay scale while active.
- [x] Stability lens (T toggle, Q peek): per-chunk tint, ghost box, projected verdict label.
- [x] HUD stability readout with verdict colours, lens legend, health bar, damage flash.
- [x] Shot scenes `lens` and `collapse`; four hand-in screenshots (title, lens, collapse, depth).
- [x] Acceptance tests in `tests/` plus a Node probe and 18 browser smoke checks.

Todo (next sessions):
- [ ] A build goal across the chasm (reach and light the beacon) with a win state.
- [ ] Sounds (own, generated with WebAudio), mining particles, block-drop animation.
- [ ] Save/undo, block inventory counts instead of an infinite palette, ore collection.
- [ ] Faster tremor re-solve (the ~70 ms hitch) and a cheaper lens on large edits.

## Known bugs / limitations

- A tremor forces a full stability re-solve, which costs ~70 ms — a visible hitch at the first tremor
  and after each collapse burst. The incremental path is fine for mining/placing.
- The lens tints chunks within a 40-block radius of the player and rebuilds on a 6 ms/frame budget, so
  distant or just-edited terrain can lag a frame or two behind the truth.
- Debris is capped at 480 instances; a larger collapse recycles old debris, so the dust trails can look
  thinner than the amount that actually fell.
- `pruneUnsupported` deletes loose generated stones at boot (26 in seed 7). The world is then stable,
  but the terrain is slightly different from what `worldgen` alone produces.
- An "arch" is simulated as stepped voxels with filled spandrels, not true curved arches, so a wide arch
  needs the same budget as a filled slab of the same height.
- No inventory: the six hotbar blocks are unlimited; mined ore only leaves a hole.
- No shadows or SSAO; depth reads from vertex AO and per-voxel shading only.
- Pointer lock can be refused (headless or after Esc); the game then shows paused and the smoke test
  drives the pause overlay to continue.
- No auto step-up: a one-block ledge needs a jump.
- Audio deferred; no mobile/touch controls (desktop browser is the target).

## QA log

S1:
- `node tools/probe-world.mjs 7` — generation 76–84 ms; spawn (22.5, 31, 48.5) on solid grass; chasm
  profile and far rim as designed; drop test settles at y≈31.01.
- `node tools/smoke.mjs` — all checks pass in headless Chrome (walk 5.70 blocks, mining, 152 chunk
  rebuilds after edits, placing, gravity).
- `node tools/shoot.mjs title play depth` — three real renders, 1280×800, ≤ 240 KB.
- `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — `out/dossier.json` (schema
  makefun/dossier/v1, 14 sources, 3 images).
- Constraint checks: one import map, no remote URLs in `game/`, `src/sim/*` free of three.js/DOM,
  `vendor/makefun-game.ts` untouched.

S2 (this session):
- `node --test "tests/**/*.test.mjs"` — 8/8 pass: bedrock pillar stands; a 12-block timber cantilever
  loses support and falls; a girder cantilever holds; a stepped arch holds where a flat timber slab
  fails; mining a column's base drops everything above it; generated terrain is one monolith (no block
  below 100 after one solve); the solve is deterministic across runs; labels map ranges correctly.
- `node tools/probe-stability.mjs 7` — calm full solve 93.5 ms (284k queue visits), tremor-scale solve
  70.6 ms, zero unsupported blocks after `pruneUnsupported` (26 pruned), timber span fell at 18 blocks,
  worst measured collapse frame 2.21 ms.
- `node tools/smoke.mjs` — 18/18 checks pass, including "nothing floats at boot" (284,039 solid voxels,
  26 pruned), lens toggle (21,609 tinted faces), budgeted lens frame 6.5 ms, a deliberately placed
  floating block falls on its own, and the tremor banner appears with decay scale 2.2.
- `node tools/shoot.mjs title lens collapse depth` — four real renders, each exactly 1280×800 and under
  240 KB (title 226.0, lens 190.6, collapse 229.4, depth 192.0 KiB). Reviewed by eye: the collapse shot
  shows the girder span folding into dust mid-tremor, the lens shot tints the girders and shows the
  timber span in red with its verdict label.
- `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — `out/dossier.json` written (schema
  makefun/dossier/v1, 4 images, source list updated for the new modules and tests).
- Constraint checks re-run: one import map, no `http(s)://`, CDN, `@import` or `url()` in `game/`,
  `src/sim/*` imports no three.js and touches no DOM, `vendor/makefun-game.ts` unmodified.

## Next steps

1. Make crossing the chasm the goal: light the far beacon; a stable build is the only way over.
2. Kill the tremor hitch by spreading a full re-solve over frames (or an incremental scale pass).
3. Add mining particles, generated place/mine sounds, and a build/undo affordance; refresh the shots.
