# Custom raw meshes (hybrid upgrade hook)

Drop a custom sculpt (for example a TRELLIS.2 / artist GLB) at `assets/raw/<character_id>.glb` to upgrade a character without editing code. Valid IDs: `raj`, `mahi`, `bhasma`, `kaka`, `makad_singh`, `naga`, `mayur`, `avasta`, `demon_scout`, `asudhama`, `kaalicharan`, `vizukama`, `zohak`.

When present, the generator for that character automatically:

1. Imports the GLB (glTF +Z forward becomes Blender -Y, the pipeline facing convention).
2. Joins its meshes, applies rotation/scale, scales to the canonical target height, and centers the feet at Z = 0.
3. Welds duplicate vertices, dissolves degenerate geometry and recalculates normals (set `"raw_quadremesh": true` in the character spec for an optional QuadriFlow pass before skinning).
4. Preserves its PBR materials and textures.
5. Binds the canonical rig with automatic weights (nearest-bone fallback if heat weighting fails).
6. Adds every required NLA animation clip and exports with the same hygiene and QA gates as procedural builds.

The file should be a single unrigged character facing +Z in glTF space, in a neutral standing pose, with no cameras or lights. If no raw file exists, the procedural stylized builder runs instead, so CI always ships a complete roster.
