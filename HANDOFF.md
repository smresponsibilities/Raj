# HANDOFF

- Current branch: **`anim-refs-r14`** — R14 five-film exploit pass committed atomically (R14-1 … R14-5) and pushed to `origin/anim-refs-r14`.
  - R14-1: `docs/films/gap-requests/*.json`, `tools/assets/cutout_qa.py` (score_frame), `tools/assets/build-film-atlas.py`, `tools/assets/apply-film-gap-requests.py`, `.github/workflows/film-atlas.yml` (builds `docs/references/FILM_FRAME_ATLAS.json` + `film_best_refs/`, queues film 1/3/5 harvesters).
  - R14-2: `scripts/verify-provenance.mjs` (13/13 sourced gate), PROVENANCE.json + CREDITS.md source ladder/attachments, rig fingers/eyes/jaw + face normals + Hand.R weapon sockets, runtime `FaceRig.ts`, `SceneBudget.ts`, `lod_gen.py --max-tris`, `validate-lods.mjs` 13 characters × LOD1 ≤ 8k / LOD2 ≤ 3k, assets-blender.yml auto-rebuild/commit on `anim-refs-r14` push.
  - R14-3: `CelShading.ts` (Guilty Gear cel materials, packed utility texture, rim/ink outlines), `CombatFeel.ts` (40–65 ms hitstop, stepped keyframe snaps, six finisher smears) wired into CombatSystem/VfxManager/AnimationRig/Game.
  - R14-4: `ChapterRules.ts`, `ChapterData.ts`, `ChapterDirector.ts`, `ChapterArenas.ts` (merged chapter landmarks + living hub cast + 14 ranked villains codex), VfxManager 2-layer Yantra transform, toggleable Solar Sunlight Rule setting, all Ch1–Ch5 canon mechanics.
  - R14-5: `tools/assets/ai_slop_detector.py`, `tools/assets/build-character-audit.py`, `tests/e2e/character-audit.spec.ts`, `tests/e2e/perf.spec.ts`, pair config/workflow wiring, `docs/evidence/R14_EVIDENCE_REPORT.md`.
  - `publish_preview` tsc + Vite build PASSED after every track. CI-only proof is queued on push: film-atlas workflow, Blender sourced rebuild + Gate C / Gate C-LOD / Gate C-Provenance (auto-commit to anim-refs-r14), ci.yml (Vitest + Playwright incl. perf), deploy-pages.yml (`/Raj/audit/characters.html` + audit-preview + character_audit_scores.json commit).
- Earlier R14 animation-depth context (pre five-film pass): `src/engine/AnimationPolish.ts`, `src/engine/AnimationRig.ts`, `src/player/PlayerController.ts`, `scripts/combat-clips.mjs`, `tests/unit/animation-polish.test.ts`; dispatch `Rebuild v8 roster (combat clips)` after merge if the v8 loft roster is regenerated (note: Blender CI now rebuilds sourced MPFB2/CC0 GLBs on push to anim-refs-r14).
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

