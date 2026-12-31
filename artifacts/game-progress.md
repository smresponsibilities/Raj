# Game Progress

## Intent & constraints

- Continue from verified assets (`4cec007`) to a live playable game without regenerating existing GLBs unless needed (Stage 6 LOD generation is the only asset pipeline change).
- Strict locks: `three@0.188.0` exact, `@dimforge/rapier3d-compat@0.21.0`, WebGPURenderer + WebGL2 fallback, AgX, Timer (no Clock), HDRLoader helper, PCFShadowMap, GLTFLoader + MeshoptDecoder, SkeletonUtils clones, RenderPipeline + BloomNode (no removed r188 passes), fixed 1/60s Rapier timestep + render interpolation, BASE_URL-prefixed assets, DPR caps.
- iOS FreeMilk workspace: no shell; verification is GitHub Actions + local-free reasoning; push atomically per stage.

## Completed work

- Stage 1: `scripts/generate-manifest.mjs`, typed `src/assets/manifest.ts`, `ci.yml` drift check; `AssetLoader`, `DisposalRegistry`, `RendererSetup` (sky/IBL/shadows/bloom); `?mode=viewer` inspector; Playwright viewer spec + screenshots; desktop smoke passed on CI.
- Stage 2: `MysticCityBuilder` (Golden Temple Plaza, instanced skyline, five jumpable rooftops, water pool, destructible pillars + 8 Rapier Voronoi chunks with 4s cleanup, THREE.LOD wiring), `PhysicsWorld`, `InputController`, `SpringArm`, `AnimationRig`, `PlayerController` FSM.
- Stage 3: `BeltSystem` radial slow-mo wheel, quick-swap, Master Control, capsule rebuild via `PhysicsWorld.rebuildCapsule`, camera distance/FOV tween, VRAM gate test.
- Stage 4: pooled `VfxManager`, `CombatSystem` (projectiles/effects/hitboxes), all 8 hero 4-move kits + traversals, `CombatRules`.
- Stage 5: pooled `EnemyManager` demon scouts with telegraphed strikes/dissolve, `BossManager` 4 bosses × 3 phases × telegraphed AoE/dash/volley/summon, `BossIntroDirector` skippable spline intro with blend.
- Stage 6: `Hud` (hero/boss bars, radar, combo/DPS, belt wheel, menus, results, spawn menu, touch controls), `AudioEngine` procedural Web Audio, `Game` mode orchestration + save data + debug API; `tools/blender/lod_gen.py` + `scripts/validate-lods.mjs` + `assets-blender.yml` LOD pass; E2E specs for modes, heroes/VRAM/bosses and mobile; docs.

## Completed — final green evidence

- Final `ci.yml` run `52926010172` (job `163857173766`, commit `d90af37`, 8m20s) PASS: manifest regeneration + drift check, `tsc --noEmit`, Vite build, 26 Vitest tests, 7/7 Playwright E2E tests (desktop + 390×844 mobile) and evidence artifact `raj-e2e-evidence`.
- `assets-blender.yml` LOD pass job `163840882481` PASS → commit `9dcfe85` (Gate C-LOD 8/8: LOD1/LOD2 for `temple_spire`, `city_blocks`, `city_props`, `demon_scout`; manifest updated).
- `deploy-pages.yml` build job PASS (dist/index.html + 17 GLBs verified); deploy step non-blocking until repository Pages is enabled once by the user.

## Remaining user action

- Enable GitHub Pages: repo Settings → Pages → Source: GitHub Actions. Then the live site deploys at https://smresponsibilities.github.io/Raj/ (preview works immediately with the Run button; `?mode=viewer` opens the asset inspector).
