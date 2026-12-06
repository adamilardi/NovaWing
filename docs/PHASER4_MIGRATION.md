# Phaser 4 runtime

NovaWing pins **Phaser 4.2.1** in `index.html`. The page loads it from jsDelivr with a Subresource Integrity hash and falls back to `vendor/phaser.min.js` if the CDN fails.

When updating Phaser, change the CDN URL and integrity hash, replace the vendored build with the matching version, and update the URL intercepted in `scripts/rl/chrome.mjs`. The tests in `tests/cdn-fallback.test.cjs` check the pin and confirm that the build publishes the fallback.

## Runtime details

- `scene.add.particles(x, y, textureKey, config)` returns an emitter. For a one-shot effect, set `emitting: false` and call `emitter.explode(quantity)`. The combat verification script hooks the emitter factory.
- To flash a sprite, use `target.setTint(tint).setTintMode(Phaser.TintModes.FILL)`. Set `MULTIPLY` explicitly when applying a multiply tint after a fill flash, or use `clearTint()` to reset the tint and mode.
- The game enables `roundPixels` for sprite placement and uses `Phaser.AUTO` to select its renderer.

When updating Phaser, play through a level and a boss. Check sprite placement during scroll and rotation, centered Arcade physics bodies and overlaps, camera shake, `Scale.FIT`, and additive explosions.
