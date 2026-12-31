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

## Human & creature bases (evaluated, not yet committed)

| Candidate | Source | License | Status |
| --- | --- | --- | --- |
| MPFB2 2.0.18 human generator for Blender (Blender 4.2–5.2) | https://extensions.blender.org/add-ons/mpfb/ · https://github.com/makehumancommunity/mpfb2 | GPL-3.0 build-time tool (never committed to repo) + CC0 MakeHuman system assets | Evaluated; CI install path documented in `docs/references/PROVENANCE.json`; not yet wired into character builds |
| Quaternius Universal Animation Library | https://quaternius.com | CC0-1.0 | Candidate for authored humanoid clips; not yet downloaded |
| OpenGame Characters (GCD) via MCP | https://characters.opengame.io/mcp | OpenGame Free Game License (per-model terms) | Search results rejected; no files used (see PROVENANCE.json) |
| Polyfork assets via MCP | https://polyfork.dev/mcp | CC BY 4.0 (per asset) | Search results rejected; no files used (see PROVENANCE.json) |

## Audio

All SFX, foley, music beds and boss intros are synthesised at runtime by `src/audio/AudioEngine.ts` and `src/audio/FoleySpecs.ts` (Web Audio API). No recorded samples.
