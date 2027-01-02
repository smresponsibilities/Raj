# Film data branch prompts

One chat per film. Open a new chat in the **Raj** project and paste the matching prompt below
(one prompt only). Each prompt creates its own data branch (`film-1-data` … `film-5-data`) from
`origin/anim-refs-r14` — the branch that holds the harvested film frames — fills
`docs/films/film-<N>/` with that film's data only, commits and pushes that branch. Nothing is
merged into `main`.

The film frames are already in the repo on `anim-refs-r14` under
`docs/references/show_frames/movie-1` … `movie-5` (80 YouTube storyboard tiles = 2,000 frames at
10 s intervals, see `docs/references/show_frames/README.md`).

---

## Film 1 — Raj aur Asudhama Ki Ladai (2011)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 1 ONLY: "My Name is Raj: Raj aur Asudhama Ki Ladai" (Raj and Asudhama's Fight, 2011). Ignore every other film.

1. Branch
- Fetch first, then create a new data branch `film-1-data` starting from `origin/anim-refs-r14` (that branch carries the harvested film frames). Do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`.
- If `film-1-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- Frames: docs/references/show_frames/movie-1/tile-00.jpg … tile-14.jpg (15 tiles = 369 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, read left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c, and frame f is at f*10 seconds into the video. Tile t starts at t×4:10 and covers 250 s of film. Use `read_file` on the tile images to actually look at them.
- docs/references/show_frames/README.md (frame index, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Video used for these frames: YouTube `hTIR5zI9WNk` — "My name is raj // hindi part 1 // Full movie //", Tilak Tejas H M, 1:01:16.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Mahi, Bhasma, Kaka, Makad Singh, Naga, Asudhama, Kaalicharan (moves spec also lists Demon Scouts, Blood-Imps and Dr. Jung Monster as Film 1 villains).
- Starting notes: the "Moments spotted" section of docs/references/show_frames/README.md already lists tiles 00, 03, 07, 09, 11 and 13 for Film 1.

3. Build the film data — this is the only work in this chat
Create docs/films/film-1/ containing:
- film.json — machine-readable record with: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, and `moments`: an array of {time (seconds), timeLabel ("mm:ss"), tile, cell, frame, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}.
- MOMENTS.md — the full timeline. Open and inspect EVERY tile (tile-00 … tile-14) and for each tile list the frames that matter with their timestamp and frame number: which characters appear, what happens (transformation, Yantra wheel, attack, boss reveal, chase, location change, VFX), and animation notes (pose, anticipation/impact/follow-through, cloth/tail/fan/hood/wing/serpent secondary motion). Never invent: mark uncertain items as inferred and flag frames that are title cards, black frames or upload overlays.
- CHARACTERS.md — for every character that actually appears in this film: first appearance timestamp + tile, outfit/palette details seen in the frames, signature moves and poses, key tiles, and canon notes taken from the existing docs/specs (say which file each note came from).
Keep the images where they are — reference the existing tile files, do not copy or add images. Text and JSON only, small files: the repository must stay under the 100 MB preview publish limit.

4. Rules
- Film 1 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-1-data` with a clear message ("docs(film-1): …"), then push that branch only (git_push with remote_branch film-1-data).

5. Reply
When done, reply briefly: branch name, how many tiles you inspected, how many moments you catalogued, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```

---

## Film 2 — Raj Ki Nayi Chunatiyaan (2012)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 2 ONLY: "My Name is Raj: Raj Ki Nayi Chunatiyaan" (Raj's New Challenges, 2012). Ignore every other film.

1. Branch
- Fetch first, then create a new data branch `film-2-data` starting from `origin/anim-refs-r14` (that branch carries the harvested film frames). Do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`.
- If `film-2-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- Frames: docs/references/show_frames/movie-2/tile-00.jpg … tile-16.jpg (17 tiles = 409 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, read left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c, and frame f is at f*10 seconds into the video. Tile t starts at t×4:10 and covers 250 s of film. Use `read_file` on the tile images to actually look at them.
- docs/references/show_frames/README.md (frame index, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Video used for these frames: YouTube `GhTci8ntY1A` — "My name is raj full movie in hindi part 2", Cinekid, 1:07:58.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj and Kaalicharan are confirmed; the moves spec lists Film 2 villains Mara, Yakshi, Chamgadar and Teen Shaitan, and arenas Desert Oasis, Kerala Backwaters, Karna's Kavach Temple. Confirm who actually appears on screen from the tiles before listing a character as confirmed.
- Starting notes: the "Moments spotted" section of docs/references/show_frames/README.md already lists tiles 00, 05, 10 and 13 for Film 2 (including the Yantra wheel and the cobra avatar Naga swimming around tile 10).

3. Build the film data — this is the only work in this chat
Create docs/films/film-2/ containing:
- film.json — machine-readable record with: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, and `moments`: an array of {time (seconds), timeLabel ("mm:ss"), tile, cell, frame, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}.
- MOMENTS.md — the full timeline. Open and inspect EVERY tile (tile-00 … tile-16) and for each tile list the frames that matter with their timestamp and frame number: which characters appear, what happens (transformation, Yantra wheel, attack, villain reveal, chase, location change, VFX), and animation notes (pose, anticipation/impact/follow-through, cloth/tail/fan/hood/wing/serpent secondary motion). Never invent: mark uncertain items as inferred and flag frames that are title cards, black frames, upload overlays, or footage that does not belong to this film.
- CHARACTERS.md — for every character that actually appears in this film: first appearance timestamp + tile, outfit/palette details seen in the frames, signature moves and poses, key tiles, and canon notes taken from the existing docs/specs (say which file each note came from).
Keep the images where they are — reference the existing tile files, do not copy or add images. Text and JSON only, small files: the repository must stay under the 100 MB preview publish limit.

4. Rules
- Film 2 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-2-data` with a clear message ("docs(film-2): …"), then push that branch only (git_push with remote_branch film-2-data).

5. Reply
When done, reply briefly: branch name, how many tiles you inspected, how many moments you catalogued, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```

---

## Film 3 — Attack of the Demons (2013)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 3 ONLY: "My Name is Raj: Attack of the Demons" (2013). Ignore every other film.

1. Branch
- Fetch first, then create a new data branch `film-3-data` starting from `origin/anim-refs-r14` (that branch carries the harvested film frames). Do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`.
- If `film-3-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- Frames: docs/references/show_frames/movie-3/tile-00.jpg … tile-16.jpg (17 tiles = 422 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, read left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c, and frame f is at f*10 seconds into the video. Tile t starts at t×4:10 and covers 250 s of film. Use `read_file` on the tile images to actually look at them.
- docs/references/show_frames/README.md (frame index, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Video used for these frames: YouTube `rQZVwv5OL_4` — "My Nam Is Raj 3 Attack Of Demons New Realesed Cartoon Movie In Hindi Dubbed 2019", Mr. Dream, 1:10:07.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Demon Scout, Mayur, Kaalicharan; the moves spec lists Film 3 villains Aflatoon, Nidrasur, Andu/Pandu/Mandu, Netran, Gypsy Sorceress and arenas Divine Belt Video-Game Arena, Nightmare Realm, Demon Fortress. Confirm who actually appears on screen from the tiles before listing a character as confirmed.
- Starting notes: the "Moments spotted" section of docs/references/show_frames/README.md already lists tiles 00, 04 and 08 for Film 3. IMPORTANT: tile-08 (around 33–37 min) shows a city scene with goons in yellow jerseys that looks like a different cartoon spliced into this upload — check it carefully and flag every moment that is not this film's footage.

3. Build the film data — this is the only work in this chat
Create docs/films/film-3/ containing:
- film.json — machine-readable record with: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, and `moments`: an array of {time (seconds), timeLabel ("mm:ss"), tile, cell, frame, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}.
- MOMENTS.md — the full timeline. Open and inspect EVERY tile (tile-00 … tile-16) and for each tile list the frames that matter with their timestamp and frame number: which characters appear, what happens (transformation, Yantra wheel, attack, villain reveal, chase, location change, VFX), and animation notes (pose, anticipation/impact/follow-through, cloth/tail/fan/hood/wing/serpent secondary motion). Never invent: mark uncertain items as inferred and flag frames that are title cards, black frames, upload overlays, or spliced non-series footage.
- CHARACTERS.md — for every character that actually appears in this film: first appearance timestamp + tile, outfit/palette details seen in the frames, signature moves and poses, key tiles, and canon notes taken from the existing docs/specs (say which file each note came from).
Keep the images where they are — reference the existing tile files, do not copy or add images. Text and JSON only, small files: the repository must stay under the 100 MB preview publish limit.

4. Rules
- Film 3 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-3-data` with a clear message ("docs(film-3): …"), then push that branch only (git_push with remote_branch film-3-data).

5. Reply
When done, reply briefly: branch name, how many tiles you inspected, how many moments you catalogued, confirmed on-screen characters with first-appearance timestamps, and anything uncertain, spliced or missing in this upload.
```

---

## Film 4 — Vizzukama Ki Takkar (2017)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 4 ONLY: "My Name is Raj: Vizzukama Ki Takkar" (Raj Aur Vizzukama Ki Takkar, 2017; some databases list 2014). Ignore every other film.

1. Branch
- Fetch first, then create a new data branch `film-4-data` starting from `origin/anim-refs-r14` (that branch carries the harvested film frames). Do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`.
- If `film-4-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- Frames: docs/references/show_frames/movie-4/tile-00.jpg … tile-14.jpg (15 tiles = 371 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, read left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c, and frame f is at f*10 seconds into the video. Tile t starts at t×4:10 and covers 250 s of film. Use `read_file` on the tile images to actually look at them.
- docs/references/show_frames/README.md (frame index, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Video used for these frames: YouTube `Nmdwd3twdzI` — "My Name is Raj 4 || Raj Aur Vizzukama Ki Takkar || Hindi Dubbed || 480p", Swooper Music, 1:01:37. The print carries CN/Swooper watermarks and small on-screen tags — flag frames where overlays cover the action.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Vizukama, Avasta, Kaalicharan, Nidrasaur; arenas Mystic Forest & Mossy Canyon, Vizzukama Fortress. Confirm who actually appears on screen from the tiles before listing a character as confirmed.
- Starting notes: the "Moments spotted" section of docs/references/show_frames/README.md already lists tiles 00, 06 and 12 for Film 4 (including the "Mayur" on-screen caption around tile-06 and the Bhasma fire avatar / Mayur peacock colours around tile-12).

3. Build the film data — this is the only work in this chat
Create docs/films/film-4/ containing:
- film.json — machine-readable record with: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, and `moments`: an array of {time (seconds), timeLabel ("mm:ss"), tile, cell, frame, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}.
- MOMENTS.md — the full timeline. Open and inspect EVERY tile (tile-00 … tile-14) and for each tile list the frames that matter with their timestamp and frame number: which characters appear, what happens (transformation, Yantra wheel, attack, villain reveal, chase, location change, VFX), and animation notes (pose, anticipation/impact/follow-through, cloth/tail/fan/hood/wing/serpent secondary motion). Never invent: mark uncertain items as inferred and flag frames that are title cards, black frames, upload overlays, or footage that does not belong to this film.
- CHARACTERS.md — for every character that actually appears in this film: first appearance timestamp + tile, outfit/palette details seen in the frames, signature moves and poses, key tiles, and canon notes taken from the existing docs/specs (say which file each note came from).
Keep the images where they are — reference the existing tile files, do not copy or add images. Text and JSON only, small files: the repository must stay under the 100 MB preview publish limit.

4. Rules
- Film 4 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-4-data` with a clear message ("docs(film-4): …"), then push that branch only (git_push with remote_branch film-4-data).

5. Reply
When done, reply briefly: branch name, how many tiles you inspected, how many moments you catalogued, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```

---

## Film 5 — Return of Zohak (2018)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 5 ONLY: "My Name is Raj: Return of Zohak" (2018), the fifth and final film. Ignore every other film.

1. Branch
- Fetch first, then create a new data branch `film-5-data` starting from `origin/anim-refs-r14` (that branch carries the harvested film frames). Do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`.
- If `film-5-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- Frames: docs/references/show_frames/movie-5/tile-00.jpg … tile-15.jpg (16 tiles = 383 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, read left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c, and frame f is at f*10 seconds into the video. Tile t starts at t×4:10 and covers 250 s of film. Use `read_file` on the tile images to actually look at them.
- docs/references/show_frames/README.md (frame index, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Video used for these frames: YouTube `aKSn5Zmbp9s` — "My Name is Raj 5 || Return of Zohak || Hindi Dubbed || 720p", Swooper Music, 1:03:39.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Zohak, Avasta, Kaalicharan, Demon Scout; the moves spec adds Corrupted Red-Eyed Shadow Avatars and Egyptian Jackal Guards as Film 5 villains and arenas Ancient Nimti Pyramid Temple, Crystal Astral Sanctum. Confirm who actually appears on screen from the tiles before listing a character as confirmed.
- Starting notes: the "Moments spotted" section of docs/references/show_frames/README.md already lists tiles 00, 08 and 12 for Film 5 (title card + pyramid, Mayur's full peacock fan with shadow guards, crystal astral sanctum with Zohak and Avasta-style energy forms).

3. Build the film data — this is the only work in this chat
Create docs/films/film-5/ containing:
- film.json — machine-readable record with: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, and `moments`: an array of {time (seconds), timeLabel ("mm:ss"), tile, cell, frame, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}.
- MOMENTS.md — the full timeline. Open and inspect EVERY tile (tile-00 … tile-15) and for each tile list the frames that matter with their timestamp and frame number: which characters appear, what happens (transformation, Yantra wheel, attack, villain reveal, chase, location change, VFX), and animation notes (pose, anticipation/impact/follow-through, cloth/tail/fan/hood/wing/serpent secondary motion). Never invent: mark uncertain items as inferred and flag frames that are title cards, black frames, upload overlays, or footage that does not belong to this film.
- CHARACTERS.md — for every character that actually appears in this film: first appearance timestamp + tile, outfit/palette details seen in the frames, signature moves and poses, key tiles, and canon notes taken from the existing docs/specs (say which file each note came from).
Keep the images where they are — reference the existing tile files, do not copy or add images. Text and JSON only, small files: the repository must stay under the 100 MB preview publish limit.

4. Rules
- Film 5 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-5-data` with a clear message ("docs(film-5): …"), then push that branch only (git_push with remote_branch film-5-data).

5. Reply
When done, reply briefly: branch name, how many tiles you inspected, how many moments you catalogued, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```
