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
