# Camera, Lighting & Mobile Action HUD Bible (R0-T2)

Sources: `SRC-GOOGLE-GALVAN` (third-person over-the-shoulder tracking camera reference), `SRC-GOOGLE-WW-HUD` (Wuthering Waves / Genshin / Punishing: Gray Raven mobile action HUD thumbnails), plus the project's recorded iPhone Safari failure report from `shivammahajan.com/Raj/`.

---

## 1. Camera specification (gameplay)

| Parameter | Value | Why |
| --- | --- | --- |
| Combat camera **pitch** (above horizontal) | **12°–16°** (default **0.24 rad = 13.75°**, clamp 6°–26°) | Heroic third-person action camera. The camera sits just above Raj's shoulders looking slightly down across him toward the boss and horizon. A real `pitch` value must be used directly as the elevation angle of the camera offset — no hidden `+0.22` vertical bias. |
| Downward look pitch (camera forward.y) | **10°–15°** at default framing | Acceptable R4 gate range 6°–24°. A steep bird's-eye camera (> 25°) fails. |
| FOV | **58°** desktop / **60°–62°** hero & boss specs (default 58°) | Wide enough to frame Raj plus a 3 m boss at 6 m distance; not fisheye. |
| Orbit distance | Hero manifest `camera.distance` (5.5–6.8 m; bosses 8.5–10 m) | Raj occupies lower-center foreground at ~35–40% of viewport height. |
| Look target height | `feet.y + camera.height * 0.85` (≈ 1.8 m for Raj) then `+0.15 m` up in `applyToCamera` | Keeps the horizon and temple spires in the upper 35% of the frame; Raj sits lower-center. |
| Camera clearance | minimum camera y = 0.65 m; SpringArm sweeps city obstacle boxes; pull-in speed 7.5/s | Prevents floor clipping and building intersections. |
| Lock-On boss framing | Blend look target 30% toward the locked target's chest and tween distance × 1.25, FOV + 3° | Both Raj and the boss remain framed; pitch stays clamped to 0.12–0.32 rad (never top-down). |
| Portrait mobile framing | Same pitch; portrait FOV 62° may be applied only if the horizontal frustum would crop the boss | In portrait `390×844` the vertical FOV already shows more sky and floor; keep Raj below the top HUD band. |

### Camera-space composition target

```
0% ┌─────────────────────────────┐
   │ sky gradient + sun glow     │  upper 35%: indigo → amber horizon + spires
35%├─────────────────────────────┤
   │ boss / city skyline         │
55%├─────────────────────────────┤
   │ Raj lower-center foreground │  hero feet at ~78–85% viewport height
85%├─────────────────────────────┤
   │ sunlit sandstone plaza      │  crisp tinted pavement + contact shadow
100%└────────────────────────────┘
```

---

## 2. World, sky, fog & lighting

| Parameter | Value | Why |
| --- | --- | --- |
| Scene fog | **Linear `THREE.Fog`**, clear preset **near 65 m, far 270 m** (weather: monsoon near 45 / far 190; eclipse near 40 / far 170) | 0–65 m around the player is 100% crystal clear. Only distant skyline buildings take warm horizon haze. `FogExp2` density 0.0068 is banned for clear weather. |
| Sky | Procedural gradient dome always rendered (fog-free, depth-write off) + r188 `SkyMesh` + additive sun-glow sprite | Guaranteed vivid sky on WebGL2/WebGPU/iOS even if `SkyMesh` is clipped or unavailable. |
| Sunset sky gradient | Zenith `#241B58` deep indigo → mid `#7C3F86` plum → horizon `#FF8A3A` saffron → horizon band `#FFC56A` warm gold | Rich golden-hour Indian sunset, never flat grey. |
| Day sky | Zenith `#2E6FD0` → horizon `#BFE1FF` | Clear blue sky. |
| Night sky | Zenith `#070B1E` → horizon `#233A66` with stars/sun disc off | Readable silhouettes. |
| Visible sun glow | Additive radial sprite (canvas gradient `#FFF1C4` → `#FF9A3C` → transparent) on the sun direction, rendered behind the skyline | Warm golden-hour sun even on devices without `SkyMesh` sun disc. |
| Sun elevation sunset | **18°** (azimuth 212°, ahead-left of the start camera so the glowing sunset sits above the temple skyline in the default frame) | Long warm directional shadows without flattening the plaza; the sun glow sprite is visible at the top of the default hero frame and fully visible when pitching up. |
| Sun intensity | 3.6 sunset / 3.8 day / 1.2 night | Strong key light + readable form shadows. |
| Hemisphere fill | Sky `#93B4FF`, ground `#5A3320`, intensity 0.55 | Warm bounce, no muddy grey fill. |
| Shadow map | 2048 desktop / 1024 touch & automation, PCFShadowMap, shadow camera ±28 m following the player | Contact shadows under Raj, Asudhama, pillars and props. |
| Contact shadows | Soft radial gradient disc under each character's feet (y = 0.035, opacity 0.45, scale from capsule radius) | Grounds characters on mobile even when shadow map resolution is reduced. |
| Ground | 512 px tiled sandstone albedo + normal/bump + gold inlay rings, radial temple steps, carved chakras, crisp grout | Sandstone PBR must read clearly at 12° pitch; no grey wash. |
| Upscale/tone mapping | AgX, exposure ~1.04, bloom strength 0.42 (sunset) threshold 0.82 | Warm highlights without blowing out the desert palette. |
| Camera far plane | 420 m; sky dome radius 190 m | Sky dome is inside the frustum (the old far = 260 vs sky scale 10,000 clipped the sky). |

---

## 3. Mobile HUD architecture (master layout)

Design language: minimal persistent chrome, translucent glass, circular touch targets, generous thumb-safe arcs, zero rectangular keyboard grids, zero overlapping bounding boxes.

### 3.1 Layer order and regions

| Region | Element | Portrait `390×844` | Landscape `844×390` |
| --- | --- | --- | --- |
| Top-left | Player card: hero portrait icon (38 px), name + HP bar + Belt Energy bar, **Style Rank chip** (`D`–`S`) | `left: 10px`, `top: 10px+safe`, **max-width: 44vw (171px)**; height ≤ 66 px | `left: 8px`, `top: 8px`, max-width 30vw (253px), height ≤ 41 px |
| Top-right | Circular Minimap canvas + **≡ Utility Drawer** toggle (collapsed by default) **beside** the minimap | Minimap **88 px**; card ≤ 100 px wide; 32 px toggle to its left; rail right: 10px, bottom ≤ 108px | Minimap **72 px**; 28 px toggle; rail right: 8px, bottom ≤ 88px |
| Top row (below both) | Boss health bar | Centred, top `108px + safe` (clears 76 px player card and 100 px minimap rail); width `calc(100vw - 28px)` max 520 px; height ~54 px | Centred, top `62px + safe`, width `min(540px, 58vw)`; height ~44 px |
| Upper-middle | Notification band (`Mission 1 · Asudhama`, `Boss Fight!`, toasts) | Centred band at `top: 30%` (about 253 px) while boss bar is present → use `top: max(172px, 28%)`; single-line toast pill, auto-fade 2.4–2.5 s; never under the touch pad | Centred at `top: 112px`, max-width 50vw; auto-fade |
| Bottom-left | Translucent floating joystick | 112 px circle at `left: 14px`, `bottom: 18px+safe`; knob 46 px; **push > 80% radius = auto-sprint** (no Sprint button) | 104 px circle at `left: 12px`, `bottom: 12px+safe`; knob 42 px |
| Bottom-right | Curved radial thumb arc | One 72 px Strike circle at `right: 16px`, `bottom: 18px+safe`; 5 inner arc buttons 46 px; utility pills (Belt 38 px glowing buckle, Lock-On 36 px, Ascend 36 px only when unlocked) above arc | Strike 60 px; inner buttons 40 px; pills 32 px; right 10 / bottom 10 |
| Left/top | Active quest tracker (only when quest active) | Below player card: `top: 84px`, `left: 10px`, width 44vw | Below player card: `top: 68px`, `left: 10px`, width 30vw |

### 3.2 Radial touch arc geometry (max 6 combat buttons)

Inner arc = **Strike + Heavy + Special + Ultimate + Dodge/Dash + Jump/Fly** (6). Belt, Lock-On and Ascend are small utility pills on the top edge of the arc (Ascend hidden unless unlocked/charged).

Portrait anchor math (Strike centre at `(390-16-36, 844-18-36) = (338, 790)`):

| Button | Arc-box top-left (within 250×212 box) | Diameter | Behaviour |
| --- | --- | --- | --- |
| **Strike** (`attack1`) | `(176, 140)` | 68 px | primary attack, filled amber glow |
| **Heavy** (`attack2`) | `(132, 120)` | 40 px | heavy attack |
| **Special** (`special`) | `(88, 120)` | 40 px | special move |
| **Ultimate** (`ultimate`) | `(88, 76)` | 40 px | ultimate, magenta edge |
| **Dodge / Dash** (`dodge`) | `(132, 164)` | 40 px | tap = dodge, hold ≥ 240 ms = guard/parry |
| **Jump / Fly** (`jump`) | `(132, 76)` | 40 px | jump on ground; hold ≥ 300 ms = flight/hover traversal for Kaka/Mayur/Bhasma |
| **Belt** (`belt`) | `(1, 1)` | 36 px | opens Belt wheel; glowing gold/cyan buckle ring |
| **Lock-On** (`lockOn`) | `(43, 2)` | 34 px | cycles target, boss framing |
| **Ascend** (`ascend`) | `(83, 2)` | 34 px | rendered **only** when unlocked/charged |

The buttons form a stair-stepped radial thumb arc around Strike: every pair of axis-aligned bounding boxes is separated by ≥ 4 px (3.5 px after the 0.88 landscape scale), which satisfies the strict > 2 px zero-overlap gate while keeping the circular silhouettes clustered around the primary button. Arc bounding box 250×212 px ≈ 16.1% of the 390×844 screen; button area ≈ 3.8%. Gate: **< 22%**.

Landscape (`844×390`) scales by 0.84 and anchors to `right: 10px, bottom: 10px`; the arc remains clear of the joystick (left 104 px) and boss bar (top row).

### 3.3 Utility drawer

- Single **≡** button at top-right below the minimap (`aria-label="Utility menu"`).
- Opens a compact glass sheet with 4 items: **Menu** (pause), **Photo / Shorts**, **Quests**, **Settings**. Closes on selection or backdrop tap. Collapsed by default during combat.
- On desktop the existing ability dock + quick-action row remain, and the `≡` drawer is hidden.

### 3.4 Typography and contrast

- Display font: Georgia serif for names/rank; body: system UI.
- Glass panels: `rgba(16,12,28,0.72)` + 1 px gold hairline + 12 px backdrop blur.
- Minimum text contrast 4.5:1 against glass; never place text directly over the 3D scene without a pill backing.

---

## 4. Reference synthesis

1. **Ben 10: Galvan** uses an over-the-shoulder third-person tracking camera with the hero low-centre and the threat framed against open sky/city architecture; our 13.75° elevation and look-target offset reproduce that composition without tilting top-down.
2. **Wuthering Waves / Genshin / Punishing: Gray Raven** mobile HUDs in the retrieved thumbnails keep persistent chrome to a small top strip (minimap, status), a bottom-left movement control, a compact bottom-right cluster of circular ability buttons around one dominant attack button, and hide secondary menus behind a toggle. Our radial arc, 88 px minimap and drawer design follow this pattern for portrait phones by placing the drawer toggle beside the minimap in the top-right rail and moving the boss bar below the top row.
