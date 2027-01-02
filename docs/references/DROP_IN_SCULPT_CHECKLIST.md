> R6 supersedes collapse instructions below: dense raw sculpts now require manifold geometry for QuadriFlow (up to 7,500 target quads), new UVs and a Cycles albedo/normal bake. Inspect seams and repaint any lost roughness/metallic variation. No real sculpt has yet passed this path.


# Drop-In Sculpt Checklist — Replacing Procedural Characters with Real Sculpts

Drop a sculpted `.glb` at `assets/raw/<id>.glb`, push, and the next
`assets-blender.yml` run rebuilds that character from your mesh instead of the
procedural builder — no code changes, no manifest edits. Verified against
`tools/blender/lib/rig_lib.py` (`import_raw_and_bind`), `character_builder.py`
(`build_from_spec`) and `scripts/preflight-raw-assets.mjs`.

## 1. Exact filenames (one per canon character)

| Character id | Drop file | Canonical height (m) | Rig extras auto-baked |
| --- | --- | --- | --- |
| `raj` | `assets/raw/raj.glb` | 1.8 | — |
| `mahi` | `assets/raw/mahi.glb` | 2.0 | — |
| `bhasma` | `assets/raw/bhasma.glb` | 1.8 | — |
| `kaka` | `assets/raw/kaka.glb` | 1.7 | `Fly`, `DiveBomb` |
| `makad_singh` | `assets/raw/makad_singh.glb` | 1.9 | `Crawl`, `WebShot` |
| `naga` | `assets/raw/naga.glb` | 2.0 | `Slither`, `CoilCrush` |
| `mayur` | `assets/raw/mayur.glb` | 1.8 | `HypnoDance` |
| `avasta` | `assets/raw/avasta.glb` | 1.9 | — |
| `demon_scout` | `assets/raw/demon_scout.glb` | 1.7 | — |
| `asudhama` | `assets/raw/asudhama.glb` | 2.4 | — |
| `kaalicharan` | `assets/raw/kaalicharan.glb` | 2.3 | — |
| `vizukama` | `assets/raw/vizukama.glb` | 2.5 | — |
| `zohak` | `assets/raw/zohak.glb` | 2.6 | — |

Any other filename in `assets/raw/` fails preflight (typo protection).
`assets/raw/README.md` and any non-`.glb` file are ignored.

## 2. Export requirements

- **Geometry**: single character, neutral standing / A-pose, no ground plane, no
  backdrop. ≤ 600k triangles for raw imports. The importer targets 15,500 triangles
  with QuadriFlow. The final character has no triangle cap. Any topology is acceptable — triangles or quads.
- **Orientation**: glTF +Z forward, +Y up, metres. Blender's glTF importer maps
  +Z forward to Blender −Y, which is the pipeline convention. If your generator
  faces −Z or sideways, add `raw_yaw_deg` to the character spec (e.g. `180`).
- **Scale / origin**: either world scale or normalised — the importer rescales
  to the canonical height and re-grounds feet to `min Y = 0`. Keeping the source
  within ±8 % of canonical height just avoids a needless rescale warning.
- **Materials**: Principled BSDF / glTF PBR (`baseColor`, `normal`,
  `metallicRoughness`, optional `emissive`). Embedded textures up to 4096 px are
  preserved and then resized to 1024 px by `gltf-transform optimize --texture-compress webp`.
  Vertex colours are preserved as an attribute but do not replace PBR maps.
- **Rig**: export unrigged (recommended). If the sculpt arrives skinned, the
  importer strips its armature modifiers and vertex groups and re-binds the
  canonical rig with automatic weights (nearest-bone fallback if heat weighting
  fails).
- **Cameras / lights**: none (`export_cameras=False`, `export_lights=False`).
- **Textures already packed?** Only `.glb` (binary) is accepted, not `.gltf` + external `.bin`/`.png`.

## 3. What the pipeline does to your file

Implemented in `tools/blender/lib/rig_lib.py`:

1. Imports the GLB, strips any imported armature, joins all meshes into one body
   (materials and UV sets survive `bpy.ops.object.join`).
2. Normalises: optional yaw, height scale, feet on `Z = 0`, centred in X/Y,
   transforms applied.
3. Cleans: doubles weld, degenerate dissolve, normals recalculated.
4. Budgets: collapse-decimates to `raw_tris_max` (default 15,500).
5. Binds automatic weights to the canonical armature.
6. `export_character()` attaches every NLA clip (`Idle, Run, Jump, Attack1,
   Attack2, Special, Ultimate, Transform, HitReact, Defeat` + character extras),
   exports GLB with the standard flags, and writes `build/stats/<id>.json`
   with `"source": "raw"`.

Then the workflow optimises (meshopt + WebP 1024), runs Gate C, regenerates LODs
for the LOD-eligible ids (`demon_scout` + city kits), regenerates
`src/assets/manifest.ts` and the 6-angle turnaround sheet, and commits the result.

## 4. Pre-push check (optional, local)

There is no shell in FreeMilk; the same check runs automatically as the first
`assets-blender.yml` step (`npm run preflight:raw`):

```bash
node scripts/preflight-raw-assets.mjs --dir assets/raw
```

It fails fast (before the 10-minute Blender build) on: unknown id, no mesh,
NaN bounds, zero triangles, > 600k triangles, height in the wrong unit, embedded
cameras or `KHR_lights_punctual`, and warns on > 15.5k triangles, > 8 % height
drift, feet off `y = 0`, > 4096 px textures and > 12 materials.

## 5. Where sculpts come from (real sources)

| Source | What it gives | Notes |
| --- | --- | --- |
| [Tencent-Hunyuan/Hunyuan3D-2](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) | Image → shape (`Hunyuan3D-2` / `-2mini`), multi-view shape (`Hunyuan3D-2mv`), texture (`Hunyuan3D-Paint`) | Output is a `trimesh`; save as GLB. Requires a GPU (6 GB VRAM shape, ~16 GB with texture). `Hunyuan3D-2.1` adds a PBR paint model (`hunyuan3d-paintpbr-v2-1`). |
| [microsoft/TRELLIS](https://github.com/microsoft/TRELLIS) | Image / multi-image / text → mesh + texture | MIT-licensed code/models. `postprocessing_utils.to_glb(outputs['gaussian'][0], outputs['mesh'][0], simplify=0.95, texture_size=1024)` writes a ready GLB. Needs an NVIDIA GPU with ≥ 16 GB VRAM. |
| Blender / ZBrush / Nomad sculpt + glTF export | Hand-authored sculpt | Export GLB with PBR maps; same checklist applies. |

Generate the conditioning views from `render_qa.py` as described in
`docs/references/MULTI_VIEW_3D_GUIDE.md` (Front + 3/4 + Left + Right + Back at
1024×1024) so the sculpt matches the canon turnaround in
`docs/references/CHARACTER_BIBLE.md`.

## 6. After the push — acceptance checklist

1. `assets-blender.yml` Preflight step passes (or states the exact fix).
2. Gate C raw + final 17/17 PASS, 0 warnings (`artifacts/gate-c-*.txt`).
3. `build/stats/<id>.json` shows `"source": "raw"`.
4. New 6-angle sheet `artifacts/asset-sheets/<id>.png`: feet on the floor line,
   silhouette matches canon, palette matches, no floating props.
5. `src/assets/manifest.ts` updated (tris/bytes/clips) by the same auto-commit.
6. `workflow_run` bridge fires `ci.yml` and `deploy-pages.yml` on `main`, so the
   rebuilt GLB reaches `/Raj/` and `/Raj/audit/` without a manual dispatch.

## 7. Rollback

Delete `assets/raw/<id>.glb` and push. The next run falls back to the
procedural builder for that character and re-commits the generated GLB.

## Known limits

- Automatic weights suit neutral-pose sculpts; extreme capes/skirts/extra limbs
  can need weight paint — add extra bones in the character spec and re-run.
- Decimation is geometry-only: tiny sculpted details (emblems, fingers) may
  soften above 50k source triangles. Export a simplified 20k–40k mesh from the
  sculpting tool for the best silhouette retention.
- The importer does not auto-detect facing; use `raw_yaw_deg` when a generator
  does not face +Z.
