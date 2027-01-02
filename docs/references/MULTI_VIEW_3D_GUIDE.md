# Multi-View 3D Guide — Turnaround Capture & Drop-In Replacement (R3-T2)

This guide explains how the Blender pipeline renders 6-angle turnaround sheets and how to replace any character with a real multi-view image-to-3D mesh (for example TRELLIS.2, Hunyuan3D 2.x multi-view, Tripo multi-view, Meshy multi-view, or a hand-sculpted GLB) without touching game code.

## 1. Built-in 6-angle turnaround sheets (R3-T1)

Every character build renders `artifacts/asset-sheets/<id>.png` through `tools/blender/lib/render_qa.py`:

| Tile | Camera | Purpose |
| --- | --- | --- |
| 1 Front | Orthographic, 0° yaw, 6° elevation | Face, chest, belt buckle, costume front |
| 2 3/4 Front | Orthographic, 35° yaw | Silhouette depth, hair volume, armour layering |
| 3 Left Profile | Orthographic, 90° yaw | Nose/chin, beak/snout, cape/sword depth |
| 4 Right Profile | Orthographic, 270° yaw | Opposite profile symmetry check |
| 5 Back | Orthographic, 180° yaw | Hair nape, wings, tail, cape, back details |
| 6 Hero Low-Angle Action | Perspective, 3/4 yaw, camera at 0.55 m looking up | Readability against sky at in-game 13.75° camera pitch |

The sheet includes a vertical scale ruler with 0.5 m ticks, a floor line at `y = 0`, character id and height label. Trigger manually:

```bash
LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a -s "-screen 0 2560x1600x24" blender --background --factory-startup \
  --python-exit-code 1 --python tools/blender/lib/render_qa.py -- \
  --glb build/raw/raj.glb --out artifacts/asset-sheets/raj.png --label raj --engine auto
```

`render_qa.py` no longer needs extra flags for characters: it always produces the 6-angle sheet when `--turnaround` is passed, and the workflow passes `--turnaround` for every character.

## 2. Exporting source views for an image-to-3D generator

If you use a multi-view generator instead of the procedural Blender build:

1. Render the 6 camera views from the same lock-in camera rig used by `render_qa.py` at **1024×1024** each on a neutral grey (`#808080`) or transparent background, no shadows or ground plane (the generator should not bake the floor into the mesh).
2. Keep the character centred with feet at the bottom edge and **15% empty margin** at the top and sides.
3. Name the files `<id>_front.png`, `<id>_threequarter.png`, `<id>_left.png`, `<id>_right.png`, `<id>_back.png`, `<id>_action.png`.
4. Feed **Front + Back** at minimum, ideally Front + 3/4 Front + Left + Right + Back for TRELLIS.2/Hunyuan3D multi-view conditioning. Avoid the low-angle action shot as a conditioning view (perspective distortion); use it only for comparison.
5. Request **PBR albedo + normal + roughness** at 1024 px, a **T-pose or A-pose**, no weapon in the conditioning images unless the generator supports separate parts.

## 3. Drop-in replacement (`assets/raw/<id>.glb`)

1. Save the generated mesh as `assets/raw/<id>.glb` (valid ids: `raj`, `mahi`, `bhasma`, `kaka`, `makad_singh`, `naga`, `mayur`, `avasta`, `demon_scout`, `asudhama`, `kaalicharan`, `vizukama`, `zohak`).
2. **Scale and origin**: metres, origin at the floor between the feet, facing **-Z in glTF / -Y in Blender** (character faces the camera at Blender `y = -front`; the pipeline maps Blender X→glTF X, Blender Z→glTF Y, Blender -Y→glTF Z). Height must be within ±8% of the manifest height.
3. **Rig**: either export a compatible humanoid armature whose bone names match `tools/blender/lib/rig_lib.py` (`Root`, `Hips`, `Spine`, `Chest`, `Neck`, `Head`, `Shoulder.L/R`, `Arm.L/R`, `Forearm.L/R`, `Hand.L/R`, `Thigh.L/R`, `Shin.L/R`, `Foot.L/R`, `Toe.L/R`, plus `Wing`/`Tail`/extra arms for special forms), or export without a rig and let `rig_lib.py` auto-rig/retarget it using the raw-asset hook.
4. **Triangles and textures**: check frame times with the finished mesh and embedded textures. The asset workflow re-runs `gltf-transform optimize` (meshopt + WebP) anyway.
5. **Clips**: if the incoming GLB has none, `anim_lib.py` bakes the standard set (`Idle, Run, Jump, Attack1, Attack2, Special, Ultimate, Transform, HitReact, Defeat`, plus Kaka `Fly/DiveBomb`, Makad `Crawl/WebShot`, Naga `Slither/CoilCrush`, Mayur `HypnoDance`). Existing clip names are preserved when present.
6. Push the file. `.github/workflows/assets-blender.yml` triggers on `assets/raw/**`, rebuilds/optimizes, runs Gate C validation, regenerates `src/assets/manifest.ts`, renders the 6-angle turnaround sheet, and commits the optimized GLB + sheet back to `main`.
7. Check the new sheet in `artifacts/asset-sheets/<id>.png` (and in the `/audit/` Blender Contact Sheets filter) against `docs/references/CHARACTER_BIBLE.md`: feet on `y = 0`, no floating props, silhouette matching the 5 turnaround angles, palette match.
