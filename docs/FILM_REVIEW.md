# Five-film reference and animation review

The capture branches remain separate. The game uses original geometry and animation keys fitted to existing rigs. The reference JPEGs stay out of the game bundle.

| Film | Individual captures | Storyboard sheets | Longest gap in individual captures | In-game reference points |
| --- | ---: | ---: | --- | --- |
| 1 | 150 | 15 | 16:28–23:08 | Pali fair wheel at 15:37, Asudhama's beads and red gaze at 48:20–48:31, scout attacks |
| 2 | 413 | 17 | 15 seconds | Bhasma's palm at 11:10, Kaka at 50:00, pentagonal Yantra at 42:00, temple steps at 57:40 |
| 3 | 354 | 17 | 25:50–45:17 | Kaalicharan's raised arms at 02:10, fire pillars at 15:44 |
| 4 | 1,664 | 15 | 3 seconds | Mayur's fan at 57:33–58:00, Vizzukama's hypnosis at 60:24 |
| 5 | 112 | 16 | 16:18–22:31 | Crystal hall at 48:29, Avasta's staff at 60:17–60:18 and winged belt at 61:09 |

## Coverage

Every individual image decoded at 480 × 270. An image count is distinct from the number of video frames or poses. A timestamp in the storyboard index may refer to a different upload. Use the individual captures for pose references. These samples alone cannot establish frame-accurate timing. The animation curves are hand-authored. Film 3 contains a foreign cartoon splice. The review viewer omits five images conservatively, including the interval around the return to original footage and flagged credit art. Two other captures at 60:10 and 60:20 have identical pixels. A held shot is possible. Keep both timestamps until the source has been checked.

To repeat the checks, fetch the five branches and run the scripts from the repository root with Python and Pillow. The JSON records commit IDs, duplicate pairs, exclusions and every gap longer than ten seconds including boundaries. The HTML can be searched by filename or time. Keep its output outside the public game directory.

```sh
git fetch origin '+refs/heads/film-*-data:refs/remotes/origin/film-*-data'
python scripts/audit-film-frames.py
python scripts/film-review.py /tmp/raj-reference.html
```

## Model review

The script below rebuilds the film pass from the original rigs and current mesh profiles. Run it in a clean working tree as it overwrites the character outputs. No Blender rig rebuild is required. The review step needs a WebGL-capable Chromium installation.

```sh
node scripts/build-v8-roster.mjs
npm run manifest
npm run check:models
npm run review:models
npm run publish:models
npm test
npm run build
```

The in-game test route is Sandbox → Quests → Kavach Temple Steps. Land on each gold platform in order. Flying above a seal does not count. A tap of Q toggles the Yantra. Holding Q for at least 230 ms and releasing confirms the highlighted form. In the Vizzukama battle, trigger Mayur's special within range during a windup to cancel the pending strike. Avasta's beam now originates at the moving staff core.

## Close-up audit after f0f001d

The five film branches contain 2,693 decoded captures and 80 storyboard sheets. Only film 4 has no sample gap over ten seconds. The JPEGs establish silhouettes and action poses. Timing between them remains an artistic decision.

| Film and shot | Defect observed in the old model or motion | Change to inspect |
| --- | --- | --- |
| 1 · 02:24, Makad Singh casting a web | The rear of the helmet showed another face. The upper and lower hands moved together. | Rotate behind the new shell. During Web Snare the upper arm releases before the lower pair follows. |
| 2 · 16:30 and 33:20, Mahi and Kaka | The ring floated in front of a flat muzzle. Kaka's face texture stretched around his temples. | Check the nose bridge and hoop from the side. Follow Kaka's new bill from the glasses to its tip during the dive. |
| 3 · 01:03 and 12:50, Raj running and Mahi striking | Raj's brow stretched to the ear. The bull had little change in silhouette between preparation and attack. | Check the separate temple UV island and cheek lighting. Compare the alternating shoulders and knees of Bull Charge with Horn Bash. |
| 4 · 32:09 and 42:51, Raj and Mahi | A high-contrast shadow split Raj's nose. Mahi's lower jaw lacked the gold frame. | Turn Raj through three-quarter view. Check Mahi's continuous temple-to-chin guards. |
| 5 · 60:17–60:18, Avasta's staff | The wrist and elbow approached a generic unarmed strike. | Watch the high windup and trailing shaft on the sweep. The attachment still uses the right-hand socket. |

The game's named abilities determine the animation. The film stills supply visual reference. For example, Raj's Mystic Arrow uses a new draw and release. The sampled films do not establish the exact bow timing.

The comparison follows Junya Motomura's discussion of [controlling vertex normals](https://media.gdcvault.com/gdc2015/presentations/Motomura_Junya_GuiltyGearXrd.pdf#page=21) for readable cel shadows and Nathaniel Seymour's [overlap and follow-through demonstration](https://www.animationmentor.com/blog/tutorial-animate-overlap-and-follow-through/) for staggered limbs. The standard primary attack uses the 0.18-second key in the source clip. Gameplay reads the action's local clock, so changing the playback rate also changes release time. Interrupting the animation before that key cancels its hit. Counters and ascended kits retain their original behavior.

### Repeatable inspection

Run each command with a WebGL-capable Chromium. The close-ups write into subdirectories so they cannot silently replace the full-body captures used by the gallery.

```sh
DETAIL_VIEW=head node scripts/review-characters.mjs raj avasta mahi kaka makad_singh
DETAIL_VIEW=torso node scripts/review-characters.mjs raj avasta
DETAIL_VIEW=legs node scripts/review-characters.mjs mahi makad_singh
DETAIL_VIEW=strike node scripts/review-characters.mjs raj mahi kaka makad_singh avasta
```

The strike view captures eight samples of the same primary attack at a fixed oblique camera angle. The second strip starts on the 180 ms contact key.

To compare two builds, capture the head views with separate `REVIEW_DIR` paths, then run `node scripts/compare-portraits.mjs before/head after/head comparison.png`. The comparison verifies the revised model hashes and pairs the same camera angles.

### Random scene check

With Pillow installed and the five pinned Git objects fetched, run
`python scripts/sample-film-frames.py /tmp/film-review --seed 6842`.
Inspect blind.jpg before opening the named groups. This draw yielded 40 unrestricted
frames and 72 filename matches. The sampler spaces picks within each group and film
by at least 40 seconds and rejects close luminance hashes. It cannot recognize all
reused shots. Count the matching title compositions in Kaka 05 and 10 once.
Use samples.json for exact times, source names and revisions.

| Group and frame numbers | Observed evidence | Decision |
| --- | --- | --- |
| Raj 05, 09, 14, 18, 23 and blind 13 | Blue shirt, white sleeves, number 5 visible from behind | Keep the shirt, add waist folds, shape trouser knees and pocket flaps. The sheet supplies pocket construction. |
| Raj 04, 14, 24 | Rope, carried basket, flash | Exclude these from the base body. |
| Raj 16, 18, 19 and blind 19 | Closed eyes, lowered brows, open mouth, hand near cheek | Animate lids, brows, lips and hand curl. Open-mouth dialogue still needs work. |
| Avasta 02, 04, 05 | Eye mask and pale suit in ice setting | Preserve mask. Sample only supports film 5. Ignore 03 for facial proportions. |
| Kaka 08, 11, 12, 15, 16 | Dark glasses, medallions, white lower garment | Preserve recurring accessories. Ignore credits 13. |
| Mahi 01, 08, 11, 13, 15 | Red body and horns in normal lighting, dark under blue light | Keep red material. Reject 03 and 04 as body references. |
| Makad 02, 03, 04, 05, 10 | Multiple colors and characters in the same tagged group | Keep the gold upright form from combat shots. Never average in the blue figure. |

### Checking expression and grip

Run `DETAIL_VIEW=expression node scripts/review-characters.mjs raj avasta`.
The first four views sample an idle blink. The second strip shows reopening,
two attack samples and hit reaction. Inspect the eyelid texture at full closure.
The unit test checks weighted vertices and moving animation channels on both
segments of each digit. Right hands gripping weapons stay curled.

### Remaining gaps

- Raj and Avasta deform painted facial features. There is no independent gaze, mouth cavity or speech synchronization. The other faces still use their earlier animation.
- Eleven rigs articulate fingers. Makad Singh and the scout variants retain their existing hand geometry. Grip keys do not solve contact against a moving object.
- Raj has modeled fabric folds and pocket geometry. The clothes still use projected texture islands and have no cloth simulation.
- The roster uses procedural surfaces. The release provenance check still requires approved raw sculpts or qualifying imported bodies.
