# Character review

The roster is playable. The source approval check still classifies all 13 bodies as procedural. Passing the runtime checks does not establish production art approval, film fidelity or performance on a phone.

[View all 13 at contact](../../public/audit/characters/roster.png) · [Compare the previous and current builds](rig-comparison.jpg) · [Repeat this review](../../.agents/skills/raj-model-review/SKILL.md)

## What changed

| Observation | Correction | Evidence to inspect |
|---|---|---|
| The earlier montage ended before the last two fighters were ready. | The publisher requires all 13 IDs, both rows of each capture and the current GLB digest before writing the gallery. | Vizzukama and Zohak occupy the last two slots. |
| Old outfits obscured identity. | The active profiles use final sheets 78, 80, 82, 84, 85, 88 and 89. The armored, spear-bearing human on the right of 89 supplies Zohak. | Compare bodies, boots, vest, shorts and headgear to the supplied pack. |
| Weapons followed the wrong pose or were missing. | Blender exports the staff, sword and crystal spear with origins at their grips. Each loads as a child of a socket on Hand.R. The body alone sets character height. | Inspect the weapon angle in guard and attack. |
| Arm extension hid the opposite fist. | Shoulder rotation follows the rest basis. A bent leading arm and retracted off-hand accompany a torso twist. Two new Naga arm chains share the existing spine. Makad Singh retains the underlying Leg1 and Leg2 chains as paired arms. | The viewer can scrub Attack1 and Special. Verify all six nonhuman arms move. |
| Kaka and Kaalicharan lacked readable trim. | Curved forearm blades and upturned shoulders use beveled Blender meshes. Raj's elbow and shin UVs sample inside the artwork. | Inspect the silhouette in profile and the back view. |
| The body emitted light everywhere. | The game and capture renderer share a two-tone key, cool edge light, selective metal highlights and isolated emissive masks. | Compare bright flames and metal to matte trousers. |
| Synchronous captures reused the first skin palette. | Captures wait for a new Three.js frame and reject identical Guard and Attack1 bone matrices. | A moving prop alone cannot pass this check. |

## Reference notes

Reviewed the author-supplied [R14 storyboard catalogue](https://github.com/smresponsibilities/Raj/tree/7910723/docs/references/show_frames) separately. The listed counts sum to 1,954 frames across 80 tiles. Each tile has room for 25 images, including unused end cells. These are 160 × 90 thumbnails spaced ten seconds apart. They help identify scene, costume and pose. They cannot measure elbow timing or the exact frame of contact.

- Film 1, tile 11, cell 9 (47m20s) shows the flame head and contrasting trousers. Cell 20 (49m10s) shows Raj with one arm drawn back.
- Film 2, tile 11, last row shows the hooded antagonist and the bird form in action across separate cuts.
- Film 3, tile 11 shows the hood and shoulder silhouette under red lighting.
- Film 4, tile 11 shows Kaka's bright forearm blades in profile.
- Film 5, tile 12, top row shows the armored figure alongside Raj. The final turnaround supplies the weapon details.

For new reference material, keep consecutive frames from one shot, source timecode, frame rate, film ID and character ID. Include the approach, contact and recovery without cutting across camera changes. Keep full-resolution originals for texture inspection.

## Technical basis and limits

The [Khronos material guide](https://github.khronos.org/glTF-Tutorials/gltfTutorial/gltfTutorial_014_AdvancedMaterial.html) describes the separate material channels. [glTF Transform](https://gltf-transform.dev/modules/functions/functions/tangents) documents MikkTSpace tangent generation. The [Khronos validator](https://github.com/KhronosGroup/glTF-Validator) runs on both the shipped GLB and an in-memory decoded copy because the compression extension can hide accessor defects.

This was a self-review. There was no independent blind panel. The bodies still use projected artwork, and some rear surfaces rely on inferred color. Standalone GLB previews omit runtime attachments and the custom shader. Use the game or the gallery for the assembled result.
