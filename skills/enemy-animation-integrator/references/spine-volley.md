# Spine volleys in NovaWing

Open Space and Canopy Run use the same 420 × 220 hull layout. Open Space braces and recoils its missile pods. Canopy Run emphasizes the opening jaw. Each uses its own color artwork and timing tracks. Read the [skeleton and keyframes](../../../assets/bosses/spine/volley.json), the [packed attachments](../../../assets/bosses/spine/), and the functions `installVolleyRig`, `updateVolleyRig`, and `fireBossVolley` in [game.js](../../../game.js).

Compare the [Open Space manifest and capture](../../../art-candidates/open-space-boss/animation/animation-manifest.json) with the [Canopy Run manifest and capture](../../../art-candidates/canopy-boss/animation/animation-manifest.json). Each manifest names its canonical source, animated bones, track and adjacent gameplay video.

## Prepare the parts

1. Open the original transparent sprite and identify what must move to communicate the attack at gameplay size. Cut around the actual jawline or pod housing. Retain the complete source sprite as the alignment reference. Paint or sample the tissue behind the moving piece and inspect it at the widest opening against the stage background. A square edge that was invisible in the closed pose can become conspicuous.
2. Record the crop rectangle and hinge in original-image pixels. With a centered skeleton and a top-left image origin, the bone position is `(hingeX - width/2, height/2 - hingeY)`. Place the attachment center relative to that bone at `(cropCenterX - hingeX, hingeY - cropCenterY)`. Use the packed atlas rectangle only for texture lookup. Overlay the assembled setup pose on the canonical sprite to check alignment.
3. Key the windup, a readable hold, release and recovery. Put a named `release` marker on the firing pose in Spine. The two example tracks use 0.42 seconds, with recovery through 0.78 seconds. Choose timings for the actual encounter. A shared skeleton works when the skins register to the same pivots. Export Spine JSON, a text atlas and its transparent PNG. The example uses region attachments, which also draw on the Phaser Canvas renderer.

## Connect it to combat

- Select the rig through encounter or level data. The classic bosses opt in through `volleyRig` in [levels.js](../../../levels.js). Register the JSON, atlas and page image in [src/assets.js](../../../src/assets.js) so the production build contains everything the loader will request. A successful JSON fetch alone does not prove the atlas page loaded.
- Keep the Arcade Physics sprite in charge of position, hits and projectile creation. Attach a Spine visual to that sprite and destroy it with the owner. Preserve existing hit flashes and death visuals. The classic bosses use the original sprite for the brief Phaser fill flash and for their breakup effect.
- Manually sample the Spine track on the simulation clock. Before firing, sample backwards from the release marker using time remaining until the attack can actually occur. Include entry or alignment gates. On the firing tick, record the combat timestamp, then sample forwards from the marker through recoil. Disable autonomous Spine advancement for this visual so pause freezes the pose. The marker identifies a pose; the existing combat function emits the volley.
- Check the actual Phaser pin in the target checkout when changing runtimes. This example uses Phaser 4.2.1 with the official Spine 4.3.13 runtime vendored alongside its license. Match the major/minor version of the exported skeleton and runtime. [Official Phaser runtime guide](https://esotericsoftware.com/spine-phaser)

## Verify the attack

Run the project checks and build, start NovaWing with `npm start`, then launch `/?level=1&boss=1&timescale=1` and `/?level=16&boss=1&timescale=1`. Record a full volley at gameplay size. Inspect the first entry-gated shot as well as a volley after the boss parks. Watch the hinge at maximum travel, the pose on missile release and the return to rest. Pause during anticipation, resume, hit the boss and defeat it. Check that the collision body stays fixed relative to the ship and that the rig disappears on defeat. A debug boss skip is suitable for checking synchronization.
