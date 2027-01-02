# Film data branch prompts

One chat per film. Open a new chat in the **Raj** project and paste the matching prompt below
(one prompt only). Each prompt creates its own data branch (`film-1-data` … `film-5-data`) from
`origin/anim-refs-r14` — the branch that holds the harvested 10-second film tiles — then **watches
the full film, harvests all the great frames for our game** (characters, avatars, transformations,
moves, bosses, arenas), and fills `docs/films/film-<N>/` with that film's data only. Each chat
commits and pushes its own branch and never merges into `main`.

What is already in the repo on `anim-refs-r14`: `docs/references/show_frames/movie-1` … `movie-5`
(80 YouTube storyboard tiles = 2,000 frames at 10 s intervals — the map of each film) and
`docs/references/show_frames/README.md` (frame formula and time ranges).

---

## Film 1 — Raj aur Asudhama Ki Ladai (2011)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 1 ONLY: "My Name is Raj: Raj aur Asudhama Ki Ladai" (Raj and Asudhama's Fight, 2011). Ignore every other film.

MISSION: Watch the FULL film and harvest ALL the frames that are great for our game (characters, avatars, transformations, moves, bosses, arenas, props), then write this film's data folder.

1. Branch
- Fetch first, then create a new data branch `film-1-data` starting from `origin/anim-refs-r14` (that branch carries the harvested 10 s film tiles; do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`).
- If `film-1-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- 10 s map: docs/references/show_frames/movie-1/tile-00.jpg … tile-14.jpg (15 tiles = 369 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c at f*10 seconds; tile t starts at t×4:10 and covers 250 s. Inspect these first to locate every scene, then go get proper close frames.
- docs/references/show_frames/README.md (frame formula, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Primary upload: YouTube `hTIR5zI9WNk` — "My name is raj // hindi part 1 // Full movie //", Tilak Tejas H M, 1:01:16 — https://www.youtube.com/watch?v=hTIR5zI9WNk (other uploads lead: RAW.Release, Animo Zone 47:02).
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Mahi, Bhasma, Kaka, Makad Singh, Naga, Asudhama, Kaalicharan (moves spec also lists Demon Scouts, Blood-Imps and Dr. Jung Monster).

3. Watch the full movie and get all the great frames
- Watch the whole film in the chat browser: open the upload, use browse `foreground` so video frames actually paint, then step through the entire runtime in segments with `eval` (set the page's <video> currentTime, pause, wait for the frame), and take screenshots with browse `shot` + `keep: true` at every moment that matters. Use the tiles as your map of where each scene is.
- If live playback is blocked, slow or low quality, harvest dense frames in GitHub Actions instead: add `.github/workflows/film-1-frames.yml` (trigger: push on `film-1-data` + workflow_dispatch, permissions contents: write) that uses yt-dlp + ffmpeg to sample this upload (e.g. 1 frame per second AND scene cuts via `select='gt(scene,0.3)'`), builds downscaled JPEG frames / labelled contact sheets, uploads them as an artifact and/or commits the picked frames under docs/films/film-1/frames/. The repo's existing tools/assets/harvest-video-refs.py + .github/workflows/harvest-refs.yml show the yt-dlp + ffmpeg + contact-sheet pattern. Check the run with github_checks and fix it until it passes.
- Get ALL the frames that are great for us — this is the point of the task:
  * every character that appears on screen (Raj, each avatar that shows up, Asudhama, Kaalicharan, demon scouts, monsters): clear front / three-quarter close-ups, full-body shots and action poses;
  * every transformation, the golden Yantra wheel, belt-buckle close-ups and reveal flashes;
  * every signature move, attack, chase and impact — frames that work as animation reference (start pose / anticipation, contact, follow-through, and any cloth, tail, fan, hood, wing or serpent secondary motion);
  * main locations/arenas and key props.
- Save the picked frames under docs/films/film-1/frames/ as `HH-MM-SS_<slug>.jpg` (e.g. `00-12-30_yantra-wheel.jpg`), downscaled to about 480 px wide, JPEG quality ~80, and keep the whole film's frame set under ~3 MB so the repository stays under the 100 MB preview publish limit. If a file tool cannot move a browser screenshot out of /scratchpad, keep those frames as chat artifacts and record their /scratchpad paths in the film data.
- Never invent frames or timestamps. If something cannot be verified (upload splice, missing scene, overlay), say so.

4. Build the film data
Create docs/films/film-1/ containing:
- film.json — machine-readable record: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, `frames`: [{file, time, timeLabel ("mm:ss"), characters, topic}], and `moments`: [{time, timeLabel, tile, cell, frame, frameFile, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}].
- MOMENTS.md — the full timeline of the film with timestamps, which characters are on screen, what happens (transformation, Yantra wheel, attack, boss reveal, location, VFX) and animation notes (pose, anticipation/impact/follow-through, secondary motion), linking the harvested frame files.
- CHARACTERS.md — for every character that actually appears: first appearance timestamp + frame file, outfit/palette details, signature moves and poses, reference frame links, and canon notes with the file each note came from.

5. Rules
- Film 1 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-1-data` with a clear message ("docs(film-1): …"), then push that branch only (git_push with remote_branch film-1-data).

6. Reply
When done, reply briefly: branch name, how you watched the film, how many frames you harvested and where, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```

---

## Film 2 — Raj Ki Nayi Chunatiyaan (2012)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 2 ONLY: "My Name is Raj: Raj Ki Nayi Chunatiyaan" (Raj's New Challenges, 2012). Ignore every other film.

MISSION: Watch the FULL film and harvest ALL the frames that are great for our game (characters, avatars, transformations, moves, bosses, arenas, props), then write this film's data folder.

1. Branch
- Fetch first, then create a new data branch `film-2-data` starting from `origin/anim-refs-r14` (that branch carries the harvested 10 s film tiles; do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`).
- If `film-2-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- 10 s map: docs/references/show_frames/movie-2/tile-00.jpg … tile-16.jpg (17 tiles = 409 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c at f*10 seconds; tile t starts at t×4:10 and covers 250 s. Inspect these first to locate every scene, then go get proper close frames.
- docs/references/show_frames/README.md (frame formula, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Primary upload: YouTube `GhTci8ntY1A` — "My name is raj full movie in hindi part 2", Cinekid, 1:07:58 — https://www.youtube.com/watch?v=GhTci8ntY1A (alternatives lead: "My Name Is Raj Movie - 2 | Raj Ki Nayi Chunatiyaan | Full Movie In Hindi", Kishu Explain 7 1:07:59; "My Name is Raj 2 || Movie:- Raj ki Nayi Chunatiyaan || Hindi Dubbed || 720p", I'm Raj).
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj and Kaalicharan; the moves spec lists Film 2 villains Mara, Yakshi, Chamgadar, Teen Shaitan and arenas Desert Oasis, Kerala Backwaters, Karna's Kavach Temple. Confirm who actually appears on screen from the frames before listing a character as confirmed.
- Starting notes: docs/references/show_frames/README.md "Moments spotted" already lists tiles 00, 05, 10 and 13 (Yantra wheel, the cobra avatar Naga swimming around tile 10, Kaalicharan in the cave/temple).

3. Watch the full movie and get all the great frames
- Watch the whole film in the chat browser: open the upload, use browse `foreground` so video frames actually paint, then step through the entire runtime in segments with `eval` (set the page's <video> currentTime, pause, wait for the frame), and take screenshots with browse `shot` + `keep: true` at every moment that matters. Use the tiles as your map of where each scene is.
- If live playback is blocked, slow or low quality, harvest dense frames in GitHub Actions instead: add `.github/workflows/film-2-frames.yml` (trigger: push on `film-2-data` + workflow_dispatch, permissions contents: write) that uses yt-dlp + ffmpeg to sample this upload (e.g. 1 frame per second AND scene cuts via `select='gt(scene,0.3)'`), builds downscaled JPEG frames / labelled contact sheets, uploads them as an artifact and/or commits the picked frames under docs/films/film-2/frames/. The repo's existing tools/assets/harvest-video-refs.py + .github/workflows/harvest-refs.yml show the yt-dlp + ffmpeg + contact-sheet pattern. Check the run with github_checks and fix it until it passes.
- Get ALL the frames that are great for us — this is the point of the task:
  * every character that appears on screen (Raj, every avatar that shows up, Kaalicharan, the Film 2 villains, demon creatures): clear front / three-quarter close-ups, full-body shots and action poses;
  * every transformation, the golden Yantra wheel, belt-buckle close-ups and reveal flashes;
  * every signature move, attack, chase and impact — frames that work as animation reference (start pose / anticipation, contact, follow-through, and any cloth, tail, fan, hood, wing or serpent secondary motion);
  * main locations/arenas (desert, backwaters, temple) and key props.
- Save the picked frames under docs/films/film-2/frames/ as `HH-MM-SS_<slug>.jpg` (e.g. `00-12-30_yantra-wheel.jpg`), downscaled to about 480 px wide, JPEG quality ~80, and keep the whole film's frame set under ~3 MB so the repository stays under the 100 MB preview publish limit. If a file tool cannot move a browser screenshot out of /scratchpad, keep those frames as chat artifacts and record their /scratchpad paths in the film data.
- Never invent frames or timestamps. If something cannot be verified (upload splice, missing scene, overlay), say so.

4. Build the film data
Create docs/films/film-2/ containing:
- film.json — machine-readable record: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, `frames`: [{file, time, timeLabel ("mm:ss"), characters, topic}], and `moments`: [{time, timeLabel, tile, cell, frame, frameFile, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}].
- MOMENTS.md — the full timeline of the film with timestamps, which characters are on screen, what happens (transformation, Yantra wheel, attack, villain reveal, location, VFX) and animation notes (pose, anticipation/impact/follow-through, secondary motion), linking the harvested frame files.
- CHARACTERS.md — for every character that actually appears: first appearance timestamp + frame file, outfit/palette details, signature moves and poses, reference frame links, and canon notes with the file each note came from.

5. Rules
- Film 2 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-2-data` with a clear message ("docs(film-2): …"), then push that branch only (git_push with remote_branch film-2-data).

6. Reply
When done, reply briefly: branch name, how you watched the film, how many frames you harvested and where, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```

---

## Film 3 — Attack of the Demons (2013)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 3 ONLY: "My Name is Raj: Attack of the Demons" (2013). Ignore every other film.

MISSION: Watch the FULL film and harvest ALL the frames that are great for our game (characters, avatars, transformations, moves, bosses, arenas, props), then write this film's data folder.

1. Branch
- Fetch first, then create a new data branch `film-3-data` starting from `origin/anim-refs-r14` (that branch carries the harvested 10 s film tiles; do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`).
- If `film-3-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- 10 s map: docs/references/show_frames/movie-3/tile-00.jpg … tile-16.jpg (17 tiles = 422 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c at f*10 seconds; tile t starts at t×4:10 and covers 250 s. Inspect these first to locate every scene, then go get proper close frames.
- docs/references/show_frames/README.md (frame formula, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Primary upload: YouTube `rQZVwv5OL_4` — "My Nam Is Raj 3 Attack Of Demons New Realesed Cartoon Movie In Hindi Dubbed 2019", Mr. Dream, 1:10:07 — https://www.youtube.com/watch?v=rQZVwv5OL_4 (alternatives lead: Swooper Music "MY NAME IS RAJ - ATTACK BY THE DEMONS" playlist, Kishu Explain 7 1:10:07). IMPORTANT: tile-08 (around 33–37 min) of this upload looks like a different cartoon spliced in — check it and flag every moment that is not this film's footage; if a cleaner upload exists, verify it and prefer it.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Demon Scout, Mayur, Kaalicharan; the moves spec lists Film 3 villains Aflatoon, Nidrasur, Andu/Pandu/Mandu, Netran, Gypsy Sorceress and arenas Divine Belt Video-Game Arena, Nightmare Realm, Demon Fortress. Confirm who actually appears on screen from the frames before listing a character as confirmed.

3. Watch the full movie and get all the great frames
- Watch the whole film in the chat browser: open the upload, use browse `foreground` so video frames actually paint, then step through the entire runtime in segments with `eval` (set the page's <video> currentTime, pause, wait for the frame), and take screenshots with browse `shot` + `keep: true` at every moment that matters. Use the tiles as your map of where each scene is.
- If live playback is blocked, slow or low quality, harvest dense frames in GitHub Actions instead: add `.github/workflows/film-3-frames.yml` (trigger: push on `film-3-data` + workflow_dispatch, permissions contents: write) that uses yt-dlp + ffmpeg to sample this upload (e.g. 1 frame per second AND scene cuts via `select='gt(scene,0.3)'`), builds downscaled JPEG frames / labelled contact sheets, uploads them as an artifact and/or commits the picked frames under docs/films/film-3/frames/. The repo's existing tools/assets/harvest-video-refs.py + .github/workflows/harvest-refs.yml show the yt-dlp + ffmpeg + contact-sheet pattern. Check the run with github_checks and fix it until it passes.
- Get ALL the frames that are great for us — this is the point of the task:
  * every character that appears on screen (Raj, Mayur, every other avatar that shows up, Kaalicharan, the Film 3 villains, demon scouts/sea and shadow demons/sea monsters): clear front / three-quarter close-ups, full-body shots and action poses;
  * every transformation, the golden Yantra wheel, belt-buckle close-ups and reveal flashes;
  * every signature move, attack, sea voyage, chase and impact — frames that work as animation reference (start pose / anticipation, contact, follow-through, and any cloth, tail, fan, hood, wing or serpent secondary motion);
  * main locations/arenas (the Divine Belt video-game arena, nightmare realm, demon fortress, ocean) and key props.
- Save the picked frames under docs/films/film-3/frames/ as `HH-MM-SS_<slug>.jpg` (e.g. `00-12-30_yantra-wheel.jpg`), downscaled to about 480 px wide, JPEG quality ~80, and keep the whole film's frame set under ~3 MB so the repository stays under the 100 MB preview publish limit. If a file tool cannot move a browser screenshot out of /scratchpad, keep those frames as chat artifacts and record their /scratchpad paths in the film data.
- Never invent frames or timestamps. Flag spliced non-series footage and upload overlays.

4. Build the film data
Create docs/films/film-3/ containing:
- film.json — machine-readable record: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, `frames`: [{file, time, timeLabel ("mm:ss"), characters, topic}], and `moments`: [{time, timeLabel, tile, cell, frame, frameFile, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}].
- MOMENTS.md — the full timeline of the film with timestamps, which characters are on screen, what happens (transformation, Yantra wheel, attack, villain reveal, location, VFX) and animation notes (pose, anticipation/impact/follow-through, secondary motion), linking the harvested frame files. Mark spliced/foreign footage.
- CHARACTERS.md — for every character that actually appears: first appearance timestamp + frame file, outfit/palette details, signature moves and poses, reference frame links, and canon notes with the file each note came from.

5. Rules
- Film 3 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-3-data` with a clear message ("docs(film-3): …"), then push that branch only (git_push with remote_branch film-3-data).

6. Reply
When done, reply briefly: branch name, how you watched the film, how many frames you harvested and where, confirmed on-screen characters with first-appearance timestamps, and anything uncertain, spliced or missing in this upload.
```

---

## Film 4 — Vizzukama Ki Takkar (2017)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 4 ONLY: "My Name is Raj: Vizzukama Ki Takkar" (Raj Aur Vizzukama Ki Takkar, 2017; some databases list 2014). Ignore every other film.

MISSION: Watch the FULL film and harvest ALL the frames that are great for our game (characters, avatars, transformations, moves, bosses, arenas, props), then write this film's data folder.

1. Branch
- Fetch first, then create a new data branch `film-4-data` starting from `origin/anim-refs-r14` (that branch carries the harvested 10 s film tiles; do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`).
- If `film-4-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- 10 s map: docs/references/show_frames/movie-4/tile-00.jpg … tile-14.jpg (15 tiles = 371 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c at f*10 seconds; tile t starts at t×4:10 and covers 250 s. Inspect these first to locate every scene, then go get proper close frames.
- docs/references/show_frames/README.md (frame formula, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Primary upload: YouTube `Nmdwd3twdzI` — "My Name is Raj 4 || Raj Aur Vizzukama Ki Takkar || Hindi Dubbed || 480p", Swooper Music, 1:01:37 — https://www.youtube.com/watch?v=Nmdwd3twdzI. The print carries CN/Swooper watermarks and small on-screen tags — flag frames where overlays cover the action. If a cleaner upload exists, verify it and prefer it.
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Vizukama, Avasta, Kaalicharan, Nidrasaur; arenas Mystic Forest & Mossy Canyon, Vizzukama Fortress. Confirm who actually appears on screen from the frames before listing a character as confirmed.
- Starting notes: docs/references/show_frames/README.md "Moments spotted" already lists tiles 00, 06 and 12 (the on-screen "Mayur" caption around tile-06; the fire avatar Bhasma and Mayur's peacock colours around tile-12).

3. Watch the full movie and get all the great frames
- Watch the whole film in the chat browser: open the upload, use browse `foreground` so video frames actually paint, then step through the entire runtime in segments with `eval` (set the page's <video> currentTime, pause, wait for the frame), and take screenshots with browse `shot` + `keep: true` at every moment that matters. Use the tiles as your map of where each scene is.
- If live playback is blocked, slow or low quality, harvest dense frames in GitHub Actions instead: add `.github/workflows/film-4-frames.yml` (trigger: push on `film-4-data` + workflow_dispatch, permissions contents: write) that uses yt-dlp + ffmpeg to sample this upload (e.g. 1 frame per second AND scene cuts via `select='gt(scene,0.3)'`), builds downscaled JPEG frames / labelled contact sheets, uploads them as an artifact and/or commits the picked frames under docs/films/film-4/frames/. The repo's existing tools/assets/harvest-video-refs.py + .github/workflows/harvest-refs.yml show the yt-dlp + ffmpeg + contact-sheet pattern. Check the run with github_checks and fix it until it passes.
- Get ALL the frames that are great for us — this is the point of the task:
  * every character that appears on screen (Raj, Vizukama, Avasta, Bhasma, Mayur, every other avatar that shows up, Kaalicharan, Nidrasaur): clear front / three-quarter close-ups, full-body shots and action poses;
  * every transformation, the golden Yantra wheel, belt-buckle close-ups and reveal flashes;
  * every signature move, attack, chase and impact — frames that work as animation reference (start pose / anticipation, contact, follow-through, and any cloth, tail, fan, hood, wing or serpent secondary motion);
  * main locations/arenas (mystic forest, mossy canyon, Vizzukama's fortress) and key props.
- Save the picked frames under docs/films/film-4/frames/ as `HH-MM-SS_<slug>.jpg` (e.g. `00-12-30_yantra-wheel.jpg`), downscaled to about 480 px wide, JPEG quality ~80, and keep the whole film's frame set under ~3 MB so the repository stays under the 100 MB preview publish limit. If a file tool cannot move a browser screenshot out of /scratchpad, keep those frames as chat artifacts and record their /scratchpad paths in the film data.
- Never invent frames or timestamps. Flag overlays, watermarks and anything that cannot be verified.

4. Build the film data
Create docs/films/film-4/ containing:
- film.json — machine-readable record: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, `frames`: [{file, time, timeLabel ("mm:ss"), characters, topic}], and `moments`: [{time, timeLabel, tile, cell, frame, frameFile, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}].
- MOMENTS.md — the full timeline of the film with timestamps, which characters are on screen, what happens (transformation, Yantra wheel, attack, villain reveal, location, VFX) and animation notes (pose, anticipation/impact/follow-through, secondary motion), linking the harvested frame files.
- CHARACTERS.md — for every character that actually appears: first appearance timestamp + frame file, outfit/palette details, signature moves and poses, reference frame links, and canon notes with the file each note came from.

5. Rules
- Film 4 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-4-data` with a clear message ("docs(film-4): …"), then push that branch only (git_push with remote_branch film-4-data).

6. Reply
When done, reply briefly: branch name, how you watched the film, how many frames you harvested and where, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```

---

## Film 5 — Return of Zohak (2018)

```
You are working in the Raj project (Three.js game "My Name is Raj" with a GitHub repository). This chat is for Film 5 ONLY: "My Name is Raj: Return of Zohak" (2018), the fifth and final film. Ignore every other film.

MISSION: Watch the FULL film and harvest ALL the frames that are great for our game (characters, avatars, transformations, moves, bosses, arenas, props), then write this film's data folder.

1. Branch
- Fetch first, then create a new data branch `film-5-data` starting from `origin/anim-refs-r14` (that branch carries the harvested 10 s film tiles; do NOT start from `main`, do NOT merge anything into `main`, do NOT push to `main`).
- If `film-5-data` already exists, switch to it and continue.
- The roadmap in the app is not for this task; do not add roadmap tickets.

2. What already exists in the repo (read these first)
- 10 s map: docs/references/show_frames/movie-5/tile-00.jpg … tile-15.jpg (16 tiles = 383 frames). Each tile is an 800×450 JPEG with a 5×5 grid of 160×90 frames, left-to-right, top-to-bottom; cell c (0–24) of tile t is frame f = 25*t + c at f*10 seconds; tile t starts at t×4:10 and covers 250 s. Inspect these first to locate every scene, then go get proper close frames.
- docs/references/show_frames/README.md (frame formula, time ranges, moments spotted so far) and docs/references/show_frames/index.html (gallery).
- Primary upload: YouTube `aKSn5Zmbp9s` — "My Name is Raj 5 || Return of Zohak || Hindi Dubbed || 720p", Swooper Music, 1:03:39 — https://www.youtube.com/watch?v=aKSn5Zmbp9s (older verified id: LhSjZtN-XdI).
- Reference docs: docs/references/MOVIE_RESEARCH_LOG.md, docs/RESEARCH_LOG.md, docs/references/VIDEO_SOURCES.json, docs/references/CHARACTER_BIBLE.md, docs/references/EVIDENCE_MATRIX.md, and the pack specs under raj_v8_ultimate_all_in_one_pack/specs/ (especially MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json and CANON_ROSTER_SPEC_V6.json).
- Characters canonically in this film: Raj, Zohak, Avasta, Kaalicharan, Demon Scout; the moves spec adds Corrupted Red-Eyed Shadow Avatars and Egyptian Jackal Guards as Film 5 villains and arenas Ancient Nimti Pyramid Temple, Crystal Astral Sanctum. Confirm who actually appears on screen from the frames before listing a character as confirmed.
- Starting notes: docs/references/show_frames/README.md "Moments spotted" already lists tiles 00, 08 and 12 (title card + pyramid; Mayur's full peacock fan with shadow guards; crystal astral sanctum with Zohak and Avasta-style energy forms).

3. Watch the full movie and get all the great frames
- Watch the whole film in the chat browser: open the upload, use browse `foreground` so video frames actually paint, then step through the entire runtime in segments with `eval` (set the page's <video> currentTime, pause, wait for the frame), and take screenshots with browse `shot` + `keep: true` at every moment that matters. Use the tiles as your map of where each scene is.
- If live playback is blocked, slow or low quality, harvest dense frames in GitHub Actions instead: add `.github/workflows/film-5-frames.yml` (trigger: push on `film-5-data` + workflow_dispatch, permissions contents: write) that uses yt-dlp + ffmpeg to sample this upload (e.g. 1 frame per second AND scene cuts via `select='gt(scene,0.3)'`), builds downscaled JPEG frames / labelled contact sheets, uploads them as an artifact and/or commits the picked frames under docs/films/film-5/frames/. The repo's existing tools/assets/harvest-video-refs.py + .github/workflows/harvest-refs.yml show the yt-dlp + ffmpeg + contact-sheet pattern. Check the run with github_checks and fix it until it passes.
- Get ALL the frames that are great for us — this is the point of the task:
  * every character that appears on screen (Raj, Zohak, Avasta, every other avatar that shows up, corrupted shadow avatars, Kaalicharan, Egyptian Jackal Guards): clear front / three-quarter close-ups, full-body shots and action poses;
  * every transformation, the golden winged belt, belt-buckle close-ups, the Yantra wheel and reveal flashes;
  * every signature move, attack, chase and impact — frames that work as animation reference (start pose / anticipation, contact, follow-through, and any cloth, tail, fan, hood, wing or serpent secondary motion);
  * main locations/arenas (Nimti pyramid temple, crystal astral sanctum, eclipse sky) and key props.
- Save the picked frames under docs/films/film-5/frames/ as `HH-MM-SS_<slug>.jpg` (e.g. `00-12-30_peacock-fan.jpg`), downscaled to about 480 px wide, JPEG quality ~80, and keep the whole film's frame set under ~3 MB so the repository stays under the 100 MB preview publish limit. If a file tool cannot move a browser screenshot out of /scratchpad, keep those frames as chat artifacts and record their /scratchpad paths in the film data.
- Never invent frames or timestamps. Flag overlays, watermarks and anything that cannot be verified.

4. Build the film data
Create docs/films/film-5/ containing:
- film.json — machine-readable record: id, title, englishTitle, year, aired, director, studio, sourceVideoId, sourceUrl, channel, frameCount, tileCount, frameIntervalSeconds (10), tileGrid ("5x5"), characters (asset ids confirmed in this film), arenas, movesAndTransformations, `frames`: [{file, time, timeLabel ("mm:ss"), characters, topic}], and `moments`: [{time, timeLabel, tile, cell, frame, frameFile, characters: [asset ids], action, animationNote, confidence: "seen" | "inferred"}].
- MOMENTS.md — the full timeline of the film with timestamps, which characters are on screen, what happens (transformation, Yantra wheel, attack, villain reveal, location, VFX) and animation notes (pose, anticipation/impact/follow-through, secondary motion), linking the harvested frame files.
- CHARACTERS.md — for every character that actually appears: first appearance timestamp + frame file, outfit/palette details, signature moves and poses, reference frame links, and canon notes with the file each note came from.

5. Rules
- Film 5 only: do not edit other films' folders, src/, scripts/, public/, game code, tests or the roadmap.
- Never merge into main and never push to main.
- Commit everything on `film-5-data` with a clear message ("docs(film-5): …"), then push that branch only (git_push with remote_branch film-5-data).

6. Reply
When done, reply briefly: branch name, how you watched the film, how many frames you harvested and where, confirmed on-screen characters with first-appearance timestamps, and anything uncertain or missing in this upload.
```
