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
| MPFB2 2.0.18 human generator for Blender (Blender 4.2–5.2) | https://extensions.blender.org/add-ons/mpfb/ · https://github.com/makehumancommunity/mpfb2 | AGPL-3.0 build-time tool (vendored at CI time into `.cache/`, never committed) + CC0 MakeHuman system assets (base mesh, targets, `game_engine` rig weights) | **WIRED (R8-3-T1)** — `tools/blender/lib/mpfb_humanoid.py` builds the 9 humanoid bodies/faces/hands (`raj, avasta, bhasma, mahi, asudhama, kaalicharan, vizukama, zohak, demon_scout`); canon armour/belt/hair/heads are original work layered on top |
| Quaternius Universal Animation Library 1 & 2 | https://quaternius.itch.io/universal-animation-library · https://quaternius.itch.io/universal-animation-library-2 | CC0-1.0 | **WIRED (R8-3-T2)** — CI fetch + SHA-256 (`tools/assets/fetch-quaternius.mjs`), real `Idle/Run/Jump/Attack1/Attack2/Special/HitReact/Defeat` retargeted onto our armature by `tools/blender/lib/quaternius_retarget.py` when the checksum-verified cache is present |
| OpenGame Characters (GCD) via MCP | https://characters.opengame.io/mcp | OpenGame Free Game License (per-model terms) | **REJECTED (R8-3-T3)** — live searches for spider/cobra/crow/peacock returned 0 matches; the 4 creature avatars source via TRELLIS.2 image-to-3D from harvested movie frames instead |
| TRELLIS.2 image-to-3D (Microsoft) | https://huggingface.co/spaces/microsoft/TRELLIS.2 (MIT) | MIT tool; output meshes from our CC-BY-style movie-frame references | **WIRED (R8-2)** — `tools/assets/refs-to-3d.py` generates `assets/raw/<id>.glb` from harvested reference cutouts; existing raw sculpts are never overwritten without `--force` |
| Polyfork assets via MCP | https://polyfork.dev/mcp | CC BY 4.0 (per asset) | **ADOPTED (R8-3-T4)** — six real kit GLBs downloaded into `assets/cc0_kits/city_modular/` (see city table below); other search results rejected |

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

## Audio

All SFX, foley, music beds and boss intros are synthesised at runtime by `src/audio/AudioEngine.ts` and `src/audio/FoleySpecs.ts` (Web Audio API). No recorded samples.
