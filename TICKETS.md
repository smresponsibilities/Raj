# TICKETS

Status legend: TODO / IN_PROGRESS / PASS / FAILED / BLOCKED. Proof is recorded from fresh local checks or CI runs.

## Phase 0 — Foundation
- [ ] P0-T1 `IN_PROGRESS` | Build shared `tools/blender/lib/` (material, rig, anim, render QA, geometry) and `package.json` | Proof: authored and pushed; awaiting CI compileall/run
- [ ] P0-T2 `IN_PROGRESS` | Build `scripts/validate-assets.mjs` Gate C validator | Proof: authored and pushed; awaiting CI run
- [ ] P0-T3 `IN_PROGRESS` | Create `.github/workflows/assets-blender.yml` with Blender 5.2.6 cache, build, optimize, validate, contact sheets, artifact upload and guarded asset commit | Proof: pushed; awaiting first completed CI run

## Phase 1 — First Playable Hero + City Kit
- [ ] P1-T1 `IN_PROGRESS` | Build `raj` generator (Mystical Belt, spiky hair, saffron/navy tunic) | Proof: authored/pushed; awaiting CI
- [ ] P1-T2 `IN_PROGRESS` | Build Mystic City modular kit (`temple_spire`, `city_blocks`, `destructible_pillar`, `city_props`) | Proof: authored/pushed; awaiting CI
- [ ] P1-T3 `IN_PROGRESS` | Push Phase 1 and inspect first CI run | Proof: pushed; queued run seen on main

## Phase 2 — Hero Roster A
- [ ] P2-T1 `IN_PROGRESS` | Build `mahi` | Proof: committed/pushed; awaiting CI
- [ ] P2-T2 `IN_PROGRESS` | Build `bhasma` | Proof: committed/pushed; awaiting CI
- [ ] P2-T3 `IN_PROGRESS` | Build `kaka` (+ `Fly`, `DiveBomb`) | Proof: committed/pushed; awaiting CI
- [ ] P2-T4 `IN_PROGRESS` | Build `makad_singh` (+ `Crawl`, `WebShot`) | Proof: committed/pushed; awaiting CI
- [ ] P2-T5 `IN_PROGRESS` | Build `naga` (+ `Slither`, `CoilCrush`) | Proof: committed/pushed; awaiting CI

## Phase 3 — Heroes B + Bosses
- [ ] P3-T1 `IN_PROGRESS` | Build `mayur` (+ `HypnoDance`) | Proof: committed/pushed; awaiting CI
- [ ] P3-T2 `IN_PROGRESS` | Build `avasta` | Proof: committed/pushed; awaiting CI
- [ ] P3-T3 `IN_PROGRESS` | Build `demon_scout` | Proof: committed/pushed; awaiting CI
- [ ] P3-T4 `IN_PROGRESS` | Build `asudhama` | Proof: committed/pushed; awaiting CI
- [ ] P3-T5 `IN_PROGRESS` | Build `kaalicharan` | Proof: committed/pushed; awaiting CI
- [ ] P3-T6 `IN_PROGRESS` | Build `vizukama` | Proof: committed/pushed; awaiting CI
- [ ] P3-T7 `IN_PROGRESS` | Build `zohak` | Proof: committed/pushed; awaiting CI

## Phase 4 — CI Verification & Final QA
- [ ] P4-T1 `TODO` | Verify `assets-blender.yml` passes for full roster and City kit, fix all CI failures, confirm optimized GLBs and QA sheets committed | Proof: pending

## Failure Ledger

