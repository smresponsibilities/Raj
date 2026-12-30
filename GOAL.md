# MY NAME IS RAJ — 3D Asset Pipeline Goal

Build a 100% free, zero-API-key, deterministic 3D asset production pipeline that outputs game-ready, rigged, PBR-textured, animated `.glb` files for Three.js `r188` via headless Blender 5.2 LTS in GitHub Actions, with `@gltf-transform/cli@4.5.1` optimization and automated QA gates.

## Deliverables

1. Shared Blender Python libraries under `tools/blender/lib/`:
   - `material_lib.py`: deterministic 1024 px PBR atlas generation (Albedo, ORM, Normal, Emissive) and Principled BSDF material wiring.
   - `rig_lib.py`: armature builders, weighting helpers, raw-asset (`assets/raw/<id>.glb`) hybrid hook.
   - `anim_lib.py`: NLA clip baking for `Idle`, `Run`, `Jump`, `Attack1`, `Attack2`, `Special`, `Ultimate`, `Transform`, `HitReact`, `Defeat` plus character extras.
   - `render_qa.py`: headless 4-view orthographic studio contact sheets.
   - Supporting geometry / builder libraries.
2. Character generators under `tools/blender/characters/` for all 13 canon characters.
3. Mystic City kit generator under `tools/blender/city/` producing `temple_spire.glb`, `city_blocks.glb`, `destructible_pillar.glb`, `city_props.glb`.
4. `scripts/validate-assets.mjs` Gate C validator using `@gltf-transform/core`.
5. `.github/workflows/assets-blender.yml`: cached official Blender 5.2 LTS, builds, optimizes, validates, renders contact sheets, uploads artifacts, and commits optimized outputs.
6. `docs/` documentation, research log and QA sheets.

## Hard Constraints

- No raw un-sculpted primitive characters. Every character is built from lofted, tapered, beveled multi-part meshes or imported from `assets/raw/<id>.glb`.
- Apply transforms before rigging/export. Export via Principled BSDF with embedded textures at max 1024 px.
- Export flags: `export_format='GLB'`, `export_apply=True`, `export_animations=True`, `export_force_sampling=True`, `export_cameras=False`, `export_lights=False`, `check_existing=False`.
- Max file size after optimize: 3 MB per character, 5 MB per city glb. Hard gate.
- Characters: skin >= 1, joints >= 14, `NORMAL` + `TEXCOORD_0`, no NaN vertices, triangle count <= 18,000, all required clips present.
- All work authored and pushed locally from iOS; GitHub Actions runs Blender.
