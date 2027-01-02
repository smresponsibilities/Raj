# MY NAME IS RAJ — Multi-Angle Character Bible (R0-T1)

**Purpose.** Single source of truth for the R3 character rebuild. Every mesh, hair silhouette, palette and waist-up proportion change in `tools/blender/` must trace back to a row in this document and to a source in [`sources.json`](./sources.json).

**Confidence tags used below**

| Tag | Meaning |
| --- | --- |
| `[FRAME]` | Silhouette, costume or palette observed directly in a show/poster frame returned by the R0 image searches. Hex values are visual estimates sampled by eye from those frames. |
| `[PROMO]` | Observed in official movie key art / poster line-up. |
| `[WIKI]` | Powers / role confirmed by Simple English Wikipedia, the 5 Years later Wiki summary, or YouTube explainer titles. |
| `[INFERRED]` | Angle or surface not available in any retrieved still; studio reconstruction constrained by the other views and the existing game rig. |

**Multi-angle convention.** For every character the five required turnaround angles are `Front (0°)`, `3/4 Front (35°)`, `Left Profile (90°)`, `Right Profile (270°)` and `Back (180°)`, plus `Hero Low-Angle Action (pitch -12°, 3/4)`. `render_qa.py` renders all six in the R3 turnaround sheet. Where only one or two angles exist publicly, the missing angles are marked `[INFERRED]` and the silhouette rule is explicit so the Blender generator can still produce a consistent 360° model.

---

## 1. Raj (human hero, 8 m / ~1.78 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **5.8 heads** tall; teenage athletic build, narrow waist, slightly oversized hands/feet for cartoon appeal. `[FRAME]` |
| Head / hair | Warm medium-brown skin. **Thick dark-brown swept-up quiff/pompadour** rising above the forehead and sweeping back to the right; rounded sideburns, clean nape. **Never spiky cones.** Big dark-brown eyes, thick arched brows, small nose, confident half-smile. `[FRAME]` |
| Outfit | **Royal-blue raglan collared T-shirt with white sleeves and white collar**, small chest emblem; **khaki cargo trousers** with side pockets and slight boot cuff; **blue high-top sneakers** with white toe caps and white soles. `[FRAME]` |
| Mystical Belt | **Wide gold utility belt** around the waist over the tee hem, **round glowing gold-amber buckle** with an inner ring (the iconic transformation focus). `[FRAME]` |
| Palette | skin `#8B522E` · hair `#2A160C` · tee blue `#2450B8` · sleeve white `#EDEFF4` · trousers `#C6A46A` · shoes blue `#2B57C7` · sole white `#F2F2F2` · belt gold `#F2C14A` · buckle glow `#FFD45C` |
| Front | Open chest, belt buckle centred, quiff swept to his left (model +X), trousers loose at thigh and cuffed at ankle. `[FRAME]` |
| 3/4 Front | Shows the quiff volume and the white sleeve seam running from collar to armpit. `[FRAME]` |
| Profiles | Nose bridge and chin clearly sculpted (not a flat mask); quiff silhouette reads as one smooth wave, ear exposed. `[INFERRED]` |
| Back | Clean hairline at nape, shirt back solid blue to shoulder seam, belt wraps gold, cargo pocket flaps on rear thighs. `[PROMO]` |
| Action pose | Wide athletic stance, left shoulder forward, belt hand near buckle, weight on front foot. `[PROMO]` |
| Sources | `SRC-GOOGLE-AVATARS`, `SRC-SW-RAJ`, `SRC-GOOGLE-RAJ-APPEARANCE` |

---

## 2. Mahi (bull avatar, ~2.20 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **8.5 heads**; hulking bodybuilder torso (V-taper, huge traps/deltoids, forearms thicker than Raj's neck), short thick legs. `[FRAME]` |
| Head / hair | **Red bull head**: broad crimson muzzle, cream/tan **double horns sweeping up and outward**, small red ears, heavy brow, glowing amber eyes, gold nose ring optional. `[FRAME]` `[WIKI]` |
| Outfit / armor | Bare red torso with defined pecs/abs; **gold spiked wrist bands and gold belt with round buckle**; **deep maroon trousers** ending in gold ankle cuffs; **brown cloven hooves**. No cape. `[FRAME]` |
| Palette | hide `#C8231F` · hide shadow `#8C1414` · muzzle `#A61B19` · horn cream `#E8D6A8` · gold `#F0B93E` · trousers `#5C1430` · hoof `#4A3223` · eyes `#FFD45A` |
| Front | Horn tips level with top of shoulders, chest wider than hips by ~1.6×, fists at mid-thigh. `[FRAME]` |
| 3/4 Front | Shows horn curvature forward then up, and trapezius mass. `[FRAME]` |
| Profiles | Snout projects 0.28 m ahead of chest, back of skull flat, cape-free back. `[INFERRED]` |
| Back | Broad red back with spine groove, belt wraps maroon trousers, hooves flat on y = 0. `[INFERRED]` |
| Action pose | Bull charge: head lowered, one horn forward, arms braced, rear hoof dug in. `[WIKI]` (weak to red banners, low turn rate) |
| Sources | `SRC-GOOGLE-AVATARS`, `SRC-GOOGLE-FANDOM`, `SRC-GOOGLE-BOSSES` |

---

## 3. Bhasma (fire avatar, ~1.95 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **7.5 heads**; lean muscular male silhouette, long arms, athletic legs. `[FRAME]` |
| Head / hair | **No human hair**: head is a black-charcoal core topped by a **single sculpted flame crest** (orange at base → yellow tips) and two burning eyes. Flame behaves like swept-back fire spikes, not a crown of cones. `[FRAME]` |
| Outfit / armor | Bare charcoal torso with visibly sculpted pectorals and abs; **sand-gold trousers**; **black shin boots**; ember cracks along shoulders and forearms; optional gold bracers. `[FRAME]` |
| Palette | obsidian skin `#1C1618` · ember cracks `#FF7A1E` · flame core `#FF9A2E` · flame tip `#FFE36A` · trousers `#C7A166` · boots `#121012` · eyes `#FFF07A` |
| Front | Flame crest asymmetric, leaning back-right; chest luminous cracks. `[FRAME]` |
| 3/4 Front | Reveals torso depth and flame silhouette thickness (thin 2D card would be wrong). `[FRAME]` |
| Profiles | Flame crest sweeps backward; nose/jaw are sculpted charcoal with glowing mouth seam. `[INFERRED]` |
| Back | Smooth obsidian plates with faint ember veins; trousers plain sand-gold. `[INFERRED]` |
| Action pose | Fireball wind-up: right palm forward, left arm anchoring, flame crest stretched back. `[WIKI]` (water weakness) |
| Sources | `SRC-GOOGLE-AVATARS`, `SRC-GOOGLE-BHASMA`, `SRC-GOOGLE-FANDOM` |

---

## 4. Kaka (crow avatar, ~2.15 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **7.5–8 heads**, 7–8 ft broad-shouldered crow; barrel chest, long folded-arm posture. `[FRAME]` `[WIKI]` |
| Head / hair | **Crow head**: slate blue-black feathers, long pointed black beak, heavy brow ridge, **round dark sunglasses / dark lens eyes**, small feather crest at crown (smooth, swept back). `[FRAME]` |
| Outfit / armor | **White dhoti/shorts** to the knee with a dark waist sash; **gold chain necklace and heavy gold collar**; gold bracers; **layered grey-blue feathered wings** folded behind the shoulders (broad, 1.6 m span); **three-talon bird feet** in slate. `[FRAME]` |
| Palette | feather `#1F2A3A` · feather light `#33465E` · wing grey `#6B7484` · beak `#101318` · dhoti `#E6E1D4` · gold `#E7B546` · talon `#3A3A3E` · lens `#0B0D12` |
| Front | Shoulders widest at wings, sunglasses always on, gold chain V over chest. `[FRAME]` |
| 3/4 Front | Folded wing layers visible as 3 overlapping feather rows (not spikes). `[FRAME]` |
| Profiles | Beak protrudes 0.22 m; wing coverts stack neatly down the back; tail feathers drop to calf. `[INFERRED]` |
| Back | Layered wings meet at a central V; tail fan of 5 rounded feathers; dhoti knot at back. `[INFERRED]` |
| Action pose | Airborne kick / sonic caw: wings half-open, one talon leading. `[WIKI]` (flight, sonic boom) |
| Sources | `SRC-GOOGLE-AVATARS`, `SRC-GOOGLE-FANDOM`, `SRC-GOOGLE-KAKA` |

---

## 5. Naga (cobra avatar, ~2.05 m standing, 3.6 m with tail)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | Upper torso ~4 heads; **serpent body instead of legs** (continuous scaled tail coiled on the ground; never a cylinder on wheels). `[FRAME]` |
| Head / hair | **Cobra head** with flared **hood** (dark green outer, maroon/red inner lining with gold eye-spot markings), fangs, yellow-green slit eyes, small crown of 3 scales. `[FRAME]` |
| Outfit / armor | Humanoid green scaled torso with crossed-arm posture; **gold collar/pectoral**, gold arm bands; maroon/magenta sash at shoulders; cream belly plates down the front of the hood and tail. `[FRAME]` |
| Palette | scale green `#3F8F34` · scale shadow `#245C26` · belly cream `#C9D47C` · hood lining `#8E1F3E` · gold `#E9B44A` · eye `#FFE36A` |
| Front | Hood flares to 0.75 m width behind skull; tail coils 1.3 m wide at floor. `[FRAME]` |
| 3/4 Front | Hood lining maroon visible on one side; gold collar Y-shape. `[FRAME]` |
| Profiles | Snake snout, hood thickness 0.10 m, tail tapers behind to a point. `[INFERRED]` |
| Back | Continuous dorsal scale ridge, hood back smooth green. `[INFERRED]` |
| Action pose | Rear-up strike: torso vertical, hood fully flared, fangs bared. `[WIKI]` (poison, underwater) |
| Sources | `SRC-GOOGLE-MAKAD-NAGA`, `SRC-GOOGLE-AVATARS` |

---

## 6. Mayur (peacock avatar, ~1.92 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **7 heads**; slim athletic humanoid with a peacock head and integrated plumage. `[FRAME]` |
| Head / hair | Deep teal peacock head with a **fan of 5–7 eye-spot crest feathers** on the crown (smooth curved stems, not cones), sharp beak, white cheek patch, bright green-yellow eyes. `[FRAME]` |
| Outfit / armor | **Emerald/teal feather-covered torso**, royal-blue shoulder mantle, **gold jewellery** (necklace, armlets, belt), **dark teal trousers**; arms carry layered wing feathers; a **tall folded peacock tail fan** rises behind the back with eye-spot feathers (closed when idle, fanned during HypnoDance). `[FRAME]` `[WIKI]` |
| Palette | teal body `#137C6B` · emerald feathers `#1FA36B` · blue mantle `#203E9C` · eye-spot gold `#F2B441` · eye-spot blue `#1C57C9` · trousers `#0E3A46` · beak `#E8C36A` |
| Front | Crest fans symmetrically, gold necklace V, tail fan rim visible behind shoulders. `[FRAME]` |
| 3/4 Front | Tail fan offset to the back; wing arm feathers layered. `[FRAME]` |
| Profiles | Beak forward 0.18 m; tail fan depth ~0.5 m behind the body when folded. `[INFERRED]` |
| Back | Large closed tail fan with 6–8 eye-spot feathers arranged in two arcs. `[INFERRED]` |
| Action pose | HypnoDance: tail fanned 140°, arms curved overhead, chest open. `[WIKI]` |
| Sources | `SRC-GOOGLE-AVATARS`, `SRC-GOOGLE-MAKAD-NAGA`, `SRC-GOOGLE-POWERS` |

---

## 7. Makad Singh (spider-warrior avatar, ~1.90 m, giant 4.2 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **6.5 heads** in normal form; wide low stance, extra arms make the silhouette 2.1 m wide. `[FRAME]` |
| Head / hair | Golden-yellow mask-like spider head with **four red eyes** (two large, two small stacked), small mandibles/pincers, no human hair. `[FRAME]` |
| Outfit / armor | **Golden-yellow chitin torso** with dark abdomen/back plate marked by a red-black spider emblem; **six arms** (two primary plus four secondary) with grey-blue forearm bracers; dark blue-grey shorts; gold shin guards; fingerless look. `[FRAME]` `[WIKI]` |
| Palette | chitin gold `#E2B53B` · amber shading `#B8821E` · abdomen charcoal `#262A35` · bracer slate `#4B566D` · eye red `#E63A2E` · emblem red `#B92828` · shorts `#253247` |
| Front | Primary arms raised, four secondary arms fanned behind them at 25° increments; low crouch. `[FRAME]` |
| 3/4 Front | Shows abdomen hump (spider-like) and multi-arm layering. `[FRAME]` |
| Profiles | Compact torso, abdomen projects 0.25 m back; no tail. `[INFERRED]` |
| Back | Big charcoal spider abdomen with red hourglass/emblem plate. `[INFERRED]` |
| Action pose | Web-shot: one primary arm extended with spinneret glow, others spread. `[WIKI]` (form scaling, wall crawl, radiation aura) |
| Sources | `SRC-GOOGLE-MAKAD-NAGA`, `SRC-GOOGLE-AVATARS` |

---

## 8. Avasta / Avesta (ascended suit avatar, ~1.95 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **7.5 heads**; heroic armored suit silhouette. `[PROMO]` |
| Head / hair | **Blue-grey masked helmet** with angular silver brow/visor, glowing cyan eyes, exposed short dark-brown hair tuft swept up from the open crown. `[PROMO]` |
| Outfit / armor | **Sleek blue-grey bodysuit** with silver-white chest, shoulder and shin plates; **cyan arc reactor / chest core**; gold trim lines; dark navy under-suit; armored gauntlets and boots. No cape. `[PROMO]` `[WIKI]` (power-suit / reality-warping late form) |
| Palette | suit navy `#253653` · armor silver `#C9D2DE` · accent cyan `#49E6FF` · gold trim `#E7B84F` · visor dark `#0E1724` · hair `#3A2416` |
| Front | Symmetric armor, chest core glowing, silver shoulder caps, slim heroic V-torso. `[PROMO]` |
| 3/4 Front | Layered pauldrons and forearm plates read cleanly; hair tuft visible from the open helmet crown. `[INFERRED]` |
| Profiles | Helmet jaw wedge, back thruster ridge, no floating parts. `[INFERRED]` |
| Back | Silver spine plate with cyan conduit strip down the back. `[INFERRED]` |
| Action pose | Teleport-ready wide stance, one palm open for matter-warp, cyan trail. `[WIKI]` |
| Sources | `SRC-GOOGLE-AVATARS`, `SRC-GOOGLE-VILLAINS`, `SRC-GOOGLE-FANDOM` |

---

## 9. Asudhama (boss, ~2.85 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **8.5 heads**; demon warlord, huge shoulders and forearms, narrow waist, cape adds 1.2 m silhouette width. `[PROMO]` |
| Head / hair | Oxblood-red demon face with heavy jaw, **two massive ivory horns** sweeping out and forward-up, black hair braid/crest down the back, glowing orange-red eyes, fangs. `[PROMO]` `[WIKI]` |
| Outfit / armor | **Blackened iron plate armor** with **brass/gold edging**, spiked pauldrons (clean bevels), chest rune core, crimson **tattered war cape**, dark leather kilt with brass tassets, heavy armored boots. `[PROMO]` |
| Weapon | **Massive cleaver greatsword** (blade taller than Raj) with a glowing ember fuller and brass crossguard; always attached to the right hand; no floating props. `[FRAME]` |
| Palette | skin oxblood `#6E2420` · armor black iron `#1D1B24` · brass trim `#B98A3F` · rune glow `#FF4A22` · cape crimson `#5A141C` · horns ivory `#D9CBA8` · blade steel `#4A4F60` |
| Front | Horn tips framed against sky, shoulder width ~1.25× hips, sword planted or held low. `[PROMO]` |
| 3/4 Front | Cape billows behind the right shoulder, chest rune visible. `[INFERRED]` |
| Profiles | Horn arcs forward, cape line clean, sword carried one-handed. `[INFERRED]` |
| Back | Cape covers back to calves; horn bases visible; heavy heel spurs. `[INFERRED]` |
| Action pose | Overhead cleave wind-up, body twisted, cape flared, runes blazing. `[WIKI]` (first film antagonist) |
| Sources | `SRC-GOOGLE-VILLAINS`, `SRC-SW-RAJ`, `SRC-GOOGLE-BOSSES` |

---

## 10. Kaalicharan (boss, ~2.70 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **8 heads**; gaunt lich-king frame with long arms, regal posture. `[PROMO]` |
| Head / hair | **Withered ash-white skull face** with deep eye sockets, burning red pupils, cracked nose, exposed teeth; **black hood/cowl** pulled behind the skull; **gold spiked crown** seated on the brow. `[PROMO]` |
| Outfit / armor | Tattered **charcoal-purple royal robes**, dark iron chest armor with gold trim, oversized skeletal hands with gold claws, bone ornaments. `[PROMO]` `[WIKI]` |
| Weapon | Soul scythe / twin grim talons with ember-red runes (single attached weapon). `[INFERRED]` |
| Palette | bone `#CFC7B4` · robe `#1A1526` · robe trim `#3B2E55` · crown gold `#E0B24B` · ember red `#FF3A2C` · armor `#24202C` |
| Front | Crown silhouette unmistakable, hollow cheeks, robe flares at floor. `[PROMO]` |
| 3/4 Front | Hood frames skull, shoulders narrow but tall collar. `[INFERRED]` |
| Profiles | Skull profile with jaw and cranium; cowl sweeps back. `[INFERRED]` |
| Back | Hood and robe back with spine bone ridge. `[INFERRED]` |
| Action pose | Staff raised, robe swirling, soul-fire gathering. `[WIKI]` (Demon King, main antagonist) |
| Sources | `SRC-GOOGLE-VILLAINS`, `SRC-SW-RAJ`, `SRC-GOOGLE-BOSSES` |

---

## 11. Vizukama (boss, ~3.05 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **7.5 heads** (wide 4.5-head torso); towering horned demon sorcerer, two primary arms plus a second pair of mystic arms, serpentine tail. `[PROMO]` |
| Head / hair | Dark violet/indigo scaled hide, **swept-back crown of horns** (two main + smaller spikes), fierce brow, gold circlet, glowing magenta-amber eyes, fanged maw. `[PROMO]` |
| Outfit / armor | **Obsidian-purple carapace armor** with gold shoulder plates, emerald/amber jewels, cloth sash; tail plated with a spade tip. `[PROMO]` |
| Weapon | Twin chained mystic blades / sorcerer staff (attached, no floating parts). `[INFERRED]` |
| Palette | hide `#3B2B5C` · carapace `#1F1B33` · gold `#D6A63C` · jewel amber `#F0A93A` · jewel emerald `#2E9C7A` · glow `#C24BFF` |
| Front | Wide four-arm silhouette, crown horns against sky, tail curving right. `[PROMO]` |
| 3/4 Front | Gold pauldron and tail spade visible. `[INFERRED]` |
| Profiles | Snout and back-swept horns; tail extends 1.4 m behind. `[INFERRED]` |
| Back | Dorsal ridge, plated tail, armor straps. `[INFERRED]` |
| Action pose | Sky-summoning gesture (movie 4 key art giant face), arms raised. `[PROMO]` `[WIKI]` |
| Sources | `SRC-GOOGLE-VILLAINS`, `SRC-GOOGLE-BOSSES` |

---

## 12. Zohak (boss, ~2.95 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **8 heads**; serpent-king armored colossus. `[PROMO]` |
| Head / hair | Dark scaled reptilian face with **crown of iron spikes**, glowing crimson eyes, **two shoulder serpents** rising from the pauldrons with their own heads. `[PROMO]` |
| Outfit / armor | **Obsidian scale mail** with crimson and gold plates, heavy spiked pauldrons, chain drape, clawed gauntlets, armored greaves. `[PROMO]` `[WIKI]` |
| Weapon | Serpentine great scimitar / chain blade (attached). `[INFERRED]` |
| Palette | scale `#1E2328` · scale light `#3A4248` · crimson plate `#7A1C24` · gold trim `#D9A63E` · glow `#FF3B2E` · serpent belly `#9A8C62` |
| Front | Shoulder serpent heads framing the crown; wide armored skirt. `[PROMO]` |
| 3/4 Front | Serpent necks curve forward; layered scale plates. `[INFERRED]` |
| Profiles | Tail/rear drape, snake heads project beside head. `[INFERRED]` |
| Back | Back plate with spine ridge and serpent tails coiling around shoulders. `[INFERRED]` |
| Action pose | Roaring eclipse stance, arms wide, serpents hissing. `[WIKI]` (Return of Zohak 2018) |
| Sources | `SRC-GOOGLE-VILLAINS`, `SRC-GOOGLE-BOSSES` |

---

## 13. Demon Scout (enemy, ~1.75 m)

| Field | Canon specification |
| --- | --- |
| Head-to-body ratio | **6.5 heads**; wiry hunched demon foot-soldier. `[WIKI]` (show demons) |
| Head / hair | Charcoal-purple helmeted demon head with two short curved horns, pointed ears, glowing red slit eyes, fanged maw. `[PROMO]` |
| Outfit / armor | Jagged dark leather/hide armor, spiked shoulder cap on one side, loincloth, wrapped shins; **curved scimitar** in right hand. `[PROMO]` |
| Weapon | Curved iron scimitar with a chipped edge. `[INFERRED]` |
| Palette | hide `#3B2F4A` · armor `#241E33` · horn `#6E5E7A` · eye red `#FF3B2E` · blade `#6D7280` · cloth `#4A1C24` |
| Front | Slight forward hunch, blade held across body. `[INFERRED]` |
| 3/4 Front | Asymmetric shoulder spike reads clearly. `[INFERRED]` |
| Profiles | Horn arc and crouched knee line. `[INFERRED]` |
| Back | Small spine plates and loincloth. `[INFERRED]` |
| Action pose | Lunging scimitar slash. `[WIKI]` (telegraphed strikes in game) |
| Sources | `SRC-GOOGLE-VILLAINS`, `SRC-SW-DEMONS` |

---

## Cross-character rules for R3 modeling

1. **No primitives as final shapes**: every limb, torso and head is lofted, tapered and bevelled; deltoid/forearm/calf masses are explicit; feet and weapon tips sit exactly on `y = 0` / attach cleanly to bones.
2. **Hair**: layered smooth ribbon/lock meshes only (curved lofts with tapered tips). Ban cones/spikes for hair. Flame crests, feather crests and horn arrays are separate authored kits with clean organic curvature.
3. **Faces**: sculpted brow, nose bridge, cheeks and jaw on every humanoid head; painted eye textures with highlights and a readable expression, not noise.
4. **Materials**: crisp stylized PBR — flat base + subtle cel-gradient shading + rim accent + clean pattern detail. No waffle/perlin noise on skin or cloth. Emissive zones kept for eyes, runes, belt buckle and flame cores.
5. **Foot grounding**: origin at feet, lowest vertex at `y = 0`, verify with `render_qa.py` floor grid and Rapier capsule height.
6. **Belt buckle**: every hero carries the same Mystical Belt buckle geometry (gold outer ring, inner glowing disc, 4 engraved notches) mounted on the pelvis bone; Raj's is the largest and brightest.
7. **Triangle budget**: Review triangle counts alongside in-game frame times. Export via `tools/blender/lib/character_builder.py` and `rig_lib.py` raw-asset drop-in path.

---

## R6 canon lock — verified show details (added 2026-12-31)

Sources and confidence tags: [`EVIDENCE_MATRIX.md`](./EVIDENCE_MATRIX.md). These details override any vaguer earlier prose in this file.

| Character | Locked show detail | Tag |
| --- | --- | --- |
| **Raj** | 1.68 m teenage hero; belt received from a Maharshi (saint); taps the round buckle to transform. | `[BRIEF]` height · `[VERIFIED]` belt origin |
| **Bhasma** | Fiery humanoid with a **gold/yellow metallic half-mask across the eyes** — not a generic Heatblast rock skull; cracked magma shells over dark basalt limbs. | `[BRIEF]` + `[VERIFIED]` community "mask with gold/yellow steel from the eyes" |
| **Mahi** | Crimson bull brute with **curved horns and cloven hooves** (no boots); four-arms / Rath muscular proportions; canon weakness to red. | `[BRIEF]` + `[VERIFIED]` "red bull-like creature ... horns and hooves" |
| **Kaka** | 7–8 ft bulky crow warrior: dark angular sunglasses, agile martial-arts stance, folded + spread flight wings. | `[BRIEF]` + `[VERIFIED]` "crow-headed warrior" in film promo copy |
| **Makad Singh** | Radioactive neon-yellow and black armoured spider; mini ↔ giant size, webs, radiation heat pulse. | `[BRIEF]` |
| **Naga** | Large hooded cobra, emerald/gold scales; swims, spits poison gas; top speed and intellect. | `[BRIEF]` |
| **Mayur** | Peacock upper body + ornate tail fan + human lower half; flies, fires sharp feathers, hypnotic tail dance. | `[BRIEF]` |
| **Avasta** | Raj's own face/hair in a sleek **helmetless** celestial power suit; teleportation, portals, reality-warping energy. | `[BRIEF]` + `[VERIFIED]` "Raj in power ranger suit without helmet", "Reality Warping" |
| **Asudhama** | First-film demon antagonist (*Raj aur Asudhama Ki Ladai*, 2011); armoured greatsword warlord. | `[VERIFIED]` film title + `[BRIEF]` design |
| **Kaalicharan** | Series-wide demon king who covets the belt; lich skull/crown/cowl. | `[VERIFIED]` 2011 plot + `[BRIEF]` design |
| **Vizukama** | 4th-film dream-world monster: 5-foot Frankenstein-like frame; the bluish-purple description refers to flute demon Nidrasaur. | `[VERIFIED]` 2017 film premise + `[BRIEF]` in-game scale |
| **Zohak** | 5th-film (2018) demon king, stronger than earlier foes; twin shoulder serpents + crown. | `[VERIFIED]` 2018 film premise + `[BRIEF]` design |
| **Mystical Belt** | Monk-gifted belt tapped at the buckle; form timer with timeout, cooldown, optional mistransformation glitch. | `[VERIFIED]` belt origin + `[BRIEF]` rules (see `src/combat/BeltCanonRules.ts`) |

**Series facts (verified):** five Hindi animated films on Cartoon Network India, 2011–2018, directed by Prashant Shankar (film 1) and Bhavik Thakore (films 2–5), inspired by *Ben 10*; voice cast Sonal Kaushal (Raj), Pooja Punjabi (Meera & Bala), Vinod Kulkarni (Roshan). Spelling note: the 2017 film uses **"Vizzukama"**; the game id stays `vizukama`.
