# LOADSTONE — build notes

A first-person 3D voxel sandbox for make.fun's "Make Minecraft (with a twist!)" bounty.
Twist, on every player-facing screen: **"Nothing floats: every block must hold its own weight."**
Session S1 built the playable foundation; the twist simulation itself is not implemented yet.

Read this file and `AGENT.md` first in any later session.

## Run it

- Play: `node serve.ts` then open http://localhost:8080 (seed random; `?seed=7` fixes it).
- Screenshots: `node tools/shoot.mjs` (title, play, depth) — writes `screenshots/1-title.jpg` etc.
- Browser smoke test: `node tools/smoke.mjs` (drives walking, mining, placing, gravity in headless Chrome).
- Simulation probe: `node tools/probe-world.mjs 7` (no browser: generation census, rays, player drop).
- Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`, then check `out/dossier.json`.

Controls: click to lock the pointer, WASD walk, Shift sprint, Space jump, mouse look, left click mine,
right click place, 1–6 or wheel pick a block, R return to spawn. Falling below the world respawns.

## Architecture map (all under `game/`; plain static ES modules, no build step)

- `index.html` — canvas, HUD markup styles, one import map (`three` → `./vendor/three.module.min.js`),
  boot-error banner. No remote fonts, no network.
- `vendor/three.module.min.js` — three.js r160 (MIT), vendored; `vendor/THREE-LICENSE.txt` beside it.
  Never edit either.
- `src/main.js` — boot, title/playing/paused phases, fixed 1/60 s loop, camera, highlight outline,
  mining/placing, dirty-chunk mesh updates, shot staging entry.
- `src/shots.js` — deterministic `?shot=title|play|depth` staging (fixed cameras and world edits:
  the half-built girder span).
- `src/sim/rng.js` — seeded PRNG (`createRng`, `hashSeed`), helpers `int/range/between/chance/pick/fork`.
- `src/sim/noise.js` — hand-written value noise (`createNoise`: `noise2`, `noise3`, `fbm2`, `fbm3`, `ridge2`).
- `src/sim/blocks.js` — the twelve block kinds (air, grass, dirt, stone, timber, girder, glass, lantern,
  ore, bedrock, leaf, bark) with colour, hardness, mass, span strength, texture slots; hotbar list.
- `src/sim/world.js` — 96×64×96 `Uint8Array` voxel storage, get/set, chunk dirty tracking, bounds rules.
- `src/sim/worldgen.js` — deterministic valley: mountains, levelled start/far plateaus, wide V-walled
  chasm with ore/crystal seams, caves, ore veins, heartstone lantern clusters, trees, beacon tower,
  spawn cairn; fills `world.info` (spawn, beacon, chasm, crystals).
- `src/sim/raycast.js` — voxel DDA (`raycastVoxel`), returns the hit cell and entered face.
- `src/sim/player.js` — AABB body, gravity, per-axis swept collision, walk/sprint/jump, eye position,
  look direction, respawn helpers.
- `src/render/chunk-mesher.js` — procedural canvas texture atlas (nearest-filtered, 13 tiles),
  16³ chunk meshing with hidden-face culling, vertex AO + face shading + per-voxel depth jitter,
  opaque / translucent glass / unlit glow groups, incremental rebuilds (`createChunkMeshManager`).
- `src/render/scene.js` — renderer, camera, gradient sky dome shader with sun glow, fog, sky/sun/fill lights.
- `src/ui/hud.js` — crosshair, mining meter, six-slot hotbar, title screen, pause note, hint, twist line.
- `src/input/controls.js` — pointer lock, mouse look deltas, movement keys, mine/place buttons, hotbar keys.
- `tools/` — development only, never shipped: `cdp.mjs` (Chrome/CDP helper), `shoot.mjs`, `smoke.mjs`,
  `probe-world.mjs`.

Pure simulation modules (`src/sim/*`) import no three.js and touch no DOM or browser globals, so
`tools/probe-world.mjs` runs them in Node.

## Feature checklist

Done (S1):
- [x] three.js r160 vendored + import map; starter 2D modules deleted.
- [x] 96×64×96 voxel world with dirty-chunk tracking, deterministic seed-7 world.
- [x] Mountain valley, wide stepped chasm, both plateaus, beacon tower, trees, caves, ore, glowing
      heartstone crystal clusters, chasm seam glints.
- [x] Chunked meshing with face culling, procedural atlas, vertex AO/shading, glass and glow groups.
- [x] First-person movement: pointer lock, mouse look, WASD, sprint, jump, gravity, AABB collision.
- [x] Mining with per-block hardness and hold time; placing with reach, collision and self-overlap guard.
- [x] Six-slot hotbar, crosshair, mining meter, target outline, title and pause screens.
- [x] Incremental remeshing: only chunks reported dirty by the world are rebuilt (verified in browser).
- [x] Deterministic shot scenes (`title`, `play`, `depth`) and a 1280×800 JPEG harness under 240 KB.
- [x] `main.ts` hand-in writes `out/dossier.json`; `.gitignore` for `out/`, `node_modules/`.

Todo (next sessions):
- [ ] The twist: weight/span rules using `mass` and `span`, support search, sag/collapse, HUD readout.
- [ ] A build goal across the chasm (reach the beacon, light it) and a fail/respawn consequence.
- [ ] Sounds (own, generated with WebAudio), mining particles, block-drop animation.
- [ ] Save/undo, block inventory counts instead of infinite palette, ore collection.
- [ ] More shots (a build working, a collapse) and update `shots.json`.

## Known bugs / limitations

- No twist simulation yet: blocks placed in mid-air stay there; `mass`/`span` are data only.
- No inventory: the six hotbar blocks are unlimited; mined ore does not do anything.
- Chasm walls carry generated ore/crystal blocks embedded in stone; at some angles they can look
  detached even though every one of them has solid stone behind it.
- No shadows or SSAO; depth reads from vertex AO and per-voxel depth shading only.
- Pointer lock can be refused (headless or after Esc); the game then shows paused, and the smoke test
  drives the pause overlay to continue.
- No auto step-up: a one-block ledge needs a jump.
- Audio deferred; no mobile/touch controls (desktop browser is the target).

## QA log

S1 (this session):
- `node tools/probe-world.mjs 7` — generation 76–84 ms; spawn (22.5, 31, 48.5) on solid grass;
  chasm profile at z=48 shows the V walls (tops 18/14/10/6 down to floor 4) and far rim at x=58;
  drop test settles the player at y≈31.01 on the ground.
- `node tools/smoke.mjs` — all checks pass in headless Chrome: world boots, title screen, no exceptions,
  title click → playing, W moved 5.70 blocks, mining clears the block underfoot and the player drops,
  152 chunk rebuilds after edits (144 initial + 8 dirty), digit slot selection, placing adds exactly one
  solid block, gravity settles at the column top (y 31.01 vs top 30).
- `node tools/shoot.mjs title play depth` — three real renders, each exactly 1280×800 and ≤ 240 KB
  (227.2 / 186.7 / 190.5 KiB at quality 90/84/90). Reviewed by eye: title looks down the gorge with the
  span and beacon, play stands on the girder span over the gap, depth looks along the canyon floor with
  crystal glints and a lantern.
- `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — `out/dossier.json` written (schema
  makefun/dossier/v1, 14 sources / 89,312 bytes of source text, 3 images, two vendored three.js files).
- Constraint checks: one import map, no `http(s)://`, CDN, `@import` or `url()` references anywhere in
  `game/`; `src/sim/*` has no three.js/DOM/window references; `vendor/makefun-game.ts` untouched.

## Next steps

1. S2: design the weight rule (support graph, span budget per block kind, sag before collapse) in a new
   pure module `src/sim/gravity.js`/`support.js`, test it in Node, then wire it to the loop and HUD.
2. Make crossing the chasm the goal: light the far beacon, with the span collapsing if unsupported.
3. Add mining particles, place/mine sounds, and a build/undo affordance; then new shots for the twist.
