const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const game = fs.readFileSync('game.js', 'utf8');
const audio = fs.readFileSync('audio.js', 'utf8');
const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');

// Release polish beats: hit-stop on the loudest combat moments, a distinct
// clear sting per level, a unique REALITY SHEAR sound, and a lore line on
// the results card. Each beat must stay wired to its trigger site.
test('hit-stop triggers on splitter break, boss phase, and bomb', () => {
    assert.ok(game.includes('function triggerHitStop(scene, ms)'), 'hit-stop helper exists');
    assert.ok(game.includes('applyPlaytestClock(scene);\n    }, Math.max(30, ms || 60));'),
        'hit-stop restores through the playtest clock so bot timescales survive');
    assert.ok(game.includes('spawnSplitterDrones.call(this, enemyX, enemyY);\n        triggerHitStop(this, 55);'),
        'splitter break freezes the sim briefly');
    assert.ok(game.includes('sfx.bossPhase(bossPhase, boss ? boss.x : 650);\n    triggerHitStop(this, 65);'),
        'boss phase change freezes the sim briefly');
    assert.ok(game.includes('detonateScreenBomb(scene, x, y);\n    triggerHitStop(scene, 75);'),
        'bomb detonation freezes the sim briefly');
});

test('level clear sting is pitched per level and shear has its own sting', () => {
    assert.ok(audio.includes('levelClear: function (level)'), 'audio exposes a per-level clear sting');
    assert.ok(audio.includes("steps[(Math.max(1, level || 1) - 1) % steps.length]"),
        'clear sting transposes by level');
    assert.ok(audio.includes('shear: function ()'), 'audio exposes a shear sting');
    assert.ok(game.includes('if (sfx.levelClear) sfx.levelClear(clearedLevel);'),
        'campaign clears play the per-level sting');
    assert.ok(game.includes('if (sfx && sfx.shear) sfx.shear();'),
        'REALITY SHEAR prefers its own sting over the generic warning');
});

test('results card shows one lore line per shipped level', () => {
    const lore = game.match(/const LEVEL_LORE = \{([\s\S]*?)\n\};/);
    assert.ok(lore, 'LEVEL_LORE map exists');
    for (let id = 1; id <= 17; id++) {
        assert.ok(lore[1].includes(`${id}: '` ), `lore line for level ${id}`);
    }
    assert.ok(game.includes('completed && getLevelLore(currentLevel)'), 'lore only shows on clears');
    assert.ok(game.includes('difficultyHint, loreText, statsPanel'), 'lore joins the results overlay cleanup');
});

test('CI runs a Playwright boot smoke', () => {
    assert.ok(ci.includes('play-smoke:'), 'play-smoke job exists');
    assert.ok(ci.includes('npx playwright install --with-deps chromium'), 'CI installs the browser');
    assert.ok(ci.includes('node scripts/verify-novawing.mjs --doctor'), 'CI runs the boot doctor case');
});
