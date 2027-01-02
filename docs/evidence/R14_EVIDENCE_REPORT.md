# R14 Five-Film Exploit Pass — Evidence & Verification

Branch: `anim-refs-r14`. Every change is committed atomically per track
(R14-1 … R14-5) and pushed to `origin/anim-refs-r14`.

## What was implemented

### R14-1 — Film capture gaps + 5-film visual index
- `docs/films/gap-requests/film-1.json`, `film-3.json`, `film-5.json` add exact
  missing capture picks (times within verified scene windows from each film's
  `film.json`): Film 1 Mystical Belt close-ups, Pali Nagar mela/Kanika circus
  tent/Ferris wheel, Dr. Jung forest fight, Asudhama cave shrine, red-eye beam,
  mirror reflection defeat, blood-imp spawns. Film 3 closes the 19-minute
  spliced window with original-snippet picks + Divine Belt arena/Netran, Ret
  Danav clay trio dissolve, Nidrasur nightmare flute beats and records the
  splice metadata. Film 5 fills Nimti Fort ext/int, Bakra, Zohak stealing the
  Golden Winged Belt, Corrupted Shadow Avatars, Avasta Chakra Staff double-ring
  beam and Crystal Astral Sanctum monoliths.
- `tools/assets/apply-film-gap-requests.py` merges those picks into the film
  branches' harvest configs; `.github/workflows/film-atlas.yml` commits and
  dispatches the film harvesters (`film-1/3/5-frames.yml`) via `gh workflow run`
  without blocking the main branch.
- `tools/assets/cutout_qa.py` adds `score_frame()` (interior sharpness,
  symmetry, zero edge-clipping, exposure). `tools/assets/build-film-atlas.py`
  indexes every capture from all five film branches into
  `docs/references/FILM_FRAME_ATLAS.json` with the required tags
  (`film`, `timestamp_s`, `characters[]`, `outfit_type`, `angle`, `vfx_type`,
  `arena`, `spliced`, `topic`) and extracts the top-3 clean refs per character
  + top-5 lighting palettes per film into `docs/references/film_best_refs/`.
  The workflow validates 5/5 films, 13/13 characters × 3 refs, 5 palettes each.

### R14-2 — Provenance gate, rig polish, mobile LOD budgets
- `scripts/verify-provenance.mjs` (Gate C-Provenance + `--ledger-only` ledger
  check) enforces 13/13 sourced characters with zero procedural fallbacks and
  cross-checks `docs/references/PROVENANCE.json` + `CREDITS.md` (updated with
  the film-accurate attachment table and source priority ladder).
- `tools/assets/refs-to-3d.py` now accepts `docs/references/film_best_refs/`
  cutouts as priority-1 `raw-sculpt-trellis2` inputs; the existing QuadriFlow +
  Cycles CPU bake path (`rig_lib._raw_budget`, `sculpt_bake.py`) runs on them.
- Rig: `rig_lib._face_and_finger_bones` adds Eye.L/Eye.R, Jaw and 5×3-joint
  articulated fingers to every biped; Eye bones added to Naga and Makad Singh
  (13/13 covered). `face_normals.py` applies a smooth ellipsoid proxy Data
  Transfer (with direct ellipsoid fallback) to face vertices. `weapons.py`
  detaches Avasta’s Chakra Staff, Zohak’s crystal spear and Vizukama’s
  broadsword into `Hand.R` sockets. Runtime `FaceRig.ts` adds independent eye
  look-at tracking (locked enemy / photo camera) and callout viseme lip-sync.
- `lod_gen.py` adds `--max-tris`, `validate-lods.mjs` enforces 13/13 characters
  LOD0 ≤ 18k / LOD1 ≤ 8k / LOD2 ≤ 3k (plus city kits) and preserves skin/clips;
  `assets-blender.yml` builds, validates and commits all sourced GLBs + LODs
  on `anim-refs-r14` pushes. Runtime `SceneBudget.ts` enforces ≤ 60 draw calls
  and ≤ 195k active triangles; boss/enemy LOD swaps use the shared thresholds.

### R14-3 — Guilty Gear Xrd shading & animation techniques
- `CelShading.ts`: matte cloth/skin toon materials with bias-shifted 2-tone
  gradient maps (roughness targets 0.75–0.86), metallic trim PBR with tight
  0.25–0.38 roughness, packed RGBA utility texture (shadow bias / metallic
  mask / rim / ink weight), vertex-colour-weighted inverted-hull ink outlines
  (0.006 m LOD0, thinned around facial features, hidden on LOD2).
- `CombatFeel.ts`: 40–65 ms clamped finisher hitstop, stepped 12–15 fps
  keyframe snap windows wired through `AnimationRig`, and smear/squash specs
  for Mahi charge, Kaka sonic dive, Bhasma fire palms, Naga electric fang,
  Mayur diamond feather volley and Avasta purifying beam.

### R14-4 — Five-playable chapters, canon mechanics & hub cast
- `ChapterRules.ts` / `ChapterData.ts` / `ChapterDirector.ts`: all five film
  chapters with their exact mechanics (see tests in
  `tests/unit/r14-chapters.test.ts`), toggleable Solar Sunlight Rule setting
  in `SaveManager` + HUD Settings row, 2-layer Yantra specification.
- `VfxManager.spawnYantraTransformation` implements the pooled 2-layer Yantra
  effect (5-petal golden/black lotus gear ring, 5-pointed pentagon avatar
  spinner, crimson lightning silhouette, red-gold liquid wipe).
- `ChapterArenas.ts` builds merged, low-draw-call film landmarks per chapter
  (animated Pali Nagar Ferris wheel + mela tents, Asudhama cave shrine,
  7-jump Kavach Temple platforms, Yakshi matkas, Aflatoon arcade portal, Ret
  Danav clay trio, Nightmare spires/vortex, Vizzukama fortress gate + red cape,
  Nimti Fort + Crystal Astral Sanctum monoliths) and the merged living hub cast
  (Meera, Bala, Roshan, Rishi Satya Vachan, Bakra) with 14 ranked villains
  codex exposed through debug API (`setChapter`, `getChapterState`, `talkHub`,
  `getCodex`, `getVillains`, `getYantraState`).

### R14-5 — Side-by-side audit, perf gate & proof
- `tools/assets/ai_slop_detector.py` + `tools/assets/build-character-audit.py`:
  builds 13 five-column side-by-side sheets (Real Film Frame | 3D Neutral
  A-Pose | 3D Action Pose | Face Expression Close-up | Wireframe + Provenance
  Badge), runs ai_slop_detector with film-frame palette expectations plus
  silhouette IoU / palette drift against `FILM_FRAME_ATLAS.json`, writes
  `docs/references/character_audit_scores.json` and
  `audit-dist/characters.html` (published under `/Raj/audit/characters.html`
  and into the orphan `audit-preview` branch by `deploy-pages.yml`).
- `tests/e2e/character-audit.spec.ts` captures the 13 × 4 3D views through the
  viewer debug API; `tests/e2e/perf.spec.ts` measures p50/p95 frame time,
  draw calls ≤ 60, active triangles ≤ 195k, zero geometry/texture growth across
  20 swaps + 5 destructible pillars, WebGPU/WebGL2 fallback and zero >2px HUD
  overlap at 390×844 portrait and 844×390 landscape.

## Verification performed in this session
- `publish_preview` PASSED after R14-2, R14-3, R14-4 and R14-5 edits
  (tsc --noEmit + Vite production build on the repository state; preview
  https://raj-a0mu--preview.freemilk.app).
- Heavy gates run in GitHub Actions (no shell or Blender on the device):
  - `Film Atlas + Capture Gap Patch (R14-1)` on push — builds
    `FILM_FRAME_ATLAS.json` + `film_best_refs/` and dispatches Film 1/3/5
    harvest workflows.
  - `Build 3D Assets (Blender 5.2 LTS)` on push to `anim-refs-r14` — rebuilds
    13 sourced characters with MPFB2/CC0 species, writes LOD1 ≤ 8k / LOD2 ≤ 3k
    for every character, runs Gate C (13/13 sourced), Gate C-LOD (32/32) and
    Gate C-Provenance, then commits the GLBs + manifest and triggers
    `ci.yml` / `deploy-pages.yml` through the `workflow_run` bridge.
  - `ci.yml` — manifest drift, tsc, Vite build, Vitest (including new
    `r14-engine`, `r14-shading`, `r14-chapters` suites), Playwright desktop +
    mobile including the new `perf.spec.ts`, audit capture including
    `character-audit.spec.ts`.
  - `deploy-pages.yml` — publishes `/Raj/audit/characters.html` + sheets,
    commits `character_audit_scores.json` back to the branch and updates the
    `audit-preview` branch.
- Honest limits: this device has no shell, so Vitest/Playwright/Blender and
  the YouTube harvesters were not executed locally; their proofs are the
  pushed workflow runs. Gate C, Gate C-LOD, provenance checks and R4 visual
  thresholds were not weakened.
