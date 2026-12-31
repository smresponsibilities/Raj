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

## Pending jobs

- GitHub Actions: `ci.yml` (manifest drift, tsc, build, Vitest, Playwright desktop + mobile) on commit `80e401b` after test-only fixes (backend label + VRAM gate isolation).
- GitHub Actions: `assets-blender.yml` LOD pass completed green and auto-committed `9dcfe85` (8/8 Gate C-LOD PASS, LOD GLBs + regenerated manifest + `artifacts/gate-c-lods.txt`).
- User action: enable GitHub Pages (Settings → Pages → Source: GitHub Actions) for live deploy verification; `deploy-pages.yml` build passes and deploy step is non-blocking.

## Known risks to verify

- Game E2E steps after the initial sandbox assertion (jump/double jump, belt slow-mo wheel, quick-swap momentum, pillar debris cleanup, boss intro/fight/training) will run for the first time on commit `80e401b`; watch for assertion mismatches in the next CI run.
- `deploy-pages` is non-blocking until Pages is enabled; repository has no Pages site yet.
