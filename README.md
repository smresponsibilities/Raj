# MY NAME IS RAJ — 3D Asset Pipeline + Mystic City Action Game

100% free, zero-API-key, deterministic 3D asset production pipeline (Blender 5.2 LTS + `@gltf-transform/cli@4.5.1`) and a playable Three.js r188 + Rapier3D action game built from the verified 17 GLBs, now on the **V4 Visual Emergency Reset** edition: visible sunset sky dome + linear horizon fog, 13.75° third-person action camera, zero-overlap layered mobile HUD, 6-button radial touch arc, canon multi-angle character rebuilds with 6-angle turnaround sheets, and strict anti-grey-void / HUD-overlap Playwright gates with six live in-game camera angles in `/audit/`.

- **Play the game:** https://shivammahajan.com/Raj/ (also https://smresponsibilities.github.io/Raj/)
- **Live visual audit gallery (desktop 1280×720 + mobile 390×844):** https://shivammahajan.com/Raj/audit/
- **Audit preview branch:** the deploy workflow publishes compressed WebP thumbnails (≤ 80 KB) + a telemetry README to the orphan `audit-preview` branch for instant viewing in the GitHub mobile app.

## Game

- **Adventure**: 4 boss missions (Asudhama → Kaalicharan → Vizukama → Zohak) unlocking heroes, Master Control and Mahashakti Ascended. Zohak's final phase tears open the Demon Eclipse.
- **Sandbox**: all 8 heroes, Master Control, `M` Spawn & World menu (spawns, lighting, 3 weather presets, VS Battle arena, side quests), destructible Voronoi pillars, market stalls, wooden crates and boulders.
- **Training**: respawning dummy, combo counter, live DPS and rapid ultimates.
- **Viewer**: `?mode=viewer` interactive inspector for every character and city kit (clip cross-fade, 0.25×–1.5× speed, skeleton/wireframe, 10-clone stress, HUD stats).
- **V2 combat & traversal**: target lock-on (`F`), step-back dodge (`Ctrl`) with perfect-dodge 0.25× slow-mo + counter-strike, guard/parry (`X`) shockwave, air launchers & juggle combos, cinematic ultimate camera.
- **Mahashakti Ascended forms (`U`)**: heightened scale, orbiting runes + aura and upgraded movesets for every hero; Sandbox/Training unlock immediately, Adventure unlocks after Zohak.
- **Canon belt mechanics**: cinematic transformation sequence, toggleable instant quick-swap, active-form timer with pulsing warning + revert, optional 15% mistransformation glitch (Settings/Sandbox).
- **Photo & 9:16 YT Shorts Director (`P`)**: freeze-frame or 0.2× slow-mo, orbit/dolly free-cam, 9:16 mask, hide-HUD, 1-tap PNG snapshot, and 1-tap **Record Clip** (canvas + AudioEngine SFX via `MediaRecorder`, MP4 on iOS Safari / WebM fallback) with live timer and Save/Share.
- **V3 engine & iOS**: async `renderer.compileAsync()` shader pre-warm across city, all 8 heroes and VFX pools with loading progress; r188 `GPUTimer` frame-ms telemetry (graceful `null`); TSL depth-faded soft particles on Desktop/High only; physical clearcoat Temple Kund water; iOS-safe touch/overscroll/safe-area CSS; Settings toggles for Renderer (Auto WebGPU / Compatibility WebGL2) and Resolution Scale (0.75x / 1.0x / Native); portrait + landscape adaptive touch arc.
- **Audit mode (`?mode=audit`, linked from the viewer top bar)**: bundled Blender 6-angle turnaround sheets (`public/audit-sheets/`) plus an in-browser **Capture Live Gallery** runner that renders 6 live scenes with telemetry and PNG downloads, and a `/audit/` gallery that includes six V4 live-angle gameplay captures.
- **AI vs AI Battle Arena** (Sandbox `M` → VS Battle): pick Team A vs Team B (hero/boss/squad, Normal/Ascended), watch autonomous combat with spectator free-cam, 9:16 framing, split health bars and winner banner.
- **Living city**: Temple Kund & canal with animated water, 4 side quests (Rooftop Speed Rings, Villager Rescue, Mini-Boss Bounty, Pillar Smash Blitz), ambient guards & floating lanterns, dynamic weather (Clear / Monsoon Rain / Demon Eclipse), pooled 48-slot ground decals, layered foley audio and persistent `localStorage` save.
- Controls: `WASD` move · `Shift` sprint · `Space` jump ×2 · `E` dash · `Ctrl` dodge · `X` guard/parry · `J`/LMB attack · `K`/RMB heavy · `C` special · `R` ultimate · `F` lock-on · `U` ascend · `G` flight/form/traverse · `Q`/Tab belt wheel · `V` quick-swap · `T` Master Control · `M` world menu · `P` photo mode · `Esc` pause.
- Hero kits, boss tables and architecture: `docs/GAME_DESIGN.md`.

| Path | Purpose |
| --- | --- |
| `src/assets/manifest.ts` | Auto-generated typed manifest (stats, clips, nodes, canon capsule/camera/weakness, LODs) |
| `scripts/generate-manifest.mjs` | Manifest generator + `--check` drift mode |
| `scripts/build-audit-page.mjs` | Mobile-first visual audit gallery builder (`audit-dist/index.html` + `audit-report.json` + contact sheets) |
| `src/engine/` | `AssetLoader` (Meshopt + SkeletonUtils + disposal registry), `RendererSetup` (WebGPURenderer, AgX, SkyMesh HDR env, bloom, weather/quality/bloom-boost controls), `PhysicsWorld` (Rapier 0.21), `SpringArm`, `InputController`, `AnimationRig` |
| `src/world/` | `MysticCityBuilder` (Golden Temple Plaza, Temple Kund & canal, THREE.LOD, destructible pillars/stalls/crates/boulders, crimson banners, skyline spires, horizon haze), `WeatherSystem`, `QuestRules`, `SideQuestManager` |
| `src/player/` | Fixed-60Hz FSM controller (lock-on strafing, dodge/perfect dodge, guard/parry, wall climb, swim, hover, 3-tier Makad Singh, Ascended scale) + `BeltSystem` (wheel, quick-swap, Master Control, canon timer/glitch, Mahashakti) |
| `src/combat/` | Moveset tables for all 8 heroes, damage/weakness rules, pooled projectile/hitbox system, `Mahashakti` ascended movesets, `ActionRules`, `BeltCanonRules`, `CanonAvatars` |
| `src/vfx/` | `VfxManager` (shockwaves, flashes, slashes, beams, telegraphs, particles, trails, earth spikes, sonic rings, steam, guarded shields, Ascended aura) + `DecalPool` (48 pooled ground decals) |
| `src/arena/` | `BattleSim` deterministic AI-vs-AI rules engine + `BattleArena` renderer |
| `src/camera/PhotoDirector.ts` | Free-cam orbit/dolly, freeze-frame, 0.2× slow-mo, 9:16 framing, snapshot telemetry |
| `src/camera/ClipRecorder.ts`, `src/camera/recordingRules.ts` | 1-tap 9:16 Shorts recorder (9:16 crop canvas, `captureStream`, `AudioEngine` master-gain `MediaStreamAudioDestinationNode` tap, Safari-first MIME probe, visibility pause, Save/Share) |
| `src/audit/AuditApp.ts`, `scripts/publish-audit-preview.mjs` | `?mode=audit` Blender sheets + live capture runner; orphan `audit-preview` WebP/telemetry publisher |
| `src/vfx/softParticles.ts`, `src/vfx/softParticleRules.ts` | r188 TSL depth-fade soft particles (viewportLinearDepth/linearDepth) gated to Desktop High |
| `src/audio/`, `src/state/` | Layered Web Audio foley (`FoleySpecs` + `AudioEngine` loops) and `SaveManager` persistent save |
| `src/state/SaveManager.ts` | Versioned `localStorage` save (v1 migration, unlocks, medals, best combo/DPS, settings) |
| `src/enemies/`, `src/bosses/`, `src/cinematics/` | Pooled demon_scout squad AI (mind control, airborne juggle, DoT), 4 multi-phase bosses, skippable boss intro director |
| `src/ui/Hud.ts`, `src/styles.css` | Responsive HUD/menus/touch controls (radial 6-button arc + utility pills + ≡ drawer), world/VS/quests/settings/photo overlays, minimap radar, arena health bars |
| `tests/unit/`, `tests/e2e/` | 140+ Vitest unit tests and 30+ Playwright E2E cases (desktop + 390×844 mobile + 844×390 landscape) + 2 visual-audit capture runs |
| `.github/workflows/deploy-pages.yml` | Builds the bundle, runs the Playwright visual audit, generates `dist/audit/`, publishes the orphan `audit-preview` branch, deploys to GitHub Pages and verifies the live URLs on `shivammahajan.com/Raj/` (non-blocking) |

## Outputs

| Folder | Contents |
| --- | --- |
| `public/assets/models/characters/` | 13 rigged, PBR-textured, animated characters (Meshopt + WebP, <= 3 MB hard gate, 2.5 MB target) |
| `public/assets/models/city/` | `temple_spire.glb`, `city_blocks.glb`, `destructible_pillar.glb`, `city_props.glb` (<= 5 MB each) |
| `artifacts/asset-sheets/` | 6-angle character turnaround sheets (Front / 3-4 / Left / Right / Back / Hero Low-Angle + 0.5 m scale ruler) and city contact sheets (committed by CI and uploaded as workflow artifact) |
| `docs/RESEARCH_LOG.md` | Verified Blender / glTF-Transform / Three.js facts and URLs |

## Character roster

Heroes (8,000–16,000 tris, humanoid / creature rigs): `raj`, `mahi`, `bhasma`, `kaka` (+ `Fly`, `DiveBomb`), `makad_singh` (+ `Crawl`, `WebShot`), `naga` (+ `Slither`, `CoilCrush`), `mayur` (+ `HypnoDance`), `avasta`.

Enemies & bosses (6,000–14,000 tris): `demon_scout` (SkeletonUtils.clone-safe single skinned mesh), `asudhama`, `kaalicharan`, `vizukama`, `zohak`.

Every character contains the full clip set: `Idle`, `Run`, `Jump`, `Attack1`, `Attack2`, `Special`, `Ultimate`, `Transform`, `HitReact`, `Defeat`, plus the character-specific extra clips above. Clips are baked into individually named NLA tracks and exported with one skin, full bone channels per clip, so Three.js `AnimationMixer` cross-fades cleanly.

## Pipeline layout

```
tools/blender/lib/
  geom_lib.py          lofted / tapered / beveled authored geometry helpers (no raw primitive stand-ins)
  material_lib.py      deterministic 1024px atlas: Albedo + ORM + Normal + Emissive -> Principled BSDF
  rig_lib.py           biped / spider / naga rig builders, weighting helpers, assets/raw GLB hybrid hook
  anim_lib.py          procedural clip generation, NLA baking, secondary motion
  character_builder.py skinning, auto triangle budget, budget overflow clamping, GLB export + stats
  static_builder.py    static city mesh builder
  archetypes.py        sculpted geometry for all 13 characters
  render_qa.py         headless 6-angle turnaround + city contact-sheet renderer (studio, scale ruler, labels)
  fracture_lib.py      convex half-space clipping for the 8-chunk Voronoi pillar fracture
tools/blender/characters/*.py   one generator module per canon character
tools/blender/city/mystic_city.py   Mystic City modular kit generator
scripts/validate-assets.mjs         Gate C validator (@gltf-transform/core + meshopt decoder)
.github/workflows/assets-blender.yml  cached Blender 5.2.6 LTS build, optimize, validate, QA, artifact upload, asset commit
```

## Character pipeline details

- **No raw primitives:** body forms are built from superellipse lofts, tapered path-swept limbs, layered armor plates with bevels, sculpted fingers, facial features, hair/horn/flame/feather constructs and weapons. The `Torso` and `Head` parts use organic multi-ring profiles.
- **PBR atlas:** each asset uses one 1024×1024 atlas with four embedded maps (Albedo sRGB, packed ORM Non-Color, Normal Non-Color, Emissive sRGB) and one Principled BSDF. Emissive strength is exported through `KHR_materials_emissive_strength` for HDR glow under bloom.
- **Rigging:** 22+ joints for humanoids (including Toe bones), 30+ for winged/fan/serpent/extras builds, 39 for Makad Singh's 8-leg arachnid rig, 21 for Naga (16-bone spine chain + flared hood rig). Weights are normalized to max 4 influences.
- **Hybrid upgrade hook (`assets/raw/<id>.glb`):** every generator checks `assets/raw/<id>.glb` first. When present, the raw GLB is imported, oriented with the -Y/+Z (Blender -Y / glTF +Z) convention, normalized to the target height, cleaned (weld doubles, dissolve degenerate, recalc normals; optional QuadriFlow via `raw_quadremesh: true`), auto-weighted to the canonical skeleton with a deterministic nearest-bone fallback, given all NLA clips and exported. Existing PBR materials/textures are preserved. If absent, the procedural stylized mesh is built.
- **Triangle budget:** authored geometry is measured, then clamped into the character's target range (collapse decimate above max; one subdivision + decimate below min) and hard-capped below 18,000 tris.

## Three.js r188 loading

GLBs are optimized with `@gltf-transform/cli@4.5.1` using `--compress meshopt --texture-compress webp --texture-size 1024` plus `--flatten false --join false --instance false --simplify false --palette false` to preserve named skeletons/nodes and PBR atlas wiring. Attach `MeshoptDecoder` and use `SkeletonUtils.clone` for cloned enemies:

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.loadAsync('assets/models/characters/demon_scout.glb');
const enemy = skeletonClone(gltf.scene);
scene.add(enemy);
const mixer = new THREE.AnimationMixer(enemy);
const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
mixer.clipAction(clips.Idle).play();
// every frame: timer.update(); mixer.update(timer.getDelta());
```

Use the same shared `loader` for all models. PBR materials with emissive maps look best with an HDR environment (`RoomEnvironment` PMREM or `HDRLoader`), ACES/AgX tone mapping, and selective bloom. City kit nodes are preserved by name and share one atlas per file.

## City kit notes

- `temple_spire.glb`: single `Temple_Spire` mesh — curvilinear golden Shikhara sanctum with clustered spires, amalaka/kalasha finial, pillared cusped arch portico and a glowing planar-UV plaza dial.
- `city_blocks.glb`: `block_haveli`, `block_haat`, `block_tower` — each block has its geometry local-origin at its base center, arranged side by side in the GLB for preview. Reuse individually via `SkeletonUtils`/`clone()` and reset `position`.
- `destructible_pillar.glb`: `pillar_intact` plus `pillar_chunk_01`…`pillar_chunk_08` (true convex Voronoi-clipped closed chunks with local-origin mesh data centered on each chunk centroid). Gameplay setup: hide `pillar_intact`, spawn 8 Rapier3D rigid bodies at the chunk positions/quaternions, each with a convex hull collider built from the chunk mesh.
- `city_props.glb`: `prop_arch_gate`, `prop_lantern_a`, `prop_lantern_b`, `prop_market_stall_a`, `prop_market_stall_b`, `prop_boulder_a`, `prop_boulder_b`, `prop_boulder_c`.

## Local commands (or GitHub Actions)

Web game / viewer / tests (Node 22.12+):

```bash
npm install
npm run manifest          # scan GLBs -> src/assets/manifest.ts
npm run typecheck         # tsc --noEmit
npm run build             # production bundle in dist/
npm test                  # Vitest unit tests
npm run test:e2e          # Playwright desktop + mobile E2E (25+ real-render cases)
npm run test:audit        # Playwright visual audit capture → audit-dist/shots + reports
npm run audit:page        # Build audit-dist/index.html + audit-report.json gallery
npm run audit:publish     # Build audit-preview README + WebP thumbs from audit-dist (used by deploy-pages.yml)
npm run validate:lods     # Gate C-LOD after the Blender LOD pass
```

Asset pipeline commands require Blender 5.2.6 LTS and Node 20+ (on iOS, GitHub Actions runs them automatically on every push to `main`):

```bash
npm install
blender --background --factory-startup --python tools/blender/characters/raj.py -- --out build/raw
blender --background --factory-startup --python tools/blender/city/mystic_city.py -- --out build/raw
blender --background --factory-startup --python-exit-code 1 --python tools/blender/lod_gen.py -- \
  --generate-lods --raw-dir build/raw --out-dir build/lods --ids temple_spire city_blocks city_props demon_scout --ratios 0.5 0.25
node scripts/validate-assets.mjs --characters build/raw --city build/raw --raw
./node_modules/.bin/gltf-transform optimize build/raw/raj.glb public/assets/models/characters/raj.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 \
  --flatten false --join false --instance false --simplify false --palette false
node scripts/validate-assets.mjs --characters public/assets/models/characters --city public/assets/models/city
xvfb-run -a blender --background --factory-startup --python tools/blender/lib/render_qa.py -- \
  --glb build/raw/raj.glb --out artifacts/asset-sheets/raj.png --label raj
```

CI (`.github/workflows/ci.yml`) runs manifest generation + drift check, `tsc --noEmit`, `vite build`, Vitest (~126 deterministic tests), Playwright E2E (desktop + 390×844 mobile) and the Playwright visual audit that builds the `audit-dist/` gallery (uploaded as `raj-visual-audit-ci`). `assets-blender.yml` builds, optimizes, validates (Gate C + Gate C-LOD), renders QA sheets and commits optimized GLBs, LOD1/LOD2 variants, the regenerated manifest and reports back to `main`. `deploy-pages.yml` builds the static bundle, runs the visual audit before `upload-pages-artifact`, copies screenshots + `artifacts/asset-sheets/` + `audit-report.json` into `dist/audit/` and deploys both the game (`https://smresponsibilities.github.io/Raj/`) and the live audit gallery (`https://smresponsibilities.github.io/Raj/audit/`). Raw Playwright PNGs are never committed to git history (`.gitignore` excludes `audit-dist/`).

## Gate C validation rules

`scripts/validate-assets.mjs` reads every final GLB with `@gltf-transform/core` (all extensions + Meshopt decoder):

- FAIL character if file > 3 MB, city > 5 MB.
- FAIL character if `skins == 0`, joints < 14, `NORMAL` or `TEXCOORD_0` missing, any `NaN`/`Inf` vertex data, or triangles > 18,000.
- FAIL if any required named animation clip is missing (standard 10 + character extras).
- FAIL city if expected named nodes are missing (catches accidental flatten/join) or required attributes/UVs are absent.
