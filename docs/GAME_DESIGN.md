# MY NAME IS RAJ — Game Design & Engineering Brief

## Player promise

Become any of the eight canon heroes of the Mystical Belt, tear through the Golden Temple Plaza and bring down four sealed bosses in a fast, readable third-person action game that runs on phone and desktop from the same build.

## Design brief

- **Fantasy**: shift between Raj, Mahi, Bhasma, Kaka, Makad Singh, Naga, Mayur and Avasta mid-combo while fighting through the Mystic City.
- **Target feeling**: snappy traversal, heavy readable impacts, slow-motion tactical belt swaps, telegraphed boss duels.
- **Primary verb**: attack and transform (Mystical Belt wheel / quick-swap).
- **Secondary verbs**: sprint, double jump, air dash / flight / form shift, dash-cancel combos, break pillars.
- **Core loop contract**: The player picks a hero and attacks telegraphed enemies/bosses to clear a mission while energy, cooldowns and boss AoE rings create risk; victory unlocks the next hero/mission and ultimately Master Control, defeat offers a fast retry.
- **Risk / reward**: specials and ultimates spend energy that is shared with belt swaps; Master Control removes that tension in Sandbox/Training and after the final boss.
- **Non-goals**: online multiplayer, gacha, external API keys or paid services.

## Core loop contract (proven in code)

| Clause | Where it lives |
| --- | --- |
| Verb mapped to real input | `src/engine/InputController.ts` (keyboard, mouse, touch joystick, virtual buttons) → `CombatSystem.tryPlayerMove` |
| Objective visible in HUD | `Hud.setObjective`, boss bar, minimap radar, mission cards in the main menu |
| Pressure in the first minute | `demon_scout` patrol → chase → 0.72s telegraphed strike rings; bosses with 3-phase AoE tables |
| Reward changes state | Mission clear unlocks heroes in `src/game/Game.ts` (`UNLOCK_BY_MISSION`) and persists in `localStorage` |
| Failure teaches & retry is fast | Defeat overlay with Retry, 1.8s mission transition, 1.6s auto-revive in Sandbox/Training |
| Restart invites replay | `enterMode` resets pillars, enemies, cooldowns, energy and boss in under a second |

## Modes

- **Adventure**: four boss missions in order — Asudhama → Kaalicharan → Vizukama → Zohak. Each kill unlocks the next mission and one hero (`makad_singh`, `naga`, `mayur`, `avasta`). Defeating Zohak unlocks **Master Control** (free swaps, instant belt).
- **Sandbox**: all 8 heroes, Master Control on by default, `M` opens the **Spawn & World** menu (scout, squad ×3, training dummy, any boss, Sunset/Day/Night lighting, Respawn Pillars, Clear Enemies).
- **Training**: respawning dummy (620 HP, returns after 1.5s), combo counter, live DPS readout, rapid ultimate (1.6s cooldown, 0 energy).

## Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move | WASD / arrows | left virtual joystick |
| Sprint | Shift | Sprint button |
| Jump / double jump | Space | Jump button |
| Dash / traversal dash | E | Dash button |
| Hero traversal | G (Kaka flight, Makad mini ↔ giant) | Flight / Form button |
| Attack 1 / Attack 2 | J or LMB / K or RMB | Strike / Heavy buttons |
| Special / Ultimate | F / R | Special / Ultimate buttons |
| Mystical Belt wheel | Q or Tab (slow-mo 0.25×) | Belt button (tap a slot to swap) |
| Quick-swap | V | — (belt wheel) |
| Master Control | T | belt wheel / pause / spawn menu |
| Spawn & World menu | M (Sandbox) | Spawn panel |
| Pause | P / Escape | Menu button |

## Canon heroes (4 moves + traversal)

| Hero | Attack 1 | Attack 2 | Special | Ultimate | Traversal / passive |
| --- | --- | --- | --- | --- | --- |
| Raj | Mystic Arrow (projectile) | Triple Volley (spread ×3) | Belt Pulse (AoE knockback) | Mystic Barrage (10 waves) | Double jump + air dash |
| Mahi | Horn Bash (cone) | Bull Charge (pillar-breaking dash) | Quake Slam (5.6m AoE) | Pillar Breaker (4 shockwaves) | Trample sprint; **red weakness** |
| Bhasma | Ember Fireball (explosive) | Flame Dash (burning dash) | Volcanic Nova (6.6m AoE) | Eruption (3-wave zone) | Flame dash; **water weakness** |
| Kaka | Talon Slash | Dive-Bomb Launcher (launch/dive + slam) | Wing Gust (wide knockback) | Cyclone (pulling zone) | **True 3D flight** toggle with pitch/bank |
| Makad Singh | Web Snare (2s stun) | Leap Slam (slam AoE) | Radiation Pulse | Web Domain (stun pulses) | **Mini ↔ giant** scale + collider |
| Naga | Venom Spit | Venom Lunge (stun dash) | Coil Crush | Serpent Storm | Slither speed + water-pool dash boost |
| Mayur | Feather Volley (5 feathers) | Homing Plumes (6 homing) | Hypnotic Dance (2.8s AoE stun) | Feather Tempest | Glide (hold jump) |
| Avasta | Golden Chain Lash (2 hits) | Chain Sweep (185° arc) | Chain Bind (2.5s stun) | Hyper Beam (24m line, 3 ticks) | Golden chain zip dash |

## Bosses

| Boss | Title | Phase tables | Weakness |
| --- | --- | --- | --- |
| Asudhama | The Crimson Ravager | AoE/dash → +ring → +summon | Mystic |
| Kaalicharan | The Lich of Kali Yuga | Volley/ring → +AoE → +summon | Light |
| Vizukama | The Twin-Arm Serpent | Volley/dash → +ring/AoE → +summon | Fire |
| Zohak | The Serpent King | AoE/volley → +ring/dash → +summon | Water |

Every attack is telegraphed with a floor ring for 0.75–1.05s before damage resolves. Bosses transition phases at 66% and 33% HP with a transformation flash, roar and pattern reset. The 2.5s intro fly-by is a Catmull-Rom spline with letterbox bars and title card; Space/Enter/tap skips, followed by a 0.6s blend back to the SpringArm camera.

## Mystic City & level plan

- **Spatial format**: circular Golden Temple Plaza, radius 24m, enclosed by invisible Rapier walls and a ring of skyline city blocks (instanced, 33–43m out, LOD-ready).
- **Landmarks**: Golden Temple Spire to the north (18m, collidable base), sacred water pool to the west (`Naga` water dash zone), south arch gate, lantern ring, market stalls, boulders.
- **Jumpable rooftops**: five sandstone terraces inside the arena (2.3–3.5m high) scaled to double-jump reach (single jump ≈ 2.0m, double ≈ 3.8m) with Rapier box colliders.
- **Breakables**: eight destructible pillars on a 14.5m ring; breaking one hides the intact mesh, spawns 8 Rapier convex-hull Voronoi debris chunks with impulses, disposes geometry/mesh after 4s and restores the pillar after 14s.
- **Encounter flow**: player spawns at the south edge facing the spire; boss spawns at (0, −7.5); scout spawn points ring the centre; boss summons recycle the 6-slot demon scout pool.

## Physics & architecture

- **Engine locks**: `three@0.188.0` (exact), `@dimforge/rapier3d-compat@0.21.0`, `WebGPURenderer` with automatic WebGL2 fallback, `AgXToneMapping`, `Timer`, `HDRLoader` helper, `PCFShadowMap`, `GLTFLoader` + `MeshoptDecoder`, `SkeletonUtils.clone` for every multi-instance enemy, `RenderPipeline` + `BloomNode` (no removed r188 passes).
- **Sky & IBL**: procedural `SkyMesh` atmosphere for Sunset / Day / Night, PMREM environment rendered from a cloud-free sky pass, fog + directional key light + hemisphere fill; clouds disabled on touch/automation for frame rate.
- **Timestep**: fixed 1/60s Rapier step with render transform interpolation; hitstop 45–90ms; belt slow-motion 0.25×; accumulator capped at 5 fixed steps per frame; max frame delta 0.1s.
- **Player controller**: typed FSM (`idle`, `run`, `sprint`, `air`, `flight`, `dash`, `attack`, `hit`, `dead`, `cinematic`) over a Rapier `KinematicCharacterController` (0.02 offset, autostep 0.4m, snap 0.35m, 52° max slope). 120ms coyote time, 140ms jump buffer, double jump, air dash, hero traversal.
- **Avatar swap**: hides/shows preloaded hero roots, rebuilds the Rapier capsule on the same kinematic body without scaling physics nodes, re-seats feet, preserves velocity, tweens SpringArm distance + FOV.
- **Asset pipeline**: `scripts/generate-manifest.mjs` scans all GLBs with `@gltf-transform/core`, writes strictly typed `src/assets/manifest.ts`; all runtime URLs prefix `import.meta.env.BASE_URL` (Vite `base: './'` for GitHub Pages subpaths).
- **VRAM discipline**: cached GLTF loader + disposal registry; all 8 heroes preloaded once; pooled projectiles (64), VFX rings/flashes/slashes/beams/telegraphs, 240 instanced particles, 4 ribbon trails and 22 floating damage numbers; debris geometry cloned and disposed with its rigid body.
- **Audio**: procedural Web Audio (oscillators + cached noise buffer + low drone), unlocked on first gesture, SFX for swing/hit/heavy/shoot/explosion/jump/land/dash/transform/ultimate/roar/defeat/victory/belt/stun.
- **Rendering budget**: city base ~30–50 draw calls with instancing + LODs; total active scene target < 120 draw calls; DPR capped at min(devicePixelRatio, 2) (1.5 touch, 1 automation).

## QA gates

- `npm run manifest` / CI manifest drift check (`src/assets/manifest.ts` must match the GLB scan).
- `npm run typecheck` (`tsc --noEmit`), `npm run build`, `npm test` (Vitest unit: manifest, math, combat rules, movesets, belt system).
- Playwright E2E (desktop 1280×800 + mobile 390×844): viewer smoke + screenshots (Raj, Kaka, Kaalicharan, Temple Spire), menu → Sandbox → belt slow-mo → quick-swap momentum → pillars + debris cleanup → boss intro/fight/victory → Training combo/DPS/rapid ultimate, all 8 heroes × 4 moves, Kaka flight, Makad scale toggle, 20-swap VRAM gate, 4 bosses × 3 phases, mobile touch joystick + buttons, viewport fit checks.
- Asset Gates: Gate C 17/17 (unchanged assets), Gate C-LOD for `temple_spire`, `city_blocks`, `city_props`, `demon_scout` LOD1/LOD2.
