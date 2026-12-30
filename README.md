# MY NAME IS RAJ — 3D Asset Pipeline

100% free, zero-API-key, deterministic 3D asset production pipeline. Clean `bpy` (Blender 5.2 LTS) Python scripts, Node validators and one GitHub Actions workflow build, optimize and visually QA every `.glb`.

## Outputs

| Folder | Contents |
| --- | --- |
| `public/assets/models/characters/` | 13 rigged, PBR-textured, animated characters (Meshopt + WebP, <= 3 MB hard gate, 2.5 MB target) |
| `public/assets/models/city/` | `temple_spire.glb`, `city_blocks.glb`, `destructible_pillar.glb`, `city_props.glb` (<= 5 MB each) |
| `artifacts/asset-sheets/` | 4-view orthographic studio contact sheets for every GLB (committed by CI and uploaded as workflow artifact) |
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
  render_qa.py         headless 4-view orthographic QA contact sheet renderer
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

These require a machine with Blender 5.2.6 LTS and Node 20+ (on iOS, GitHub Actions runs them automatically on every push to `main`):

```bash
npm install
blender --background --factory-startup --python tools/blender/characters/raj.py -- --out build/raw
blender --background --factory-startup --python tools/blender/city/mystic_city.py -- --out build/raw
node scripts/validate-assets.mjs --characters build/raw --city build/raw --raw
./node_modules/.bin/gltf-transform optimize build/raw/raj.glb public/assets/models/characters/raj.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 \
  --flatten false --join false --instance false --simplify false --palette false
node scripts/validate-assets.mjs --characters public/assets/models/characters --city public/assets/models/city
xvfb-run -a blender --background --factory-startup --python tools/blender/lib/render_qa.py -- \
  --glb build/raw/raj.glb --out artifacts/asset-sheets/raj.png --label raj
```

CI runs all of the above (with a cached official `blender-5.2.6-linux-x64.tar.xz`, SHA-256 verified), uploads the optimized `.glb` bundle + contact sheets, and commits them back to `main` on green builds. `workflow_dispatch` exposes `commit_assets` for manual runs.

## Gate C validation rules

`scripts/validate-assets.mjs` reads every final GLB with `@gltf-transform/core` (all extensions + Meshopt decoder):

- FAIL character if file > 3 MB, city > 5 MB.
- FAIL character if `skins == 0`, joints < 14, `NORMAL` or `TEXCOORD_0` missing, any `NaN`/`Inf` vertex data, or triangles > 18,000.
- FAIL if any required named animation clip is missing (standard 10 + character extras).
- FAIL city if expected named nodes are missing (catches accidental flatten/join) or required attributes/UVs are absent.
