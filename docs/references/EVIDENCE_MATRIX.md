# EVIDENCE MATRIX — Show Canon vs. Model Spec (R6-0-T2)

Every row below maps a modelling decision to a source. Confidence tags:

| Tag | Meaning |
| --- | --- |
| `[VERIFIED]` | Read directly from the cited page/API during R6 (quote or close paraphrase recorded in `docs/RESEARCH_LOG.md`). |
| `[BRIEF]` | Stated in the R6 owner brief; no independent public page restating it was retrieved in this pass. Still locked for the models. |
| `[INFERRED]` | Studio reconstruction where no public description exists (angle, hidden surface, hex palette). |

> A `[BRIEF]` detail is not a guess: it is the product owner's canon instruction and overrides older, vaguer model specs. Where public sources contradict a brief detail, that is flagged in **Gaps**.

## 1. Series-level facts (verified)

| Fact | Evidence | Source URL |
| --- | --- | --- |
| Indian Hindi animated superhero film series on Cartoon Network India, five films 2011–2018, inspired by *Ben 10* | `[VERIFIED]` Hindi Dubbing Wiki: "My Name is Raj: Raj aur Asudhama Ki Ladai ... 2011 ... first film of the My Name is Raj film series ... all inspired by Ben 10"; 2018 page calls *Return of Zohak* "the fifth and final film" | https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Raj_aur_Asudama_Ki_Ladal |
| Premise: teenager Raj receives a magical belt from a Maharshi (saint) that transforms him into powerful creatures; demon king Kaalicharan wants the belt | `[VERIFIED]` same page, Plot section | same |
| Voice cast: Sonal Kaushal (Raj), Pooja Punjabi (Meera & Bala), Vinod Kulkarni (Roshan, Raj's dad) | `[VERIFIED]` 2011 & 2018 pages | https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Return_of_Zohak |
| Film order: 2011 *Raj aur Asudhama Ki Ladai*, 2012 *Raj Ki Nayi Chunatiyaan*, 2013 *Attack of the Demons*, 2017 *Vizzukama Ki Takkar*, 2018 *Return of Zohak* | `[VERIFIED]` film pages | https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Vizzukama_Ki_Takaar |
| 2017 film premise: Kaalicharan traps Raj in a dream world haunted by a 5-foot Frankenstein-like monster named **Vizzukama**, with a bluish-purple flute-master demon Nidrasaur | `[VERIFIED]` 2017 page premise | same |
| 2018 film premise: new demon king **Zohak** proves too strong; Raj must use dangerous new avatars of the sacred belt | `[VERIFIED]` 2018 page premise | https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Return_of_Zohak |
| Fan-canon summary of Avasta/Avesta: "Raj in power ranger suit without helmet"; Avesta powers include reality warping, necromancy | `[VERIFIED]` search snippets from 5yl Fandom (community posts) | search result titles from https://www.google.com/search?q=site%3Afandom.com+%22My+Name+is+Raj%22+Avatars |
| Community consensus on Bhasma: a "mask with gold/yellow steel from the eyes"; Mahi: "A red, bull-like creature" and "the horns and hooves actually goes so hard" | `[VERIFIED]` Google search snippets of Reddit r/Ben10 thread "India has 'My Name is Raj' ..." | https://www.google.com/search?q=%22My+Name+is+Raj%22+Mahi+bull+horns+hooves+red |

## 2. Character matrix

| Character | Required show details (model lock) | Tag | Source / evidence |
| --- | --- | --- | --- |
| **Raj** | Teenage athletic 1.68 m boy; sacred/holy belt tapped at the buckle; clean quiff; blue/white raglan tee, khaki cargos, blue sneakers | `[VERIFIED]` belt-from-saint + teenager premise; `[BRIEF]` 1.68 m height lock; `[INFERRED]` exact fabric hexes in `CHARACTER_BIBLE.md` | Hindi Dubbing Wiki 2011 plot; IMDb "My Name Is Raj (2011)" synopsis snippet |
| **Bhasma** | Fiery humanoid; **gold/yellow metallic half-mask across the eyes** (NOT a generic Heatblast rock skull); cracked magma shells on limbs/torso | `[BRIEF]` mask placement; `[VERIFIED]` community "mask with gold/yellow steel from the eyes"; `[INFERRED]` magma crack pattern | Reddit r/Ben10 snippet (search URL above) |
| **Mahi** | Crimson bull brute; **curved horns and cloven hooves** (no boots); muscular four-arms / Rath-style proportions; canon weakness to red | `[VERIFIED]` "red, bull-like creature", "horns and hooves"; `[BRIEF]` four-arms proportions + red weakness; `[INFERRED]` horn curvature | Reddit r/Ben10 snippet |
| **Kaka** | 7–8 ft bulky crow warrior; dark angular sunglasses; agile martial-arts posture; folded and spread flight wings | `[BRIEF]` all details; `[VERIFIED]` "crow-headed warrior" appears in Hindi promo copy of the films; `[INFERRED]` feather layering | https://www.facebook.com/ post surfaced by search (promo text "crow-headed warrior standing on a cliff") |
| **Makad Singh** | Radioactive neon-yellow & black armored spider; alterable mini ↔ giant size; webs; radiation heat pulse | `[BRIEF]` all details | no independent public page retrieved; locked from brief |
| **Naga** | Large hooded cobra; emerald/gold scales; swims; spits poison gas; top speed/intellect | `[BRIEF]` all details | no independent public page retrieved; locked from brief |
| **Mayur** | Peacock upper body + ornate tail fan + human lower half; flies; fires sharp feathers; hypnotic tail dance | `[BRIEF]` all details | no independent public page retrieved; locked from brief |
| **Avasta / Avesta** | Raj's own face/hair in a sleek **helmetless** celestial power suit; teleportation, portals, reality-warping energy VFX | `[VERIFIED]` "Raj in power ranger suit without helmet", "Reality Warping" (fan post); `[BRIEF]` portals/teleport/suit details | 5yl Fandom snippets (search URL above) |
| **Asudhama** | First-film demon antagonist ("Raj aur Asudhama Ki Ladai"); armoured demon warlord | `[VERIFIED]` film title/first antagonist role; `[BRIEF]` oxblood/black-iron/ivory-horn/crimson cape, greatsword, 2.85 m | Hindi Dubbing Wiki 2011 |
| **Kaalicharan** | Demon king, series-wide main antagonist who wants the belt; lich look (skull, crown, cowl) | `[VERIFIED]` 2011 plot (demon king Kaalicharan); `[BRIEF]` lich skull/crown design | Hindi Dubbing Wiki 2011 |
| **Vizukama / Vizzukama** | Dream-world monster from the 4th film; 5-foot Frankenstein-like frame; bluish-purple palette; flanked by flute demon Nidrasaur | `[VERIFIED]` 2017 page premise; `[BRIEF]` beast-chimera boss scale in-game | https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Vizzukama_Ki_Takaar |
| **Zohak** | Final-film demon king (2018); stronger than Raj's earlier foes, forcing dangerous belt avatars; twin shoulder serpents, crown | `[VERIFIED]` 2018 premise; `[BRIEF]` twin serpents + crown design | https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Return_of_Zohak |
| **Demon Scout** | Generic demon infantry of Kaalicharan's army; scimitar + fanged head | `[BRIEF]`/`[INFERRED]` | 2011 plot ("sends demons") |
| **Mystical Belt** | Monk/saint-gifted belt tapped at the buckle; form timer with timeout, cooldown, optional mistransformation glitch | `[VERIFIED]` belt from Maharshi; `[BRIEF]` buckle-tap + timer/glitch rules (already implemented in `src/combat/BeltCanonRules.ts`) | Hindi Dubbing Wiki 2011 |

## 3. Gaps and actions

- **Kaka**, **Makad Singh**, **Naga**, **Mayur**, **Bhasma (exact mask shape)**, **Mahi (four-arm count)** and the **Demon Scout** have no retrieved public character sheet in this pass (only explainer-video titles exist). Model proportions for these stay locked to the owner brief in `CHARACTER_BIBLE.md` and are tagged `[BRIEF]`; do not downgrade them back to generic primitives.
- Spelling: the 4th film uses **"Vizzukama"**; the game id is `vizukama`. Both spellings are recorded in `PROVENANCE.json`.
- No frame-accurate stills were re-fetched in R6 (image results are behind JS galleries); R0's frame observation tags in `CHARACTER_BIBLE.md` remain the only `[FRAME]` evidence.

## 4. Source list (R6 pass)

1. Hindi Dubbing Wiki — *My Name is Raj: Raj aur Asudama Ki Ladai* — https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Raj_aur_Asudama_Ki_Ladal
2. Hindi Dubbing Wiki — *My Name is Raj: Vizzukama Ki Takkar* — https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Vizzukama_Ki_Takaar
3. Hindi Dubbing Wiki — *My Name is Raj: Return of Zohak* — https://hindi-dubbing.fandom.com/wiki/My_Name_is_Raj:_Return_of_Zohak
4. Hindi Dubbing Wiki search API (film list) — https://hindi-dubbing.fandom.com/api.php?action=query&list=search&srsearch=%22My%20Name%20is%20Raj%22&format=json
5. Google search snippets (Reddit r/Ben10 thread; 5yl Fandom community posts; IMDb *My Name Is Raj* (2011)) — URLs recorded above.
