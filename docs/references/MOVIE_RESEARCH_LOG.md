# Movie Research Log — R8-0 exhaustive websearch & video catalog

Date: 2027-01-01. Session: R8 autonomous asset harvest. Everything below was verified live
(in-browser Google/YouTube searches + fandom `?action=raw` fetches) during this session unless
marked otherwise. Exact watch URLs for most full-movie uploads are resolved and re-verified by
the CI harvester (`tools/assets/harvest-video-refs.py`) with `yt-dlp ytsearch1:` because this
device's static-mode browser cannot expose YouTube result hrefs; the harvester matches on
title+channel and writes the resolved URL + video ID back into `docs/references/VIDEO_SOURCES.json`.

## Verified film series facts (fandom wikis, action=raw)

| Film | Title | Year | Aired (CN India) | Director | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Raj aur Asudhama Ki Ladai | 2011 | 2011-08-19 | Prashant Shankar | Maharshi gives Raj the magical belt; Demon King **Kaalicharan** wants the belt, sends **demons**; **Asudhama** is film 1's warlord |
| 2 | Raj Ki Nayi Chunatiyaan | 2012 | 2012-10-12 | Silas Hickey | Shadow King threat; cast Sonal Kaushal (Raj), Pooja Punjabi (Meera & Bala), Vinod Kulkarni (Roshan, dad) |
| 3 | Attack of the Demons | 2013 | 2013-09-18 | Bhavik Thakore | Raj, Meera, Bala sail to fight Kaalicharan; demon army |
| 4 | Vizzukama Ki Takkar | 2017 | 2017-06-23 | Bhavik Thakore | Kaalicharan traps Raj in a dream world with **Vizzukama** (5-ft Frankenstein-like monster) via flute demon **Nidrasaur** (voiced by Silas Hickey; Vizzukama voiced by Vishnu Athreya) |
| 5 | Return of Zohak | 2018 | 2018-11-09 | Bhavik Thakore | New demon king **Zohak** forces Raj to use the overpowered avatars; Zohak voiced by Supriya Thakore |

The series is explicitly Ben 10-inspired (magic-belt shapeshifting hero, 7 avatars).

## Verified YouTube videos (title + channel + duration seen live in search)

### Full movies
- Movie 5: **"My Name is Raj 5 || Return of Zohak || Hindi Dubbed || 720p"** — Swooper Music, 1:03:40, 1.3L+ views. Wiki-external-link URL `https://www.youtube.com/watch?v=LhSjZtN-XdI` (to be re-verified by the harvester before download).
- Movie 5 alt: **"My name is Raj return of zohak movie (HD)"** — BLAZIKEN GAMING, 58.4K views, ~8y old; and **"My name is Raj The movie Return of Zohak"** — died channel, 1:03:23.
- Movie 4: **"My Name is Raj 4 || Raj Aur Vizzukama Ki Takkar || Hindi Dubbed || 480p"** — Swooper Music, 1:01:38; alt **"Raj Aur Vizzukama ki Takkar Full Movie"** — @Cartoonherotime.
- Movie 1: **"My Name is Raj || Movie :- Raj Aur Asudama Ki Ladai || Hindi Dubbed || 720p"** — RAW.Release, 1:01:17, 29K views; alt Kishu Explain 7 (1:01:17).
- Movie 2: **"My Name is Raj 2 Full Movie in Hindy"** — Dc Butt (6.8K views); **"My name is raj 2 Full movie in hindi"** — Swooper Music.
- Movie 3: **"MY NAME IS RAJ - ATTACK BY THE DEMONS"** — inside the Swooper Music **"My Name is Raj All Movies"** playlist.

### Transformation / avatar compilations
- **"My Name is Raj 1 - All Transformations (Raj)"** — Down With The Fallen, 2:40 (Feb 2026, 6.9K views). Covers film 1 avatar roster.
- **"My Name Is raj All Avatars Explained In Hindi"** — OMNI SPARKY, 4:21 (49K views) — names Mahi, Bhasma, Naga, Makad Singh, Kaka, Mayur.
- **"Top 3 Most Powerful Avatars"** (3:22) and **"Top 5 Shapeshifter"** (2:41) and **"New Avatar Part 2"** (4:20) and **"Top 5 New Avatar"** (3:32) — Hero Network X.
- **"MY NAME IS RAJ BHASMA BEST TRANSFORMATION"** — AMV GS, 0:35.
- **"My Name is Raj - All transformations [Tamil]"** — Tamil Version, 1:23; **"Top 5 Best Avatars of Raj (Tamil)"** — Super Comic Explanation Tamil, 7:23.
- Title/theme songs (reference for logo, silhouette): Tilak Tejas H M 1:12; Real Anime Time 1:17; LIV Kids Comedy 0:46.

## Character appearances per film (canon mapping used by the harvester caption scan)

- **raj** — all 5 films; caption words: "Raj", "belt".
- **mahi** — film 1 avatar set (+ compilations); red bull-like avatar, horns + hooves.
- **bhasma** — film 1; gold/yellow eye half-mask ash theme.
- **kaka** — film 1; crow-warrior avatar with sunglasses (Tamil compilation confirms its own Kaka transformation clip).
- **makad_singh** — film 1; spider avatar.
- **naga** — film 1; cobra avatar.
- **mayur** — film 3 debut (Attack of the Demons era per OMNI SPARKY/Hero Network explainers).
- **avasta** — films 4-5 ("power ranger suit without helmet" per 5yl fandom thread).
- **demon_scout** — films 1/3/5 (Kaalicharan's demon army).
- **asudhama** — film 1 warlord.
- **kaalicharan** — films 1-5 recurring Demon King.
- **vizukama** — film 4 dream-world monster (5 ft, Frankenstein-like).
- **zohak** — film 5 demon king.

## What the CI harvester must do with these (R8-1 contract)

1. Resolve each `ytsearch` entry with `yt-dlp --get-id --get-title --get-channel` and require
   title+channel match (durations within ±90 s where recorded) before writing `url` + `videoId`
   back into `VIDEO_SOURCES.json`. Log exact per-URL status.
2. `--write-thumbnail` + storyboards for each resolved video (thumbnails are the bot-block
   fallback when `YOUTUBE_COOKIES` is unset and a datacenter IP is refused).
3. `--write-auto-sub --sub-lang en,hi` on the full movies and compilations to locate the exact
   spoken-name timestamps from `characterCaptionQueries` above.
4. `ffmpeg -vf select='gt(scene,0.35)'` around each located timestamp window for high-quality
   character frames; `rembg`/BiRefNet cutout + alpha-bbox centring + sharpness/resolution scoring
   pick the single best front/3-4 full-body reference per character into `assets/refs/<id>.png`.

## R8.5-T4 verified direct URLs (2027-01-02)

`docs/references/VIDEO_SOURCES.json` now carries `resolution: "direct-verified"` + `videoId` for
all four known direct URLs, so the harvester skips `ytsearch` for them:

- Movie 1 (`Raj aur Asudhama Ki Ladai`): https://www.youtube.com/watch?v=hTIR5zI9WNk
- Movie 2 (`Raj Ki Nayi Chunatiyaan`): https://www.youtube.com/watch?v=zg7tJ4dT0vA
- Movie 5 (`Return of Zohak`): https://www.youtube.com/watch?v=LhSjZtN-XdI
- Full Story Recap: https://www.youtube.com/watch?v=Yz3JRMWGdzU

Movie 3/4 and secondary compilations still resolve via `ytsearch` with title+channel+duration
verification. The harvester's cutout sanity filter rejects poster thumbnails with heavy top/bottom
text overlays or multi-character alpha blobs before any reference reaches TRELLIS.2.

## Honest limits

- Exact per-character transformation timestamps are NOT claimed here: they are derived by the
  harvester from captions + scene cuts, not by hand.
- This session's static-mode browser could not extract YouTube hrefs (no JS); the wiki-verified
  `LhSjZtN-XdI` URL and the title/channel/duration metadata above are the hand-verified portion.



## R14 research pass — streaming map, FMHY and animation craft (2027-01-02, branch `anim-refs-r14`)

Everything below was checked live in the in-app browser during this session. The browser ran in
static mode (no video playback, no frame capture from a player), so no film was watched frame by
frame and no video file was downloaded or committed.

### Where the five films can be found (public search + third-party listings)

No verified official free streaming release exists in India for the series right now; every
path below is a fan re-upload or a third-party listing, and uploads disappear often.

| Film | What was seen live | Signal |
| --- | --- | --- |
| 1 — Raj aur Asudhama Ki Ladai | YouTube uploads: RAW.Release `1:01:17`, Animo Zone `47:02`, Movies World, STAR UNIVERSE h; Dailymotion "My Name is Raj Movie in Hindi" (Sasta Cartoon network, 19 May 2024, 1:01:17, 7.9K views) | Direct-verified YouTube id `hTIR5zI9WNk` already in `VIDEO_SOURCES.json`; Dailymotion search itself sits behind a sign-in wall in this browser |
| 2 — Raj Ki Nayi Chunatiyaan | YouTube "My Name Is Raj Movie - 2 … Full Movie In Hindi" (Kishu Explain 7) `1:07:59`, I'm Raj `1:07` clip, Green Tech official; Dailymotion `0:30` clip (Cartoons of The 30s) | Moviefone: "isn't available to stream, rent, or buy online yet"; MDBList: 1h 7m, Silas Hickey |
| 3 — Attack of the Demons | YouTube "My Name Is Raj Movie - 3 … Full Movie In Hindi" (Kishu Explain 7) `1:10:07`, Hakikat Kuch Or Hai `10:58` clip, Mr. Dream | MDBList synopsis: Raj, Meera, Bala sail to stop Kaalicharan and his sea/shadow demon army |
| 4 — Vizzukama Ki Takkar | YouTube "My Name is Raj 4 … Hindi Dubbed 480p" (Swooper Music) `1:01:38`, 1.8L+ views; Hero Time / @Cartoonherotime full-movie clip | TMDB lists 2014; `VIDEO_SOURCES.json` records the 2017 CN India airing |
| 5 — Return of Zohak | YouTube "My Name is Raj 5 … Hindi Dubbed 720p" (Swooper Music) `1:03:40`, 1.3L+ views; Telegram "Cartoon Tamilan" (5 Apr 2025) 576p TVRip, 305 MB Tamil dub listing | Direct-verified id `LhSjZtN-XdI` already in `VIDEO_SOURCES.json`; Telegram channel is private/unverified |

Third-party catalogue page (not an official studio storefront): `https://xonapp.store/shows/my-name-is-raj/`
lists all 5 films with year, main antagonist and Hindi/Tamil/Telugu/English tracks. It names
Raj's avatars as Mahi, Bhasma, Kaka, Makar, Naga, Mayur, Chakra — note "Makar/Chakra" differ from
the pack roster's `makad_singh` / `avasta` naming; keep the pack ids as authoritative.

### FMHY (`fmhy.net`)

- Homepage and `/video` (Movies / TV / Anime) loaded live. FMHY states it hosts no files.
- `/video` lists ~80 stream aggregators in its own player (Vivarium, Sinya, ArrowTV, Cinezo,
  Cinejoy, Movy, Racz, Vumeto, 7Movies, Catflix, dulo, PopcornMovies, BingeBox, Atlantic, fprime,
  Ghostflix, wolftv, ShuttleTV, SweetFox, 111flix, FlyStream, CineLite, BingeBang, Way2Movies,
  moanatv, ThugTV, iMovies, Cuebox, Coreflix, Reelix, Rive, CorsFlix, Bingr, SnugTV, P-Stream
  forks, 4movie, Daoban, Sleepy, MeowTV, FlickyStream, Nexa, Spacedom, RIVO, watched, Chillflix,
  Toflix, Vuflix, Moonflix, Reeflix, NUUH, CinemaOS, M-Zone, Movie Night, Reelby, Koddo,
  MovieBite, SvStream, TaroFlix, Cinetaro, Chillnight, Shrooms, ZXCSTREAM, GreyBox, Bowd, Stellar,
  7Stream, Watchly, Kaizoku, VaultPlayer, VidPlay, NontonFlix, HiveX, Flixer, Hexa, Willow,
  StreamlyFun, Nxsha, cineruv, CineBros, MoviGato, FlixHeaven, Cyneva) plus download and torrent
  sections. FMHY advises uBlock Origin and a VPN, and its grading page ranks the sites.
- None of these was verified to carry this specific Indian series; per FMHY's own note, sources
  differ site to site. No aggregator link was opened because none could be confirmed to host it.

### Screenshots captured this pass (chat scratchpad)

- `/scratchpad/screenshots/fmhy-homepage.jpg`
- `/scratchpad/screenshots/fmhy-streaming-page.jpg`
- `/scratchpad/screenshots/google-images-my-name-is-raj-avatars.jpg`
- `/scratchpad/screenshots/google-images-raj-aur-asudhama-ki-ladai-scenes.jpg`
- `/scratchpad/screenshots/google-images-my-name-is-raj-villains.jpg`
- `/scratchpad/screenshots/dailymotion-search-my-name-is-raj.jpg`
- `/scratchpad/screenshots/xon-listing-my-name-is-raj-all-5-movies.jpg`
- `/scratchpad/screenshots/xon-my-name-is-raj-movie-collection-page.jpg`

### Animation craft research (drives the R14 clip + polish changes)

- **Game Anim — "The 12 Principles Of Animation (In Video Games)"** (2019-05-15, excerpt of the
  Game Anim book): anticipation is the contested principle in games — "too little and the desired
  move, such as a punch or sword-swing, will have little weight to it… Too long and the move will
  feel unresponsive, removing agency from the player"; squash & stretch matters even without bone
  scaling (stretched takeoff / squashed land poses); follow-through, overlapping action, timing,
  secondary action, exaggeration and arcs all apply to real-time combat.
- **Attack phase frame budgets at 60 FPS** (Google search synthesis + Tdgame Studio / SunStrike
  Studios / "combat animation standard" reference): light jab 10–18f total (3–6 startup, 1–2
  active, 6–10 recovery); medium slash 22–31f (8–12, 2–3, 12–16); heavy 41–70f (18–30, 3–5,
  20–35). Snappy: snap from extreme wind-up to full extension in 1–2 frames, smear/trail to bridge
  the gap, quick settle. Heavy: hold the wind-up, drag/overlap, overshoot and take a stabilizing
  step. Hitstop should be rare and proportional to weight.
- **The combat animation standard** (GitHub agent-skills reference, read via search): every attack
  is three phases on the game clock — anticipation (readable wind-up), contact (fastest beat,
  hitbox peak) and recovery back to the carried stance or guard.

Mapping to the R14 changes (branch `anim-refs-r14`):

- `scripts/combat-clips.mjs`: Guard becomes a 5-key breathing loop; Parry adds coil (0.05 s),
  deflect (0.11 s), overshoot (0.18 s) and settle; Counter adds a 0.06 s coil, moves contact to
  0.122 s (≈7.3f) with follow-through overshoot at 0.18 s and a settle at 0.26 s inside the 0.34 s
  window (medium-slash band); Land gains reach → deep absorb at 0.055 s → rebound → recovery; Dash
  stays a loop with a push-off key. Every clip now keys every joint and layers the Blender
  library's secondary motion (capes, tails, fans, hoods, wings, serpents, secondary arms, spider
  legs, abdomen, mandibles, lower serpent spine), so nothing freezes during combat clips.
- `src/engine/AnimationPolish.ts` + `AnimationRig.ts`: runtime secondary-motion layer for all 13
  rigs (bounded at 7° per axis, driven by clip energy, real speed, vertical velocity and a
  decaying one-shot kick on attack starts), plus damped-spring squash/stretch and lean helpers.
- `src/player/PlayerController.ts`: landing squash spring, jump stretch impulse, air stretch,
  speed lean and turn bank (visual root only; physics capsule untouched).



### R14 addendum — real show frames harvested from YouTube storyboards (2027-01-02)

- **Repo size fix**: `raj_v8_ultimate_all_in_one_pack/references/aaa_3d_turnarounds/` (60 sheets),
  `user_show_frames/` (11 frames) and the 16 amerime sheets the roster builder never reads
  (11, 13–15, 28–39) were deleted on this branch, plus the gitignored `build/raj_v8_ultimate_all_in_one_pack.zip`.
  Only amerime sheets 12 and 16–27 remain — exactly the 13 that `scripts/turnaround-profiles.mjs`,
  the portraits step and the roster tests use. `publish_preview` then built and published
  successfully (`https://raj-a0mu--preview.freemilk.app`) with the frame tiles in place.
- **`fmhy.bet`**: web search shows FMHY has no official `.bet` domain (the project is `fmhy.net`);
  opening `https://fmhy.bet/` returned a script-only page and the tab ended up on a casino
  redirect (`win.parimatchs-casinos.com`). Treat it as an unofficial mirror, not FMHY.
- **YouTube full-movie uploads used for frames** (all playable, `playabilityStatus: OK`,
  checked live on `m.youtube.com`):
  - Film 1 — `hTIR5zI9WNk` (Tilak Tejas H M, 1:01:16, 369 frames)
  - Film 2 — `GhTci8ntY1A` (Cinekid, 1:07:58, 409 frames)
  - Film 3 — `rQZVwv5OL_4` (Mr. Dream, 1:10:07, 422 frames) — note: a spliced non-series cartoon
    stretch appears around 33–37 min (`tile-08`)
  - Film 4 — `Nmdwd3twdzI` (Swooper Music, 480p, 1:01:37, 371 frames)
  - Film 5 — `aKSn5Zmbp9s` (Swooper Music, 720p, 1:03:39, 383 frames)
- **All frames**: each video's `ytInitialPlayerResponse.storyboards.playerStoryboardSpecRenderer.spec`
  was read in the page; level L2 serves 5×5 tiles of 160×90 frames at a 10 s interval
  (`160#90#<frames>#5#5#10000#M$M#<sigh>`). All 80 tiles (2,000 frames = every 10 s of every
  film) were downloaded to `docs/references/show_frames/movie-1..5/tile-XX.jpg` (~3.5 MB total),
  with a browser gallery at `docs/references/show_frames/index.html` and the mapping/timestamps
  and observed character moments in `docs/references/show_frames/README.md`.
- **Honest limit**: frames are the 10 s storyboard samples, not the film's 24 fps frames;
  viewing every tile by eye was only sampled (14 of 80 tiles inspected for moment notes), the
  full set is in the folder for scanning.
