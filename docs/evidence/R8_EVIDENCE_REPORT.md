# R8 Evidence Report — Autonomous Asset Harvest

Date: 2027-01-01. Session: R8-0 → R8-4 executed autonomously (goal-runner), no procedural
fallback paths left open for characters. Environment limits are stated per item; nothing is
claimed as verified that was not verified.

## R8-0 — Exhaustive websearch & video/movie catalog — DONE (verified in-session)

- All 5 film wiki pages fetched live (`hindi-dubbing.fandom.com` `?action=raw`): Raj aur Asudama
  Ki Ladal (2011-08-19), Raj Ki Nayi Chunatiyaan (2012-10-12), Attack of the Demons (2013-09-18),
  Vizzukama Ki Takaar (2017-06-23), Return of Zohak (2018-11-09), with cast and premises.
- Verified YouTube uploads (title + channel + duration, live search): full movies for films
  1, 2, 3 (playlist), 4, 5 (1.3L+ views; wiki-external URL `LhSjZtN-XdI`), plus 11
  transformation/avatar/title compilations covering all 13 characters.
- Outputs: `docs/references/VIDEO_SOURCES.json` (movies, compilations, per-character caption
  queries, image fallbacks) and `docs/references/MOVIE_RESEARCH_LOG.md`.
- Honest limits: this device's static-mode browser cannot expose YouTube hrefs, so all but one
  exact watch URL is resolved *by the CI harvester* (`ytsearch` + title/channel/duration match)
  and written back into the JSON. The harvester locates exact character timestamps from captions,
  not by hand.

## R8-1 — CI video & frame harvester — IMPLEMENTED (CI-verifies)

- `.github/workflows/harvest-refs.yml`: `AnimMouse/setup-yt-dlp@v3` (ffmpeg+aria2) with optional
  `YOUTUBE_COOKIES` (`AnimMouse/setup-yt-dlp/cookies@v3`), Pillow/numpy/rembg, triggers on
  `VIDEO_SOURCES.json` changes + `workflow_dispatch`.
- `tools/assets/harvest-video-refs.py`: resolves + re-verifies every video, pulls
  thumbnails/storyboards, `--write-auto-sub --sub-lang en,hi` caption scanning for
  spoken-name timestamps, `--download-sections` + `ffmpeg select='gt(scene,0.35)'` frame
  extraction, rembg/BiRefNet-style cutout + alpha-bbox centring + sharpness/resolution scoring,
  best front/3-4 reference per character into `assets/refs/<id>.png`, contact sheet
  `artifacts/ref-sheets/movie-refs-sheet.png`, and a per-URL `status.json`.
- Bot-block fallback: direct `i.ytimg.com` maxresdefault/hqdefault + storyboard tile slicing +
  Fandom poster pages, never failing the run empty.

## R8-2 — Reference-to-3D mesh pipeline — IMPLEMENTED (CI-verifies)

- `tools/assets/refs-to-3d.py`: for every `assets/refs/<id>.png` without a verified
  `assets/raw/<id>.glb`, calls **microsoft/TRELLIS.2** (verified Space, gradio SDK) via
  `gradio_client` with `HF_TOKEN` support, endpoint introspection, retry/backoff and fallback
  spaces (`trellis-community/TRELLIS`, `Upsampler/trellis-2`). Writes `assets/raw/<id>.glb`,
  whose commit triggers `assets-blender.yml` (existing QuadriFlow/bake/rig/export pipeline).
- `.github/workflows/refs-to-3d.yml`: `workflow_run` chained after the harvester + push on
  `assets/refs/**`; never overwrites an existing raw sculpt without `--force`.

## R8-3 — Zero procedural fallbacks — IMPLEMENTED (CI-verifies)

- **T1 MPFB2**: verified headless API from the MPFB2 source (HumanService.create_human,
  add_builtin_rig('game_engine'), TargetService; system data bundled in the zipball's
  `src/mpfb/data`). `tools/blender/lib/mpfb_humanoid.py` builds real anatomical
  bodies/faces/hands for the 9 humanoid ids with per-character phenotypes, binds them to the
  canonical rig (ARMATURE_AUTO + nearest-bone fallback), budgets triangles, and layers the canon
  accessory kit (belt, wardrobe, capes, tail, serpents, weapons, creature heads from
  archetypes, authored hair caps, Mahi hooves). `character_builder.build_from_spec` hard-errors
  when MPFB2 is missing for a humanoid id — no silent procedural fallback.
- **T2 Quaternius**: `tools/assets/fetch-quaternius.mjs` (itch.io free-pack flow, SHA-256,
  provenance JSON) + `tools/blender/lib/quaternius_retarget.py` retargeting real
  Idle/Run/Jump/Attack1/Attack2/Special/HitReact/Defeat onto our armature (base procedural
  fcurves preserved for unmapped rig chains so cross-fades stay safe).
- **T3 non-humanoids**: OpenGame searched live — 0 spider/cobra/crow/peacock characters exist;
  `kaka`, `makad_singh`, `naga`, `mayur` therefore source via the R8-2 TRELLIS.2 path
  (`raw-sculpt-trellis2`). `rig_lib.import_raw_and_bind` remains the drop-in cleaner
  (strips rigs, QuadriFlow/bake, auto weights).
- **T4 city kits**: six real CC BY 4.0 Polyfork GLBs downloaded into
  `assets/cc0_kits/city_modular/` (market stall, stone arch gate, 3 boulders, temple column
  run) with a swap hook in `mystic_city.build_city_props` (`tools/blender/lib/city_kit_lib.py`)
  that guarantees NORMAL/TEXCOORD_0 and canonical sizing. Sources, URLs and licenses logged in
  `CREDITS.md` + `PROVENANCE.json`. Note: Polyfork has no Indian-temple kit; the closest
  modular ancient-architecture pieces were adopted, and an Indian sandstone kit remains a
  `report_need` gap.

## R8-4 — Hard anti-primitive gate & audit proof — IMPLEMENTED

- `scripts/validate-assets.mjs` Gate C now **hard-fails** any character whose `raj_source` maps
  outside `raw-sculpt-trellis2 / mpfb2-cc0 / mcp-cc0-rerigged` (legacy `mcp-sourced` allowed);
  the old warning is gone.
- CI inspection of `80f0d40` and the newly triggered R8 workflows happens after this push
  (non-blocking, phase boundary); `FIX-CI-*` entries are added to the ledger on any failure.
- Audit surface: the harvester commits the reference contact sheet, and `deploy-pages.yml`
  (unchanged thresholds) continues to publish `/Raj/audit/` + `audit-preview` with the Gate C
  evidence JSON (which now carries the hardened sourceType). `TICKETS.md` and `HANDOFF.md`
  updated in the same push.

## What runs where next (verification chain)

1. `Harvest Movie References` → resolves URLs, harvests refs, commits cutouts + status.
2. `References to 3D` (workflow_run chain) → TRELLIS.2 raw meshes into `assets/raw/`.
3. `Build 3D Assets (Blender)` (raw-push trigger) → MPFB2 humanoids, Quaternius motion,
   kit props, Gate C with the hard anti-primitive gate, contact sheets, manifest.
4. `ci.yml` + `deploy-pages.yml` → tests + `/Raj/audit/` + `audit-preview`.

Any failure surfaces in CI logs and is fixed without weakening R4 or Gate C thresholds;
genuinely unfixable items are recorded as BLOCKED in `TICKETS.md`, never faked PASS.
