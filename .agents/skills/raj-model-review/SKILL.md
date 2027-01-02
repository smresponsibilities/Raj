---
name: raj-model-review
description: Audit and repair the Raj game's 3D characters, including new or primitive-looking GLBs, bad silhouettes, broken skinning, flat materials, clipped props, and stiff combat poses. Use for a visual comparison, replacement, or release-readiness review in this repository.
---

# Raj character review

Run from the project root. Keep the original GLB and record its commit. Check the working tree first. Never overwrite an artist's replacement with the procedural builder. Keep the same asset ID, world height, controls and move timing unless the requested change requires otherwise.

## Establish a baseline

1. Find the character in the v8 pack's `specs/CANON_ROSTER_SPEC_V6.json` and `scripts/aaa-profiles.mjs`. For characters without an override, use `scripts/turnaround-profiles.mjs`. Match its sheet number to `references/amerime_2d_turnarounds/input_file_N.png` inside that pack. Compare the front, side, back and three-quarter drawing. For motion, use user-supplied footage with a confirmed character, film and timestamp. Record missing evidence. Do not treat another render of this mesh as a reference.
2. Use Node 22.12+ and install project dependencies. Set `CHROMIUM_PATH` to a local Chromium executable or install the Playwright browser with `npx playwright install chromium`.
3. Save a baseline outside the checkout. Replace the two sample IDs below as needed. The review tool also accepts `MODEL_DIR` for a directory of candidate GLBs with the same filenames.

```sh
review=$(mktemp -d)
cp -R public/assets/models/characters "$review/original"
MODEL_DIR="$review/original" REVIEW_DIR="$review/before" npm run review:models -- naga avasta
MODEL_DIR="$review/original" npm run check:models -- naga avasta
```

Keep the same renderer version, camera, light, output size and clip times for both candidates. The first sheet shows rest views. The second shows Guard, Attack1 at 180 ms, Special at 410 ms and Counter at 130 ms. The renderer waits for an animation frame before reading each pose and checks that skin matrices change. If a prop moves while the arms stay rigid, inspect the skeleton palette and frame timing before editing bone weights. Camera fit is based on rest bounds, so check absolute heights separately. If the candidate lacks these clips, inspect its skeleton and map actions deliberately before using the pose sheet.

## Diagnose the first visible failure

- **Silhouette** — Compare head width, shoulder slope, hand reach, negative space around arms, leg length and costume outline at gameplay size. Check a solid silhouette from the side. Repair volumes and pivots before small details. Trace profile edits in the file owning the active profile. For an imported sculpt, fix its source mesh and re-export.
- **Paint and lighting** — Inspect the back, armpits and profile for projected background pixels, mirrored lettering and stretched seams. Check the base color alone, then the lit result. Use separate UV islands where the drawing lacks coverage. In `scripts/character-surfaces.mjs`, keep cloth and skin dielectric, restrict metal to actual trim and emission to light sources. Inspect roughness in green and metalness in blue. Bake tangents after final UVs and normals. Avoid placeholder textures.
- **Deformation** — Scrub the action slowly in `?mode=viewer`. Check wrists, elbows, knees, jaw, shoulder volume, foot contact and rigid accessories. If two limbs move as one, inspect actual vertex influences. Add missing joints with inverse bind matrices and retarget motion. Preserve existing indices. A named bone or a valid file alone proves little.
- **Combat** — Compare anticipation, contact, recoil and recovery with gameplay. Check the pose at the actual hit time. Keep a staff out of the face and chest. Test moving into guard, parry, counter, consecutive attacks, dash into landing and mid-action swaps. Check damage, counter consumption, retained HP fraction and return to locomotion. Record any discrepancy between collision and reach.
- **Performance** — Check all LODs for the same skeleton and material response. Compare byte size and frame times on a target device under a crowd load. Record device and resolution. Software-rendered screenshots cannot establish mobile frame rate.

## Repair attachments

Keep weapons out of the skinned body. Use `tools/blender/build_attachments.py` for the beveled prop and set the origin at the intended grip. Regenerate changed prop files in Blender and inspect the diff. A socket in `scripts/build-v8-roster.mjs` transforms a bind-space grip into the hand bone's local coordinates. Attachments must follow the original bone on cloned instances. Exclude them from character normalization bounds. Check both hand silhouettes and make sure a staff stays clear of the face during guard. Inspect all four arms on Makad Singh and both arms on Naga.

## Rebuild and verify

For a procedural character only, the builder reads historical rigs from commit `85ce2ee` and rewrites the portrait set. Confirm that commit exists and inspect portrait changes. Skip this builder for manually authored GLBs.

```sh
node scripts/build-v8-roster.mjs naga avasta
npm run manifest
REVIEW_DIR="$review/after" npm run review:models -- naga avasta
npm run check:models
npm run validate:lods
npm run manifest:check
# Review the selected sheets above. For accepted changes, refresh all 13.
REVIEW_DIR="$review/final" npm run review:models
REVIEW_DIR="$review/final" npm run publish:models
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run validate
```

Use `/Raj/audit/characters/` on Pages or `/audit/characters/` in preview. Check the labeled grid, then open every sheet. Compare at least one sandbox screenshot to the studio pose. The hash test rejects stale body captures. Render again after prop, camera or shader edits even when GLB hashes stay unchanged.

Check each result separately. The model check validates the container and decoded data, then flags suspect material maps. Production source approval is separate. Keep rejected assets labeled as provisional. Never change provenance or lower a threshold to get a pass.

For a blind comparison, randomize A/B per character and hide filenames, commit IDs and author labels from a second reviewer. Keep the key separate. Show the source alongside both candidates. Record the preferred candidate or tie for silhouette, likeness, surface detail and movement with a specific view or timestamp. Reveal the key after judgment. Without an independent reviewer, call the result a self-review.

Deliver matched images, checks, measured regressions and open issues. Add a regression test for the defect. Update public sheets only after inspecting them. Keep blind-review keys and temporary captures outside the commit.
