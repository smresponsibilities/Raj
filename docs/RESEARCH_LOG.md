# Research Log

Verified facts used by the pipeline.

- **Blender 5.2 LTS Linux download**: `https://download.blender.org/release/Blender5.2/blender-5.2.6-linux-x64.tar.xz` (384,196,244 bytes), SHA-256 `cb46b4a3f2cb033e4a1813d024ca5b184bd8738194e5aca8e6d313cd8a4cde4e`, from `https://download.blender.org/release/Blender5.2/` and `blender-5.2.6.sha256`.
- **glTF-Transform CLI 4.5.1**: `optimize` options verified from `https://raw.githubusercontent.com/donmccurdy/glTF-Transform/main/packages/cli/src/cli.ts`: `--compress meshopt`, `--texture-compress webp`, `--texture-size 1024`, `--flatten <bool>`, `--join <bool>`, `--instance <bool>`, `--simplify <bool>`, `--palette <bool>`, `--resample <bool>`. Defaults flatten/join/instance/simplify true, so named modular props require disabling flatten/join/instance/simplify.
- **NodeIO Meshopt decoding**: `@gltf-transform/cli` `config.ts` registers `ALL_EXTENSIONS` from `@gltf-transform/extensions` and dependencies `{'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder}` from `meshoptimizer`. Validator uses the same registration.
- **Three.js r188 loading/optimization**: per `threejs-gltf-loading` skill, optimized GLBs require `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`; `SkeletonUtils.clone` plus one `AnimationMixer` per clone is required for skinned enemies; `gltf-transform optimize` can flatten/join/prune named parts unless disabled; `optimize`'s resample step losslessly deduplicates keyframes.
- **Blender 4.4+/5.x NLA API**: `NlaStrip.action_slot` exists in current API docs (`https://docs.blender.org/api/current/bpy.types.NlaStrip.html`), and `AnimData.action_slot` exists; actions are slotted. Pipeline explicitly assigns the captured action slot to NLA strips where available.
- **Blender glTF exporter**: official `bpy.ops.export_scene.gltf` supports `export_format='GLB'`, `export_apply=True`, `export_animations=True`, `export_force_sampling=True`, `export_cameras=False`, `export_lights=False`, `check_existing=False`.
- **Three.js r188 materials**: emission above 1.0 uses `KHR_materials_emissive_strength`, supported by GLTFLoader; color textures sRGB, data maps linear (`threejs-materials-lighting`).
