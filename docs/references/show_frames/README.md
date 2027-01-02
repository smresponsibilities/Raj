# Show frames — all five films (harvested 2027-01-02, branch `anim-refs-r14`)

Real frames from the five *My Name is Raj* films, pulled from YouTube's public storyboard
images (level L2) for the best available full-movie upload of each film. No video file was
downloaded; every tile is a plain JPEG from `i.ytimg.com/sb/<videoId>/storyboard3_L2/M<n>.jpg`.

Open [`index.html`](index.html) to browse every tile with its frame numbers and timestamps
(tap a tile to enlarge).

## How to read a tile

- Each tile is **800 × 450** px: a **5 × 5 grid** of **160 × 90** frames.
- Reading order is left-to-right, top-to-bottom: cell `c` (0–24) of tile `t` is frame
  `f = 25 * t + c`.
- Frames are one every **10 seconds**, so frame `f` is at `f * 10` seconds into the video.
  Tile `t` therefore starts at `t × 4:10` and covers 250 s of film (last frame at +4:00).

## Sources

| Film | Upload used | Video ID | Length | Frames | Tiles |
| --- | --- | --- | --- | --- | --- |
| 1 — Raj aur Asudhama Ki Ladai | Tilak Tejas H M — "My name is raj // hindi part 1 // Full movie //" | `hTIR5zI9WNk` | 1:01:16 | 369 | 15 |
| 2 — Raj Ki Nayi Chunatiyaan | Cinekid — "My name is raj full movie in hindi part 2" | `GhTci8ntY1A` | 1:07:58 | 409 | 17 |
| 3 — Attack of the Demons | Mr. Dream — "My Nam Is Raj 3 Attack Of Demons … Hindi Dubbed 2019" | `rQZVwv5OL_4` | 1:10:07 | 422 | 17 |
| 4 — Vizzukama Ki Takkar | Swooper Music — "My Name is Raj 4 … Hindi Dubbed 480p" | `Nmdwd3twdzI` | 1:01:37 | 371 | 15 |
| 5 — Return of Zohak | Swooper Music — "My Name is Raj 5 … Hindi Dubbed 720p" | `aKSn5Zmbp9s` | 1:03:39 | 383 | 16 |

(The `videoId`s above are the exact IDs checked live on `m.youtube.com` during this pass; the
older `hTIR5zI9WNk` / `LhSjZtN-XdI` IDs in `VIDEO_SOURCES.json` refer to the same films.)

## Tiles and time ranges

Tile `t` = `tile-XX.jpg`, frames `25t`–`25t+24`, time `250t` s to `min(250t+240, last)` s.

- **Film 1** — 15 tiles (`tile-00`–`tile-14`): 0:00–4:00, 4:10–8:10, 8:20–12:20, 12:30–16:30,
  16:40–20:40, 20:50–24:50, 25:00–29:00, 29:10–33:10, 33:20–37:20, 37:30–41:30, 41:40–45:40,
  45:50–49:50, 50:00–54:00, 54:10–58:10, 58:20–61:20.
- **Film 2** — 17 tiles (`tile-00`–`tile-16`): the same 15 windows as film 1, then
  62:30–66:30 and 66:40–68:00.
- **Film 3** — 17 tiles (`tile-00`–`tile-16`): the same 15 windows as film 1, then
  62:30–66:30 and 66:40–70:10.
- **Film 4** — 15 tiles (`tile-00`–`tile-14`): same 15 windows as film 1, last ends 61:40.
- **Film 5** — 16 tiles (`tile-00`–`tile-15`): the same 15 windows as film 1, then
  62:30–63:40.

## Moments spotted while scanning tiles

Only a subset of tiles was inspected by eye; the rest of the catalogue is the complete tile
set in this folder (2,000 frames across the five films). Observed so far:

- **Film 1** — `tile-00`: episode title card, Raj at home with Meera/Bala, the golden Yantra
  transformation wheel and ring flash, night street. `tile-03`: purple demon with red eyes
  (Kaalicharan), the horned bull avatar flying over green hills (Mahi), village fair with
  demon scouts. `tile-07`: car trip, village house, old book and sage, black cat-like shadow
  creature with glowing green eyes. `tile-09`: giant stone brute on a hill, black cat with
  the ledger/book, Raj and friends in a modern house, night car chase. `tile-11`: horned
  demon reveal (Asudhama), red demon close-up, fire-wreathed avatar, herd of red horned
  demons, Raj's punch pose, fallen demon. `tile-13`: village drum night, Raj and children
  locked in a cage, Asudhama's men on patrol, finale in the demon compound.
- **Film 2** — `tile-00`: series opening, Raj and friends riding camels in the desert, the
  white-bearded sage with children, the glowing belt in a dark room. `tile-05`: desert
  travellers and a tall earringed demon figure. `tile-10`: village elders, the Yantra wheel
  transforming, the cobra avatar (Naga) swimming underwater, a red demon at the water, the
  green goblin form, Kaalicharan in purple. `tile-13`: cave/temple face-off with Kaalicharan
  in purple robes, temple interior, Meera and friends under firelight.
- **Film 3** — `tile-00`: series opening, the purple-robed lich-like Kaalicharan with skull
  face and crown, a red-cloaked sorceress, Raj's dad in the living room. `tile-04`: Raj,
  Meera and Bala in a fire-filled temple/furnace, white-faced red demon (Aflatoon), a dragon
  circling the old tower. `tile-08`: goons in yellow jerseys in a modern city, Raj and
  friends in a truck, Kaalicharan in the night — this Mr. Dream upload splices a different
  cartoon stretch in the middle, so treat those frames with care.
- **Film 4** — `tile-00`: CN/Swooper 480p print, cliff and cave scenes, Meera and Bala, the
  dark horned beast (Vizzukama) and the golden Yantra wheel. `tile-06`: Raj and friends with
  Rishi Satya Vachan at the temple, and the on-screen "Mayur" caption (Mayur's introduction).
  `tile-12`: the fire avatar Bhasma (yellow flame head, blue flames) and fire blasts, the
  green beast, and Mayur's peacock colours in the closing frames.
- **Film 5** — `tile-00`: "Return of Zohak" title card, Egyptian temple / Nimti pyramid,
  golden face plaques, red-eyed shadow face, Raj and friends in tan hats, horses, glowing
  stairway. `tile-08`: temple statues, green/red shadow guards, the peacock avatar Mayur
  with its full fan spread, golden plaques, Zohak's statue. `tile-12`: blue crystal astral
  sanctum, Zohak in pharaoh headdress, transformation light bursts, Avasta-style energy
  forms.

## Refreshing the tiles

The direct storyboard URLs are signed per video (`sqp` + `sigh` in the page's
`ytInitialPlayerResponse.storyboards.playerStoryboardSpecRenderer.spec`); the pattern used
here was:

```
https://i.ytimg.com/sb/<videoId>/storyboard3_L2/M<tile>.jpg?sqp=<sqp>&sigh=<sigh>
```

Read `ytInitialPlayerResponse.storyboards.playerStoryboardSpecRenderer.spec` on
`https://m.youtube.com/watch?v=<videoId>` — the spec is `template|L0|L1|L2`, and the L2 entry
is `160#90#<frames>#5#5#10000#M$M#<sigh>` (width, height, frame count, columns, rows,
interval ms, tile name pattern, signature). Signed URLs expire, so re-read the spec when
refreshing.
