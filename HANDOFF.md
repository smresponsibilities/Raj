# HANDOFF

- Current branch: **`anim-refs-r14`** (created from `origin/main` `cc5bb6b`) — R14 animation depth pass + research, uncommitted until the user commits.
  - Research: `docs/references/MOVIE_RESEARCH_LOG.md` R14 section (FMHY `/video`, per-film YouTube/Dailymotion/XON availability, `fmhy.bet` redirect, screenshots in chat scratchpad) and `docs/RESEARCH_LOG.md` R14 (Game Anim 12 principles, 60 FPS attack phase budgets, the JS-baked combat clip gap).
  - Frames: `docs/references/show_frames/` — all 80 YouTube L2 storyboard tiles for the 5 full films (2,000 frames at 10 s intervals) plus `index.html` gallery and `README.md` with timestamps and observed character moments. `raj_v8_ultimate_all_in_one_pack/references/aaa_3d_turnarounds`, `user_show_frames` and 16 unused amerime sheets were deleted (kept amerime 12 + 16–27 for the roster builder/tests) plus the gitignored pack zip, to bring the repo under the 100 MB preview limit; `publish_preview` now passes.
  - Code: `src/engine/AnimationPolish.ts` + `src/engine/AnimationRig.ts` (runtime secondary motion on capes/tails/fans/hoods/wings/serpents/arm2/spider parts/lower Naga spine, bounded ≤7°/axis, plus one-shot kick), `src/player/PlayerController.ts` (landing squash spring, jump/air stretch, speed lean, turn bank), `scripts/combat-clips.mjs` (Guard/Parry/Counter/Land/Dash re-keyed with anticipation→contact→follow-through→recovery and all-joint keying + secondary appendage motion).
  - Tests: `tests/unit/animation-polish.test.ts` (polish math, no-compounding mixer layering, in-memory `@gltf-transform/core` clip-bake coverage) + `scripts/combat-clips.d.mts`. `publish_preview` tsc + Vite build PASSED on this branch (`https://raj-a0mu--preview.freemilk.app`); Vitest/Playwright and the roster rebake still need the pushed CI run.
  - After merge: dispatch **Rebuild v8 roster (combat clips)** (`.github/workflows/roster-v8.yml`) to bake the upgraded clips into the 13 GLBs + LODs + manifest; it runs `npm run roster:v8`, typecheck and Vitest, then commits to the dispatched branch.
- Earlier R8.5 context (on `main`): **R8.5 CI audit & pipeline hardening** (see `TICKETS.md` R8.5 section + `docs/evidence/R8_EVIDENCE_REPORT.md`):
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

