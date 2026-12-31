# HANDOFF

- Current work: **R8 autonomous asset harvest** pushed on `main` (see `docs/evidence/R8_EVIDENCE_REPORT.md`):
  - R8-0 research complete (VIDEO_SOURCES.json + MOVIE_RESEARCH_LOG.md, 5 films + compilations verified).
  - R8-1 harvester workflow + script, R8-2 refs→TRELLIS.2 workflow + script, R8-3 MPFB2/Quaternius/city-kit wiring, R8-4 hard anti-primitive Gate C all implemented; verification is the freshly pushed CI chain:
    1. `Harvest Movie References (yt-dlp)` → resolves URLs, harvests reference cutouts, commits `assets/refs/`.
    2. `References to 3D (TRELLIS.2)` (workflow_run chain) → `assets/raw/<id>.glb` → triggers assets rebuild.
    3. `Build 3D Assets (Blender 5.2 LTS)` → MPFB2 humanoids (no procedural fallback; humanoid ids hard-error when MPFB2 missing), Quaternius retarget, CC0 city kit props, Gate C hard anti-primitive fail.
    4. `ci.yml` + `deploy-pages.yml` → tests + `/Raj/audit/` + `audit-preview`.
- New optional CI secrets: `YOUTUBE_COOKIES` (harvester, bot-block fallback) and `HF_TOKEN` (TRELLIS.2 ZeroGPU queues). Both are optional; scripts degrade honestly and record status.
- Local limits unchanged: no shell on device; publish_preview was failing with network errors earlier rounds — verification is delegated to CI.
- Watchpoints for the next non-blocking `github_checks` pass:
  - MPFB2 extension install via `--command extension install-file` (zipball layout verified against the repo, but the CLI flags need one CI run to confirm).
  - TRELLIS.2 gradio endpoint signature is introspected at runtime; failures are recorded in `artifacts/refs-to-3d/status.json` and retried next run.
  - Polyfork kit prop orientation (their +Z-front convention vs the pipeline's) may need a yaw tweak after the first contact sheet.
  - R4 thresholds (HUD overlap >2px, pitch 6–24°, grounding ≤0.08 m, anti-grey-void) and Gate C budgets were NOT touched.
- Next check (one non-blocking call): `github_checks status ref=main` — inspect the harvest/refs-to-3d/assets-blender/ci/deploy runs; add `FIX-CI-*` ledger entries for any completed failure and fix without relaxing gates.

<details>
<summary>R5 history (pre-R8)</summary>

- R5-T2: `workflow_run` bridge (Blender auto-commits → CI + Deploy). R5-T3: r188 sky hardening (`src/engine/skyGeometry.ts`, `tests/unit/sky-rig.test.ts`). R5-T4: raw drop-in budget/yaw import + preflight gate + checklist.
- Local verification limits: no shell on device; `publish_preview` failed 3× with "network connection was lost", so `tsc --noEmit`, Vitest and the Vite build are verified by the pushed CI run only. Python/Blender changes are CI-only.
- Push notes: local branch is `master`; push with `git_push remote_branch: main`. Pushing `tools/blender/**` starts a fresh `assets-blender.yml` rebuild whose auto-commit `[skip ci]` flows into CI + Deploy through the `workflow_run` bridge.
</details>

