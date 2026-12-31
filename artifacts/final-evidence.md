# Final Evidence — MY NAME IS RAJ (Verified Assets → Live Playable Game)

## Outcome

The 17 optimized GLBs from `4cec007` now drive a complete Three.js r188 + Rapier 0.21 action game with a typed asset manifest, `?mode=viewer` inspector, Golden Temple Plaza world, fixed-60Hz character controller, Mystical Belt slow-motion wheel/quick-swap, pooled combat VFX, all 8 hero 4-move kits + traversals, pooled demon scout squad, 4 three-phase bosses, skippable boss intro director, Adventure/Sandbox/Training modes, responsive touch HUD, minimap radar, procedural Web Audio, and Blender-generated LOD1/LOD2 variants wired to `THREE.LOD`.

## Verified CI evidence

- **Final web CI** (`ci.yml`, commit `d90af37`, run `52926010172`, job `163857173766`, 8m20s): **PASS** — manifest regeneration + drift check, `tsc --noEmit`, Vite production build, 26 Vitest unit tests and 7/7 Playwright E2E tests (desktop + 390×844 mobile). Artifact: `raj-e2e-evidence` (screenshots under `artifacts/e2e/`).
- **LOD asset pass** (`assets-blender.yml`, run job `163840882481`, 7m39s green): rebuilt all 17 source GLBs, generated `temple_spire`, `city_blocks`, `city_props`, `demon_scout` LOD1/LOD2 at 50% / 25% triangles, Gate C-LOD 8/8 PASS (clips 10 / joints 22 preserved on `demon_scout`), committed as `9dcfe85` with updated `src/assets/manifest.ts` and `artifacts/gate-c-lods.txt`.
- **Earlier runtime evidence**: desktop + mobile viewer smoke passed on software WebGL2 fallback under r188 WebGPURenderer (run `52919024262`); run `52923195808` passed `game-heroes` (all heroes, VRAM gate, bosses), mobile `game-modes` (full mode loop incl. boss intro/fight/training), `game-mobile` both viewports and both viewer suites.

## Automated coverage

- **Vitest (26 tests / 4 files)**: manifest integrity + byte-size match, math/RNG/capsule/radar helpers, combat damage/weakness/crit + belt rules + all 8 moveset tables, Mystical Belt swap/cooldown/master-control/slow-mo/wheel selection.
- **Playwright desktop (1280×800)**:
  - `viewer.spec.ts`: 17-asset picker, clip cross-fade + 0.25×–1.5× speed, Sunset/Day/Night, skeleton + wireframe toggles, Spawn 10 Clones stress, screenshots of Raj, Kaka, Kaalicharan, Temple Spire.
  - `game-heroes.spec.ts`: all 8 heroes × 4 moves with matching HUD labels; Kaka flight ascend; Makad mini ↔ giant; 20-swap VRAM gate (registry constant, renderer geometries/textures non-growing); all 4 bosses spawn, phase 2/3, defeat.
  - `game-modes.spec.ts`: menu → Sandbox as Kaka → movement → jump/double jump → belt wheel 0.25× slow-mo → mid-run & mid-air quick-swap with velocity preserved → Spawn & World squad → breakable pillar (8 Voronoi Rapier chunks, 4s cleanup) → Adventure Asudhama intro/skip/live hit/victory reward → Training dummy, ultimate, combo, DPS, rapid ultimate.
  - `game-mobile.spec.ts`: desktop dock input + layout fit.
- **Playwright mobile (390×844, touch)**:
  - `game-modes.spec.ts`: same full menu → sandbox → belt → pillars → boss intro/fight → training regression at 390×844.
  - `game-mobile.spec.ts`: touch layer active, 10+ touch buttons, joystick drag moves player, touch Strike casts, no horizontal overflow, HUD clusters inside viewport.
  - `viewer.spec.ts`: mobile layout viewer smoke.
- **Screenshots captured** (uploaded in `raj-e2e-evidence`): `menu`, `belt-wheel`, `boss-intro`, `boss-fight`, `victory`, `training`, `sandbox-vram`, `mobile-hud`, `viewer-{raj,kaka,kaalicharan,temple_spire}` for both desktop and mobile projects.

## Engine lock compliance

- `three@0.188.0` exact, `@dimforge/rapier3d-compat@0.21.0` pinned.
- `WebGPURenderer` with `await renderer.init()`, automatic WebGL2 fallback, `AgXToneMapping`, `Timer` (no `Clock`), `SkyMesh` + `PMREMGenerator` environment (procedural sunset/day/night), optional `HDRLoader` helper, `PCFShadowMap`, `GLTFLoader` + `MeshoptDecoder`, `SkeletonUtils.clone` for pooled enemies, `RenderPipeline` + BloomNode; no removed r188 passes.
- Rapier fixed `1/60s` timestep with render interpolation, kinematic character controller, capsule rebuilds on swap/form change, convex-hull Voronoi debris.
- Asset URLs prefixed with `import.meta.env.BASE_URL` (Vite `base: './'`); DPR capped (2 desktop, 1.5 touch, 1 automation); clouds disabled on touch/automation for software-GL CI.
- Reused scratch vectors/objects in hot fixed/render loops; pooled projectiles, VFX meshes, particles, trails, damage numbers and pooled enemy slots.

## Design & operations docs

- [Game design & engineering brief](../docs/GAME_DESIGN.md)
- [Asset pipeline README](../README.md)
- [Research log](../docs/RESEARCH_LOG.md)
- [Ticket queue & proofs](../TICKETS.md)
- [Handoff notes](../HANDOFF.md)
- [Progress tracker](game-progress.md)

## Controls

Desktop: WASD move · Shift sprint · Space jump/double jump · E dash · G flight/form/traverse · J/LMB attack · K/RMB heavy · F special · R ultimate · Q/Tab Mystical Belt wheel · V quick-swap · T Master Control · M Spawn & World (Sandbox) · P/Esc pause. Touch: left joystick, right action grid (Strike, Jump, Heavy, Belt, Special, Ultimate, Dash, Flight/Form, Sprint, Menu).

## Known limitations

- **GitHub Pages live deploy**: repository has no Pages site and `GITHUB_TOKEN` could not create one (`Resource not accessible by integration`). `deploy-pages.yml` builds and verifies `dist` on every push; the user must enable Pages once (GitHub → Settings → Pages → Source: GitHub Actions). The deploy step is non-blocking until then.
- **LOD scope**: LOD1/LOD2 generated for `temple_spire`, `city_blocks`, `city_props` and `demon_scout` as specified by the execution queue (not every hero); city kits use `THREE.LOD` (cluster instancing + object LODs), `demon_scout` swaps LOD geometry in place while keeping one skeleton/mixer.
- **Boss intro clips**: `BossIntroDirector` performs the 2.5s spline camera, letterbox, title card, flare/roar and 0.6s blend using each boss's `Transform`/`Idle` clips; no new Blender `Intro` clips were authored (not in the execution queue).
- **Native WebGPU**: CI runs Chromium software WebGL2; the same WebGPURenderer/TSL pipeline is used for native WebGPU browsers, where cloud skies and higher DPR caps (2 / 1.5) activate automatically.
