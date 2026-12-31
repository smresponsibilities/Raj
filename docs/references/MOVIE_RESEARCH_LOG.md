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
