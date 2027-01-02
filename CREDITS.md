# CREDITS & THIRD-PARTY ASSET PROVENANCE

This project ships only **CC0 / public-domain-equivalent** third-party assets and original procedural work. No frames, models, textures or audio ripped from the *My Name is Raj* films or any commercial game are included or referenced. `NC`/`ND`/unlicensed candidates are rejected at evaluation (see `docs/references/PROVENANCE.json`).

## Runtime game assets

| Asset group | Source | License | Attribution |
| --- | --- | --- | --- |
| Mystic City GLBs, 13 character GLBs, VFX, audio, UI | Original procedural Blender/Python + Web Audio synthesis in this repo | Project-owned | — |

## Environmental lighting & scanned PBR materials (R6-2)

**3D environments & HDRI lighting powered by Poly Haven (CC0)** — https://polyhaven.com/ — fetched at CI time by `tools/assets/fetch-polyhaven.mjs` with the custom User-Agent required by the Poly Haven API. Poly Haven assets are CC0 1.0 Universal (public domain dedication); attribution is not legally required and is given here as a courtesy.

| Role | Poly Haven asset | Author | License | API record |
| --- | --- | --- | --- | --- |
| Golden-hour sunset HDRI (`HDRLoader` IBL) | `venice_sunset` — "Venice Sunset" | Greg Zaal | CC0-1.0 | https://api.polyhaven.com/info/venice_sunset |
| Carved sandstone temple blocks | `medieval_blocks_02` — "Medieval Blocks 02" | Rob Tuytel | CC0-1.0 | https://api.polyhaven.com/info/medieval_blocks_02 |
| Temple plaza floor tiles | `cobblestone_floor_08` — "Cobblestone Floor 08" | Rob Tuytel | CC0-1.0 | https://api.polyhaven.com/info/cobblestone_floor_08 |
| Weathered temple stone pillar / wall | `stone_wall_04` — "Stone Wall 04" | Amal Kumar | CC0-1.0 | https://api.polyhaven.com/info/stone_wall_04 |
| Hammered/worn temple metal (gold-tinted in-engine) | `metal_plate_02` — "Metal Plate 02" | Rob Tuytel | CC0-1.0 | https://api.polyhaven.com/info/metal_plate_02 |

## Human & creature bases (R8 — actually wired)

| Candidate | Source | License | Status |
| --- | --- | --- | --- |
| MPFB2 2.0.18 human generator for Blender (Blender 4.2–5.2) | https://extensions.blender.org/add-ons/mpfb/ · https://github.com/makehumancommunity/mpfb2 | AGPL-3.0 build-time tool (vendored at CI time into `.cache/`, never committed) + CC0 MakeHuman system assets (base mesh, targets, `game_engine` rig weights) | **WIRED (R8-3-T1 / R8.5-T3)** — `tools/blender/lib/mpfb_humanoid.py` builds the 9 humanoid bodies/faces/hands (`raj, avasta, bhasma, mahi, asudhama, kaalicharan, vizukama, zohak, demon_scout`); canon armour/belt/hair/heads are original work layered on top. CI also downloads the separate **MakeHuman CC0 System Assets pack** (`makehuman_system_assets_cc0.zip`, hair/eyes/clothes/skins) from https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/ and verifies it through MPFB `AssetService`. |
| Quaternius Universal Animation Library 1 & 2 | https://quaternius.itch.io/universal-animation-library · https://quaternius.itch.io/universal-animation-library-2 | CC0-1.0 | **WIRED (R8-3-T2 / R8.5-T3)** — CI fetch via the verified itch.io free-download flow (`/purchase` csrf → `/download_url` → `/download/<token>` → `/file/<upload_id>?source=game_download` → signed zip, `PK` magic check, SHA-256, provenance) in `tools/assets/fetch-quaternius.mjs`; retargeted by `tools/blender/lib/quaternius_retarget.py` with pose-space FK alignment and an `Attack1` mid-pose sanity gate |
| OpenGame Characters (GCD) via MCP | https://characters.opengame.io/mcp | OpenGame Free Game License (per-model terms) | **REJECTED (R8-3-T3)** — live searches for spider/cobra/crow/peacock returned 0 matches; those 4 avatars now source from Polyfork/Mint CC0 species meshes (R8.5-T2) with TRELLIS.2 raw sculpts as an automatic higher-priority override |
| TRELLIS.2 image-to-3D (Microsoft) | https://huggingface.co/spaces/microsoft/TRELLIS.2 (MIT) | MIT tool; output meshes from our CC-BY-style movie-frame references | **WIRED (R8-2 / R8.5-T4)** — `tools/assets/refs-to-3d.py` generates `assets/raw/<id>.glb` from harvested reference cutouts (max 3 ids/run, priority `raj, asudhama, bhasma, mahi`, persistent ZeroGPU quota state); existing raw sculpts are never overwritten without `--force` |
| Polyfork assets via MCP | https://polyfork.dev/mcp | CC BY 4.0 (per asset) | **ADOPTED (R8-3-T4 / R8.5-T2)** — six real kit GLBs downloaded into `assets/cc0_kits/city_modular/` plus three creature GLBs (`tarantula-base`, `king-cobra-base`, `crow-base`) in `assets/cc0_kits/animals/` (see tables below) |
| Mint CC0 free 3D library | https://mint.gg/free-3d-models/peacock | CC0-1.0 | **ADOPTED (R8.5-T2)** — Peacock GLB (19,224 tris) downloaded into `assets/cc0_kits/animals/mayur.glb`, re-rigged as `mcp-cc0-rerigged` |

## Creature avatars (R8.5-T2, immediate non-humanoid sources)

| Character | Source GLB | Page | License | Pipeline |
| --- | --- | --- | --- | --- |
| `makad_singh` | Tarantula (`tarantula-base`, 3,536 tris) | https://polyfork.dev/asset/tarantula-base | CC BY 4.0 — "Tarantula by Polyfork" | `assets/cc0_kits/animals/makad_singh.glb` → SUBSURF/budget, canon atlas remap, automatic weights (`rig_lib.import_cc0_animal`) |
| `naga` | King cobra (`king-cobra-base`, 3,326 tris) | https://polyfork.dev/asset/king-cobra-base | CC BY 4.0 — "King cobra by Polyfork" | `assets/cc0_kits/animals/naga.glb` → scales/belly atlas zones, automatic weights |
| `kaka` | Crow (`crow-base`, 2,996 tris) | https://polyfork.dev/asset/crow-base | CC BY 4.0 — "Crow by Polyfork" | `assets/cc0_kits/animals/kaka.glb` → feather atlas zone, automatic weights |
| `mayur` | Peacock (19,224 tris) | https://mint.gg/free-3d-models/peacock | CC0 1.0 | `assets/cc0_kits/animals/mayur.glb` → decimated to budget, tail-fan eye-spot atlas zone, automatic weights |

Any `assets/raw/<id>.glb` TRELLIS.2 sculpt dropped in later automatically takes precedence over these CC0 species meshes.

## Modular city kit props (R8-3-T4, Polyfork CC BY 4.0)

| Prop slot | Kit asset | Polyfork page | License |
| --- | --- | --- | --- |
| `prop_market_stall_a/b` | Souvenir Stand | https://polyfork.dev/asset/souvenir-stand-4ab3f6 | CC BY 4.0 |
| `prop_arch_gate` | Arched Cemetery Gate | https://polyfork.dev/asset/arched-cemetery-gate-bdca7c | CC BY 4.0 |
| `prop_boulder_a` | Limestone Boulder | https://polyfork.dev/asset/limestone-boulder-60c5ca | CC BY 4.0 |
| `prop_boulder_b` | Claw-Scored Boulder | https://polyfork.dev/asset/claw-scored-boulder-c756f3 | CC BY 4.0 |
| `prop_boulder_c` | Red Scoria Rock | https://polyfork.dev/asset/red-scoria-rock-35bb9c | CC BY 4.0 |
| temple column accents | Column Run | https://polyfork.dev/asset/column-run-018da3 | CC BY 4.0 |

Swap logic: `tools/blender/lib/city_kit_lib.py` uses the vendored kit GLB when present and falls
back to the procedural builder otherwise, so the city build never depends on the network.

## Movie reference harvesting (R8-0/R8-1)

`docs/references/VIDEO_SOURCES.json` + `MOVIE_RESEARCH_LOG.md` catalogue the five *My Name is Raj*
films (2011-2018, Cartoon Network India) and verified YouTube full-movie / transformation uploads.
Only thumbnails, storyboard tiles and reference frame cutouts are harvested (CI, fair-use
reference research); **no copyrighted video data is committed**.

## Character provenance & film-accurate attachments (R14-2)

Gate C refuses any character whose `raj_source` is not `raw-sculpt-trellis2`, `mpfb2-cc0` or
`mcp-cc0-rerigged`; Gate C-Provenance (`scripts/verify-provenance.mjs`) enforces
13/13 sourced characters with **zero procedural fallbacks** and cross-checks this file plus
`docs/references/PROVENANCE.json`.

| Character | Primary source ladder | Film-accurate attachments / rig notes |
| --- | --- | --- |
| `raj` | `raw-sculpt-trellis2` override → `mpfb2-cc0` (MakeHuman CC0) | Round gold Mystical Belt buckle + green gem, blue/white raglan tee, khaki cargos, blue sneakers, articulated 5-finger rig + Eye/Jaw |
| `mahi` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Grey bull horns + gold nose ring, red bull hide, purple trousers, hooves, finger rig + Eye/Jaw |
| `bhasma` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Black notched mask with yellow angular eyes, orange flame head, charcoal body, peach-tan fitted pants |
| `kaka` | `raw-sculpt-trellis2` override → `mcp-cc0-rerigged` (Polyfork crow CC BY 4.0) | 3 sweeping forearm wing-blades, removable dark sunglasses, white dhoti + gold mala |
| `makad_singh` | `raw-sculpt-trellis2` override → `mcp-cc0-rerigged` (Polyfork tarantula CC BY 4.0) | Golden chitin spider rig, 8 articulated legs, slate bracer plates, Eye bones |
| `naga` | `raw-sculpt-trellis2` override → `mcp-cc0-rerigged` (Polyfork king cobra CC BY 4.0) | Emerald hood with magenta lining, V-vest, belly plates, Jaw + Eye bones |
| `mayur` | `raw-sculpt-trellis2` override → `mcp-cc0-rerigged` (Mint peacock CC0 1.0) | Golden feather chest, teal eye-spot fan, teal shorts, white sneakers |
| `avasta` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | White jumpsuit + silver-grey V yoke, charcoal domino mask, Chakra Staff socketed to `Hand.R` |
| `demon_scout` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Charcoal-purple horned hide armour, red slit eyes, curved scimitar |
| `asudhama` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Oxblood/black-iron horned warlord armour, crimson cape, greatsword |
| `kaalicharan` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Lich skull face, deathless crown, purple winged-shoulder hooded robe |
| `vizukama` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Unhooded white/yellow split face, twin arms + tail, broadsword socketed to `Hand.R` |
| `zohak` | `raw-sculpt-trellis2` override → `mpfb2-cc0` | Smoke skull head with red eyes, Nimti general collar/kilt, zero shoulder serpents, crystal spear socketed to `Hand.R` |

Reference cutouts for the `raw-sculpt-trellis2` priority pass are selected from the five-film
visual index (`docs/references/FILM_FRAME_ATLAS.json` → `docs/references/film_best_refs/`)
by `tools/assets/cutout_qa.py`. Weapon sockets, ellipsoid face normals (`face_normals.py`) and
finger/eye/jaw rig bone lists are generated in `tools/blender/lib/` and re-used by every build.

## Audio

All SFX, foley, music beds and boss intros are synthesised at runtime by `src/audio/AudioEngine.ts` and `src/audio/FoleySpecs.ts` (Web Audio API). No recorded samples.
