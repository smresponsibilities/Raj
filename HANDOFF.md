# HANDOFF

- Current work: **R8.5 CI audit & pipeline hardening** on `main` (see `TICKETS.md` R8.5 section + `docs/evidence/R8_EVIDENCE_REPORT.md`):
  - Audited real `3c31def` CI logs (assets-blender / deploy-pages / refs-to-3d / ci — exact failures in TICKETS FIX-CI-19..23).
  - Fixed MPFB2 zipball layout (`src/mpfb`, depth 3), added MakeHuman CC0 System Assets pack download + headless verification, rewrote Quaternius itch.io fetcher to the verified flow, rewrote retarget with pose-space FK alignment + Attack1 sanity gate.
  - Added CC0 species meshes for the 4 non-humanoids (`assets/cc0_kits/animals/{makad_singh,naga,kaka,mayur}.glb`) re-rigged via `rig_lib.import_cc0_animal` (`mcp-cc0-rerigged`), raw TRELLIS.2 override still first.
  - Video refs: direct-verified URLs (Movie 1/2/5 + Full Story Recap), poster-thumbnail cutout sanity filter, TRELLIS.2 max 3/run priority + persistent quota state, `--force` argparse fix.
  - CI fixes: viewer triangle assertion reads manifest; draw-call telemetry captured at end of `pipeline.render()` (`lastFrameCalls`) and render-budget test waits a settled frame; thresholds untouched.
- Verification chain to watch (fresh pushed run): `Harvest Movie References` → `References to 3D (TRELLIS.2)` → `Build 3D Assets (Blender 5.2 LTS)` → `ci.yml` + `deploy-pages.yml` (`workflow_run` bridge). Record exact passing run IDs + `sourceType` counts (expect 13 sourced / 0 procedural fallbacks) in `TICKETS.md` R8.5-T5 and below once complete.
- Earlier R8 context (kept for reference):
  - R8-0 research complete (VIDEO_SOURCES.json + MOVIE_RESEARCH_LOG.md, 5 films + compilations verified).
  - R8-1 harvester workflow + script, R8-2 refs→TRELLIS.2 workflow + script, R8-3 MPFB2/Quaternius/city-kit wiring, R8-4 hard anti-primitive Gate C all implemented; verification is the freshly pushed CI chain.
  - New optional CI secrets: `YOUTUBE_COOKIES` (harvester, bot-block fallback) and `HF_TOKEN` (TRELLIS.2 ZeroGPU queues). Both are optional; scripts degrade honestly and record status.
  - Local limits unchanged: no shell on device; publish_preview was failing with network errors earlier rounds — verification is delegated to CI.
  - Watchpoints: MPFB2 extension CLI flags + import shim need one CI run to confirm; TRELLIS.2 gradio endpoint signature is introspected at runtime; Polyfork kit prop orientation (their +Z-front convention vs the pipeline's) may need a yaw tweak after the first contact sheet.
  - R4 thresholds (HUD overlap >2px, pitch 6–24°, grounding ≤0.08 m, anti-grey-void) and Gate C budgets were NOT touched.

<details>
<summary>R5 history (pre-R8)</summary>

- R5-T2: `workflow_run` bridge (Blender auto-commits → CI + Deploy). R5-T3: r188 sky hardening (`src/engine/skyGeometry.ts`, `tests/unit/sky-rig.test.ts`). R5-T4: raw drop-in budget/yaw import + preflight gate + checklist.
- Local verification limits: no shell on device; `publish_preview` failed 3× with "network connection was lost", so `tsc --noEmit`, Vitest and the Vite build are verified by the pushed CI run only. Python/Blender changes are CI-only.
- Push notes: local branch is `master`; push with `git_push remote_branch: main`. Pushing `tools/blender/**` starts a fresh `assets-blender.yml` rebuild whose auto-commit `[skip ci]` flows into CI + Deploy through the `workflow_run` bridge.
</details>

