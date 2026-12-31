# TICKETS

Status legend: TODO / IN_PROGRESS / PASS / FAILED / BLOCKED. Proof is recorded from fresh local checks or CI runs.

Verified CI evidence: final web CI run `52926010172` (job `163857173766`, commit `d90af37`) — manifest regeneration + drift check, `tsc --noEmit`, Vite build, 26 Vitest tests and 7/7 Playwright E2E tests (desktop + 390×844 mobile) all PASS. Asset LOD CI run job `163840882481` PASS (Gate C-LOD 8/8, auto-commit `9dcfe85` updating LOD GLBs + regenerated `src/assets/manifest.ts`). Earlier asset CI evidence: run `52865808251` (job `163658605650`, commit `711425a`, auto-commit `8fbc487`).

## Phase 0 — Foundation
- [x] P0-T1 `PASS` | Build shared `tools/blender/lib/` (material, rig, anim, render QA, geometry) and `package.json` | Proof: CI run `52865808251` compileall + all 17 assets built and exported; `@gltf-transform/cli@4.5.1` installed from `package.json`.
- [x] P0-T2 `PASS` | Build `scripts/validate-assets.mjs` Gate C validator | Proof: raw report 17/17 PASS (only raw-size release warnings), final report 17/17 PASS with 0 warnings (`artifacts/gate-c-final.txt`).
- [x] P0-T3 `PASS` | Create `.github/workflows/assets-blender.yml` with Blender 5.2.6 cache, build, optimize, validate, contact sheets, artifact upload and guarded asset commit | Proof: run `52865808251` green end to end; artifact `raj-glb-bundle-contact-sheets` uploaded; auto-commit `8fbc487`.

## Phase 1 — First Playable Hero + City Kit
- [x] P1-T1 `PASS` | Build `raj` generator (Mystical Belt, spiky hair, saffron/navy tunic) | Proof: `public/assets/models/characters/raj.glb` 0.50 MB, 14,570 tris, 22 joints, 10 clips, PBR 4/4, emis 2.8x.
- [x] P1-T2 `PASS` | Build Mystic City modular kit (`temple_spire`, `city_blocks`, `destructible_pillar`, `city_props`) | Proof: final GLBs 0.59/0.93/0.21/0.83 MB, expected nodes preserved (3 blocks, intact + 8 Voronoi chunks, 8 props), 1 shared atlas material per file.
- [x] P1-T3 `PASS` | Push Phase 1 and inspect first CI run | Proof: visual QA sheets reviewed; plate scaling, emission, boots, pauldrons and lich fixes verified in latest sheets.

## Phase 2 — Hero Roster A
- [x] P2-T1 `PASS` | Build `mahi` | Proof: `mahi.glb` 0.42 MB, 14,570 tris, 26 joints, 10 clips, PBR 4/4.
- [x] P2-T2 `PASS` | Build `bhasma` | Proof: `bhasma.glb` 0.44 MB, 14,569 tris, 22 joints, 10 clips, PBR 4/4.
- [x] P2-T3 `PASS` | Build `kaka` (+ `Fly`, `DiveBomb`) | Proof: `kaka.glb` 0.56 MB, 14,570 tris, 32 joints, 12 clips (dark lens material tuned).
- [x] P2-T4 `PASS` | Build `makad_singh` (+ `Crawl`, `WebShot`) | Proof: `makad_singh.glb` 0.48 MB, 14,569 tris, 33 joints, 12 clips.
- [x] P2-T5 `PASS` | Build `naga` (+ `Slither`, `CoilCrush`) | Proof: `naga.glb` 0.51 MB, 10,774 tris, 21 joints, 12 clips, 16-bone spine + hood rig.

## Phase 3 — Heroes B + Bosses
- [x] P3-T1 `PASS` | Build `mayur` (+ `HypnoDance`) | Proof: `mayur.glb` 0.63 MB, 14,570 tris, 35 joints, 11 clips.
- [x] P3-T2 `PASS` | Build `avasta` | Proof: `avasta.glb` 0.57 MB, 14,569 tris, 31 joints, 10 clips.
- [x] P3-T3 `PASS` | Build `demon_scout` | Proof: `demon_scout.glb` 0.44 MB, 12,972 tris, 22 joints, 10 clips, scimitar + fanged head.
- [x] P3-T4 `PASS` | Build `asudhama` | Proof: `asudhama.glb` 0.50 MB, 12,972 tris, 31 joints, 10 clips, greatsword + cape.
- [x] P3-T5 `PASS` | Build `kaalicharan` | Proof: `kaalicharan.glb` 0.47 MB, 12,971 tris, 31 joints, 10 clips; lich skull face, crown and cowl issues fixed.
- [x] P3-T6 `PASS` | Build `vizukama` | Proof: `vizukama.glb` 0.49 MB, 12,972 tris, 32 joints, 10 clips, tail + twin arms.
- [x] P3-T7 `PASS` | Build `zohak` | Proof: `zohak.glb` 0.49 MB, 13,159 tris, 32 joints, 10 clips, shoulder serpents + crown.

## Phase 4 — CI Verification & Final QA
- [x] P4-T1 `PASS` | Verify `assets-blender.yml` passes for full roster and City kit, fix all CI failures, confirm optimized GLBs and QA sheets committed | Proof: runs `52855961476`, `52859363155`, `52861216969`, `52865808251` green; 17/17 Gate C final PASS with 0 warnings; 17 contact sheets committed under `artifacts/asset-sheets/`.

## Continuation Queue — Verified Assets (4cec007) → Live Playable Game

### Stage 1 — Typed Asset Manifest & Live Three.js r188 Viewer
- [x] S1-T1 `PASS` | Build `scripts/generate-manifest.mjs` typed manifest generator + `src/assets/manifest.ts` + drift check in `ci.yml` | Proof: CI run `52926010172` job `163857173766` — manifest regeneration + drift check green; Vitest manifest suite (17 assets, byte-size match, clips, capsule/camera/weakness) green; 4 LOD assets recorded.
- [x] S1-T2 `PASS` | Build `src/engine/AssetLoader.ts` (cached GLTFLoader + MeshoptDecoder, SkeletonUtils.clone, disposal registry) and `src/engine/RendererSetup.ts` (WebGPURenderer, AgX, procedural SkyMesh HDR env for sunset/day/night, PCF shadows, RenderPipeline bloom) | Proof: viewer desktop + 390×844 mobile E2E green on software WebGL2 fallback (job `163857173766`); `tsc --noEmit` + Vite build green; 26 Vitest tests green.
- [x] S1-T3 `PASS` | Build `?mode=viewer` interactive inspector + `window.__RAJ_DEBUG__` + Playwright viewer smoke test (Raj, Kaka, Kaalicharan, Temple Spire screenshots) | Proof: `viewer.spec.ts` green desktop + mobile (17 assets, clip cross-fade, 0.25–1.5× speed, sunset/day/night, skeleton/wireframe, 10-clone stress); screenshots `viewer-{raj,kaka,kaalicharan,temple_spire}-{desktop,mobile}.png` in CI artifact `raj-e2e-evidence`.

### Stage 2 — Mystic City World & Fixed-60Hz Rapier Controller
- [x] S2-T1 `PASS` | Assemble open-world Mystic City (`src/world/MysticCityBuilder.ts`) with InstancedMesh, jumpable sandstone rooftops, perimeter bounds, static Rapier colliders, breakable `destructible_pillar` spawners with 8 Voronoi Rapier debris chunks, 4s cleanup and `.dispose()`. | Proof: `game-modes.spec.ts` desktop + mobile green — pillar break spawns 8 debris chunks and returns to 0 after cleanup; city LOD kits load without errors in `game-heroes`; Gate C-LOD 8/8.
- [x] S2-T2 `PASS` | Build typed FSM third-person controller (`src/player/PlayerController.ts`) with Rapier `KinematicCharacterController` at fixed `1/60s`, coyote time, jump buffer, air dash, double jump, collision-aware SpringArm camera and AnimationMixer cross-fades. | Proof: `game-modes.spec.ts` desktop + mobile green (movement, jump, double jump, mid-run & mid-air quick-swap, landing); fixed-step scratch objects reused without per-step allocations.

### Stage 3 — Mystical Belt Radial Wheel, Mid-Combo Quick-Swap & VRAM Gate
- [x] S3-T1 `PASS` | Build `src/player/BeltSystem.ts` + radial hologram wheel UI with slow-motion time dilation, energy/cooldown logic, Master Control toggle, and mid-combo/mid-air quick-swap preserving velocity. | Proof: Vitest belt suite (7 cases: energy/cooldown/locked/master-control/slow-mo 0.25×/wheel angle) green; `game-modes` belt wheel open/close slow-mo + velocity-preserving swaps green desktop + mobile.
- [x] S3-T2 `PASS` | Rapier-safe capsule resizing on avatar swap, camera distance/FOV tween, Vitest + Playwright 20-swap VRAM stability gate (zero monotonic geometries/textures growth). | Proof: `game-heroes.spec.ts` green — 20 consecutive swaps keep asset registry geometries/textures constant and renderer geometries/textures non-growing after warm-up; Makad giant/mini form toggle rebuilds capsule/camera.

### Stage 4 — Pooled Combat VFX Kit & All 7 Canon Avatar Movesets
- [x] S4-T1 `PASS` | Build pooled `src/vfx/VfxManager.ts` (transformation flash + dual shockwave ring, bone-attached ribbon trails, instanced elemental particles, 45ms hitstop, directional camera shake, floating damage numbers). | Proof: pooled VFX active across all E2E gameplay (no page errors); `game-modes` victory/training shots show shockwaves/flash/particles/beam; `game-heroes` all moves cast.
- [x] S4-T2 `PASS` | Implement combat hitboxes/hurtboxes (`src/combat/CombatSystem.ts`) + full 4-move kits and traversal for Raj, Mahi, Bhasma, Kaka. | Proof: `game-heroes` desktop green — Raj/Mahi/Bhasma/Kaka each register 4 casts with matching HUD move names; Kaka flight toggle ascends in true 3D; Mahi pillar-breaking dash present in moveset unit tests.
- [x] S4-T3 `PASS` | Implement full 4-move kits and traversal for Makad Singh, Naga, Mayur, Avasta. | Proof: `game-heroes` desktop green — Makad Singh/Naga/Mayur/Avasta each register 4 casts with matching HUD move names; Makad mini ↔ giant scale/collider/camera toggles verified.

### Stage 5 — Enemy Squads, 4 Canon Bosses & Boss Intro Clips
- [x] S5-T1 `PASS` | Build pooled `demon_scout` AI (SkeletonUtils.clone) with patrol, chase, telegraphed strike rings, stagger, knockback, death dissolve. | Proof: pooled clones initialised at boot; `game-modes` desktop + mobile spawn a 3-scout squad and assert chase/telegraph FSM states; LOD geometry swap ready when manifest LODs exist.
- [x] S5-T2 `PASS` | Build multi-phase boss AI + telegraphed AoE attacks + boss HUD bar for Asudhama, Kaalicharan, Vizukama, Zohak. | Proof: `game-heroes` desktop green — all 4 bosses spawn, phase 2 and phase 3 transitions trigger at 40%/30% damage, defeat state reached; HUD boss bar assertion green in `game-modes`.
- [x] S5-T3 `PASS` | Build `src/cinematics/BossIntroDirector.ts` (skippable 2.5s spline camera intro, letterbox, title card, VFX flare + Web Audio roar, blend back to gameplay camera). | Proof: `game-modes` desktop + mobile green — Asudhama intro `.boss-intro.is-visible`, Space skip, 0.6s blend to gameplay, live boss damage, victory reward `Makad Singh`.

### Stage 6 — Modes, Mobile Touch HUD, Web Audio, LODs & Final Release
- [x] S6-T1 `PASS` | Implement Adventure (4 boss missions unlocking Master Control), Sandbox (Master Control + M Spawn & World menu), Training (respawning dummy, combo counter, live DPS, rapid ultimate), responsive mobile touch controls, minimap radar, procedural Web Audio. | Proof: `game-modes` desktop + mobile green across Adventure, Sandbox and Training; `game-mobile` desktop + 390×844 green (touch layer active, 10 touch buttons, joystick movement, touch cast, viewport fit); procedural Web Audio initialized without errors.
- [x] S6-T2 `PASS` | Add automated `--generate-lods` pass in `tools/blender/` + `assets-blender.yml` for `city_blocks`, `city_props`, `temple_spire`, `demon_scout`, wired to `THREE.LOD` in `MysticCityBuilder.ts`. | Proof: `assets-blender.yml` job `163840882481` green (7m39s), commit `9dcfe85`, `artifacts/gate-c-lods.txt` 8/8 PASS (50%/25% tri ratios, demon_scout 10 clips/22 joints preserved); manifest updated with LOD paths; `game-heroes` green with city LODs + explicit `updateLods` (`THREE.LOD` clusters/objects). 
- [x] S6-T3 `PASS` | Run non-blocking CI inspection, resolve `FIX-CI-*` failures, execute full Playwright E2E regression (desktop + 390×844 mobile, all 3 modes, all 8 playable heroes, boss intro + fight, 20-swap VRAM check), verify GitHub Pages deploy workflow | Proof: final `ci.yml` run `52926010172` job `163857173766` green (8m20s: manifest drift, tsc, Vite build, 26 Vitest, 7/7 Playwright tests across desktop + mobile); `deploy-pages.yml` build green and asserts `dist/index.html` + 17 GLBs (run job `163857393938`); live Pages deploy step non-blocking pending one-time repository Pages enablement (no Pages site exists; GITHUB_TOKEN lacks `createPagesSite` permission).

## Failure Ledger
- FIX-CI-1: `download.blender.org` returned 403 to GitHub runners -> mirror fallback list with browser User-Agent, SHA-256 verification and `actions/cache` tarball.
- FIX-CI-2: Blender `--python` exited 0 on script errors -> added `--python-exit-code 1`, per-asset city `--only <id>` loop and `test -f build/raw/<id>.glb` checks.
- FIX-CI-3: `_extra_rig` `KeyError: shoulder_x` -> use `shoulder_w`/`hip_w` landmarks.
- FIX-CI-4: `spike_geom` failed on Vector components inside curve tuples -> `_to_vec` handles Vector elements.
- FIX-CI-5: Spider eye data unpack ValueError -> unpack all 6 tuple values.
- FIX-CI-6: Naga `loft_path` NameError -> added missing import.
- FIX-CI-7: City `add_pot` signature mismatch -> accepts position Vector.
- FIX-CI-8: City tower `terracotta` alias NameError -> alias `terra`.
- FIX-ART-1: Unit-normalized plate outlines produced giant slabs -> added `unit_plate` scaling across characters and city medallions.
- FIX-ART-2: Emissive maps clipped to white -> lowered emission strengths to 2.6-3.0 (characters) and 2.2-2.6 (city).
- FIX-ART-3: Oversized pauldrons formed shelf slabs -> reduced pauldron table and offsets.
- FIX-ART-4: Boots sank into the floor -> reworked boot, heel counter, toe box and sole height.
- FIX-ART-5: Lich cowl hid the skull and crown spikes floated -> moved cowl behind skull, enlarged sockets/eyes/brow/nose/teeth, seated crown band on skull, switched skull to skin pattern.
- FIX-ART-6: Kaka sunglasses read as gold -> lowered lens metallic to 0.42 and raised roughness to 0.18.
- FIX-ART-7: Cloth weave produced horizontal bands -> replaced with folds + soft fbm and lowered Avasta aura emission.
- FIX-ART-8: City atlas warning compared texture count (4 PBR maps) -> validator now checks a single shared atlas material across nodes; Gate C final 0 warnings.
- FIX-CI-9: r188 `SkeletonHelper` has no `update()` and `@types/three` method typing mismatch on `getAssetState` -> use `updateMatrixWorld(true)` and `ReturnType<ViewerDebugApi['getAssetState']>`.
- FIX-CI-10: Production minifier shortened backend class names, failing renderer label assertion -> `resolveBackendLabel` uses `isWebGPUBackend`/`isWebGLBackend` flags with stable fallbacks.
- FIX-CI-11: 20-swap VRAM gate observed registry drop from 99 → 83 because earlier ability casts broke pillars and 4s debris cleanup ran during the swap loop -> reorder warm-up → VRAM gate → ability casts, add 500ms camera-settle warm-up; registry/renderer counts now non-growing across swaps.
- FIX-CI-12: Desktop Training ultimate cast timed out due to rAF-polling waitForFunction under software-rendered day-lighting PMREM rebuild/slow sim -> default mode transitions to sunset (reuse active PMREM), helper uses 100ms timer polling + 3.5s timeout with state diagnostics; CI retried second ultimate during 1.6s cooldown and passed.
