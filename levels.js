/**
 * NovaWing level definitions + authoring helpers.
 *
 * HOW TO ADD A LEVEL
 * ------------------
 * 1. Append a new object to LEVEL_DEFS_SHIPPED (use defineLevel). Campaign length
 *    is live via getTotalLevels() — do not hardcode "3" in game logic.
 * 2. Classic flow (L1/L2): waves → boss. Set wavePatternKeys, powerups, durationMs,
 *    and a wavePatternSchedule teach opener (Supernova skips schedules).
 * 3. Segmented flow: segments[] with kind 'waves' | 'boss' | 'transition'
 *    (or omit kind and set bossEncounter / cinematic / progressDriven).
 *    Each segment may have its own wavePatternKeys, powerups, scrollMode,
 *    combatOrientation, and `next` id. No new JS is required for a new id.
 * 4. Wave keys must match ENEMY_WAVE_PATTERNS / ENEMY_TYPES in game.js.
 * 5. Powerups are scheduled by level progressMs (boost-warped time).
 * 6. Tune feel in DIFFICULTY_DEFAULTS / TIER_DIFFICULTY (see HOW TO TUNE
 *    DIFFICULTY). A level or segment may overlay a partial `difficulty` bag.
 * 7. Optional level/segment art bag swaps textures registered in src/assets.js:
 *      art: { wall, boss, bossVertical, playerVertical }
 * 8. Debug start: ?level=N (legacy ?level3=1 still works for N=3).
 * 9. Set bossScore / bossKills, with optional score/kills per boss encounter.
 *    shared/run-rules.cjs derives server completion rules from this catalog.
 *    See docs/CONTENT_AUTHORING.md for level, art and recorded music examples.
 *
 * HOW TO ADD ART
 * --------------
 * 1. Drop a PNG/JPG in assets/ (subfolders allowed; served by server.js).
 * 2. Ships / enemies: add a row to SPRITES in src/assets.js (path, body, upright?).
 * 3. New combat type: add a row to ENEMY_TYPES (texture + stats + move).
 *    Then reference that type from a wave spawner or a new wavePatternKeys entry.
 * 4. World / boss / powerup textures: add to BAKED_SPRITE_ASSETS in src/assets.js, then point
 *    levelDef.art at the texture key.
 * 5. Player action sheets stay in PLAYER_SHEETS (shared across the campaign).
 *
 * Level shape (optional fields default via defineLevel):
 *   id, name, durationMs, worldHeight, cameraFollowY, startY, bossArenaY,
 *   powerups[{ progressMs, type, y?, x? }], wavePatternKeys[string]|null,
 *   hasPathWalls, pathEvents[{ progressMs, openBands:[[top,bot],...] }],
 *   paths{ name:[top,bot] }, bossHealth, bossScore, bossKills, introHint,
 *   tier, difficulty{}, interceptorChance, enemyFireChance, art,
 *   segments[], scrollMode, bossEncounters, blackHole
 *
 * HOW TO TUNE DIFFICULTY
 * ----------------------
 * Edit one of these, in this order (later wins):
 *   1. DIFFICULTY_DEFAULTS     — whole campaign
 *   2. TIER_DIFFICULTY[1|2|3]  — opener / mid / late
 *   3. levelDef.difficulty     — one level, every segment
 *   4. segment.difficulty      — that segment only (waves vs boss)
 *   5. Player difficulty       — Easy / Normal / Hard from pause / results.
 *        Easy/Hard reuse DIFFICULTY_PRESETS. Each mode has its own board.
 *        Easy and Normal grant arcade continues on death; Hard does not.
 *        Using a continue unranks the run.
 *        ?diff=easy|normal|hard (mid = normal) sets the mode for this session.
 *   5b. level/segment difficultyModes.easy|normal|hard — that fight, that mode.
 *        Applied after the campaign preset so L3 can ease Space Cadet without
 *        flattening Supernova.
 *   5c. difficultyBeats[{ id, untilMs, easy|normal|hard }] — an arc inside one
 *        clock. Each partial overlays the resolved bag while progressMs is
 *        below untilMs. Put it on a classic level or on one segment. Supernova
 *        still draws the full catalog; a beat only changes the knobs.
 *   6. URL overlay             — playtest knobs on top of the selected mode.
 *        ?enemyHealthScale=0.7&enemyCadenceScale=1.4  (also unranked)
 *
 * Put only the keys you want to change. Omitted keys inherit the layer above.
 *
 * High-leverage knobs:
 *   enemyHealthScale      HP multiplier (1.15 actually adds a hit on 2-HP ships)
 *   enemySpeedScale       approach / track speed
 *   enemyShotSpeedScale   bullet speed
 *   enemyCadenceScale     >1 = slower first shot + cooldowns (easier)
 *   bossHealthScale       boss HP multiplier
 *   bossShotSpeedScale    boss projectile speed
 *   interceptorChance     blues when a wave omits type
 *   enemyFireChance       untyped regulars that roll a gun
 *   interceptorFireChance blues that roll a gun
 *   typedFireChance       1 = dart/riser/strafer/orbiter always armed; <1 = roll
 *   waveIntervalMinMs / waveIntervalMaxMs
 *   randomWaves           true = skip the teach schedule and overlap waves
 *   weaponPowerMs         >0 = each weapon rank expires (0 = permanent)
 *   playerIFramesMs
 *   boostRefillOnKill / boostDrainPerSecond
 *   bossTempoScale        >1 = slower volleys/drones/lasers (easier)
 *                         Put this on the *level* bag or the *boss* segment.
 *                         A waves-segment overlay is ignored during the fight.
 *   playerSpeedScale      1 = authored ship speed (cruise and boost)
 *   playerShotSpeedScale  1 = authored player bullet speed
 *   playerFireDelayScale  >1 = slower player shots and laser recharge
 *   scrollSpeedScale      1 = authored world scroll
 *   bossMoveScale         1 = authored boss approach speed (not shots or weave)
 *   waveOverlapChance     chance a random-wave mode spawns a second pattern
 *   waveClumpMinScale / waveClumpMaxScale
 *                         Supernova clump bounds, as fractions of the wave interval
 *   rearHunter            false = no rear-entry hunters (Space Cadet default)
 *   skyDiveCount          top-entry divers per skyDive wave (Space Cadet: 1)
 *
 * Examples:
 *   Meaner L4:           { enemyHealthScale: 1.15, waveIntervalMinMs: 1400 }
 *   Gentler opener:      TIER_DIFFICULTY[1].interceptorChance = 0.08
 *   Easier L3 gauntlet:  topdown.difficultyModes.easy { enemyCadenceScale: 1.6 }
 *   Slower final boss:   LEVEL_3.difficultyModes.normal.bossTempoScale = 1.1
 *                         (or finalBoss.difficulty — not topdown)
 *   Teach-then-pressure: topdown.wavePatternSchedule / wavePatternScheduleByMode
 */
(function (root) {
    'use strict';
    const Flow = typeof module === 'object' && module.exports
        ? require('./src/level-flow.js') : root.NovaWingFlow;

    const GAME_HEIGHT = 600;
    const DEFAULT_DURATION_MS = 60000;
    const DEFAULT_BOSS_HEALTH = 240;

    // Tweak campaign feel here. Later layers (tier / level / segment / ?diff=)
    // overlay these; unknown keys are ignored.
    const DIFFICULTY_DEFAULTS = {
        interceptorChance: 0.3,
        enemyFireChance: 0.42,
        interceptorFireChance: 0.78,
        typedFireChance: 1,
        firstWaveDelayMs: 650,
        waveIntervalMinMs: 1650,
        waveIntervalMaxMs: 2300,
        // Multiplies authored segment intervals (gate breathers included);
        // modes scale timing instead of replacing it (see C2).
        waveIntervalScale: 1,
        enemyHealthScale: 1,
        enemySpeedScale: 1,
        enemyShotSpeedScale: 1,
        enemyCadenceScale: 1,
        bossHealthScale: 1,
        bossShotSpeedScale: 1,
        interceptorTrackSpeed: 175,
        interceptorTrackResponse: 2.35,
        interceptorAimScale: 1.45,
        interceptorShotLead: 230,
        interceptorShotDelayMinMs: 500,
        interceptorShotDelayMaxMs: 1450,
        interceptorCooldownMinMs: 850,
        interceptorCooldownMaxMs: 1650,
        softInterceptorAim: false,
        regularShotDelayMinMs: 700,
        regularShotDelayMaxMs: 2200,
        regularCooldownMinMs: 1400,
        regularCooldownMaxMs: 2800,
        playerIFramesMs: 900,
        boostDrainPerSecond: 34,
        boostRefillOnKill: 16,
        boostProgressMultiplier: 1.55,
        boostWorldSpeedMultiplier: 1.7,
        bossTempoScale: 1,
        // 0 = use the level's blackHole.previewAtMs.
        blackHolePreviewAtMs: 0,
        // Supernova sets these. Other modes keep a scripted catalog and a permanent gun.
        randomWaves: false,
        weaponPowerMs: 0,
        // Identity defaults. Overlay any of these later without editing combat code.
        // Non-positive scales are ignored so a typo cannot reverse or freeze motion.
        playerSpeedScale: 1,
        playerShotSpeedScale: 1,
        playerFireDelayScale: 1,
        scrollSpeedScale: 1,
        bossMoveScale: 1,
        // Second pattern on a random-wave spawn. Ignored unless randomWaves is on.
        waveOverlapChance: 0.28,
        // Clump, then a gap. Fractions of the resolved wave interval.
        waveClumpMinScale: 0.55,
        waveClumpMaxScale: 1.35,
        // Rear-entry hunter every 12-18s on horizontal waves (x < 0).
        rearHunter: true,
        // Top-entry divers per skyDive wave.
        skyDiveCount: 3
    };

    const TIER_DIFFICULTY = {
        1: {
            interceptorChance: 0.12,
            enemyFireChance: 0.28,
            // Opener arms a fraction of typed foes; 1.0 armed literally
            // everything and incoming fire scaled with the roster.
            typedFireChance: 0.6,
            interceptorFireChance: 0.55,
            softInterceptorAim: true,
            interceptorAimScale: 0.55,
            interceptorShotLead: 90,
            interceptorShotDelayMinMs: 700,
            interceptorShotDelayMaxMs: 1800,
            interceptorCooldownMinMs: 1200,
            interceptorCooldownMaxMs: 2100,
            regularShotDelayMinMs: 1000,
            regularShotDelayMaxMs: 2600,
            regularCooldownMinMs: 1800,
            regularCooldownMaxMs: 3200
        },
        2: {
            interceptorChance: 0.26,
            enemyFireChance: 0.42,
            typedFireChance: 0.7,
            // Bridge the opener's soft 0.55 aim to the late-game 1.45 aim.
            interceptorAimScale: 0.95,
            interceptorShotLead: 170
        },
        3: {
            interceptorChance: 0.3,
            enemyFireChance: 0.42
        }
    };

    const DIFFICULTY_PRESETS = {
        // Hotshot is the authored tier progression, so it intentionally has
        // no mode overlay. Keeping an explicit entry makes its public name
        // resolve through the same preset API as the other modes.
        normal: {},
        easy: {
            interceptorChance: 0.08,
            enemyFireChance: 0.18,
            interceptorFireChance: 0.4,
            typedFireChance: 0.55,
            waveIntervalScale: 1.25,
            enemyHealthScale: 0.7,
            enemySpeedScale: 0.9,
            enemyShotSpeedScale: 0.78,
            enemyCadenceScale: 1.35,
            interceptorTrackSpeed: 135,
            interceptorTrackResponse: 1.65,
            interceptorAimScale: 0.45,
            interceptorShotLead: 70,
            interceptorShotDelayMinMs: 900,
            interceptorShotDelayMaxMs: 2200,
            interceptorCooldownMinMs: 1400,
            interceptorCooldownMaxMs: 2400,
            softInterceptorAim: true,
            playerIFramesMs: 1400,
            boostDrainPerSecond: 30,
            boostRefillOnKill: 24,
            bossTempoScale: 1.25,
            bossHealthScale: 0.8,
            bossShotSpeedScale: 0.8,
            // Space Cadet never gets jumped from behind; sky divers come solo.
            rearHunter: false,
            skyDiveCount: 1
        },
        hard: {
            interceptorChance: 0.4,
            enemyFireChance: 0.62,
            interceptorFireChance: 0.95,
            typedFireChance: 1,
            waveIntervalScale: 0.75,
            // Supernova raises pressure through speed and density, not HP.
            enemyHealthScale: 1,
            enemySpeedScale: 1.12,
            enemyShotSpeedScale: 1.12,
            enemyCadenceScale: 0.78,
            playerIFramesMs: 700,
            boostRefillOnKill: 10,
            bossTempoScale: 0.82,
            bossHealthScale: 1,
            bossShotSpeedScale: 1.12,
            // Full catalog from the first second, with overlapping waves.
            randomWaves: true,
            // Each weapon rank lasts 14s, then drops. Pods keep appearing in waves.
            weaponPowerMs: 14000
        }
    };

    // Display names stay separate from the canonical IDs persisted by game.js.
    const DIFFICULTY_MODE_METADATA = {
        easy: {
            label: 'Space Cadet',
            description: 'Slower shots. Room to recover. 3 continues.',
            continues: 3
        },
        normal: {
            label: 'Hotshot',
            description: 'A fair fight. A little swagger. 1 continue.',
            continues: 1
        },
        hard: {
            label: 'Supernova',
            description: 'Random waves. Weapons fade. No continues.',
            continues: 0
        }
    };

    function parseDifficultyBoolean(value) {
        if (typeof value === 'string') {
            const s = value.trim().toLowerCase();
            if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
            if (s === 'true' || s === '1' || s === 'on' || s === 'yes') return true;
            return null;
        }
        if (value == null) return null;
        return Boolean(value);
    }

    function copyDifficultyPartial(src) {
        const out = {};
        if (!src || typeof src !== 'object') return out;
        Object.keys(DIFFICULTY_DEFAULTS).forEach(function (key) {
            if (!Object.prototype.hasOwnProperty.call(src, key) || src[key] == null || src[key] === '') return;
            if (typeof DIFFICULTY_DEFAULTS[key] === 'boolean') {
                const flag = parseDifficultyBoolean(src[key]);
                if (flag == null) return;
                out[key] = flag;
                return;
            }
            const n = Number(src[key]);
            if (Number.isFinite(n)) out[key] = n;
        });
        return out;
    }

    function overlayDifficulty(base, partial) {
        const bag = base && typeof base === 'object' ? Object.assign({}, base) : {};
        return Object.assign(bag, copyDifficultyPartial(partial));
    }

    /**
     * defaults ← tier preset ← authored overlay.
     * @param {object|null} partial
     * @param {number} tier
     */
    function resolveDifficulty(partial, tier) {
        const t = Number.isFinite(tier) ? tier : 3;
        const preset = TIER_DIFFICULTY[t] || TIER_DIFFICULTY[3];
        return Object.assign({}, DIFFICULTY_DEFAULTS, preset, copyDifficultyPartial(partial));
    }

    function clamp01(x) {
        if (!Number.isFinite(x)) return 0;
        return Math.max(0, Math.min(1, x));
    }

    // Map a knob to 0 (calm) .. 1 (chaos). calmVal/hotVal are the observed
    // authored extremes; values outside clamp.
    function knobHeat(value, calmVal, hotVal) {
        if (!Number.isFinite(value)) return 0.5;
        if (hotVal === calmVal) return 0.5;
        return clamp01((value - calmVal) / (hotVal - calmVal));
    }

    /**
     * Resolve the exact bag game.js would use for a segment in a mode.
     * Mirrors getActiveDifficulty minus the URL query overlay (scoring
     * covers authored values; debug overlays unrank and are unscored).
     */
    // Classic levels hang the arc on the level. A real segment that does not
    // opt in stays flat. The scorer's synthetic waves stand-in sets
    // synthetic:true so it can read that level arc.
    function beatHost(levelDef, segment) {
        if (segment && Array.isArray(segment.difficultyBeats) && segment.difficultyBeats.length) {
            return segment;
        }
        if (segment && !segment.synthetic) return null;
        if (levelDef && Array.isArray(levelDef.difficultyBeats) && levelDef.difficultyBeats.length) {
            return levelDef;
        }
        return null;
    }

    function beatAtProgress(host, progressMs) {
        const beats = host && host.difficultyBeats;
        if (!Array.isArray(beats) || !beats.length) return null;
        const progress = Number.isFinite(progressMs) ? progressMs : 0;
        for (let i = 0; i < beats.length; i++) {
            const until = Number(beats[i] && beats[i].untilMs);
            if (!Number.isFinite(until) || progress < until) return beats[i];
        }
        return beats[beats.length - 1];
    }

    /**
     * Overlay the beat whose window contains progressMs. Omitted modes keep
     * the resolved bag, so a Supernova slice can stay on the preset.
     */
    function applyProgressBeat(bag, levelDef, segment, mode, progressMs) {
        if (!Number.isFinite(progressMs)) return bag;
        const beat = beatAtProgress(beatHost(levelDef, segment), progressMs);
        const m = normalizeDifficultyMode(mode) || 'normal';
        if (!beat || !beat[m]) return bag;
        return overlayDifficulty(bag, beat[m]);
    }

    function patternKeysAt(levelDef, segment, mode, progressMs, randomWaves) {
        const fallback = segment && Object.prototype.hasOwnProperty.call(segment, 'wavePatternKeys')
            ? segment.wavePatternKeys
            : (levelDef ? levelDef.wavePatternKeys : null);
        if (randomWaves) return fallback;
        const scheduled = (segment && (segment.wavePatternSchedule || segment.wavePatternScheduleByMode))
            ? segment : levelDef;
        if (!scheduled) return fallback;
        const byMode = scheduled.wavePatternScheduleByMode;
        const m = normalizeDifficultyMode(mode) || 'normal';
        const schedule = (byMode && Array.isArray(byMode[m]) && byMode[m].length)
            ? byMode[m]
            : scheduled.wavePatternSchedule;
        if (!Array.isArray(schedule) || !schedule.length) return fallback;
        const progress = Number.isFinite(progressMs) ? progressMs : 0;
        for (let i = 0; i < schedule.length; i++) {
            const step = schedule[i];
            if (!step || !Array.isArray(step.keys)) continue;
            const until = Number(step.untilMs);
            if (!Number.isFinite(until) || progress < until) return step.keys;
        }
        const last = schedule[schedule.length - 1];
        return last && Array.isArray(last.keys) ? last.keys : fallback;
    }

    function resolveSegmentBag(levelDef, segment, mode, progressMs) {
        const m = normalizeDifficultyMode(mode) || 'normal';
        let bag = overlayDifficulty({}, levelDef.difficulty || {});
        if (segment && segment.difficulty) bag = overlayDifficulty(bag, segment.difficulty);
        if (m === 'easy' || m === 'hard') bag = overlayDifficulty(bag, getDifficultyPreset(m));
        if (levelDef.difficultyModes && levelDef.difficultyModes[m]) {
            bag = overlayDifficulty(bag, levelDef.difficultyModes[m]);
        }
        if (segment && segment.difficultyModes && segment.difficultyModes[m]) {
            bag = overlayDifficulty(bag, segment.difficultyModes[m]);
        }
        if (Number.isFinite(progressMs)) bag = applyProgressBeat(bag, levelDef, segment, m, progressMs);
        return bag;
    }

    // Wave-pattern threat catalog. Values are relative (1.0 = standard
    // gun pass) and feel-checkable: retune from playtests, not theory.
    // Unknown keys default to 1.0 so new waves score neutrally until rated.
    const WAVE_THREAT = {
        asteroidWall: 0.7, minefield: 0.7,
        diagonal: 0.8, verticalRegular: 0.8, skyDive: 0.8, floorRise: 0.8,
        vFormation: 0.9, verticalV: 0.9, swarm: 0.9, chaser: 0.9,
        pincer: 1.0, oppositeInterceptors: 1.0, riserColumns: 1.0,
        sandwich: 1.0, mineCurtain: 1.0,
        splitterPair: 1.2, crossfireStrafe: 1.2, pincerDive: 1.2,
        splitterAmbush: 1.4, orbiterRing: 1.4, mixedGauntlet: 1.4,
        reefSurge: 1.1, tideWeave: 1.2
    };

    function scoreWaveKeys(keys) {
        if (!Array.isArray(keys) || !keys.length) return 0.5;
        let total = 0;
        keys.forEach(k => {
            total += Number.isFinite(WAVE_THREAT[k]) ? WAVE_THREAT[k] : 1.0;
        });
        return clamp01((total / keys.length - 0.7) / (1.5 - 0.7));
    }

    /**
     * Score a resolved waves bag 0 (calm) .. 100 (chaos).
     * density: how many foes shoot. tempo: how often waves and shots come.
     * shots: how fast projectiles fly. comp: wave-pattern threat mix.
     * Weights chosen so the shipped campaign reproduces designer intent
     * (L1 opener gentle, L7 hottest); composition is deliberately light
     * because threat values are feel estimates, not measurements.
     */
    function scoreWavesBag(bag, keys) {
        const density = clamp01(((bag.typedFireChance || 0)
            + (bag.enemyFireChance || 0) + (bag.interceptorChance || 0)) / 3 / 0.8);
        const cadenceHot = knobHeat(bag.enemyCadenceScale, 1.65, 0.6);
        const mid = ((bag.waveIntervalMinMs || 0) + (bag.waveIntervalMaxMs || 0)) / 2;
        const paceHot = knobHeat(mid, 4600, 1050);
        const tempo = (cadenceHot + paceHot) / 2;
        const shots = knobHeat(bag.enemyShotSpeedScale, 0.68, 1.3);
        const comp = scoreWaveKeys(keys);
        return Math.round(100 * (0.5 * density + 0.25 * tempo + 0.15 * shots + 0.1 * comp));
    }

    function scoreBossSegment(levelDef, segment, mode, bag) {
        const resolved = bag || resolveSegmentBag(levelDef, segment, mode);
        const density = clamp01(((resolved.typedFireChance || 0)
            + (resolved.enemyFireChance || 0) + (resolved.interceptorChance || 0)) / 3 / 0.8);
        const tempo = knobHeat(resolved.bossTempoScale, 1.5, 0.65);
        const shots = knobHeat(resolved.bossShotSpeedScale, 0.68, 1.3);
        return Math.round(100 * (0.4 * density + 0.4 * tempo + 0.2 * shots));
    }

    function pressureRole(score) {
        if (score < 40) return 'breather';
        if (score < 60) return 'standard';
        return 'chaos';
    }

    /**
     * Score a level's pacing curve for a mode: per-segment scores plus
     * duration-weighted mean and peak. Classic single-phase levels score
     * as one waves segment over the whole duration.
     */
    function scoreLevelCurve(levelDef, mode) {
        const raw = Array.isArray(levelDef.segments) && levelDef.segments.length
            ? levelDef.segments.filter(
                s => s.kind === 'waves' || s.kind === 'boss' || s.kind === 'transition')
            : [{ id: 'waves', kind: 'waves', synthetic: true, durationMs: levelDef.durationMs,
                difficulty: null, wavePatternKeys: levelDef.wavePatternKeys },
            { id: 'finalBoss', kind: 'boss', durationMs: 0, difficulty: null }];
        const segments = [];
        raw.forEach(function (seg) {
            // Transitions are non-combat cinematics: true breathers by role.
            if (seg.kind === 'transition') {
                segments.push({ id: seg.id, kind: 'transition', score: 5,
                    role: pressureRole(5), durationMs: seg.durationMs || 0 });
                return;
            }
            if (seg.kind === 'boss') {
                const score = scoreBossSegment(levelDef, seg, mode);
                segments.push({ id: seg.id, kind: 'boss', score: score,
                    role: pressureRole(score), durationMs: seg.durationMs || 0 });
                return;
            }
            const host = beatHost(levelDef, seg);
            const beats = host && host.difficultyBeats;
            if (!beats) {
                const score = scoreWavesBag(resolveSegmentBag(levelDef, seg, mode), seg.wavePatternKeys);
                segments.push({ id: seg.id, kind: 'waves', score: score,
                    role: pressureRole(score), durationMs: seg.durationMs || 0 });
                return;
            }
            let prev = 0;
            const span = seg.durationMs || levelDef.durationMs || 0;
            beats.forEach(function (beat) {
                const until = Number(beat.untilMs);
                const end = Number.isFinite(until) ? until : span;
                const sliceDur = Math.max(0, end - prev);
                const sample = prev + Math.max(1, sliceDur * 0.5);
                const bag = resolveSegmentBag(levelDef, seg, mode, sample);
                const keys = patternKeysAt(levelDef, seg, mode, sample, bag.randomWaves);
                const score = scoreWavesBag(bag, keys);
                segments.push({
                    id: beat.id || seg.id,
                    kind: 'waves',
                    score: score,
                    role: pressureRole(score),
                    durationMs: sliceDur
                });
                prev = end;
            });
        });
        let total = 0;
        let weight = 0;
        let peak = 0;
        segments.forEach(s => {
            const w = s.durationMs > 0 ? s.durationMs : 10000;
            total += s.score * w;
            weight += w;
            if (s.score > peak) peak = s.score;
        });
        return { segments: segments,
            mean: weight ? Math.round(total / weight) : 0, peak: peak };
    }

    function getDifficultyPreset(name) {
        if (!name || typeof name !== 'string') return {};
        const raw = name.trim().toLowerCase();
        const canonical = normalizeDifficultyMode(raw) || raw;
        const preset = DIFFICULTY_PRESETS[canonical];
        return preset ? copyDifficultyPartial(preset) : {};
    }

    /**
     * Player-facing mode name → 'easy' | 'normal' | 'hard'.
     * Accepts mid/medium as Normal. Returns null when unrecognized.
     */
    function normalizeDifficultyMode(name) {
        if (name == null || name === '') return null;
        const s = String(name).trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
        if (s === 'easy' || s === 'casual' || s === 'e' || s === 'space cadet' || s === 'spacecadet') {
            return 'easy';
        }
        if (s === 'hard' || s === 'expert' || s === 'h' || s === 'supernova') return 'hard';
        if (s === 'normal' || s === 'mid' || s === 'medium' || s === 'standard' || s === 'n'
            || s === 'hotshot' || s === 'hot shot') {
            return 'normal';
        }
        return null;
    }

    /**
     * Arcade continues granted when the last ship is lost.
     * Hard / unknown modes return 0. Easy and Normal keep a finite stock.
     */
    function getDifficultyContinues(mode) {
        const id = normalizeDifficultyMode(mode) || (mode == null || mode === '' ? 'normal' : null);
        const meta = id && DIFFICULTY_MODE_METADATA[id];
        const n = meta ? Number(meta.continues) : 0;
        if (!Number.isFinite(n) || n <= 0) return 0;
        return Math.min(9, Math.floor(n));
    }

    /**
     * Playtest overlay from a query string (`?diff=easy&enemyHealthScale=0.7`).
     * Unknown keys are ignored. Pass `search` in tests; omit to read window.location.
     * @param {string|URLSearchParams|null} [search]
     */
    function readDifficultyQueryOverlay(search) {
        let query = search;
        if (query == null) {
            try {
                if (typeof window === 'undefined' || !window.location) return {};
                query = window.location.search || '';
            } catch (e) {
                return {};
            }
        }
        let params;
        try {
            if (query && typeof query.get === 'function') {
                params = query;
            } else {
                const raw = String(query || '');
                params = new URLSearchParams(raw.charAt(0) === '?' ? raw : (raw ? '?' + raw : ''));
            }
        } catch (e) {
            return {};
        }
        const presetName = (params.get('diff') || params.get('difficulty') || '');
        const entries = {};
        params.forEach(function (value, key) {
            entries[key] = value;
        });
        return Object.assign({}, getDifficultyPreset(presetName), copyDifficultyPartial(entries));
    }

    /**
     * Multiply a shipped speed or velocity by a tuning scale.
     * Scale 1, missing, or non-positive returns base unchanged.
     */
    function scaleUnit(base, scale) {
        const b = Number(base);
        const s = Number(scale);
        if (!Number.isFinite(b)) return base;
        if (!Number.isFinite(s) || s === 1 || s <= 0) return b;
        return b * s;
    }

    /** Player shot lock or laser recharge. Scale 1 keeps the authored milliseconds. */
    function playerFireDelayMs(baseMs, scale) {
        const b = Number(baseMs);
        const s = Number(scale);
        if (!Number.isFinite(b)) return baseMs;
        if (!Number.isFinite(s) || s === 1 || s <= 0) return b;
        return Math.max(40, Math.round(b * s));
    }

    /**
     * Inclusive bounds for a clumped wave delay. Defaults match the
     * Supernova clump that used to be written inline (0.55 / 1.35).
     */
    function clumpedWaveBounds(minMs, maxMs, minScale, maxScale) {
        const min = Number(minMs);
        const max = Number(maxMs);
        const loScale = Number.isFinite(Number(minScale)) && Number(minScale) > 0 ? Number(minScale) : 0.55;
        const hiScale = Number.isFinite(Number(maxScale)) && Number(maxScale) > 0 ? Number(maxScale) : 1.35;
        const lo = Math.max(480, Math.round((Number.isFinite(min) ? min : 0) * loScale));
        const hi = Math.max(lo + 200, Math.round((Number.isFinite(max) ? max : lo) * hiScale));
        return { min: lo, max: hi };
    }

    /** True when this random-wave roll should spawn a second pattern. */
    function rollsWaveOverlap(randomValue, chance) {
        const roll = Number(randomValue);
        const c = Number(chance);
        if (!Number.isFinite(roll) || !Number.isFinite(c)) return false;
        return roll < c;
    }

    /**
     * Scale integer combat stats so small multipliers actually change 2-HP ships.
     * scale > 1 uses ceil (at least +1); scale < 1 uses floor (at least 1).
     */
    function scaleCountedStat(base, scale) {
        const b = Number(base);
        const s = Number(scale);
        if (!Number.isFinite(b)) return base;
        if (!Number.isFinite(s) || s === 1) return b;
        if (s > 1) return Math.max(Math.round(b), Math.ceil(b * s - 1e-9));
        return Math.max(1, Math.floor(b * s + 1e-9));
    }

    /**
     * Fill in defaults so a new level only needs the fields that matter.
     * @param {object} def
     * @returns {object}
     */
    function defineLevel(def) {
        const startY = Number.isFinite(def.startY) ? def.startY : 300;
        const id = def.id;
        const inferredTier = !Number.isFinite(id) ? 1 : (id <= 1 ? 1 : (id === 2 ? 2 : 3));
        const tier = Number.isFinite(def.tier) ? def.tier : inferredTier;
        const hasFinalEncounter = Boolean(def.bossEncounters && def.bossEncounters.final);
        const authoredDifficulty = Object.assign(
            {},
            def.difficulty && typeof def.difficulty === 'object' ? def.difficulty : {},
            Number.isFinite(def.interceptorChance) ? { interceptorChance: def.interceptorChance } : {},
            Number.isFinite(def.enemyFireChance) ? { enemyFireChance: def.enemyFireChance } : {}
        );
        const difficulty = resolveDifficulty(authoredDifficulty, tier);
        return {
            id: id,
            name: def.name || ('LEVEL ' + id),
            durationMs: Number.isFinite(def.durationMs) ? def.durationMs : DEFAULT_DURATION_MS,
            worldHeight: Number.isFinite(def.worldHeight) ? def.worldHeight : GAME_HEIGHT,
            cameraFollowY: Boolean(def.cameraFollowY),
            startY: startY,
            volleyRig: def.volleyRig || null,
            bossArenaY: Number.isFinite(def.bossArenaY) ? def.bossArenaY : startY,
            powerups: Array.isArray(def.powerups) ? def.powerups : [],
            // null / omitted => all wave patterns; [] => none; non-empty => filter only
            wavePatternKeys: def.wavePatternKeys == null ? null : def.wavePatternKeys.slice(),
            wavePatternSchedule: Array.isArray(def.wavePatternSchedule) ? def.wavePatternSchedule : null,
            backgroundTheme: typeof def.backgroundTheme === 'string' ? def.backgroundTheme : null,
            hasPathWalls: Boolean(def.hasPathWalls),
            pathEvents: Array.isArray(def.pathEvents) ? def.pathEvents : null,
            paths: def.paths || null,
            bossHealth: Number.isFinite(def.bossHealth) ? def.bossHealth : DEFAULT_BOSS_HEALTH,
            // Score / kill awarded when the *defeatable* boss dies (intro escapes = 0).
            bossScore: Number.isFinite(def.bossScore)
                ? def.bossScore
                : (hasFinalEncounter ? 2500 : 1500),
            bossKills: Number.isFinite(def.bossKills) ? def.bossKills : 1,
            introHint: def.introHint || null,
            // 1 = opener, 2 = mid, 3 = late. Feeds TIER_DIFFICULTY when a knob is omitted.
            tier: tier,
            difficulty: difficulty,
            difficultyModes: def.difficultyModes && typeof def.difficultyModes === 'object'
                ? def.difficultyModes
                : null,
            difficultyBeats: Array.isArray(def.difficultyBeats) ? def.difficultyBeats : null,
            interceptorChance: difficulty.interceptorChance,
            enemyFireChance: difficulty.enemyFireChance,
            art: def.art && typeof def.art === 'object' ? Object.assign({}, def.art) : null,
            enemyMotions: def.enemyMotions && typeof def.enemyMotions === 'object'
                ? Object.assign({}, def.enemyMotions) : null,
            music: Object.assign({ waves: 'waves', boss: 'boss', transition: null }, def.music),
            // Classic levels only: start the boss track this many ms before the
            // boss spawns. Segmented levels switch music on segment change.
            bossMusicLeadMs: Number.isFinite(def.bossMusicLeadMs) && def.bossMusicLeadMs > 0
                ? Math.round(def.bossMusicLeadMs) : 0,
            // Multi-segment levels (null = classic waves → boss flow)
            segments: Array.isArray(def.segments) ? def.segments : null,
            scrollMode: def.scrollMode === 'vertical' ? 'vertical' : 'horizontal',
            bossEncounters: def.bossEncounters || null,
            blackHole: def.blackHole || null
        };
    }

    /**
     * Named corridor bands for a tall / canyon level.
     * @param {Record<string, [number, number]>} paths
     */
    function pathHelpers(paths) {
        function band(name) {
            const b = paths[name];
            return b ? [b[0], b[1]] : [200, 400];
        }
        function center(name) {
            const b = band(name);
            return Math.round((b[0] + b[1]) * 0.5);
        }
        function bands() {
            const names = Array.prototype.slice.call(arguments);
            return names.map(band);
        }
        /** Continuous open range from the top of `from` to the bottom of `to`. */
        function shaft(from, to) {
            return [[band(from)[0], band(to)[1]]];
        }
        return { band: band, center: center, bands: bands, shaft: shaft };
    }

    /**
     * Expand authored corridor stretches into discrete wall-slice events.
     * Each stretch: { startMs, durationMs, openBands, stepMs? }
     * @param {Array<object>} stretches
     * @returns {Array<{progressMs:number, openBands:number[][]}>}
     */
    function buildPathEvents(stretches) {
        const events = [];
        (stretches || []).forEach(function (stretch) {
            const stepMs = stretch.stepMs || 700;
            const startMs = stretch.startMs || 0;
            const durationMs = stretch.durationMs || 0;
            const openBands = stretch.openBands || [[120, 480]];
            for (let t = startMs; t < startMs + durationMs; t += stepMs) {
                events.push({
                    progressMs: t,
                    ...(t === startMs && stretch.routeHint ? { routeHint: stretch.routeHint } : {}),
                    openBands: openBands.map(function (band) {
                        return [band[0], band[1]];
                    })
                });
            }
        });
        events.sort(function (a, b) {
            return a.progressMs - b.progressMs;
        });
        return events;
    }

    // -------------------------------------------------------------------------
    // Level 1 — open space (classic horizontal shmup)
    // -------------------------------------------------------------------------
    const openingObstacles = {
        obstacle: 'flightAsteroid', mine: 'flightMine', crystal: 'flightCrystal', debris: 'flightWreck'
    };
    const LEVEL_1 = defineLevel({
        id: 1,
        name: 'OPEN SPACE',
        art: { ...openingObstacles, background: 'openSpaceSky' },
        volleyRig: 'open-space',
        music: { waves: 'levelOneFlight', boss: 'levelOneBoss' },
        bossMusicLeadMs: 5000,
        tier: 1,
        // Feel comes from TIER_DIFFICULTY[1]. Overlay only exceptions:
        // The first wave waits out the entry + hint bar (played 2026-11-07:
        // a 650ms wave converged trackers onto the zero-power ship).
        difficulty: { firstWaveDelayMs: 1500 },
        bossScore: 1500,
        durationMs: 60000,
        worldHeight: GAME_HEIGHT,
        cameraFollowY: false,
        startY: 300,
        bossArenaY: 300,
        // Softer opener — L2/L3 scale boss HP up from DEFAULT.
        bossHealth: Math.round(DEFAULT_BOSS_HEALTH * 0.9),
        // Gentler fire remains, but obstacle waves keep the opener from becoming empty.
        wavePatternKeys: [
            'diagonal',
            'vFormation',
            'chaser',
            'asteroidWall',
            'swarm',
            'minefield',
            'sandwich',
            'skyDive',
            'floorRise',
            'oppositeInterceptors'
        ],
        // Teach schedule (Cadet/Hotshot; Supernova skips schedules): flybys
        // until the first weapon pod is collectible, then obstacles and
        // flanks; trackers join once the ship has a gun. Final step mirrors
        // wavePatternKeys above.
        wavePatternSchedule: [
            { untilMs: 7000, keys: ['vFormation', 'diagonal'] },
            { untilMs: 14000, keys: ['vFormation', 'diagonal', 'swarm', 'skyDive', 'floorRise', 'asteroidWall', 'minefield'] },
            { untilMs: 28000, keys: ['diagonal', 'vFormation', 'chaser', 'asteroidWall', 'swarm', 'minefield', 'sandwich', 'skyDive', 'floorRise', 'oppositeInterceptors'] },
            { untilMs: 34000, keys: ['vFormation', 'diagonal'] },
            { untilMs: 54000, keys: ['diagonal', 'vFormation', 'chaser', 'asteroidWall', 'swarm', 'minefield', 'sandwich', 'skyDive', 'floorRise', 'oppositeInterceptors'] },
            { untilMs: 60000, keys: ['vFormation', 'diagonal'] },
            { keys: ['diagonal', 'vFormation', 'chaser', 'asteroidWall', 'swarm', 'minefield', 'sandwich', 'skyDive', 'floorRise', 'oppositeInterceptors'] }
        ],
        // Open space: learn the shot, cruise, then a short press into the boss.
        // Narrow enough that the canyon and the finale still climb past it.
        difficultyBeats: [
            { id: 'teach', untilMs: 14000,
                easy: { typedFireChance: 0.42, enemyFireChance: 0.14, interceptorChance: 0.05,
                    enemyCadenceScale: 1.48, waveIntervalMinMs: 2300, waveIntervalMaxMs: 3000,
                    enemyShotSpeedScale: 0.74 },
                normal: { typedFireChance: 0.45, enemyFireChance: 0.22, interceptorChance: 0.07,
                    enemyCadenceScale: 1.18, waveIntervalMinMs: 2000, waveIntervalMaxMs: 2700,
                    enemyShotSpeedScale: 0.94 },
                hard: { typedFireChance: 0.88, enemyFireChance: 0.48, interceptorChance: 0.26,
                    enemyCadenceScale: 0.92, waveIntervalMinMs: 1900, waveIntervalMaxMs: 2500,
                    enemyShotSpeedScale: 1.04 } },
            { id: 'cruise', untilMs: 28000 },
            { id: 'recover', untilMs: 34000,
                easy: { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4400, enemyFireChance: 0.1, typedFireChance: 0.25, interceptorChance: 0 },
                normal: { waveIntervalMinMs: 3300, waveIntervalMaxMs: 3900, enemyFireChance: 0.14, typedFireChance: 0.3, interceptorChance: 0 },
                hard: { waveIntervalMinMs: 2600, waveIntervalMaxMs: 3100, enemyCadenceScale: 1.1 } },
            { id: 'rebuild', untilMs: 42000 },
            { id: 'press', untilMs: 54000,
                easy: { typedFireChance: 0.58, enemyFireChance: 0.2, interceptorChance: 0.09,
                    enemyCadenceScale: 1.25, waveIntervalMinMs: 1800, waveIntervalMaxMs: 2400,
                    enemyShotSpeedScale: 0.8 },
                normal: { typedFireChance: 0.68, enemyFireChance: 0.34, interceptorChance: 0.16,
                    enemyCadenceScale: 0.94, waveIntervalMinMs: 1550, waveIntervalMaxMs: 2050,
                    enemyShotSpeedScale: 1.02 },
                hard: { enemyCadenceScale: 0.74, waveIntervalMinMs: 1450, waveIntervalMaxMs: 1950,
                    enemyShotSpeedScale: 1.14 } },
            { id: 'bossApproach', untilMs: 60000,
                easy: { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4400, typedFireChance: 0.25, interceptorChance: 0 },
                normal: { waveIntervalMinMs: 3300, waveIntervalMaxMs: 3900, typedFireChance: 0.3, interceptorChance: 0.04 },
                hard: { waveIntervalMinMs: 2600, waveIntervalMaxMs: 3100, enemyCadenceScale: 1.1 } }
        ],
        hasPathWalls: false,
        powerups: [
            { progressMs: 4000, type: 'weapon', y: 200 },
            { progressMs: 10000, type: 'boost', y: 420 },
            { progressMs: 16000, type: 'weapon', y: 320 },
            { progressMs: 22000, type: 'shield', y: 160 },
            { progressMs: 28000, type: 'repair', y: 440 },
            { progressMs: 34000, type: 'bomb', y: 280 },
            { progressMs: 40000, type: 'boost', y: 180 },
            { progressMs: 46000, type: 'weapon', y: 360 },
            { progressMs: 52000, type: 'shield', y: 240 }
        ]
    });

    // -------------------------------------------------------------------------
    // Level 2 — tall crystal canyon with authored multi-path walls
    // -------------------------------------------------------------------------
    const CANYON_PATHS = {
        top: [70, 400],
        mid: [530, 930],
        bot: [1060, 1430]
    };
    const canyon = pathHelpers(CANYON_PATHS);
    const topMidShaft = canyon.shaft('top', 'mid');
    const midBotShaft = canyon.shaft('mid', 'bot');
    const fullShaft = canyon.shaft('top', 'bot');

    const LEVEL_2 = defineLevel({
        id: 2,
        name: 'THE CANYON',
        art: { ...openingObstacles, background: 'canyonSky', backgroundDim: 0.83 },
        music: { waves: 'canyon', boss: 'canyonBoss' },
        tier: 2,
        // Opener exception (played 2026-11-07): the first wave waits out the
        // entry so interceptors don't meet the ship in the corridor mouth.
        difficulty: { firstWaveDelayMs: 1500 },
        bossScore: 1500,
        durationMs: 90000,
        worldHeight: 1500,
        cameraFollowY: true,
        startY: canyon.center('mid'),
        bossArenaY: canyon.center('mid'),
        bossHealth: Math.round(DEFAULT_BOSS_HEALTH * 1.15),
        introHint: 'FLY UP / DOWN TO REVEAL PATHS',
        // Dense asteroid walls fight the authored corridors; keep maneuver patterns.
        wavePatternKeys: [
            'diagonal',
            'oppositeInterceptors',
            'chaser',
            'vFormation',
            'pincer',
            'swarm',
            'sandwich',
            'skyDive',
            'floorRise',
            'splitterPair',
            'splitterAmbush'
        ],
        // Teach schedule (Cadet/Hotshot; Supernova skips schedules): flybys
        // in the roomy mid intro, then flanks that teach vertical awareness;
        // trackers and splitters join once the corridor starts moving.
        // Final step mirrors wavePatternKeys above.
        // Trackers and splitters wait until the three-lane stretch. The
        // single-lane squeezes (about 20–48s) stay on maneuver patterns.
        wavePatternSchedule: [
            { untilMs: 9000, keys: ['vFormation', 'diagonal'] },
            { untilMs: 18000, keys: ['vFormation', 'diagonal', 'swarm', 'skyDive', 'floorRise'] },
            { untilMs: 29700, keys: ['diagonal', 'vFormation', 'swarm', 'skyDive', 'floorRise'] },
            { untilMs: 33800, keys: ['vFormation', 'diagonal'] },
            { untilMs: 48200, keys: ['diagonal', 'vFormation', 'swarm', 'skyDive', 'floorRise'] },
            { untilMs: 55000, keys: ['vFormation', 'diagonal'] },
            { keys: ['diagonal', 'oppositeInterceptors', 'chaser', 'vFormation', 'pincer', 'swarm', 'sandwich', 'skyDive', 'floorRise', 'splitterPair', 'splitterAmbush'] }
        ],
        // The walls are the puzzle. Fire eases in the squeezes, presses
        // while three lanes are open, then exhales into the boss funnel.
        difficultyBeats: [
            { id: 'teach', untilMs: 18000,
                easy: { typedFireChance: 0.4, enemyFireChance: 0.14, interceptorChance: 0.05,
                    enemyCadenceScale: 1.55, waveIntervalMinMs: 2400, waveIntervalMaxMs: 3200 },
                normal: { typedFireChance: 0.46, enemyFireChance: 0.24, interceptorChance: 0.1,
                    enemyCadenceScale: 1.32, waveIntervalMinMs: 2400, waveIntervalMaxMs: 3100,
                    enemyShotSpeedScale: 0.92 },
                hard: { typedFireChance: 0.85, enemyFireChance: 0.48, interceptorChance: 0.28,
                    enemyCadenceScale: 0.95, waveIntervalMinMs: 2000, waveIntervalMaxMs: 2700 } },
            { id: 'lanes', untilMs: 29700,
                easy: { typedFireChance: 0.5, enemyFireChance: 0.2, interceptorChance: 0.1,
                    enemyCadenceScale: 1.3, waveIntervalMinMs: 2100, waveIntervalMaxMs: 2800 },
                normal: { typedFireChance: 0.58, enemyFireChance: 0.32, interceptorChance: 0.16,
                    enemyCadenceScale: 1.08, waveIntervalMinMs: 1900, waveIntervalMaxMs: 2500 },
                hard: { enemyCadenceScale: 0.82, waveIntervalMinMs: 1600, waveIntervalMaxMs: 2200 } },
            { id: 'midRecovery', untilMs: 33800,
                easy: { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4400, typedFireChance: 0.25, interceptorChance: 0 },
                normal: { waveIntervalMinMs: 3300, waveIntervalMaxMs: 3900, typedFireChance: 0.3, interceptorChance: 0.04 },
                hard: { waveIntervalMinMs: 2500, waveIntervalMaxMs: 3100, enemyCadenceScale: 1.1 } },
            { id: 'lowerLanes', untilMs: 48200,
                easy: { typedFireChance: 0.5, enemyFireChance: 0.2, interceptorChance: 0.1,
                    enemyCadenceScale: 1.3, waveIntervalMinMs: 2100, waveIntervalMaxMs: 2800 },
                normal: { typedFireChance: 0.58, enemyFireChance: 0.32, interceptorChance: 0.16,
                    enemyCadenceScale: 1.08, waveIntervalMinMs: 1900, waveIntervalMaxMs: 2500 },
                hard: { enemyCadenceScale: 0.82, waveIntervalMinMs: 1600, waveIntervalMaxMs: 2200 } },
            { id: 'routeChoice', untilMs: 55000,
                easy: { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4400, typedFireChance: 0.2, interceptorChance: 0 },
                normal: { waveIntervalMinMs: 3300, waveIntervalMaxMs: 3900, typedFireChance: 0.28, interceptorChance: 0.04 },
                hard: { waveIntervalMinMs: 2600, waveIntervalMaxMs: 3200, enemyCadenceScale: 1.1 } },
            { id: 'press', untilMs: 70000,
                easy: { typedFireChance: 0.54, enemyFireChance: 0.24, interceptorChance: 0.12,
                    enemyCadenceScale: 1.16, enemyShotSpeedScale: 0.82,
                    waveIntervalMinMs: 1900, waveIntervalMaxMs: 2500 },
                normal: { typedFireChance: 0.74, enemyFireChance: 0.4, interceptorChance: 0.24,
                    enemyCadenceScale: 0.96, waveIntervalMinMs: 1650, waveIntervalMaxMs: 2150 } },
            { id: 'exhale', untilMs: 90000,
                easy: { typedFireChance: 0.42, enemyFireChance: 0.14, interceptorChance: 0.06,
                    enemyCadenceScale: 1.5, waveIntervalMinMs: 2400, waveIntervalMaxMs: 3200 },
                normal: { typedFireChance: 0.46, enemyFireChance: 0.24, interceptorChance: 0.1,
                    enemyCadenceScale: 1.32, waveIntervalMinMs: 2500, waveIntervalMaxMs: 3200,
                    enemyShotSpeedScale: 0.9 },
                hard: { typedFireChance: 0.85, enemyFireChance: 0.5, interceptorChance: 0.3,
                    enemyCadenceScale: 0.9, waveIntervalMinMs: 1900, waveIntervalMaxMs: 2500 } }
        ],
        hasPathWalls: true,
        paths: CANYON_PATHS,
        powerups: [
            { progressMs: 5000, type: 'weapon', y: canyon.center('mid') },
            { progressMs: 14000, type: 'boost', y: canyon.center('top') },
            { progressMs: 22000, type: 'shield', y: canyon.center('bot') },
            { progressMs: 32000, type: 'repair', y: canyon.center('mid') },
            { progressMs: 42000, type: 'weapon', y: canyon.center('top') },
            { progressMs: 42000, type: 'bomb', y: canyon.center('bot') },
            // Match wall speed so each reward stays inside its chosen branch.
            { progressMs: 55000, type: 'weapon', y: 275, terrainSpeed: true },
            { progressMs: 55000, type: 'shield', y: canyon.center('mid'), terrainSpeed: true },
            { progressMs: 68000, type: 'weapon', y: canyon.center('bot') },
            { progressMs: 78000, type: 'repair', y: canyon.center('mid') }
        ],
        pathEvents: buildPathEvents([
            // 0–12s: roomy mid intro — seeded walls cover the first seconds on-screen.
            // Hold stretches bridge layout changes so corridor density never drops >~750ms.
            { startMs: 0, durationMs: 6000, openBands: canyon.bands('mid'), stepMs: 700 },
            { startMs: 6200, durationMs: 5300, openBands: [[500, 980]], stepMs: 700 },
            // 12–24s: shaft opens upward — fly up and the camera reveals the high road.
            { startMs: 11500, durationMs: 4300, openBands: topMidShaft, stepMs: 680 },
            { startMs: 15800, durationMs: 3700, openBands: canyon.bands('top', 'mid'), stepMs: 680 },
            { startMs: 19500, durationMs: 6500, openBands: canyon.bands('top'), stepMs: 660 },
            // 26–42s: drop back, then open a shaft downward into the deep route.
            { startMs: 26000, durationMs: 3700, openBands: topMidShaft, stepMs: 680 },
            { startMs: 29700, durationMs: 4100, openBands: canyon.bands('mid'), stepMs: 700 },
            { startMs: 33800, durationMs: 4200, openBands: midBotShaft, stepMs: 680 },
            { startMs: 38000, durationMs: 3800, openBands: canyon.bands('mid', 'bot'), stepMs: 680 },
            { startMs: 41800, durationMs: 6400, openBands: canyon.bands('bot'), stepMs: 660 },
            // 48–62s: full multi-path choice — three lanes, camera follows your pick.
            { startMs: 48200, durationMs: 3800, openBands: fullShaft, stepMs: 680,
                routeHint: 'UPPER PASS: WEAPON  /  WIDE MIDDLE: SHIELD' },
            { startMs: 52000, durationMs: 9200, openBands: [[180, 370], CANYON_PATHS.mid, CANYON_PATHS.bot], stepMs: 660 },
            // 62–78s: emphasize routes without ever sealing the player in.
            // Mid stays open as a highway so vertical travel is optional, not mandatory death.
            { startMs: 61200, durationMs: 2600, openBands: fullShaft, stepMs: 680 },
            { startMs: 63800, durationMs: 5200, openBands: canyon.bands('top', 'mid'), stepMs: 660 },
            { startMs: 69000, durationMs: 2600, openBands: fullShaft, stepMs: 680 },
            { startMs: 71600, durationMs: 5200, openBands: canyon.bands('mid', 'bot'), stepMs: 660 },
            { startMs: 76800, durationMs: 3000, openBands: fullShaft, stepMs: 680 },
            // 79–90s: pre-boss funnel back to mid (camera settles for the fight).
            // Extend mid hold through durationMs so walls don't starve into the arena.
            { startMs: 79800, durationMs: 3000, openBands: topMidShaft, stepMs: 700 },
            { startMs: 82800, durationMs: 7200, openBands: canyon.bands('mid'), stepMs: 700 }
        ])
    });

    // -------------------------------------------------------------------------
    // Level 3 — SINGULARITY RUN (shipped PR6)
    // intro boss escape → perspective flip → vertical gauntlet → BH final
    // -------------------------------------------------------------------------
    const LEVEL_3 = defineLevel({
        id: 3,
        name: 'SINGULARITY RUN',
        art: { ...openingObstacles, background: 'singularitySky' },
        music: { waves: 'gauntlet', boss: 'singularity' },
        tier: 3,
        // Fight-wide knobs (boss tempo, i-frames, boost) belong here so they
        // apply in intro + gauntlet + final. Gauntlet-only: topdown.difficulty.
        // Per-mode finale feel: difficultyModes.easy|normal|hard.
        difficultyModes: {
            easy: {
                bossTempoScale: 1.42,
                bossHealthScale: 0.72,
                bossShotSpeedScale: 0.72,
                playerIFramesMs: 1600
            },
            normal: {
                // Intro and final are the same boss. A touch slower than the
                // authored volleys, still quicker than Space Cadet. The
                // gauntlet climax, not this duel, is the campaign's hot minute.
                bossTempoScale: 1.28,
                bossShotSpeedScale: 0.9,
                playerIFramesMs: 1050
            }
        },
        bossScore: 2500,
        bossKills: 1,
        durationMs: 90000,
        worldHeight: GAME_HEIGHT,
        cameraFollowY: false,
        startY: 300,
        bossArenaY: 300,
        hasPathWalls: false,
        introHint: 'BOSS CONTACT IMMINENT',
        bossHealth: Math.round(DEFAULT_BOSS_HEALTH * 1.35),
        wavePatternKeys: null,
        powerups: [],
        bossEncounters: {
            intro: {
                outcome: 'escape',
                health: Math.round(DEFAULT_BOSS_HEALTH * 0.45),
                maxPhase: 1,
                escapeHpRatio: 0.55,
                timeoutMs: 35000,
                entry: 'horizontal',
                arena: 'flat',
                label: 'WARNING: BOSS APPROACHING'
            },
            final: {
                health: Math.round(DEFAULT_BOSS_HEALTH * 1.35),
                maxPhase: 3,
                escapeHpRatio: null,
                timeoutMs: null,
                entry: 'warpCenter',
                arena: 'blackHole',
                label: 'WARNING: FINAL BOSS'
            }
        },
        blackHole: {
            x: 400,
            y: 260,
            pullStrength: 220,
            safeRadius: 110,
            dangerRadius: 48,
            killRadius: 28,
            maxPullRadius: 420,
            dangerTickMs: 450,
            previewPullScale: 0.25,
            previewAnchor: { x: 400, y: 40 },
            // When topdown progress reaches this, start BH preview pull.
            previewAtMs: 60000
        },
        segments: [
            {
                id: 'introBoss',
                kind: 'boss',
                bossEncounter: 'intro',
                scrollMode: 'horizontal',
                combatOrientation: 'right',
                wavePatternKeys: [],
                powerups: [],
                next: 'transition'
            },
            {
                id: 'transition',
                kind: 'transition',
                cinematic: 'perspectiveFlip',
                durationMs: 3500,
                scrollMode: 'horizontal',
                combatOrientation: 'right',
                wavePatternKeys: [],
                powerups: [],
                next: 'topdown'
            },
            {
                id: 'topdown',
                kind: 'waves',
                progressDriven: true,
                durationMs: 90000,
                scrollMode: 'vertical',
                combatOrientation: 'up',
                gamePhase: 'waves',
                wavePatternKeys: [
                    'verticalRegular',
                    'verticalV',
                    'riserColumns',
                    'crossfireStrafe',
                    'mineCurtain',
                    'pincerDive',
                    'orbiterRing',
                    'mixedGauntlet'
                ],
                // Fallback teach-then-pressure. Hotshot uses the normal schedule below.
                wavePatternSchedule: [
                    { untilMs: 20000, keys: ['verticalRegular', 'verticalV'] },
                    { untilMs: 42000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe'] },
                    { untilMs: 68000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe', 'orbiterRing', 'pincerDive'] },
                    { keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe', 'mineCurtain', 'pincerDive', 'orbiterRing', 'mixedGauntlet'] }
                ],
                wavePatternScheduleByMode: {
                    // Same windows as difficultyBeats. The crossfire stretch is
                    // the dodge exam. Mines and the mixed rush never appear.
                    easy: [
                        { untilMs: 22000, keys: ['verticalRegular', 'verticalV'] },
                        { untilMs: 48000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe'] },
                        { untilMs: 72000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe', 'orbiterRing'] },
                        { keys: ['verticalRegular', 'verticalV', 'crossfireStrafe'] }
                    ],
                    // Fire-up teach, then crossfire, then one mine climax, then
                    // a simple lane while the black hole starts to pull.
                    normal: [
                        { untilMs: 22000, keys: ['verticalRegular', 'verticalV'] },
                        { untilMs: 48000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe'] },
                        { untilMs: 72000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe', 'mineCurtain', 'pincerDive', 'orbiterRing', 'mixedGauntlet'] },
                        { keys: ['verticalRegular', 'verticalV', 'crossfireStrafe'] }
                    ],
                    // Kept for ?randomWaves=false. Supernova skips schedules and uses wavePatternKeys.
                    hard: [
                        { untilMs: 8000, keys: ['verticalRegular', 'verticalV', 'riserColumns'] },
                        { untilMs: 28000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe', 'pincerDive'] },
                        { untilMs: 72000, keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe', 'mineCurtain', 'pincerDive', 'orbiterRing', 'mixedGauntlet'] },
                        { keys: ['verticalRegular', 'verticalV', 'riserColumns', 'crossfireStrafe'] }
                    ]
                },
                // Windows match the schedules above. Hotshot's one chaos
                // minute is the mine climax. The pull starts in the exhale.
                difficultyBeats: [
                    { id: 'teach', untilMs: 22000,
                        easy: { typedFireChance: 0.3, enemyFireChance: 0.14, interceptorChance: 0.05,
                            enemyCadenceScale: 1.58, enemyShotSpeedScale: 0.7, enemySpeedScale: 0.82,
                            waveIntervalMinMs: 2800, waveIntervalMaxMs: 3600 },
                        normal: { typedFireChance: 0.42, enemyFireChance: 0.28, interceptorChance: 0.12,
                            enemyCadenceScale: 1.36, enemyShotSpeedScale: 0.86, enemySpeedScale: 0.9,
                            waveIntervalMinMs: 2500, waveIntervalMaxMs: 3200 },
                        hard: { typedFireChance: 0.9, enemyFireChance: 0.5, interceptorChance: 0.32,
                            enemyCadenceScale: 0.86, enemyShotSpeedScale: 1.05,
                            waveIntervalMinMs: 1400, waveIntervalMaxMs: 1900 } },
                    { id: 'crossfire', untilMs: 48000,
                        easy: { typedFireChance: 0.54, enemyFireChance: 0.26, interceptorChance: 0.14,
                            enemyCadenceScale: 1.1, enemyShotSpeedScale: 0.84, enemySpeedScale: 0.88,
                            waveIntervalMinMs: 2000, waveIntervalMaxMs: 2550 },
                        normal: { typedFireChance: 0.58, enemyFireChance: 0.38, interceptorChance: 0.22,
                            enemyCadenceScale: 1.05, enemyShotSpeedScale: 0.96, enemySpeedScale: 0.98,
                            waveIntervalMinMs: 2000, waveIntervalMaxMs: 2600 } },
                    { id: 'climax', untilMs: 72000,
                        easy: { typedFireChance: 0.4, enemyFireChance: 0.2, interceptorChance: 0.1,
                            enemyCadenceScale: 1.32, enemyShotSpeedScale: 0.76, enemySpeedScale: 0.84,
                            waveIntervalMinMs: 2400, waveIntervalMaxMs: 3100 },
                        normal: { typedFireChance: 0.74, enemyFireChance: 0.48, interceptorChance: 0.3,
                            enemyCadenceScale: 0.92, enemyShotSpeedScale: 1.02, enemySpeedScale: 1.02,
                            waveIntervalMinMs: 1650, waveIntervalMaxMs: 2100 } },
                    { id: 'exhale', untilMs: 90000,
                        easy: { typedFireChance: 0.32, enemyFireChance: 0.16, interceptorChance: 0.06,
                            enemyCadenceScale: 1.55, enemyShotSpeedScale: 0.7,
                            waveIntervalMinMs: 2700, waveIntervalMaxMs: 3500 },
                        normal: { typedFireChance: 0.42, enemyFireChance: 0.28, interceptorChance: 0.12,
                            enemyCadenceScale: 1.35, enemyShotSpeedScale: 0.88, enemySpeedScale: 0.9,
                            waveIntervalMinMs: 2500, waveIntervalMaxMs: 3300 },
                        hard: { enemyCadenceScale: 0.84, enemyShotSpeedScale: 1.05,
                            waveIntervalMinMs: 1350, waveIntervalMaxMs: 1850 } }
                ],
                difficultyModes: {
                    easy: {
                        firstWaveDelayMs: 1800,
                        enemyCadenceScale: 1.62,
                        typedFireChance: 0.32,
                        waveIntervalMinMs: 2500,
                        waveIntervalMaxMs: 3300,
                        waveIntervalScale: 1,
                        enemySpeedScale: 0.8,
                        enemyShotSpeedScale: 0.68,
                        blackHolePreviewAtMs: 84000,
                        playerIFramesMs: 1600
                    },
                    normal: {
                        firstWaveDelayMs: 1500,
                        enemyCadenceScale: 1.32,
                        typedFireChance: 0.48,
                        waveIntervalMinMs: 2300,
                        waveIntervalMaxMs: 3000,
                        waveIntervalScale: 1,
                        enemySpeedScale: 0.92,
                        enemyShotSpeedScale: 0.88,
                        blackHolePreviewAtMs: 76000,
                        playerIFramesMs: 1100
                    },
                    hard: {
                        firstWaveDelayMs: 420,
                        enemyCadenceScale: 0.7,
                        typedFireChance: 1,
                        waveIntervalMinMs: 1050,
                        waveIntervalMaxMs: 1450,
                        waveIntervalScale: 1,
                        blackHolePreviewAtMs: 68000
                    }
                },
                powerups: [
                    { progressMs: 2500, type: 'weapon', x: 320 },
                    { progressMs: 8000, type: 'repair', x: 260 },
                    { progressMs: 12000, type: 'shield', x: 480 },
                    { progressMs: 20000, type: 'boost', x: 400 },
                    { progressMs: 32000, type: 'repair', x: 280 },
                    { progressMs: 38000, type: 'weapon', x: 520 },
                    { progressMs: 42000, type: 'bomb', x: 360 },
                    { progressMs: 54000, type: 'shield', x: 440 },
                    { progressMs: 68000, type: 'repair', x: 400 },
                    { progressMs: 78000, type: 'boost', x: 300 },
                    { progressMs: 85000, type: 'bomb', x: 500 }
                ],
                next: 'finalBoss'
            },
            {
                id: 'finalBoss',
                kind: 'boss',
                music: { boss: 'finalBoss' },
                // Final-fight-only: difficulty: { bossTempoScale: 1.2 }
                bossEncounter: 'final',
                scrollMode: 'vertical',
                combatOrientation: 'up',
                wavePatternKeys: [],
                powerups: [],
                next: null
            }
        ]
    });

    // Expansion: each environment has its own teach / pressure / recovery arc.
    // Existing enemy implementations and boss profiles remain shared.
    const EXPANSION_MODES = {
        // Off the scorer's calm floor (cadence 1.65 / boss tempo 1.5) so a
        // Cadet meets armed formations after the opener. Still slower, thinner,
        // and lower-HP than Hotshot.
        easy: { enemyCadenceScale: 1.42, enemyShotSpeedScale: 0.76,
            typedFireChance: 0.46, bossTempoScale: 1.32, bossHealthScale: 0.72 },
        normal: { enemyCadenceScale: 1.3, enemyShotSpeedScale: 0.9,
            typedFireChance: 0.6, bossTempoScale: 1.25 },
        hard: { enemyCadenceScale: 0.9, enemyShotSpeedScale: 1.05,
            bossTempoScale: 0.98 }
    };
    function expansionDrops(vertical, duration) {
        const positions = vertical ? [400, 420, 380, 400, 420] : [300, 320, 280, 300, 320];
        return ['weapon', 'shield', 'repair', 'boost', 'bomb'].map((type, i) =>
            Object.assign({ progressMs: Math.round(duration * [0.1, 0.28, 0.5, 0.68, 0.82][i]), type },
                vertical ? { x: positions[i] } : { y: positions[i] }));
    }
    function expansionWaves(id, durationMs, keys, next, vertical, difficulty = {}) {
        return { id, kind: 'waves', durationMs, progressDriven: true,
            scrollMode: vertical ? 'vertical' : 'horizontal',
            combatOrientation: vertical ? 'up' : 'right',
            wavePatternKeys: keys, powerups: expansionDrops(vertical, durationMs),
            difficulty: Object.assign({ firstWaveDelayMs: 1500,
                waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 }, difficulty), next };
    }
    const ORBITAL_FOUNDRY = defineLevel({
        id: 17, name: 'ORBITAL FOUNDRY', tier: 3,
        introHint: 'READ THE OFFSET GATES • CROSS BETWEEN VOLLEYS',
        art: { background: 'orbitalFoundry', wall: 'foundryWall', boss: 'foundryWarden' },
        music: { waves: 'canyon', boss: 'canyonBoss' },
        durationMs: 72000, bossScore: 2800, bossHealth: 290,
        difficultyModes: EXPANSION_MODES,
        bossEncounters: { final: { behavior: 'foundryWarden', health: 230, maxPhase: 3, entry: 'horizontal',
            arena: 'flat', label: 'WARNING: FOUNDRY WARDEN' } },
        segments: [
            expansionWaves('outerRing', 22000, ['diagonal', 'vFormation', 'chaser', 'skyDive', 'floorRise'], 'smelter', false,
                { interceptorChance: 0.18, enemyFireChance: 0.32 }),
            expansionWaves('smelter', 26000, ['splitterPair', 'pincer', 'oppositeInterceptors', 'skyDive', 'floorRise'], 'cooling', false,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            expansionWaves('cooling', 9000, ['diagonal'], 'coreDefense', false,
                { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4200 }),
            expansionWaves('coreDefense', 15000, ['splitterAmbush', 'sandwich', 'vFormation', 'skyDive', 'floorRise'], 'finalBoss', false),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_5 = defineLevel({
        id: 5, name: 'AURORA PASSAGE', tier: 3, scrollMode: 'vertical',
        introHint: 'FOLLOW THE ICE GAPS • KEEP ROOM TO DODGE',
        art: { background: 'auroraPassage', wall: 'iceSurface', bossVertical: 'auroraSentinel' },
        music: { waves: 'gauntlet', boss: 'singularity' },
        durationMs: 78000, bossScore: 3000, bossHealth: 310,
        difficultyModes: EXPANSION_MODES,
        bossEncounters: { final: { behavior: 'auroraSentinel', health: 196, maxPhase: 3, entry: 'warpCenter',
            arena: 'flat', label: 'WARNING: AURORA SENTINEL' } },
        segments: [
            expansionWaves('iceApproach', 22000, ['verticalRegular', 'verticalV'], 'riftCrossfire', true,
                { typedFireChance: 0.4, enemySpeedScale: 0.9 }),
            expansionWaves('riftCrossfire', 25000, ['riserColumns', 'crossfireStrafe', 'verticalV'], 'eyeOfStorm', true,
                { waveIntervalMinMs: 2800, waveIntervalMaxMs: 3400 }),
            expansionWaves('eyeOfStorm', 10000, ['verticalRegular'], 'auroraCrown', true,
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            expansionWaves('auroraCrown', 21000, ['orbiterRing', 'pincerDive', 'crossfireStrafe'], 'finalBoss', true,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'vertical',
                combatOrientation: 'up', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_6 = defineLevel({
        id: 6, name: 'VOID CATHEDRAL', tier: 3,
        introHint: 'THREAD THE BROKEN ARCHES • DODGE THE SIGIL LANES',
        art: { background: 'voidCathedral', wall: 'cathedralWall', bossVertical: 'voidCantor' },
        music: { waves: 'singularity', boss: 'finalBoss', transition: null },
        durationMs: 85000, bossScore: 3500, bossHealth: 340,
        difficultyModes: EXPANSION_MODES,
        blackHole: { x: 400, y: 230, pullStrength: 175, safeRadius: 120,
            dangerRadius: 44, killRadius: 24, maxPullRadius: 380,
            dangerTickMs: 550, previewPullScale: 0.15, previewAnchor: { x: 400, y: 40 },
            previewAtMs: 60000 },
        bossEncounters: { final: { behavior: 'voidCantor', health: 270, maxPhase: 3, entry: 'warpCenter',
            arena: 'flat', label: 'WARNING: VOID CANTOR' } },
        segments: [
            expansionWaves('narthex', 20000, ['vFormation', 'oppositeInterceptors', 'splitterPair', 'skyDive', 'floorRise'], 'shear', false,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            { id: 'shear', kind: 'transition', cinematic: 'perspectiveFlip', durationMs: 3500,
                scrollMode: 'horizontal', combatOrientation: 'right', powerups: [], next: 'ascendingNave' },
            expansionWaves('ascendingNave', 23000, ['verticalV', 'riserColumns', 'orbiterRing'], 'sanctuary', true,
                { waveIntervalMinMs: 2800, waveIntervalMaxMs: 3400 }),
            expansionWaves('sanctuary', 10000, ['verticalRegular'], 'heartGuard', true,
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            expansionWaves('heartGuard', 28500, ['crossfireStrafe', 'pincerDive', 'orbiterRing', 'mixedGauntlet'], 'finalBoss', true,
                { waveIntervalMinMs: 2900, waveIntervalMaxMs: 3500 }),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'vertical',
                combatOrientation: 'up', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_7 = defineLevel({
        id: 7, name: 'ASHEN GRAVEYARD', tier: 3,
        introHint: 'CHOOSE A WRECK CHANNEL • WATCH THE BATTERIES',
        art: { background: 'ashenGraveyard', wall: 'ashenSurface', boss: 'graveyardLeviathan' },
        music: { waves: 'canyon', boss: 'finalBoss' },
        durationMs: 82000, bossScore: 3800, bossHealth: 360,
        difficultyModes: {
            // Cadet dodge exam: a standard-band peak, still a different job
            // from Hotshot (0.9 cadence, 0.75 typed fire, full enemy HP).
            easy: Object.assign({}, EXPANSION_MODES.easy, {
                enemyCadenceScale: 1.18,
                enemyShotSpeedScale: 0.84,
                typedFireChance: 0.55,
                enemyFireChance: 0.30,
                interceptorChance: 0.18,
                bossTempoScale: 1.08,
                bossShotSpeedScale: 0.9
            }),
            // Hardest expansion level: keeps its pressure identity (cadence
            // and boss tempo slightly hot) but every axis was cranked at once
            // (0.8 fire, 0.72 cadence, 1.15 shots) and that wall is gone.
            normal: { enemyCadenceScale: 0.9, enemyShotSpeedScale: 1.0,
                enemyFireChance: 0.55, typedFireChance: 0.75, interceptorChance: 0.35,
                bossTempoScale: 0.95, bossShotSpeedScale: 1.05 },
            // Nightmare-grade but off the absolute ceiling (was 100/100).
            hard: { enemyCadenceScale: 0.68, enemyShotSpeedScale: 1.3,
                enemyFireChance: 0.85, typedFireChance: 1, interceptorChance: 0.55,
                bossTempoScale: 0.75, bossShotSpeedScale: 1.3 }
        },
        bossEncounters: { final: { behavior: 'graveyardLeviathan', health: 300, maxPhase: 3, entry: 'horizontal',
            arena: 'flat', label: 'WARNING: GRAVEYARD LEVIATHAN' } },
        segments: [
            Object.assign(
                expansionWaves('surfaceApproach', 22000, ['diagonal', 'vFormation', 'skyDive', 'floorRise'], 'hullField', false,
                    { waveIntervalMinMs: 2600, waveIntervalMaxMs: 3200 }),
                // Teach before the exam. Segment modes resolve last, so this
                // puts back the campaign-Cadet bag over L7's hotter level bag.
                { difficultyModes: { easy: {
                    enemyCadenceScale: 1.42, enemyShotSpeedScale: 0.76, typedFireChance: 0.46,
                    enemyFireChance: 0.22, interceptorChance: 0.10
                } } }),
            expansionWaves('hullField', 26000, ['splitterPair', 'pincer', 'chaser', 'skyDive', 'floorRise'], 'ashShelter', false,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            Object.assign(
                expansionWaves('ashShelter', 11000, ['diagonal'], 'reactorTrench', false,
                    { waveIntervalMinMs: 4200, waveIntervalMaxMs: 4600 }),
                // Even the pressure level exhales. Relief lives in segment
                // modes because L7's level modes overwrite plain segment
                // difficulty (modes resolve last).
                { difficultyModes: {
                    easy: { enemyCadenceScale: 1.55, enemyShotSpeedScale: 0.72,
                        typedFireChance: 0.32, enemyFireChance: 0.20, interceptorChance: 0.08 },
                    normal: { typedFireChance: 0.4,
                        enemyFireChance: 0.35, enemyCadenceScale: 1.2 } } }),
            expansionWaves('reactorTrench', 23000, ['sandwich', 'splitterAmbush', 'vFormation', 'skyDive', 'floorRise'], 'finalBoss', false,
                { waveIntervalMinMs: 2600, waveIntervalMaxMs: 3200 }),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_8 = defineLevel({
        id: 8, name: 'PRISM BATTERY', tier: 3,
        introHint: 'TAKE THE LASER • SWITCH GUNS • MELT, THEN WAIT',
        art: { background: 'prismBattery', wall: 'foundryWall', boss: 'prismCaster' },
        enemyMotions: { regular: 'prismLens' },
        music: { waves: 'canyon', boss: 'canyonBoss' },
        durationMs: 74000, bossScore: 3200, bossHealth: 300,
        difficultyModes: EXPANSION_MODES,
        bossEncounters: { final: { behavior: 'prismCaster', health: 240, maxPhase: 3, minPhaseMs: 4000, entry: 'horizontal',
            arena: 'flat', label: 'WARNING: PRISM CASTER' } },
        segments: [
            expansionWaves('outerLens', 22000, ['diagonal', 'vFormation', 'chaser', 'skyDive', 'floorRise'], 'splitterBay', false,
                { interceptorChance: 0.12, enemyFireChance: 0.28 }),
            expansionWaves('splitterBay', 26000, ['splitterPair', 'pincer', 'oppositeInterceptors', 'skyDive', 'floorRise'], 'chargeBay', false,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            expansionWaves('chargeBay', 9000, ['diagonal'], 'casterApproach', false,
                { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4200 }),
            expansionWaves('casterApproach', 17000, ['splitterAmbush', 'sandwich', 'vFormation', 'skyDive', 'floorRise'], 'finalBoss', false),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_9 = defineLevel({
        id: 9, name: 'ABYSSAL RELAY', tier: 3,
        introHint: 'RIDE THE VENT GATES • HIT THE GLOWING CORE',
        art: { background: 'abyssalRelay', scenery: 'abyssalScenery', wall: 'abyssalWall', boss: 'trenchCustodian' },
        music: { waves: 'gauntlet', boss: 'singularity' },
        durationMs: 80000, bossScore: 3600, bossHealth: 340,
        difficultyModes: EXPANSION_MODES,
        bossEncounters: { final: { behavior: 'trenchCustodian', health: 200, maxPhase: 3, entry: 'horizontal',
            arena: 'flat', label: 'WARNING: TRENCH CUSTODIAN' } },
        segments: [
            expansionWaves('trenchApproach', 22000, ['diagonal', 'vFormation', 'chaser', 'skyDive', 'floorRise'], 'cableKelp', false,
                { interceptorChance: 0.15, enemyFireChance: 0.3 }),
            expansionWaves('cableKelp', 26000, ['splitterPair', 'pincer', 'sandwich', 'skyDive', 'floorRise'], 'quietCurrent', false,
                { waveIntervalMinMs: 2600, waveIntervalMaxMs: 3200 }),
            expansionWaves('quietCurrent', 10000, ['diagonal'], 'ventTrench', false,
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            expansionWaves('ventTrench', 22000, ['splitterAmbush', 'oppositeInterceptors', 'vFormation', 'skyDive', 'floorRise'], 'finalBoss', false),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_10 = defineLevel({
        id: 10, name: 'STORM SPIRE', tier: 3, scrollMode: 'vertical',
        introHint: 'CLIMB THE CONDUITS • FIRE THROUGH THE GAPS',
        art: { background: 'stormSpire', scenery: 'stormScenery', wall: 'stormWall', bossVertical: 'tempestCondenser' },
        music: { waves: 'singularity', boss: 'finalBoss' },
        durationMs: 78000, bossScore: 3400, bossHealth: 320,
        difficultyModes: EXPANSION_MODES,
        bossEncounters: { final: { behavior: 'tempestCondenser', health: 160, maxPhase: 3, entry: 'warpCenter',
            arena: 'flat', label: 'WARNING: TEMPEST CONDENSER' } },
        segments: [
            expansionWaves('cloudApproach', 22000, ['verticalRegular', 'verticalV'], 'pylonCrossfire', true,
                { typedFireChance: 0.4, enemySpeedScale: 0.9 }),
            expansionWaves('pylonCrossfire', 25000, ['riserColumns', 'crossfireStrafe', 'verticalV'], 'stormEye', true,
                { waveIntervalMinMs: 2800, waveIntervalMaxMs: 3400 }),
            expansionWaves('stormEye', 10000, ['verticalRegular'], 'condenserCrown', true,
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            expansionWaves('condenserCrown', 21000, ['orbiterRing', 'pincerDive', 'mixedGauntlet'], 'finalBoss', true,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'vertical',
                combatOrientation: 'up', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    const LEVEL_11 = defineLevel({
        id: 11, name: 'GLASS DUNES', tier: 3,
        introHint: 'RIDE THE DUNE SEA • DODGE THE SWEEP LINES',
        art: { background: 'glassDunes', scenery: 'duneScenery', wall: 'duneWall', bossVertical: 'duneHerald' },
        music: { waves: 'canyon', boss: 'canyonBoss', transition: null },
        durationMs: 80500, bossScore: 3500, bossHealth: 330,
        difficultyModes: EXPANSION_MODES,
        bossEncounters: { final: { behavior: 'duneHerald', health: 220, maxPhase: 3, entry: 'warpCenter',
            arena: 'flat', label: 'WARNING: DUNE HERALD' } },
        segments: [
            expansionWaves('duneTraverse', 20000, ['diagonal', 'vFormation', 'splitterPair', 'skyDive', 'floorRise'], 'shearDunes', false,
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            { id: 'shearDunes', kind: 'transition', cinematic: 'perspectiveFlip', durationMs: 3500,
                scrollMode: 'horizontal', combatOrientation: 'right', powerups: [], next: 'glassAscent' },
            expansionWaves('glassAscent', 23000, ['verticalV', 'riserColumns', 'orbiterRing'], 'stillBasin', true,
                { waveIntervalMinMs: 2800, waveIntervalMaxMs: 3400 }),
            expansionWaves('stillBasin', 10000, ['verticalRegular'], 'heraldApproach', true,
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            expansionWaves('heraldApproach', 24000, ['crossfireStrafe', 'pincerDive', 'orbiterRing', 'mixedGauntlet'], 'finalBoss', true,
                { waveIntervalMinMs: 2900, waveIntervalMaxMs: 3500 }),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'vertical',
                combatOrientation: 'up', wavePatternKeys: [], powerups: [], next: null }
        ]
    });

    // Authored flight routes. Each gate is a set of separate solid modules;
    // its opening stays empty in both rendering and physics.
    function terrainEvents(level, segment, phase) {
        const vertical = segment.scrollMode === 'vertical';
        const span = vertical ? 800 : 600;
        const recovery = phase === 2;
        const isFoundry = level === ORBITAL_FOUNDRY;
        const routes = {
            [ORBITAL_FOUNDRY.id]: [[0.60, 0.30, 0.70, 0.36, 0.64], [0.30, 0.70, 0.34, 0.66, 0.30],
                [0.50, 0.55], [0.70, 0.30, 0.64]],
            5: [[0.36, 0.70, 0.30, 0.66, 0.34], [0.70, 0.30, 0.66, 0.34, 0.64],
                [0.52, 0.46], [0.30, 0.68, 0.32, 0.66]],
            6: [[0.62, 0.30, 0.70, 0.36], [0.30, 0.68, 0.32, 0.70, 0.36],
                [0.48, 0.52], [0.70, 0.30, 0.66, 0.34, 0.64]],
            7: [[0.40, 0.70, 0.30, 0.66, 0.34], [0.70, 0.30, 0.64, 0.34, 0.66],
                [0.46, 0.53], [0.30, 0.70, 0.34, 0.66]],
            8: [[0.60, 0.30, 0.70, 0.36, 0.64], [0.30, 0.70, 0.34, 0.66, 0.30],
                [0.50, 0.55], [0.70, 0.30, 0.64]],
            9: [[0.30, 0.62, 0.38, 0.68, 0.32], [0.62, 0.34, 0.70, 0.30, 0.66],
                [0.50, 0.48], [0.36, 0.66, 0.28, 0.72]],
            10: [[0.34, 0.64, 0.30, 0.70, 0.36], [0.66, 0.32, 0.68, 0.36, 0.64],
                [0.48, 0.52], [0.30, 0.68, 0.36, 0.64]],
            11: [[0.30, 0.62, 0.38, 0.68, 0.32], [0.62, 0.34, 0.70, 0.30, 0.66],
                [0.50, 0.48], [0.36, 0.66, 0.30, 0.68]]
        };
        const centers = routes[level.id][phase];
        const gap = recovery ? span * 0.60 : (vertical ? 272 : 224);
        const interval = recovery ? 4000 : 3600;
        const material = { [ORBITAL_FOUNDRY.id]: 'salvageBulkhead', 5: 'riftStone', 6: 'voidMasonry', 7: 'salvageHull',
            8: 'salvageBulkhead', 9: 'abyssalWall', 10: 'stormWall', 11: 'duneWall' }[level.id];
        const names = { [ORBITAL_FOUNDRY.id]: ['OFFSET BULKHEADS', 'FURNACE CROSSING', 'COOLING BAY', 'REACTOR GATES'],
            5: ['ICE SHELVES', 'RIFT SLALOM', 'STORM SHELTER', 'CRYSTAL CROWN'],
            6: ['BROKEN ARCHES', 'ASCENDING BUTTRESSES', 'SANCTUARY', 'CHOIR GATES'],
            7: ['WRECK APPROACH', 'SPLIT HULLS', 'SALVAGE SHELTER', 'BATTERY TRENCH'],
            8: ['PRISM GATES', 'LENS CROSSING', 'CHARGE BAY', 'CASTER TRENCH'],
            9: ['VENT GATES', 'KELP CROSSING', 'QUIET CURRENT', 'CUSTODIAN TRENCH'],
            10: ['CLOUD GATES', 'PILON SLALOM', 'STORM EYE', 'CONDENSER CROWN'],
            11: ['DUNE GATES', 'GLASS ASCENT', 'STILL BASIN', 'HERALD APPROACH'] };
        const events = centers.map((ratio, index) => {
            const center = Math.round(span * ratio);
            const open = [center - gap / 2, center + gap / 2];
            const blocks = [];
            const length = recovery ? 110 : (level.id === 6 ? 170 : 145);
            // Beveled solid tiles give irregular caps without painting over gaps.
            for (const [lo, hi] of [[0, open[0]], [open[1], span]]) {
                const count = Math.max(1, Math.ceil((hi - lo) / 120));
                const breadth = (hi - lo) / count;
                for (let tile = 0; tile < count; tile++) {
                    const cap = hi === open[0] ? tile === count - 1 : tile === 0;
                    const along = recovery ? 0 : (isFoundry || level.id === 8) ? (lo === 0 ? 0 : 65)
                        : level.id === 5 ? ((tile + index) % 3 - 1) * 30
                        : level.id === 6 ? (cap ? -35 : 35) : (lo === 0 ? 45 : -25);
                    blocks.push({ cross: lo + (tile + 0.5) * breadth, breadth,
                        length: cap && !recovery ? length - 25 : length,
                        along, texture: cap && phase > 0
                            ? (isFoundry ? 'salvageEngine' : level.id === 9 ? 'abyssalShard'
                                : level.id === 10 ? 'stormShard' : level.id === 11 ? 'duneTooth' : material)
                            : material,
                        artVariant: 1 + (tile + index) % 3 });
                }
            }
            // A split wreck offers two real passages around a central engine.
            const split = level.id === 7 && !recovery && index % 3 === 2;
            const openBands = split ? [[100, 250], [350, 500]] : [open];
            if (split) {
                blocks.length = 0;
                for (const [lo, hi, texture] of [[0, 100, material], [250, 350, 'salvageEngine'], [500, 600, material]]) {
                    blocks.push({ cross: (lo + hi) / 2, breadth: hi - lo, length: 150, texture });
                }
            }
            return { progressMs: index * interval, blocks, openBands,
                routeCenter: split ? (index % 2 ? 175 : 425) : center,
                cue: index === 0 ? names[level.id][phase] : null,
                // Fire across the route from ahead; first gate teaches geometry.
                escort: !recovery && index > 0 ? { cross: split ? 300 : center,
                    type: vertical || level.id === 8 ? 'regular' : 'interceptor' } : null };
        });
        // Pickups travel beside their gate at the same speed, keeping the authored
        // route reachable instead of drifting into a later wall at another speed.
        segment.powerups = events.map((event, index) => Object.assign({
            progressMs: event.progressMs, type: recovery ? ['repair', 'shield'][index]
                : ['weapon', 'shield', 'repair', 'boost', 'bomb'][index % 5],
            terrainSpeed: true
        }, vertical ? { x: event.routeCenter, y: -110 } : { x: 910, y: event.routeCenter }));
        if (level.id === 7 || level.id === 9) {
            // Follow the same open route, just behind its gate. Supply weapons
            // throughout the pressure sections and during the recovery window.
            for (const event of events.filter((_, index) => recovery || index % 2 === 1)) {
                segment.powerups.push({ progressMs: event.progressMs + 700,
                    type: 'weapon', terrainSpeed: true, x: 910, y: event.routeCenter });
            }
            segment.powerups.sort((a, b) => a.progressMs - b.progressMs);
        }
        if (level.id === 8 && !recovery) {
            segment.powerups.forEach(drop => {
                if (drop.type === 'weapon') drop.type = 'laser';
            });
            for (const event of events.filter((_, index) => index % 2 === 1)) {
                segment.powerups.push({ progressMs: event.progressMs + 700,
                    type: 'laser', terrainSpeed: true, x: 910, y: event.routeCenter });
            }
            segment.powerups.sort((a, b) => a.progressMs - b.progressMs);
        }
        return events;
    }
    [ORBITAL_FOUNDRY, LEVEL_5, LEVEL_6, LEVEL_7, LEVEL_8, LEVEL_9, LEVEL_10, LEVEL_11].forEach(level => {
        level.segments.filter(s => s.kind === 'waves').forEach((segment, phase) => {
            segment.terrainEvents = terrainEvents(level, segment, phase);
            // Authored gate escorts provide pressure; leave space between random waves.
            if (phase !== 2) {
                segment.difficulty.waveIntervalMinMs += 800;
                segment.difficulty.waveIntervalMaxMs += 800;
            }
        });
    });
    const PROMOTED_MODES = {
        easy: { enemyCadenceScale: 1.42, enemyShotSpeedScale: 0.76,
            typedFireChance: 0.46, bossTempoScale: 1.32, bossHealthScale: 0.72 },
        normal: { enemyCadenceScale: 1.3, enemyShotSpeedScale: 0.9,
            typedFireChance: 0.6, bossTempoScale: 1.25 },
        hard: { enemyCadenceScale: 0.9, enemyShotSpeedScale: 1.05,
            bossTempoScale: 0.98 }
    };
    const OBSIDIAN_MODES = {
        easy: { enemyCadenceScale: 1.42, enemyShotSpeedScale: 0.76,
            typedFireChance: 0.46, bossTempoScale: 1.15, bossHealthScale: 0.72,
            playerIFramesMs: 1600 },
        normal: { enemyCadenceScale: 1.3, enemyShotSpeedScale: 0.9,
            typedFireChance: 0.6, bossTempoScale: 1.25, playerIFramesMs: 1300 },
        hard: { enemyCadenceScale: 0.9, enemyShotSpeedScale: 1.05,
            bossTempoScale: 0.98, playerIFramesMs: 1100 }
    };

    function hulkGate(center, span, gap, index, phase, cue, escortType) {
        const open = [center - gap / 2, center + gap / 2];
        const blocks = [];
        const length = 145;
        [[0, open[0]], [open[1], span]].forEach(function (range) {
            const lo = range[0];
            const hi = range[1];
            const count = Math.max(1, Math.ceil((hi - lo) / 120));
            const breadth = (hi - lo) / count;
            for (let tile = 0; tile < count; tile++) {
                const cap = hi === open[0] ? tile === count - 1 : tile === 0;
                blocks.push({
                    cross: lo + (tile + 0.5) * breadth,
                    breadth: breadth,
                    length: cap ? length - 25 : length,
                    along: lo === 0 ? 45 : -25,
                    texture: cap && phase > 0 ? ['hulkRib', 'hulkPod', 'hulkDome'][(tile + index) % 3] : 'hulkWall',
                    artVariant: 1 + (tile + index) % 3
                });
            }
        });
        return {
            progressMs: index * (phase === 2 ? 4000 : 3600),
            blocks: blocks,
            openBands: [open],
            routeCenter: center,
            cue: index === 0 ? cue : null,
            escort: escortType && index > 0 ? { cross: center, type: escortType } : null
        };
    }
    function hulkSegment(id, durationMs, keys, next, centers, cue, phase, escortType, difficulty) {
        const recovery = phase === 2;
        const span = 600;
        const gap = recovery ? 360 : 224;
        const events = centers.map(function (ratio, index) {
            return hulkGate(Math.round(span * ratio), span, gap, index, phase, cue, recovery ? null : escortType);
        });
        const drops = ['weapon', 'shield', 'repair', 'boost', 'bomb'];
        const powerups = events.map(function (event, index) {
            return {
                progressMs: event.progressMs,
                type: recovery ? ['repair', 'shield'][index % 2] : drops[index % drops.length],
                terrainSpeed: true, x: 910, y: event.routeCenter
            };
        });
        events.forEach(function (event, index) {
            if (recovery || index % 2 === 1) {
                powerups.push({ progressMs: event.progressMs + 700,
                    type: 'weapon', terrainSpeed: true, x: 910, y: event.routeCenter });
            }
        });
        powerups.sort(function (a, b) { return a.progressMs - b.progressMs; });
        return {
            id: id, kind: 'waves', durationMs: durationMs, progressDriven: true,
            scrollMode: 'horizontal', combatOrientation: 'right',
            wavePatternKeys: keys, powerups: powerups, terrainEvents: events,
            difficulty: Object.assign({ firstWaveDelayMs: 1500,
                waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 }, difficulty || {}),
            next: next
        };
    }
    const LEVEL_12 = defineLevel({
        id: 12, name: 'VERDANT HULK', tier: 3,
        introHint: 'RIDE THE RIB GATES • DEFANG THE GARDEN ENGINE',
        art: { background: 'verdantHulk', backgroundDim: 0.55, scenery: 'hulkScenery', wall: 'hulkWall', boss: 'gardenEngine' },
        music: { waves: 'gauntlet', boss: 'singularity' },
        durationMs: 70000, bossScore: 3500, bossKills: 1, bossHealth: 240,
        bossEncounters: { final: { behavior: 'gardenEngine', health: 240, maxPhase: 3, entry: 'horizontal',
            arena: 'flat', label: 'WARNING: GARDEN ENGINE' } },
        segments: [
            hulkSegment('sporeTeach', 14000, ['sporeDrift'], 'ribCrossing',
                [0.50, 0.42, 0.58, 0.50], 'SPORE GATES', 0, null,
                { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4200 }),
            hulkSegment('ribCrossing', 24000,
                ['sporeDrift', 'splitterPair', 'pincer', 'skyDive', 'floorRise'], 'quietGrove',
                [0.30, 0.62, 0.38, 0.68, 0.32, 0.55], 'RIB CROSSING', 1, 'sporeLobber'),
            hulkSegment('quietGrove', 10000, ['diagonal'], 'engineApproach',
                [0.50, 0.48, 0.52], 'QUIET GROVE', 2, null,
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            hulkSegment('engineApproach', 22000,
                ['sporeDrift', 'splitterAmbush', 'oppositeInterceptors', 'vFormation', 'skyDive', 'floorRise'],
                'finalBoss', [0.36, 0.66, 0.28, 0.72, 0.40, 0.60],
                'ENGINE APPROACH', 3, 'sporeLobber'),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }
        ]
    });

    function obsidianDrops(duration) {
        const positions = [400, 420, 380, 400, 420];
        return ['weapon', 'shield', 'repair', 'boost', 'bomb'].map(function (type, i) {
            return { progressMs: Math.round(duration * [0.1, 0.28, 0.5, 0.68, 0.82][i]), type: type, x: positions[i] };
        });
    }
    function obsidianWaves(id, durationMs, keys, next, difficulty) {
        return { id: id, kind: 'waves', durationMs: durationMs, progressDriven: true,
            scrollMode: 'vertical', combatOrientation: 'up',
            wavePatternKeys: keys, powerups: obsidianDrops(durationMs),
            difficulty: Object.assign({ firstWaveDelayMs: 1500,
                waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 }, difficulty || {}), next: next };
    }
    function obsidianTerrain(segment, phase) {
        const span = 800;
        const recovery = phase === 2;
        const routes = [
            [0.50, 0.66, 0.30, 0.70, 0.36],
            [0.50, 0.32, 0.64, 0.36, 0.66],
            [0.50, 0.48],
            [0.50, 0.66, 0.30, 0.70]
        ];
        const names = ['GATE THRESHOLD', 'RUNE CROSSING', 'STILL CHASM', 'HIEROPHANT ASCENT'];
        const centers = routes[phase];
        const gap = recovery ? span * 0.60 : 272;
        const interval = recovery ? 4000 : 3600;
        const events = centers.map(function (ratio, index) {
            const center = Math.round(span * ratio);
            const open = [center - gap / 2, center + gap / 2];
            const blocks = [];
            const length = recovery ? 110 : 145;
            [[0, open[0]], [open[1], span]].forEach(function (pair) {
                const lo = pair[0];
                const hi = pair[1];
                const count = Math.max(1, Math.ceil((hi - lo) / 120));
                const breadth = (hi - lo) / count;
                for (let tile = 0; tile < count; tile++) {
                    const cap = hi === open[0] ? tile === count - 1 : tile === 0;
                    blocks.push({ cross: lo + (tile + 0.5) * breadth, breadth: breadth,
                        length: cap && !recovery ? length - 25 : length,
                        along: lo === 0 ? 45 : -25,
                        texture: cap && phase > 0 ? 'gateSlab' : 'obsidianWall',
                        artVariant: 1 + (tile + index) % 3 });
                }
            });
            return { progressMs: index * interval, blocks: blocks, openBands: [open],
                routeCenter: center, cue: index === 0 ? names[phase] : null,
                escort: !recovery && index > 0 ? { cross: center, type: 'regular' } : null };
        });
        segment.powerups = events.map(function (event, index) {
            return { progressMs: event.progressMs,
                type: recovery ? ['repair', 'shield'][index]
                    : ['weapon', 'shield', 'repair', 'boost', 'bomb'][index % 5],
                terrainSpeed: true, x: event.routeCenter, y: -110 };
        });
        if (!recovery) {
            events.forEach(function (event, index) {
                if (index % 2 === 1) {
                    segment.powerups.push({ progressMs: event.progressMs + 700,
                        type: 'weapon', terrainSpeed: true, x: event.routeCenter, y: -110 });
                }
            });
            segment.powerups.sort(function (a, b) { return a.progressMs - b.progressMs; });
        }
        return events;
    }
    const LEVEL_13 = defineLevel({
        id: 13, name: 'OBSIDIAN GATE', tier: 3, scrollMode: 'vertical',
        introHint: 'READ THE RUNE GATES • STRIKE THE OPEN CORE',
        art: { background: 'obsidianGate', scenery: 'obsidianScenery', wall: 'obsidianWall',
            bossVertical: 'obsidianHierophant' },
        music: { waves: 'gauntlet', boss: 'finalBoss' },
        durationMs: 78000, bossScore: 3500, bossHealth: 330,
        difficultyModes: OBSIDIAN_MODES,
        bossEncounters: { final: { behavior: 'obsidianHierophant', health: 200, maxPhase: 3, entry: 'warpCenter',
            arena: 'flat', label: 'WARNING: OBSIDIAN HIEROPHANT' } },
        segments: [
            obsidianWaves('gateThreshold', 22000, ['verticalRegular', 'verticalV', 'lanternDrift'], 'runeCrossing',
                { typedFireChance: 0.4, enemySpeedScale: 0.9, firstWaveDelayMs: 2200 }),
            obsidianWaves('runeCrossing', 25000, ['lanternDrift', 'riserColumns', 'crossfireStrafe', 'pincerDive'], 'stillChasm',
                { waveIntervalMinMs: 2800, waveIntervalMaxMs: 3400 }),
            obsidianWaves('stillChasm', 10000, [], 'hierophantAscent',
                { waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 }),
            obsidianWaves('hierophantAscent', 21000, ['lanternDrift', 'orbiterRing', 'pincerDive', 'mixedGauntlet'], 'finalBoss',
                { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'vertical',
                combatOrientation: 'up', wavePatternKeys: [], powerups: [], next: null }
        ]
    });
    LEVEL_13.segments.filter(function (segment) { return segment.kind === 'waves'; }).forEach(function (segment, phase) {
        segment.terrainEvents = obsidianTerrain(segment, phase);
        if (phase !== 2) {
            segment.difficulty.waveIntervalMinMs += 800;
            segment.difficulty.waveIntervalMaxMs += 800;
        }
    });

    function cinderWaves(id, durationMs, keys, schedule, next, difficulty) {
        return { id: id, kind: 'waves', durationMs: durationMs, progressDriven: true,
            scrollMode: 'horizontal', combatOrientation: 'right',
            wavePatternKeys: keys, wavePatternSchedule: schedule,
            powerups: [], difficulty: Object.assign({ firstWaveDelayMs: 1200,
                waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 }, difficulty), next: next };
    }
    function cinderGates(segment, ratios, opts) {
        opts = opts || {};
        const span = 600;
        const recovery = Boolean(opts.recovery);
        const gap = recovery ? span * 0.60 : 224;
        const interval = recovery ? 4000 : 3600;
        const length = recovery ? 110 : 145;
        const events = ratios.map(function (ratio, index) {
            const center = Math.round(span * ratio);
            const open = [center - gap / 2, center + gap / 2];
            const blocks = [];
            [[0, open[0]], [open[1], span]].forEach(function (range) {
                const lo = range[0];
                const hi = range[1];
                const count = Math.max(1, Math.ceil((hi - lo) / 120));
                const breadth = (hi - lo) / count;
                for (let tile = 0; tile < count; tile++) {
                    const cap = hi === open[0] ? tile === count - 1 : tile === 0;
                    blocks.push({ cross: lo + (tile + 0.5) * breadth, breadth: breadth,
                        length: cap && !recovery ? length - 25 : length,
                        along: lo === 0 ? 0 : 65, texture: 'cinderWall' });
                }
            });
            return { progressMs: index * interval, blocks: blocks, openBands: [open],
                routeCenter: center, cue: index === 0 ? (opts.cue || null) : null,
                escort: !recovery && index > 0 ? { cross: center, type: opts.escort || 'ember' } : null };
        });
        segment.terrainEvents = events;
        const drops = opts.drops || ['weapon', 'shield', 'repair', 'boost', 'bomb'];
        segment.powerups = events.map(function (event, index) {
            return { progressMs: event.progressMs,
                type: recovery ? ['repair', 'shield'][index % 2] : drops[index % drops.length],
                terrainSpeed: true, x: 910, y: event.routeCenter };
        });
        if (!recovery) {
            events.forEach(function (event, index) {
                if (index % 2 !== 1) return;
                segment.powerups.push({ progressMs: event.progressMs + 700,
                    type: 'weapon', terrainSpeed: true, x: 910, y: event.routeCenter });
            });
            segment.powerups.sort(function (a, b) { return a.progressMs - b.progressMs; });
        }
        return segment;
    }
    const cinderOuter = cinderGates(cinderWaves('outerVents', 22000,
        ['emberSurge', 'diagonal', 'vFormation', 'chaser'],
        [{ untilMs: 10000, keys: ['emberSurge'] },
            { keys: ['emberSurge', 'diagonal', 'vFormation', 'chaser'] }],
        'ashfall', { interceptorChance: 0.15, enemyFireChance: 0.35 }),
        [0.60, 0.30, 0.70, 0.36, 0.64], { cue: 'MAGMA-VENT GATES' });
    const cinderAsh = cinderGates(cinderWaves('ashfall', 26000,
        ['emberSurge', 'splitterPair', 'pincer', 'oppositeInterceptors', 'asteroidWall', 'skyDive', 'floorRise'],
        [{ untilMs: 9000, keys: ['emberSurge', 'asteroidWall'] },
            { keys: ['emberSurge', 'splitterPair', 'pincer', 'oppositeInterceptors', 'asteroidWall', 'skyDive', 'floorRise'] }],
        'cooling', { waveIntervalMinMs: 2700, waveIntervalMaxMs: 3300 }),
        [0.30, 0.70, 0.34, 0.66, 0.30, 0.55], { cue: 'ASHFALL CROSSING' });
    const cinderCool = cinderGates(cinderWaves('cooling', 9000, ['diagonal'],
        [{ keys: ['diagonal'] }], 'coreDefense',
        { waveIntervalMinMs: 3800, waveIntervalMaxMs: 4200 }),
        [0.50, 0.55], { cue: 'COOLING BAY', recovery: true });
    const cinderCore = cinderGates(cinderWaves('coreDefense', 15000,
        ['emberSurge', 'splitterAmbush', 'sandwich', 'vFormation', 'skyDive', 'floorRise'],
        [{ keys: ['emberSurge', 'splitterAmbush', 'sandwich', 'vFormation', 'skyDive', 'floorRise'] }],
        'finalBoss', {}),
        [0.70, 0.30, 0.64, 0.36], { cue: 'TYRANT APPROACH' });
    const LEVEL_14 = defineLevel({
        id: 14, name: 'CINDERFALL KEEP', tier: 3,
        introHint: 'READ THE MAGMA GATES • CROSS BETWEEN VOLLEYS',
        art: { background: 'cinderfallKeep', wall: 'cinderWall', boss: 'cinderfallTyrant' },
        music: { waves: 'canyon', boss: 'canyonBoss' },
        durationMs: 72000, bossScore: 2800, bossHealth: 290,
        difficultyModes: PROMOTED_MODES,
        bossEncounters: { final: { behavior: 'cinderfallTyrant', health: 230, maxPhase: 3,
            entry: 'horizontal', arena: 'flat', label: 'WARNING: CINDERFALL TYRANT' } },
        segments: [cinderOuter, cinderAsh, cinderCool, cinderCore,
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }]
    });

    const LEVEL_15 = defineLevel({
        id: 15, name: 'HELIOS GATE', tier: 3, scrollMode: 'vertical',
        introHint: 'ASCEND THE FLARE LANES • BREAK THE MIRRORS',
        art: { background: 'heliosGate', bossVertical: 'heliosGatekeeper' },
        music: { waves: 'gauntlet', boss: 'finalBoss' },
        durationMs: 75000, bossScore: 3400, bossHealth: 320,
        difficultyModes: PROMOTED_MODES,
        bossEncounters: { final: { behavior: 'heliosGatekeeper', health: 240, maxPhase: 3,
            entry: 'warpCenter', arena: 'flat', label: 'WARNING: HELIOS GATEKEEPER' } },
        segments: [
            { id: 'flareApproach', kind: 'waves', durationMs: 22000, progressDriven: true,
                scrollMode: 'vertical', combatOrientation: 'up',
                wavePatternKeys: ['verticalRegular', 'verticalV', 'mirrorFan'],
                wavePatternSchedule: [
                    { untilMs: 6000, keys: ['mirrorFan'] },
                    { untilMs: 14000, keys: ['verticalRegular', 'mirrorFan'] },
                    { keys: ['verticalRegular', 'verticalV', 'mirrorFan'] }
                ],
                powerups: [
                    { progressMs: 2500, type: 'weapon', x: 400 },
                    { progressMs: 9000, type: 'shield', x: 300 },
                    { progressMs: 15000, type: 'weapon', x: 500 },
                    { progressMs: 19000, type: 'boost', x: 400 }
                ],
                difficulty: { firstWaveDelayMs: 1500, waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 },
                next: 'gateCrossfire' },
            { id: 'gateCrossfire', kind: 'waves', durationMs: 24000, progressDriven: true,
                scrollMode: 'vertical', combatOrientation: 'up',
                wavePatternKeys: ['mirrorFan', 'riserColumns', 'crossfireStrafe', 'pincerDive'],
                wavePatternSchedule: [
                    { untilMs: 8000, keys: ['mirrorFan', 'riserColumns'] },
                    { keys: ['mirrorFan', 'riserColumns', 'crossfireStrafe', 'pincerDive'] }
                ],
                powerups: [
                    { progressMs: 3000, type: 'weapon', x: 360 },
                    { progressMs: 10000, type: 'repair', x: 440 },
                    { progressMs: 16000, type: 'shield', x: 320 },
                    { progressMs: 21000, type: 'weapon', x: 480 }
                ],
                difficulty: { firstWaveDelayMs: 1500, waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 },
                next: 'quietAscent' },
            { id: 'quietAscent', kind: 'waves', durationMs: 9000, progressDriven: true,
                scrollMode: 'vertical', combatOrientation: 'up',
                wavePatternKeys: ['verticalRegular'],
                powerups: [
                    { progressMs: 3000, type: 'repair', x: 400 },
                    { progressMs: 6500, type: 'weapon', x: 400 }
                ],
                difficulty: { firstWaveDelayMs: 1500, waveIntervalMinMs: 4000, waveIntervalMaxMs: 4600 },
                next: 'mirrorStorm' },
            { id: 'mirrorStorm', kind: 'waves', durationMs: 20000, progressDriven: true,
                scrollMode: 'vertical', combatOrientation: 'up',
                wavePatternKeys: ['mirrorFan', 'orbiterRing', 'pincerDive', 'mixedGauntlet'],
                powerups: [
                    { progressMs: 2500, type: 'shield', x: 360 },
                    { progressMs: 8000, type: 'weapon', x: 440 },
                    { progressMs: 13000, type: 'boost', x: 320 },
                    { progressMs: 17000, type: 'bomb', x: 400 }
                ],
                difficulty: { firstWaveDelayMs: 1500, waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 },
                next: 'finalBoss' },
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final',
                scrollMode: 'vertical', combatOrientation: 'up',
                wavePatternKeys: [], powerups: [], next: null }
        ]
    });

    const LEVEL_16 = defineLevel({
        id: 16, name: 'CANOPY RUN', tier: 3,
        bossScore: 1500, durationMs: 90000, worldHeight: GAME_HEIGHT,
        cameraFollowY: false, startY: 260, bossArenaY: 260,
        bossHealth: Math.round(DEFAULT_BOSS_HEALTH * 1.2),
        introHint: 'SKIM THE TREETOPS',
        backgroundTheme: 'canopy',
        volleyRig: 'canopy',
        art: { wall: 'wallJungle', boss: 'bossTropical', crystal: 'plantSeed',
            debris: 'plantSeed', obstacle: 'plantTree', mine: 'plantSeed' },
        difficulty: { waveIntervalMinMs: 1600, waveIntervalMaxMs: 2200 },
        wavePatternKeys: ['asteroidWall', 'sandwich', 'minefield', 'swarm', 'chaser'],
        wavePatternSchedule: [
            { untilMs: 22000, keys: ['asteroidWall', 'sandwich', 'minefield'] },
            { keys: ['asteroidWall', 'sandwich', 'minefield', 'swarm', 'chaser'] }
        ],
        hasPathWalls: true,
        paths: { sky: [40, 510] },
        powerups: [
            { progressMs: 4000, type: 'weapon', y: 240 },
            { progressMs: 12000, type: 'boost', y: 180 },
            { progressMs: 20000, type: 'shield', y: 280 },
            { progressMs: 32000, type: 'bomb', y: 220 },
            { progressMs: 44000, type: 'repair', y: 160 },
            { progressMs: 56000, type: 'weapon', y: 300 },
            { progressMs: 70000, type: 'boost', y: 200 },
            { progressMs: 76000, type: 'shield', y: 250 }
        ],
        pathEvents: buildPathEvents([
            { startMs: 0, durationMs: 18000, openBands: [[40, 510]], stepMs: 700 },
            { startMs: 18000, durationMs: 12000, openBands: [[40, 400]], stepMs: 680 },
            { startMs: 30000, durationMs: 12000, openBands: [[40, 510]], stepMs: 700 },
            { startMs: 42000, durationMs: 14000, openBands: [[40, 360]], stepMs: 660 },
            { startMs: 56000, durationMs: 14000, openBands: [[40, 480]], stepMs: 700 },
            { startMs: 70000, durationMs: 20000, openBands: [[40, 420]], stepMs: 700 }
        ])
    });

    function reefGate(center, span, gap, index, phase, cue, escortType) {
        const open = [center - gap / 2, center + gap / 2];
        const blocks = [];
        const length = phase === 2 ? 110 : 145;
        [[0, open[0]], [open[1], span]].forEach(function (range) {
            const lo = range[0];
            const hi = range[1];
            const count = Math.max(1, Math.ceil((hi - lo) / 120));
            const breadth = (hi - lo) / count;
            for (let tile = 0; tile < count; tile++) {
                const cap = hi === open[0] ? tile === count - 1 : tile === 0;
                blocks.push({
                    cross: lo + (tile + 0.5) * breadth,
                    breadth: breadth,
                    length: cap && phase !== 2 ? length - 25 : length,
                    along: lo === 0 ? 45 : -25,
                    texture: cap ? 'reefArch'
                        : ((tile + index) % 2 ? 'reefPylon' : 'reefWall'),
                    artVariant: 1 + (tile + index) % 3,
                    litEdge: cap ? (lo === 0 ? 'bottom' : 'top') : null
                });
            }
        });
        return {
            progressMs: index * (phase === 2 ? 4000 : 3600),
            blocks: blocks,
            openBands: [open],
            routeCenter: center,
            cue: index === 0 ? cue : null,
            escort: escortType && index > 0 && (phase === 3 || index % 2 === 1)
                ? { cross: center, type: escortType } : null
        };
    }
    function reefSegment(id, durationMs, keys, next, centers, cue, phase, escortType, drops, difficulty) {
        const recovery = phase === 2;
        const span = 600;
        const gap = [250, 234, 370, 224][phase];
        const events = centers.map(function (ratio, index) {
            return reefGate(Math.round(span * ratio), span, gap, index, phase, cue, recovery ? null : escortType);
        });
        const cycle = recovery ? ['repair', 'shield'] : (drops || ['weapon', 'shield', 'repair', 'boost', 'bomb']);
        const powerups = events.map(function (event, index) {
            return {
                progressMs: event.progressMs,
                type: cycle[index % cycle.length],
                terrainSpeed: true, x: 910, y: event.routeCenter
            };
        });
        events.forEach(function (event, index) {
            // Recovery keeps its repair/shield gate drops and still feeds the
            // Supernova weapon clock (14s expiry) so the rank survives to the
            // finale; pressure segments bonus only odd gates.
            if (recovery || index % 2 === 1) {
                powerups.push({ progressMs: event.progressMs + 700,
                    type: 'weapon', terrainSpeed: true, x: 910, y: event.routeCenter });
            }
        });
        powerups.sort(function (a, b) { return a.progressMs - b.progressMs; });
        return {
            id: id, kind: 'waves', durationMs: durationMs, progressDriven: true,
            scrollMode: 'horizontal', combatOrientation: 'right',
            wavePatternKeys: keys, powerups: powerups, terrainEvents: events,
            difficulty: Object.assign({ firstWaveDelayMs: 1500,
                waveIntervalMinMs: 2400, waveIntervalMaxMs: 3000 }, difficulty || {}),
            next: next
        };
    }
    const NEON_REEF = defineLevel({
        id: 4, name: 'NEON REEF', tier: 3,
        introHint: 'FOLLOW THE LIT GATES • OUTTURN HOMING SHOTS',
        art: { background: 'neonReef', backgroundDim: 0.48, scenery: 'reefScenery', wall: 'reefWall', boss: 'neonChoir' },
        music: { waves: 'gauntlet', boss: 'finalBoss' },
        durationMs: 70000, bossScore: 3600, bossKills: 1, bossHealth: 210,
        difficultyModes: PROMOTED_MODES,
        bossEncounters: { final: { behavior: 'neonChoir', health: 210, maxPhase: 3, minPhaseMs: 4300, entry: 'horizontal',
            arena: 'flat', label: 'WARNING: NEON CHOIR' } },
        segments: [
            reefSegment('reefTeach', 14000, ['reefSurge'], 'pylonWeave',
                [0.50, 0.42, 0.28, 0.50], 'REEF GATES', 0, null,
                ['weapon', 'torrent', 'shield', 'boost'],
                { waveIntervalMinMs: 4300, waveIntervalMaxMs: 4800 }),
            reefSegment('pylonWeave', 24000,
                ['reefSurge', 'tideWeave', 'splitterPair', 'pincer', 'skyDive', 'floorRise'], 'quietLagoon',
                [0.30, 0.62, 0.38, 0.68, 0.32, 0.55], 'PYLON WEAVE', 1, 'reefSkimmer',
                ['weapon', 'phase', 'repair', 'torrent', 'shield', 'bomb']),
            reefSegment('quietLagoon', 10000, ['diagonal'], 'tideSurge',
                [0.50, 0.52], 'QUIET LAGOON', 2, null, null,
                { firstWaveDelayMs: 2800, waveIntervalMinMs: 5200, waveIntervalMaxMs: 5900 }),
            reefSegment('tideSurge', 22000,
                ['reefSurge', 'tideWeave', 'splitterAmbush', 'oppositeInterceptors', 'vFormation', 'skyDive', 'floorRise'],
                'finalBoss', [0.36, 0.66, 0.28, 0.72, 0.40, 0.60],
                'TIDE SURGE', 3, 'reefSkimmer',
                ['weapon', 'torrent', 'phase', 'repair', 'boost', 'bomb']),
            { id: 'finalBoss', kind: 'boss', bossEncounter: 'final', scrollMode: 'horizontal',
                combatOrientation: 'right', wavePatternKeys: [], powerups: [], next: null }
        ]
    });

    const LEVEL_DEFS_SHIPPED = [LEVEL_1, LEVEL_2, LEVEL_3, NEON_REEF, LEVEL_5, LEVEL_6, LEVEL_7, LEVEL_8, LEVEL_9, LEVEL_10, LEVEL_11, LEVEL_12, LEVEL_13, LEVEL_14, LEVEL_15, LEVEL_16, ORBITAL_FOUNDRY];
    LEVEL_DEFS_SHIPPED.slice(4).forEach(level => { level.bonus = true; });

    /**
     * Patch LEVEL_3 in place for tools/tests. Merges with the shipped def via
     * defineLevel so partial overrides cannot wipe required fields.
     * LEVEL_3 is always in the campaign catalog; this does not gate shipping.
     * @param {object|null} def
     */
    function setLevel3Def(def) {
        if (!def || typeof def !== 'object') return;
        // Snapshot current shipped fields, then re-normalize through defineLevel.
        const merged = Object.assign({}, LEVEL_3, def, { id: 3 });
        const normalized = defineLevel(merged);
        // Preserve any non-defineLevel keys tools may attach (e.g. debug tags).
        Object.keys(def).forEach(function (k) {
            if (!Object.prototype.hasOwnProperty.call(normalized, k)) {
                normalized[k] = def[k];
            }
        });
        Object.keys(LEVEL_3).forEach(function (k) {
            if (!Object.prototype.hasOwnProperty.call(normalized, k)) {
                delete LEVEL_3[k];
            }
        });
        Object.assign(LEVEL_3, normalized);
    }

    /**
     * True when URL forces level 3 entry (?level=3 or legacy ?level3=1).
     * Catalog always includes L3; this only affects start-level helpers/tools.
     */
    function wantsDebugLevel3() {
        try {
            if (typeof window === 'undefined' || !window.location) return false;
            const q = new URLSearchParams(window.location.search || '');
            return q.get('level3') === '1' || q.get('level') === '3';
        } catch (e) {
            return false;
        }
    }

    /**
     * True when URL requests validation-mode entry (?validation=1).
     * The level id still comes from ?level=<id> (90+).
     */
    function wantsValidationMode() {
        try {
            if (typeof window === 'undefined' || !window.location) return false;
            const q = new URLSearchParams(window.location.search || '');
            return q.get('validation') === '1';
        } catch (e) {
            return false;
        }
    }

    function getEffectiveLevelDefs() {
        // L3 is permanently in LEVEL_DEFS_SHIPPED (PR6+).
        // Validation defs stay out: campaign math never sees experiments.
        return LEVEL_DEFS_SHIPPED;
    }

    function getTotalLevels() {
        return getEffectiveLevelDefs().length;
    }

    /**
     * Branch-local validation levels (levels.validation.js), or [] on main.
     * Read lazily: this file loads before levels.validation.js.
     */
    function getValidationLevelDefs() {
        const defs = root.LEVEL_DEFS_VALIDATION;
        return Array.isArray(defs) ? defs : [];
    }

    function getValidationLevelDef(levelId) {
        const id = Math.floor(Number(levelId));
        if (!Number.isFinite(id)) return null;
        const defs = getValidationLevelDefs();
        for (let i = 0; i < defs.length; i++) {
            if (defs[i] && defs[i].id === id) return defs[i];
        }
        return null;
    }

    function getLevelDef(levelId) {
        // Exact validation-id match first (ids >= 90 never collide with the
        // positional 1..N catalog); otherwise positional as before.
        const validation = getValidationLevelDef(levelId);
        if (validation) return validation;
        const defs = getEffectiveLevelDefs();
        const index = (levelId || 1) - 1;
        return defs[index] || defs[0];
    }

    function getLevelWorldHeight(levelId) {
        return getLevelDef(levelId).worldHeight || GAME_HEIGHT;
    }

    /**
     * Center Y of a named path on a level that defines `paths`.
     * Falls back to startY / 300 when the name is missing.
     */
    function getLevelPathCenter(levelId, pathName) {
        const def = getLevelDef(levelId);
        if (def.paths && def.paths[pathName]) {
            const band = def.paths[pathName];
            return Math.round((band[0] + band[1]) * 0.5);
        }
        return Number.isFinite(def.startY) ? def.startY : 300;
    }

    function getLevelDifficulty(levelId) {
        const def = getLevelDef(levelId);
        if (def && def.difficulty) return def.difficulty;
        return resolveDifficulty({}, def && Number.isFinite(def.tier) ? def.tier : 3);
    }

    function getLevelBossScore(levelId) {
        return Flow.totals(getLevelDef(levelId)).score;
    }

    function getLevelBossKills(levelId) {
        return Flow.totals(getLevelDef(levelId)).kills;
    }

    function getCampaignBossScore() {
        return getEffectiveLevelDefs().filter(def => !def.bonus).reduce(function (sum, def) {
            return sum + Flow.totals(def).score;
        }, 0);
    }

    function getCampaignBossKills() {
        return getEffectiveLevelDefs().filter(def => !def.bonus).reduce(function (sum, def) {
            return sum + Flow.totals(def).kills;
        }, 0);
    }

    // Compatibility: LEVEL_DEFS is the shipped list; live campaign uses getters.
    const LEVEL_DEFS = LEVEL_DEFS_SHIPPED;
    const TOTAL_LEVELS = LEVEL_DEFS_SHIPPED.length;

    const api = {
        GAME_HEIGHT: GAME_HEIGHT,
        DEFAULT_DURATION_MS: DEFAULT_DURATION_MS,
        DEFAULT_BOSS_HEALTH: DEFAULT_BOSS_HEALTH,
        LEVEL_DEFS: LEVEL_DEFS,
        LEVEL_DEFS_SHIPPED: LEVEL_DEFS_SHIPPED,
        TOTAL_LEVELS: TOTAL_LEVELS,
        defineLevel: defineLevel,
        resolveDifficulty: resolveDifficulty,
        resolveSegmentBag: resolveSegmentBag,
        applyProgressBeat: applyProgressBeat,
        scoreWavesBag: scoreWavesBag,
        scoreBossSegment: scoreBossSegment,
        scoreLevelCurve: scoreLevelCurve,
        pressureRole: pressureRole,
        overlayDifficulty: overlayDifficulty,
        copyDifficultyPartial: copyDifficultyPartial,
        readDifficultyQueryOverlay: readDifficultyQueryOverlay,
        getDifficultyPreset: getDifficultyPreset,
        normalizeDifficultyMode: normalizeDifficultyMode,
        getDifficultyContinues: getDifficultyContinues,
        scaleCountedStat: scaleCountedStat,
        scaleUnit: scaleUnit,
        playerFireDelayMs: playerFireDelayMs,
        clumpedWaveBounds: clumpedWaveBounds,
        rollsWaveOverlap: rollsWaveOverlap,
        DIFFICULTY_DEFAULTS: DIFFICULTY_DEFAULTS,
        TIER_DIFFICULTY: TIER_DIFFICULTY,
        DIFFICULTY_PRESETS: DIFFICULTY_PRESETS,
        DIFFICULTY_MODE_METADATA: DIFFICULTY_MODE_METADATA,
        pathHelpers: pathHelpers,
        buildPathEvents: buildPathEvents,
        getLevelDef: getLevelDef,
        getLevelWorldHeight: getLevelWorldHeight,
        getLevelPathCenter: getLevelPathCenter,
        getLevelDifficulty: getLevelDifficulty,
        getLevelBossScore: getLevelBossScore,
        getLevelBossKills: getLevelBossKills,
        getCampaignBossScore: getCampaignBossScore,
        getCampaignBossKills: getCampaignBossKills,
        getEffectiveLevelDefs: getEffectiveLevelDefs,
        getTotalLevels: getTotalLevels,
        getValidationLevelDefs: getValidationLevelDefs,
        getValidationLevelDef: getValidationLevelDef,
        wantsValidationMode: wantsValidationMode,
        wantsDebugLevel3: wantsDebugLevel3,
        setLevel3Def: setLevel3Def,
        getLevel3Def: function () { return LEVEL_3; }
    };

    root.NovaWingLevels = api;

    // Convenience globals used by game.js (same names as the old inlined API).
    root.LEVEL_DEFS = LEVEL_DEFS;
    root.LEVEL_DEFS_SHIPPED = LEVEL_DEFS_SHIPPED;
    // Deprecated frozen length — game logic must use getTotalLevels().
    root.TOTAL_LEVELS = TOTAL_LEVELS;
    root.getLevelDef = getLevelDef;
    root.getLevelWorldHeight = getLevelWorldHeight;
    root.getLevelPathCenter = getLevelPathCenter;
    root.getLevelDifficulty = getLevelDifficulty;
    root.resolveDifficulty = resolveDifficulty;
    root.resolveSegmentBag = resolveSegmentBag;
    root.applyProgressBeat = applyProgressBeat;
    root.scoreWavesBag = scoreWavesBag;
    root.scoreBossSegment = scoreBossSegment;
    root.scoreLevelCurve = scoreLevelCurve;
    root.pressureRole = pressureRole;
    root.overlayDifficulty = overlayDifficulty;
    root.copyDifficultyPartial = copyDifficultyPartial;
    root.readDifficultyQueryOverlay = readDifficultyQueryOverlay;
    root.getDifficultyPreset = getDifficultyPreset;
    root.normalizeDifficultyMode = normalizeDifficultyMode;
    root.getDifficultyContinues = getDifficultyContinues;
    root.scaleCountedStat = scaleCountedStat;
    root.scaleUnit = scaleUnit;
    root.playerFireDelayMs = playerFireDelayMs;
    root.clumpedWaveBounds = clumpedWaveBounds;
    root.rollsWaveOverlap = rollsWaveOverlap;
    root.DIFFICULTY_MODE_METADATA = DIFFICULTY_MODE_METADATA;
    root.getLevelBossScore = getLevelBossScore;
    root.getCampaignBossScore = getCampaignBossScore;
    root.getCampaignBossKills = getCampaignBossKills;
    root.getEffectiveLevelDefs = getEffectiveLevelDefs;
    root.getTotalLevels = getTotalLevels;
    root.getValidationLevelDefs = getValidationLevelDefs;
    root.getValidationLevelDef = getValidationLevelDef;
    root.wantsValidationMode = wantsValidationMode;
    root.wantsDebugLevel3 = wantsDebugLevel3;
    root.setLevel3Def = setLevel3Def;
    root.LEVEL_DURATION_MS = DEFAULT_DURATION_MS;

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
