# TICKETS

Status legend: TODO / IN_PROGRESS / PASS / FAILED / BLOCKED. Proof is recorded from fresh local checks or CI runs.

Verified CI evidence: final run `52865808251` (job `163658605650`, commit `711425a`) passed all steps and auto-committed optimized GLBs, contact sheets and Gate C reports as `8fbc487`. Earlier green runs: `52855961476`, `52859363155`, `52861216969`.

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
