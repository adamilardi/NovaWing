// NovaWing - Using Neo Geo style sprites from Grok Imagine

const config = {
    type: Phaser.AUTO,
    width: 800,
    height: 600,
    parent: 'game-container',
    backgroundColor: '#04060f',
    // Snap sprite placement to whole pixels.
    roundPixels: true,
    scale: {
        mode: Phaser.Scale.FIT,
        // CSS flex on #game-container handles centering. Phaser autoCenter
        // adds margins that fight flex and shove the canvas off-center.
        autoCenter: Phaser.Scale.NO_CENTER
        // FIT uses the available window, including desktop upscaling, while
        // retaining the 800x600 world and its 4:3 aspect ratio.
    },
    input: {
        activePointers: 3,
        gamepad: true
    },
    plugins: { scene: window.spine ? [
        { key: 'spine.SpinePlugin', plugin: window.spine.SpinePlugin, mapping: 'spine' }
    ] : [] },
    physics: {
        default: 'arcade',
        arcade: {
            debug: false
        }
    },
    scene: {
        preload: preload,
        create: create,
        update: update
    }
};

const game = new Phaser.Game(config);

// Mirror of the package.json version (the browser bundle cannot require it);
// tests/version-truth.test.cjs fails the suite on drift.
const GAME_VERSION = '1.3.0';
// Level catalog lives in levels.js (loaded before this file). Campaign length is
// live via getTotalLevels() — do not freeze TOTAL_LEVELS for victory/clamps.
const LEVEL_DURATION_MS = (typeof window !== 'undefined' && window.NovaWingLevels
    ? window.NovaWingLevels.DEFAULT_DURATION_MS
    : 60000);
// Deprecated snapshot of shipped length only; use totalLevels() for logic.
const TOTAL_LEVELS = (typeof window !== 'undefined' && window.TOTAL_LEVELS) || 1;

function totalLevels() {
    if (typeof getTotalLevels === 'function') return getTotalLevels();
    if (typeof window !== 'undefined' && typeof window.getTotalLevels === 'function') {
        return window.getTotalLevels();
    }
    return typeof TOTAL_LEVELS === 'number' ? TOTAL_LEVELS : 1;
}
// Seeded gameplay RNG (?seed=123 for repro; waves/spawns only, FX stays cosmetic).
// Canonical implementation lives in src/gameplay-rng.js; these wrappers delegate
// when loaded, else fall back to the inline mulberry32 below.
let gameplaySeed = 0;
let gameplayRngState = 0;
function resolveGameplaySeed() {
    if (typeof window !== 'undefined' && window.NovaWingRng) {
        return window.NovaWingRng.resolveSeed(window.location.search || '');
    }
    try {
        const params = new URLSearchParams(window.location.search || '');
        const raw = Number(params.get('seed'));
        if (Number.isFinite(raw)) return raw >>> 0;
    } catch (error) { /* default below */ }
    return (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
}
function resetGameplayRng(seed) {
    if (typeof window !== 'undefined' && window.NovaWingRng) {
        window.NovaWingRng.reset(seed);
        gameplaySeed = seed >>> 0;
        gameplayRngState = seed >>> 0 || 0x9e3779b9;
        return;
    }
    gameplaySeed = seed >>> 0;
    gameplayRngState = gameplaySeed || 0x9e3779b9;
}
function gameplayRandom() {
    if (typeof window !== 'undefined' && window.NovaWingRng && window.NovaWingRng.getSeed() === gameplaySeed) {
        return window.NovaWingRng.random();
    }
    gameplayRngState |= 0; gameplayRngState = (gameplayRngState + 0x6D2B79F5) | 0;
    let t = Math.imul(gameplayRngState ^ (gameplayRngState >>> 15), 1 | gameplayRngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const WALL_SLICE_WIDTH = 96;
const WALL_SCROLL_SPEED = -128;
const WALL_MIN_BLOCK_HEIGHT = 18;
const WALL_TEXTURE_FALLBACK_SIZE = 40;
// Pre-place corridor slices so canyon levels open as a tunnel from frame one.
// ~92px step. Slices are wider than this so jagged edges overlap (no sky gaps).
const WALL_SEED_XS = [140, 232, 324, 416, 508, 600, 692, 784, 876];
let canyonSliceSerial = 1;
// How far ahead (by level progress) to flash dead-end warnings before a route seals.
const PATH_WARNING_LEAD_MS = 3800;
const PATH_WARNING_MIN_CLOSE_HEIGHT = 70;
// Camera soft-follow on tall levels (deadzone keeps micro-dodges from panning).
const CAMERA_DEADZONE_Y = 78;
const CAMERA_LOOKAHEAD_Y = 0.11;
const CAMERA_FOLLOW_RATE = 0.011;
const ENEMY_FIRE_CHANCE = 0.42;
// L1 regulars fire less often; L2/L3 use the base chance (and interceptors).
const ENEMY_FIRE_CHANCE_L1 = 0.28;
const REGULAR_ENEMY_SPEED = -155;
const INTERCEPTOR_ENEMY_SPEED = -245;
const INTERCEPTOR_TRACK_SPEED = 175;
const INTERCEPTOR_TRACK_RESPONSE = 2.35;
// Flank-entry divers/risers steer their nose toward the player at this rate.
const ENEMY_FACE_TURN_DEG_PER_SEC = 300;
const REGULAR_ENEMY_HEALTH = 2;
const INTERCEPTOR_ENEMY_HEALTH = 3;
// Default type mix when a wave doesn't specify: fewer trackers early.
const INTERCEPTOR_SPAWN_CHANCE_L1 = 0.12;
const INTERCEPTOR_SPAWN_CHANCE_L2 = 0.26;
const INTERCEPTOR_SPAWN_CHANCE_DEFAULT = 0.3;
const SPLITTER_PARENT_HEALTH = 11;
const SPLITTER_DRONE_HEALTH = 1;
const SPLITTER_PARENT_SPEED = -118;
const SPLITTER_DRONE_SPEED = -245;
const SPLITTER_PARENT_SCORE = 200;
const SPLITTER_DRONE_SCORE = 75;
const SPLITTER_MISSILE_SPEED = -360;
const SPLITTER_MISSILE_COOLDOWN_MIN = 1600;
const SPLITTER_MISSILE_COOLDOWN_MAX = 2400;
const REGULAR_KILL_SCORE = 150;
const ENEMY_SHOT_SPEED = -430;
const INTERCEPTOR_SHOT_SPEED = -545;
const BOSS_MISSILE_SPEED = -380;
const MAX_WEAPON_LEVEL = 3;
const LASER_MELT_MS = 3000;
const LASER_RECHARGE_MS = 3000;
const TOP_TIER_WEAPONS = ['spread', 'laser', 'torrent'];
const TORRENT_COOLDOWN_MS = 185;
const PHASE_CLOAK_MS = 5000;
const BOSS_MAX_HEALTH = 240;
const BOSS_PHASE_2_HEALTH_RATIO = 0.67;
const BOSS_PHASE_3_HEALTH_RATIO = 0.34;
const BOSS_VOLLEY_DELAYS = {
    1: { min: 1150, max: 1750 },
    2: { min: 950, max: 1450 },
    3: { min: 680, max: 1050 }
};
const BOSS_PHASE_MISSILE_SPEED = {
    1: -380,
    2: -410,
    3: -450
};
const BOSS_DRONE_DELAYS = {
    2: { min: 3800, max: 5200 },
    3: { min: 2600, max: 3600 }
};
const BOSS_LASER_WARNING_MS = 760;
const BOSS_LASER_ACTIVE_MS = 540;
const BOSS_LASER_DELAY_MIN_MS = 4200;
const BOSS_LASER_DELAY_MAX_MS = 5600;
const PLAYER_DAMAGE_COOLDOWN_MS = 900;
// Slightly longer i-frames for automated play-test pilots only.
const PLAYTEST_BOT_DAMAGE_COOLDOWN_MS = 1200;
const FIRST_WAVE_DELAY_MS = 650;
const WAVE_INTERVAL_MIN_MS = 1650;
const WAVE_INTERVAL_MAX_MS = 2300;
const WAVE_LANES = [105, 185, 265, 345, 425, 505];
const BASE_PLAYER_SPEED = 280;
const BOOST_PLAYER_SPEED = 470;
const BOOST_MAX = 100;
const BOOST_DRAIN_PER_SECOND = 34;
const BOOST_REFILL_ON_KILL = 16;
const BOOST_REENGAGE_THRESHOLD = 35;
const BOOST_RAMP_UP_PER_SECOND = 7;
const BOOST_FADE_OUT_PER_SECOND = 3.2;
const BOOST_LEVEL_PROGRESS_MULTIPLIER = 1.55;
const BOOST_WORLD_SPEED_MULTIPLIER = 1.7;
const LOCAL_LEADERBOARD_KEY = 'novawing-fastest-runs';
const PLAYER_NAME_KEY = 'novawing-player-name';
const PERSONAL_BEST_KEY = 'novawing-score-personal-bests';
const AUDIO_MUTE_KEY = 'novawing-muted';
const AUDIO_STYLE_KEY = 'novawing-sfx-style';
const DIFFICULTY_MODE_KEY = 'novawing-difficulty';
const TUTORIAL_SEEN_KEY = 'novawing-tutorial-seen';
const DIFFICULTY_MODES = ['easy', 'normal', 'hard'];
const LEADERBOARD_API_URL = '/api/leaderboard';
const LEVEL_VOTES_API_URL = '/api/level-votes';
const RUN_API_URL = '/api/run';
const LEADERBOARD_LIMIT = 10;
const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
// Bottom edge of the fixed HUD panels. Co-op draws taller side panels (90);
// solo runs a compact three-row layout (62) so the ship can reach the glass.
// Ships clamp below scrollY + the active strip + half their sprite so art
// never hides behind a panel in any flight frame.
const HUD_PANEL_BOTTOM = 90;
const HUD_PANEL_BOTTOM_SOLO = 62;
// Base touch layout (game coords 800×600). getTouchLayout() may enlarge for phones/tablets.
const TOUCH_JOYSTICK = {
    x: 118,
    y: 498,
    radius: 64,
    knobRadius: 28,
    deadzone: 14
};
const TOUCH_FIRE_BTN = { x: 708, y: 508, radius: 52 };
const TOUCH_BOOST_BTN = { x: 598, y: 508, radius: 42 };
// Mobile/tablet: auto-fire so thumbs can focus on stick + boost (Fire / Android / A11).
let mobileAutoFire = false;
let mobileAutoFireInitialized = false;
let mobilePerfMode = false;
let orientationHintText = null;
let orientationHintShownAt = 0;
const BOOST_INPUT_CODES = new Set(['ShiftLeft', 'ShiftRight', 'KeyX', 'KeyZ']);
const BOOST_INPUT_KEYS = new Set(['shift', 'x', 'z']);
const FIRE_INPUT_CODES = new Set(['Space']);
const FIRE_INPUT_KEYS = new Set([' ', 'space', 'spacebar']);
const MUTE_INPUT_CODES = new Set(['KeyM']);
const MUTE_INPUT_KEYS = new Set(['m']);
const PAUSE_INPUT_CODES = new Set(['KeyP', 'Escape']);
const PAUSE_INPUT_KEYS = new Set(['p', 'escape']);
const GAMEPLAY_KEY_CODES = [
    Phaser.Input.Keyboard.KeyCodes.UP,
    Phaser.Input.Keyboard.KeyCodes.DOWN,
    Phaser.Input.Keyboard.KeyCodes.LEFT,
    Phaser.Input.Keyboard.KeyCodes.RIGHT,
    Phaser.Input.Keyboard.KeyCodes.W,
    Phaser.Input.Keyboard.KeyCodes.A,
    Phaser.Input.Keyboard.KeyCodes.S,
    Phaser.Input.Keyboard.KeyCodes.D,
    Phaser.Input.Keyboard.KeyCodes.SPACE,
    Phaser.Input.Keyboard.KeyCodes.ENTER,
    Phaser.Input.Keyboard.KeyCodes.SHIFT,
    Phaser.Input.Keyboard.KeyCodes.X,
    Phaser.Input.Keyboard.KeyCodes.Z,
    Phaser.Input.Keyboard.KeyCodes.M,
    Phaser.Input.Keyboard.KeyCodes.P,
    Phaser.Input.Keyboard.KeyCodes.ESC,
    Phaser.Input.Keyboard.KeyCodes.Q,
    Phaser.Input.Keyboard.KeyCodes.PERIOD
];
// W3C Standard Gamepad: Xbox / DualShock / DualSense / most USB pads.
const GAMEPAD_DEADZONE = 0.22;
const GAMEPAD_STICK_MENU_THRESHOLD = 0.55;
const GAMEPAD_TRIGGER_THRESHOLD = 0.35;
const GAMEPAD_BTN = {
    A: 0,
    B: 1,
    X: 2,
    Y: 3,
    LB: 4,
    RB: 5,
    LT: 6,
    RT: 7,
    SELECT: 8,
    START: 9,
    UP: 12,
    DOWN: 13,
    LEFT: 14,
    RIGHT: 15
};
const GAMEPAD_FIRE_BUTTONS = [GAMEPAD_BTN.A, GAMEPAD_BTN.RB, GAMEPAD_BTN.RT];
const GAMEPAD_BOOST_BUTTONS = [GAMEPAD_BTN.B, GAMEPAD_BTN.X, GAMEPAD_BTN.LB, GAMEPAD_BTN.LT];
// Extra world / boss / powerup textures live in src/assets.js; register there, then
// point levelDef.art.wall / .boss / .bossVertical / .playerVertical at that key.

// Level registry (LEVEL_DEFS / getLevelDef / TOTAL_LEVELS) is provided by levels.js.
if (typeof getLevelDef !== 'function' || !LEVEL_DEFS || !LEVEL_DEFS.length) {
    console.error('NovaWing: levels.js must load before game.js');
}
const MOVEMENT_INPUTS = {
    up: {
        codes: new Set(['ArrowUp', 'KeyW']),
        keys: new Set(['arrowup', 'up', 'w'])
    },
    down: {
        codes: new Set(['ArrowDown', 'KeyS']),
        keys: new Set(['arrowdown', 'down', 's'])
    },
    left: {
        codes: new Set(['ArrowLeft', 'KeyA']),
        keys: new Set(['arrowleft', 'left', 'a'])
    },
    right: {
        codes: new Set(['ArrowRight', 'KeyD']),
        keys: new Set(['arrowright', 'right', 'd'])
    }
};
const LEGACY_MOVEMENT_KEY_CODES = {
    37: 'left',
    38: 'up',
    39: 'right',
    40: 'down',
    65: 'left',
    68: 'right',
    83: 'down',
    87: 'up'
};
const BOOST_SEGMENT_COUNT = 10;
const BOOST_SEGMENT_WIDTH = 9;
const BOOST_SEGMENT_HEIGHT = 5;
const BOOST_SEGMENT_GAP = 3;
const PLAYER_HIT_POSE_MS = 560;
const PLAYER_POWERUP_POSE_MS = 720;
const PLAYER_DEFAULT_TEXTURE = 'player-flight-0';
const PLAYER_ANIMATION_KEYS = {
    flight: 'player-flight',
    boost: 'player-boost',
    hit: 'player-hit',
    powerup: 'player-powerup',
    victory: 'player-victory',
    gameOver: 'player-game-over',
    vertical: 'player-vertical-idle'
};
const ENEMY_ANIMATION_KEYS = {
    regular: 'enemy-idle',
    interceptor: 'enemy2-idle'
};
const OBSTACLE_VARIANTS = [
    { key: 'obstacle', speed: [-150, -105], scale: [0.72, 1.15], body: [48, 44], spin: [-95, 95] },
    { key: 'mine', speed: [-130, -90], scale: [0.78, 1.05], body: [38, 38], spin: [-170, 170] },
    { key: 'crystal', speed: [-175, -125], scale: [0.72, 1.0], body: [38, 58], spin: [-45, 45] },
    { key: 'debris', speed: [-145, -95], scale: [0.72, 1.08], body: [48, 60], spin: [-120, 120] }
];
const ENEMY_WAVE_PATTERNS = [
    { key: 'diagonal', spawn: spawnDiagonalEnemyWave },
    { key: 'oppositeInterceptors', spawn: spawnOppositeInterceptorWave },
    { key: 'asteroidWall', spawn: spawnAsteroidWallWave },
    { key: 'chaser', spawn: spawnChaserWave },
    { key: 'vFormation', spawn: spawnVFormationWave },
    { key: 'pincer', spawn: spawnPincerWave },
    { key: 'minefield', spawn: spawnMinefieldWave },
    { key: 'swarm', spawn: spawnSwarmWave },
    { key: 'sandwich', spawn: spawnSandwichWave },
    { key: 'splitterPair', spawn: spawnSplitterPairWave },
    // Horizontal flankers: dive from top / rise from bottom so back-camping
    // near the left edge still has to move vertically.
    { key: 'skyDive', spawn: spawnSkyDiveWave },
    { key: 'floorRise', spawn: spawnFloorRiseWave },
    // L3 top-down (PR4+PR5)
    { key: 'verticalRegular', spawn: spawnVerticalRegularWave },
    { key: 'verticalV', spawn: spawnVerticalVWave },
    { key: 'riserColumns', spawn: spawnRiserColumnsWave },
    { key: 'crossfireStrafe', spawn: spawnCrossfireStrafeWave },
    { key: 'mineCurtain', spawn: spawnMineCurtainWave },
    { key: 'pincerDive', spawn: spawnPincerDiveWave },
    { key: 'orbiterRing', spawn: spawnOrbiterRingWave },
    { key: 'mixedGauntlet', spawn: spawnMixedGauntletWave },
    { key: 'splitterAmbush', spawn: spawnSplitterAmbushWave },
    { key: 'sporeDrift', spawn: spawnSporeDriftWave },
    { key: 'lanternDrift', spawn: spawnLanternDriftWave },
    { key: 'emberSurge', spawn: spawnEmberSurgeWave },
    { key: 'mirrorFan', spawn: spawnMirrorFanWave },
    { key: 'reefSurge', spawn: spawnReefSurgeWave },
    { key: 'tideWeave', spawn: spawnTideWeaveWave }
];

// Black hole defaults (PR6) — levelDef.blackHole may override.
const BLACK_HOLE_DEFAULTS = {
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
    // Late topdown preview pull (ms into progress-driven segment).
    previewAtMs: 60000
};
const HAZARD_RING = {
    periodMs: 6000,
    telegraphMs: 900,
    lethalMs: 400,
    lethalWidth: 22,
    modePrimary: 'collapse'
};
const MAX_LIVES = 5;
const CONTINUE_COUNTDOWN_SECONDS = 9;
const CONTINUE_RESTORE_LIVES = 3;
const CONTINUE_IFRAMES_MS = 2500;
const POWERUP_SCORE_BONUS = 250;
const POWERUP_TYPES = {
    weapon: {
        key: 'weapon',
        texture: 'powerupWeapon',
        label: 'WEAPON UP',
        color: '#66f6ff',
        weight: 28
    },
    shield: {
        key: 'shield',
        texture: 'powerupShield',
        label: 'SHIELD',
        color: '#55ffaa',
        weight: 20
    },
    repair: {
        key: 'repair',
        texture: 'powerupRepair',
        label: 'REPAIR',
        color: '#ff6688',
        weight: 16
    },
    boost: {
        key: 'boost',
        texture: 'powerupBoost',
        label: 'BOOST PACK',
        color: '#55ccff',
        weight: 18
    },
    bomb: {
        key: 'bomb',
        texture: 'powerupBomb',
        label: 'BOMB',
        color: '#ffcc55',
        weight: 18
    },
    laser: {
        key: 'laser',
        texture: 'powerupWeapon',
        label: 'LASER',
        color: '#66f6ff',
        weight: 0
    },
    torrent: {
        key: 'torrent',
        texture: 'powerupTorrent',
        label: 'TORRENT',
        color: '#7dffea',
        weight: 0
    },
    phase: {
        key: 'phase',
        texture: 'powerupPhase',
        label: 'PHASE CLOAK',
        color: '#c56aff',
        weight: 12
    }
};

// body: fractions of source texture size (width/height) + top-left offset fractions.
// Tuned so thrusters, spikes, and empty padding are not part of the solid hitbox.
const SPRITES = window.NovaWingAssets.sprites;
const levelFlow = window.NovaWingFlow;
const segmentScope = levelFlow.createScope();

// Combat-type catalog. New enemy art = SPRITES row + ENEMY_TYPES row.
// Wave spawners pass `type`; spawnEnemy applies stats / textures from here.
const ENEMY_TYPES = {
    regular: {
        texture: 'enemy',
        verticalTexture: 'enemyDart',
        speed: REGULAR_ENEMY_SPEED,
        health: REGULAR_ENEMY_HEALTH,
        killScore: REGULAR_KILL_SCORE
    },
    interceptor: {
        texture: 'enemy2',
        verticalTexture: 'enemyDart',
        speed: INTERCEPTOR_ENEMY_SPEED,
        health: INTERCEPTOR_ENEMY_HEALTH,
        tracksPlayer: true,
        shotSpeed: INTERCEPTOR_SHOT_SPEED,
        profile: 'interceptor'
    },
    splitter: {
        texture: 'splitter',
        verticalTexture: 'splitter',
        speed: SPLITTER_PARENT_SPEED,
        health: SPLITTER_PARENT_HEALTH,
        killScore: SPLITTER_PARENT_SCORE,
        boostRefillOffset: 4,
        tracksPlayer: false,
        canShootDefault: true,
        usesMissile: true,
        splitsOnDeath: true,
        shotSpeed: SPLITTER_MISSILE_SPEED,
        shotAimScale: 1.2,
        shotMaxDy: 200,
        shotMaxDx: 200,
        shotCooldownMin: SPLITTER_MISSILE_COOLDOWN_MIN,
        shotCooldownMax: SPLITTER_MISSILE_COOLDOWN_MAX
    },
    splitterDrone: {
        texture: 'splitterDrone',
        verticalTexture: 'splitterDrone',
        speed: SPLITTER_DRONE_SPEED,
        health: SPLITTER_DRONE_HEALTH,
        killScore: SPLITTER_DRONE_SCORE,
        boostRefillScale: 0.45,
        tracksPlayer: false,
        canShootDefault: false,
        flipX: true
    },
    dart: {
        texture: 'enemyDart',
        verticalTexture: 'enemyDart',
        upright: true,
        speed: -245,
        health: 2,
        killScore: 160,
        tracksPlayer: true,
        shotSpeed: INTERCEPTOR_SHOT_SPEED,
        shotAimScale: 1.35,
        shotMaxDx: 200,
        shotCooldownMin: 900,
        shotCooldownMax: 1600,
        canShootDefault: true
    },
    riser: {
        texture: 'enemyRiser',
        verticalTexture: 'enemyRiser',
        upright: true,
        speed: -180,
        health: 2,
        killScore: 150,
        tracksPlayer: false,
        shotAimScale: 1.0,
        shotMaxDx: 120,
        shotCooldownMin: 1100,
        shotCooldownMax: 1800,
        canShootDefault: true,
        move: 'riser'
    },
    strafer: {
        texture: 'enemyStrafer',
        verticalTexture: 'enemyStrafer',
        upright: true,
        speed: -90,
        health: 3,
        killScore: 180,
        tracksPlayer: false,
        shotCooldownMin: 700,
        shotCooldownMax: 1200,
        shotMaxDx: 80,
        canShootDefault: true,
        move: 'strafer'
    },
    mineDropper: {
        texture: 'enemyMineDropper',
        verticalTexture: 'enemyMineDropper',
        upright: true,
        speed: -70,
        health: 4,
        killScore: 220,
        boostRefillOffset: 2,
        tracksPlayer: false,
        canShootDefault: false,
        move: 'mineDropper'
    },
    orbiter: {
        texture: 'enemyOrbiter',
        verticalTexture: 'enemyOrbiter',
        upright: true,
        health: 5,
        killScore: 250,
        boostRefillOffset: 4,
        tracksPlayer: false,
        canShootDefault: true,
        usesRadialShot: true,
        shotCooldownMin: 1300,
        shotCooldownMax: 1600,
        move: 'orbiter'
    },
    ember: {
        texture: 'enemyEmber',
        verticalTexture: 'enemyEmber',
        speed: -150,
        health: 3,
        killScore: 200,
        tracksPlayer: false,
        canShootDefault: true,
        shotSpeed: -380,
        shotAimScale: 1.1,
        shotMaxDy: 260,
        shotCooldownMin: 1000,
        shotCooldownMax: 1700,
        move: 'ember'
    },
    flareMirror: {
        texture: 'flareMirror',
        verticalTexture: 'flareMirror',
        upright: true,
        speed: -140,
        health: 4,
        killScore: 280,
        boostRefillOffset: 2,
        tracksPlayer: false,
        canShootDefault: true,
        shotSpeed: 340,
        shotAimScale: 1.6,
        shotMaxDx: 260,
        shotCooldownMin: 1400,
        shotCooldownMax: 2100,
        move: 'mirrorHold'
    },
    gateLantern: {
        texture: 'enemyGateLantern',
        verticalTexture: 'enemyGateLantern',
        upright: true,
        speed: -60,
        health: 3,
        killScore: 200,
        boostRefillOffset: 2,
        tracksPlayer: false,
        canShootDefault: true,
        usesLobShot: true,
        shotSpeed: 120,
        shotAimScale: 0.8,
        shotMaxDx: 160,
        shotCooldownMin: 1500,
        shotCooldownMax: 2200,
        move: 'lantern'
    },
    sporeLobber: {
        texture: 'enemySpore',
        verticalTexture: 'enemySpore',
        speed: -75,
        health: 3,
        killScore: 200,
        tracksPlayer: false,
        canShootDefault: true,
        usesSporeShot: true,
        shotSpeed: -260,
        shotAimScale: 0.8,
        shotMaxDy: 260,
        shotCooldownMin: 1500,
        shotCooldownMax: 2400
    },
    reefSkimmer: {
        texture: 'enemyReefSkimmer',
        verticalTexture: 'enemyReefSkimmer',
        speed: -215,
        health: 2,
        killScore: 190,
        tracksPlayer: false,
        canShootDefault: true,
        shotSpeed: -420,
        shotAimScale: 1.3,
        shotMaxDy: 300,
        shotCooldownMin: 900,
        shotCooldownMax: 1500,
        move: 'reefWeave'
    },
    reefAngler: {
        texture: 'enemyReefAngler',
        verticalTexture: 'enemyReefAngler',
        speed: -70,
        health: 5,
        killScore: 300,
        boostRefillOffset: 4,
        tracksPlayer: false,
        canShootDefault: true,
        usesTideShot: true,
        shotSpeed: -170,
        shotAimScale: 0.7,
        shotMaxDy: 220,
        shotCooldownMin: 1600,
        shotCooldownMax: 2400,
        move: 'reefHover'
    }
};

let player;
// Co-op is a shared-screen local mode. P1 remains the legacy `player` so the
// established solo campaign code stays deterministic; P2 has its own ship and
// combat state while score, waves, and progression remain shared.
let playerTwo = null;
let shipGlide = null;
let coopEnabled = false;
let coopState = null;
let requestedCoopEnabled = null;
let cursors;
let wasdKeys;
let spaceKey;
let boostKey;
let boostAltKey;
let boostZKey;
let boostHeld = false;
let fireHeld = false;
let heldBoostInputs = new Set();
let heldMoveInputs = new Set();
let heldP1MoveInputs = new Set();
let heldP2MoveInputs = new Set();
let touchMoveX = 0;
let touchMoveY = 0;
let touchMoveActive = false;
let touchFireHeld = false;
let touchBoostHeld = false;
let touchControls = null;
// Optional external pilot (Playwright bot): { x, y, fire, boost } axes in [-1,1].
let botInput = null;
let injectedGamepads = [];
let gamepadLive = [];
let gamepadPrevButtons = Object.create(null);
let gamepadPrevStickX = Object.create(null);
let gamepadJustPressed = Object.create(null);
let gamepadStickLeftJust = Object.create(null);
let gamepadStickRightJust = Object.create(null);
let resultsGamepadActions = null;
let bullets;
let enemyBullets;
let enemies;
let obstacles;
let walls;
let powerups;
let bosses;
let boss;
let bossHealth = 0;
let bossHealthBar;
let bossHealthFill;
let bossNextVolleyAt = 0;
let bossNextDroneAt = 0;
let bossNextLaserAt = 0;
let bossPhase = 1;
let bossPhaseStartedAt = 0;
let lastFired = 0;
let score = 0;
let lives = 3;
let weaponLevel = 1;
let topTierWeapon = 'spread';
const laserState = { activeUntil: 0, readyAt: 0 };
let laserGraphics = null;
// Remaining milliseconds for each Supernova weapon rank above Single. Empty on other modes.
let weaponCharges = [];
let supernovaBriefShown = false;
let hasShield = false;
let shieldVisual = null;
let statusText = null;
let boostEnergy = BOOST_MAX;
let isBoosting = false;
let boostIntensity = 0;
let boostLocked = false;
let nextBoostTrailAt = 0;
let currentPlayerAnimation = null;
let playerAnimationOverride = null;
let playerAnimationOverrideUntil = 0;
let starLayers = null;
let nebulaGraphics = null;
let vignette = null;
let hudPanel = null;
let shotsFired = 0;
let shotsHit = 0;
let enemiesKilled = 0;
let lastWavePatternKey = null;
let nextRearHunterAt = 0;
let nextPowerupIndex = 0;
let levelStartTime = 0;
let levelAttemptStartTime = 0;
let levelStartScore = 0;
let levelStartKills = 0;
let levelStartShotsFired = 0;
let levelStartShotsHit = 0;
let levelStartContinuesUsed = 0;
let levelProgressMs = 0;
let levelEnded = false;
let levelCompleted = false;
let victoryPending = false;
let awaitingNextLevel = false;
let playerInvulnerableUntil = 0;
let playerPhaseUntil = 0;
let playerPhaseShown = false;
let gamePhase = 'waves';
// Orientation surface (PR1): L1/L2 stay horizontal/right; L3 top-down sets vertical/up.
let scrollMode = 'horizontal'; // 'horizontal' | 'vertical'
let combatOrientation = 'right'; // 'right' | 'up'
// Segment machine (PR2): null for classic L1/L2 waves→boss; L3 uses segment ids.
let levelSegment = null;
let currentLevelArt = {
    wall: 'wall',
    boss: 'bossShip',
    bossVertical: 'bossVertical',
    playerVertical: 'playerVertical'
};
let bossMaxHealth = BOSS_MAX_HEALTH;
let bossEncounterKey = null; // null | 'intro' | 'final' | 'standard'
let bossEscapeTimeoutAt = 0;
let blackHoleActive = false;
let blackHolePreview = false;
let blackHoleConfig = null;
let hazardRingState = null;
let blackHoleGfx = null;
let blackHoleSprite = null;
let hazardRingGfx = null;
let blackHoleDust = null;
let blackHoleLastDangerAt = 0;
// Bumped on each segment enter so delayed transition tweens/timers can no-op if stale.
let segmentEnterGen = 0;
let fxQualityTier = 'high';
let fxQualityCheckAt = 0;
let currentLevel = 1;
let nextPathEventIndex = 0;
let nextTerrainEventIndex = 0;
let currentOpenBands = null;
let previousOpenBands = null;
let pathWarningMarkers = [];
let pathWarningHud = null;
let activePathWarningKey = null;
let levelText = null;
let levelTransitioning = false;
let scoreText;
let livesText;
let coopText;
let coopHud = [];
let projectileTrails = null;
let livesIcon;
let weaponText;
let boostText;
let muteText;
let pauseText;
let boostSegments = [];
let difficultyMode = 'normal';
let playtestTimeScale = 1;
let playtestClockMs = 0;
let continuesRemaining = 0;
let continuesUsed = 0;
let continueUsedThisRun = false;
let continuePending = false;
let continueInputArmed = false;
let continueOverlay = null;
let gamePaused = false;
let pauseOverlay = null;
let openingOverlay = null;
let openingLeaderboardOverlay = null;
let openingActive = false;
let openingShownThisSession = false;
let openingStartCallback = null;
let bonusTestingLevel = null;
let validationTestingLevel = null;
let openingBonusNodes = null;
let tutorialOverlay = null;
let pauseRestartArmed = false;
let pauseClosedPhysics = false;
let sfx;
let musicDirector;

function syncLevelMusic(phase) {
    if (musicDirector) musicDirector.select(getLevelDef(currentLevel), getLevelSegmentDef(), phase);
}
let audioMuted = false;
let leaderboardLoadPromises = new Map();
let campaignRunState = null;
let levelRunState = null;
// Bumped on every scene create() so in-flight fetch callbacks ignore stale scenes.
let runtimeSessionGen = 0;
// Set by L-skip / debug boss jumps so those sessions cannot write public boards.
let leaderboardDebugTainted = false;
let leaderboardIneligibleReason = null;

function reportBootProgress(value) {
    if (typeof window !== 'undefined' && window.NovaWingBoot && window.NovaWingBoot.setProgress) {
        window.NovaWingBoot.setProgress(value);
    }
}

function dismissBootScreen() {
    if (typeof window !== 'undefined' && window.NovaWingBoot && window.NovaWingBoot.dismiss) {
        window.NovaWingBoot.dismiss();
    }
}

function preload() {
    this.load.on('progress', reportBootProgress);
    window.NovaWingAssets.preload(this);
    createCombatTextures(this);
    createPowerupTextures(this);
    createWorldTextures(this);
}

function createCombatTextures(scene) {
    // Skip re-upload on scene.restart; textures persist in the TextureManager.
    if (scene.textures.exists('bullet') && scene.textures.exists('missile') &&
        scene.textures.exists('bossLaser') && scene.textures.exists('spark')) return;
    // Distinct silhouettes, with the original texture bounds / collision sizes.
    // An opaque dark keyline sits outside the color so a round still reads on
    // a bright sky, a neon field, or the middle of an explosion.
    const bolt = scene.add.graphics();
    bolt.fillStyle(0x062033, 1);
    bolt.fillTriangle(0, 5, 22, 0, 28, 5);
    bolt.fillTriangle(0, 5, 22, 10, 28, 5);
    bolt.fillStyle(0x49dfff, 1);
    bolt.fillTriangle(2, 5, 21, 1, 26, 5);
    bolt.fillTriangle(2, 5, 21, 9, 26, 5);
    bolt.fillStyle(0x70eeff, 1);
    bolt.fillRect(5, 3, 16, 4);
    bolt.fillTriangle(21, 2, 27, 5, 21, 8);
    bolt.fillStyle(0xf3ffff, 1);
    bolt.fillRect(10, 4, 13, 2);
    bolt.generateTexture('bullet', 28, 10);
    bolt.clear();
    bolt.fillStyle(0x062033, 1);
    bolt.fillTriangle(0, 5, 20, 0, 28, 5);
    bolt.fillTriangle(0, 5, 20, 10, 28, 5);
    bolt.lineStyle(4, 0x062033, 1);
    bolt.beginPath(); bolt.moveTo(8, 1); bolt.lineTo(24, 5); bolt.lineTo(8, 9); bolt.strokePath();
    bolt.lineStyle(2, 0x8dffd5, 1);
    bolt.beginPath(); bolt.moveTo(9, 1); bolt.lineTo(23, 5); bolt.lineTo(9, 9); bolt.strokePath();
    bolt.fillStyle(0xffffff, 1);
    bolt.fillTriangle(17, 3, 26, 5, 17, 7);
    bolt.generateTexture('spreadBullet', 28, 10);
    bolt.clear();
    bolt.fillStyle(0x062033, 1);
    bolt.fillEllipse(18, 7, 34, 14);
    bolt.fillStyle(0x51bfff, 1);
    bolt.fillEllipse(18, 7, 28, 10);
    bolt.fillStyle(0x5de4ff, 1);
    bolt.fillTriangle(9, 1, 33, 7, 9, 13);
    bolt.fillRect(4, 3, 9, 2); bolt.fillRect(4, 9, 9, 2);
    bolt.fillStyle(0xf2ffff, 1);
    bolt.fillTriangle(12, 4, 30, 7, 12, 10);
    bolt.generateTexture('heavyBullet', 34, 14);
    bolt.clear();
    // Hostile rounds are hot magenta diamonds: instant read against red mines,
    // red boss beams and friendly cyan lances. Same 22x12 frame, same body.
    bolt.fillStyle(0x2a0630, 1);
    bolt.fillEllipse(11, 6, 22, 12);
    bolt.fillStyle(0xff3fd4, 1);
    bolt.fillEllipse(11, 6, 16, 8);
    bolt.fillStyle(0xff54da, 1);
    bolt.fillTriangle(3, 6, 11, 1, 19, 6);
    bolt.fillTriangle(3, 6, 11, 11, 19, 6);
    bolt.fillStyle(0xffe6fa, 1);
    bolt.fillTriangle(6, 6, 11, 2, 16, 6);
    bolt.fillTriangle(6, 6, 11, 10, 16, 6);
    bolt.generateTexture('enemyBullet', 22, 12);
    bolt.clear();
    bolt.fillStyle(0x290913, 1);
    bolt.fillCircle(9, 9, 9);
    bolt.lineStyle(2, 0xff5476, 1);
    bolt.strokeCircle(9, 9, 7);
    bolt.fillStyle(0xffc978, 1);
    bolt.fillCircle(9, 9, 4.5);
    bolt.fillStyle(0xfff3d6, 1);
    bolt.fillCircle(9, 9, 2.5);
    bolt.generateTexture('tideSeeker', 18, 18);
    bolt.destroy();

    const missileGfx = scene.add.graphics();
    missileGfx.fillStyle(0xffaa33, 0.4);
    missileGfx.fillEllipse(48, 8, 18, 12);
    missileGfx.fillStyle(0xffcc55);
    missileGfx.fillTriangle(0, 8, 16, 1, 16, 15);
    missileGfx.fillStyle(0xe04050);
    missileGfx.fillRoundedRect(14, 3, 32, 10, 3);
    missileGfx.fillStyle(0x6a1b22);
    missileGfx.fillTriangle(44, 3, 60, 8, 44, 13);
    missileGfx.fillStyle(0xfff0aa);
    missileGfx.fillRect(48, 5, 10, 6);
    missileGfx.fillStyle(0xffffff, 0.85);
    missileGfx.fillRect(20, 6, 14, 4);
    missileGfx.generateTexture('missile', 64, 16);
    missileGfx.destroy();

    const bossLaserGfx = scene.add.graphics();
    bossLaserGfx.fillStyle(0xff3355, 0.22);
    bossLaserGfx.fillRect(0, 0, 800, 40);
    bossLaserGfx.fillStyle(0xff5577, 0.55);
    bossLaserGfx.fillRect(0, 8, 800, 24);
    bossLaserGfx.fillStyle(0xfff0aa, 0.95);
    bossLaserGfx.fillRect(0, 14, 800, 12);
    bossLaserGfx.fillStyle(0xffffff, 0.9);
    bossLaserGfx.fillRect(0, 17, 800, 6);
    bossLaserGfx.lineStyle(1, 0xffffff, 0.5);
    bossLaserGfx.lineBetween(0, 20, 800, 20);
    bossLaserGfx.generateTexture('bossLaser', 800, 40);
    bossLaserGfx.destroy();

    // Dedicated upright strip so L3 phase-3 lanes are not a rotated 800×40 texture
    // (setDisplaySize + 90° left a ~1px-wide / wrongly-oriented hitbox).
    const bossLaserVGfx = scene.add.graphics();
    bossLaserVGfx.fillStyle(0xff3355, 0.22);
    bossLaserVGfx.fillRect(0, 0, 40, 620);
    bossLaserVGfx.fillStyle(0xff5577, 0.55);
    bossLaserVGfx.fillRect(8, 0, 24, 620);
    bossLaserVGfx.fillStyle(0xfff0aa, 0.95);
    bossLaserVGfx.fillRect(14, 0, 12, 620);
    bossLaserVGfx.fillStyle(0xffffff, 0.9);
    bossLaserVGfx.fillRect(17, 0, 6, 620);
    bossLaserVGfx.lineStyle(1, 0xffffff, 0.5);
    bossLaserVGfx.lineBetween(20, 0, 20, 620);
    bossLaserVGfx.generateTexture('bossLaserVertical', 40, 620);
    bossLaserVGfx.destroy();

    // Soft additive particles
    const sparkGfx = scene.add.graphics();
    sparkGfx.fillStyle(0xffdd66, 1);
    sparkGfx.fillCircle(6, 6, 5);
    sparkGfx.fillStyle(0xffffff, 0.9);
    sparkGfx.fillCircle(6, 6, 2.5);
    sparkGfx.generateTexture('spark', 12, 12);
    sparkGfx.destroy();

    const sparkBlueGfx = scene.add.graphics();
    sparkBlueGfx.fillStyle(0x66f6ff, 1);
    sparkBlueGfx.fillCircle(6, 6, 5);
    sparkBlueGfx.fillStyle(0xffffff, 0.85);
    sparkBlueGfx.fillCircle(6, 6, 2);
    sparkBlueGfx.generateTexture('sparkBlue', 12, 12);
    sparkBlueGfx.destroy();

    const sparkRedGfx = scene.add.graphics();
    sparkRedGfx.fillStyle(0xff5577, 1);
    sparkRedGfx.fillCircle(6, 6, 5);
    sparkRedGfx.fillStyle(0xfff0aa, 0.85);
    sparkRedGfx.fillCircle(6, 6, 2);
    sparkRedGfx.generateTexture('sparkRed', 12, 12);
    sparkRedGfx.destroy();

    createSoftLightTexture(scene, 'glowOrb', 32, '180,224,255');

    const boostSparkGfx = scene.add.graphics();
    boostSparkGfx.fillStyle(0x66f6ff, 0.35);
    boostSparkGfx.fillRoundedRect(0, 0, 22, 8, 3);
    boostSparkGfx.fillStyle(0x99ffff, 0.9);
    boostSparkGfx.fillRoundedRect(4, 1, 16, 6, 2);
    boostSparkGfx.fillStyle(0xffffff, 1);
    boostSparkGfx.fillRoundedRect(12, 2, 8, 4, 2);
    boostSparkGfx.generateTexture('boostSpark', 22, 8);
    boostSparkGfx.destroy();

    createSoftLightTexture(scene, 'muzzleFlash', 24, '180,245,255');
}

function createSoftLightTexture(scene, key, size, color) {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, size, size);
    const ctx = texture.context;
    const radius = size / 2;
    const glow = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.13, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.32, `rgba(${color},0.5)`);
    glow.addColorStop(0.65, `rgba(${color},0.12)`);
    glow.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    texture.refresh();
}


function createWorldTextures(scene) {
    if (scene.textures.exists('obstacle') && scene.textures.exists('bossShip') &&
        scene.textures.exists('wall') && scene.textures.exists('pathHazard')) return;
    // Tumbling rock: jagged silhouette with lit/shadow facets, never a flat disc.
    const obstacleGfx = scene.add.graphics();
    const rockOutline = [[30, 3], [42, 5], [52, 10], [60, 19], [63, 30], [59, 41],
        [51, 51], [40, 58], [28, 59], [17, 54], [10, 45], [6, 34], [9, 23], [17, 12], [24, 6]];
    obstacleGfx.fillStyle(0x414b5e, 1);
    obstacleGfx.beginPath();
    obstacleGfx.moveTo(rockOutline[0][0], rockOutline[0][1]);
    for (let i = 1; i < rockOutline.length; i++) obstacleGfx.lineTo(rockOutline[i][0], rockOutline[i][1]);
    obstacleGfx.closePath();
    obstacleGfx.fillPath();
    // Sunlit facet, upper left.
    obstacleGfx.fillStyle(0x7c8698, 1);
    obstacleGfx.beginPath();
    obstacleGfx.moveTo(9, 23);
    obstacleGfx.lineTo(24, 6);
    obstacleGfx.lineTo(42, 5);
    obstacleGfx.lineTo(38, 22);
    obstacleGfx.lineTo(20, 30);
    obstacleGfx.closePath();
    obstacleGfx.fillPath();
    // Shadow mass, lower right.
    obstacleGfx.fillStyle(0x232b3a, 1);
    obstacleGfx.beginPath();
    obstacleGfx.moveTo(38, 22);
    obstacleGfx.lineTo(59, 41);
    obstacleGfx.lineTo(51, 51);
    obstacleGfx.lineTo(40, 58);
    obstacleGfx.lineTo(28, 59);
    obstacleGfx.lineTo(24, 48);
    obstacleGfx.lineTo(30, 34);
    obstacleGfx.closePath();
    obstacleGfx.fillPath();
    // Craters: dark bowls with a lit upper-left lip.
    const rockCraters = [[26, 36, 8, 6], [46, 30, 6, 5], [36, 48, 5, 4]];
    rockCraters.forEach(([cx, cy, rx, ry]) => {
        obstacleGfx.fillStyle(0x1a212e, 1);
        obstacleGfx.fillEllipse(cx, cy, rx * 2, ry * 2);
        obstacleGfx.lineStyle(2, 0x9aa4b8, 0.8);
        obstacleGfx.beginPath();
        obstacleGfx.arc(cx, cy, Math.max(rx, ry) - 1, Math.PI * 0.9, Math.PI * 1.7);
        obstacleGfx.strokePath();
    });
    // Cracks and a catching rim light on the lit edges.
    obstacleGfx.lineStyle(1, 0x141a26, 0.9);
    obstacleGfx.lineBetween(30, 12, 34, 24);
    obstacleGfx.lineBetween(20, 38, 30, 44);
    obstacleGfx.lineStyle(2, 0xc0cce0, 0.6);
    obstacleGfx.lineBetween(10, 22, 18, 12);
    obstacleGfx.lineBetween(25, 7, 33, 4);
    obstacleGfx.generateTexture('obstacle', 72, 64);
    obstacleGfx.destroy();

    const mineGfx = scene.add.graphics();
    mineGfx.fillStyle(0x101820, 1);
    mineGfx.fillCircle(30, 30, 22);
    mineGfx.fillStyle(0x1c2530, 1);
    mineGfx.fillCircle(30, 30, 18);
    mineGfx.lineStyle(3, 0xb9c2d1, 1);
    for (let i = 0; i < 8; i++) {
        const angle = Phaser.Math.DegToRad(i * 45);
        mineGfx.lineBetween(30, 30, 30 + Math.cos(angle) * 29, 30 + Math.sin(angle) * 29);
    }
    mineGfx.fillStyle(0xff2233, 1);
    mineGfx.fillCircle(30, 30, 9);
    mineGfx.fillStyle(0xfff0aa, 0.95);
    mineGfx.fillCircle(30, 30, 4);
    mineGfx.lineStyle(2, 0xff6677, 0.7);
    mineGfx.strokeCircle(30, 30, 14);
    mineGfx.generateTexture('mine', 60, 60);
    mineGfx.destroy();

    // Crystal cluster: three leaning hex shards, no longer a flat square.
    const crystalGfx = scene.add.graphics();
    const shard = (points, dark, light) => {
        crystalGfx.fillStyle(dark, 1);
        crystalGfx.beginPath();
        crystalGfx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) crystalGfx.lineTo(points[i][0], points[i][1]);
        crystalGfx.closePath();
        crystalGfx.fillPath();
        const mid = Math.floor(points.length / 2);
        crystalGfx.fillStyle(light, 1);
        crystalGfx.beginPath();
        crystalGfx.moveTo(points[mid][0], points[mid][1]);
        for (let i = mid + 1; i < points.length; i++) crystalGfx.lineTo(points[i][0], points[i][1]);
        crystalGfx.closePath();
        crystalGfx.fillPath();
    };
    // Rear shards first so the main shard overlaps them.
    shard([[12, 68], [17, 46], [26, 30], [32, 42], [30, 68]], 0x0d3f78, 0x1e7fd0);
    shard([[50, 70], [55, 54], [65, 40], [68, 54], [63, 70]], 0x0d3f78, 0x2aa8e8);
    // Dark seams where the rear shards meet the main one.
    crystalGfx.fillStyle(0x06263f, 1);
    crystalGfx.fillTriangle(28, 44, 33, 42, 30, 70);
    crystalGfx.fillTriangle(48, 52, 53, 50, 50, 70);
    // Main upright shard with a bright ridge.
    shard([[29, 73], [29, 34], [38, 8], [47, 34], [47, 73]], 0x1968b8, 0x35d7ff);
    crystalGfx.fillStyle(0x0a2c52, 1);
    crystalGfx.fillTriangle(29, 73, 47, 73, 38, 62);
    crystalGfx.lineStyle(2, 0xd7ffff, 0.85);
    crystalGfx.lineBetween(38, 12, 38, 58);
    // Glints on the tips and a rock foot grounding the cluster.
    crystalGfx.fillStyle(0xffffff, 0.9);
    crystalGfx.fillTriangle(38, 8, 41, 18, 35, 18);
    crystalGfx.fillTriangle(26, 30, 29, 37, 23, 37);
    crystalGfx.fillStyle(0x2a3342, 1);
    crystalGfx.fillTriangle(24, 77, 52, 77, 38, 68);
    crystalGfx.lineStyle(1, 0x9adfff, 0.5);
    crystalGfx.lineBetween(24, 77, 38, 68);
    crystalGfx.generateTexture('crystal', 76, 78);
    crystalGfx.destroy();

    // Wreckage: a split rock shard, a bent girder, and a glowing crack.
    const debrisGfx = scene.add.graphics();
    debrisGfx.fillStyle(0x4a3224, 1);
    debrisGfx.beginPath();
    debrisGfx.moveTo(6, 22);
    debrisGfx.lineTo(30, 6);
    debrisGfx.lineTo(58, 10);
    debrisGfx.lineTo(70, 30);
    debrisGfx.lineTo(52, 52);
    debrisGfx.lineTo(24, 60);
    debrisGfx.lineTo(8, 44);
    debrisGfx.closePath();
    debrisGfx.fillPath();
    debrisGfx.fillStyle(0x8f6b4b, 1);
    debrisGfx.fillTriangle(10, 22, 32, 9, 52, 13);
    debrisGfx.fillTriangle(10, 22, 52, 13, 30, 30);
    debrisGfx.fillStyle(0x241812, 1);
    debrisGfx.fillTriangle(30, 30, 52, 52, 24, 60);
    debrisGfx.fillTriangle(52, 13, 70, 30, 30, 30);
    // Molten crack across the shard.
    debrisGfx.lineStyle(4, 0xff9a3c, 0.3);
    debrisGfx.lineBetween(20, 32, 34, 27);
    debrisGfx.lineBetween(34, 27, 45, 37);
    debrisGfx.lineStyle(2, 0xffc46b, 0.9);
    debrisGfx.lineBetween(20, 32, 34, 27);
    debrisGfx.lineBetween(34, 27, 45, 37);
    // Bent hull girder with rivets and rust.
    debrisGfx.fillStyle(0x3a4149, 1);
    debrisGfx.fillTriangle(46, 58, 74, 50, 76, 58);
    debrisGfx.fillTriangle(46, 58, 76, 58, 48, 68);
    debrisGfx.fillStyle(0x7a4a22, 0.85);
    debrisGfx.fillTriangle(58, 56, 66, 54, 62, 60);
    debrisGfx.lineStyle(2, 0x8a94a8, 0.8);
    debrisGfx.lineBetween(47, 58, 73, 51);
    debrisGfx.fillStyle(0x141a22, 1);
    debrisGfx.fillCircle(54, 59, 2);
    debrisGfx.fillCircle(62, 57, 2);
    debrisGfx.fillCircle(69, 56, 2);
    // Small companion shard.
    debrisGfx.fillStyle(0x5f4431, 1);
    debrisGfx.fillTriangle(10, 62, 27, 64, 20, 81);
    debrisGfx.fillTriangle(10, 62, 20, 81, 8, 78);
    debrisGfx.lineStyle(2, 0xe8c9a0, 0.4);
    debrisGfx.lineBetween(30, 6, 46, 8);
    debrisGfx.lineBetween(6, 22, 8, 34);
    debrisGfx.generateTexture('debris', 78, 86);
    debrisGfx.destroy();

    // Fallback canyon wall slab (replaced by baked crystal art when loaded).
    const wallGfx = scene.add.graphics();
    wallGfx.fillStyle(0x0a1a2a, 1);
    wallGfx.fillRect(0, 0, 40, 40);
    wallGfx.fillStyle(0x1a3048, 1);
    wallGfx.fillRect(2, 2, 36, 36);
    wallGfx.fillStyle(0x35d7ff, 0.75);
    wallGfx.fillTriangle(20, 4, 34, 22, 12, 24);
    wallGfx.fillStyle(0x66f6ff, 0.55);
    wallGfx.fillTriangle(8, 18, 28, 16, 14, 36);
    wallGfx.fillStyle(0xa8f0ff, 0.4);
    wallGfx.fillTriangle(22, 20, 36, 34, 16, 36);
    wallGfx.lineStyle(2, 0x66f6ff, 0.5);
    wallGfx.strokeRect(1, 1, 38, 38);
    wallGfx.generateTexture('wall', 40, 40);
    wallGfx.destroy();

    // Hazard stripe plate for dead-end warnings (scaled per corridor block).
    const hazardGfx = scene.add.graphics();
    hazardGfx.fillStyle(0x1a0808, 1);
    hazardGfx.fillRect(0, 0, 40, 40);
    for (let i = -40; i < 80; i += 10) {
        hazardGfx.fillStyle(0xff3344, 1);
        hazardGfx.beginPath();
        hazardGfx.moveTo(i, 0);
        hazardGfx.lineTo(i + 8, 0);
        hazardGfx.lineTo(i - 24, 40);
        hazardGfx.lineTo(i - 32, 40);
        hazardGfx.closePath();
        hazardGfx.fillPath();
    }
    hazardGfx.lineStyle(3, 0xffe066, 0.95);
    hazardGfx.strokeRect(1, 1, 38, 38);
    hazardGfx.lineStyle(2, 0xffffff, 0.35);
    hazardGfx.strokeRect(4, 4, 32, 32);
    hazardGfx.generateTexture('pathHazard', 40, 40);
    hazardGfx.destroy();

    // Direction chevron for "escape this way" cues.
    const chevronGfx = scene.add.graphics();
    chevronGfx.fillStyle(0xffe066, 1);
    chevronGfx.fillTriangle(20, 4, 36, 28, 4, 28);
    chevronGfx.fillStyle(0xff6688, 0.95);
    chevronGfx.fillTriangle(20, 12, 30, 30, 10, 30);
    chevronGfx.lineStyle(2, 0xffffff, 0.8);
    chevronGfx.strokeTriangle(20, 4, 36, 28, 4, 28);
    chevronGfx.generateTexture('pathChevron', 40, 36);
    chevronGfx.destroy();

    const bossGfx = scene.add.graphics();
    // Outer glow hull
    bossGfx.fillStyle(0xff3355, 0.18);
    bossGfx.fillEllipse(170, 85, 300, 150);
    bossGfx.fillStyle(0x2a0a24, 1);
    bossGfx.fillTriangle(0, 82, 72, 20, 72, 144);
    bossGfx.fillStyle(0x3a1232, 1);
    bossGfx.fillTriangle(0, 82, 72, 26, 72, 138);
    bossGfx.fillStyle(0x5a1840, 1);
    bossGfx.fillRect(70, 36, 160, 92);
    bossGfx.fillStyle(0x781f4f, 1);
    bossGfx.fillRect(78, 44, 144, 76);
    bossGfx.fillStyle(0xb9285d, 1);
    bossGfx.fillTriangle(144, 0, 300, 52, 144, 62);
    bossGfx.fillTriangle(144, 168, 300, 116, 144, 106);
    bossGfx.fillStyle(0xff6a75, 0.35);
    bossGfx.fillTriangle(160, 12, 280, 52, 160, 52);
    bossGfx.fillTriangle(160, 156, 280, 116, 160, 116);
    bossGfx.fillStyle(0x2a1027, 1);
    bossGfx.fillRect(196, 54, 96, 60);
    bossGfx.fillStyle(0x120810, 1);
    bossGfx.fillRect(210, 64, 70, 40);
    bossGfx.lineStyle(4, 0xff8a95, 0.95);
    bossGfx.strokeTriangle(0, 82, 72, 26, 72, 138);
    bossGfx.strokeRect(70, 36, 160, 92);
    bossGfx.strokeTriangle(144, 0, 300, 52, 144, 62);
    bossGfx.strokeTriangle(144, 168, 300, 116, 144, 106);
    // Core reactor
    bossGfx.fillStyle(0xffdd66, 0.35);
    bossGfx.fillCircle(100, 84, 22);
    bossGfx.fillStyle(0xffdd66, 1);
    bossGfx.fillCircle(100, 84, 14);
    bossGfx.fillStyle(0xffffff, 0.95);
    bossGfx.fillCircle(100, 84, 6);
    // Weapon bays
    bossGfx.fillStyle(0x1a0b18, 1);
    bossGfx.fillRect(34, 42, 52, 18);
    bossGfx.fillRect(20, 75, 64, 18);
    bossGfx.fillRect(34, 108, 52, 18);
    bossGfx.lineStyle(2, 0xffcc55, 1);
    bossGfx.strokeRect(34, 42, 52, 18);
    bossGfx.strokeRect(20, 75, 64, 18);
    bossGfx.strokeRect(34, 108, 52, 18);
    bossGfx.fillStyle(0xff5577, 0.85);
    bossGfx.fillCircle(42, 51, 3);
    bossGfx.fillCircle(28, 84, 3);
    bossGfx.fillCircle(42, 117, 3);
    // Panel lines
    bossGfx.lineStyle(1, 0xffccdd, 0.25);
    bossGfx.lineBetween(90, 48, 210, 48);
    bossGfx.lineBetween(90, 116, 210, 116);
    bossGfx.lineBetween(150, 40, 150, 124);
    bossGfx.generateTexture('bossShip', 310, 170);
    bossGfx.destroy();
}


function createPowerupTextures(scene) {
    if (scene.textures.exists('powerupWeapon') && scene.textures.exists('powerup')) return;
    const definitions = [
        {
            key: 'powerupWeapon',
            ring: 0x66f6ff,
            accent: 0xffe66d,
            draw: gfx => {
                gfx.lineStyle(3, 0xffe66d, 1);
                gfx.strokeTriangle(18, 13, 40, 26, 18, 39);
                gfx.fillStyle(0xffe66d);
                gfx.fillCircle(26, 26, 6);
            }
        },
        {
            key: 'powerupShield',
            ring: 0x55ffaa,
            accent: 0xd7fff0,
            draw: gfx => {
                gfx.lineStyle(3, 0x55ffaa, 1);
                gfx.strokeCircle(26, 26, 12);
                gfx.lineStyle(2, 0xd7fff0, 0.95);
                gfx.strokeCircle(26, 26, 7);
                gfx.fillStyle(0x55ffaa, 0.35);
                gfx.fillCircle(26, 26, 5);
            }
        },
        {
            key: 'powerupRepair',
            ring: 0xff6688,
            accent: 0xffd0da,
            draw: gfx => {
                gfx.fillStyle(0xff6688);
                gfx.fillRect(22, 14, 8, 24);
                gfx.fillRect(14, 22, 24, 8);
                gfx.lineStyle(2, 0xffd0da, 1);
                gfx.strokeRect(22, 14, 8, 24);
                gfx.strokeRect(14, 22, 24, 8);
            }
        },
        {
            key: 'powerupBoost',
            ring: 0x55ccff,
            accent: 0xffffff,
            draw: gfx => {
                gfx.fillStyle(0x55ccff);
                gfx.fillTriangle(14, 34, 26, 12, 38, 34);
                gfx.fillStyle(0xffffff, 0.9);
                gfx.fillTriangle(20, 32, 26, 18, 32, 32);
            }
        },
        {
            key: 'powerupBomb',
            ring: 0xffcc55,
            accent: 0xfff0aa,
            draw: gfx => {
                gfx.fillStyle(0x2a2010);
                gfx.fillCircle(26, 28, 12);
                gfx.fillStyle(0xffcc55);
                gfx.fillCircle(26, 28, 8);
                gfx.fillStyle(0xfff0aa);
                gfx.fillRect(24, 10, 4, 10);
                gfx.fillCircle(26, 10, 3);
            }
        }
    ];

    definitions.forEach(definition => {
        const gfx = scene.add.graphics();
        gfx.fillStyle(definition.ring, 0.16);
        gfx.fillCircle(26, 26, 25);
        gfx.fillStyle(0x072a3a, 0.95);
        gfx.fillCircle(26, 26, 22);
        gfx.lineStyle(4, definition.ring, 1);
        gfx.strokeCircle(26, 26, 21);
        gfx.lineStyle(2, definition.accent, 0.7);
        gfx.strokeCircle(26, 26, 16);
        definition.draw(gfx);
        gfx.generateTexture(definition.key, 52, 52);
        gfx.destroy();
    });

    // Legacy alias used by older assets/code paths.
    const legacy = scene.add.graphics();
    legacy.fillStyle(0x66f6ff, 0.16);
    legacy.fillCircle(26, 26, 25);
    legacy.fillStyle(0x072a3a, 0.95);
    legacy.fillCircle(26, 26, 22);
    legacy.lineStyle(4, 0x66f6ff, 1);
    legacy.strokeCircle(26, 26, 21);
    legacy.lineStyle(3, 0xffe66d, 1);
    legacy.strokeTriangle(18, 13, 40, 26, 18, 39);
    legacy.fillStyle(0xffe66d);
    legacy.fillCircle(26, 26, 6);
    legacy.generateTexture('powerup', 52, 52);
    legacy.destroy();
}

function create() {
    segmentScope.reset();
    // Validation defs (when present) must satisfy the same catalog or the
    // boot fails loudly here instead of mid-playtest.
    const validationDefs = (typeof getValidationLevelDefs === 'function')
        ? getValidationLevelDefs() : [];
    levelFlow.validate(LEVEL_DEFS.concat(validationDefs), {
        waves: new Set(ENEMY_WAVE_PATTERNS.map(pattern => pattern.key)),
        bosses: new Set(Object.keys(NovaWingBosses.catalog)),
        assets: new Set(Object.keys(SPRITES)),
        tracks: new Set(Object.keys(window.NovaWingAssets.tracks)),
        powerups: new Set(['weapon', 'shield', 'repair', 'boost', 'bomb', 'laser', 'torrent', 'phase'])
    });
    window.NovaWingAssets.install(this);
    createPlayerAnimations(this);
    createEnemyAnimations(this);
    if (!sfx) {
        const startStyle = loadAudioStyle();
        if (typeof createSfx === 'function') {
            sfx = createSfx(startStyle);
        } else if (typeof window !== 'undefined' && window.NovaWingAudio &&
            typeof window.NovaWingAudio.createSfx === 'function') {
            sfx = window.NovaWingAudio.createSfx(startStyle);
        } else {
            // Soft no-op audio so missing audio.js never hard-crashes create().
            sfx = {
                unlock() {},
                setMuted() {},
                isMuted() { return true; },
                getStyle() { return 'genesis'; },
                getStyleLabel() { return 'GENESIS'; },
                listStyles() { return ['arcade', 'genesis', 'snes', 'n64']; },
                setStyle() { return 'genesis'; },
                cycleStyle() { return { id: 'genesis', label: 'GENESIS' }; },
                startMusic() {},
                stopMusic() {},
                setEngine() {},
                boostEngage() {},
                shoot() {},
                enemyShoot() {},
                missile() {},
                spark() {},
                explosion() {},
                powerup() {},
                damage() {},
                shieldBreak() {},
                bomb() {},
                warning() {},
                bossPhase() {},
                laserWarn() {},
                laserFire() {},
                victory() {},
                gameOver() {},
                setSamplesEnabled() { return false; },
                getSampleState() { return { enabled: false, ready: 0, failed: 0, total: 0, states: {} }; }
            };
            if (typeof console !== 'undefined') {
                console.warn('[NovaWing] createSfx missing — audio disabled (load audio.js before game.js)');
            }
        }
    }
    if (musicDirector) musicDirector.stop();
    musicDirector = window.NovaWingMusic.create(sfx, this.sound, window.NovaWingAssets.tracks);
    if (sfx && typeof sfx.setSamplesEnabled === 'function') {
        try {
            if (new URLSearchParams(window.location.search || '').get('samples') === '0') {
                sfx.setSamplesEnabled(false);
            }
        } catch (err) {
            // ignore malformed query strings; samples stay enabled
        }
    }
    audioMuted = loadAudioMuted();
    musicDirector.setMuted(audioMuted);
    gamePaused = false;
    playtestTimeScale = resolvePlaytestTimeScale();
    resetGameplayRng(resolveGameplaySeed());
    playtestClockMs = this.time && Number.isFinite(this.time.now) ? this.time.now : 0;
    applyPlaytestClock(this);
    pauseRestartArmed = false;
    pauseClosedPhysics = false;
    hidePauseOverlay();
    hideContinueOverlay();
    continuePending = false;
    continueInputArmed = false;
    continuesUsed = 0;
    continueUsedThisRun = false;
    continuesRemaining = 0;
    difficultyMode = resolveDifficultyModeAtBoot();
    score = 0;
    // Automated play-test sessions (`?bot=…`) get a small life buffer so the
    // pilot can clear the campaign without changing normal player balance.
    lives = isPlaytestBotSession() ? 5 : 3;
    weaponLevel = 1;
    topTierWeapon = 'spread';
    laserState.activeUntil = 0;
    laserState.readyAt = 0;
    laserGraphics = null;
    weaponCharges.length = 0;
    supernovaBriefShown = false;
    hasShield = false;
    shieldVisual = null;
    statusText = null;
    boostEnergy = BOOST_MAX;
    isBoosting = false;
    boostIntensity = 0;
    boostLocked = false;
    boostHeld = false;
    fireHeld = false;
    heldBoostInputs.clear();
    heldMoveInputs.clear();
    heldP1MoveInputs.clear();
    heldP2MoveInputs.clear();
    botInput = null;
    nextBoostTrailAt = 0;
    currentPlayerAnimation = null;
    playerAnimationOverride = null;
    playerAnimationOverrideUntil = 0;
    starLayers = null;
    nebulaGraphics = null;
    this.environmentProps = null;
    this.environmentPropsLevel = null;
    vignette = null;
    hudPanel = null;
    coopHud = [];
    projectileTrails = null;
    shotsFired = 0;
    shotsHit = 0;
    enemiesKilled = 0;
    lastWavePatternKey = null;
    nextRearHunterAt = 0;
    nextPowerupIndex = 0;
    nextPathEventIndex = 0;
    currentOpenBands = null;
    previousOpenBands = null;
    pathWarningMarkers = [];
    pathWarningHud = null;
    activePathWarningKey = null;
    currentLevel = getDebugStartLevel();
    applyLevelArt(this, currentLevel);
    logDifficultyQueryOverlay();
    levelTransitioning = false;
    lastFired = 0;
    levelEnded = false;
    levelCompleted = false;
    playerInvulnerableUntil = 0;
    playerPhaseUntil = 0;
    playerPhaseShown = false;
    gamePhase = 'waves';
    scrollMode = 'horizontal';
    combatOrientation = 'right';
    levelSegment = null;
    bossMaxHealth = BOSS_MAX_HEALTH;
    bossEncounterKey = null;
    bossEscapeTimeoutAt = 0;
    blackHoleActive = false;
    blackHolePreview = false;
    blackHoleConfig = null;
    hazardRingState = null;
    blackHoleLastDangerAt = 0;
    destroyBlackHoleVisuals();
    applyMobileDeviceProfile();
    boss = null;
    bossHealth = 0;
    bossNextVolleyAt = 0;
    bossNextDroneAt = 0;
    bossNextLaserAt = 0;
    bossPhase = 1;
    levelStartTime = 0;
    runHeat = typeof NovaWingHeat !== 'undefined' ? NovaWingHeat.HEAT_START : 0.4;
    lastHeatDamageAt = -10000;
    heatCalmAccumMs = 0;
    levelAttemptStartTime = 0;
    levelStartScore = score;
    levelStartKills = enemiesKilled;
    levelStartShotsFired = shotsFired;
    levelStartShotsHit = shotsHit;
    levelStartContinuesUsed = continuesUsed;
    levelProgressMs = 0;
    nextTerrainEventIndex = 0;
    victoryPending = false;
    awaitingNextLevel = false;
    leaderboardLoadPromises = new Map();
    runtimeSessionGen += 1;
    leaderboardDebugTainted = false;
    leaderboardIneligibleReason = null;
    loadLeaderboardFromServer(makeLeaderboardScope('campaign', getDifficultyMode()));
    campaignRunState = null;
    levelRunState = null;

    createBackgroundLayers(this);

    // Player
    const startDef = getLevelDef(currentLevel);
    const startY = Number.isFinite(startDef.startY) ? startDef.startY : 300;
    player = this.physics.add.sprite(120, startY, PLAYER_DEFAULT_TEXTURE);
    applyPlayerShipSize(player);
    player.setFlipX(true);
    player.setCollideWorldBounds(true);
    player.setDepth(3);
    playPlayerAnimation(player, PLAYER_ANIMATION_KEYS.flight);
    coopEnabled = requestedCoopEnabled == null ? resolveCoopEnabledAtBoot() : requestedCoopEnabled;
    coopState = createCoopPilotState(player, 1, lives);
    if (coopEnabled) {
        playerTwo = this.physics.add.sprite(120, Phaser.Math.Clamp(startY + 92, 54, 546), PLAYER_DEFAULT_TEXTURE);
        applyPlayerShipSize(playerTwo);
        playerTwo.setFlipX(true);
        playerTwo.setTint(0xffa6e7);
        playerTwo.setCollideWorldBounds(true);
        playerTwo.setDepth(3);
        playPlayerAnimation(playerTwo, PLAYER_ANIMATION_KEYS.flight);
        playerTwo.coopId = 2;
        coopState.p2 = createCoopPilotState(playerTwo, 2, 3);
    } else {
        playerTwo = null;
    }
    applyLevelWorldBounds(this, currentLevel);

    // Groups
    bullets = this.physics.add.group({
        defaultKey: 'bullet',
        maxSize: 90
    });

    enemyBullets = this.physics.add.group({
        defaultKey: 'enemyBullet',
        maxSize: 72
    });

    enemies = this.physics.add.group();
    obstacles = this.physics.add.group();
    walls = this.physics.add.group();
    powerups = this.physics.add.group();
    bosses = this.physics.add.group();

    // Input
    cursors = null;
    wasdKeys = null;
    spaceKey = null;
    boostKey = null;
    boostAltKey = null;
    boostZKey = null;
    if (this.input.keyboard) {
        cursors = this.input.keyboard.createCursorKeys();
        wasdKeys = this.input.keyboard.addKeys({
            up: Phaser.Input.Keyboard.KeyCodes.W,
            down: Phaser.Input.Keyboard.KeyCodes.S,
            left: Phaser.Input.Keyboard.KeyCodes.A,
            right: Phaser.Input.Keyboard.KeyCodes.D
        });
        spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
        boostKey = cursors.shift;
        boostAltKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.X);
        boostZKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Z);
        this.input.keyboard.addCapture(GAMEPLAY_KEY_CODES);
    }
    window.addEventListener('keydown', handleKeyboardDown, true);
    window.addEventListener('keyup', handleKeyboardUp, true);
    window.addEventListener('blur', clearBoostInput);
    document.addEventListener('visibilitychange', clearInputWhenHidden);
    window.addEventListener('gamepadconnected', handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', handleGamepadDisconnected);
    this.events.once('shutdown', () => {
        segmentScope.reset();
        window.removeEventListener('keydown', handleKeyboardDown, true);
        window.removeEventListener('keyup', handleKeyboardUp, true);
        window.removeEventListener('blur', clearBoostInput);
        document.removeEventListener('visibilitychange', clearInputWhenHidden);
        window.removeEventListener('gamepadconnected', handleGamepadConnected);
        window.removeEventListener('gamepaddisconnected', handleGamepadDisconnected);
        destroyTouchControls();
        hideOpeningOverlay();
        hideFirstRunTutorial();
        pauseOverlay = null;
        gamePaused = false;
        resultsGamepadActions = null;
        clearInjectedGamepads();
        clearBoostInput();
        if (musicDirector) musicDirector.stop();
        if (sfx && sfx.setEngine) sfx.setEngine(0);
    });
    const unlockAudioOnPointer = () => {
        if (musicDirector) musicDirector.unlock();
    };
    this.input.on('pointerdown', unlockAudioOnPointer);
    this.events.once('shutdown', () => {
        this.input.off('pointerdown', unlockAudioOnPointer);
    });
    // Extra pointers for multi-touch stick + fire + boost (Fire / Android).
    // InputManager is game-scoped: only add up to the desired total so R-restart
    // does not keep allocating until Phaser's 10-pointer cap.
    ensureExtraPointers(this.input, 3);
    // Defer one frame: some WebViews (Silk / Chrome Android) report touch/UA
    // more reliably after the first paint than mid-create.
    applyMobileDeviceProfile();
    createTouchControls(this);
    this.time.delayedCall(0, () => {
        applyMobileDeviceProfile();
        if (isMobileOrTabletDevice() && (!touchControls || !touchControls.container)) {
            createTouchControls(this);
        }
        maybeShowOrientationHint(this);
    });
    maybeShowOrientationHint(this);
    if (typeof window !== 'undefined') {
        const onOrient = () => {
            if (isMobileOrTabletDevice()) createTouchControls(this);
            maybeShowOrientationHint(this);
        };
        window.addEventListener('orientationchange', onOrient);
        window.addEventListener('resize', onOrient);
        this.events.once('shutdown', () => {
            window.removeEventListener('orientationchange', onOrient);
            window.removeEventListener('resize', onOrient);
        });
    }

    // UI
    const hudTextStyle = {
        fontFamily: 'monospace', resolution: 2,
        stroke: '#050816',
        strokeThickness: 1
    };

    hudPanel = this.add.graphics();
    hudPanel.setDepth(9);
    hudPanel.setScrollFactor(0);
    hudPanel.fillStyle(0x081018, 0.94);
    hudPanel.fillRoundedRect(8, 8, 230, 54, 8);
    hudPanel.fillRoundedRect(562, 8, 230, 54, 8);
    hudPanel.fillRoundedRect(274, 8, 252, 50, 8);
    hudPanel.lineStyle(1, 0x66f6ff, 0.22);
    hudPanel.strokeRoundedRect(8, 8, 230, 54, 8);
    hudPanel.strokeRoundedRect(562, 8, 230, 54, 8);
    hudPanel.strokeRoundedRect(274, 8, 252, 50, 8);

    scoreText = this.add.text(18, 12, '', {
        ...hudTextStyle,
        fontSize: '15px',
        fill: '#e8f0ff'
    }).setDepth(10).setScrollFactor(0);

    weaponText = this.add.text(18, 32, '', {
        ...hudTextStyle,
        fontSize: '15px',
        fill: '#66f6ff'
    }).setDepth(10).setScrollFactor(0);

    livesText = this.add.text(782, 12, '', {
        ...hudTextStyle,
        fontSize: '20px',
        fill: '#ffcc55'
    }).setOrigin(1, 0).setDepth(10).setScrollFactor(0);

    livesIcon = this.add.image(738, 23, PLAYER_DEFAULT_TEXTURE)
        .setDisplaySize(28, 16)
        .setFlipX(true)
        .setDepth(10)
        .setScrollFactor(0);

    coopText = this.add.text(400, 62, '', {
        ...hudTextStyle, fontSize: '13px', fill: '#ffb8e8'
    }).setOrigin(0.5, 0).setDepth(10).setScrollFactor(0);

    boostText = this.add.text(782, 34, '', {
        ...hudTextStyle,
        fontSize: '14px',
        fill: '#66f6ff'
    }).setOrigin(1, 0).setDepth(10).setScrollFactor(0);

    statusText = this.add.text(18, 48, '', {
        ...hudTextStyle,
        fontSize: '11px',
        fill: '#55ffaa'
    }).setDepth(10).setScrollFactor(0);

    levelText = this.add.text(400, 17, '', {
        ...hudTextStyle,
        fontSize: '17px',
        fill: '#ffffff'
    }).setOrigin(0.5, 0).setDepth(10).setScrollFactor(0);

    // Audio controls live in the pause menu, keeping the combat HUD focused.
    muteText = null;

    pauseText = this.add.text(400, 39, '', {
        ...hudTextStyle,
        fontSize: '12px',
        fill: '#8aa0c8'
    }).setOrigin(0.5, 0).setDepth(10).setScrollFactor(0);
    pauseText.setInteractive({ useHandCursor: true });
    pauseText.on('pointerdown', () => {
        togglePause(this);
    });

    boostSegments = [];
    const boostMeterWidth = BOOST_SEGMENT_COUNT * BOOST_SEGMENT_WIDTH +
        (BOOST_SEGMENT_COUNT - 1) * BOOST_SEGMENT_GAP;
    const boostMeterX = 784 - boostMeterWidth;
    for (let index = 0; index < BOOST_SEGMENT_COUNT; index++) {
        const segmentX = boostMeterX + index * (BOOST_SEGMENT_WIDTH + BOOST_SEGMENT_GAP);
        boostSegments.push(this.add.rectangle(
            segmentX,
            52,
            BOOST_SEGMENT_WIDTH,
            BOOST_SEGMENT_HEIGHT,
            0x10273a,
            0.82
        ).setOrigin(0, 0.5).setDepth(10).setScrollFactor(0));
    }

    createCoopHud(this);
    projectileTrails = this.add.graphics().setDepth(1.9);

    shieldVisual = this.add.circle(player.x, player.y, 46, 0x55ffaa, 0.12);
    shieldVisual.setStrokeStyle(2, 0x55ffaa, 0.85);
    shieldVisual.setDepth(4);
    shieldVisual.setVisible(false);

    updateScoreText();
    updateLivesText();
    updateCoopText();
    updateWeaponText();
    updateBoostUi();
    updateStatusText();
    updateMuteText();
    updateLevelText();
    updatePauseHud();

    // Spawn events are armed by beginGameplay(), after the opening Play action.
    this.obstacleSpawnEvent = null;
    this.powerupSpawnEvent = null;
    this.firstPowerupEvent = null;
    if (startDef.hasPathWalls) {
        seedLevelPathWalls(this);
    }
    const beginGameplay = () => {
        if (!openingActive && levelStartTime > 0) return;
        openingActive = false;
        hideOpeningOverlay();
        resetContinueStock();
        levelStartTime = playtestNow(this);
        levelAttemptStartTime = playtestNow(this);
        clearBoostInput();
        if (this.physics && this.physics.world && this.physics.world.isPaused) this.physics.resume();
        setHudVisible(true);
        if (isLeaderboardEligibleSession()) {
            campaignRunState = startScopedRunOnServer(makeLeaderboardScope('campaign', getDifficultyMode()));
            levelRunState = startScopedRunOnServer(getLevelLeaderboardScope(currentLevel));
        }
        syncLevelMusic('waves');
        if (touchControls && touchControls.container) touchControls.container.setVisible(true);
        const levelStartDef = getLevelDef(currentLevel);
        const startLabel = 'LEVEL ' + currentLevel + ': ' + levelStartDef.name;
        showFloatingText(this, 400, 120, startLabel, '#66f6ff', { screenSpace: true });
        if (levelStartDef.introHint) {
            showFloatingText(this, 400, 160, levelStartDef.introHint, '#ffcc55', { screenSpace: true });
        }
        const bossSkip = getDebugBossSkip();
        if (bossSkip) {
            // RL/bot: skip open-space waves; land on boss after a short settle.
            segmentScope.delay(this, 280, () => {
                if (levelEnded || victoryPending) return;
                debugSkipToBoss(this, bossSkip);
            });
        } else if (isSegmentedLevel(currentLevel)) {
            segmentScope.delay(this, 250, () => {
                if (levelEnded || victoryPending) return;
                levelTransitioning = false;
                const first = levelStartDef.segments[0];
                if (first && first.id) {
                    advanceLevelSegment(this, first.id, 'create');
                }
            });
        } else {
            beginWaveCombat(this, difficultyNumber('firstWaveDelayMs', FIRST_WAVE_DELAY_MS));
        }
        maybeShowFirstRunTutorial(this);
    };

    openingActive = !openingShownThisSession && !isPlaytestBotSession();
    if (openingActive) {
        openingShownThisSession = true;
        if (this.physics && this.physics.world) this.physics.pause();
        setHudVisible(false);
        if (touchControls && touchControls.container) touchControls.container.setVisible(false);
        showOpeningOverlay(this, beginGameplay);
    } else {
        beginGameplay();
    }
    dismissBootScreen();

    // Debug: press L to cycle levels (respects live getTotalLevels / ?level3=1).
    if (this.input.keyboard) {
        this.input.keyboard.on('keydown-L', () => {
            if (openingActive || levelEnded || victoryPending || awaitingNextLevel || levelTransitioning || gamePaused) return;
            const max = totalLevels();
            const next = currentLevel >= max ? 1 : currentLevel + 1;
            debugSkipToLevel.call(this, next);
        });
    }

    // Collisions
    this.physics.add.overlap(bullets, enemies, hitEnemy, null, this);
    this.physics.add.overlap(bullets, bosses, hitBoss, null, this);
    this.physics.add.overlap(bullets, obstacles, hitObstacleWithBullet, null, this);
    this.physics.add.overlap(bullets, walls, hitWallWithBullet, null, this);
    this.physics.add.overlap(bullets, powerups, hitPowerup, null, this);
    this.physics.add.overlap(enemyBullets, obstacles, hitEnemyBulletWithObstacle, null, this);
    this.physics.add.overlap(enemyBullets, walls, hitEnemyBulletWithObstacle, null, this);
    this.physics.add.overlap(player, enemies, hitPlayer, null, this);
    this.physics.add.overlap(player, bosses, hitBossCollision, null, this);
    this.physics.add.overlap(player, obstacles, hitObstacle, null, this);
    this.physics.add.overlap(player, walls, hitWall, null, this);
    this.physics.add.overlap(player, enemyBullets, hitPlayerShot, null, this);
    this.physics.add.overlap(player, powerups, collectPowerup, null, this);
    if (playerTwo) {
        this.physics.add.overlap(playerTwo, enemies, hitPlayer, null, this);
        this.physics.add.overlap(playerTwo, bosses, hitBossCollision, null, this);
        this.physics.add.overlap(playerTwo, obstacles, hitObstacle, null, this);
        this.physics.add.overlap(playerTwo, walls, hitWall, null, this);
        this.physics.add.overlap(playerTwo, enemyBullets, hitPlayerShot, null, this);
        this.physics.add.overlap(playerTwo, powerups, collectPowerup, null, this);
    }
}

function update(time, delta) {
    pollGamepads();
    handleGamepadUi();
    if (openingActive || levelEnded || victoryPending || awaitingNextLevel || gamePaused || continuePending) return;

    const frameDelta = (Number.isFinite(delta) ? delta : 16.67) * getPlaytestTimeScale();
    playtestClockMs += frameDelta;
    const simTime = playtestClockMs;
    heatCalmAccumMs += frameDelta;
    if (heatCalmAccumMs >= 1000) {
        heatCalmAccumMs = 0;
        if (simTime - lastHeatDamageAt >= 1000) heatEvent('calmTick');
    }
    // Player movement
    let axes = getMovementAxes();
    let wantsBoost = isBoostHeld();
    if (!player || !player.active) { axes = { x: 0, y: 0 }; wantsBoost = false; }
    const gliding = shipGlide && simTime < shipGlide.until;
    if (!gliding) shipGlide = null;
    else { axes = { x: 0, y: 0 }; wantsBoost = false; }
    const wasBoosting = isBoosting;

    if (boostLocked && boostEnergy >= BOOST_REENGAGE_THRESHOLD) {
        boostLocked = false;
    }

    if (!wantsBoost && boostEnergy < BOOST_REENGAGE_THRESHOLD) {
        boostLocked = true;
    }

    isBoosting = wantsBoost && boostEnergy > 0 && (!boostLocked || wasBoosting);

    if (isBoosting && !wasBoosting && sfx && sfx.boostEngage) {
        sfx.boostEngage(player.x);
    }

    if (isBoosting) {
        boostEnergy = Math.max(0, boostEnergy - difficultyNumber('boostDrainPerSecond', BOOST_DRAIN_PER_SECOND) * (frameDelta / 1000));
        if (boostEnergy <= 0) {
            isBoosting = false;
            boostLocked = true;
        }
    }

    const boostTarget = isBoosting ? 1 : 0;
    const boostRate = isBoosting ? BOOST_RAMP_UP_PER_SECOND : BOOST_FADE_OUT_PER_SECOND;
    boostIntensity = approachValue(boostIntensity, boostTarget, boostRate * (frameDelta / 1000));
    updatePlayerAnimation(this, simTime);

    const move = playerMoveSpeed(boostIntensity);
    if (player && player.active && axes.y < 0 &&
        player.y + axes.y * move.boost * (frameDelta / 1000) <= shipHudMinY(player, this.cameras.main.scrollY)) axes.y = 0;
    const speed = move.speed;
    player.setVelocity(axes.x * speed, axes.y * speed);
    clampShipBelowHud(player, this.cameras.main.scrollY);
    // P2 uses arrow keys, Enter to fire and right Shift to boost. Their boost,
    // shield, weapon and spare ships are independent; the mission score is not.
    if (coopEnabled && playerTwo && playerTwo.active) {
        updateCoopPilot.call(this, playerTwo, coopState.p2, simTime, frameDelta);
        clampShipBelowHud(playerTwo, this.cameras.main.scrollY);
        keepCoopShipsOnScreen();
    }
    if (gliding) {
        driveGlideShip(player, shipGlide.p1);
        driveGlideShip(playerTwo, shipGlide.p2);
        if (glideArrived(player, shipGlide.p1) && glideArrived(playerTwo, shipGlide.p2)) shipGlide = null;
    }
    if (coopEnabled && coopState) { coopState.boostEnergy = boostEnergy; coopState.hasShield = hasShield; coopState.weaponLevel = weaponLevel; coopState.lives = lives; updateCoopText(); }
    updateBoostUi();
    updatePlayerFlightVisuals(player, simTime, frameDelta);
    updatePlayerFlightVisuals(playerTwo, simTime, frameDelta);
    updateShieldVisual(simTime);
    if (sfx && sfx.setEngine) sfx.setEngine(boostIntensity, player.x);

    if (boostIntensity > 0.12 && simTime >= nextBoostTrailAt) {
        createBoostTrail(this);
        nextBoostTrailAt = simTime + Phaser.Math.Linear(78, 32, boostIntensity);
    }

    updateLevelCamera(this, frameDelta);

    // Black-hole preview during late topdown (PR6).
    if (combatOrientation === 'up' && isProgressDrivenSegment() && gamePhase === 'waves' && !levelTransitioning) {
        const ld = getLevelDef(currentLevel);
        if (ld && ld.blackHole) {
            const bhCfg = Object.assign({}, BLACK_HOLE_DEFAULTS, ld.blackHole);
            const authoredPreviewAt = difficultyNumber('blackHolePreviewAtMs', 0);
            const previewAt = authoredPreviewAt > 0
                ? authoredPreviewAt
                : (Number.isFinite(bhCfg.previewAtMs) ? bhCfg.previewAtMs : 60000);
            if (levelProgressMs >= previewAt && !blackHolePreview) {
                blackHolePreview = true;
                blackHoleConfig = bhCfg;
                ensureBlackHoleVisuals(this);
            }
        }
    }

    if (gamePhase === 'waves' && !levelTransitioning) {
        // Timed weapon ranks expire during every wave segment, including
        // progress-free encounters. Boss fights pause the timer.
        tickSupernovaWeapons(this, frameDelta);
        const segmented = isSegmentedLevel();
        // Classic L1/L2 always progress; segmented levels only while isProgressDrivenSegment().
        const progressDriven = !segmented || isProgressDrivenSegment();
        if (progressDriven) {
            const durationMs = getActiveDurationMs();
            const progressMultiplier = Phaser.Math.Linear(
                1,
                difficultyNumber('boostProgressMultiplier', BOOST_LEVEL_PROGRESS_MULTIPLIER),
                boostIntensity
            );
            levelProgressMs = Math.min(
                durationMs,
                levelProgressMs + frameDelta * progressMultiplier
            );
            spawnScheduledPowerups.call(this);
            spawnScheduledPathWalls.call(this);
            spawnScheduledTerrain.call(this);
            updatePathDeadEndWarnings.call(this, frameDelta);
            const remainingMs = Math.max(0, durationMs - levelProgressMs);
            // Authored lead-in (L1: 5s): start the boss track before the boss
            // spawns. Idempotent — the director keeps an unchanged selection,
            // so the track runs seamlessly into startBossFight.
            if (levelFlow.shouldPreviewBossMusic(getLevelDef(currentLevel), remainingMs)) {
                syncLevelMusic('boss');
            }
            if (remainingMs <= 0) {
                if (segmented) {
                    finishLevelSegment(this, 'progressComplete');
                } else {
                    startBossFight.call(this);
                }
            }
        }
    } else if (gamePhase === 'boss') {
        clearPathDeadEndWarnings(this);
        updateBossFight.call(this, simTime, frameDelta);
        // Intro boss escape timeout (L3); no-op when bossEscapeTimeoutAt is 0.
        if (bossEscapeTimeoutAt > 0 && simTime >= bossEscapeTimeoutAt && boss && boss.active) {
            bossEscapes.call(this, 'timeout');
        }
    }

    // Black-hole gravity AFTER input velocity so pull sticks this frame (PR6).
    applyBlackHoleForces(this, frameDelta, simTime);
    updateHazardRings(this, simTime);
    drawBlackHoleVisuals(this, simTime);

    // Solid canyon walls: separate the ship out every frame (overlap alone lets you clip).
    resolvePlayerWallCollisions.call(this);

    // Shooting
    if (isFireHeld() && simTime > lastFired) {
        fireBullet.call(this, simTime);
    }
    if (coopEnabled && playerTwo && playerTwo.active && isCoopFireHeld() && simTime > (coopState.p2.lastFired || 0)) {
        fireBullet.call(this, simTime, playerTwo, coopState.p2);
    }
    updateLaserBursts(this, simTime);

    // Parallax starfield + drifting nebula
    drawBackgroundLayers(this, frameDelta, simTime);

    // FX quality tier (cheap FPS gate). Mobile/Fire stays low unless FPS is excellent.
    if (time >= fxQualityCheckAt) {
        fxQualityCheckAt = time + 2000;
        const fps = this.game && this.game.loop ? this.game.loop.actualFps : 60;
        if (fps < 48) fxQualityTier = 'low';
        else if (!mobilePerfMode && fps > 57) fxQualityTier = 'high';
        else if (mobilePerfMode && fps > 55) fxQualityTier = 'high';
    }

    // Cleanup (orientation-aware; pads tuned to match pre-PR1 horizontal culls).
    // Phaser 4 stores group members in a native Set. Set.entries is a method,
    // so an indexed walk never ran: shots stayed live offscreen until the
    // pool filled and the gun went silent.
    for (const b of bullets.children) {
        if (b.active && isOffscreen(b, 30)) releaseSprite(b);
    }

    updateProjectileTrails();

    for (const e of enemies.children) {
        if (!e.active) continue;
        updateEnemyMovement(e, frameDelta);
        maybeFireEnemyShot.call(this, e, simTime);
        updateEnemyAnimation(e, simTime, frameDelta);
        updateEnemyPose(e, simTime);
        if (e.damageVisual) {
            e.damageVisual.setPosition(e.x, e.y).setRotation(e.rotation);
            e.damageVisual.setAlpha(0.65 + Math.sin(simTime * 0.025) * 0.2);
        }
        if (isOffscreen(e, 40)) releaseSprite(e);
    }

    for (const b of enemyBullets.children) {
        if (!b.active) continue;
        if (b.sporeWeave) updateSporeWeave(b, simTime);
        if (b.tideSeeker) updateTideSeeker(b, frameDelta);
        if (b.isLobbed && b.body && Number.isFinite(b.lobGravity)) {
            const step = playtestStepSeconds(frameDelta, 0.008, 0.05);
            if (isVerticalScroll()) {
                b.setVelocityY(Math.min((b.body.velocity.y || 0) + b.lobGravity * step, 420));
            } else {
                b.setVelocityX(Math.max((b.body.velocity.x || 0) + b.lobGravity * step, -420));
            }
        }
        if (isOffscreen(b, 10)) releaseSprite(b);
    }

    for (const o of obstacles.children) {
        if (!o.active) continue;
        updateScrollVelocity(o);
        if (o.lightFrames) {
            // Offset each lens pulse / facet sweep using its existing tumble.
            const frame = Math.floor(simTime / 95 + Math.abs(o.body.angularVelocity)) % o.lightFrames;
            if (o.frame.name !== frame) o.setFrame(frame);
        }
        if (isOffscreen(o, 60)) releaseSprite(o);
    }

    if (walls) {
        for (const w of walls.children) {
            if (!w.active) continue;
            updateScrollVelocity(w);
            if (w.terrainLighting) w.terrainLighting.setPosition(w.x, w.y).setAlpha(w.alpha);
            // Pad covers the furthest terrain spawn (x = 910 + along, max
            // 975): staggered gate faces must survive until they scroll in,
            // not die on their birth frame. tests/terrain-spawn-range pins it.
            if (isOffscreen(w, 160)) releaseSprite(w);
        }
    }

    for (const p of powerups.children) {
        if (!p.active) continue;
        updateScrollVelocity(p);
        if (p.aura && p.aura.active) {
            p.aura.setPosition(p.x, p.y);
        }
        // Pad 90 matches the wall sweep: terrain-riding drops spawn at x=910
        // and must survive until they scroll in with their gate row.
        if (isOffscreen(p, 90)) releasePowerup(this, p);
    }
}

// Lowest legal ship-center Y in world coords: the fixed HUD strip (screen
// space: camera scroll plus the panel bottom) plus half the hull so the nose
// never tucks behind a panel. Walls and lanes are world space, so only the
// ships — the one element the player must always see — clamp here.
function shipHudMinY(ship, scrollY) {
    const strip = coopEnabled ? HUD_PANEL_BOTTOM : HUD_PANEL_BOTTOM_SOLO;
    return (Number.isFinite(scrollY) ? scrollY : 0) + strip + ((ship && ship.displayHeight) || 0) / 2;
}

// Backstop for teleports and debug placement: repair goes through body.reset
// (sprite and body move together); nudging the sprite alone desyncs the
// offset hitbox and the ship rebounds past the strip.
function clampShipBelowHud(ship, scrollY) {
    if (!ship || !ship.active || !ship.body) return;
    const top = shipHudMinY(ship, scrollY);
    if (ship.y < top) {
        const vx = ship.body.velocity ? ship.body.velocity.x : 0;
        ship.body.reset(ship.x, top);
        ship.body.setVelocity(vx, 0);
    }
}

// Section-transition glide: ships ease home on boss/wave entry instead of
// teleporting. Velocity-driven (never a position tween) so arcade physics
// stays authoritative; the advance clears all hostiles and the first wave or
// volley is >1s out, so the ~650ms handoff is always safe.
function beginShipGlide(p1Home, p2Home) {
    // Completion is arrival-based (physics pacing varies under load); the
    // timeout is a pure backstop so input can never stick off.
    shipGlide = { until: playtestClockMs + 5000, p1: p1Home, p2: p2Home };
}

function glideArrived(ship, home) {
    if (!ship || !ship.active || !home) return true;
    return Math.abs(home.x - ship.x) < 3 && Math.abs(home.y - ship.y) < 3;
}

function driveGlideShip(ship, home) {
    if (!ship || !ship.active || !ship.body || !home) return;
    const dx = home.x - ship.x;
    const dy = home.y - ship.y;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) { ship.setVelocity(0, 0); return; }
    ship.setVelocity(Phaser.Math.Clamp(dx * 12, -1000, 1000), Phaser.Math.Clamp(dy * 12, -1000, 1000));
}

function keepCoopShipsOnScreen() {
    if (!player || !player.active || !playerTwo || !playerTwo.active) return;
    // A shared camera can follow the midpoint, provided pilots cannot drift far
    // enough apart to put either outside the 600px view.
    const maxGap = 430;
    if (Math.abs(playerTwo.y - player.y) > maxGap) {
        playerTwo.y = player.y + Math.sign(playerTwo.y - player.y) * maxGap;
        if (playerTwo.body && playerTwo.body.updateFromGameObject) playerTwo.body.updateFromGameObject();
    }
}



function hitEnemy(bullet, enemy) {
    if (!bullet.active || !enemy.active || enemy.dying) return;

    const damage = bullet.damage || 1;
    const hitX = bullet.x;
    const hitY = bullet.y;
    const impactAngle = getProjectileImpactAngle(bullet);
    const impactKind = bullet.texture.key === 'spreadBullet' ? 'spread' : damage > 1 ? 'heavy' : 'single';
    releaseSprite(bullet);

    enemy.health = Math.max(0, (enemy.health || 1) - damage);
    shotsHit++;
    createWeaponImpact(this, hitX, hitY, impactKind, impactAngle);

    if (enemy.health > 0) {
        showEnemyArmorDamage(this, enemy);
        flashCombatTarget(this, enemy, damage > 1 ? 0x99ffff : 0xffffff, damage > 1 ? 70 : 48);
        sfx.spark(hitX);
        return;
    }

    destroyEnemy.call(this, enemy, { allowSplit: true, impactAngle, heavyShot: damage > 1 });
}

function getProjectileImpactAngle(projectile) {
    if (projectile && projectile.body && projectile.body.velocity) {
        const velocity = projectile.body.velocity;
        if (Math.abs(velocity.x) + Math.abs(velocity.y) > 1) {
            return Phaser.Math.RadToDeg(Math.atan2(velocity.y, velocity.x));
        }
    }
    return combatOrientation === 'up' ? -90 : 0;
}

function flashCombatTarget(scene, target, tint, duration) {
    if (!scene || !target || !target.active) return;
    const flashToken = (target.combatFlashToken || 0) + 1;
    target.combatFlashToken = flashToken;
    // clearTint restores MULTIPLY after the fill flash.
    target.setTint(tint).setTintMode(Phaser.TintModes.FILL);
    segmentScope.delay(scene, duration, () => {
        if (target.active && target.combatFlashToken === flashToken) target.clearTint();
    });
}

function destroyEnemy(enemy, options = {}) {
    if (!enemy || !enemy.active || enemy.dying) return;
    heatEvent('kill');

    const allowSplit = options.allowSplit !== false;
    const enemyX = enemy.x;
    const enemyY = enemy.y;
    const enemyType = enemy.enemyType;
    const shouldSplit = allowSplit && Boolean(enemy.splitsOnDeath);
    const killScore = Number.isFinite(enemy.killScore) ? enemy.killScore : REGULAR_KILL_SCORE;
    const boostAmount = Number.isFinite(options.boostAmount)
        ? options.boostAmount
        : (Number.isFinite(enemy.boostRefill)
            ? enemy.boostRefill
            : difficultyNumber('boostRefillOnKill', BOOST_REFILL_ON_KILL));
    const heavyEnemy = enemyType === 'splitter' || enemyType === 'mineDropper' || enemyType === 'orbiter';
    const explosionSize = heavyEnemy ? 46 : (enemyType === 'splitterDrone' ? 18 : 34);

    enemy.dying = true;
    if (heavyEnemy) createEnemyBreakup(this, enemy);
    releaseSprite(enemy);
    createExplosion(this, enemyX, enemyY, explosionSize, {
        palette: enemyType === 'splitter' ? 'red' : 'orange',
        ring: heavyEnemy || enemyType === 'regular',
        direction: options.impactAngle,
        spread: heavyEnemy ? 76 : 54,
        debris: heavyEnemy || options.heavyShot
    });
    if (heavyEnemy) {
        createExplosion(this, enemyX - 8, enemyY, 16, {
            palette: 'cyan', flash: false, direction: options.impactAngle, spread: 100
        });
        shakeCombatCamera(this, 100, 0.0022);
    }
    sfx.explosion(heavyEnemy ? 1.15 : 1, enemyX);

    enemiesKilled++;
    score += killScore;
    if (boostAmount > 0) {
        refillBoost(this, boostAmount, enemyX, enemyY);
        if (coopEnabled && coopState && coopState.p2 && playerTwo && playerTwo.active) {
            coopState.p2.boostEnergy = Math.min(BOOST_MAX, coopState.p2.boostEnergy + boostAmount);
            coopState.p2.boostLocked = false;
        }
    }
    updateScoreText();

    if (shouldSplit) {
        spawnSplitterDrones.call(this, enemyX, enemyY);
        triggerHitStop(this, 55);
    }
}

// Tempest Condenser: three shield gaps rotate on the simulation clock; only
// hits landing inside a gap arc damage the boss. The effect renderer draws
// the same angles from the same clock.
function condenserGapHit(scene, bossSprite, hitX, hitY) {
    const dx = hitX - bossSprite.x, dy = hitY - bossSprite.y;
    const turn = playtestNow(scene) * Math.PI * 2 / 6000;
    const hit = Math.atan2(dy, dx);
    for (let k = 0; k < 3; k++) {
        let d = Math.abs(hit - (turn + k * Math.PI * 2 / 3)) % (Math.PI * 2);
        if (d > Math.PI) d = Math.PI * 2 - d;
        if (d < Math.PI / 6) return true;
    }
    return false;
}

function hitBoss(bullet, bossSprite) {
    if (!bullet.active || !bossSprite.active || victoryPending) return;

    const damage = bullet.damage || 1;
    const hitX = bullet.x;
    const hitY = bullet.y;
    const impactAngle = getProjectileImpactAngle(bullet);
    const impactKind = bullet.texture.key === 'spreadBullet' ? 'spread' : damage > 1 ? 'heavy' : 'single';
    releaseSprite(bullet);
    shotsHit++;
    if (bossSprite.encounterState && bossSprite.encounterState.id === 'tempestCondenser'
        && !condenserGapHit(this, bossSprite, hitX, hitY)) {
        createExplosion(this, hitX, hitY, 6, { palette: 'cyan', flash: false });
        sfx.spark(hitX);
        return;
    }
    if (!NovaWingBosses.vulnerable(bossSprite.encounterState)) {
        createExplosion(this, hitX, hitY, 6, { palette: 'orange', flash: false });
        sfx.spark(hitX);
        return;
    }
    if (bossSprite.encounterState && bossSprite.encounterState.id === 'gardenEngine') {
        damageGardenEngine.call(this, bossSprite, hitX, hitY, damage, impactAngle, impactKind);
        return;
    }
    const gateFloor = bossPhaseDamageFloor();
    if (gateFloor > 0 && bossHealth <= gateFloor) {
        createExplosion(this, hitX, hitY, 6, { palette: 'orange', flash: false });
        sfx.spark(hitX);
        return;
    }
    bossHealth = Math.max(gateFloor, bossHealth - damage);
    if (bossHealth > 0) {
        updateBossPhase.call(this);
    }
    updateBossHealthBar();
    createWeaponImpact(this, hitX, hitY, impactKind, impactAngle);
    sfx.spark(hitX);

    flashCombatTarget(this, bossSprite, damage > 1 ? 0x99ffff : 0xffffff, damage > 1 ? 70 : 48);

    maybeResolveBossAfterDamage(this, bossSprite, 'bullet');
}

/**
 * Shared post-damage resolution for all boss damage sources (bullets, bombs, …).
 * Intro encounter escapes at escapeHpRatio; otherwise defeat at 0 HP.
 * @returns {boolean} true if the fight ended this call
 */
function damageGardenEngine(bossSprite, hitX, hitY, damage, impactAngle, impactKind) {
    const state = bossSprite.encounterState;
    const sections = (state && state.sections) || {};
    const dw = bossSprite.displayWidth;
    const dh = bossSprite.displayHeight;
    const left = bossSprite.x - dw / 2;
    const top = bossSprite.y - dh / 2;
    const rects = { mortar: [0, 0, 0.32, 0.35], lasher: [0, 0.35, 0.32, 0.30], battery: [0, 0.65, 0.32, 0.35] };
    let sectionHit = null;
    for (const name of ['mortar', 'lasher', 'battery']) {
        const section = sections[name];
        if (!section || section.destroyed) continue;
        const [rx, ry, rw, rh] = rects[name];
        if (hitX >= left + rx * dw && hitX <= left + (rx + rw) * dw &&
            hitY >= top + ry * dh && hitY <= top + (ry + rh) * dh) {
            sectionHit = name;
            break;
        }
    }
    if (sectionHit) {
        const section = sections[sectionHit];
        section.hp -= damage;
        createWeaponImpact(this, hitX, hitY, impactKind, impactAngle);
        sfx.spark(hitX);
        flashCombatTarget(this, bossSprite, 0x7dff6a, 48);
        if (section.hp <= 0) {
            section.destroyed = true;
            section.hp = 0;
            score += 500;
            createExplosion(this, hitX, hitY, 24, { palette: 'cyan', flash: true });
            showFloatingText(this, hitX, hitY - 30, sectionHit.toUpperCase() + ' DOWN  +500', '#7dff6a', {});
            sfx.explosion(0.8, hitX);
        }
        updateBossHealthBar();
        return;
    }
    const bodyDamage = bossPhase >= 3 ? damage * 2 : damage;
    bossHealth = Math.max(0, bossHealth - bodyDamage);
    if (bossHealth > 0) updateBossPhase.call(this);
    updateBossHealthBar();
    createWeaponImpact(this, hitX, hitY, impactKind, impactAngle);
    sfx.spark(hitX);
    flashCombatTarget(this, bossSprite, bodyDamage > 1 ? 0x99ffff : 0xffffff, bodyDamage > 1 ? 70 : 48);
    maybeResolveBossAfterDamage(this, bossSprite, 'bullet');
}

function maybeResolveBossAfterDamage(scene, bossSprite, reason) {
    if (!bossSprite || victoryPending || levelEnded) return false;

    if (resolveBossEncounterProfile(bossEncounterKey).outcome === 'escape') {
        const escapeRatio = Number.isFinite(bossSprite.escapeHpRatio)
            ? bossSprite.escapeHpRatio
            : null;
        if (Number.isFinite(escapeRatio)) {
            const maxH = bossMaxHealth || BOSS_MAX_HEALTH;
            if (maxH > 0 && bossHealth / maxH <= escapeRatio) {
                bossEscapes.call(scene, reason || 'hpThreshold');
                return true;
            }
        }
    }

    if (bossHealth <= 0) {
        defeatBoss.call(scene, bossSprite);
        return true;
    }
    return false;
}

function hitPlayer(ship, enemy) {
    // During i-frames the ship phases through contacts — do not grant free kills/score.
    if (!canApplyPlayerContactDamage(this, ship)) return;

    // Ramming a splitter still ruptures it into drones.
    destroyEnemy.call(this, enemy, { allowSplit: true });
    damagePlayer.call(this, ship);
}

function hitObstacle(ship, obstacle) {
    if (!canApplyPlayerContactDamage(this, ship)) return;

    const obstacleX = obstacle.x;
    const obstacleY = obstacle.y;
    releaseSprite(obstacle);
    createExplosion(this, obstacleX, obstacleY, 20, { palette: 'orange' });
    damagePlayer.call(this, ship);
}

function hitWall(playerSprite, wall) {
    // Collision is resolved in resolvePlayerWallCollisions; keep callback for safety.
    if (!wall || !wall.active || !playerSprite || !playerSprite.active) return;
    resolvePlayerAgainstWall.call(this, wall, canApplyPlayerContactDamage(this, playerSprite), playerSprite);
}

function resolvePlayerWallCollisions() {
    if (levelEnded || victoryPending || levelTransitioning) return;
    if ((!player || !player.active) && (!playerTwo || !playerTwo.active) || !walls) return;
    if (gamePhase !== 'waves') return;

    let scraped = false;
    if (player && player.active) {
        walls.getChildren().forEach(wall => {
            if (!wall || !wall.active || !wall.body) return;
            if (resolvePlayerAgainstWall.call(this, wall, false, player)) scraped = true;
        });
    }

    if (scraped && player && player.active && canApplyPlayerContactDamage(this, player)) {
        createExplosion(this, player.x + 18, player.y, 12, { palette: 'orange', flash: false });
        damagePlayer.call(this, player);
    }
    if (coopEnabled && playerTwo && playerTwo.active) {
        let p2Scraped = false;
        walls.getChildren().forEach(wall => {
            if (wall && wall.active && wall.body && resolvePlayerAgainstWall.call(this, wall, false, playerTwo)) p2Scraped = true;
        });
        if (p2Scraped && canApplyPlayerContactDamage(this, playerTwo)) damagePlayer.call(this, playerTwo);
    }
}

// The sprite is already at the separated position. Arcade postUpdate adds
// (position - prevFrame) to the sprite, so a stale prevFrame replays the nudge.
function commitShipBody(ship) {
    const body = ship && ship.body;
    if (!body) return;
    if (body.updateFromGameObject) body.updateFromGameObject();
    if (body.prev) body.prev.copy(body.position);
    if (body.prevFrame) body.prevFrame.copy(body.position);
}

/**
 * Push the player out of a solid wall AABB.
 * Returns true only for a hard front-face scrape (damage). Ceiling/floor bumps
 * separate without costing a life so corridors stay navigable.
 */
function resolvePlayerAgainstWall(wall, applyDamage, ship = player) {
    if (!ship || !ship.active || !ship.body || !wall || !wall.body || wall.canyonLipVisual) return false;
    // Spawn grace: a brand-new wall's pooled body still sits at its old
    // position until preUpdate syncs it. Skip separation and damage alike
    // on a stale body (L12/L13 lost a life at t=0 to one).
    if (typeof NovaWingWallSpawn !== 'undefined') {
        const nowFrame = typeof game !== 'undefined' && game.loop ? game.loop.frame : null;
        if (!NovaWingWallSpawn.isWallArmed(wall.spawnedFrame, nowFrame)) return false;
    }

    const pb = ship.body;
    const wb = wall.body;
    // Small pad so ship art (larger than the hitbox) does not sit inside crystal pixels.
    const pad = 5;
    const dx = pb.center.x - wb.center.x;
    const dy = pb.center.y - wb.center.y;
    const overlapX = pb.halfWidth + wb.halfWidth + pad - Math.abs(dx);
    const overlapY = pb.halfHeight + wb.halfHeight + pad - Math.abs(dy);
    if (overlapX <= 0 || overlapY <= 0) return false;

    // Separate along the axis of least penetration so corridors feel solid.
    let hardHit = false;
    const pushX = dx < 0 ? -overlapX : overlapX;
    const pushY = dy < 0 ? -overlapY : overlapY;
    const bounds = pb.world && pb.world.bounds;
    // An approaching block can pin a ship against the bottom/right boundary.
    // Prefer a separation that stays inside the arena over the shortest push.
    const fitsX = !bounds || (pb.center.x + pushX - pb.halfWidth >= bounds.x &&
        pb.center.x + pushX + pb.halfWidth <= bounds.right);
    const fitsY = !bounds || (pb.center.y + pushY - pb.halfHeight >= bounds.y &&
        pb.center.y + pushY + pb.halfHeight <= bounds.bottom);
    if (fitsX && (!fitsY || overlapX < overlapY)) {
        const push = pushX;
        ship.x += push;
        commitShipBody(ship);
        // Oncoming wall face (to the right of the ship) is the deadly scrape.
        // Require a real bite so grazing a corner does not chain-damage.
        if (push < 0 && overlapX > 6) hardHit = true;
        if (pb.velocity && ((push < 0 && pb.velocity.x > 0) || (push > 0 && pb.velocity.x < 0))) {
            ship.setVelocityX(0);
        }
    } else {
        const push = pushY;
        ship.y += push;
        commitShipBody(ship);
        // Floor/ceiling: separate only. Deep embeds (wrong route sealed) still hurt.
        if (overlapY > 22 && overlapX > 18) hardHit = true;
        if (pb.velocity && ((push < 0 && pb.velocity.y > 0) || (push > 0 && pb.velocity.y < 0))) {
            ship.setVelocityY(0);
        }
    }

    // A sealed corner may have no legal separation; never render the ship outside
    // the world while contact damage/next-frame separation resolves that case.
    if (bounds) {
        ship.x += Math.max(bounds.x + pb.halfWidth,
            Math.min(bounds.right - pb.halfWidth, pb.center.x)) - pb.center.x;
        ship.y += Math.max(bounds.y + pb.halfHeight,
            Math.min(bounds.bottom - pb.halfHeight, pb.center.y)) - pb.center.y;
        commitShipBody(ship);
    }
    if (applyDamage && hardHit) {
        createExplosion(this, ship.x + 18, ship.y, 12, { palette: 'orange', flash: false });
        damagePlayer.call(this, ship);
    }
    return hardHit;
}

function hitObstacleWithBullet(bullet, obstacle) {
    const hitX = bullet.x;
    const hitY = bullet.y;
    releaseSprite(bullet);
    createExplosion(this, hitX, hitY, 8);
    sfx.spark(hitX);
    applyApproachSpeed(obstacle, -185);
    updateScrollVelocity(obstacle);
}

function hitWallWithBullet(bullet, wall) {
    if (!bullet || !bullet.active || (wall && wall.canyonLipVisual)) return;
    const hitX = bullet.x;
    const hitY = bullet.y;
    releaseSprite(bullet);
    createExplosion(this, hitX, hitY, 6, { palette: 'cyan', flash: false });
    sfx.spark(hitX);
    if (wall && wall.active) {
        wall.setTint(0xffffff);
        segmentScope.delay(this, 40, () => {
            if (wall.active) {
                if (wall.isDangerWall) wall.setTint(0xff8899);
                else wall.clearTint();
            }
        });
    }
}

function hitPowerup(bullet, powerup) {
    if (!bullet || !bullet.active || !powerup || !powerup.active) return;
    const collector = bullet.ownerPlayer || player;
    releaseSprite(bullet);
    collectPowerup.call(this, collector, powerup);
}

function collectPowerup(playerSprite, powerup) {
    if (!powerup.active) return;

    const x = powerup.x;
    const y = powerup.y;
    const typeKey = powerup.powerupType || 'weapon';
    const type = POWERUP_TYPES[typeKey] || POWERUP_TYPES.weapon;
    releasePowerup(this, powerup);
    createExplosion(this, x, y, 22);
    if (playerSprite === player || !playerSprite) holdPlayerAnimation(this, PLAYER_ANIMATION_KEYS.powerup, PLAYER_POWERUP_POSE_MS);
    sfx.powerup(x);
    heatEvent('powerup');

    const collectorState = getCoopPilotState(playerSprite);
    if (collectorState && playerSprite !== player) {
        applyCoopPowerup(this, playerSprite, collectorState, type, x, y);
        return;
    }

    switch (type.key) {
        case 'shield':
            applyShieldPowerup(this, x, y);
            break;
        case 'repair':
            applyRepairPowerup(this, x, y);
            break;
        case 'boost':
            applyBoostPowerup(this, x, y);
            break;
        case 'bomb':
            applyBombPowerup(this, x, y);
            break;
        case 'laser':
            applyLaserPowerup(this, x, y);
            break;
        case 'torrent':
            applyTorrentPowerup(this, x, y);
            break;
        case 'phase':
            applyPhasePowerup(this, x, y);
            break;
        case 'weapon':
        default:
            applyWeaponPowerup(this, x, y);
            break;
    }
}

function applyCoopPowerup(scene, ship, state, type, x, y) {
    if (type.key === 'weapon') grantWeaponRank(state);
    else if (type.key === 'laser') grantLaserWeapon(state);
    else if (type.key === 'torrent') grantTorrentWeapon(state);
    else if (type.key === 'phase') grantPhaseCloak(scene, ship, state);
    else if (type.key === 'shield') state.hasShield = true;
    else if (type.key === 'repair') state.lives = Math.min(MAX_LIVES, state.lives + 1);
    else if (type.key === 'boost') { state.boostEnergy = BOOST_MAX; state.boostLocked = false; }
    else if (type.key === 'bomb') detonateScreenBomb(scene, x, y);
    showFloatingText(scene, x, y - 24, 'P' + state.id + ' ' + type.key.toUpperCase(), type.color);
    updateCoopText();
}

function weaponPowerDurationMs() {
    return Math.max(0, difficultyNumber('weaponPowerMs', 0));
}

function weaponLevelFromCharges(charges) {
    const extra = charges && charges.length ? charges.length : 0;
    return Phaser.Math.Clamp(1 + extra, 1, MAX_WEAPON_LEVEL);
}

function soonestWeaponChargeMs(charges) {
    if (!charges || !charges.length || weaponPowerDurationMs() <= 0) return 0;
    let soonest = charges[0];
    for (let i = 1; i < charges.length; i++) {
        if (charges[i] < soonest) soonest = charges[i];
    }
    return soonest;
}

function grantWeaponCharge(charges) {
    const duration = weaponPowerDurationMs();
    if (!(duration > 0) || !Array.isArray(charges)) return 'permanent';
    if (charges.length < MAX_WEAPON_LEVEL - 1) {
        charges.push(duration);
        return 'up';
    }
    let soonest = 0;
    for (let i = 1; i < charges.length; i++) {
        if (charges[i] < charges[soonest]) soonest = i;
    }
    charges[soonest] = duration;
    return 'held';
}

function decayWeaponCharges(charges, frameDelta) {
    if (!charges || !charges.length) return false;
    const step = Number.isFinite(frameDelta) ? frameDelta : 0;
    let dropped = false;
    let write = 0;
    for (let i = 0; i < charges.length; i++) {
        const left = charges[i] - step;
        if (left > 0) charges[write++] = left;
        else dropped = true;
    }
    charges.length = write;
    return dropped;
}

function syncWeaponChargesToLevel(charges, level) {
    const duration = weaponPowerDurationMs();
    if (!Array.isArray(charges) || !(duration > 0)) return;
    const expected = Math.max(0, Math.min(MAX_WEAPON_LEVEL, level) - 1);
    while (charges.length > expected) charges.pop();
    while (charges.length < expected) charges.push(duration);
}

function reconcileWeaponPower() {
    const duration = weaponPowerDurationMs();
    if (!(duration > 0)) {
        weaponCharges.length = 0;
        if (coopState && coopState.p2 && coopState.p2.weaponCharges) {
            coopState.p2.weaponCharges.length = 0;
        }
    } else {
        syncWeaponChargesToLevel(weaponCharges, weaponLevel);
        weaponLevel = weaponLevelFromCharges(weaponCharges);
        if (coopState) {
            coopState.weaponLevel = weaponLevel;
            if (coopState.p2) {
                if (!coopState.p2.weaponCharges) coopState.p2.weaponCharges = [];
                syncWeaponChargesToLevel(coopState.p2.weaponCharges, coopState.p2.weaponLevel);
                coopState.p2.weaponLevel = weaponLevelFromCharges(coopState.p2.weaponCharges);
            }
        }
    }
    if (typeof updateWeaponText === 'function') updateWeaponText();
    if (coopEnabled && typeof updateCoopText === 'function') updateCoopText();
}

function grantWeaponRank(state) {
    const personal = Boolean(state && state !== coopState);
    const charges = personal
        ? (state.weaponCharges || (state.weaponCharges = []))
        : weaponCharges;
    const grant = grantWeaponCharge(charges);
    if (grant === 'permanent') {
        if (personal) {
            const before = state.weaponLevel;
            state.weaponLevel = Math.min(MAX_WEAPON_LEVEL, before + 1);
            return state.weaponLevel > before ? 'up' : 'max';
        }
        const before = weaponLevel;
        if (weaponLevel < MAX_WEAPON_LEVEL) weaponLevel++;
        return weaponLevel > before ? 'up' : 'max';
    }
    if (personal) state.weaponLevel = weaponLevelFromCharges(charges);
    else weaponLevel = weaponLevelFromCharges(weaponCharges);
    return grant;
}

function grantLaserWeapon(personalState) {
    const personal = Boolean(personalState && personalState !== coopState);
    if (personal) {
        personalState.weaponLevel = MAX_WEAPON_LEVEL;
        if (!personalState.weaponCharges) personalState.weaponCharges = [];
        syncWeaponChargesToLevel(personalState.weaponCharges, MAX_WEAPON_LEVEL);
        personalState.topTierWeapon = 'laser';
        return;
    }
    weaponLevel = MAX_WEAPON_LEVEL;
    syncWeaponChargesToLevel(weaponCharges, MAX_WEAPON_LEVEL);
    topTierWeapon = 'laser';
    if (coopState) {
        coopState.weaponLevel = weaponLevel;
        coopState.topTierWeapon = 'laser';
    }
}

function applyLaserPowerup(scene, x, y) {
    grantLaserWeapon(null);
    updateWeaponText();
    showFloatingText(scene, x, y - 24, 'LASER', POWERUP_TYPES.laser.color);
}

function grantTorrentWeapon(personalState) {
    const personal = Boolean(personalState && personalState !== coopState);
    if (personal) {
        personalState.weaponLevel = MAX_WEAPON_LEVEL;
        if (!personalState.weaponCharges) personalState.weaponCharges = [];
        syncWeaponChargesToLevel(personalState.weaponCharges, MAX_WEAPON_LEVEL);
        personalState.topTierWeapon = 'torrent';
        return;
    }
    weaponLevel = MAX_WEAPON_LEVEL;
    syncWeaponChargesToLevel(weaponCharges, MAX_WEAPON_LEVEL);
    topTierWeapon = 'torrent';
    if (coopState) {
        coopState.weaponLevel = weaponLevel;
        coopState.topTierWeapon = 'torrent';
    }
}

function applyTorrentPowerup(scene, x, y) {
    grantTorrentWeapon(null);
    updateWeaponText();
    showFloatingText(scene, x, y - 24, 'TORRENT', POWERUP_TYPES.torrent.color);
}

function grantPhaseCloak(scene, ship, personalState) {
    const now = scene ? playtestNow(scene) : playtestClockMs;
    const until = now + PHASE_CLOAK_MS;
    if (personalState && personalState !== coopState) {
        personalState.invulnerableUntil = Math.max(personalState.invulnerableUntil || 0, until);
        personalState.phaseUntil = Math.max(personalState.phaseUntil || 0, until);
        return;
    }
    playerInvulnerableUntil = Math.max(playerInvulnerableUntil, until);
    playerPhaseUntil = Math.max(playerPhaseUntil, until);
    if (coopState) coopState.invulnerableUntil = playerInvulnerableUntil;
}

function applyPhasePowerup(scene, x, y) {
    grantPhaseCloak(scene, player, null);
    updateStatusText();
    showFloatingText(scene, x, y - 24, 'PHASE CLOAK', POWERUP_TYPES.phase.color);
}

function applyWeaponPowerup(scene, x, y) {
    const before = weaponLevel;
    const grant = grantWeaponRank(null);
    if (coopState) coopState.weaponLevel = weaponLevel;
    updateWeaponText();
    if (grant === 'max') {
        awardPowerupScore(scene, x, y, POWERUP_SCORE_BONUS);
        return;
    }
    const label = weaponLevel > before ? 'WEAPON UP' : 'WEAPON HELD';
    showFloatingText(scene, x, y - 24, label, POWERUP_TYPES.weapon.color);
}

function tickSupernovaWeapons(scene, frameDelta) {
    if (weaponPowerDurationMs() <= 0) return;
    if (decayWeaponCharges(weaponCharges, frameDelta)) {
        const next = weaponLevelFromCharges(weaponCharges);
        if (next < weaponLevel) {
            weaponLevel = next;
            if (coopState) coopState.weaponLevel = weaponLevel;
            if (player && player.active) {
                showFloatingText(scene, player.x, player.y - 36, 'WEAPON FADED', '#ff8877');
            }
        }
    }
    if (coopEnabled && coopState && coopState.p2) {
        const partner = coopState.p2;
        if (!partner.weaponCharges) partner.weaponCharges = [];
        if (decayWeaponCharges(partner.weaponCharges, frameDelta)) {
            const next = weaponLevelFromCharges(partner.weaponCharges);
            if (next < partner.weaponLevel) {
                partner.weaponLevel = next;
                if (playerTwo && playerTwo.active) {
                    showFloatingText(scene, playerTwo.x, playerTwo.y - 36, 'WEAPON FADED', '#ff8877');
                }
            }
        }
    }
    updateWeaponText();
    if (coopEnabled) updateCoopText();
}

function applyShieldPowerup(scene, x, y) {
    if (hasShield) {
        awardPowerupScore(scene, x, y, POWERUP_SCORE_BONUS);
        showFloatingText(scene, x, y - 44, 'SHIELD FULL', POWERUP_TYPES.shield.color);
        return;
    }

    hasShield = true;
    if (coopState) coopState.hasShield = true;
    updateStatusText();
    updateShieldVisual(playtestNow(scene));
    showFloatingText(scene, x, y - 24, 'SHIELD', POWERUP_TYPES.shield.color);
}

function applyRepairPowerup(scene, x, y) {
    if (lives >= MAX_LIVES) {
        awardPowerupScore(scene, x, y, POWERUP_SCORE_BONUS);
        showFloatingText(scene, x, y - 44, 'LIVES FULL', POWERUP_TYPES.repair.color);
        return;
    }

    lives++;
    if (coopState) coopState.lives = lives;
    updateLivesText();
    showFloatingText(scene, x, y - 24, 'REPAIR +1', POWERUP_TYPES.repair.color);
}

function applyBoostPowerup(scene, x, y) {
    const previousBoost = boostEnergy;
    refillBoost(scene, BOOST_MAX, x, y);
    boostLocked = false;
    if (coopState) { coopState.boostEnergy = boostEnergy; coopState.boostLocked = boostLocked; }

    if (previousBoost >= BOOST_MAX) {
        awardPowerupScore(scene, x, y, Math.floor(POWERUP_SCORE_BONUS * 0.6));
        showFloatingText(scene, x, y - 44, 'BOOST FULL', POWERUP_TYPES.boost.color);
        return;
    }

    showFloatingText(scene, x, y - 24, 'BOOST PACK', POWERUP_TYPES.boost.color);
}

function applyBombPowerup(scene, x, y) {
    showFloatingText(scene, x, y - 24, 'BOMB', POWERUP_TYPES.bomb.color);
    sfx.bomb(x);
    detonateScreenBomb(scene, x, y);
    triggerHitStop(scene, 75);
}

function awardPowerupScore(scene, x, y, amount) {
    score += amount;
    updateScoreText();
    showFloatingText(scene, x, y - 24, '+' + amount, '#ffe66d');
}

function detonateScreenBomb(scene, originX, originY) {
    createExplosion(scene, originX, originY, 48, { palette: 'orange', ring: true });
    createExplosion(scene, 400, 300, 80, { palette: 'cyan', ring: true });
    flashVignette(scene, 0xffcc55, 0.35);
    sfx.explosion(1.15, originX);

    // Snapshot first so newly spawned splitter drones are not re-processed mid-bomb.
    const liveEnemies = enemies.getChildren().filter(enemy => (
        enemy.active && !enemy.dying && !isOffscreen(enemy, 20)
    ));
    liveEnemies.forEach(enemy => {
        // Bomb vaporises the whole cluster — no post-death split clutter.
        destroyEnemy.call(scene, enemy, {
            allowSplit: false,
            boostAmount: Math.floor(difficultyNumber('boostRefillOnKill', BOOST_REFILL_ON_KILL) * 0.5)
        });
    });

    obstacles.getChildren().forEach(obstacle => {
        if (!obstacle.active) return;
        if (isOffscreen(obstacle, 20)) return;

        const obstacleX = obstacle.x;
        const obstacleY = obstacle.y;
        releaseSprite(obstacle);
        createExplosion(scene, obstacleX, obstacleY, 18, { palette: 'orange' });
    });

    enemyBullets.getChildren().forEach(bullet => {
        if (!bullet.active) return;
        createExplosion(scene, bullet.x, bullet.y, 8, { palette: 'red', flash: false });
        releaseSprite(bullet);
    });

    if (boss && boss.active && gamePhase === 'boss' && NovaWingBosses.vulnerable(boss.encounterState)) {
        const bombDamage = 28;
        bossHealth = Math.max(bossPhaseDamageFloor(), bossHealth - bombDamage);
        if (bossHealth > 0) {
            updateBossPhase.call(scene);
        }
        updateBossHealthBar();
        createExplosion(scene, boss.x - 40, boss.y, 40, { palette: 'cyan', ring: true });
        boss.setTint(0xffffff);
        const hitBoss = boss;
        segmentScope.delay(scene, 80, () => {
            if (hitBoss.active) hitBoss.clearTint();
        });
        maybeResolveBossAfterDamage(scene, boss, 'bomb');
    }

    updateScoreText();
}

function hitEnemyBulletWithObstacle(enemyBullet, wall) {
    if (!enemyBullet || !enemyBullet.active || (wall && wall.canyonLipVisual)) return;
    // Boss laser spans the playfield; do not let a single asteroid cancel it.
    if (enemyBullet.isBossLaser) return;

    const hitX = enemyBullet.x;
    createExplosion(this, hitX, enemyBullet.y, 6);
    releaseSprite(enemyBullet);
    sfx.spark(hitX);
}

function hitPlayerShot(ship, enemyBullet) {
    if (enemyBullet.isBossLaser) {
        const now = playtestNow(this);
        if (now < (enemyBullet.nextHitEffectAt || 0)) return;
        enemyBullet.nextHitEffectAt = now + 220;
        createExplosion(this, ship.x + 24, ship.y, 12);
        damagePlayer.call(this, ship);
        return;
    }

    releaseSprite(enemyBullet);
    createExplosion(this, ship.x + 24, ship.y, 12);
    damagePlayer.call(this, ship);
}

function hitBossCollision(ship, bossSprite) {
    if (!bossSprite.active) return;
    if (!canApplyPlayerContactDamage(this, ship)) return;
    createExplosion(this, ship.x + 34, ship.y, 18);
    damagePlayer.call(this, ship);
}

function canApplyPlayerContactDamage(scene, ship = player) {
    if (levelEnded || victoryPending) return false;
    if (!scene || !scene.time) return false;
    const state = getCoopPilotState(ship);
    return playtestNow(scene) >= (ship === player ? playerInvulnerableUntil : (state ? state.invulnerableUntil : 0));
}

function damagePlayer(ship = player) {
    if (levelEnded || victoryPending || continuePending) return;

    const state = getCoopPilotState(ship);
    if (!ship || !ship.active || !state) return;

    const now = playtestNow(this);
    if (now < (ship === player ? playerInvulnerableUntil : state.invulnerableUntil)) return;
    const cooldown = isPlaytestBotSession()
        ? PLAYTEST_BOT_DAMAGE_COOLDOWN_MS
        : difficultyNumber('playerIFramesMs', PLAYER_DAMAGE_COOLDOWN_MS);
    state.invulnerableUntil = now + cooldown;
    if (ship === player) playerInvulnerableUntil = state.invulnerableUntil;

    if (ship === player) state.hasShield = hasShield;
    if (ship === player) state.lives = lives;
    if (state.hasShield) {
        state.hasShield = false;
        if (ship === player) { hasShield = false; updateStatusText(); updateShieldVisual(now); }
        createExplosion(this, ship.x + 20, ship.y, 22, { palette: 'cyan', ring: true });
        sfx.shieldBreak(ship.x);
        rumblePilot(ship === playerTwo ? 2 : 1, 140, 0.32, 0.18);
        flashVignette(this, 0x55ffaa, 0.28);
        showFloatingText(this, ship.x, ship.y - 36, 'P' + state.id + ' SHIELD BREAK', '#55ffaa');
        ship.setTint(0x55ffaa);
        this.time.delayedCall(140, () => {
            if (ship.active) ship.setTint(ship === playerTwo ? 0xffa6e7 : 0xffffff);
        });
        heatEvent('hurt');
        return;
    }

    sfx.damage(ship.x);
    rumblePilot(ship === playerTwo ? 2 : 1, 220, 0.72, 0.48);
    createExplosion(this, ship.x + 16, ship.y, 16, { palette: 'red' });
    flashVignette(this, 0xff3355, 0.4);

    state.lives--;
    if (ship === player) { lives = state.lives; updateLivesText(); }
    heatEvent(state.lives <= 0 ? 'death' : 'hurt');
    updateCoopText();

    ship.setTint(0xff0000);
    this.time.delayedCall(130, () => {
        if (ship.active) ship.setTint(ship === playerTwo ? 0xffa6e7 : 0xffffff);
    });

    if (state.lives <= 0) {
        if (coopEnabled && hasAnyCoopPilotAlive()) {
            ship.disableBody(true, true);
            updateCoopText();
            showFloatingText(this, 400, 170, 'P' + state.id + ' DOWN — PARTNER CONTINUES', '#ff8899', { screenSpace: true });
            return;
        }
        if (tryArcadeContinue(this)) return;
        if (ship === player) holdPlayerAnimation(this, PLAYER_ANIMATION_KEYS.gameOver, Infinity);
        musicDirector.stop();
        sfx.gameOver();
        endLevel.call(this, 'GAME OVER', '#ff5555', {
            skipLeaderboard: !isLeaderboardEligibleSession(),
            scope: getLevelLeaderboardScope(currentLevel)
        });
    } else {
        holdPlayerAnimation(this, PLAYER_ANIMATION_KEYS.hit, PLAYER_HIT_POSE_MS);
    }
}

function resolveCoopEnabledAtBoot() {
    try { return new URLSearchParams(window.location.search || '').get('coop') === '1'; }
    catch (error) { return false; }
}

function createCoopPilotState(ship, id, pilotLives) {
    return { id, ship, lives: pilotLives, weaponLevel: 1, weaponCharges: [], hasShield: false,
        topTierWeapon: 'spread', activeUntil: 0, readyAt: 0,
        boostEnergy: BOOST_MAX, boostLocked: false, boostIntensity: 0,
        invulnerableUntil: 0, lastFired: 0, shots: 0 };
}

function getCoopPilotState(ship) {
    if (!coopState || !ship) return null;
    return ship === player ? coopState : (ship === playerTwo ? coopState.p2 : null);
}

function hasAnyCoopPilotAlive() {
    return [player, playerTwo].some(ship => {
        const state = getCoopPilotState(ship);
        return state && state.lives > 0 && ship && ship.active;
    });
}

function getCoopMovementAxes() {
    const gp = getGamepadPilotAxes(2);
    return combineAxes(
        (heldP2MoveInputs.has('right') ? 1 : 0) - (heldP2MoveInputs.has('left') ? 1 : 0),
        (heldP2MoveInputs.has('down') ? 1 : 0) - (heldP2MoveInputs.has('up') ? 1 : 0),
        gp.x,
        gp.y
    );
}

function playerMoveSpeed(intensity) {
    const scale = difficultyNumber('playerSpeedScale', 1);
    const cruise = scaleUnit(BASE_PLAYER_SPEED, scale);
    const boost = scaleUnit(BOOST_PLAYER_SPEED, scale);
    return {
        cruise: cruise,
        boost: boost,
        speed: Phaser.Math.Linear(cruise, boost, intensity)
    };
}

function worldScrollSpeed() {
    return scaleUnit(WALL_SCROLL_SPEED, difficultyNumber('scrollSpeedScale', 1));
}

function bossMoveSpeed(base) {
    return scaleUnit(base, difficultyNumber('bossMoveScale', 1));
}

function playerShotLockMs(baseMs) {
    return playerFireDelayMs(baseMs, difficultyNumber('playerFireDelayScale', 1));
}

function isCoopFireHeld() {
    const scene = getActiveScene();
    const enterHeld = Boolean(scene && scene.input.keyboard && scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).isDown);
    return enterHeld || isGamepadFireHeld(2);
}

function updateCoopPilot(ship, state, time, frameDelta) {
    const axes = (shipGlide && time < shipGlide.until) ? { x: 0, y: 0 } : getCoopMovementAxes();
    // Browser key events expose left/right shift through code; use the held input
    // set so P1's Left Shift never accelerates P2.
    const wantsBoost = heldBoostInputs.has('ShiftRight') || isGamepadBoostHeld(2);
    if (state.boostLocked && state.boostEnergy >= BOOST_REENGAGE_THRESHOLD) state.boostLocked = false;
    if (!wantsBoost && state.boostEnergy < BOOST_REENGAGE_THRESHOLD) state.boostLocked = true;
    const boosting = wantsBoost && state.boostEnergy > 0 && !state.boostLocked;
    if (boosting) state.boostEnergy = Math.max(0, state.boostEnergy - difficultyNumber('boostDrainPerSecond', BOOST_DRAIN_PER_SECOND) * frameDelta / 1000);
    state.boostIntensity = approachValue(state.boostIntensity, boosting ? 1 : 0,
        (boosting ? BOOST_RAMP_UP_PER_SECOND : BOOST_FADE_OUT_PER_SECOND) * frameDelta / 1000);
    const move = playerMoveSpeed(state.boostIntensity);
    const speed = move.speed;
    // Predicted gate: stop before crossing the HUD strip, never a frame past.
    const p2Scene = getActiveScene();
    const p2ScrollY = p2Scene && p2Scene.cameras ? p2Scene.cameras.main.scrollY : 0;
    if (axes.y < 0 && ship.y + axes.y * move.boost * (frameDelta / 1000) <= shipHudMinY(ship, p2ScrollY)) axes.y = 0;
    ship.setVelocity(axes.x * speed, axes.y * speed);
    updateCoopPilotAnimation(ship, state);
}

function updateCoopPilotAnimation(ship, state) {
    if (combatOrientation === 'up') { ensureVerticalPlayerTexture(ship); return; }
    const next = state.boostIntensity > 0.2 ? PLAYER_ANIMATION_KEYS.boost : PLAYER_ANIMATION_KEYS.flight;
    ship.play(next, true);
    applyPlayerShipSize(ship);
}

function weaponRank(pilotState) {
    if (pilotState && pilotState !== coopState) return pilotState.weaponLevel || 1;
    return weaponLevel;
}

function topTierSelected(pilotState) {
    const id = (pilotState && pilotState !== coopState) ? pilotState.topTierWeapon : topTierWeapon;
    return TOP_TIER_WEAPONS.includes(id) ? id : 'spread';
}

function activeWeaponId(pilotState) {
    const rank = weaponRank(pilotState);
    if (rank >= MAX_WEAPON_LEVEL) return topTierSelected(pilotState);
    return rank >= 2 ? 'twin' : 'single';
}

function laserSlot(pilotState) {
    if (pilotState && pilotState !== coopState) return pilotState;
    return laserState;
}

function laserRechargeRemainingMs(slot) {
    const state = slot || laserState;
    const now = playtestClockMs;
    if (now < state.activeUntil) return 0;
    return Math.max(0, state.readyAt - now);
}

function laserHudMs(pilotState, slot) {
    if (activeWeaponId(pilotState) !== 'laser') return 0;
    return laserRechargeRemainingMs(slot);
}

function cycleTopTierWeapon(pilotState) {
    const scene = getActiveScene();
    if (weaponRank(pilotState) < MAX_WEAPON_LEVEL) {
        if (scene) showFloatingText(scene, 400, 150, 'REACH SPREAD TO SWITCH', '#ffcc55', { screenSpace: true });
        return false;
    }
    const current = topTierSelected(pilotState);
    const index = Math.max(0, TOP_TIER_WEAPONS.indexOf(current));
    const next = TOP_TIER_WEAPONS[(index + 1) % TOP_TIER_WEAPONS.length];
    if (pilotState && pilotState !== coopState) pilotState.topTierWeapon = next;
    else {
        topTierWeapon = next;
        if (coopState) coopState.topTierWeapon = next;
    }
    if (scene) {
        const ship = pilotState && pilotState.ship ? pilotState.ship : player;
        const x = ship && ship.active ? ship.x : 400;
        const y = ship && ship.active ? ship.y - 28 : 160;
        showFloatingText(scene, x, y, next === 'laser' ? 'LASER' : next === 'torrent' ? 'TORRENT' : 'SPREAD', '#66f6ff');
    }
    if (typeof updateWeaponText === 'function') updateWeaponText();
    if (coopEnabled && typeof updateCoopText === 'function') updateCoopText();
    return true;
}

function startLaserBurst(time, shooter, pilotState) {
    if (!shooter || !shooter.active) return;
    const slot = laserSlot(pilotState);
    if (time < slot.activeUntil || time < slot.readyAt) return;
    slot.activeUntil = time + LASER_MELT_MS;
    slot.readyAt = slot.activeUntil + playerShotLockMs(LASER_RECHARGE_MS);
    if (sfx && sfx.bomb) sfx.bomb(shooter.x);
    updateWeaponText();
    if (coopEnabled) updateCoopText();
}

function meltOnScreenEnemies(scene) {
    if (!enemies || !enemies.getChildren) return;
    const live = enemies.getChildren().filter(enemy => (
        enemy.active && !enemy.dying && !isOffscreen(enemy, 0)
    ));
    live.forEach(enemy => {
        createWeaponImpact(scene, enemy.x, enemy.y, 'laser', combatOrientation === 'up' ? -90 : 0);
        destroyEnemy.call(scene, enemy, { allowSplit: false, boostAmount: 0 });
    });
}

function updateLaserBursts(scene, simTime) {
    const now = Number.isFinite(simTime) ? simTime : playtestClockMs;
    const bursts = [];
    if (laserState.activeUntil > now && player && player.active) bursts.push(player);
    const partner = coopEnabled && coopState && coopState.p2;
    if (partner && partner.activeUntil > now && playerTwo && playerTwo.active) bursts.push(playerTwo);
    if (!bursts.length) {
        if (laserGraphics) laserGraphics.clear();
        return;
    }
    if (!laserGraphics || laserGraphics.scene !== scene) {
        laserGraphics = scene.add.graphics().setDepth(8).setScrollFactor(0);
    }
    const gfx = laserGraphics;
    gfx.clear();
    gfx.fillStyle(0x66f6ff, 0.08);
    gfx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    const cam = scene.cameras && scene.cameras.main;
    const scrollX = cam ? cam.scrollX : 0;
    const scrollY = cam ? cam.scrollY : 0;
    bursts.forEach(ship => {
        const x = ship.x - scrollX;
        const y = ship.y - scrollY;
        const vertical = isVerticalScroll();
        gfx.lineStyle(14, 0x7ef6ff, 0.28);
        gfx.lineBetween(x, y, vertical ? x : GAME_WIDTH, vertical ? 0 : y);
        gfx.lineStyle(3, 0xffffff, 0.92);
        gfx.lineBetween(x, y, vertical ? x : GAME_WIDTH, vertical ? 0 : y);
    });
    meltOnScreenEnemies(scene);
}

function fireBullet(time, shooter = player, pilotState = null) {
    if (!shooter || !shooter.active) return;
    if (activeWeaponId(pilotState) === 'laser') {
        startLaserBurst.call(this, time, shooter, pilotState);
        return;
    }
    if (activeWeaponId(pilotState) === 'torrent') {
        fireTorrentLances.call(this, time, shooter, pilotState);
        return;
    }
    const muzzle = getPlayerMuzzleAnchor(shooter);
    const currentWeapon = pilotState ? pilotState.weaponLevel : weaponLevel;
    const fired = [];

    if (combatOrientation === 'up') {
        // Vertical table (L3 top-down): fire toward top of screen (−Y).
        fired.push(launchBullet(muzzle.x, muzzle.y, 0, -690, currentWeapon >= 3 ? 'heavyBullet' : 'bullet', shooter));
        if (currentWeapon >= 2) {
            fired.push(launchBullet(muzzle.x - 16, muzzle.y + 6, 0, -650, 'spreadBullet', shooter));
            fired.push(launchBullet(muzzle.x + 16, muzzle.y + 6, 0, -650, 'spreadBullet', shooter));
        }
        if (currentWeapon >= 3) {
            fired.push(launchBullet(muzzle.x - 6, muzzle.y + 10, -150, -630, 'spreadBullet', shooter));
            fired.push(launchBullet(muzzle.x + 6, muzzle.y + 10, 150, -630, 'spreadBullet', shooter));
        }
    } else {
        // Horizontal (L1/L2): fire +X from the nose.
        const bulletX = muzzle.x;
        fired.push(launchBullet(bulletX, muzzle.y, 690, 0, currentWeapon >= 3 ? 'heavyBullet' : 'bullet', shooter));
        if (currentWeapon >= 2) {
            fired.push(launchBullet(bulletX - 6, muzzle.y - 16, 650, 0, 'spreadBullet', shooter));
            fired.push(launchBullet(bulletX - 6, muzzle.y + 16, 650, 0, 'spreadBullet', shooter));
        }
        if (currentWeapon >= 3) {
            fired.push(launchBullet(bulletX - 10, muzzle.y - 6, 630, -150, 'spreadBullet', shooter));
            fired.push(launchBullet(bulletX - 10, muzzle.y + 6, 630, 150, 'spreadBullet', shooter));
        }
    }

    const firedCount = fired.filter(Boolean).length;
    if (firedCount > 0) {
        shotsFired += firedCount;
        if (pilotState) pilotState.shots += firedCount;
        else if (coopState) coopState.shots += firedCount;
        sfx.shoot(currentWeapon, muzzle.x);
        const flash = getPlayerNoseFlashAnchor(muzzle);
        createMuzzleFlash(this, flash.x, flash.y, currentWeapon);
        const lockMs = playerShotLockMs(currentWeapon >= 3 ? 150 : 125);
        if (pilotState) pilotState.lastFired = time + lockMs;
        else lastFired = time + lockMs;
    }
}

// Torrent: third top-tier weapon. Three heavy lances in a tight line —
// single-lane boss damage instead of Spread's fan. Same fire path and
// per-pilot cooldown as the other top-tier guns; no recharge gate.
function fireTorrentLances(time, shooter, pilotState = null) {
    const muzzle = getPlayerMuzzleAnchor(shooter);
    const fired = [];
    if (combatOrientation === 'up') {
        fired.push(launchBullet(muzzle.x - 10, muzzle.y, -30, -780, 'heavyBullet', shooter));
        fired.push(launchBullet(muzzle.x, muzzle.y, 0, -800, 'heavyBullet', shooter));
        fired.push(launchBullet(muzzle.x + 10, muzzle.y, 30, -780, 'heavyBullet', shooter));
    } else {
        fired.push(launchBullet(muzzle.x, muzzle.y - 10, 780, -30, 'heavyBullet', shooter));
        fired.push(launchBullet(muzzle.x, muzzle.y, 800, 0, 'heavyBullet', shooter));
        fired.push(launchBullet(muzzle.x, muzzle.y + 10, 780, 30, 'heavyBullet', shooter));
    }
    fired.forEach(bullet => { if (bullet) bullet.setTint(0x7dffea); });
    const firedCount = fired.filter(Boolean).length;
    if (firedCount > 0) {
        shotsFired += firedCount;
        if (pilotState) pilotState.shots += firedCount;
        else if (coopState) coopState.shots += firedCount;
        sfx.shoot(MAX_WEAPON_LEVEL, muzzle.x);
        const flash = getPlayerNoseFlashAnchor(muzzle);
        createMuzzleFlash(this, flash.x, flash.y, MAX_WEAPON_LEVEL);
        const lockMs = playerShotLockMs(TORRENT_COOLDOWN_MS);
        if (pilotState) pilotState.lastFired = time + lockMs;
        else lastFired = time + lockMs;
    }
}

function launchBullet(x, y, velocityX, velocityY, textureKey, owner = player) {
    const bullet = bullets.get(x, y, textureKey);
    if (!bullet) return null;

    bullet.setTexture(textureKey);
    activateSprite(bullet, x, y);
    const shotScale = difficultyNumber('playerShotSpeedScale', 1);
    bullet.setVelocity(scaleUnit(velocityX, shotScale), scaleUnit(velocityY, shotScale));
    bullet.setDepth(2);
    bullet.setRotation(Math.atan2(velocityY, velocityX));
    // Slightly smaller than the glow so hits line up with the bright core.
    bullet.body.setSize(bullet.width * 0.72, bullet.height * 0.7, true);
    bullet.damage = textureKey === 'heavyBullet' ? 2 : 1;
    bullet.ownerPlayer = owner;
    return bullet;
}

function beginWaveCombat(scene, delayMs) {
    scheduleNextEnemyWave(scene, delayMs);
    beginWeaponHunt(scene);
}

function scheduleNextEnemyWave(scene, delayMs) {
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;
    if (!getLevelWavePatterns().length) return; // [] / unknown keys → no waves

    scene.enemySpawnEvent = segmentScope.delay(scene, delayMs, () => {
        if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;

        spawnEnemyWave.call(scene);
        if (getLevelWavePatterns().length) {
            scheduleNextEnemyWave(scene, nextWaveDelayMs());
        }
    });
}

function nextWaveDelayMs() {
    // Modes scale the authored segment interval (gate breathers included)
    // instead of replacing it; tuned per-mode absolutes pin the scale to 1.
    const intervalScale = difficultyNumber('waveIntervalScale', 1);
    const min = Math.round(difficultyNumber('waveIntervalMinMs', WAVE_INTERVAL_MIN_MS) * intervalScale);
    const max = Math.max(min, Math.round(difficultyNumber('waveIntervalMaxMs', WAVE_INTERVAL_MAX_MS) * intervalScale));
    let delay;
    if (!difficultyFlag('randomWaves', false)) {
        delay = Phaser.Math.Between(min, max);
    } else {
        // Clump, then a gap, so Supernova waves do not arrive on a metronome.
        const bounds = clumpedWaveBounds(min, max,
            difficultyNumber('waveClumpMinScale', 0.55),
            difficultyNumber('waveClumpMaxScale', 1.35));
        delay = Phaser.Math.Between(bounds.min, bounds.max);
    }
    // Hot runs pack waves tighter; cold runs breathe. Bounded ±15%.
    return Math.max(240, Math.round(delay / heatIntensity()));
}

function spawnEnemyWave() {
    const levelPatterns = getLevelWavePatterns();
    if (!levelPatterns.length) return;
    const randomWaves = difficultyFlag('randomWaves', false);
    const availablePatterns = randomWaves
        ? levelPatterns
        : levelPatterns.filter(pattern => pattern.key !== lastWavePatternKey);
    const pattern = Phaser.Utils.Array.GetRandom(availablePatterns.length ? availablePatterns : levelPatterns);
    if (!pattern || typeof pattern.spawn !== 'function') return;
    lastWavePatternKey = pattern.key;
    pattern.spawn(this);
    maybeSpawnRearHunter(this);
    if (!randomWaves || levelPatterns.length < 2
        || !rollsWaveOverlap(gameplayRandom(), difficultyNumber('waveOverlapChance', 0.28))) return;
    const extras = levelPatterns.filter(candidate => candidate.key !== pattern.key);
    const extra = Phaser.Utils.Array.GetRandom(extras);
    if (extra && typeof extra.spawn === 'function') extra.spawn(this);
}

function clearWeaponRefreshEvent(scene) {
    if (!scene || !scene.weaponRefreshEvent) return;
    scene.weaponRefreshEvent.remove(false);
    scene.weaponRefreshEvent = null;
}

function wavesAcceptPowerups() {
    return !openingActive && levelStartTime > 0 && gamePhase === 'waves'
        && !levelTransitioning && !levelEnded && !victoryPending;
}

function maybeShowSupernovaBrief(scene) {
    if (supernovaBriefShown || weaponPowerDurationMs() <= 0) return;
    supernovaBriefShown = true;
    showFloatingText(scene, 400, 210, 'WEAPONS FADE — GRAB THE NEXT', '#ff8877', { screenSpace: true });
}

function scheduleSupernovaWeaponDrop(scene, delayMs) {
    if (!scene) return;
    clearWeaponRefreshEvent(scene);
    if (!(weaponPowerDurationMs() > 0) || !wavesAcceptPowerups()) return;
    scene.weaponRefreshEvent = segmentScope.delay(scene, delayMs, () => {
        scene.weaponRefreshEvent = null;
        if (!wavesAcceptPowerups() || !(weaponPowerDurationMs() > 0)) return;
        let live = 0;
        if (powerups && powerups.getChildren) {
            powerups.getChildren().forEach(pod => {
                if (pod && pod.active && (pod.powerupType === 'weapon' || pod.powerupType === 'laser')) live += 1;
            });
        }
        if (live < 1) spawnPowerup.call(scene, { type: 'weapon' });
        const duration = weaponPowerDurationMs();
        scheduleSupernovaWeaponDrop(scene, Phaser.Math.Between(
            Math.round(duration * 0.75),
            Math.round(duration * 1.2)
        ));
    });
}

function beginWeaponHunt(scene) {
    reconcileWeaponPower();
    if (!scene || !(weaponPowerDurationMs() > 0) || !wavesAcceptPowerups()) {
        clearWeaponRefreshEvent(scene);
        return;
    }
    maybeShowSupernovaBrief(scene);
    scheduleSupernovaWeaponDrop(scene, Math.round(weaponPowerDurationMs() * 0.85));
}

function getLevelSegmentDef() {
    const def = getLevelDef(currentLevel);
    if (!def || !def.segments || !levelSegment) return null;
    for (let i = 0; i < def.segments.length; i++) {
        if (def.segments[i] && def.segments[i].id === levelSegment) return def.segments[i];
    }
    return null;
}

function isSegmentedLevel(levelId) {
    const id = levelId == null ? currentLevel : levelId;
    const def = getLevelDef(id);
    return Boolean(def && Array.isArray(def.segments) && def.segments.length > 0);
}

function isProgressDrivenSegment() {
    const seg = getLevelSegmentDef();
    if (!seg) return false;
    if (getSegmentKind(seg) !== 'waves') return false;
    if (seg.progressDriven === false) return false;
    return true;
}

function getActiveDurationMs() {
    const seg = getLevelSegmentDef();
    if (seg && Number.isFinite(seg.durationMs)) return seg.durationMs;
    const levelDef = getLevelDef(currentLevel);
    return (levelDef && levelDef.durationMs) || LEVEL_DURATION_MS;
}

function getActivePowerupPlan() {
    const seg = getLevelSegmentDef();
    if (seg && Array.isArray(seg.powerups)) return seg.powerups;
    const levelDef = getLevelDef(currentLevel);
    return (levelDef && levelDef.powerups) || [];
}

/**
 * Wave key resolution (K12):
 * - null/undefined → all patterns (L1)
 * - [] → none
 * - [keys...] → filter only (never fall back to all)
 */
function getActiveWavePatternKeys() {
    const scheduled = getScheduledWavePatternKeys();
    if (scheduled) return scheduled;
    const seg = getLevelSegmentDef();
    if (seg && Object.prototype.hasOwnProperty.call(seg, 'wavePatternKeys')) {
        return seg.wavePatternKeys;
    }
    const levelDef = getLevelDef(currentLevel);
    return levelDef ? levelDef.wavePatternKeys : null;
}

function getScheduledWavePatternKeys() {
    // Supernova draws from the full level catalog immediately.
    if (difficultyFlag('randomWaves', false)) return null;
    const seg = getLevelSegmentDef();
    const source = seg || (typeof getLevelDef === 'function' ? getLevelDef(currentLevel) : null);
    if (!source) return null;
    const mode = getDifficultyMode();
    const byMode = source.wavePatternScheduleByMode;
    const schedule = (byMode && Array.isArray(byMode[mode]) && byMode[mode].length)
        ? byMode[mode]
        : source.wavePatternSchedule;
    if (!Array.isArray(schedule) || !schedule.length) return null;
    const progress = Number.isFinite(levelProgressMs) ? levelProgressMs : 0;
    for (let i = 0; i < schedule.length; i++) {
        const step = schedule[i];
        if (!step || !Array.isArray(step.keys)) continue;
        const until = Number(step.untilMs);
        if (!Number.isFinite(until) || progress < until) return step.keys;
    }
    const last = schedule[schedule.length - 1];
    return last && Array.isArray(last.keys) ? last.keys : null;
}

function getLevelWavePatterns() {
    const keys = getActiveWavePatternKeys();
    if (keys == null) return ENEMY_WAVE_PATTERNS;
    if (!keys.length) return [];
    const filtered = ENEMY_WAVE_PATTERNS.filter(pattern => keys.includes(pattern.key));
    if (typeof console !== 'undefined' && filtered.length < keys.length) {
        const known = new Set(ENEMY_WAVE_PATTERNS.map(p => p.key));
        keys.forEach(k => {
            if (!known.has(k)) {
                console.warn('[NovaWing] unknown wavePatternKey (not registered yet):', k);
            }
        });
    }
    return filtered;
}

function getLevelDifficultyTier() {
    const def = typeof getLevelDef === 'function' ? getLevelDef(currentLevel) : null;
    if (def && Number.isFinite(def.tier)) return def.tier;
    if (currentLevel <= 1) return 1;
    if (currentLevel === 2) return 2;
    return 3;
}

let cachedDifficultyQueryOverlay;

function getDifficultyQueryOverlay() {
    if (cachedDifficultyQueryOverlay !== undefined) return cachedDifficultyQueryOverlay;
    const params = new URLSearchParams(window.location.search || '');
    // The menu owns human mode selection after boot. Keep explicit tuning knobs,
    // but don't reapply a URL preset over every later selection.
    if (!isPlaytestBotSession() && parseDifficultyModeName(params.get('diff') || params.get('difficulty'))) {
        params.delete('diff');
        params.delete('difficulty');
    }
    cachedDifficultyQueryOverlay = typeof readDifficultyQueryOverlay === 'function'
        ? (readDifficultyQueryOverlay(params) || {})
        : {};
    return cachedDifficultyQueryOverlay;
}

function logDifficultyQueryOverlay() {
    cachedDifficultyQueryOverlay = undefined;
    const overlay = getDifficultyQueryOverlay();
    if (overlay && Object.keys(overlay).length && typeof console !== 'undefined') {
        console.info('[NovaWing] difficulty overlay', overlay);
    }
}

function overlayAuthoredModeDifficulty(bag, source, mode, overlayFn) {
    if (!source || !source.difficultyModes || typeof source.difficultyModes !== 'object') return bag;
    const partial = source.difficultyModes[mode];
    if (!partial || typeof partial !== 'object') return bag;
    return overlayFn(bag, partial);
}

function getActiveDifficulty() {
    const def = typeof getLevelDef === 'function' ? getLevelDef(currentLevel) : null;
    let bag = def && def.difficulty ? def.difficulty : null;
    if (!bag && typeof resolveDifficulty === 'function') {
        bag = resolveDifficulty({}, getLevelDifficultyTier());
    }
    bag = bag || {};
    const overlayFn = typeof overlayDifficulty === 'function'
        ? overlayDifficulty
        : function (base, partial) { return Object.assign({}, base, partial); };
    const seg = getLevelSegmentDef();
    if (seg && seg.difficulty && typeof seg.difficulty === 'object') {
        bag = overlayFn(bag, seg.difficulty);
    }
    const mode = getDifficultyMode();
    if (mode === 'easy' || mode === 'hard') {
        const modeBag = typeof getDifficultyPreset === 'function'
            ? getDifficultyPreset(mode)
            : null;
        if (modeBag && Object.keys(modeBag).length) {
            bag = overlayFn(bag, modeBag);
        }
    }
    bag = overlayAuthoredModeDifficulty(bag, def, mode, overlayFn);
    bag = overlayAuthoredModeDifficulty(bag, seg, mode, overlayFn);
    // Teach / press / exhale inside a wave clock. Boss fights keep the
    // level bag so a late beat cannot retune the volley mid-duel.
    if (gamePhase === 'waves' && typeof applyProgressBeat === 'function') {
        bag = applyProgressBeat(bag, def, seg, mode, levelProgressMs);
    }
    const queryBag = getDifficultyQueryOverlay();
    if (queryBag && Object.keys(queryBag).length) {
        bag = overlayFn(bag, queryBag);
    }
    return bag;
}

// Per-run heat: gentle rank loop, see src/difficulty-heat.js. Resets every
// run in create(); persists across levels while the run survives.
let runHeat = 0.4;
let lastHeatDamageAt = -10000;
let heatCalmAccumMs = 0;
function heatEvent(name) {
    if (typeof NovaWingHeat === 'undefined') return;
    runHeat = NovaWingHeat.heatNext(runHeat, name, getDifficultyMode());
    if (name === 'hurt' || name === 'death') lastHeatDamageAt = playtestClockMs;
}
function heatIntensity() {
    if (typeof NovaWingHeat === 'undefined') return 1;
    return NovaWingHeat.heatIntensity(runHeat);
}

function difficultyNumber(key, fallback) {
    const bag = getActiveDifficulty();
    const value = bag && bag[key];
    return Number.isFinite(value) ? value : fallback;
}

function difficultyFlag(key, fallback) {
    const bag = getActiveDifficulty();
    if (!bag || !Object.prototype.hasOwnProperty.call(bag, key) || bag[key] == null) {
        return Boolean(fallback);
    }
    return Boolean(bag[key]);
}

function scaleDelayRange(range, scale) {
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    return {
        min: Math.max(80, Math.round(range.min * s)),
        max: Math.max(120, Math.round(range.max * s))
    };
}

function cadenceMs(ms) {
    if (!Number.isFinite(ms)) return ms;
    const raw = difficultyNumber('enemyCadenceScale', 1);
    if (!Number.isFinite(raw) || raw === 1) return ms;
    return Math.max(80, Math.round(ms * Math.max(0.25, raw)));
}

function resolveEnemyBoostRefill(typeDef) {
    const base = difficultyNumber('boostRefillOnKill', BOOST_REFILL_ON_KILL);
    if (!typeDef) return base;
    if (Number.isFinite(typeDef.boostRefillScale)) {
        return Math.max(0, Math.round(base * typeDef.boostRefillScale));
    }
    if (Number.isFinite(typeDef.boostRefillOffset)) {
        return Math.max(0, base + typeDef.boostRefillOffset);
    }
    if (Number.isFinite(typeDef.boostRefill)) return Math.max(0, typeDef.boostRefill);
    return base;
}

/** How often unspecified spawns become blue interceptors (difficulty ramp). */
function getInterceptorSpawnChance() {
    return difficultyNumber('interceptorChance',
        getLevelDifficultyTier() <= 1
            ? INTERCEPTOR_SPAWN_CHANCE_L1
            : (getLevelDifficultyTier() === 2
                ? INTERCEPTOR_SPAWN_CHANCE_L2
                : INTERCEPTOR_SPAWN_CHANCE_DEFAULT));
}

function getLevelEnemyFireChance() {
    return difficultyNumber('enemyFireChance',
        getLevelDifficultyTier() <= 1 ? ENEMY_FIRE_CHANCE_L1 : ENEMY_FIRE_CHANCE);
}

function applyLevelArt(scene, levelId, segment = null) {
    const def = typeof getLevelDef === 'function' ? getLevelDef(levelId) : null;
    const art = Object.assign({}, def && def.art, segment && segment.art);
    function pick(name, fallback) {
        const requested = art[name];
        if (requested && scene && scene.textures && scene.textures.exists(requested)) {
            return requested;
        }
        return fallback;
    }
    currentLevelArt = {
        background: pick('background', null),
        backgroundDim: Number.isFinite(art.backgroundDim) ? art.backgroundDim : 1,
        scenery: pick('scenery', null),
        wall: pick('wall', 'wall'),
        boss: pick('boss', 'bossShip'),
        bossVertical: pick('bossVertical', 'bossVertical'),
        playerVertical: pick('playerVertical', 'playerVertical'),
        crystal: pick('crystal', 'crystal'),
        debris: pick('debris', 'debris'),
        obstacle: pick('obstacle', 'obstacle'),
        mine: pick('mine', 'mine')
    };
    if (nebulaGraphics) {
        const theme = getBackgroundTheme(levelId);
        createAtmosphereTextures(scene, theme);
        nebulaGraphics.setTexture(currentLevelArt.background || ('deepSpace-' + theme))
            .setDisplaySize(960, 720)
            .setAlpha((currentLevelArt.background ? 0.86 : 1) * currentLevelArt.backgroundDim);
    }
    if (scene.distantPlanet && currentLevelArt.background) {
        scene.distantPlanet.setVisible(currentLevelArt.background === 'openSpaceSky');
    }
}

function getSegmentKind(segDef) {
    return levelFlow.kind(segDef);
}

function findSegmentIdForEncounter(encounterKey) {
    const def = typeof getLevelDef === 'function' ? getLevelDef(currentLevel) : null;
    if (!def || !Array.isArray(def.segments)) return null;
    const wanted = encounterKey === 'intro' || encounterKey === 'final' || encounterKey === 'standard'
        ? encounterKey
        : 'final';
    for (let i = 0; i < def.segments.length; i++) {
        const seg = def.segments[i];
        if (seg && seg.bossEncounter === wanted) return seg.id;
    }
    if (wanted === 'intro') return 'introBoss';
    if (wanted === 'final') return 'finalBoss';
    const last = def.segments[def.segments.length - 1];
    return last && last.id ? last.id : null;
}

function scheduleWavePart(scene, delayMs, callback) {
    if (delayMs <= 0) {
        if (!levelEnded && !levelTransitioning && gamePhase === 'waves') callback();
        return;
    }

    segmentScope.delay(scene, delayMs, () => {
        if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;
        callback();
    });
}

function spawnDiagonalEnemyWave(scene) {
    const topStart = Phaser.Math.Between(0, WAVE_LANES.length - 3);
    const direction = gameplayRandom() < 0.5 ? 1 : -1;
    const firstLane = direction > 0 ? topStart : topStart + 2;

    for (let step = 0; step < 3; step++) {
        const laneIndex = firstLane + step * direction;
        scheduleWavePart(scene, step * 160, () => {
            spawnEnemy.call(scene, {
                x: 850 + step * 70,
                y: getWaveLaneY(laneIndex),
                type: 'regular',
                canShoot: step === 1,
                nextShotDelay: 1050 + step * 180,
                // Marksman: steep aimed shots deny the camper's lane from range.
                shotAimScale: step === 1 ? 1.6 : undefined,
                shotMaxDy: step === 1 ? 340 : undefined
            });
        });
    }
}

function spawnOppositeInterceptorWave(scene) {
    const topLane = Phaser.Math.Between(0, 1);
    const bottomLane = Phaser.Math.Between(WAVE_LANES.length - 2, WAVE_LANES.length - 1);

    spawnEnemy.call(scene, {
        x: 860,
        y: getWaveLaneY(topLane),
        type: 'interceptor',
        canShoot: true,
        nextShotDelay: 700
    });
    scheduleWavePart(scene, 240, () => {
        spawnEnemy.call(scene, {
            x: 900,
            y: getWaveLaneY(bottomLane),
            type: 'interceptor',
            canShoot: true,
            nextShotDelay: 850
        });
    });
}

function spawnAsteroidWallWave(scene) {
    const safeLane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const wallX = 885;

    WAVE_LANES.forEach((laneY, laneIndex) => {
        if (laneIndex === safeLane) return;

        scheduleWavePart(scene, Phaser.Math.Between(0, 120), () => {
            spawnObstacle.call(scene, {
                x: wallX + Phaser.Math.Between(-16, 24),
                y: getWaveLaneY(laneIndex),
                variantKey: Phaser.Utils.Array.GetRandom(['obstacle', 'mine', 'debris']),
                speed: Phaser.Math.Between(-142, -118),
                scale: Phaser.Math.FloatBetween(0.78, 0.95)
            });
        });
    });
}

function spawnChaserWave(scene) {
    const lane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const chaserLane = Phaser.Math.Clamp(lane + Phaser.Math.Between(-1, 1), 0, WAVE_LANES.length - 1);

    spawnEnemy.call(scene, {
        x: 835,
        y: getWaveLaneY(lane),
        type: 'regular',
        speed: -112,
        canShoot: true,
        nextShotDelay: 950
    });
    scheduleWavePart(scene, 560, () => {
        spawnEnemy.call(scene, {
            x: 900,
            y: getWaveLaneY(chaserLane),
            type: 'interceptor',
            speed: -292,
            canShoot: true,
            nextShotDelay: 650
        });
    });
}

function spawnVFormationWave(scene) {
    const tipLane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const steps = [
        { laneOffset: 0, delay: 0, x: 860, canShoot: true },
        { laneOffset: -1, delay: 180, x: 920, canShoot: false },
        { laneOffset: 1, delay: 180, x: 920, canShoot: false },
        { laneOffset: -2, delay: 360, x: 980, canShoot: gameplayRandom() < 0.4 },
        { laneOffset: 2, delay: 360, x: 980, canShoot: gameplayRandom() < 0.4 }
    ];

    steps.forEach(step => {
        const laneIndex = Phaser.Math.Clamp(tipLane + step.laneOffset, 0, WAVE_LANES.length - 1);
        scheduleWavePart(scene, step.delay, () => {
            spawnEnemy.call(scene, {
                x: step.x,
                y: getWaveLaneY(laneIndex),
                type: 'regular',
                speed: -168,
                canShoot: step.canShoot,
                nextShotDelay: 900 + Math.abs(step.laneOffset) * 120,
                // Tip marksman: steep aimed shots deny the camper's lane.
                shotAimScale: step.laneOffset === 0 ? 1.6 : undefined,
                shotMaxDy: step.laneOffset === 0 ? 340 : undefined
            });
        });
    });
}

function spawnPincerWave(scene) {
    const topLane = Phaser.Math.Between(0, 1);
    const bottomLane = Phaser.Math.Between(WAVE_LANES.length - 2, WAVE_LANES.length - 1);
    const middleLane = Phaser.Math.Between(2, WAVE_LANES.length - 3);

    spawnEnemy.call(scene, {
        x: 850,
        y: getWaveLaneY(topLane),
        type: 'interceptor',
        speed: -230,
        canShoot: true,
        nextShotDelay: 620
    });
    spawnEnemy.call(scene, {
        x: 850,
        y: getWaveLaneY(bottomLane),
        type: 'interceptor',
        speed: -230,
        canShoot: true,
        nextShotDelay: 720
    });
    scheduleWavePart(scene, 420, () => {
        spawnEnemy.call(scene, {
            x: 910,
            y: getWaveLaneY(middleLane),
            type: 'regular',
            speed: -140,
            canShoot: true,
            nextShotDelay: 1000,
            shotAimScale: 1.6,
            shotMaxDy: 340
        });
    });
}

function spawnMinefieldWave(scene) {
    const openLanes = new Set([
        Phaser.Math.Between(0, WAVE_LANES.length - 1),
        Phaser.Math.Between(0, WAVE_LANES.length - 1)
    ]);
    const columns = 3;

    for (let column = 0; column < columns; column++) {
        WAVE_LANES.forEach((laneY, laneIndex) => {
            if (openLanes.has(laneIndex) && column !== 1) return;
            if (column === 1 && openLanes.has(laneIndex)) return;

            const stagger = (laneIndex + column) % 2 === 0 ? 0 : 90;
            scheduleWavePart(scene, column * 260 + stagger, () => {
                spawnObstacle.call(scene, {
                    x: 870 + column * 55 + Phaser.Math.Between(-8, 12),
                    y: getWaveLaneY(laneIndex) + Phaser.Math.Between(-8, 8),
                    variantKey: column === 2 ? 'mine' : Phaser.Utils.Array.GetRandom(['mine', 'obstacle']),
                    speed: Phaser.Math.Between(-128, -108),
                    scale: Phaser.Math.FloatBetween(0.74, 0.92)
                });
            });
        });
    }
}

function spawnSwarmWave(scene) {
    const baseLane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const count = 5;

    for (let index = 0; index < count; index++) {
        const laneIndex = Phaser.Math.Clamp(
            baseLane + ((index % 3) - 1),
            0,
            WAVE_LANES.length - 1
        );
        scheduleWavePart(scene, index * 140, () => {
            spawnEnemy.call(scene, {
                x: 840 + index * 48,
                y: getWaveLaneY(laneIndex) + Phaser.Math.Between(-12, 12),
                type: 'regular',
                speed: -205 - index * 8,
                health: 1,
                canShoot: index === 2 || index === 4,
                nextShotDelay: 800 + index * 90
            });
        });
    }
}

function spawnSandwichWave(scene) {
    const centerLane = Phaser.Math.Between(2, WAVE_LANES.length - 3);
    const topLane = centerLane - 2;
    const bottomLane = centerLane + 2;

    spawnObstacle.call(scene, {
        x: 880,
        y: getWaveLaneY(topLane),
        variantKey: Phaser.Utils.Array.GetRandom(['crystal', 'debris']),
        speed: -132,
        scale: Phaser.Math.FloatBetween(0.86, 1.02)
    });
    spawnObstacle.call(scene, {
        x: 900,
        y: getWaveLaneY(bottomLane),
        variantKey: Phaser.Utils.Array.GetRandom(['crystal', 'debris']),
        speed: -132,
        scale: Phaser.Math.FloatBetween(0.86, 1.02)
    });
    scheduleWavePart(scene, 220, () => {
        spawnEnemy.call(scene, {
            x: 860,
            y: getWaveLaneY(centerLane),
            type: 'interceptor',
            speed: -255,
            canShoot: true,
            nextShotDelay: 580
        });
    });
    scheduleWavePart(scene, 520, () => {
        spawnObstacle.call(scene, {
            x: 920,
            y: getWaveLaneY(centerLane) + Phaser.Math.Between(-20, 20),
            variantKey: 'mine',
            speed: -150,
            scale: 0.82
        });
    });
}

function spawnSplitterPairWave(scene) {
    const lane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const escortLane = Phaser.Math.Clamp(lane + (gameplayRandom() < 0.5 ? -1 : 1), 0, WAVE_LANES.length - 1);

    spawnEnemy.call(scene, {
        x: 870,
        y: getWaveLaneY(lane),
        type: 'splitter',
        canShoot: true,
        nextShotDelay: 900
    });
    scheduleWavePart(scene, 280, () => {
        spawnEnemy.call(scene, {
            x: 920,
            y: getWaveLaneY(escortLane),
            type: 'regular',
            canShoot: false
        });
    });
}

function spawnSplitterAmbushWave(scene) {
    const lane = Phaser.Math.Between(1, WAVE_LANES.length - 2);

    spawnEnemy.call(scene, {
        x: 840,
        y: getWaveLaneY(lane),
        type: 'regular',
        speed: -105,
        canShoot: true,
        nextShotDelay: 800
    });
    scheduleWavePart(scene, 480, () => {
        spawnEnemy.call(scene, {
            x: 910,
            y: getWaveLaneY(lane),
            type: 'splitter',
            speed: -150,
            canShoot: true,
            nextShotDelay: 700
        });
    });
    scheduleWavePart(scene, 720, () => {
        spawnEnemy.call(scene, {
            x: 960,
            y: getWaveLaneY(Phaser.Math.Clamp(lane + 1, 0, WAVE_LANES.length - 1)),
            type: 'regular',
            speed: -170,
            canShoot: false
        });
    });
}

/**
 * Current camera view bounds for horizontal flank entries.
 * L2's tall canyon follows Y, so top/bottom mean view edges, not world edges.
 */
function getHorizontalFlankBounds(scene) {
    const worldHeight = typeof getLevelWorldHeight === 'function'
        ? getLevelWorldHeight(currentLevel)
        : GAME_HEIGHT;
    let viewTop = 0;
    try {
        if (scene && scene.cameras && scene.cameras.main) {
            viewTop = scene.cameras.main.scrollY || 0;
        }
    } catch (e) { /* default below */ }
    if (!Number.isFinite(viewTop)) viewTop = 0;
    viewTop = Phaser.Math.Clamp(viewTop, 0, Math.max(0, worldHeight - GAME_HEIGHT));
    return {
        top: viewTop - 20,
        bottom: viewTop + GAME_HEIGHT + 20,
        viewTop: viewTop
    };
}

/**
 * Horizontal top entry: trackers dive from above mid-field, then home on Y.
 * Interceptor tracking steers them into view, so back-campers must move.
 */
function spawnSkyDiveWave(scene) {
    if (isVerticalScroll()) {
        spawnVerticalRegularWave(scene);
        return;
    }
    const bounds = getHorizontalFlankBounds(scene);
    const baseX = Phaser.Math.Between(380, 600);
    const count = Math.max(1, Math.round(difficultyNumber('skyDiveCount', 3)));

    for (let i = 0; i < count; i++) {
        scheduleWavePart(scene, i * 220, () => {
            spawnEnemy.call(scene, {
                x: Phaser.Math.Clamp(baseX + i * 55, 300, 750),
                y: bounds.top,
                type: i % 2 === 0 ? 'dart' : 'interceptor',
                speed: -130,
                tracksPlayer: true,
                canShoot: true,
                nextShotDelay: 550 + i * 220,
                skipPathClamp: true,
                facePlayer: true,
                // Middle diver fires vertically down the camp column.
                fireMode: i === 1 ? 'plunge' : undefined,
                shotMaxDx: i === 1 ? 140 : undefined
            });
        });
    }
}

/**
 * Horizontal bottom entry: trackers climb from below mid-field.
 */
function spawnFloorRiseWave(scene) {
    if (isVerticalScroll()) {
        spawnVerticalRegularWave(scene);
        return;
    }
    const bounds = getHorizontalFlankBounds(scene);
    const baseX = Phaser.Math.Between(380, 600);
    const count = 3;

    for (let i = 0; i < count; i++) {
        scheduleWavePart(scene, i * 220, () => {
            spawnEnemy.call(scene, {
                x: Phaser.Math.Clamp(baseX + i * 55, 300, 750),
                y: bounds.bottom,
                type: i % 2 === 0 ? 'interceptor' : 'dart',
                speed: -130,
                tracksPlayer: true,
                canShoot: true,
                nextShotDelay: 550 + i * 220,
                skipPathClamp: true,
                facePlayer: true,
                // Middle riser fires vertically up the camp column.
                fireMode: i === 1 ? 'plunge' : undefined,
                shotMaxDx: i === 1 ? 140 : undefined
            });
        });
    }
}

/**
 * Rear-entry hunter: fast tracker from behind the player (x < 0).
 * Everything else spawns ahead-right, so the back wall is otherwise free.
 * Time-gated every 12–18s on horizontal waves; flies right while homing on Y.
 */
function spawnRearHunterWave(scene) {
    if (isVerticalScroll()) return;
    const ships = [player, playerTwo].filter(ship => ship && ship.active);
    const anchorY = ships.length && Number.isFinite(ships[0].y) ? ships[0].y : 300;
    const worldHeight = typeof getLevelWorldHeight === 'function'
        ? getLevelWorldHeight(currentLevel)
        : GAME_HEIGHT;
    const y = Phaser.Math.Clamp(
        anchorY + Phaser.Math.Between(-90, 90),
        80,
        Math.max(120, worldHeight - 80)
    );
    const enemy = spawnEnemy.call(scene, {
        x: -20,
        y: y,
        type: 'dart',
        tracksPlayer: true,
        canShoot: true,
        nextShotDelay: 700,
        skipPathClamp: true,
        shotAimScale: 1.6,
        shotMaxDy: 340
    });
    if (enemy && enemy.body) {
        enemy.baseVelocityX = 165 * difficultyNumber('enemySpeedScale', 1);
        updateScrollVelocity(enemy);
    }
}

function maybeSpawnRearHunter(scene) {
    if (!difficultyFlag('rearHunter', true)) return;
    if (isVerticalScroll()) return;
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;
    const now = playtestNow(scene);
    if (!Number.isFinite(now)) return;
    if (!(nextRearHunterAt > 0)) {
        nextRearHunterAt = now + 9000;
        return;
    }
    if (now < nextRearHunterAt) return;
    nextRearHunterAt = now + Phaser.Math.Between(12000, 18000);
    spawnRearHunterWave(scene);
}

/**
 * L3 top-down wave (PR4): WAVE_LANES as X columns; dive from y < 0.
 */
function spawnVerticalRegularWave(scene) {
    const count = Phaser.Math.Between(3, 5);
    const used = {};
    for (let i = 0; i < count; i++) {
        let laneIndex = Phaser.Math.Between(0, WAVE_LANES.length - 1);
        for (let tries = 0; tries < 6 && used[laneIndex]; tries++) {
            laneIndex = Phaser.Math.Between(0, WAVE_LANES.length - 1);
        }
        used[laneIndex] = true;
        const laneX = WAVE_LANES[laneIndex];
        const isDart = gameplayRandom() < 0.35;
        scheduleWavePart(scene, i * 140, () => {
            spawnEnemy.call(scene, {
                x: laneX + Phaser.Math.Between(-12, 12),
                y: -60 - i * 18,
                type: isDart ? 'dart' : 'regular',
                speed: isDart ? -245 : -155,
                canShoot: i === 0 || gameplayRandom() < 0.45,
                nextShotDelay: 700 + i * 120,
                tracksPlayer: isDart,
                skipPathClamp: true
            });
        });
    }
}

function spawnVerticalVWave(scene) {
    const tipX = 400;
    const steps = [
        { dx: 0, delay: 0, canShoot: true },
        { dx: -60, delay: 120, canShoot: false },
        { dx: 60, delay: 120, canShoot: false },
        { dx: -120, delay: 240, canShoot: false },
        { dx: 120, delay: 240, canShoot: false }
    ];
    steps.forEach(step => {
        scheduleWavePart(scene, step.delay, () => {
            spawnEnemy.call(scene, {
                x: tipX + step.dx,
                y: -60,
                type: 'dart',
                speed: -160,
                canShoot: step.canShoot,
                tracksPlayer: step.canShoot,
                nextShotDelay: 900,
                skipPathClamp: true
            });
        });
    });
}

function spawnRiserColumnsWave(scene) {
    const cols = [200, 400, 600];
    cols.forEach((colX, ci) => {
        for (let row = 0; row < 3; row++) {
            scheduleWavePart(scene, ci * 80 + row * 200, () => {
                spawnEnemy.call(scene, {
                    x: colX + Phaser.Math.Between(-10, 10),
                    y: 660 + row * 30,
                    type: 'riser',
                    speed: -180,
                    canShoot: row === 1,
                    nextShotDelay: 600,
                    skipPathClamp: true
                });
            });
        }
    });
}

function spawnCrossfireStrafeWave(scene) {
    spawnEnemy.call(scene, {
        x: 80, y: -40, type: 'strafer', speed: -90,
        canShoot: true, nextShotDelay: 500, skipPathClamp: true
    });
    spawnEnemy.call(scene, {
        x: 720, y: -40, type: 'strafer', speed: -90,
        canShoot: true, nextShotDelay: 650, skipPathClamp: true
    });
    [340, 400, 460].forEach((x, i) => {
        scheduleWavePart(scene, 200 + i * 100, () => {
            spawnEnemy.call(scene, {
                x: x, y: -50, type: 'dart', speed: -200,
                canShoot: i === 1, tracksPlayer: true,
                nextShotDelay: 700, skipPathClamp: true
            });
        });
    });
}

function spawnMineCurtainWave(scene) {
    spawnEnemy.call(scene, {
        x: 400, y: -50, type: 'mineDropper', speed: -70,
        canShoot: false, skipPathClamp: true
    });
    const gap = Phaser.Math.Between(0, 4);
    for (let slot = 0; slot < 5; slot++) {
        if (slot === gap) continue;
        const mx = 100 + slot * 150;
        scheduleWavePart(scene, slot * 40, () => {
            spawnObstacle.call(scene, {
                x: mx,
                y: -20,
                variantKey: 'mine',
                speed: -95,
                scale: 0.9,
                skipPathClamp: true
            });
        });
    }
}

function spawnPincerDiveWave(scene) {
    for (let i = 0; i < 3; i++) {
        scheduleWavePart(scene, i * 100, () => {
            const e = spawnEnemy.call(scene, {
                x: 100 + i * 40, y: -50, type: 'dart', speed: -190,
                canShoot: i === 1, tracksPlayer: false,
                nextShotDelay: 800, skipPathClamp: true
            });
            if (e) e.convergeVx = 40;
        });
        scheduleWavePart(scene, i * 100, () => {
            const e = spawnEnemy.call(scene, {
                x: 600 + i * 40, y: -50, type: 'dart', speed: -190,
                canShoot: i === 1, tracksPlayer: false,
                nextShotDelay: 800, skipPathClamp: true
            });
            if (e) e.convergeVx = -40;
        });
    }
}

function spawnOrbiterRingWave(scene) {
    const cx = 400;
    const cy = 180;
    const radius = 140;
    for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        scheduleWavePart(scene, i * 80, () => {
            spawnEnemy.call(scene, {
                x: cx + Math.cos(angle) * radius,
                y: cy + Math.sin(angle) * radius,
                type: 'orbiter',
                speed: -20,
                canShoot: true,
                nextShotDelay: 900,
                skipPathClamp: true,
                orbitAngle: angle,
                orbitRadius: radius,
                orbitCenterX: cx,
                orbitCenterY: cy
            });
        });
    }
}

function spawnMixedGauntletWave(scene) {
    spawnVerticalVWave(scene);
    scheduleWavePart(scene, 2000, () => spawnRiserColumnsWave(scene));
    scheduleWavePart(scene, 4500, () => spawnCrossfireStrafeWave(scene));
}

function spawnSporeDriftWave(scene) {
    const lane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    spawnEnemy.call(scene, {
        x: 840,
        y: getWaveLaneY(lane),
        type: 'regular',
        speed: -150,
        canShoot: true,
        nextShotDelay: 800
    });
    for (let i = 0; i < 3; i++) {
        scheduleWavePart(scene, 350 + i * 650, () => {
            spawnEnemy.call(scene, {
                x: 890 + i * 60,
                y: getWaveLaneY(Phaser.Math.Clamp(lane + (i - 1), 0, WAVE_LANES.length - 1)),
                type: 'sporeLobber',
                canShoot: true,
                nextShotDelay: 900 + i * 250
            });
        });
    }
}

function spawnLanternDriftWave(scene) {
    const column = Phaser.Math.Between(300, 500);
    for (let row = 0; row < 3; row++) {
        scheduleWavePart(scene, row * 450, () => {
            spawnEnemy.call(scene, {
                x: column + Phaser.Math.Between(-30, 30),
                y: -60 - row * 24,
                type: 'gateLantern',
                speed: -60,
                canShoot: true,
                nextShotDelay: 900 + row * 200,
                skipPathClamp: true
            });
        });
    }
    [160, 640].forEach((x, i) => {
        scheduleWavePart(scene, 300 + i * 200, () => {
            spawnEnemy.call(scene, {
                x: x, y: -50, type: 'dart', speed: -200,
                canShoot: i === 0, tracksPlayer: true,
                nextShotDelay: 800, skipPathClamp: true
            });
        });
    });
}

function spawnEmberSurgeWave(scene) {
    if (isVerticalScroll()) {
        const baseX = WAVE_LANES[Phaser.Math.Between(1, WAVE_LANES.length - 2)];
        [-70, 0, 70].forEach((dx, index) => {
            scheduleWavePart(scene, index * 320, () => {
                spawnEnemy.call(scene, {
                    x: Phaser.Math.Clamp(baseX + dx, 80, 720),
                    y: -60,
                    type: 'ember',
                    canShoot: index < 2,
                    nextShotDelay: 800 + index * 250,
                    skipPathClamp: true
                });
            });
        });
        return;
    }
    const baseLane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const steps = [
        { laneOffset: 0, delay: 0, x: 860, canShoot: true, nextShotDelay: 800 },
        { laneOffset: -1, delay: 350, x: 920, canShoot: true, nextShotDelay: 1100 },
        { laneOffset: 1, delay: 700, x: 980, canShoot: false }
    ];
    steps.forEach(step => {
        const laneIndex = Phaser.Math.Clamp(baseLane + step.laneOffset, 0, WAVE_LANES.length - 1);
        scheduleWavePart(scene, step.delay, () => {
            spawnEnemy.call(scene, {
                x: step.x,
                y: getWaveLaneY(laneIndex),
                type: 'ember',
                canShoot: step.canShoot,
                nextShotDelay: step.nextShotDelay || 1200
            });
        });
    });
}

function spawnMirrorFanWave(scene) {
    const holdBase = 150 + Phaser.Math.Between(0, 60);
    for (let i = 0; i < 2; i++) {
        const offset = 130 + i * 110;
        const delay = i * 350;
        [400 - offset, 400 + offset].forEach((x, side) => {
            scheduleWavePart(scene, delay + side * 120, () => {
                spawnEnemy.call(scene, {
                    x: Phaser.Math.Clamp(x, 90, 710),
                    y: -60 - i * 24,
                    type: 'flareMirror',
                    speed: -140,
                    canShoot: true,
                    nextShotDelay: 1100 + delay,
                    holdY: holdBase + i * 45,
                    skipPathClamp: true
                });
            });
        });
    }
    [340, 460].forEach((x, i) => {
        scheduleWavePart(scene, 500 + i * 200, () => {
            spawnEnemy.call(scene, {
                x: x, y: -50, type: 'dart', speed: -210,
                canShoot: i === 0, tracksPlayer: true,
                nextShotDelay: 900, skipPathClamp: true
            });
        });
    });
}

function spawnReefSurgeWave(scene) {
    // Showcase: skimmer V with an angler anchor behind the tip.
    const tipLane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    const steps = [
        { laneOffset: 0, delay: 0, x: 860, type: 'reefSkimmer', canShoot: true },
        { laneOffset: -1, delay: 200, x: 920, type: 'reefSkimmer', canShoot: false },
        { laneOffset: 1, delay: 200, x: 920, type: 'reefSkimmer', canShoot: true },
        { laneOffset: 0, delay: 640, x: 940, type: 'reefAngler', canShoot: true }
    ];
    steps.forEach(step => {
        const laneIndex = Phaser.Math.Clamp(tipLane + step.laneOffset, 0, WAVE_LANES.length - 1);
        scheduleWavePart(scene, step.delay, () => {
            spawnEnemy.call(scene, {
                x: step.x,
                y: getWaveLaneY(laneIndex),
                type: step.type,
                canShoot: step.canShoot,
                nextShotDelay: 950 + step.delay / 4
            });
        });
    });
}

function spawnTideWeaveWave(scene) {
    // Skimmer wall with one held safe lane; an angler drifts up the gap.
    const safeLane = Phaser.Math.Between(1, WAVE_LANES.length - 2);
    WAVE_LANES.forEach((laneY, laneIndex) => {
        if (laneIndex === safeLane) return;
        scheduleWavePart(scene, Math.abs(laneIndex - safeLane) * 140, () => {
            spawnEnemy.call(scene, {
                x: 860 + Math.abs(laneIndex - safeLane) * 36,
                y: getWaveLaneY(laneIndex),
                type: 'reefSkimmer',
                canShoot: laneIndex % 2 === 0,
                nextShotDelay: 1100
            });
        });
    });
    scheduleWavePart(scene, 900, () => {
        spawnEnemy.call(scene, {
            x: 940,
            y: getWaveLaneY(safeLane),
            type: 'reefAngler',
            canShoot: true,
            nextShotDelay: 1400
        });
    });
}

function spawnSplitterDrones(x, y) {
    if (levelEnded) return;

    showFloatingText(this, x, y - 28, 'SPLIT!', '#ff8866');

    // Vertical (L3 top-down): fan fragments on X and keep approach on +Y.
    // Horizontal (L1/L2): fan on Y and keep approach on −X.
    if (isVerticalScroll()) {
        const minX = 80;
        const maxX = 720;
        const baseY = Phaser.Math.Clamp(y + 20, 40, 520);
        const fragments = [
            { xOffset: -90, yOffset: -8, driftX: -150, speed: SPLITTER_DRONE_SPEED - 20 },
            { xOffset: 90, yOffset: -8, driftX: 150, speed: SPLITTER_DRONE_SPEED - 20 },
            { xOffset: -48, yOffset: 18, driftX: -85, speed: SPLITTER_DRONE_SPEED + 15 },
            { xOffset: 48, yOffset: 18, driftX: 85, speed: SPLITTER_DRONE_SPEED + 15 }
        ];

        fragments.forEach(fragment => {
            const spawnX = Phaser.Math.Clamp(x + fragment.xOffset, minX, maxX);
            // Near a side wall, flip drift back toward center so drones stay on-screen.
            const towardCenter = spawnX < 160 ? 1 : (spawnX > 640 ? -1 : Math.sign(fragment.driftX) || 1);
            const driftX = Math.abs(fragment.driftX) * towardCenter;

            const drone = spawnEnemy.call(this, {
                allowDuringBoss: gamePhase === 'boss',
                x: spawnX,
                y: Phaser.Math.Clamp(baseY + fragment.yOffset, 30, 560),
                type: 'splitterDrone',
                speed: fragment.speed,
                canShoot: false,
                nextShotDelay: 99999,
                skipPathClamp: true
            });
            if (!drone || !drone.body) return;
            drone.driftVelocityX = driftX;
            drone.driftVelocityY = 0;
            drone.minPlayX = minX;
            drone.maxPlayX = maxX;
            drone.setVelocityX(driftX);
        });
        return;
    }

    // Horizontal rupture: spread on Y, keep leftward approach from applyApproachSpeed.
    const worldHeight = getLevelWorldHeight(currentLevel);
    const minY = currentOpenBands && currentOpenBands.length
        ? Math.min(...currentOpenBands.map(b => b[0])) + 20
        : 80;
    const maxY = currentOpenBands && currentOpenBands.length
        ? Math.max(...currentOpenBands.map(b => b[1])) - 20
        : Math.min(520, worldHeight - 80);
    const baseX = Phaser.Math.Clamp(x + 36, 120, 760);
    const fragments = [
        { xOffset: 0, yOffset: -70, velocityY: -150, speed: SPLITTER_DRONE_SPEED - 20 },
        { xOffset: 0, yOffset: 70, velocityY: 150, speed: SPLITTER_DRONE_SPEED - 20 },
        { xOffset: 48, yOffset: -28, velocityY: -70, speed: SPLITTER_DRONE_SPEED + 15 },
        { xOffset: 48, yOffset: 28, velocityY: 70, speed: SPLITTER_DRONE_SPEED + 15 }
    ];

    fragments.forEach(fragment => {
        const spawnY = Phaser.Math.Clamp(y + fragment.yOffset, minY, maxY);
        // If parent is near an edge, flip that fragment back toward center.
        const towardCenter = spawnY < 180 ? 1 : (spawnY > 420 ? -1 : Math.sign(fragment.velocityY) || 1);
        const driftY = Math.abs(fragment.velocityY) * towardCenter;

        const drone = spawnEnemy.call(this, {
            allowDuringBoss: gamePhase === 'boss',
            x: Phaser.Math.Clamp(baseX + fragment.xOffset, 100, 780),
            y: spawnY,
            type: 'splitterDrone',
            speed: fragment.speed,
            canShoot: false,
            nextShotDelay: 99999
        });
        if (!drone || !drone.body) return;
        drone.setVelocityY(driftY);
        drone.driftVelocityY = driftY;
        drone.driftVelocityX = 0;
        drone.minPlayY = minY;
        drone.maxPlayY = maxY;
    });
}

function spawnEnemy(options = {}) {
    if (levelEnded || levelTransitioning || (gamePhase !== 'waves' && !options.allowDuringBoss)) return null;

    // Default spawn uses spawnAhead so vertical mode can flip the edge without forking every wave.
    const ahead = spawnAhead({
        x: options.x,
        y: options.y,
        lane: options.lane,
        laneIndex: options.laneIndex,
        defaultX: 820,
        defaultYRange: [100, 500]
    });
    const rawY = ahead.y;
    const y = options.skipPathClamp ? rawY : clampYToOpenBands(rawY);
    const x = ahead.x;
    const type = options.type || (gameplayRandom() < getInterceptorSpawnChance() ? 'interceptor' : 'regular');
    const typeDef = getEnemyTypeDef(type);
    const key = options.key || resolveEnemyTexture(type, options, this);
    const enemy = enemies.get(x, y, key);
    if (!enemy) return null;

    enemy.setTexture(key);
    activateSprite(enemy, x, y);
    resetPooledEnemyState(enemy);
    const spriteDef = SPRITES[key] || {};
    applyShipSize(
        enemy,
        spriteDef.displayWidth || 112,
        spriteDef.body
    );
    applyEnemyTypeProfile.call(this, enemy, type, typeDef, options, x);
    applyShotOverrides(enemy, options);
    // Flank-entry divers/risers aim their nose (and non-plunge shots) at the player.
    enemy.facePlayer = Boolean(options.facePlayer);
    const levelMotions = getLevelDef(currentLevel).enemyMotions;
    enemy.animationId = levelMotions && levelMotions[type] ? levelMotions[type] : null;
    applyDifficultyToEnemy(enemy);
    enemy.spawnHealth = enemy.health;
    applyEnemyOrientation(enemy);
    if (enemy.facePlayer && !isVerticalScroll()) snapEnemyFaceAngle(enemy);
    playEnemyIdleAnimation(enemy);

    if (Number.isFinite(options.convergeVx)) {
        enemy.convergeVx = options.convergeVx;
    }

    updateScrollVelocity(enemy);
    return enemy;
}

function getEnemyTypeDef(type) {
    return ENEMY_TYPES[type] || ENEMY_TYPES.regular;
}

/**
 * Per-spawn shot overrides (marksmen / plungers / rear hunter).
 * Applied after the type + interceptor tier profiles so wave spawners win.
 */
function applyShotOverrides(enemy, options) {
    if (!enemy || !options) return;
    if (Number.isFinite(options.shotAimScale)) enemy.shotAimScale = options.shotAimScale;
    if (Number.isFinite(options.shotMaxDy)) enemy.shotMaxDy = options.shotMaxDy;
    if (Number.isFinite(options.shotMaxDx)) enemy.shotMaxDx = options.shotMaxDx;
    if (options.fireMode === 'plunge') enemy.fireMode = 'plunge';
}

function resolveEnemyTexture(type, options, scene) {
    const typeDef = getEnemyTypeDef(type);
    if (options && options.verticalRole && ENEMY_TYPES[options.verticalRole]) {
        const roleDef = ENEMY_TYPES[options.verticalRole];
        if (isVerticalScroll()) {
            return roleDef.verticalTexture || roleDef.texture;
        }
        return roleDef.texture;
    }
    if (isVerticalScroll()) {
        const verticalKey = typeDef.verticalTexture || typeDef.texture;
        if (!scene || !scene.textures || scene.textures.exists(verticalKey)) {
            return verticalKey;
        }
    }
    return typeDef.texture || 'enemy';
}

function applyDifficultyToEnemy(enemy) {
    if (!enemy) return;
    const healthScale = difficultyNumber('enemyHealthScale', 1);
    const speedScale = difficultyNumber('enemySpeedScale', 1);
    const shotScale = difficultyNumber('enemyShotSpeedScale', 1);
    if (healthScale !== 1 && Number.isFinite(enemy.health)) {
        enemy.health = typeof scaleCountedStat === 'function'
            ? scaleCountedStat(enemy.health, healthScale)
            : Math.max(1, Math.round(enemy.health * healthScale));
    }
    if (speedScale !== 1) {
        if (Number.isFinite(enemy.baseVelocityX)) enemy.baseVelocityX *= speedScale;
        if (Number.isFinite(enemy.baseVelocityY)) enemy.baseVelocityY *= speedScale;
    }
    if (shotScale !== 1 && Number.isFinite(enemy.shotSpeed)) {
        enemy.shotSpeed *= shotScale;
    }
    if (Number.isFinite(enemy.shotCooldownMin)) {
        enemy.shotCooldownMin = cadenceMs(enemy.shotCooldownMin);
    }
    if (Number.isFinite(enemy.shotCooldownMax)) {
        enemy.shotCooldownMax = cadenceMs(enemy.shotCooldownMax);
    }
    if (Number.isFinite(enemy.mineIntervalMs)) {
        enemy.mineIntervalMs = cadenceMs(enemy.mineIntervalMs);
    }
}

function applyEnemyTypeProfile(enemy, type, typeDef, options, spawnX) {
    const opener = difficultyFlag('softInterceptorAim', getLevelDifficultyTier() <= 1);
    enemy.enemyType = type;
    enemy.splitsOnDeath = Boolean(typeDef.splitsOnDeath);
    enemy.usesMissile = Boolean(typeDef.usesMissile);
    enemy.usesRadialShot = Boolean(typeDef.usesRadialShot);
    enemy.usesLobShot = Boolean(typeDef.usesLobShot);
    enemy.usesSporeShot = Boolean(typeDef.usesSporeShot);
    enemy.usesTideShot = Boolean(typeDef.usesTideShot);
    if (Number.isFinite(options.holdY)) enemy.holdY = options.holdY;
    enemy.killScore = Number.isFinite(typeDef.killScore) ? typeDef.killScore : REGULAR_KILL_SCORE;
    enemy.boostRefill = resolveEnemyBoostRefill(typeDef);
    enemy.driftVelocityY = 0;
    enemy.shotSpeed = Number.isFinite(typeDef.shotSpeed) ? typeDef.shotSpeed : ENEMY_SHOT_SPEED;
    enemy.shotAimScale = Number.isFinite(typeDef.shotAimScale) ? typeDef.shotAimScale : 0;
    enemy.shotMaxDy = Number.isFinite(typeDef.shotMaxDy) ? typeDef.shotMaxDy : 0;
    enemy.shotMaxDx = Number.isFinite(typeDef.shotMaxDx) ? typeDef.shotMaxDx : 0;
    enemy.shotCooldownMin = Number.isFinite(typeDef.shotCooldownMin)
        ? typeDef.shotCooldownMin
        : difficultyNumber('regularCooldownMinMs', opener ? 1800 : 1400);
    enemy.shotCooldownMax = Number.isFinite(typeDef.shotCooldownMax)
        ? typeDef.shotCooldownMax
        : difficultyNumber('regularCooldownMaxMs', opener ? 3200 : 2800);
    enemy.health = Number.isFinite(options.health)
        ? options.health
        : (Number.isFinite(typeDef.health) ? typeDef.health : REGULAR_ENEMY_HEALTH);
    enemy.tracksPlayer = options.tracksPlayer === undefined
        ? Boolean(typeDef.tracksPlayer)
        : Boolean(options.tracksPlayer);
    enemy.setFlipX(Boolean(typeDef.flipX));

    if (typeDef.move === 'riser') {
        const mag = Math.abs(Number.isFinite(options.speed) ? options.speed : (typeDef.speed || 180));
        enemy.baseVelocityX = 0;
        enemy.baseVelocityY = -mag;
    } else if (typeDef.move === 'orbiter') {
        enemy.baseVelocityX = 0;
        enemy.baseVelocityY = 20;
        enemy.orbitAngle = Number.isFinite(options.orbitAngle) ? options.orbitAngle : 0;
        enemy.orbitRadius = Number.isFinite(options.orbitRadius) ? options.orbitRadius : 120;
        enemy.orbitCenterX = Number.isFinite(options.orbitCenterX) ? options.orbitCenterX : 400;
        enemy.orbitCenterY = Number.isFinite(options.orbitCenterY) ? options.orbitCenterY : 200;
        enemy.orbitOmega = 1.2;
        enemy.orbitRadiusTarget = Math.max(70, enemy.orbitRadius - 50);
    } else {
        applyApproachSpeed(enemy, Number.isFinite(options.speed)
            ? options.speed
            : (Number.isFinite(typeDef.speed) ? typeDef.speed : REGULAR_ENEMY_SPEED));
    }

    if (typeDef.move === 'strafer') {
        enemy.strafeAmplitude = 120;
        enemy.strafePhase = gameplayRandom() * Math.PI * 2;
        enemy.homeX = spawnX;
    }
    if (typeDef.move === 'mineDropper') {
        enemy.nextMineAt = playtestNow(this) + 500;
        enemy.mineIntervalMs = 900;
    }

    const defaultFireChance = getLevelEnemyFireChance();
    const typedChance = difficultyNumber('typedFireChance', 1);
    // Heat bends spawn arming a few percent either way. A base chance of 1
    // stays guaranteed while hot and only thins while cold.
    const scaleArming = base => {
        const scaled = base * heatIntensity();
        if (scaled >= 1) return 1;
        return Math.min(0.97, Math.max(0, scaled));
    };
    const rollTypedArmed = () => {
        const c = scaleArming(typedChance);
        return c >= 1 ? true : gameplayRandom() < c;
    };
    if (typeof options.canShoot === 'boolean') {
        // Scripted true means eligible, not guaranteed: thin blanket-armed
        // waves through typedFireChance so roster growth stays governed.
        // Explicit false always passes through unarmed.
        enemy.canShoot = options.canShoot === true ? rollTypedArmed() : false;
    } else if (typeof typeDef.canShootDefault === 'boolean') {
        if (!typeDef.canShootDefault) {
            enemy.canShoot = false;
        } else {
            enemy.canShoot = rollTypedArmed();
        }
    } else {
        enemy.canShoot = gameplayRandom() < scaleArming(defaultFireChance);
    }

    if (typeDef.profile === 'interceptor') {
        applyInterceptorTierProfile.call(this, enemy, options);
        return;
    }

    if (type === 'splitterDrone') {
        enemy.nextShotAt = Infinity;
        return;
    }

    const defaultDelay = [
        cadenceMs(difficultyNumber('regularShotDelayMinMs', opener ? 1000 : 700)),
        cadenceMs(difficultyNumber('regularShotDelayMaxMs', opener ? 2600 : 2200))
    ];
    const splitterDelay = type === 'splitter'
        ? [cadenceMs(900), cadenceMs(1500)]
        : null;
    const delayRange = splitterDelay || defaultDelay;
    enemy.nextShotAt = playtestNow(this) + (
        Number.isFinite(options.nextShotDelay)
            ? options.nextShotDelay
            : Phaser.Math.Between(delayRange[0], delayRange[1])
    );
}

function applyInterceptorTierProfile(enemy, options) {
    const opener = difficultyFlag('softInterceptorAim', getLevelDifficultyTier() <= 1);
    enemy.tracksPlayer = options.tracksPlayer === undefined ? true : Boolean(options.tracksPlayer);
    enemy.shotSpeed = INTERCEPTOR_SHOT_SPEED;
    enemy.shotAimScale = difficultyNumber('interceptorAimScale', opener ? 0.55 : 1.45);
    const lead = difficultyNumber('interceptorShotLead', opener ? 90 : 230);
    enemy.shotMaxDy = lead;
    enemy.shotMaxDx = lead;
    enemy.shotCooldownMin = difficultyNumber('interceptorCooldownMinMs', opener ? 1200 : 850);
    enemy.shotCooldownMax = difficultyNumber('interceptorCooldownMaxMs', opener ? 2100 : 1650);
    const fireChance = difficultyNumber('interceptorFireChance', opener ? 0.55 : 0.78);
    enemy.canShoot = typeof options.canShoot === 'boolean'
        ? options.canShoot
        : gameplayRandom() < fireChance;
    enemy.nextShotAt = playtestNow(this) + (
        Number.isFinite(options.nextShotDelay)
            ? options.nextShotDelay
            : Phaser.Math.Between(
                cadenceMs(difficultyNumber('interceptorShotDelayMinMs', opener ? 700 : 500)),
                cadenceMs(difficultyNumber('interceptorShotDelayMaxMs', opener ? 1800 : 1450))
            )
    );
    if (Number.isFinite(options.health)) enemy.health = options.health;
}

function spawnObstacle(options = {}) {
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') return null;

    const ahead = spawnAhead({
        x: options.x,
        y: options.y,
        defaultX: 860,
        defaultYRange: [95, 505]
    });
    const rawY = ahead.y;
    const y = options.skipPathClamp ? rawY : clampYToOpenBands(rawY);
    const x = ahead.x;
    const variant = getObstacleVariant(options.variantKey) || Phaser.Utils.Array.GetRandom(OBSTACLE_VARIANTS);
    const obstacle = obstacles.get(x, y, variant.key);
    if (!obstacle) return null;

    obstacle.setTexture(variant.key);
    const remapped = resolveObstacleTexture(variant.key);
    obstacle.lightFrames = 0;
    if (remapped && obstacle.scene && obstacle.scene.textures.exists(remapped)) {
        const sheet = SPRITES[remapped]?.frameConfig;
        obstacle.setTexture(remapped, sheet ? 0 : undefined);
        if (sheet) obstacle.lightFrames = obstacle.texture.frameTotal - 1; // excludes __BASE
    }
    activateSprite(obstacle, x, y);
    const scale = Number.isFinite(options.scale)
        ? options.scale
        : Phaser.Math.FloatBetween(variant.scale[0], variant.scale[1]);
    obstacle.setScale(scale);
    const speed = Number.isFinite(options.speed)
        ? options.speed
        : Phaser.Math.Between(variant.speed[0], variant.speed[1]);
    applyApproachSpeed(obstacle, speed);
    updateScrollVelocity(obstacle);
    obstacle.setAngularVelocity(Phaser.Math.Between(variant.spin[0], variant.spin[1]));
    obstacle.body.setSize(variant.body[0], variant.body[1], true);
    return obstacle;
}

function getObstacleVariant(variantKey) {
    if (!variantKey) return null;
    return OBSTACLE_VARIANTS.find(variant => variant.key === variantKey) || null;
}

function resolveObstacleTexture(variantKey) {
    const requested = variantKey && currentLevelArt && currentLevelArt[variantKey];
    if (requested && requested !== variantKey) return requested;
    return null;
}

function spawnScheduledPowerups() {
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;

    const powerupsPlan = getActivePowerupPlan();
    while (
        nextPowerupIndex < powerupsPlan.length &&
        levelProgressMs >= powerupsPlan[nextPowerupIndex].progressMs
    ) {
        spawnPowerup.call(this, powerupsPlan[nextPowerupIndex]);
        nextPowerupIndex += 1;
    }
}

function spawnScheduledPathWalls() {
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;

    const levelDef = getLevelDef(currentLevel);
    if (!levelDef.hasPathWalls || !levelDef.pathEvents) return;

    while (
        nextPathEventIndex < levelDef.pathEvents.length &&
        levelProgressMs >= levelDef.pathEvents[nextPathEventIndex].progressMs
    ) {
        const event = levelDef.pathEvents[nextPathEventIndex];
        spawnWallSlice.call(this, event.openBands);
        if (event.routeHint) {
            showFloatingText(this, 400, 145, event.routeHint, '#a8ecff',
                { screenSpace: true, risePx: 0, duration: 3600 });
        }
        nextPathEventIndex += 1;
    }
}

function openBandsSignature(bands) {
    return window.NovaWingCorridor.openBandsSignature(bands);
}

// eslint-disable-next-line no-unused-vars -- pinned corridor-compat wrapper (tests/corridor-math.test.cjs)
function openBandsRoughlyEqual(a, b) {
    return window.NovaWingCorridor.openBandsRoughlyEqual(a, b);
}

function yOverlapsBand(y, band, pad = 0) {
    return window.NovaWingCorridor.yOverlapsBand(y, band, pad);
}

// eslint-disable-next-line no-unused-vars -- pinned corridor-compat wrapper (tests/corridor-math.test.cjs)
function yInOpenBands(y, bands, pad = 0) {
    return window.NovaWingCorridor.yInOpenBands(y, bands, pad);
}

// eslint-disable-next-line no-unused-vars -- pinned corridor-compat wrapper (tests/corridor-math.test.cjs)
function bandHasSignificantOverlap(fromBand, toBands, minOverlap = 90) {
    return window.NovaWingCorridor.bandHasSignificantOverlap(fromBand, toBands, minOverlap);
}

function getClosingRegions(fromBands, toBands) {
    return window.NovaWingCorridor.getClosingRegions(fromBands, toBands, PATH_WARNING_MIN_CLOSE_HEIGHT);
}

function getEscapeDirection(closingBand, safeBands) {
    return window.NovaWingCorridor.getEscapeDirection(closingBand, safeBands);
}

function getVanishingRegions(fromBands, toBands) {
    return window.NovaWingCorridor.getVanishingRegions(fromBands, toBands, PATH_WARNING_MIN_CLOSE_HEIGHT);
}

function findNextBandLayoutChange(pathEvents, fromIndex, referenceBands) {
    return window.NovaWingCorridor.findNextBandLayoutChange(pathEvents, fromIndex, referenceBands);
}

function getPathWarningState() {
    // Machine-readable DEAD END preview for playbots: the bands closing
    // at the next layout change, the bands replacing them, and the ms
    // until the switch. Same lead time the HUD warning uses
    // (PATH_WARNING_LEAD_MS). Ungated on ship position — unlike the HUD
    // text — so bots can pre-position with the lead a human gets from
    // the visibly converging corridor. Uses vanishing regions (set
    // difference), not whole-band closing: a wide corridor splitting in
    // two closes no whole band, yet the ship's part still vanishes.
    // L2 pathEvents only; null when nothing is closing.
    if (typeof currentOpenBands === 'undefined' || !currentOpenBands) return null;
    const lvl = typeof currentLevel === 'number' ? currentLevel : 1;
    const levelDef = typeof getLevelDef === 'function' ? getLevelDef(lvl) : null;
    if (!levelDef || !levelDef.hasPathWalls || !levelDef.pathEvents) return null;
    const nextChange = findNextBandLayoutChange(
        levelDef.pathEvents, nextPathEventIndex, currentOpenBands);
    if (!nextChange || !nextChange.event) return null;
    const switchInMs = nextChange.event.progressMs - levelProgressMs;
    if (!Number.isFinite(switchInMs) || switchInMs > PATH_WARNING_LEAD_MS || switchInMs < -120) return null;
    const closing = getVanishingRegions(currentOpenBands, nextChange.event.openBands);
    if (!closing.length) return null;
    return {
        closing: closing.map(band => [band[0], band[1]]),
        nextBands: (nextChange.event.openBands || []).map(band => [band[0], band[1]]),
        switchInMs: Math.round(switchInMs)
    };
}

function updatePathDeadEndWarnings(frameDelta) {
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') {
        clearPathDeadEndWarnings(this);
        return;
    }

    const levelDef = getLevelDef(currentLevel);
    if (!levelDef.hasPathWalls || !levelDef.pathEvents) {
        clearPathDeadEndWarnings(this);
        return;
    }

    scrollPathWarningMarkers(frameDelta);
    maybeSpawnPathDeadEndWarnings.call(this, levelDef);
    updatePathWarningHud.call(this);
}

function maybeSpawnPathDeadEndWarnings(levelDef) {
    const referenceBands = currentOpenBands;
    if (!referenceBands || !referenceBands.length) return;

    const nextChange = findNextBandLayoutChange(
        levelDef.pathEvents,
        nextPathEventIndex,
        referenceBands
    );
    if (!nextChange) {
        if (activePathWarningKey) {
            // Layout stays open — let existing markers scroll off naturally.
            activePathWarningKey = null;
            hidePathWarningHud();
        }
        return;
    }

    const timeUntil = nextChange.event.progressMs - levelProgressMs;
    if (timeUntil > PATH_WARNING_LEAD_MS || timeUntil < -120) return;

    const closing = getClosingRegions(referenceBands, nextChange.event.openBands);
    if (!closing.length) {
        hidePathWarningHud();
        return;
    }

    const warningKey = nextChange.event.progressMs + ':' + openBandsSignature(closing);
    if (warningKey === activePathWarningKey) return;
    activePathWarningKey = warningKey;

    const safeBands = nextChange.event.openBands || [];
    closing.forEach(region => {
        spawnPathDeadEndWarning.call(this, region, getEscapeDirection(region, safeBands));
    });

    if (sfx && sfx.warning) {
        sfx.warning();
    }
}

function spawnPathDeadEndWarning(region, escapeDir) {
    const scene = this;
    if (!scene || !scene.add) return;

    const top = region[0];
    const bottom = region[1];
    const height = bottom - top;
    if (height < PATH_WARNING_MIN_CLOSE_HEIGHT) return;

    const centerY = (top + bottom) * 0.5;
    const x = 880;
    const width = WALL_SLICE_WIDTH + 18;

    const hazard = scene.add.image(x, centerY, 'pathHazard');
    hazard.setDepth(2);
    hazard.setOrigin(0.5, 0.5);
    hazard.setScale(width / 40, height / 40);
    hazard.setAlpha(0.78);
    hazard.setBlendMode(Phaser.BlendModes.NORMAL);

    const label = scene.add.text(x, centerY - (escapeDir ? 18 : 0), 'DEAD END', {
        fontFamily: 'monospace', resolution: 2,
        fontSize: height > 160 ? '18px' : '15px',
        fill: '#ffe066',
        stroke: '#2a0008',
        strokeThickness: 5,
        align: 'center'
    }).setOrigin(0.5).setDepth(3);

    let chevron = null;
    let subLabel = null;
    if (escapeDir) {
        chevron = scene.add.image(x, centerY + 28, 'pathChevron');
        chevron.setDepth(3);
        chevron.setScale(1.15);
        chevron.setAngle(escapeDir === 'up' ? 0 : 180);
        chevron.setTint(0xffe066);

        subLabel = scene.add.text(x, centerY + 54, escapeDir === 'up' ? 'FLY UP' : 'FLY DOWN', {
            fontFamily: 'monospace', resolution: 2,
            fontSize: '13px',
            fill: '#ff99aa',
            stroke: '#2a0008',
            strokeThickness: 4
        }).setOrigin(0.5).setDepth(3);
    }

    const pulseTargets = [hazard, label];
    if (chevron) pulseTargets.push(chevron);
    if (subLabel) pulseTargets.push(subLabel);

    scene.tweens.add({
        targets: pulseTargets,
        alpha: { from: 0.55, to: 1 },
        duration: 220,
        yoyo: true,
        repeat: 8,
        ease: 'Sine.easeInOut'
    });

    pathWarningMarkers.push({
        parts: pulseTargets,
        baseVelocityX: worldScrollSpeed(),
        createdAt: playtestNow(scene)
    });
}

function scrollPathWarningMarkers(frameDelta) {
    if (!pathWarningMarkers.length) return;

    // Match wall scroll so dead-end markers stay glued to sealing faces.
    const multiplier = Phaser.Math.Linear(
        1,
        difficultyNumber('boostProgressMultiplier', BOOST_LEVEL_PROGRESS_MULTIPLIER),
        boostIntensity
    );
    const dx = worldScrollSpeed() * multiplier * ((frameDelta || 16.67) / 1000);

    pathWarningMarkers = pathWarningMarkers.filter(marker => {
        let anyAlive = false;
        marker.parts.forEach(part => {
            if (!part || !part.active) return;
            part.x += dx;
            anyAlive = true;
            if (part.x < -140) {
                part.destroy();
            }
        });
        marker.parts = marker.parts.filter(part => part && part.active);
        return anyAlive && marker.parts.length > 0;
    });
}

function updatePathWarningHud() {
    if (!player || !player.active || !currentOpenBands) {
        hidePathWarningHud();
        return;
    }

    const levelDef = getLevelDef(currentLevel);
    if (!levelDef.hasPathWalls || !levelDef.pathEvents) {
        hidePathWarningHud();
        return;
    }

    const nextChange = findNextBandLayoutChange(
        levelDef.pathEvents,
        nextPathEventIndex,
        currentOpenBands
    );
    if (!nextChange) {
        hidePathWarningHud();
        return;
    }

    const timeUntil = nextChange.event.progressMs - levelProgressMs;
    if (timeUntil > PATH_WARNING_LEAD_MS || timeUntil < -120) {
        hidePathWarningHud();
        return;
    }

    const closing = getClosingRegions(currentOpenBands, nextChange.event.openBands);
    if (!closing.length) {
        hidePathWarningHud();
        return;
    }

    const playerInClosing = closing.some(band => yOverlapsBand(player.y, band, 12));
    if (!playerInClosing) {
        hidePathWarningHud();
        return;
    }

    const closingBand = closing.find(band => yOverlapsBand(player.y, band, 12)) || closing[0];
    const escapeDir = getEscapeDirection(closingBand, nextChange.event.openBands || []);
    const message = escapeDir === 'up'
        ? 'DEAD END AHEAD — FLY UP'
        : (escapeDir === 'down'
            ? 'DEAD END AHEAD — FLY DOWN'
            : 'DEAD END AHEAD');

    showPathWarningHud(this, message);
}

function showPathWarningHud(scene, message) {
    if (!scene || !scene.add) return;

    if (!pathWarningHud || !pathWarningHud.active) {
        pathWarningHud = scene.add.text(400, 88, message, {
            fontFamily: 'monospace', resolution: 2,
            fontSize: '18px',
            fill: '#ffe066',
            stroke: '#2a0008',
            strokeThickness: 5,
            align: 'center'
        }).setOrigin(0.5).setDepth(12).setScrollFactor(0);

        scene.tweens.add({
            targets: pathWarningHud,
            alpha: { from: 0.55, to: 1 },
            duration: 240,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });
    } else {
        pathWarningHud.setText(message);
        pathWarningHud.setVisible(true);
    }
}

function hidePathWarningHud() {
    if (!pathWarningHud) return;
    if (pathWarningHud.active) {
        pathWarningHud.destroy();
    }
    pathWarningHud = null;
}

function clearPathDeadEndWarnings(scene) {
    pathWarningMarkers.forEach(marker => {
        marker.parts.forEach(part => {
            if (!part) return;
            if (scene && scene.tweens) scene.tweens.killTweensOf(part);
            if (part.active) part.destroy();
        });
    });
    pathWarningMarkers = [];
    activePathWarningKey = null;
    if (pathWarningHud && scene && scene.tweens) {
        scene.tweens.killTweensOf(pathWarningHud);
    }
    hidePathWarningHud();
}

function blockedRangesFromOpenBands(openBands, playHeight = GAME_HEIGHT) {
    return window.NovaWingCorridor.blockedRangesFromOpenBands(openBands, playHeight);
}

// Authored geometry uses the same solid bodies and bullet occlusion as canyon walls.
function spawnScheduledTerrain() {
    const segment = getLevelSegmentDef();
    const events = segment && segment.terrainEvents;
    if (!events) return;
    const vertical = isVerticalScroll();
    while (nextTerrainEventIndex < events.length &&
        levelProgressMs >= events[nextTerrainEventIndex].progressMs) {
        const event = events[nextTerrainEventIndex++];
        event.blocks.forEach(block => {
            spawnWallBlock.call(this,
                vertical ? block.cross : 910 + (block.along || 0),
                vertical ? -110 - (block.along || 0) : block.cross,
                vertical ? block.breadth : block.length,
                vertical ? block.length : block.breadth,
                { texture: block.texture, vertical, artVariant: block.artVariant, litEdge: block.litEdge });
        });
        if (event.cue) showFloatingText(this, 400, 208, event.cue, '#8bdfff', { screenSpace: true });
        if (event.escort) {
            const cross = event.escort.cross;
            spawnEnemy.call(this, { type: event.escort.type,
                x: vertical ? cross : 990, y: vertical ? -190 : cross,
                speed: -155, tracksPlayer: false, canShoot: true,
                nextShotDelay: 1700, health: 1, skipPathClamp: true });
        }
    }
}

function spawnWallSlice(openBands, options = {}) {
    if (!walls || levelEnded || gamePhase !== 'waves') return;

    const worldHeight = getLevelWorldHeight(currentLevel);
    const bands = openBands && openBands.length ? openBands : [[120, 480]];
    const trackLayout = options.trackLayout !== false;
    if (trackLayout) {
        previousOpenBands = currentOpenBands
            ? currentOpenBands.map(band => [band[0], band[1]])
            : null;
        currentOpenBands = bands.map(band => [band[0], band[1]]);
    }
    const layoutBands = trackLayout
        ? currentOpenBands
        : bands.map(band => [band[0], band[1]]);
    const blocked = blockedRangesFromOpenBands(layoutBands, worldHeight);
    const closing = (trackLayout && previousOpenBands)
        ? getClosingRegions(previousOpenBands, layoutBands)
        : [];
    const x = Number.isFinite(options.x) ? options.x : 870;

    // Split very tall solid regions so arcade body scales stay stable.
    // Prefer chunks near the wall texture height to limit vertical stretch.
    const maxChunk = 340;
    const sliceVariant = this.wallArtSequence || 0;
    this.wallArtSequence = (sliceVariant + 1) % 4;
    // Wider than the column step so a broken edge still covers the neighbor.
    const columnWidth = WALL_SLICE_WIDTH + 12;
    const seam = 8;
    // Only the crystal canyon is broken into a lip. Other path art stays rectangular.
    const breakRock = ((currentLevelArt && currentLevelArt.wall) || 'wall') === 'wall';
    const scene = this;
    blocked.forEach(([top, bottom]) => {
        const faceTop = breakRock && top > 2;
        const faceBottom = breakRock && bottom < worldHeight - 2;
        const faces = (faceTop ? 1 : 0) + (faceBottom ? 1 : 0);
        // Recess into the rock only, and leave a solid core so a thin cap is not eaten.
        const budget = faces
            ? Math.min(76, Math.floor(Math.max(0, (bottom - top) - 48) / faces))
            : 0;
        const useTeeth = budget >= 18;
        const topProfile = faceTop && useTeeth ? canyonLipProfile(x, columnWidth, 1, budget) : null;
        const botProfile = faceBottom && useTeeth ? canyonLipProfile(x, columnWidth, 2, budget) : null;
        const topCut = topProfile ? topProfile.cut : 0;
        const botCut = botProfile ? botProfile.cut : 0;
        const massTop = top + topCut;
        const massBottom = bottom - botCut;
        let cursor = massTop;
        while (cursor < massBottom) {
            const chunkBottom = Math.min(massBottom, cursor + maxChunk);
            const drawTop = cursor === massTop ? cursor : cursor - seam;
            const height = chunkBottom - drawTop;
            if (height >= WALL_MIN_BLOCK_HEIGHT) {
                const centerY = (drawTop + chunkBottom) * 0.5;
                const sealsPath = closing.some(region => yOverlapsBand(centerY, region, 0));
                // Narrower than the lip so a shallow neighbor cannot fill the next bay.
                const massWidth = (topProfile || botProfile) ? WALL_SLICE_WIDTH : columnWidth;
                spawnWallBlock.call(scene, x, centerY, massWidth, height, {
                    danger: sealsPath,
                    artVariant: (sliceVariant + Math.floor(cursor / maxChunk)) % 4,
                    column: true,
                    lipTop: false,
                    lipBottom: false
                });
            }
            cursor = chunkBottom;
        }
        // One painted lip follows the curve. Narrow bodies track it so the
        // bay is open air and the peak still stops the hull.
        const spawnLip = (profile, edgeY, intoRock) => {
            if (!profile || profile.cut < 8) return;
            const lipH = profile.cut + seam;
            const tail = edgeY + intoRock * lipH;
            const centerY = (edgeY + tail) * 0.5;
            const sealsPath = closing.some(region => yOverlapsBand(centerY, region, 0));
            spawnWallBlock.call(scene, x, centerY, profile.width, lipH, {
                danger: sealsPath,
                artVariant: sliceVariant,
                column: true,
                lipVisual: true,
                lipProfile: {
                    side: intoRock > 0 ? 'top' : 'bottom',
                    insets: profile.insets
                }
            });
            const segments = profile.insets.length - 1;
            const pitch = profile.width / segments;
            for (let i = 0; i < segments; i++) {
                const peak = Math.min(profile.insets[i], profile.insets[i + 1]);
                const front = edgeY + intoRock * peak;
                const y0 = Math.min(front, tail);
                const y1 = Math.max(front, tail);
                const height = y1 - y0;
                if (height < 8) continue;
                spawnWallBlock.call(scene, profile.left + pitch * (i + 0.5), (y0 + y1) * 0.5, pitch + 2, height, {
                    danger: sealsPath,
                    artVariant: sliceVariant,
                    column: true,
                    collideOnly: true
                });
            }
        };
        spawnLip(topProfile, top, 1);
        spawnLip(botProfile, bottom, -1);
    });
}

/** Fill the viewport with the opening corridor so L2 is a canyon immediately. */
function seedLevelPathWalls(scene) {
    const levelDef = getLevelDef(currentLevel);
    if (!levelDef || !levelDef.hasPathWalls || !levelDef.pathEvents || !levelDef.pathEvents.length) {
        return;
    }

    const firstBands = levelDef.pathEvents[0].openBands;
    previousOpenBands = null;
    currentOpenBands = firstBands.map(band => [band[0], band[1]]);
    scene.wallArtSequence = 0;

    WALL_SEED_XS.forEach((x, index) => {
        spawnWallSlice.call(scene, firstBands, {
            x,
            // Only the last seed updates "previous" layout for danger tinting.
            trackLayout: index === WALL_SEED_XS.length - 1
        });
    });
    // Keep open bands on the authored intro layout after seeding.
    currentOpenBands = firstBands.map(band => [band[0], band[1]]);
    previousOpenBands = null;
}

function canyonEdgeNoise(seed) {
    let n = Math.imul(seed | 0, 0x6d2b79f5);
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
}

function canyonSmoothNoise(x, edge) {
    const x0 = Math.floor(x);
    const blend = x - x0;
    const smooth = blend * blend * (3 - 2 * blend);
    const n0 = canyonEdgeNoise(x0 * 17 + edge * 1000);
    const n1 = canyonEdgeNoise((x0 + 1) * 17 + edge * 1000);
    return n0 + (n1 - n0) * smooth;
}

// How far this point on a lane lip sits back into the rock. 0 keeps the
// authored pinch. The value never crosses into the open band.
function canyonLipInset(worldX, edge, budget) {
    const slow = canyonSmoothNoise(worldX / 200, edge);
    const mid = canyonSmoothNoise(worldX / 64, edge + 5);
    const bay = Math.pow(Math.max(0, (slow - 0.42) / 0.58), 1.15);
    const wobble = Math.max(0, (mid - 0.25) / 0.75) * 0.22;
    return Math.round(Math.min(1, bay * 0.78 + wobble) * budget);
}

function canyonLipProfile(columnX, columnWidth, edge, budget) {
    const width = columnWidth + 8;
    const steps = 16;
    const left = columnX - width / 2;
    const insets = [];
    for (let i = 0; i <= steps; i++) {
        insets.push(canyonLipInset(left + (width * i) / steps, edge, budget));
    }
    return { width, left, insets, cut: Math.max(...insets) };
}

// The installed wall tile is a 96px squash of the atlas, so it reads as a
// brick repeat. Sample the full atlas instead, a little larger than the tile.
function paintCanyonRock(context, source, worldLeft, worldTop, w, h) {
    const sourcePerWorld = source.width > 400 ? 1.15 : 0.4;
    const tileW = source.width / sourcePerWorld;
    const tileH = source.height / sourcePerWorld;
    const col0 = Math.floor(worldLeft / tileW);
    const col1 = Math.floor((worldLeft + w - 1) / tileW);
    const row0 = Math.floor(worldTop / tileH);
    const row1 = Math.floor((worldTop + h - 1) / tileH);
    for (let col = col0; col <= col1; col++) {
        for (let row = row0; row <= row1; row++) {
            context.drawImage(
                source,
                col * tileW - worldLeft,
                row * tileH - worldTop,
                tileW,
                tileH
            );
        }
    }
}

function clipCanyonLip(context, w, h, profile) {
    const insets = profile && profile.insets;
    if (!insets || insets.length < 2) return;
    const last = insets.length - 1;
    context.globalCompositeOperation = 'destination-in';
    context.fillStyle = '#fff';
    context.beginPath();
    if (profile.side === 'top') {
        context.moveTo(0, h);
        context.lineTo(w, h);
        for (let i = last; i >= 0; i--) context.lineTo((w * i) / last, insets[i]);
    } else {
        context.moveTo(0, 0);
        context.lineTo(w, 0);
        for (let i = last; i >= 0; i--) context.lineTo((w * i) / last, h - insets[i]);
    }
    context.closePath();
    context.fill();
}

// One continuous rock field, clipped on the lane lip, so the columns are not bricks.
function paintCanyonColumn(scene, wall, width, height, crop, lips) {
    const tex = scene && scene.textures && scene.textures.get && scene.textures.get('wall');
    const source = (tex && tex.novaWallSource) || (tex && tex.getSourceImage && tex.getSourceImage());
    if (!source || !scene || !scene.textures || typeof document === 'undefined') return false;
    const w = Math.max(4, Math.round(width));
    const h = Math.max(4, Math.round(height));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d');
    if (!context) return false;
    context.imageSmoothingEnabled = true;
    // New columns enter at the same screen X. Sample along the scrolling rock
    // field so each section carries the mineral grain of its neighbor.
    const travel = currentLevel === 2 ? -worldScrollSpeed() * levelProgressMs / 1000 : 0;
    paintCanyonRock(context, source, wall.x - width / 2 + travel, wall.y - height / 2, w, h);
    if (lips && lips.profile) {
        const { side, insets } = lips.profile;
        if (currentLevel === 2) {
            context.beginPath();
            insets.forEach((inset, i) => {
                const x = w * i / (insets.length - 1);
                const y = side === 'top' ? inset : h - inset;
                if (i) context.lineTo(x, y);
                else context.moveTo(x, y);
            });
            // Warm light catches upward-facing ledges. Ceiling overhangs
            // retain the cool reflected light of the embedded crystals.
            context.strokeStyle = side === 'top' ? 'rgba(245,197,145,0.44)' : 'rgba(144,194,216,0.32)';
            context.lineWidth = side === 'top' ? 3.5 : 2;
            context.stroke();
        }
        clipCanyonLip(context, w, h, lips.profile);
    }
    if (!wall.canyonSliceId) wall.canyonSliceId = canyonSliceSerial++;
    const key = 'canyonSlice' + wall.canyonSliceId;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    scene.textures.addCanvas(key, canvas);
    wall.setTexture(key);
    wall.setScale(1, 1);
    wall.setCrop();
    if (wall.body) {
        if (wall.body.updateFromGameObject) wall.body.updateFromGameObject();
        wall.body.setSize(w, h, true);
    }
    return true;
}

function spawnWallBlock(x, y, width, height, options = {}) {
    if (!walls) return null;

    const wallKey = options.texture || (currentLevelArt && currentLevelArt.wall) || 'wall';
    const wall = walls.get(x, y, wallKey);
    if (!wall) return null;

    wall.setTexture(wallKey);
    activateSprite(wall, x, y);
    wall.setOrigin(0.5, 0.5);
    // Cycle through distinct atlas strips without moving the collision body.
    const wallVariant = options.artVariant || 0;
    const variantKey = wallKey + '-' + wallVariant;
    if (wallVariant && this.textures.exists(variantKey)) wall.setTexture(variantKey);
    wall.setFlip(false, false);
    const sourceW = Math.max(1, wall.frame ? wall.frame.width : WALL_TEXTURE_FALLBACK_SIZE);
    const sourceH = Math.max(1, wall.frame ? wall.frame.height : WALL_TEXTURE_FALLBACK_SIZE);
    // Fill the block by center-cropping (never stretching) so atlas cells keep
    // their authored proportions at any block size. The body matches this crop.
    const cover = Math.max(width / sourceW, height / sourceH);
    wall.setScale(cover, cover);
    const crop = (typeof NovaWingWallSpawn !== 'undefined' && NovaWingWallSpawn.coverCropRect)
        ? NovaWingWallSpawn.coverCropRect(sourceW, sourceH, width, height)
        : { x: (sourceW - width / cover) / 2, y: (sourceH - height / cover) / 2, w: width / cover, h: height / cover };
    wall.setCrop(crop.x, crop.y, crop.w, crop.h);
    wall.setDepth(1);
    // Normal walls keep full art color; sealing dead-end walls warm up as a danger cue.
    if (options.danger) {
        wall.setTint(0xff8899);
    } else {
        wall.clearTint();
    }
    wall.isWall = true;
    wall.isDangerWall = Boolean(options.danger);
    wall.canyonLipVisual = Boolean(options.lipVisual);
    const scroll = worldScrollSpeed();
    wall.baseVelocityX = options.vertical ? 0 : scroll;
    wall.baseVelocityY = options.vertical ? -scroll : 0;
    updateScrollVelocity(wall);
    wall.setAngularVelocity(0);
    if (wall.body) {
        wall.body.setAllowGravity(false);
        wall.body.setImmovable(true);
        // Sync the pooled body to the spawned sprite now so the first frames
        // are not tested against a stale position. setSize below replaces it.
        if (wall.body.updateFromGameObject) wall.body.updateFromGameObject();
        // The atlas cell is often much taller than the slice on screen (a 70px
        // canyon ceiling lives in a 320px cell). Sizing the body to the cell
        // pushed solid rock into the open lane. The body is the cropped block.
        wall.body.setSize(Math.max(4, crop.w), Math.max(4, crop.h), true);
        if (options.column && wallKey === 'wall') {
            if (options.collideOnly) {
                // Hidden slices follow the lip. The painted sprite is the curve.
                wall.setScale(1, 1);
                wall.setVisible(false);
                if (wall.body.updateFromGameObject) wall.body.updateFromGameObject();
                wall.body.setSize(Math.max(4, Math.round(width)), Math.max(4, Math.round(height)), true);
            } else {
                paintCanyonColumn(this, wall, width, height, crop, {
                    profile: options.lipProfile || null
                });
                if (options.lipVisual) wall.setDepth(1.02);
            }
        }
        // Pooled bodies keep the prevFrame of their last life (or creation);
        // the reposition above would otherwise replay as motion in the next
        // postUpdate, flinging large-art walls offscreen on frame one.
        if (wall.body.prevFrame) wall.body.prevFrame.copy(wall.body.position);
    }
    // Stamp the spawn frame for the collision grace above. Walls spawn
    // offscreen and scroll in, so two skipped frames cost nothing legit.
    wall.spawnedFrame = typeof game !== 'undefined' && game.loop ? game.loop.frame : null;
    createTerrainLighting(this, wall, width, height, options);

    if (options.danger && this && this.tweens) {
        this.tweens.add({
            targets: wall,
            alpha: { from: 0.72, to: 1 },
            duration: 160,
            yoyo: true,
            repeat: 4
        });
    }
    return wall;
}

function clampYToOpenBands(y, padding = 28) {
    const worldHeight = getLevelWorldHeight(currentLevel);
    if (!currentOpenBands || !currentOpenBands.length) {
        return Phaser.Math.Clamp(y, 80, worldHeight - 80);
    }

    let bestY = y;
    let bestDist = Infinity;
    currentOpenBands.forEach(band => {
        const minY = band[0] + padding;
        const maxY = band[1] - padding;
        if (maxY <= minY) {
            const mid = (band[0] + band[1]) * 0.5;
            const dist = Math.abs(y - mid);
            if (dist < bestDist) {
                bestDist = dist;
                bestY = mid;
            }
            return;
        }
        const clamped = Phaser.Math.Clamp(y, minY, maxY);
        const dist = Math.abs(y - clamped);
        if (dist < bestDist) {
            bestDist = dist;
            bestY = clamped;
        }
    });
    return bestY;
}

function pickOpenBandY(padding = 36) {
    const worldHeight = getLevelWorldHeight(currentLevel);
    if (!currentOpenBands || !currentOpenBands.length) {
        const startY = getLevelDef(currentLevel).startY || 300;
        return Phaser.Math.Clamp(
            Phaser.Math.Between(startY - 120, startY + 120),
            80,
            worldHeight - 80
        );
    }
    const band = Phaser.Utils.Array.GetRandom(currentOpenBands);
    const minY = band[0] + padding;
    const maxY = Math.max(minY + 1, band[1] - padding);
    return Phaser.Math.Between(minY, maxY);
}

function applyLevelWorldBounds(scene, levelId) {
    if (!scene || !scene.physics || !scene.cameras) return;

    const levelDef = getLevelDef(levelId);
    const worldHeight = levelDef.worldHeight || GAME_HEIGHT;
    scene.physics.world.setBounds(0, 0, GAME_WIDTH, worldHeight);
    scene.cameras.main.setBounds(0, 0, GAME_WIDTH, worldHeight);
    scene.cameras.main.setScroll(0, 0);

    if (player && player.active && player.body) {
        player.body.setCollideWorldBounds(true);
    }
    if (playerTwo && playerTwo.active && playerTwo.body) playerTwo.body.setCollideWorldBounds(true);

    // Snap camera to the player's current route immediately.
    const cameraShips = [player, playerTwo].filter(ship => ship && ship.active);
    const cameraY = cameraShips.length
        ? cameraShips.reduce((sum, ship) => sum + ship.y, 0) / cameraShips.length
        : 300;
    if (levelDef.cameraFollowY && cameraShips.length) {
        const targetScrollY = Phaser.Math.Clamp(
            cameraY - GAME_HEIGHT * 0.5,
            0,
            Math.max(0, worldHeight - GAME_HEIGHT)
        );
        scene.cameras.main.setScroll(0, targetScrollY);
    } else {
        scene.cameras.main.setScroll(0, 0);
    }
}

function updateLevelCamera(scene, frameDelta) {
    if (!scene || !scene.cameras) return;
    const cameraShips = [player, playerTwo].filter(ship => ship && ship.active);
    if (!cameraShips.length) return;

    const levelDef = getLevelDef(currentLevel);
    const cam = scene.cameras.main;
    cam.scrollX = 0;

    // Level 1 stays locked. Boss fights pin the arena via setBounds in startBossFight.
    if (!levelDef.cameraFollowY || gamePhase === 'boss') {
        if (!levelDef.cameraFollowY) cam.scrollY = 0;
        return;
    }

    const worldHeight = levelDef.worldHeight || GAME_HEIGHT;
    const maxScroll = Math.max(0, worldHeight - GAME_HEIGHT);
    const dt = frameDelta || 16.67;

    // Look slightly ahead of vertical velocity so climbing a shaft feels intentional.
    const focusY = cameraShips.reduce((sum, ship) => sum + ship.y + (ship.body ? ship.body.velocity.y : 0) * CAMERA_LOOKAHEAD_Y, 0) / cameraShips.length;
    const viewCenter = cam.scrollY + GAME_HEIGHT * 0.5;
    let targetScrollY = cam.scrollY;

    if (focusY < viewCenter - CAMERA_DEADZONE_Y) {
        targetScrollY = focusY + CAMERA_DEADZONE_Y - GAME_HEIGHT * 0.5;
    } else if (focusY > viewCenter + CAMERA_DEADZONE_Y) {
        targetScrollY = focusY - CAMERA_DEADZONE_Y - GAME_HEIGHT * 0.5;
    }

    targetScrollY = Phaser.Math.Clamp(targetScrollY, 0, maxScroll);
    const lerp = Math.min(1, dt * CAMERA_FOLLOW_RATE);
    cam.scrollY = Phaser.Math.Linear(cam.scrollY, targetScrollY, lerp);
}

function getWaveLaneY(laneIndex) {
    const index = Phaser.Math.Clamp(laneIndex, 0, WAVE_LANES.length - 1);
    if (!currentOpenBands || !currentOpenBands.length) {
        return WAVE_LANES[index];
    }

    // Spread authored lanes across whichever canyon routes are currently open.
    const band = currentOpenBands[index % currentOpenBands.length];
    const slotsPerBand = Math.ceil(WAVE_LANES.length / currentOpenBands.length);
    const slot = Math.floor(index / currentOpenBands.length) % slotsPerBand;
    const t = slotsPerBand <= 1 ? 0.5 : (slot + 0.5) / slotsPerBand;
    const pad = 40;
    return Phaser.Math.Linear(band[0] + pad, band[1] - pad, t);
}

function spawnPowerup(plan = {}) {
    if (levelEnded || levelTransitioning || gamePhase !== 'waves') return;

    const scene = this;
    if (!scene || !scene.tweens || !scene.add) return;

    const typeKey = plan.type || 'weapon';
    const type = POWERUP_TYPES[typeKey] || POWERUP_TYPES.weapon;
    const vertical = isVerticalScroll();
    let x;
    let y;
    if (vertical) {
        // Drop from above into the playfield (scroll axis is Y).
        x = Number.isFinite(plan.x) ? plan.x : Phaser.Math.Between(120, 680);
        y = Number.isFinite(plan.y) ? plan.y : -50;
    } else {
        const rawY = Number.isFinite(plan.y) ? plan.y : pickOpenBandY();
        y = clampYToOpenBands(rawY, 22);
        x = Number.isFinite(plan.x) ? plan.x : 850;
    }
    const powerup = powerups.get(x, y, type.texture);
    if (!powerup) return;

    powerup.setTexture(type.texture);
    powerup.powerupType = type.key;
    if (type.key === 'laser') powerup.setTint(0x66f6ff);
    else if (powerup.clearTint) powerup.clearTint();
    activateSprite(powerup, x, y);
    // Slightly slower than enemies so pickups stay readable.
    applyApproachSpeed(powerup, plan.terrainSpeed ? worldScrollSpeed() : (vertical ? -70 : -95));
    updateScrollVelocity(powerup);
    powerup.setAngularVelocity(80);
    powerup.setDepth(5);
    powerup.setBlendMode(Phaser.BlendModes.NORMAL);
    // Larger in vertical mode — easy to spot among dive traffic.
    const display = vertical ? 64 : 52;
    powerup.setDisplaySize(display, display);
    // Centered circle on the orb core (source-texture pixels).
    const bodyRadius = Math.max(14, Math.round(powerup.width * 0.30));
    const bodyOffset = Math.round((powerup.width - bodyRadius * 2) / 2);
    powerup.body.setCircle(bodyRadius, bodyOffset, bodyOffset);

    // Bob on the *perpendicular* axis only — never lock scroll-axis position.
    // Horizontal: bob Y while scrolling on X. Vertical: bob X while scrolling on Y.
    // (Previously bob always tweened absolute Y, which pinned vertical pickups off-screen.)
    if (vertical) {
        scene.tweens.add({
            targets: powerup,
            x: x + 22,
            duration: 900,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });
    } else {
        scene.tweens.add({
            targets: powerup,
            y: y + 18,
            duration: 900,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });
    }
    const baseScaleX = powerup.scaleX;
    const baseScaleY = powerup.scaleY;
    scene.tweens.add({
        targets: powerup,
        scaleX: baseScaleX * 1.12,
        scaleY: baseScaleY * 1.12,
        duration: 480,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
    });

    const aura = scene.add.image(x, y, 'glowOrb');
    aura.setDepth(4);
    aura.setTint(type.key === 'bomb' ? 0xffcc55
        : type.key === 'shield' ? 0x55ffaa
        : type.key === 'repair' ? 0xff6688
        : type.key === 'boost' ? 0x55ccff
        : type.key === 'torrent' ? 0x7dffea
        : type.key === 'phase' ? 0xc56aff
        : 0x66f6ff);
    aura.setBlendMode(Phaser.BlendModes.ADD);
    aura.setAlpha(vertical ? 0.5 : 0.35);
    aura.setScale(vertical ? 1.75 : 1.4);
    powerup.aura = aura;
    scene.tweens.add({
        targets: aura,
        alpha: 0.55,
        scale: 1.7,
        duration: 500,
        yoyo: true,
        repeat: -1
    });
}

function resolveBossEncounterProfile(encounterKey) {
    return levelFlow.encounter(getLevelDef(currentLevel), encounterKey || 'standard');
}

function startBossFight(encounterKey) {
    // Segmented intro/final may enter from non-waves; classic path requires waves.
    if (levelTransitioning && !isSegmentedLevel()) return;
    if (gamePhase === 'boss' && boss && boss.active) return;
    if (gamePhase !== 'waves' && gamePhase !== 'boss' && !isSegmentedLevel()) return;
    if (gamePhase !== 'waves' && !encounterKey) return;

    // Classic waves also end their lifetime when entering the boss encounter.
    segmentScope.reset();
    gamePhase = 'boss';
    currentOpenBands = null;
    previousOpenBands = null;
    clearPathDeadEndWarnings(this);

    if (this.enemySpawnEvent) this.enemySpawnEvent.remove(false);
    if (this.obstacleSpawnEvent) this.obstacleSpawnEvent.remove(false);
    if (this.powerupSpawnEvent) this.powerupSpawnEvent.remove(false);
    if (this.firstPowerupEvent) this.firstPowerupEvent.remove(false);
    clearWeaponRefreshEvent(this);

    deactivateGroup(enemies);
    deactivateGroup(obstacles);
    if (walls) deactivateGroup(walls);
    deactivateGroup(powerups, child => releasePowerup(this, child));
    deactivateGroup(enemyBullets);

    const levelDef = getLevelDef(currentLevel);
    const profile = resolveBossEncounterProfile(encounterKey || 'standard');
    bossEncounterKey = profile.key;
    const authoredBossHealth = Number.isFinite(profile.health)
        ? profile.health
        : ((levelDef && levelDef.bossHealth) || BOSS_MAX_HEALTH);
    bossMaxHealth = Math.max(1, Math.round(authoredBossHealth * difficultyNumber('bossHealthScale', 1)));
    bossEscapeTimeoutAt = 0;
    const escapeTimeout = Number.isFinite(profile.escapeTimeoutMs)
        ? profile.escapeTimeoutMs
        : profile.timeoutMs;
    if (Number.isFinite(escapeTimeout) && escapeTimeout > 0) {
        bossEscapeTimeoutAt = playtestNow(this) + escapeTimeout;
    }

    // Prefer authored bossArenaY (falls back to startY via defineLevel).
    const bossArenaY = Number.isFinite(levelDef.bossArenaY)
        ? levelDef.bossArenaY
        : (Number.isFinite(levelDef.startY) ? levelDef.startY : 300);
    const verticalBoss = combatOrientation === 'up' || profile.entry === 'warpCenter';
    const bossP1Home = verticalBoss ? { x: 400, y: 480 } : { x: 120, y: bossArenaY };
    const bossP2Home = verticalBoss ? { x: 500, y: 480 } : { x: 120,
        y: Phaser.Math.Clamp(bossArenaY + 78, Math.max(54, bossArenaY - 240), bossArenaY + 240) };
    if (player && player.active) applyPlayerOrientation(player, verticalBoss ? 'up' : 'right');
    if (playerTwo && playerTwo.active) applyPlayerOrientation(playerTwo, verticalBoss ? 'up' : 'right');
    // Glide home inside the safe window (field cleared above, first volley at
    // +1400ms) instead of teleporting.
    beginShipGlide(bossP1Home, bossP2Home);
    // Flatten camera to a single screen around the arena for the boss.
    const arenaCenterY = verticalBoss ? 300 : bossArenaY;
    this.physics.world.setBounds(
        0,
        Math.max(0, arenaCenterY - GAME_HEIGHT * 0.5),
        GAME_WIDTH,
        GAME_HEIGHT
    );
    this.cameras.main.setBounds(
        0,
        Math.max(0, arenaCenterY - GAME_HEIGHT * 0.5),
        GAME_WIDTH,
        GAME_HEIGHT
    );
    const arenaTop = Math.max(0, arenaCenterY - GAME_HEIGHT * 0.5);
    if (levelDef.cameraFollowY) {
        this.cameras.main.pan(GAME_WIDTH * 0.5, arenaTop + GAME_HEIGHT * 0.5, 800, 'Sine.easeInOut');
    } else {
        this.cameras.main.setScroll(0, 0);
    }

    const warningLabel = profile.label
        || (currentLevel >= totalLevels()
            ? 'WARNING: FINAL BOSS'
            : 'WARNING: BOSS APPROACHING');
    showFloatingText(this, 400, 130, warningLabel, '#ff6677', { screenSpace: true });
    flashVignette(this, 0xff3355, 0.45);
    if (sfx && sfx.warning) sfx.warning();
    syncLevelMusic('boss');
    bossHealth = bossMaxHealth;
    bossPhase = 1;
    bossPhaseStartedAt = playtestNow(this);
    bossNextVolleyAt = playtestNow(this) + 1400;
    bossNextDroneAt = Infinity;
    bossNextLaserAt = Infinity;

    // Concept B biomechanical art is wider; keep a strong on-screen presence.
    const bossVertKey = currentLevelArt.bossVertical || 'bossVertical';
    const bossHorizKey = currentLevelArt.boss || 'bossShip';
    const hasBossVertical = this.textures && this.textures.exists(bossVertKey);
    const customBossSpec = profile.behavior && NovaWingBosses.catalog[profile.behavior];
    if (profile.behavior && !customBossSpec) throw new Error('Unknown boss behavior: ' + profile.behavior);
    const targetWidth = customBossSpec ? customBossSpec.width : (verticalBoss ? (hasBossVertical ? 220 : 280) : 340);
    if (verticalBoss) {
        // Park above player; prefer dedicated vertical boss art (PR4b).
        const bossKey = hasBossVertical ? bossVertKey : bossHorizKey;
        boss = bosses.create(400, -40, bossKey);
        boss.arenaY = 130;
        boss.verticalMode = true;
        boss.entry = profile.entry || 'warpCenter';
        boss.setDepth(3);
        boss.setVelocity(0, bossMoveSpeed(90));
        boss.setAngle(hasBossVertical ? 0 : 90);
        if (!customBossSpec) {
            boss.setAlpha(0.2);
            segmentScope.tween(this, {
                targets: boss, alpha: 1, duration: 400, ease: 'Sine.easeOut'
            });
        }
    } else {
        boss = bosses.create(920, bossArenaY, bossHorizKey);
        boss.arenaY = bossArenaY;
        boss.verticalMode = false;
        boss.entry = profile.entry || 'horizontal';
        boss.setDepth(3);
        boss.setVelocityX(bossMoveSpeed(-80));
        boss.setAngle(0);
    }
    if (customBossSpec) {
        boss.encounterState = NovaWingBosses.create(profile.behavior, playtestNow(this));
        boss.encounterEffects = segmentScope.own(this.add.graphics().setDepth(4));
        boss.encounterWarnings = [];
    }
    boss.maxPhase = Number.isFinite(profile.maxPhase) ? profile.maxPhase : 3;
    boss.minPhaseMs = Number.isFinite(profile.minPhaseMs) ? profile.minPhaseMs : 0;
    boss.escapeHpRatio = Number.isFinite(profile.escapeHpRatio) ? profile.escapeHpRatio : null;
    const aspect = boss.height > 0 ? boss.width / boss.height : 1.9;
    boss.setDisplaySize(targetWidth, Math.round(targetWidth / aspect));
    if (verticalBoss) {
        // Keep the complete silhouette below the HUD and its health strip.
        boss.arenaY = 116 + boss.displayHeight * 0.5;
    }
    boss.restScaleX = boss.scaleX;
    boss.restScaleY = boss.scaleY;
    if (customBossSpec) installExpansionBossParts.call(this, boss);
    else if (!verticalBoss && levelDef.volleyRig) installVolleyRig(this, boss, levelDef.volleyRig);
    if (verticalBoss && hasBossVertical) {
        const vertBody = (SPRITES[bossVertKey] && SPRITES[bossVertKey].body) || SPRITES.bossVertical.body;
        applySpriteBody(boss, vertBody);
    } else {
        const horizBody = (SPRITES[bossHorizKey] && SPRITES[bossHorizKey].body) || SPRITES.bossShip.body;
        applySpriteBody(boss, horizBody);
        if (verticalBoss && boss.body) {
            // Placeholder rotated boss: swap AABB axes.
            const bw = boss.body.width;
            const bh = boss.body.height;
            boss.body.setSize(bh, bw);
            boss.body.setOffset(
                Math.max(0, (boss.width - bh) * 0.5),
                Math.max(0, (boss.height - bw) * 0.25)
            );
        }
    }

    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }
    const healthY = coopEnabled ? HUD_PANEL_BOTTOM + 14 : 78;
    bossHealthBar = this.add.rectangle(400, healthY, 330, 16, 0x202438, 0.95);
    bossHealthBar.setStrokeStyle(2, 0xff6677, 1);
    bossHealthBar.setDepth(8);
    bossHealthBar.setScrollFactor(0);
    bossHealthFill = this.add.rectangle(236, healthY, 326, 10, 0xff3355, 1);
    bossHealthFill.setOrigin(0, 0.5);
    bossHealthFill.setDepth(9);
    bossHealthFill.setScrollFactor(0);
    updateBossHealthBar();
}

function updateBossFight(time, frameDelta) {
    if (!boss || !boss.active) return;

    updateBossPhase.call(this);
    if (boss.encounterState) {
        updateExpansionBoss.call(this, time, frameDelta);
        return;
    }

    if (!Number.isFinite(boss.arenaY)) boss.arenaY = boss.y;
    const dt = playtestStepSeconds(frameDelta, 0.008, 0.05);

    if (boss.verticalMode) {
        if (boss.y < (boss.arenaY || 130) - 4) {
            boss.setVelocity(0, bossMoveSpeed(110));
        } else if (blackHoleActive && blackHoleConfig) {
            // PR6: orbit the singularity.
            if (!Number.isFinite(boss.orbitAngle)) boss.orbitAngle = -Math.PI / 2;
            if (!Number.isFinite(boss.orbitRadius)) boss.orbitRadius = 150;
            const omega = bossPhase >= 3 ? 0.75 : 0.55;
            boss.orbitAngle += omega * dt;
            const r = boss.orbitRadius + Math.sin(time * 0.002) * 18;
            const bhx = blackHoleConfig.x;
            const bhy = blackHoleConfig.y;
            const tx = bhx + Math.cos(boss.orbitAngle) * r;
            const ty = Math.max(boss.arenaY, bhy + Math.sin(boss.orbitAngle) * r);
            boss.setVelocity((tx - boss.x) * 6, (ty - boss.y) * 6);
        } else {
            boss.setVelocity(0, 0);
            boss.y = boss.arenaY || 130;
            boss.x = 400 + Math.sin(time * 0.0016) * 160;
            // Same readout fix as the horizontal weave below: report the
            // ±160px sway velocity instead of 0 (positions untouched).
            boss.setVelocityX(Math.cos(time * 0.0016) * 256);
        }
        const inPosition = boss.y >= (boss.arenaY || 130) - 8 || blackHoleActive;
        if (time >= bossNextVolleyAt && inPosition) {
            fireBossVolley.call(this, time);
        }
        if (bossPhase >= 2 && time >= bossNextDroneAt && inPosition) {
            spawnBossDroneAdd.call(this, time);
        }
        if (bossPhase >= 3 && time >= bossNextLaserAt && inPosition) {
            fireBossLaserLane.call(this, time);
        }
        return;
    }

    if (boss.x > 655) {
        boss.setVelocityX(bossMoveSpeed(-80));
    } else {
        boss.setVelocityX(0);
        boss.y = boss.arenaY + Math.sin(time * 0.0018) * 125;
        // Report the weave velocity truthfully: playbots extrapolate from
        // body velocity, and a 0 here reads as a parked boss while it
        // sweeps ±125px. Positions are untouched; only the readout changes.
        boss.setVelocityY(Math.cos(time * 0.0018) * 225);
    }

    if (time >= bossNextVolleyAt && boss.x <= 700) {
        fireBossVolley.call(this, time);
    }

    if (boss.volleyRig) updateVolleyRig(boss, time);

    if (bossPhase >= 2 && time >= bossNextDroneAt && boss.x <= 700) {
        spawnBossDroneAdd.call(this, time);
    }

    if (bossPhase >= 3 && time >= bossNextLaserAt && boss.x <= 700) {
        fireBossLaserLane.call(this, time);
    }
}

function installVolleyRig(scene, target, skin) {
    if (!scene.add.spine || !scene.cache.json.exists('boss-volley') ||
        !scene.cache.text.exists(skin) || !scene.textures.exists(skin + '!' + skin + '.png')) return;

    const rig = scene.add.spine(target.x, target.y, 'boss-volley', skin);
    rig.setDepth(target.depth).setScale(target.scaleX, target.scaleY);
    // Sample the authored track from the combat clock, including during entry and pause.
    rig.setActive(false);
    const animation = skin + '-volley';
    target.volleyTrack = rig.animationState.setAnimation(0, animation, false);
    const events = scene.cache.json.get('boss-volley').animations[animation].events;
    target.volleyReleaseMs = events.find(event => event.name === 'release').time * 1000;
    target.volleyRig = rig;
    target.volleyFiredAt = -Infinity;
    target.setVisible(false);
    target.once('destroy', () => rig.destroy());
    updateVolleyRig(target, playtestNow(scene));
}

function updateVolleyRig(target, time) {
    const rig = target.volleyRig;
    const releaseMs = target.volleyReleaseMs;
    const elapsed = time - target.volleyFiredAt;
    // First volley waits for the ship to cross x=700, even if its cooldown expired.
    const entryMs = Math.max(0, target.x - 700) / Math.max(1, Math.abs(target.body.velocity.x)) * 1000;
    const until = Math.max(entryMs, bossNextVolleyAt - time);
    target.volleyTrack.trackTime = (elapsed < target.volleyTrack.animation.duration * 1000 - releaseMs
        ? releaseMs + elapsed : Math.max(0, releaseMs - until)) / 1000;
    rig.setPosition(target.x, target.y).setScale(target.scaleX, target.scaleY);
    rig.setTint(target.tintTopLeft);
    // The Spine renderer multiplies its slot colors. Phaser draws the brief
    // solid-color impact flash on the original body using its FILL shader.
    const flash = target.tintMode === Phaser.TintModes.FILL;
    target.setVisible(flash);
    rig.setVisible(!flash);
    rig.updatePose(0);
}

function installExpansionBossParts(target) {
    const texture = target.texture;
    const source = target.frame;
    target.animatedParts = NovaWingBosses.parts(target.encounterState.id).map(part => {
        const [rx, ry, rw, rh] = part.rect;
        const left = Math.round(rx * source.width);
        const top = Math.round(ry * source.height);
        const width = Math.round((rx + rw) * source.width) - left;
        const height = Math.round((ry + rh) * source.height) - top;
        const frame = 'part-' + part.name;
        if (!texture.has(frame)) texture.add(frame, source.sourceIndex,
            source.cutX + left, source.cutY + top, width, height);
        const sprite = segmentScope.own(this.add.image(target.x, target.y, texture.key, frame).setDepth(3));
        return { name: part.name, sprite,
            x: left + width / 2 - source.width / 2,
            y: top + height / 2 - source.height / 2 };
    });
    // The original root stays the collision body. Render its unchanged pixels
    // through registered parts instead of stretching the whole chassis.
    target.setAlpha(0);
}

function updateExpansionBossParts(target, time) {
    (target.animatedParts || []).forEach(part => {
        const pose = NovaWingBosses.pose(target.encounterState, part.name, time);
        part.sprite.setPosition(target.x + part.x * target.restScaleX + pose.x,
            target.y + part.y * target.restScaleY + pose.y);
        part.sprite.setScale(target.restScaleX, target.restScaleY).setAngle(pose.angle);
        part.sprite.setAlpha(1);
        if (target.isTinted) part.sprite.setTint(target.tintTopLeft);
        else part.sprite.clearTint();
    });
}

function updateExpansionBoss(time, frameDelta) {
    const target = boss;
    const state = target.encounterState;
    const spec = NovaWingBosses.catalog[state.id];
    let ready;
    if (target.verticalMode) {
        ready = target.y >= target.arenaY - 5;
        if (!ready) target.setVelocity(0, 100);
        else {
            target.setVelocity(0, 0);
            target.y = target.arenaY + Math.sin(time * 0.002) * 5;
            target.x = 400 + Math.sin(time * (state.id === 'voidCantor' ? 0.0008 : 0.0013)) * 110;
            // Readout fix (same as the classic settled weaves): report the
            // sweep velocity instead of 0. Positions untouched.
            target.setVelocityX(Math.cos(time * (state.id === 'voidCantor' ? 0.0008 : 0.0013)) *
                (state.id === 'voidCantor' ? 88 : 143));
            target.setVelocityY(Math.cos(time * 0.002) * 10);
        }
    } else {
        ready = target.x <= 655;
        target.setVelocity(ready ? 0 : -100, 0);
        if (ready) {
            target.y = target.arenaY + Math.sin(time * 0.0015) * (state.id === 'foundryWarden' ? 55 : 105);
            // Readout fix (same as the classic settled weaves): report the
            // sweep velocity instead of 0. Positions untouched.
            target.setVelocityY(Math.cos(time * 0.0015) * (state.id === 'foundryWarden' ? 82.5 : 157.5));
        }
    }
    if (state.mode !== 'recovery' && target.attackAnchor) {
        target.setPosition(target.attackAnchor.x, target.attackAnchor.y);
        target.setVelocity(0, 0);
    }
    updateExpansionBossParts(target, time);
    if (!ready) return;
    const action = NovaWingBosses.tick(state, time, bossPhase,
        difficultyNumber('bossTempoScale', 1), player && player.active
            ? (target.verticalMode ? player.x : player.y) : (target.verticalMode ? 400 : 300),
        player && player.active
            ? (target.verticalMode ? player.y : player.x) : (target.verticalMode ? 300 : 400));
    bossNextVolleyAt = state.mode === 'windup' ? state.windupUntil : state.nextAt;
    updateExpansionBossParts(target, time);
    const gfx = target.encounterEffects;
    gfx.clear();
    gfx.setPosition(target.x + (state.id === 'foundryWarden' ? target.displayWidth * 0.12 : 0),
        target.y - (state.id === 'foundryWarden' ? target.displayHeight * 0.07 : 0));
    const charged = state.mode === 'windup';
    const radius = state.id === 'voidCantor' ? target.displayWidth * 0.34 : 24;
    gfx.lineStyle(charged ? 3 : 2, spec.color, charged ? 0.85 : 0.35);
    gfx.strokeCircle(0, 0, radius + Math.sin(time * 0.005) * 3);
    gfx.fillStyle(spec.color, charged ? 0.25 : 0.08);
    gfx.fillCircle(0, 0, radius * 0.6);
    if (state.id === 'foundryWarden') {
        // The shutters themselves use the original image parts; this is core light.
        if (NovaWingBosses.vulnerable(state)) {
            gfx.fillStyle(0xffe58b, 0.65);
            gfx.fillCircle(0, 0, 12 + Math.sin(time * 0.008) * 2);
        }
    } else if (state.id === 'voidCantor') {
        for (let i = 0; i < 4; i++) {
            const angle = time * 0.001 + i * Math.PI / 2;
            gfx.lineBetween(Math.cos(angle) * radius * 0.85, Math.sin(angle) * radius * 0.85,
                Math.cos(angle) * radius * 1.15, Math.sin(angle) * radius * 1.15);
        }
    } else if (state.id === 'prismCaster') {
        const open = state.mode === 'windup' ? 1 : state.mode === 'attack' ? 0.45 : 0.12;
        gfx.lineStyle(2, spec.color, 0.3 + open * 0.55);
        gfx.strokeCircle(-target.displayWidth * 0.05, 0, 8 + open * 14);
        if (state.mode === 'windup' && state.plan && state.plan.lanes) {
            gfx.lineStyle(1, spec.color, 0.45);
            state.plan.lanes.forEach(laneY => {
                gfx.lineBetween(-target.displayWidth * 0.28, 0, -360, laneY - target.y);
            });
        }
    } else if (state.id === 'auroraSentinel') {
        // Charging rays preview the fan's actual angles; effects stay separate
        // from the articulated crystal wings.
        if (charged && state.plan && state.plan.angles) {
            gfx.lineStyle(1, spec.color, 0.4);
            const muzzleY = target.displayHeight * 0.3;
            state.plan.angles.forEach(angle => {
                const radians = angle * Math.PI / 180;
                gfx.lineBetween(0, muzzleY, Math.cos(radians) * 210,
                    muzzleY + Math.sin(radians) * 210);
            });
        }
    } else if (state.id === 'trenchCustodian') {
        // Alternating cores: the venting core glows and previews its attack.
        const upperActive = !state.plan || state.plan.core !== 'lower';
        gfx.fillStyle(upperActive ? 0x3df06a : 0xff4fd8, charged ? 0.7 : 0.2);
        gfx.fillCircle(-target.displayWidth * 0.08,
            upperActive ? -target.displayHeight * 0.12 : target.displayHeight * 0.14,
            10 + (charged ? Math.sin(time * 0.008) * 2 : 0));
        if (charged && state.plan && state.plan.angles) {
            gfx.lineStyle(1, spec.color, 0.4);
            const muzzleX = -target.displayWidth * 0.32;
            state.plan.angles.forEach(angle => {
                const rad = angle * Math.PI / 180;
                gfx.lineBetween(muzzleX, 0, muzzleX + Math.cos(rad) * 210, Math.sin(rad) * 210);
            });
        }
    } else if (state.id === 'tempestCondenser') {
        // Rotating shield gaps, drawn from the same clock the damage gate uses.
        const turn = time * Math.PI * 2 / 6000;
        const radius = target.displayWidth * 0.27;
        for (let k = 0; k < 3; k++) {
            const a = turn + k * Math.PI * 2 / 3;
            gfx.lineStyle(3, 0xffe66d, charged ? 0.95 : 0.55);
            gfx.beginPath();
            gfx.arc(0, 0, radius, a - Math.PI / 6, a + Math.PI / 6);
            gfx.strokePath();
        }
        if (charged && state.plan && state.plan.angles && state.plan.bursts) {
            gfx.lineStyle(1, spec.color, 0.4);
            const muzzleY = target.displayHeight * 0.3;
            state.plan.angles.forEach(angle => {
                const radians = angle * Math.PI / 180;
                gfx.lineBetween(0, muzzleY, Math.cos(radians) * 210,
                    muzzleY + Math.sin(radians) * 210);
            });
        }
    } else if (state.id === 'duneHerald') {
        // Volley previews for composite cycles; lane tells render in windup.
        if (charged && state.plan && state.plan.angles && state.plan.bursts) {
            gfx.lineStyle(1, spec.color, 0.4);
            const muzzleY = target.displayHeight * 0.3;
            state.plan.angles.forEach(angle => {
                const radians = angle * Math.PI / 180;
                gfx.lineBetween(0, muzzleY, Math.cos(radians) * 210,
                    muzzleY + Math.sin(radians) * 210);
            });
        }
        gfx.fillStyle(spec.color, charged ? 0.5 : 0.15);
        gfx.fillCircle(0, target.displayHeight * 0.28, 6 + (charged ? Math.sin(time * 0.01) * 2 : 0));
    } else if (state.id === 'heliosGatekeeper') {
        if (charged && state.plan && state.plan.lanes) {
            gfx.lineStyle(2, spec.color, 0.75);
            state.plan.lanes.forEach((laneX, i) => {
                const dir = state.plan.sweepVx && state.plan.sweepVx[i] < 0 ? -1 : 1;
                const x0 = laneX - target.x;
                const y0 = -target.displayHeight * 0.32;
                gfx.lineBetween(x0, y0, x0 + dir * 44, y0);
                gfx.lineBetween(x0 + dir * 44, y0, x0 + dir * 32, y0 - 8);
                gfx.lineBetween(x0 + dir * 44, y0, x0 + dir * 32, y0 + 8);
            });
        }
        gfx.fillStyle(0xfff3c4, charged ? 0.6 : 0.2);
        gfx.fillCircle(0, target.displayHeight * 0.28, 7 + (charged ? Math.sin(time * 0.01) * 2 : 0));
    } else if (state.id === 'cinderfallTyrant') {
        gfx.fillStyle(0xffd27a, charged ? 0.9 : 0.3);
        gfx.fillCircle(-target.displayWidth * 0.3, 0, charged ? 9 : 5);
        if (state.plan && state.plan.lanes) {
            const baseY = 580 - target.y;
            state.plan.lanes.forEach(laneX => {
                const dx = laneX - target.x;
                gfx.fillStyle(spec.color, charged ? 0.75 : 0.3);
                gfx.fillTriangle(dx - 14, baseY, dx + 14, baseY, dx, baseY - 26);
            });
        }
    } else if (state.id === 'obsidianHierophant') {
        if (state.mode === 'recovery') {
            gfx.lineStyle(2, 0x8a6a2f, 0.5);
            gfx.strokeCircle(0, 0, target.displayWidth * 0.42);
        }
        if (NovaWingBosses.vulnerable(state)) {
            gfx.fillStyle(0xffe58b, charged ? 0.8 : 0.5);
            gfx.fillCircle(0, -target.displayHeight * 0.08, 8 + (charged ? Math.sin(time * 0.01) * 2 : 0));
        }
        if (charged && state.plan && state.plan.lanes) {
            gfx.lineStyle(1, spec.color, 0.55);
            state.plan.lanes.forEach(laneX => {
                gfx.lineBetween(0, target.displayHeight * 0.2, laneX - target.x, 420);
            });
        }
        if (charged && state.plan && state.plan.angles) {
            gfx.lineStyle(1, spec.color, 0.4);
            const muzzleY = target.displayHeight * 0.3;
            state.plan.angles.forEach(angle => {
                const radians = angle * Math.PI / 180;
                gfx.lineBetween(0, muzzleY, Math.cos(radians) * 210, muzzleY + Math.sin(radians) * 210);
            });
        }
    } else if (state.id === 'gardenEngine') {
        const firing = (state.plan && state.plan.sections) || [];
        const sections = state.sections || {};
        const dw = target.displayWidth;
        const dh = target.displayHeight;
        [['mortar', -0.32], ['lasher', 0], ['battery', 0.32]].forEach(([name, fy]) => {
            const dead = sections[name] && sections[name].destroyed;
            const active = charged && firing.includes(name);
            gfx.fillStyle(dead ? 0x3a4a3a : spec.color, dead ? 0.5 : active ? 0.9 : 0.25);
            gfx.fillCircle(-dw * 0.32, dh * fy, active ? 8 : 4);
            if (active) {
                gfx.lineStyle(1, spec.color, 0.5);
                gfx.strokeCircle(-dw * 0.32, dh * fy, 12 + Math.sin(time * 0.01) * 2);
            }
        });
        if (charged && state.plan && state.plan.blooms) {
            gfx.lineStyle(1, spec.color, 0.4);
            state.plan.blooms.forEach(bloom => {
                gfx.lineBetween(-dw * 0.32, -dh * 0.32, bloom.x - target.x, bloom.y - target.y);
            });
        }
    } else if (state.id === 'neonChoir') {
        const dw = target.displayWidth;
        const dh = target.displayHeight;
        [-0.26, 0, 0.26].forEach((fy, i) => {
            gfx.fillStyle(i === 1 ? 0xff4fd8 : 0x2ee6c8, charged ? 0.85 : 0.25);
            gfx.fillCircle(-dw * 0.34, dh * fy, charged ? 7 + Math.sin(time * 0.012 + i * 2) * 2 : 4);
            if (charged) {
                gfx.lineStyle(1, spec.color, 0.5);
                gfx.strokeCircle(-dw * 0.34, dh * fy, 12 + Math.sin(time * 0.01 + i) * 3);
            }
        });
        if (charged && state.plan && state.plan.motes) {
            gfx.lineStyle(1, spec.color, 0.4);
            state.plan.motes.forEach(mote => {
                gfx.lineBetween(-dw * 0.34, 0, mote.x - target.x, mote.y - target.y);
            });
        }
    } else {
        const muzzleX = -target.displayWidth * 0.32;
        for (const offset of [-32, 32]) {
            const firing = charged && (state.plan.batteryOffset === null || state.plan.batteryOffset === offset);
            gfx.fillStyle(spec.color, firing ? 0.9 : 0.18);
            gfx.fillCircle(muzzleX, offset, firing ? 7 : 3);
            if (firing) {
                gfx.lineStyle(1, spec.color, 0.45);
                state.plan.angles.forEach(angle => {
                    const rad = angle * Math.PI / 180;
                    gfx.lineBetween(muzzleX, offset, muzzleX + Math.cos(rad) * 210,
                        offset + Math.sin(rad) * 210);
                });
            }
        }
    }
    if (!action) return;
    if (action.kind === 'windup') {
        target.attackAnchor = { x: target.x, y: target.y };
        const plan = action.plan;
        target.encounterWarnings = (target.encounterWarnings || []).filter(w => w.active && w.isBloomTelegraph);
        if (plan.lanes) plan.lanes.forEach(cross => {
            const vertical = plan.kind === 'sigilLanes' || plan.kind === 'eruptionColumns'
                || plan.kind === 'flareLance' || plan.kind === 'gateDischarge';
            const loud = plan.kind === 'gateDischarge' || plan.kind === 'tideResonance';
            const warning = segmentScope.own(this.add.rectangle(vertical ? cross : 400,
                vertical ? 300 : cross, vertical ? plan.thickness : 800,
                vertical ? 580 : plan.thickness, spec.color, loud ? 0.32 : 0.16).setDepth(5));
            warning.setStrokeStyle(loud ? 4 : 2, spec.color, loud ? 1 : 0.95);
            warning.combatTelegraph = { kind: 'laser', x: vertical ? cross : 400,
                y: vertical ? 300 : cross, w: vertical ? plan.thickness : 800,
                h: vertical ? 580 : plan.thickness, activatesAt: action.activatesAt, endsAt: action.endsAt };
            target.encounterWarnings.push(warning);
        });
        if (plan.blooms) plan.blooms.forEach(bloom => {
            const ring = segmentScope.own(this.add.circle(bloom.x, bloom.y, bloom.r, spec.color, 0.10).setDepth(5));
            ring.setStrokeStyle(2, spec.color, 0.9);
            ring.isBloomTelegraph = true;
            ring.combatTelegraph = { kind: 'bloom', x: bloom.x, y: bloom.y, r: bloom.r,
                activatesAt: action.activatesAt, endsAt: action.endsAt };
            target.encounterWarnings.push(ring);
        });
        if (plan.motes) plan.motes.forEach(mote => {
            const ring = segmentScope.own(this.add.circle(mote.x, mote.y, mote.r, spec.color, 0.10).setDepth(5));
            ring.setStrokeStyle(2, spec.color, 0.9);
            ring.isBloomTelegraph = true;
            ring.combatTelegraph = { kind: 'mote', x: mote.x, y: mote.y, r: mote.r,
                activatesAt: action.activatesAt + mote.fuseMs, endsAt: action.activatesAt + mote.fuseMs };
            target.encounterWarnings.push(ring);
        });
        sfx.laserWarn(target.x);
    } else if (action.kind === 'attack') {
        target.encounterWarnings.forEach(w => { if (w.active && !w.isBloomTelegraph) w.destroy(); });
        target.encounterWarnings = (target.encounterWarnings || []).filter(w => w.active && w.isBloomTelegraph);
        fireExpansionBossAttack.call(this, target, action.plan, action.endsAt);
    } else if (action.kind === 'recovery') {
        target.attackAnchor = null;
    }
}

function bossMissileColor(target, color) {
    if (target && target.encounterState && target.encounterState.id === 'gardenEngine') return 0xff9430;
    return color;
}

function detonateSporeBloom(target, bloom) {
    if (!target || !target.active || boss !== target || gamePhase !== 'boss') return;
    (target.encounterWarnings || []).forEach(warning => {
        const mark = warning && warning.combatTelegraph;
        if (warning.active && warning.isBloomTelegraph && mark &&
            mark.x === bloom.x && mark.y === bloom.y) warning.destroy();
    });
    createExplosion(this, bloom.x, bloom.y, 10, { palette: 'cyan', flash: true });
    sfx.enemyShoot(bloom.x);
    const count = 8;
    const speed = 135 * difficultyNumber('bossShotSpeedScale', 1);
    for (let i = 0; i < count; i++) {
        if (enemyBullets.getChildren().filter(b => b.active).length >= 100) return;
        const angle = (i / count) * Math.PI * 2 + Math.PI / 8;
        const spore = enemyBullets.get(bloom.x, bloom.y, 'enemyBullet');
        if (!spore) return;
        spore.setTexture('enemyBullet');
        activateSprite(spore, bloom.x, bloom.y);
        spore.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
        faceHostileRound(spore, Math.cos(angle), Math.sin(angle));
        spore.setDepth(2);
        spore.body.setSize(spore.width * 0.7, spore.height * 0.7, true);
    }
}

function detonateTideMote(target, mote) {
    if (!target || !target.active || boss !== target || gamePhase !== 'boss') return;
    (target.encounterWarnings || []).forEach(warning => {
        const mark = warning && warning.combatTelegraph;
        if (warning.active && warning.isBloomTelegraph && mark &&
            mark.x === mote.x && mark.y === mote.y) warning.destroy();
    });
    createExplosion(this, mote.x, mote.y, 10, { palette: 'cyan', flash: true });
    sfx.enemyShoot(mote.x);
    const now = playtestNow(this);
    // Two seekers per mote: three stacked with the lanes and phase-3 volleys
    // into more homing pressure than the rest of the campaign asks for.
    const count = 2;
    const speed = 150 * difficultyNumber('bossShotSpeedScale', 1);
    for (let i = 0; i < count; i++) {
        if (enemyBullets.getChildren().filter(b => b.active).length >= 100) return;
        const angle = (i / count) * Math.PI * 2 + Math.PI / 6;
        const orb = enemyBullets.get(mote.x, mote.y, 'tideSeeker');
        if (!orb) return;
        orb.setTexture('tideSeeker');
        activateSprite(orb, mote.x, mote.y);
        orb.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
        faceHostileRound(orb, Math.cos(angle), Math.sin(angle));
        orb.setDepth(2);
        orb.body.setSize(orb.width * 0.7, orb.height * 0.7, true);
        orb.tideSeeker = { t0: now, steerMs: 1450, turn: 1.65 };
    }
}

function spawnExpansionBossMissile(target, angle, speed, color, offset = 0) {
    if (!target.active || boss !== target || gamePhase !== 'boss') return;
    if (enemyBullets.getChildren().filter(b => b.active).length >= 100) return;
    const x = target.x + (target.verticalMode ? offset : -target.displayWidth * 0.32);
    const y = target.y + (target.verticalMode ? target.displayHeight * 0.3 : offset);
    const missile = enemyBullets.get(x, y, 'missile');
    if (!missile) return;
    missile.setTexture('missile');
    activateSprite(missile, x, y);
    const radians = angle * Math.PI / 180;
    const velocity = speed * difficultyNumber('bossShotSpeedScale', 1);
    missile.setVelocity(Math.cos(radians) * velocity, Math.sin(radians) * velocity);
    missile.setAngle(angle - 180).setDepth(4).setTint(color);
    missile.body.setSize(missile.width * 0.7, missile.height * 0.5, true);
}

function fireExpansionBossAttack(target, plan, endsAt) {
    const spec = NovaWingBosses.catalog[target.encounterState.id];
    if (plan.lanes) {
        const vertical = plan.kind === 'sigilLanes' || plan.kind === 'eruptionColumns'
            || plan.kind === 'flareLance' || plan.kind === 'gateDischarge';
        const stagger = plan.kind === 'gateDischarge' ? 90 : 0;
        plan.lanes.forEach((cross, laneIndex) => {
            const ignite = () => {
                const key = vertical ? 'bossLaserVertical' : 'bossLaser';
                const laser = enemyBullets.get(vertical ? cross : 400, vertical ? 300 : cross, key);
                if (!laser) return;
                laser.setTexture(key);
                activateSprite(laser, vertical ? cross : 400, vertical ? 300 : cross);
                laser.setDisplaySize(vertical ? plan.thickness : 800, vertical ? 580 : plan.thickness);
                laser.body.setSize(laser.width, laser.height, true);
                const sweep = plan.kind === 'flareLance' && Array.isArray(plan.sweepVx)
                    ? Number(plan.sweepVx[laneIndex]) : 0;
                laser.setVelocity(Number.isFinite(sweep) ? sweep : 0, 0).setDepth(5);
                if (plan.kind !== 'tideResonance') laser.setTint(spec.color);
                laser.isBossLaser = true;
                laser.combatExpiresAt = endsAt;
                laser.nextHitEffectAt = 0;
                segmentScope.delay(this, Math.max(1, endsAt - playtestNow(this)), () => {
                    if (laser.active && laser.isBossLaser) releaseSprite(laser);
                });
            };
            if (stagger > 0 && laneIndex > 0) segmentScope.delay(this, laneIndex * stagger, ignite);
            else ignite();
        });
        sfx.laserFire(target.x);
    }
    if (plan.kind === 'eruptionColumns' && plan.sparks) {
        for (let spark = 0; spark < plan.sparks; spark++) {
            segmentScope.delay(this, 150 + spark * 220, () => {
                if (!target.active || boss !== target || gamePhase !== 'boss') return;
                const aim = player && player.active ? player : { x: 200, y: 300 };
                const originX = target.x - target.displayWidth * 0.32;
                const angle = Math.atan2(aim.y - target.y, aim.x - originX) * 180 / Math.PI;
                spawnExpansionBossMissile.call(this, target, angle, plan.sparkSpeed || 260, 0xff7a2a, 0);
            });
        }
    }
    if (plan.blooms) {
        plan.blooms.forEach(bloom => {
            segmentScope.delay(this, Math.max(1, bloom.fuseMs || 950), () => {
                detonateSporeBloom.call(this, target, bloom);
            });
        });
        sfx.missile(target.x);
    }
    if (plan.motes) {
        plan.motes.forEach(mote => {
            segmentScope.delay(this, Math.max(1, mote.fuseMs || 1100), () => {
                detonateTideMote.call(this, target, mote);
            });
        });
        sfx.missile(target.x);
    }
    // Lanes and volleys fire independently so one plan can combine both.
    // Existing plans carry only one arm, so their behavior is unchanged.
    if (plan.kind === 'iceFan') {
        plan.angles.forEach(angle => spawnExpansionBossMissile.call(this, target, angle, plan.speed, bossMissileColor(target, spec.color)));
        sfx.missile(target.x);
    } else if (plan.angles && plan.bursts) {
        for (let burst = 0; burst < plan.bursts; burst++) {
            segmentScope.delay(this, (plan.volleyDelayMs || 0) + burst * 240, () => {
                plan.angles.forEach((angle, i) => spawnExpansionBossMissile.call(this,
                    target, angle + (burst - 1) * 5, plan.speed, bossMissileColor(target, spec.color),
                    Number.isFinite(plan.batteryOffset) ? plan.batteryOffset : i % 2 ? 32 : -32));
                if (target.active && boss === target) sfx.missile(target.x);
            });
        }
        if (plan.escorts && enemies.getChildren().filter(e => e.active).length < 6) {
            [170, 430].forEach(y => spawnEnemy.call(this, { allowDuringBoss: true, x: 820, y,
                type: 'regular', speed: -145, tracksPlayer: false, health: 1, canShoot: false }));
        }
    }
}

function fireBossVolley(time) {
    if (!boss || !boss.active) return;

    const volleyDelay = scaleDelayRange(
        BOSS_VOLLEY_DELAYS[bossPhase] || BOSS_VOLLEY_DELAYS[1],
        difficultyNumber('bossTempoScale', 1)
    );
    const shotScale = difficultyNumber('bossShotSpeedScale', 1);
    const missileSpeed = (BOSS_PHASE_MISSILE_SPEED[bossPhase] || BOSS_MISSILE_SPEED) * shotScale;
    bossNextVolleyAt = time + Phaser.Math.Between(volleyDelay.min, volleyDelay.max);
    if (boss.volleyRig) boss.volleyFiredAt = time;

    if (boss.verticalMode) {
        // Fire downward (positive Y); aim on player X.
        const speedMag = Math.abs(missileSpeed);
        const launchers = [
            { x: boss.x - 48, y: boss.y + 70 },
            { x: boss.x, y: boss.y + 80 },
            { x: boss.x + 48, y: boss.y + 70 }
        ];
        if (bossPhase >= 3) {
            launchers.push(
                { x: boss.x - 90, y: boss.y + 60 },
                { x: boss.x + 90, y: boss.y + 60 }
            );
        }
        launchers.forEach((launcher, index) => {
            const missile = enemyBullets.get(launcher.x, launcher.y, 'missile');
            if (!missile) return;
            const playerVelocityX = player && player.body ? player.body.velocity.x : 0;
            const dx = Phaser.Math.Clamp(
                (player.x - launcher.x) * 1.05 + playerVelocityX * 0.16,
                -240,
                240
            ) + (index - 1) * 28;
            missile.setTexture('missile');
            activateSprite(missile, launcher.x, launcher.y);
            missile.isBossLaser = false;
            missile.nextHitEffectAt = null;
            missile.setVelocity(dx * shotScale, speedMag);
            missile.setAngle(90 + dx * 0.05);
            missile.setDepth(4);
            missile.body.setSize(missile.width * 0.55, missile.height * 0.55);
            missile.body.setOffset(missile.width * 0.08, missile.height * 0.22);
        });
        sfx.missile(boss ? boss.x : 400);
        return;
    }

    const launchers = [
        { x: boss.x - 122, y: boss.y - 42 },
        { x: boss.x - 136, y: boss.y },
        { x: boss.x - 122, y: boss.y + 42 }
    ];
    if (bossPhase >= 3) {
        launchers.push(
            { x: boss.x - 132, y: boss.y - 72 },
            { x: boss.x - 132, y: boss.y + 72 }
        );
    }

    launchers.forEach((launcher, index) => {
        const missile = enemyBullets.get(launcher.x, launcher.y, 'missile');
        if (!missile) return;

        const playerVelocityY = player.body ? player.body.velocity.y : 0;
        const dy = Phaser.Math.Clamp(
            (player.y - launcher.y) * 1.05 + playerVelocityY * 0.16,
            -240,
            240
        ) + (index - 1) * 34;
        missile.setTexture('missile');
        activateSprite(missile, launcher.x, launcher.y);
        missile.isBossLaser = false;
        missile.nextHitEffectAt = null;
        missile.setVelocity(missileSpeed, dy * shotScale);
        missile.setAngle(dy * 0.08);
        missile.setDepth(4);
        missile.body.setSize(missile.width * 0.55, missile.height * 0.55);
        missile.body.setOffset(missile.width * 0.08, missile.height * 0.22);
    });

    sfx.missile(boss ? boss.x : 700);
}

function bossPhaseDamageFloor() {
    // Phase-gated encounters (profile minPhaseMs) hold HP at the next phase
    // threshold until the current phase has read for its minimum; aimed fire
    // can reach the gate early but cannot skip the phase. The kill is never
    // gated: phase 3 always has floor 0. Call sites: hitBoss, detonateBomb.
    const minMs = boss && Number.isFinite(boss.minPhaseMs) ? boss.minPhaseMs : 0;
    if (!(minMs > 0) || !boss || !boss.active) return 0;
    if (playtestNow(getActiveScene()) - bossPhaseStartedAt >= minMs) return 0;
    const maxHealth = bossMaxHealth || BOSS_MAX_HEALTH;
    if (bossPhase <= 1) return Math.ceil(maxHealth * BOSS_PHASE_2_HEALTH_RATIO);
    if (bossPhase === 2) return Math.ceil(maxHealth * BOSS_PHASE_3_HEALTH_RATIO);
    return 0;
}

function updateBossPhase() {
    const nextPhase = getBossPhase();
    if (nextPhase <= bossPhase) return;

    bossPhase = nextPhase;
    bossPhaseStartedAt = playtestNow(this);
    const now = playtestNow(this);
    const message = boss && boss.encounterState
        ? 'PHASE ' + bossPhase + ': ' + NovaWingBosses.catalog[boss.encounterState.id].phases[bossPhase - 1]
        : (bossPhase === 2 ? 'PHASE 2: DRONES DEPLOYED' : 'PHASE 3: LASER LANES');
    const color = bossPhase === 2 ? '#ffcc55' : '#ff6677';
    showFloatingText(this, 400, 134, message, color, { screenSpace: true, risePx: 0 });
    sfx.bossPhase(bossPhase, boss ? boss.x : 650);
    triggerHitStop(this, 65);
    flashVignette(this, bossPhase === 2 ? 0xffcc55 : 0xff6677, 0.35);

    if (boss && boss.active) {
        boss.setTint(bossPhase === 2 ? 0xffcc55 : 0xff6677);
        const phaseBoss = boss;
        segmentScope.delay(this, 210, () => {
            if (phaseBoss.active) phaseBoss.clearTint();
        });
    }

    bossNextVolleyAt = Math.min(bossNextVolleyAt, now + 520);
    if (bossPhase === 2) {
        bossNextDroneAt = now + 850;
    } else if (bossPhase === 3) {
        bossNextDroneAt = Math.min(bossNextDroneAt, now + 550);
        bossNextLaserAt = now + 1150;
    }
    updateBossHealthBar();
}

function getBossPhase() {
    const maxHealth = bossMaxHealth || BOSS_MAX_HEALTH;
    const healthRatio = bossHealth / maxHealth;
    let phase = 1;
    if (healthRatio <= BOSS_PHASE_3_HEALTH_RATIO) phase = 3;
    else if (healthRatio <= BOSS_PHASE_2_HEALTH_RATIO) phase = 2;
    const maxPhase = (boss && Number.isFinite(boss.maxPhase)) ? boss.maxPhase : 3;
    return Math.min(phase, maxPhase);
}

function spawnBossDroneAdd(time) {
    if (!boss || !boss.active) return;

    const droneDelay = scaleDelayRange(
        BOSS_DRONE_DELAYS[bossPhase] || BOSS_DRONE_DELAYS[2],
        difficultyNumber('bossTempoScale', 1)
    );
    bossNextDroneAt = time + Phaser.Math.Between(droneDelay.min, droneDelay.max);
    const useInterceptor = bossPhase >= 3 && gameplayRandom() < 0.55;

    if (boss.verticalMode) {
        const droneX = Phaser.Math.Clamp(
            boss.x + Phaser.Math.Between(-180, 180),
            80,
            720
        );
        const drone = spawnEnemy.call(this, {
            allowDuringBoss: true,
            x: droneX,
            y: -50,
            type: useInterceptor ? 'interceptor' : 'regular',
            speed: useInterceptor ? -235 : -190,
            tracksPlayer: useInterceptor,
            health: useInterceptor ? 2 : 1,
            canShoot: true,
            nextShotDelay: Phaser.Math.Between(650, 1100),
            skipPathClamp: true
        });
        if (drone) {
            drone.setTint(0xffcc55);
            segmentScope.delay(this, 120, () => {
                if (drone.active) drone.clearTint();
            });
        }
        return;
    }

    const arenaY = Number.isFinite(boss.arenaY) ? boss.arenaY : boss.y;
    const droneY = Phaser.Math.Clamp(
        boss.y + Phaser.Math.Between(-150, 150),
        arenaY - 210,
        arenaY + 210
    );
    const drone = spawnEnemy.call(this, {
        allowDuringBoss: true,
        x: 850,
        y: droneY,
        type: useInterceptor ? 'interceptor' : 'regular',
        speed: useInterceptor ? -235 : -190,
        tracksPlayer: useInterceptor,
        health: useInterceptor ? 2 : 1,
        canShoot: true,
        nextShotDelay: Phaser.Math.Between(650, 1100)
    });

    if (!drone) return;

    drone.setTint(0xffcc55);
    segmentScope.delay(this, 120, () => {
        if (drone.active) drone.clearTint();
    });

    if (bossPhase >= 3 && gameplayRandom() < 0.35) {
        const wingman = spawnEnemy.call(this, {
            allowDuringBoss: true,
            x: 890,
            y: Phaser.Math.Clamp(arenaY * 2 - droneY, arenaY - 210, arenaY + 210),
            type: 'regular',
            speed: -205,
            tracksPlayer: false,
            health: 1,
            canShoot: true,
            nextShotDelay: Phaser.Math.Between(800, 1250)
        });

        if (wingman) {
            wingman.setTint(0xffcc55);
            segmentScope.delay(this, 120, () => {
                if (wingman.active) wingman.clearTint();
            });
        }
    }
}

function fireBossLaserLane(time) {
    if (!boss || !boss.active) return;

    const laserDelay = scaleDelayRange(
        { min: BOSS_LASER_DELAY_MIN_MS, max: BOSS_LASER_DELAY_MAX_MS },
        difficultyNumber('bossTempoScale', 1)
    );
    bossNextLaserAt = time + Phaser.Math.Between(laserDelay.min, laserDelay.max);

    // Vertical mode (K15): constant-X strips (vertical lanes on screen).
    if (boss.verticalMode) {
        const laneX = Phaser.Math.Clamp(player ? player.x : boss.x, 100, 700);
        const warning = segmentScope.own(this.add.rectangle(laneX, 300, 36, 620, 0xff3355, 0.16));
        warning.combatTelegraph = { kind: 'laser', x: laneX, y: 300, w: 28, h: 580,
            activatesAt: time + BOSS_LASER_WARNING_MS,
            endsAt: time + BOSS_LASER_WARNING_MS + BOSS_LASER_ACTIVE_MS };
        warning.setStrokeStyle(2, 0xfff0aa, 0.95);
        warning.setDepth(6);
        warning.setScrollFactor(0);

        sfx.laserWarn(laneX);
        segmentScope.tween(this, {
            targets: warning,
            alpha: 0.78,
            duration: 110,
            yoyo: true,
            repeat: Math.max(1, Math.floor(BOSS_LASER_WARNING_MS / 220)),
            ease: 'Sine.easeInOut'
        });

        segmentScope.delay(this, BOSS_LASER_WARNING_MS, () => {
            if (warning.active) warning.destroy();
            if (!boss || !boss.active || victoryPending || levelEnded) return;

            const laserKey = (this.textures && this.textures.exists('bossLaserVertical'))
                ? 'bossLaserVertical'
                : 'bossLaser';
            const laser = enemyBullets.get(laneX, 300, laserKey);
            if (!laser) return;

            laser.setTexture(laserKey);
            activateSprite(laser, laneX, 300);
            laser.isBossLaser = true;
            laser.combatExpiresAt = playtestNow(this) + BOSS_LASER_ACTIVE_MS;
            laser.nextHitEffectAt = 0;
            laser.setVelocity(0, 0);
            laser.setDepth(5);
            laser.setAlpha(0.95);
            if (laserKey === 'bossLaserVertical') {
                laser.setAngle(0);
                laser.body.setSize(28, 580, true);
            } else {
                // Fallback: 800×40 strip sized in source pixels so world AABB is a lane.
                laser.setAngle(0);
                laser.setDisplaySize(40, 620);
                const sx = Math.abs(laser.scaleX) || 1;
                const sy = Math.abs(laser.scaleY) || 1;
                laser.body.setSize(28 / sx, 580 / sy, true);
            }
            sfx.laserFire(laneX);
            flashVignette(this, 0xff3355, 0.22);

            segmentScope.delay(this, BOSS_LASER_ACTIVE_MS, () => {
                if (laser.active && laser.isBossLaser) releaseSprite(laser);
            });
        });
        return;
    }

    const arenaY = Number.isFinite(boss.arenaY) ? boss.arenaY : 300;
    const laneY = Phaser.Math.Clamp(player ? player.y : boss.y, arenaY - 220, arenaY + 220);
    const warning = segmentScope.own(this.add.rectangle(400, laneY, 820, 30, 0xff3355, 0.16));
    warning.combatTelegraph = { kind: 'laser', x: 400, y: laneY, w: 800, h: 24,
        activatesAt: time + BOSS_LASER_WARNING_MS,
        endsAt: time + BOSS_LASER_WARNING_MS + BOSS_LASER_ACTIVE_MS };
    warning.setStrokeStyle(2, 0xfff0aa, 0.95);
    warning.setDepth(6);

    sfx.laserWarn(400);
    segmentScope.tween(this, {
        targets: warning,
        alpha: 0.78,
        duration: 110,
        yoyo: true,
        repeat: Math.max(1, Math.floor(BOSS_LASER_WARNING_MS / 220)),
        ease: 'Sine.easeInOut'
    });

    segmentScope.delay(this, BOSS_LASER_WARNING_MS, () => {
        if (warning.active) warning.destroy();
        if (!boss || !boss.active || victoryPending || levelEnded) return;

        const laser = enemyBullets.get(400, laneY, 'bossLaser');
        if (!laser) return;

        laser.setTexture('bossLaser');
        activateSprite(laser, 400, laneY);
        laser.isBossLaser = true;
        laser.combatExpiresAt = playtestNow(this) + BOSS_LASER_ACTIVE_MS;
        laser.nextHitEffectAt = 0;
        laser.setVelocity(0, 0);
        laser.setAngle(0);
        laser.setDepth(5);
        laser.setAlpha(0.95);
        laser.body.setSize(800, 24, true);
        sfx.laserFire(400);
        flashVignette(this, 0xff3355, 0.22);

        segmentScope.delay(this, BOSS_LASER_ACTIVE_MS, () => {
            if (laser.active && laser.isBossLaser) releaseSprite(laser);
        });
    });
}

function updateBossHealthBar() {
    if (!bossHealthFill) return;
    const maxHealth = bossMaxHealth || BOSS_MAX_HEALTH;
    const color = bossPhase >= 3 ? 0xff6677 : (bossPhase >= 2 ? 0xffcc55 : 0xff3355);
    bossHealthFill.setFillStyle(color, 1);
    bossHealthFill.setDisplaySize(326 * Phaser.Math.Clamp(bossHealth / maxHealth, 0, 1), 10);
}

/**
 * Intro-boss escape (L3): does not award kill / victory; advances segment.
 * Safe no-op if no next segment.
 */
function bossEscapes(reason) {
    if (!boss || !boss.active || victoryPending || levelEnded) return;
    if (resolveBossEncounterProfile(bossEncounterKey).outcome !== 'escape') return;

    bossEscapeTimeoutAt = 0;
    const bossX = boss.x;
    const bossY = boss.y;

    deactivateGroup(enemyBullets);
    deactivateGroup(enemies);
    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }
    createExplosion(this, bossX + 40, bossY, 40, { palette: 'cyan', ring: true });
    flashVignette(this, 0x8866ff, 0.4);
    showFloatingText(this, 400, 140, 'TARGET ESCAPING — PURSUE', '#ffcc55', { screenSpace: true });
    if (sfx && sfx.warning) sfx.warning();

    if (boss.active) boss.destroy();
    boss = null;
    bossHealth = 0;
    bossEncounterKey = null;
    gamePhase = 'waves';

    finishLevelSegment(this, reason || 'escape');
}

// Hull breakup plays on the scene clock, then the results card. Rewards and
// the level-complete flags still land in the same call as the kill.
const BOSS_DEATH_REVEAL_MS = 1400;
const BOSS_DEATH_BEATS = [
    { at: 0, ox: 0.14, oy: 0, qty: 28, palette: 'orange', shake: 0.0034, boom: 1.1 },
    { at: 140, ox: -0.24, oy: -0.2, qty: 16, palette: 'cyan' },
    { at: 250, ox: -0.18, oy: 0.24, qty: 16, palette: 'red' },
    { at: 420, ox: 0.3, oy: 0.02, qty: 30, palette: 'orange', shake: 0.005, boom: 1.25, ring: true, crack: true },
    { at: 660, ox: 0.02, oy: -0.18, qty: 18, palette: 'cyan' },
    { at: 900, ox: 0, oy: 0, qty: 70, palette: 'orange', shake: 0.011, boom: 1.55, ring: true, finale: true }
];
let bossDeathRevealMs = 0;

function bossDeathPoint(shell, wreck, beat) {
    const lx = beat.ox * wreck.w;
    const ly = beat.oy * wreck.h;
    const rad = shell.rotation || 0;
    return {
        x: shell.x + lx * Math.cos(rad) - ly * Math.sin(rad),
        y: shell.y + lx * Math.sin(rad) + ly * Math.cos(rad)
    };
}

function spawnBossDeathShell(scene, bossSprite) {
    const shell = scene.add.container(bossSprite.x, bossSprite.y).setDepth(3);
    const pieces = [];
    const parts = (bossSprite.animatedParts || []).filter(part => part.sprite && part.sprite.active);
    if (parts.length) {
        parts.forEach(part => {
            const sprite = part.sprite;
            const img = scene.add.image(sprite.x - bossSprite.x, sprite.y - bossSprite.y, sprite.texture.key, sprite.frame.name);
            img.setScale(sprite.scaleX, sprite.scaleY);
            img.setAngle(sprite.angle);
            shell.add(img);
            pieces.push({
                img,
                ox: sprite.x - bossSprite.x,
                oy: sprite.y - bossSprite.y
            });
        });
    } else {
        const frame = bossSprite.frame;
        const texW = frame.width || frame.realWidth || bossSprite.width;
        const texH = frame.height || frame.realHeight || bossSprite.height;
        shell.setAngle(bossSprite.angle || 0);
        [
            { u: 0, v: 0, ox: -1, oy: -1 },
            { u: 0.5, v: 0, ox: 1, oy: -1 },
            { u: 0, v: 0.5, ox: -1, oy: 1 },
            { u: 0.5, v: 0.5, ox: 1, oy: 1 }
        ].forEach(quad => {
            const img = scene.add.image(0, 0, bossSprite.texture.key, frame.name);
            img.setDisplaySize(bossSprite.displayWidth, bossSprite.displayHeight);
            img.setCrop(quad.u * texW, quad.v * texH, texW * 0.5, texH * 0.5);
            if (bossSprite.flipX) img.setFlipX(true);
            if (bossSprite.flipY) img.setFlipY(true);
            shell.add(img);
            pieces.push({
                img,
                ox: quad.ox * bossSprite.displayWidth * 0.25,
                oy: quad.oy * bossSprite.displayHeight * 0.25
            });
        });
    }
    return {
        shell,
        pieces,
        w: Math.max(80, bossSprite.displayWidth || 200),
        h: Math.max(60, bossSprite.displayHeight || 120)
    };
}

function bossDeathEmber(scene, shell, x, y, tint) {
    if (!scene.textures || !scene.textures.exists('glowOrb')) return;
    const ember = scene.add.image(x, y, 'glowOrb');
    ember.setTint(tint);
    ember.setBlendMode(Phaser.BlendModes.ADD);
    ember.setScale(0.55);
    ember.setAlpha(0.95);
    shell.add(ember);
    scene.tweens.add({
        targets: ember,
        alpha: 0.4,
        scale: 0.9,
        duration: 120,
        yoyo: true,
        repeat: 8
    });
}

function bossDeathShock(scene, x, y, scale, tint) {
    const ring = scene.add.circle(x, y, 16, tint, 0.02).setDepth(5);
    ring.setStrokeStyle(4, tint, 0.95);
    ring.setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
        targets: ring,
        scale,
        alpha: 0,
        duration: scale > 12 ? 460 : 340,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy()
    });
}

function playBossDeath(scene, wreck) {
    const shell = wreck.shell;
    const pieces = wreck.pieces;
    pieces.forEach(piece => piece.img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL));
    scene.time.delayedCall(70, () => {
        pieces.forEach(piece => {
            // setTint preserves the fill mode, so switch to MULTIPLY for the ember glow.
            if (piece.img.active) piece.img.setTint(0xffaa77).setTintMode(Phaser.TintModes.MULTIPLY);
        });
    });
    bossDeathEmber(scene, shell, wreck.w * 0.16, 0, 0xff6622);
    bossDeathEmber(scene, shell, -wreck.w * 0.08, wreck.h * 0.12, 0xffcc44);
    scene.tweens.add({
        targets: shell,
        x: shell.x + 8,
        duration: 32,
        yoyo: true,
        repeat: 12,
        ease: 'Sine.easeInOut'
    });

    const beats = fxQualityTier === 'low'
        ? BOSS_DEATH_BEATS.filter(beat => beat.at === 0 || beat.finale || beat.crack)
        : BOSS_DEATH_BEATS;
    beats.forEach(beat => {
        scene.time.delayedCall(beat.at, () => {
            if (!shell.scene) return;
            const point = bossDeathPoint(shell, wreck, beat);
            createExplosion(scene, point.x, point.y, beat.qty, {
                palette: beat.palette,
                ring: Boolean(beat.ring),
                debris: Boolean(beat.finale)
            });
            if (beat.boom && sfx && sfx.explosion) sfx.explosion(beat.boom, point.x);
            if (beat.shake) shakeCombatCamera(scene, beat.finale ? 220 : 120, beat.shake);
            if (beat.at === 0) flashVignette(scene, 0xffcc88, 0.45);
            if (beat.crack) {
                bossDeathShock(scene, shell.x, shell.y, 9, 0xff8844);
                pieces.forEach(piece => {
                    const len = Math.hypot(piece.ox, piece.oy) || 1;
                    scene.tweens.add({
                        targets: piece.img,
                        x: piece.img.x + (piece.ox / len) * 34,
                        y: piece.img.y + (piece.oy / len) * 34,
                        angle: piece.img.angle + Math.sign(piece.ox || 1) * 10,
                        duration: 260,
                        ease: 'Quad.easeOut'
                    });
                });
            }
            if (!beat.finale) return;

            flashVignette(scene, 0xffeeaa, 0.62);
            bossDeathShock(scene, point.x, point.y, 18, 0xfff2c4);
            scene.tweens.killTweensOf(shell);
            pieces.forEach(piece => {
                scene.tweens.killTweensOf(piece.img);
                const len = Math.hypot(piece.ox, piece.oy) || 1;
                scene.tweens.add({
                    targets: piece.img,
                    x: piece.img.x + (piece.ox / len) * 110,
                    y: piece.img.y + (piece.oy / len) * 110,
                    angle: piece.img.angle + Math.sign(piece.ox || 1) * 36,
                    alpha: 0,
                    scaleX: piece.img.scaleX * 1.15,
                    scaleY: piece.img.scaleY * 1.15,
                    duration: 420,
                    ease: 'Sine.easeIn'
                });
            });
            scene.time.delayedCall(460, () => {
                if (shell.scene) shell.destroy();
            });
        });
    });
}

function holdLevelResult(scene, sessionGen, revealMs, reveal) {
    const fire = () => {
        if (sessionGen !== runtimeSessionGen) return;
        reveal();
    };
    if (revealMs > 0) scene.time.delayedCall(revealMs, fire);
    else window.setTimeout(fire, 0);
}

function defeatBoss(bossSprite) {
    if (victoryPending || levelTransitioning) return;

    // Intro encounters never die — escape instead (even on overkill).
    if (resolveBossEncounterProfile(bossEncounterKey).outcome === 'escape') {
        bossEscapes.call(this, 'overkill');
        return;
    }

    const wreck = spawnBossDeathShell(this, bossSprite);
    const bossX = bossSprite.x;
    const bossY = bossSprite.y;

    deactivateGroup(enemyBullets);
    deactivateGroup(enemies);
    if (walls) deactivateGroup(walls);
    bossSprite.destroy();
    boss = null;
    bossHealth = 0;
    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }
    playBossDeath(this, wreck);

    // Award the boss kill before locking this level's stats on the server.
    const reward = levelFlow.reward(getLevelDef(currentLevel), bossEncounterKey || 'standard');
    enemiesKilled += reward.kills;
    score += reward.score;
    refillBoost(this, BOOST_MAX, bossX, bossY);
    updateScoreText();

    bossDeathRevealMs = BOSS_DEATH_REVEAL_MS;
    finishLevelSegment(this, 'bossDefeated');
}

function finishLevelSegment(scene, reason) {
    const outcome = levelFlow.afterSegment(getLevelDef(currentLevel), levelSegment);
    if (outcome.next) advanceLevelSegment(scene, outcome.next, reason);
    else completeLevel.call(scene);
}

function completeLevel() {
    if (levelEnded || victoryPending || levelTransitioning) {
        bossDeathRevealMs = 0;
        return;
    }
    const revealMs = bossDeathRevealMs;
    bossDeathRevealMs = 0;
    segmentScope.reset();
    levelTransitioning = true;
    this.physics.pause();
    const isFinalLevel = Boolean(bonusTestingLevel) || currentLevel >= getEffectiveLevelDefs().filter(level => !level.bonus).length;
    const clearedLevel = currentLevel;
    const levelScope = getLevelLeaderboardScope(clearedLevel);
    const levelTimeMs = Math.max(0, playtestNow(this) - levelAttemptStartTime);
    const levelScore = Math.max(0, score - levelStartScore);
    const levelKills = Math.max(0, enemiesKilled - levelStartKills);
    const levelAccuracy = getLevelRunAccuracy();
    const levelContinues = Math.max(0, continuesUsed - levelStartContinuesUsed);
    const scoreEligible = isLeaderboardEligibleSession();
    const sessionGen = runtimeSessionGen;
    const scene = this;
    // Lock the run clock before showing results. Name entry happens in the
    // results card and therefore never becomes part of the official time.
    if (scoreEligible) {
        completeScopedRunOnServer(levelRunState, {
            score: levelScore,
            kills: levelKills,
            accuracy: levelAccuracy,
            continues: levelContinues
        });
        if (isFinalLevel) {
            completeScopedRunOnServer(campaignRunState, {
                score,
                kills: enemiesKilled,
                accuracy: getRunAccuracy(),
                continues: continuesUsed
            });
        }
    }

    if (!isFinalLevel) {
        holdLevelResult(scene, sessionGen, revealMs, () => {
            if (levelEnded || victoryPending) return;
            musicDirector.stop();
            if (sfx.levelClear) sfx.levelClear(clearedLevel);
            else sfx.victory();
            endLevel.call(scene, 'LEVEL ' + clearedLevel + ' CLEAR', '#55ffaa', {
                continueToNext: true,
                completed: true,
                completionTimeMs: levelTimeMs,
                skipLeaderboard: !scoreEligible,
                scope: levelScope,
                score: levelScore,
                kills: levelKills,
                accuracy: levelAccuracy,
                continues: levelContinues,
                leaderboardState: levelRunState
            });
        });
        return;
    }

    if (bonusTestingLevel || validationTestingLevel) {
        holdLevelResult(scene, sessionGen, revealMs, () => {
            if (levelEnded) return;
            levelTransitioning = false;
            if (sfx.levelClear) sfx.levelClear(clearedLevel);
            endLevel.call(scene, validationTestingLevel ? 'VALIDATION STAGE CLEAR' : 'BONUS STAGE CLEAR', '#55ffaa', {
                completed: true, completionTimeMs: levelTimeMs, skipLeaderboard: true
            });
        });
        return;
    }
    victoryPending = true;
    const completionTimeMs = playtestNow(this) - levelStartTime;
    holdPlayerAnimation(this, PLAYER_ANIMATION_KEYS.victory, Infinity);
    holdLevelResult(scene, sessionGen, revealMs, () => {
        musicDirector.stop();
        if (sfx.campaignVictory) sfx.campaignVictory();
        else sfx.victory();
        showCampaignVictoryBeat(scene, () => {
            if (sessionGen !== runtimeSessionGen) return;
            endLevel.call(scene, 'CAMPAIGN COMPLETE', '#55ffaa', {
                completed: true,
                completionTimeMs,
                skipLeaderboard: !scoreEligible,
                scope: makeLeaderboardScope('campaign', getDifficultyMode()),
                score,
                kills: enemiesKilled,
                accuracy: getRunAccuracy(),
                continues: continuesUsed,
                leaderboardState: campaignRunState,
                finalLevelSubmission: {
                    scope: levelScope,
                    timeMs: levelTimeMs,
                    score: levelScore,
                    kills: levelKills,
                    accuracy: levelAccuracy,
                    continues: levelContinues,
                    leaderboardState: levelRunState
                }
            });
        });
    });
}

function showCampaignVictoryBeat(scene, onComplete) {
    const veil = scene.add.rectangle(400, 300, 800, 600, 0x030713, 0.94)
        .setDepth(70).setScrollFactor(0);
    const rule = scene.add.rectangle(400, 310, 460, 2, 0x66f6ff, 0.9)
        .setDepth(71).setScrollFactor(0);
    const title = scene.add.text(400, 246, 'THE STAR IS QUIET', {
        fontFamily: 'monospace', resolution: 2, fontSize: '39px', fontStyle: 'bold',
        fill: '#eafcff', stroke: '#176c9a', strokeThickness: 5
    }).setOrigin(0.5).setDepth(71).setScrollFactor(0).setName('campaign-victory');
    const subtitle = scene.add.text(400, 352, 'THE SQUADRON MADE IT HOME', {
        fontFamily: 'monospace', resolution: 2, fontSize: '19px', fill: '#ffe66d'
    }).setOrigin(0.5).setDepth(71).setScrollFactor(0);
    const nodes = [veil, rule, title, subtitle];
    nodes.forEach(node => node.setAlpha(0));
    scene.tweens.add({ targets: nodes, alpha: 1, duration: 360, ease: 'Sine.easeOut' });
    scene.time.delayedCall(2200, () => {
        nodes.forEach(node => node.destroy());
        onComplete();
    });
}

function beginNextLevel() {
    if (victoryPending) return;
    if (levelEnded && !awaitingNextLevel) return;
    if (currentLevel >= totalLevels()) return;
    awaitingNextLevel = false;
    levelEnded = false;
    levelCompleted = false;
    startLevel.call(this, currentLevel + 1, { fromClear: true });
}

function debugSkipToLevel(levelId) {
    if (levelEnded || victoryPending || awaitingNextLevel) return;
    const target = Phaser.Math.Clamp(levelId, 1, totalLevels());
    // Debug skips address the shipped catalog only: leaving validation mode.
    if (typeof getValidationLevelDef === 'function' && !getValidationLevelDef(target)) {
        validationTestingLevel = null;
    }
    if (target === currentLevel && gamePhase === 'waves' && !levelTransitioning && !levelSegment) return;
    markSessionLeaderboardIneligible();
    startLevel.call(this, target, { fromClear: false, debugSkip: true });
}

function startLevel(levelId, options = {}) {
    hideFirstRunTutorial();
    if (levelEnded || victoryPending) return;

    levelCompleted = false;
    segmentScope.reset();
    segmentEnterGen += 1;
    this.cameras.main.setZoom(1);
    this.cameras.main.setRotation(0);
    levelTransitioning = true;
    // Validation ids (90+) live outside the positional 1..N catalog: resolve
    // the def directly instead of clamping into the shipped range.
    const validationDef = (typeof getValidationLevelDef === 'function')
        ? getValidationLevelDef(levelId) : null;
    currentLevel = validationDef ? validationDef.id : Phaser.Math.Clamp(levelId, 1, totalLevels());
    const levelDef = validationDef || getLevelDef(currentLevel);
    applyLevelArt(this, currentLevel);
    applyBackgroundTheme(this, currentLevel);
    levelAttemptStartTime = playtestNow(this);
    levelStartScore = score;
    levelStartKills = enemiesKilled;
    levelStartShotsFired = shotsFired;
    levelStartShotsHit = shotsHit;
    levelStartContinuesUsed = continuesUsed;
    levelRunState = isLeaderboardEligibleSession()
        ? startScopedRunOnServer(getLevelLeaderboardScope(currentLevel))
        : null;

    if (this.enemySpawnEvent) this.enemySpawnEvent.remove(false);
    if (this.obstacleSpawnEvent) this.obstacleSpawnEvent.remove(false);
    if (this.powerupSpawnEvent) this.powerupSpawnEvent.remove(false);
    if (this.firstPowerupEvent) this.firstPowerupEvent.remove(false);
    clearWeaponRefreshEvent(this);

    if (boss) {
        if (boss.active) boss.destroy();
        boss = null;
    }
    bossHealth = 0;
    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }

    deactivateGroup(enemies);
    deactivateGroup(obstacles);
    if (walls) deactivateGroup(walls);
    deactivateGroup(powerups, child => releasePowerup(this, child));
    deactivateGroup(enemyBullets);
    deactivateGroup(bullets);
    if (bosses) deactivateGroup(bosses);

    gamePhase = 'waves';
    levelSegment = null;
    scrollMode = (levelDef && levelDef.scrollMode === 'vertical') ? 'vertical' : 'horizontal';
    combatOrientation = 'right';
    bossMaxHealth = BOSS_MAX_HEALTH;
    bossEncounterKey = null;
    bossEscapeTimeoutAt = 0;
    clearBlackHoleState();
    levelProgressMs = 0;
    nextTerrainEventIndex = 0;
    nextPowerupIndex = 0;
    nextPathEventIndex = 0;
    shipGlide = null;
    currentOpenBands = null;
    previousOpenBands = null;
    clearPathDeadEndWarnings(this);
    lastWavePatternKey = null;
    nextRearHunterAt = 0;
    playerInvulnerableUntil = playtestNow(this) + 1500;

    // Play-test bot: top up lives between stages so mid-campaign deaths after a
    // hard boss fight don't make later levels un-testable.
    if (isPlaytestBotSession()) {
        lives = Math.max(lives, 4);
        updateLivesText();
    }

    if (player && player.active) {
        const startY = Number.isFinite(levelDef.startY) ? levelDef.startY : 300;
        player.setPosition(120, startY);
        player.setVelocity(0, 0);
        player.clearTint();
        applyPlayerOrientation(player, 'right');
        playPlayerAnimation(player, PLAYER_ANIMATION_KEYS.flight);
    }
    if (playerTwo && playerTwo.active) {
        const startY = Number.isFinite(levelDef.startY) ? levelDef.startY : 300;
        playerTwo.setPosition(120, Phaser.Math.Clamp(startY + 92, 54, 546));
        playerTwo.setVelocity(0, 0);
        playerTwo.setTint(0xffa6e7);
        applyPlayerOrientation(playerTwo, 'right');
        playPlayerAnimation(playerTwo, PLAYER_ANIMATION_KEYS.flight);
    }
    applyLevelWorldBounds(this, currentLevel);
    // Paint the canyon immediately so the mid route is readable before progress ticks.
    if (levelDef.hasPathWalls) {
        seedLevelPathWalls(this);
    }

    updateLevelText();
    const banner = options.debugSkip
        ? 'DEBUG: LEVEL ' + currentLevel
        : 'LEVEL ' + currentLevel + ': ' + levelDef.name;
    showFloatingText(this, 400, 130, banner, '#66f6ff', { screenSpace: true });
    if (levelDef.introHint) {
        showFloatingText(this, 400, 170, levelDef.introHint, '#ffcc55', { screenSpace: true });
    }
    flashVignette(this, 0x66f6ff, 0.35);
    syncLevelMusic('waves');
    if (this.physics && this.physics.world && this.physics.world.isPaused) {
        this.physics.resume();
    }

    segmentScope.delay(this, options.fromClear ? 700 : 250, () => {
        if (levelEnded || victoryPending) return;

        // Honor ?boss= on mid-run level skips (debug L key / bot level jumps).
        const bossSkip = options.bossSkip || getDebugBossSkip();
        if (bossSkip && !options.fromClear) {
            debugSkipToBoss(this, bossSkip);
            return;
        }

        if (isSegmentedLevel()) {
            const first = levelDef.segments[0];
            levelTransitioning = false;
            if (first && first.id) {
                advanceLevelSegment(this, first.id, 'startLevel');
            }
            return;
        }

        gamePhase = 'waves';
        levelSegment = null;
        levelTransitioning = false;
        beginWaveCombat(this, difficultyNumber('firstWaveDelayMs', FIRST_WAVE_DELAY_MS));
    });
}

/**
 * Advance to a named segment on a segmented level (L3+).
 * Enter handlers own scheduling / boss / orientation.
 */
function clearBlackHoleState() {
    blackHoleActive = false;
    blackHolePreview = false;
    blackHoleConfig = null;
    hazardRingState = null;
    blackHoleLastDangerAt = 0;
    destroyBlackHoleVisuals();
}

function advanceLevelSegment(scene, nextId, reason) {
    if (!nextId || levelEnded || victoryPending) return;
    const levelDef = getLevelDef(currentLevel);
    if (!levelDef || !Array.isArray(levelDef.segments)) return;

    let segDef = null;
    for (let i = 0; i < levelDef.segments.length; i++) {
        if (levelDef.segments[i] && levelDef.segments[i].id === nextId) {
            segDef = levelDef.segments[i];
            break;
        }
    }
    if (!segDef) {
        if (typeof console !== 'undefined') {
            console.warn('[NovaWing] unknown segment id:', nextId, 'reason:', reason);
        }
        return;
    }

    // A segment owns all its combat timers, entities, and camera effects.
    segmentScope.reset();
    segmentEnterGen += 1;
    if (boss) boss.destroy();
    boss = null;
    bossHealth = 0;
    bossEncounterKey = null;
    bossEscapeTimeoutAt = 0;
    if (bossHealthBar) bossHealthBar.destroy();
    if (bossHealthFill) bossHealthFill.destroy();
    bossHealthBar = bossHealthFill = null;
    clearBlackHoleState();
    deactivateGroup(enemies);
    deactivateGroup(obstacles);
    deactivateGroup(enemyBullets);
    deactivateGroup(bullets);
    deactivateGroup(powerups, child => releasePowerup(scene, child));
    if (walls) deactivateGroup(walls);
    nextPathEventIndex = 0;
    currentOpenBands = previousOpenBands = null;
    clearPathDeadEndWarnings(scene);
    scene.cameras.main.setZoom(1);
    scene.cameras.main.setRotation(0);
    levelSegment = nextId;
    applyLevelArt(scene, currentLevel, segDef);
    if (segDef.scrollMode === 'vertical' || segDef.scrollMode === 'horizontal') {
        scrollMode = segDef.scrollMode;
    }
    if (segDef.combatOrientation === 'up' || segDef.combatOrientation === 'right') {
        combatOrientation = segDef.combatOrientation;
    }

    // Clear wave spawn timer between segments.
    if (scene.enemySpawnEvent) {
        scene.enemySpawnEvent.remove(false);
        scene.enemySpawnEvent = null;
    }
    clearWeaponRefreshEvent(scene);

    const kind = getSegmentKind(segDef);
    if (kind === 'boss') {
        enterBossSegment(scene, segDef);
    } else if (kind === 'transition') {
        enterTransition(scene, segDef);
    } else {
        enterProgressWaves(scene, segDef, reason);
    }
}

function enterBossSegment(scene, segDef) {
    levelTransitioning = false;
    gamePhase = 'waves'; // startBossFight expects waves unless already boss
    const encounter = (segDef && segDef.bossEncounter)
        || 'standard';
    if (segDef && segDef.scrollMode) scrollMode = segDef.scrollMode;
    if (segDef && segDef.combatOrientation) combatOrientation = segDef.combatOrientation;

    const levelDef = getLevelDef(currentLevel);
    const profile = resolveBossEncounterProfile(encounter);
    const wantsBh = profile.arena === 'blackHole' && levelDef && levelDef.blackHole;
    if (wantsBh) {
        blackHolePreview = false;
        blackHoleActive = true;
        blackHoleConfig = Object.assign({}, BLACK_HOLE_DEFAULTS, levelDef.blackHole);
        ensureBlackHoleVisuals(scene);
        hazardRingState = {
            phase: 'idle',
            mode: HAZARD_RING.modePrimary,
            radius: 280,
            targetRadius: 90,
            telegraphEndsAt: 0,
            lethalEndsAt: 0,
            cooldownEndsAt: playtestNow(scene) + 2500
        };
    } else {
        clearBlackHoleState();
    }

    syncLevelMusic('boss');
    startBossFight.call(scene, encounter);
}

function enterProgressWaves(scene, segDef, reason) {
    levelTransitioning = false;
    gamePhase = 'waves';
    levelProgressMs = 0;
    nextTerrainEventIndex = 0;
    nextPowerupIndex = 0;
    lastWavePatternKey = null;
    nextRearHunterAt = 0;
    if (segDef && segDef.scrollMode) scrollMode = segDef.scrollMode;
    if (segDef && segDef.combatOrientation) combatOrientation = segDef.combatOrientation;

    // Clear any leftover intro boss / bars if we skipped the transition path.
    if (boss) {
        if (boss.active) boss.destroy();
        boss = null;
    }
    bossHealth = 0;
    bossEncounterKey = null;
    bossEscapeTimeoutAt = 0;
    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }
    if (bosses) deactivateGroup(bosses);
    // Debug setSegment(finalBoss→topdown) must not keep arena gravity.
    clearBlackHoleState();

    // Level boot ('create'/'startLevel') places ships instantly — the screen is
    // fresh. Later segments glide home so the ship never visibly jumps.
    const openingPlunge = reason === 'create' || reason === 'startLevel';
    if (player && player.active && combatOrientation === 'up') {
        applyPlayerOrientation(player, 'up');
        if (openingPlunge) {
            player.body.reset(400, 460);
            player.setVelocity(0, 0);
        } else {
            beginShipGlide({ x: 400, y: 460 },
                playerTwo && playerTwo.active ? { x: 500, y: 460 } : null);
        }
    } else if (player && player.active) {
        applyPlayerOrientation(player, 'right');
    }
    if (playerTwo && playerTwo.active && combatOrientation === 'up') {
        applyPlayerOrientation(playerTwo, 'up');
        if (openingPlunge) {
            playerTwo.body.reset(500, 460);
            playerTwo.setVelocity(0, 0);
        }
    } else if (playerTwo && playerTwo.active) {
        applyPlayerOrientation(playerTwo, 'right');
    }

    applyLevelWorldBounds(scene, currentLevel);
    if (getLevelDef(currentLevel).hasPathWalls) seedLevelPathWalls(scene);
    syncLevelMusic('waves');
    beginWaveCombat(scene, difficultyNumber('firstWaveDelayMs', FIRST_WAVE_DELAY_MS));
}

/**
 * Perspective flip cinematic (PR4): ~3.5s shear → nose-up vertical flight.
 */
function enterTransition(scene, segDef) {
    levelTransitioning = true;
    gamePhase = 'waves';
    if (segDef.cinematic !== 'perspectiveFlip') {
        syncLevelMusic('transition');
        segmentScope.delay(scene, segDef.durationMs || 0, () => {
            levelTransitioning = false;
            finishLevelSegment(scene, 'transitionComplete');
        });
        return;
    }
    scrollMode = 'horizontal';
    combatOrientation = 'right';
    // Capture gen so stacked debug re-enters / setSegment jumps invalidate timers.
    const enterGen = segmentEnterGen;

    if (scene.enemySpawnEvent) {
        scene.enemySpawnEvent.remove(false);
        scene.enemySpawnEvent = null;
    }
    clearWeaponRefreshEvent(scene);
    // Intro boss must not linger into the flip / top-down gauntlet.
    if (boss) {
        if (boss.active) boss.destroy();
        boss = null;
    }
    bossHealth = 0;
    bossEncounterKey = null;
    bossEscapeTimeoutAt = 0;
    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }
    if (bosses) deactivateGroup(bosses);

    deactivateGroup(enemies);
    deactivateGroup(obstacles);
    deactivateGroup(enemyBullets);
    deactivateGroup(bullets);
    deactivateGroup(powerups, child => releasePowerup(scene, child));
    if (walls) deactivateGroup(walls);

    if (player && player.active) {
        player.setVelocity(0, 0);
    }
    playerInvulnerableUntil = playtestNow(scene) + 4500;

    // Design K13: transition is stinger-only (no boss loop under the flip).
    syncLevelMusic('transition');
    showFloatingText(scene, 400, 140, 'REALITY SHEAR', '#cc88ff', { screenSpace: true });
    flashVignette(scene, 0x8866ff, 0.55);
    if (sfx && sfx.shear) sfx.shear();
    else if (sfx && sfx.warning) sfx.warning();
    if (scene.cameras && scene.cameras.main) {
        scene.cameras.main.shake(280, 0.006);
    }

    const cam = scene.cameras.main;
    const duration = (segDef && Number.isFinite(segDef.durationMs)) ? segDef.durationMs : 3500;


    function transitionStillActive() {
        return enterGen === segmentEnterGen
            && getSegmentKind(getLevelSegmentDef()) === 'transition'
            && !levelEnded
            && !victoryPending;
    }

    // 400–1600: zoom in + slight rotate
    segmentScope.tween(scene, {
        targets: cam,
        zoom: 1.22,
        rotation: 0.12,
        duration: 1200,
        delay: 400,
        ease: 'Sine.easeInOut'
    });

    // 1200: move player to bottom-center home and reorient nose-up
    segmentScope.delay(scene, 1200, () => {
        if (!transitionStillActive() || !player || !player.active) return;
        segmentScope.tween(scene, {
            targets: player,
            x: 400,
            y: 460,
            duration: 700,
            ease: 'Sine.easeInOut',
            onComplete: () => {
                if (transitionStillActive() && player && player.active) {
                    applyPlayerOrientation(player, 'up');
                }
            }
        });
        if (playerTwo && playerTwo.active) {
            segmentScope.tween(scene, { targets: playerTwo, x: 500, y: 460, duration: 700, ease: 'Sine.easeInOut',
                onComplete: () => { if (transitionStillActive() && playerTwo && playerTwo.active) applyPlayerOrientation(playerTwo, 'up'); } });
        }
        // Start reorient mid-tween for readability
        segmentScope.delay(scene, 350, () => {
            if (transitionStillActive() && player && player.active) {
                applyPlayerOrientation(player, 'up');
            }
        });
    });

    // 1600–2800: settle camera
    segmentScope.tween(scene, {
        targets: cam,
        zoom: 1,
        rotation: 0,
        duration: 1200,
        delay: 1600,
        ease: 'Sine.easeOut'
    });

    // 2800: lock vertical mode
    segmentScope.delay(scene, Math.min(2800, duration - 400), () => {
        if (!transitionStillActive()) return;
        scrollMode = 'vertical';
        combatOrientation = 'up';
        if (player && player.active) applyPlayerOrientation(player, 'up');
        if (playerTwo && playerTwo.active) applyPlayerOrientation(playerTwo, 'up');
    });

    // 3200–3500: engage text → topdown
    segmentScope.delay(scene, Math.max(duration - 300, 3000), () => {
        if (!transitionStillActive()) return;
        showFloatingText(scene, 400, 160, 'VERTICAL FLIGHT ENGAGED', '#66f6ff', { screenSpace: true });
    });

    segmentScope.delay(scene, duration, () => {
        if (!transitionStillActive()) return;
        if (cam) {
            cam.setZoom(1);
            cam.setRotation(0);
        }
        scrollMode = 'vertical';
        combatOrientation = 'up';
        levelTransitioning = false;
        playerInvulnerableUntil = Math.max(playerInvulnerableUntil, playtestNow(scene) + 800);
        finishLevelSegment(scene, 'transitionComplete');
    });
}

// ---------------------------------------------------------------------------
// Black hole (PR6)
// ---------------------------------------------------------------------------

function resolveBlackHoleConfig() {
    if (blackHoleConfig) return blackHoleConfig;
    return Object.assign({}, BLACK_HOLE_DEFAULTS);
}

function ensureBlackHoleVisuals(scene) {
    if (!scene || !scene.add) return;
    if (!blackHoleGfx) {
        blackHoleGfx = scene.add.graphics();
        blackHoleGfx.setDepth(1);
        blackHoleGfx.setScrollFactor(0);
    }
    if (!blackHoleSprite && scene.textures && scene.textures.exists('blackHole')) {
        blackHoleSprite = scene.add.image(400, 260, 'blackHole');
        blackHoleSprite.setDepth(1);
        blackHoleSprite.setScrollFactor(0);
        blackHoleSprite.setBlendMode(Phaser.BlendModes.ADD);
        blackHoleSprite.setOrigin(0.5, 0.5);
        blackHoleSprite.setVisible(false);
    }
    if (!hazardRingGfx) {
        hazardRingGfx = scene.add.graphics();
        hazardRingGfx.setDepth(2);
        hazardRingGfx.setScrollFactor(0);
    }
}

function destroyBlackHoleVisuals() {
    if (blackHoleGfx) {
        blackHoleGfx.destroy();
        blackHoleGfx = null;
    }
    if (blackHoleSprite) {
        blackHoleSprite.destroy();
        blackHoleSprite = null;
    }
    if (hazardRingGfx) {
        hazardRingGfx.destroy();
        hazardRingGfx = null;
    }
    if (blackHoleDust) {
        blackHoleDust.destroy();
        blackHoleDust = null;
    }
}

function applyBlackHoleForces(scene, frameDelta, time) {
    if ((!player || !player.active) && (!playerTwo || !playerTwo.active)) return;
    if (!blackHoleActive && !blackHolePreview) return;
    const cfg = resolveBlackHoleConfig();
    const anchor = blackHolePreview && !blackHoleActive
        ? (cfg.previewAnchor || { x: 400, y: 40 })
        : { x: cfg.x, y: cfg.y };
    const scale = blackHolePreview && !blackHoleActive ? (cfg.previewPullScale || 0.25) : 1;
    [player, playerTwo].filter(ship => ship && ship.active).forEach(ship => {
    const dx = anchor.x - ship.x;
    const dy = anchor.y - ship.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
    const maxR = cfg.maxPullRadius || 420;
    if (dist < maxR) {
        const pull = 1 - dist / maxR;
        const force = (cfg.pullStrength || 220) * pull * pull * scale;
        const dt = (frameDelta || 16.67) / 1000;
        ship.setVelocity(ship.body.velocity.x + (dx / dist) * force * dt, ship.body.velocity.y + (dy / dist) * force * dt);
    }
    if (!blackHoleActive) return;
    if (dist < (cfg.killRadius || 28)) {
        // Always spit out of the event horizon (K17); only gate damage on i-frames.
        const nx = (ship.x - anchor.x) / dist;
        const ny = (ship.y - anchor.y) / dist;
        const spit = cfg.safeRadius || 110;
        ship.setPosition(anchor.x + nx * spit, anchor.y + ny * spit);
        ship.setVelocity(nx * 200, ny * 200);
        if (canApplyPlayerContactDamage(scene, ship)) {
            damagePlayer.call(scene, ship);
            flashVignette(scene, 0x6622aa, 0.45);
            showFloatingText(scene, 400, 200, 'EVENT HORIZON', '#cc88ff', { screenSpace: true });
        }
        return;
    }

    if (dist < (cfg.dangerRadius || 48)) {
        const state = getCoopPilotState(ship);
        const lastDangerAt = state ? (state.blackHoleLastDangerAt || 0) : blackHoleLastDangerAt;
        if (time >= lastDangerAt + (cfg.dangerTickMs || 450)) {
            if (state) state.blackHoleLastDangerAt = time;
            else blackHoleLastDangerAt = time;
            if (canApplyPlayerContactDamage(scene, ship)) {
                damagePlayer.call(scene, ship);
            }
        }
    }
    });
}

function updateHazardRings(scene, time) {
    if (!blackHoleActive || !hazardRingState || !blackHoleConfig) return;
    if (bossPhase < 2) return;
    const st = hazardRingState;
    const cfg = resolveBlackHoleConfig();
    const period = bossPhase >= 3 ? 4500 : HAZARD_RING.periodMs;

    if (st.phase === 'idle') {
        if (time < st.cooldownEndsAt) return;
        st.phase = 'telegraph';
        st.telegraphEndsAt = time + HAZARD_RING.telegraphMs;
        if (st.mode === 'collapse') {
            st.radius = 280;
            st.targetRadius = 90;
        } else {
            st.radius = 90;
            st.targetRadius = 280;
        }
        ensureBlackHoleVisuals(scene);
        if (sfx && sfx.laserWarn) sfx.laserWarn(cfg.x);
        return;
    }

    if (st.phase === 'telegraph') {
        const t = 1 - Math.max(0, (st.telegraphEndsAt - time) / HAZARD_RING.telegraphMs);
        st.radius = Phaser.Math.Linear(
            st.mode === 'collapse' ? 280 : 90,
            st.targetRadius,
            Phaser.Math.Clamp(t, 0, 1)
        );
        if (time >= st.telegraphEndsAt) {
            st.phase = 'lethal';
            st.lethalEndsAt = time + HAZARD_RING.lethalMs;
        }
        return;
    }

    if (st.phase === 'lethal') {
        [player, playerTwo].filter(ship => ship && ship.active).forEach(ship => {
            const dx = ship.x - cfg.x;
            const dy = ship.y - cfg.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (Math.abs(dist - st.radius) < HAZARD_RING.lethalWidth * 0.5) {
                if (canApplyPlayerContactDamage(scene, ship)) {
                    damagePlayer.call(scene, ship);
                }
            }
        });
        if (time >= st.lethalEndsAt) {
            st.phase = 'cooldown';
            st.cooldownEndsAt = time + period;
            st.mode = st.mode === 'collapse' ? 'expand' : 'collapse';
        }
        return;
    }

    if (st.phase === 'cooldown' && time >= st.cooldownEndsAt) {
        st.phase = 'idle';
    }
}

function drawBlackHoleVisuals(scene, time) {
    if (!blackHoleActive && !blackHolePreview) {
        if (blackHoleGfx) blackHoleGfx.clear();
        if (hazardRingGfx) hazardRingGfx.clear();
        if (blackHoleSprite) blackHoleSprite.setVisible(false);
        return;
    }
    ensureBlackHoleVisuals(scene);
    const cfg = resolveBlackHoleConfig();
    const anchor = blackHolePreview && !blackHoleActive
        ? (cfg.previewAnchor || { x: 400, y: 40 })
        : { x: cfg.x, y: cfg.y };
    const pulse = 0.88 + Math.sin((time || 0) * 0.0035) * 0.12;
    const t = time || 0;

    // Soft dark core under the art (event horizon reads even on ADD blend).
    if (blackHoleGfx) {
        blackHoleGfx.clear();
        const coreR = blackHoleActive ? 36 : 14;
        if (fxQualityTier !== 'low') {
            if (currentLevel === 3) {
                // Short streams curl into the core. The full concentric ring
                // stays reserved for the boss's damaging shockwave.
                for (let i = 0; i < 7; i++) {
                    const phase = (t * 0.00028 + i / 7) % 1;
                    const angle = i * 2.4 + phase * 2.8;
                    blackHoleGfx.lineStyle(1.5, i % 2 ? 0xe4a686 : 0x9499e8,
                        0.29 * Math.sin(Math.PI * phase));
                    blackHoleGfx.beginPath();
                    for (let j = 0; j <= 6; j++) {
                        const a = angle + j * 0.07;
                        const r = coreR * (2.6 - phase * 1.48 - j * 0.046);
                        const dx = Math.cos(a) * r;
                        const x = anchor.x + dx;
                        const y = anchor.y + Math.sin(a) * r * 0.56 - dx * 0.19;
                        if (j) blackHoleGfx.lineTo(x, y);
                        else blackHoleGfx.moveTo(x, y);
                    }
                    blackHoleGfx.strokePath();
                }
            }
            blackHoleGfx.fillStyle(0x120818, 0.35);
            blackHoleGfx.fillCircle(anchor.x, anchor.y, coreR + 18);
        }
        blackHoleGfx.fillStyle(0x000000, 0.92);
        blackHoleGfx.fillCircle(anchor.x, anchor.y, coreR);
    }

    // EHT-style photon ring sprite (Imagine asset).
    if (blackHoleSprite) {
        blackHoleSprite.setVisible(true);
        blackHoleSprite.setPosition(anchor.x, anchor.y);
        const baseDisplay = blackHoleActive ? 280 : 90;
        const breath = 1 + Math.sin(t * 0.0022) * 0.04;
        blackHoleSprite.setDisplaySize(baseDisplay * breath, baseDisplay * breath);
        blackHoleSprite.setAlpha((blackHoleActive ? 0.95 : 0.75) * pulse);
        blackHoleSprite.setRotation(t * 0.00035);
        if (fxQualityTier === 'low') {
            blackHoleSprite.setAlpha((blackHoleActive ? 0.85 : 0.6) * pulse);
        }
    } else if (blackHoleGfx) {
        // Fallback if texture missing: old stroke disc.
        const coreR = blackHoleActive ? 22 : 10;
        blackHoleGfx.lineStyle(3, 0xaa44ff, 0.55 * pulse);
        blackHoleGfx.strokeCircle(anchor.x, anchor.y, coreR + 10);
        blackHoleGfx.lineStyle(2, 0x66ccff, 0.35 * pulse);
        blackHoleGfx.strokeCircle(anchor.x, anchor.y, coreR + 22);
    }

    if (hazardRingGfx) {
        hazardRingGfx.clear();
        if (blackHoleActive && hazardRingState && (hazardRingState.phase === 'telegraph' || hazardRingState.phase === 'lethal')) {
            const lethal = hazardRingState.phase === 'lethal';
            const col = lethal ? 0xff3355 : 0xffcc55;
            const alpha = lethal ? 0.85 : 0.45 + Math.sin(t * 0.02) * 0.25;
            hazardRingGfx.lineStyle(lethal ? 4 : 2, col, alpha);
            hazardRingGfx.strokeCircle(cfg.x, cfg.y, hazardRingState.radius);
            if (lethal && fxQualityTier !== 'low') {
                hazardRingGfx.lineStyle(1, 0xffffff, 0.4);
                hazardRingGfx.strokeCircle(cfg.x, cfg.y, hazardRingState.radius);
            }
        }
    }
}

function getDebugStartLevel() {
    if (bonusTestingLevel) return bonusTestingLevel;
    if (validationTestingLevel) return validationTestingLevel;
    try {
        const params = new URLSearchParams(window.location.search || '');
        const raw = Number(params.get('level'));
        if (typeof getValidationLevelDef === 'function' &&
            typeof wantsValidationMode === 'function' && wantsValidationMode()) {
            const validationDef = getValidationLevelDef(Math.floor(raw));
            if (validationDef) {
                validationTestingLevel = validationDef.id;
                return validationDef.id;
            }
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('[NovaWing] ?validation=1 but no validation level matches id ' + params.get('level'));
            }
        }
        if (Number.isFinite(raw) && raw >= 1 && raw <= totalLevels()) {
            if (getLevelDef(Math.floor(raw)).bonus) bonusTestingLevel = Math.floor(raw);
            return Math.floor(raw);
        }
    } catch (error) {
        // Ignore bad query strings; fall back to level 1.
    }
    return 1;
}

/**
 * RL / bot hack: skip waves and land on the boss.
 * Query forms:
 *   ?boss=1            → L1/L2 standard boss; L3 finalBoss
 *   ?boss=standard|intro|final
 *   ?skip=boss | ?phase=boss  (aliases of boss=1)
 * Returns false or encounter key: 'standard' | 'intro' | 'final'.
 */
function getDebugBossSkip() {
    try {
        const params = new URLSearchParams(window.location.search || '');
        const raw = (params.get('boss') || '').toLowerCase();
        const alias = params.get('skip') === 'boss' || params.get('phase') === 'boss';
        if (!raw && !alias) return false;
        if (raw === 'intro' || raw === 'final' || raw === 'standard') return raw;
        // boss=1 / true / yes / empty-with-alias
        if (raw === '1' || raw === 'true' || raw === 'yes' || raw === '' || alias) {
            return isSegmentedLevel(getDebugStartLevel()) ? 'final' : 'standard';
        }
        return false;
    } catch (error) {
        return false;
    }
}

/** Debug, bot, co-op, and query-tainted sessions never write public scores. */
function isLeaderboardEligibleSession() {
    if (bonusTestingLevel) return false;
    if (validationTestingLevel) return false;
    if (coopEnabled) return false;
    if (leaderboardDebugTainted) return false;
    try {
        const params = new URLSearchParams(window.location.search || '');
        const difficultyOverlay = getDifficultyQueryOverlay();
        if (difficultyOverlay && Object.keys(difficultyOverlay).length) {
            return false;
        }
        return ![
            'bot', 'demo', 'expert', 'policy', 'playtest',
            'boss', 'skip', 'phase', 'level', 'level3', 'speedrun', 'debug',
            'diff', 'difficulty', 'playtestContinues', 'validation'
        ].some(key => params.has(key));
    } catch (error) {
        return true;
    }
}

function markSessionLeaderboardIneligible(reason = 'debug') {
    leaderboardDebugTainted = true;
    if (!leaderboardIneligibleReason) leaderboardIneligibleReason = reason;
    campaignRunState = null;
    levelRunState = null;
}

/**
 * Approximate mid/late-wave loadout so boss-skip fights match a real clear attempt
 * (raw start = weapon 1 is far harder than arriving via waves).
 */
function applyBossPracticeLoadout() {
    // Typical L1 clear arrives near max gun; clamp to game max.
    const maxW = typeof MAX_WEAPON_LEVEL === 'number' ? MAX_WEAPON_LEVEL : 5;
    weaponLevel = Math.max(weaponLevel || 1, Math.min(4, maxW));
    syncWeaponChargesToLevel(weaponCharges, weaponLevel);
    boostEnergy = typeof BOOST_MAX === 'number' ? BOOST_MAX : boostEnergy;
    boostLocked = false;
    if (isPlaytestBotSession() && lives < 5) lives = 5;
    if (typeof updateWeaponText === 'function') updateWeaponText();
    if (typeof updateLivesText === 'function') updateLivesText();
    if (typeof updateBoostUi === 'function') updateBoostUi();
}

/**
 * Jump straight into a boss fight (classic L1/L2) or L3 boss segment.
 * Safe to call after create / startLevel once the scene is ready.
 * @returns {boolean}
 */
function debugSkipToBoss(scene, encounterKey) {
    if (!scene || levelEnded || victoryPending) return false;
    markSessionLeaderboardIneligible();
    let key = encounterKey || getDebugBossSkip() || 'standard';
    if (key === true || key === 1) {
        key = isSegmentedLevel() ? 'final' : 'standard';
    }

    levelTransitioning = false;
    applyBossPracticeLoadout();

    if (isSegmentedLevel()) {
        const segId = findSegmentIdForEncounter(key === 'intro' ? 'intro' : 'final')
            || (key === 'intro' ? 'introBoss' : 'finalBoss');
        if (levelSegment === segId && gamePhase === 'boss' && boss && boss.active) {
            return true;
        }
        // Invalidate in-flight segment cinematics, then jump.
        segmentEnterGen += 1;
        if (scene.cameras && scene.cameras.main) {
            scene.cameras.main.setZoom(1);
            scene.cameras.main.setRotation(0);
        }
        advanceLevelSegment(scene, segId, 'debugBoss');
        return true;
    }

    // Classic L1/L2: force waves gate then startBossFight.
    if (gamePhase === 'boss' && boss && boss.active) return true;
    if (scene.enemySpawnEvent) scene.enemySpawnEvent.remove(false);
    if (scene.obstacleSpawnEvent) scene.obstacleSpawnEvent.remove(false);
    if (scene.powerupSpawnEvent) scene.powerupSpawnEvent.remove(false);
    if (scene.firstPowerupEvent) scene.firstPowerupEvent.remove(false);
    clearWeaponRefreshEvent(scene);
    gamePhase = 'waves';
    levelSegment = null;
    syncLevelMusic('boss');
    const enc = key === 'intro' || key === 'final' ? key : 'standard';
    startBossFight.call(scene, enc);
    showFloatingText(scene, 400, 100, 'DEBUG: BOSS SKIP', '#ff8899', { screenSpace: true });
    return true;
}

/** True when Playwright / automated pilot loaded the page with `?bot=…`. */
function isPlaytestBotSession() {
    try {
        const params = new URLSearchParams(window.location.search || '');
        return params.has('bot');
    } catch (error) {
        return false;
    }
}

function resolvePlaytestTimeScale() {
    if (!isPlaytestBotSession()) return 1;
    try {
        const params = new URLSearchParams(window.location.search || '');
        if (params.has('timescale')) {
            const n = Number(params.get('timescale'));
            if (Number.isFinite(n) && n > 0) return Math.min(16, n);
        }
    } catch (err) {
        // ignore
    }
    return 8;
}

function getPlaytestTimeScale() {
    const n = Number(playtestTimeScale);
    return Number.isFinite(n) && n > 0 ? n : 1;
}

function playtestNow(scene) {
    if (Number.isFinite(playtestClockMs) && playtestClockMs > 0) return playtestClockMs;
    if (scene && scene.time && Number.isFinite(scene.time.now)) return scene.time.now;
    return 0;
}

function applyPlaytestClock(scene) {
    const scale = getPlaytestTimeScale();
    if (!scene) return;
    if (scene.physics && scene.physics.world) {
        // Arcade World timeScale divides the step rate (2.0 = half speed), so it
        // takes the reciprocal. Clock/Tweens multiply, so they take it as-is.
        scene.physics.world.timeScale = scale === 1 ? 1 : 1 / scale;
    }
    if (scene.time) scene.time.timeScale = scale;
    if (scene.tweens) scene.tweens.timeScale = scale;
}

let hitStopToken = 0;

// Brief sim-time freeze on the loudest beats (splitter break, boss phase,
// bomb). Composes with the playtest clock: scales multiply, and the restore
// path re-applies the playtest clock instead of assuming scale 1.
function triggerHitStop(scene, ms) {
    if (!scene || gamePaused || openingActive || levelEnded || victoryPending || levelTransitioning) return;
    const token = ++hitStopToken;
    const scale = Math.max(0.01, getPlaytestTimeScale() * 0.06);
    if (scene.physics && scene.physics.world) scene.physics.world.timeScale = 1 / scale;
    if (scene.time) scene.time.timeScale = scale;
    if (scene.tweens) scene.tweens.timeScale = scale;
    setTimeout(() => {
        if (token !== hitStopToken) return;
        applyPlaytestClock(scene);
    }, Math.max(30, ms || 60));
}

function playtestStepSeconds(frameDelta, minDt, maxDt) {
    const scale = getPlaytestTimeScale();
    const realMs = (Number.isFinite(frameDelta) ? frameDelta : 16.67) / scale;
    return Phaser.Math.Clamp(realMs / 1000, minDt, maxDt) * scale;
}

function updateLevelText() {
    if (!levelText) return;
    const levelDef = getLevelDef(currentLevel);
    levelText.setText('LVL ' + currentLevel + '  ' + levelDef.name);
}

function maybeFireEnemyShot(enemy, time) {
    if (!enemy.active || !enemy.canShoot || time < enemy.nextShotAt) return;
    if (!enemyInFireRange(enemy) && !enemy.usesRadialShot) return;

    enemy.nextShotAt = time + Phaser.Math.Between(
        enemy.shotCooldownMin || 1400,
        enemy.shotCooldownMax || 2800
    );

    if (enemy.usesMissile) {
        if (fireEnemyMissile.call(this, enemy)) enemy.enemyAnimationFiredAt = time;
        return;
    }

    if (enemy.usesLobShot) {
        if (fireEnemyLobShot.call(this, enemy)) enemy.enemyAnimationFiredAt = time;
        return;
    }

    if (enemy.usesSporeShot) {
        const fire = getEnemyFireVector(enemy);
        const shot = enemyBullets.get(fire.x, fire.y);
        if (!shot) return;
        shot.setTexture('enemyBullet');
        activateSprite(shot, fire.x, fire.y);
        shot.setVelocity(fire.vx, fire.vy);
        faceHostileRound(shot, fire.vx, fire.vy);
        shot.setDepth(2);
        shot.body.setSize(shot.width * 0.7, shot.height * 0.7, true);
        shot.sporeWeave = { baseVx: fire.vx, baseVy: fire.vy, t0: time, amp: 110, freq: 0.005 };
        enemy.enemyAnimationFiredAt = time;
        sfx.enemyShoot(enemy.x);
        return;
    }

    if (enemy.usesTideShot) {
        if (fireEnemyTideShot.call(this, enemy, time)) enemy.enemyAnimationFiredAt = time;
        return;
    }

    // Orbiter: 4-way radial burst
    if (enemy.usesRadialShot) {
        const speed = 280;
        const dirs = [
            { vx: speed, vy: 0 },
            { vx: -speed, vy: 0 },
            { vx: 0, vy: speed },
            { vx: 0, vy: -speed }
        ];
        let released = false;
        dirs.forEach(d => {
            const shot = enemyBullets.get(enemy.x, enemy.y);
            if (!shot) return;
            shot.setTexture('enemyBullet');
            activateSprite(shot, enemy.x, enemy.y);
            shot.setVelocity(d.vx, d.vy);
            faceHostileRound(shot, d.vx, d.vy);
            shot.setDepth(2);
            shot.body.setSize(shot.width * 0.7, shot.height * 0.7, true);
            released = true;
        });
        if (released) enemy.enemyAnimationFiredAt = time;
        sfx.enemyShoot(enemy.x);
        return;
    }

    const fire = getEnemyFireVector(enemy);
    const shot = enemyBullets.get(fire.x, fire.y);
    if (!shot) return;

    shot.setTexture('enemyBullet');
    activateSprite(shot, fire.x, fire.y);
    shot.setVelocity(fire.vx, fire.vy);
    faceHostileRound(shot, fire.vx, fire.vy);
    shot.setDepth(2);
    shot.body.setSize(shot.width * 0.7, shot.height * 0.7, true);
    enemy.enemyAnimationFiredAt = time;
    sfx.enemyShoot(enemy.x);
}

function faceHostileRound(shot, vx, vy) {
    shot.setRotation(Math.atan2(vy, vx));
}

function fireEnemyLobShot(enemy) {
    if (!enemy || !enemy.active) return false;
    const target = getEnemyTarget(enemy);
    if (!target) return false;
    const fire = getEnemyFireVector(enemy, {
        muzzleScale: 0.3,
        speed: Math.abs(enemy.shotSpeed || 120) * 0.6
    });
    const shot = enemyBullets.get(fire.x, fire.y);
    if (!shot) return false;
    shot.setTexture('enemyBullet');
    activateSprite(shot, fire.x, fire.y);
    shot.setVelocity(fire.vx, fire.vy);
    faceHostileRound(shot, fire.vx, fire.vy);
    shot.setDepth(2);
    shot.setScale(1.25);
    shot.body.setSize(shot.width * 0.7, shot.height * 0.7, true);
    shot.isLobbed = true;
    shot.lobGravity = isVerticalScroll() ? 260 : -260;
    sfx.enemyShoot(enemy.x);
    return true;
}

function updateSporeWeave(shot, time) {
    const weave = shot.sporeWeave;
    if (!weave || !shot.body) return;
    const mag = Math.hypot(weave.baseVx, weave.baseVy) || 1;
    const k = Math.sin((time - weave.t0) * weave.freq) * weave.amp;
    const vx = weave.baseVx - weave.baseVy / mag * k;
    const vy = weave.baseVy + weave.baseVx / mag * k;
    shot.setVelocity(vx, vy);
    faceHostileRound(shot, vx, vy);
}

// Tide seeker: a slow orb that bends toward the nearest live pilot for a
// short steering window, then flies straight. Dodge late, not early.
function fireEnemyTideShot(enemy, time) {
    if (!enemy || !enemy.active) return false;
    const fire = getEnemyFireVector(enemy);
    const shot = enemyBullets.get(fire.x, fire.y);
    if (!shot) return false;
    shot.setTexture('tideSeeker');
    activateSprite(shot, fire.x, fire.y);
    shot.setVelocity(fire.vx, fire.vy);
    faceHostileRound(shot, fire.vx, fire.vy);
    shot.setDepth(2);
    shot.body.setSize(shot.width * 0.7, shot.height * 0.7, true);
    shot.tideSeeker = { t0: time, steerMs: 1750, turn: 1.9 };
    sfx.enemyShoot(enemy.x);
    return true;
}

function updateTideSeeker(shot, frameDelta) {
    const seek = shot.tideSeeker;
    if (!seek || !shot.body) return;
    const scene = shot.scene;
    const now = scene ? playtestNow(scene) : 0;
    if (now - seek.t0 > seek.steerMs) { shot.tideSeeker = null; return; }
    const p1Live = Boolean(player && player.active);
    const p2Live = Boolean(playerTwo && playerTwo.active);
    let target = null;
    if (p1Live && p2Live) {
        const d1 = Math.hypot(player.x - shot.x, player.y - shot.y);
        const d2 = Math.hypot(playerTwo.x - shot.x, playerTwo.y - shot.y);
        target = d2 < d1 ? playerTwo : player;
    } else target = p1Live ? player : (p2Live ? playerTwo : null);
    if (!target) return;
    const step = playtestStepSeconds(frameDelta, 0.008, 0.05);
    const speed = Math.max(60, Math.hypot(shot.body.velocity.x, shot.body.velocity.y));
    const current = Math.atan2(shot.body.velocity.y, shot.body.velocity.x);
    const wanted = Math.atan2(target.y - shot.y, target.x - shot.x);
    let delta = wanted - current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const next = current + Phaser.Math.Clamp(delta, -seek.turn * step, seek.turn * step);
    shot.setVelocity(Math.cos(next) * speed, Math.sin(next) * speed);
    faceHostileRound(shot, Math.cos(next), Math.sin(next));
}

function fireEnemyMissile(enemy) {
    if (!enemy || !enemy.active || !player) return;

    // Reuse fire vector for launch + aim; missiles keep lead on the perpendicular axis.
    const fire = getEnemyFireVector(enemy, {
        muzzleScale: 0.42,
        leadPerpendicular: true,
        speed: enemy.shotSpeed || SPLITTER_MISSILE_SPEED
    });
    const launchX = fire.x;
    const launchY = fire.y;
    const missile = enemyBullets.get(launchX, launchY, 'missile');
    if (!missile) return;

    missile.setTexture('missile');
    activateSprite(missile, launchX, launchY);
    missile.isBossLaser = false;
    missile.nextHitEffectAt = null;
    missile.setVelocity(fire.vx, fire.vy);
    missile.setAngle(scrollMode === 'vertical' ? fire.vx * 0.08 : fire.vy * 0.08);
    missile.setDepth(4);
    // Tight body on the warhead, not the full exhaust trail.
    missile.body.setSize(missile.width * 0.55, missile.height * 0.55);
    missile.body.setOffset(missile.width * 0.08, missile.height * 0.22);
    sfx.missile(enemy.x);
    return true;
}

function updateScoreText() {
    if (!scoreText) return;
    scoreText.setText('SCORE ' + padLeft(score, 6, '0'));
}

function updateLivesText() {
    if (!livesText) return;
    livesText.setText('×' + lives);
    if (livesIcon) livesIcon.setVisible(lives > 0);
}

function createCoopHud(scene) {
    coopHud = [];
    if (!coopEnabled) return;
    // Reuse the outer HUD footprint, reserving the center for the shared score.
    hudPanel.clear();
    hudPanel.fillStyle(0x07121e, 0.9);
    hudPanel.fillRoundedRect(8, 8, 230, 82, 8);
    hudPanel.fillRoundedRect(562, 8, 230, 82, 8);
    hudPanel.fillRoundedRect(274, 8, 252, 82, 8);
    scoreText.setPosition(400, 40).setOrigin(0.5, 0).setFontSize(16);
    pauseText.setPosition(400, 68);
    for (const [index, x, color] of [[0, 8, 0x66f6ff], [1, 562, 0xffa6e7]]) {
        hudPanel.lineStyle(1, color, 0.65);
        hudPanel.strokeRoundedRect(x, 8, 230, 82, 8);
        const cssColor = '#' + color.toString(16).padStart(6, '0');
        const label = (dx, y, text, size = 14) => scene.add.text(x + dx, y, text, {
            fontFamily: 'monospace', resolution: 2, fontSize: size, color: '#e8f0ff'
        }).setDepth(10).setScrollFactor(0);
        const title = label(12, 14, 'P' + (index + 1), 16).setColor(cssColor);
        const icon = scene.add.image(x + 63, 24, PLAYER_DEFAULT_TEXTURE)
            .setDisplaySize(30, 16).setFlipX(true).setDepth(10).setScrollFactor(0);
        if (index === 1) icon.setTint(color);
        const life = label(94, 15, '', 14);
        const weapon = label(12, 39, '', 13);
        const boost = label(12, 64, 'BOOST', 12).setColor(cssColor);
        const track = scene.add.rectangle(x + 66, 70, 108, 5, 0x20354a).setOrigin(0, 0.5).setDepth(10).setScrollFactor(0);
        const meter = scene.add.rectangle(x + 66, 70, 108, 5, color).setOrigin(0, 0.5).setDepth(10).setScrollFactor(0);
        const percent = label(182, 62, '', 12).setColor(cssColor);
        const marker = scene.add.text(0, 0, 'P' + (index + 1), {
            fontFamily: 'monospace', resolution: 2, fontSize: 12, color: cssColor,
            backgroundColor: '#07121e', padding: { x: 4, y: 2 }
        }).setOrigin(0.5, 1).setDepth(6);
        coopHud.push({ title, icon, life, weapon, boost, track, meter, percent, marker });
    }
}

function updateCoopText() {
    if (!coopText) return;
    coopText.setText('');
    if (!coopEnabled || !coopState || !coopState.p2) return;
    for (const item of [weaponText, livesText, livesIcon, boostText, statusText, ...boostSegments]) {
        if (item) item.setVisible(false);
    }
    const states = [coopState, coopState.p2];
    const ships = [player, playerTwo];
    coopHud.forEach((hud, index) => {
        const state = states[index], ship = ships[index];
        const alive = Boolean(ship && ship.active && state.lives > 0);
        const energy = Phaser.Math.Clamp(index === 0 ? boostEnergy : state.boostEnergy, 0, 100);
        hud.life.setText(alive ? 'LIVES ' + state.lives : 'DOWN');
        hud.life.setColor(alive ? '#e8f0ff' : '#ff8d9e');
        const topId = index === 0 ? topTierWeapon : (state.topTierWeapon || 'spread');
        const weaponName = getWeaponName(state.weaponLevel, topId).toUpperCase();
        const charges = index === 0 ? weaponCharges : state.weaponCharges;
        const slot = index === 0 ? laserState : state;
        const owner = index === 0 ? null : state;
        const laserLeft = laserHudMs(owner, slot);
        const rankLeft = soonestWeaponChargeMs(charges);
        const melting = activeWeaponId(owner) === 'laser' && playtestClockMs < slot.activeUntil;
        const left = laserLeft > 0 ? laserLeft : (melting ? 0 : rankLeft);
        const timer = left > 0 ? '  ' + Math.max(1, Math.ceil(left / 1000)) + 's' : '';
        hud.weapon.setText(alive ? weaponName + timer + (state.hasShield ? '  • SHIELD' : '') : 'PARTNER CONTINUES');
        hud.weapon.setColor(alive && left > 0 && left < 3000 ? '#ff8877' : '#e8f0ff');
        hud.icon.setAlpha(alive ? 1 : 0.3);
        hud.meter.setDisplaySize(108 * (alive ? energy / 100 : 0), 5);
        hud.percent.setText(alive ? Math.round(energy) + '%' : '—');
        hud.marker.setVisible(alive && !openingActive && !levelEnded && !levelTransitioning);
        if (alive) hud.marker.setPosition(ship.x, ship.y - ship.displayHeight * 0.35 - 8);
    });
}

function updateProjectileTrails() {
    if (!projectileTrails) return;
    projectileTrails.clear();
    if (fxQualityTier === 'low') return;
    bullets.getChildren().forEach(bullet => {
        if (!bullet.active || !bullet.body) return;
        const velocity = bullet.body.velocity;
        const speed = Math.hypot(velocity.x, velocity.y);
        if (!speed) return;
        const heavy = bullet.texture.key === 'heavyBullet';
        const length = mobilePerfMode ? 10 : heavy ? 24 : 16;
        const dx = velocity.x / speed, dy = velocity.y / speed;
        const color = bullet.ownerPlayer === playerTwo ? 0xffa6e7
            : bullet.texture.key === 'spreadBullet' ? 0x8dffd5 : 0x66eaff;
        const tailX = bullet.x - dx * (8 + length);
        const tailY = bullet.y - dy * (8 + length);
        const headX = bullet.x - dx * 8;
        const headY = bullet.y - dy * 8;
        // Dark understroke carries the streak on a bright sky. It disappears
        // into a dark field, where the colored line is the one you see.
        projectileTrails.lineStyle(heavy ? 5 : 3, 0x041018, 0.7);
        projectileTrails.lineBetween(headX, headY, tailX, tailY);
        projectileTrails.lineStyle(heavy ? 3 : 2, color, 0.42);
        projectileTrails.lineBetween(headX, headY, tailX, tailY);
    });
}

function updateWeaponText() {
    if (!weaponText) return;
    let label = 'WEAPON  ' + getWeaponName(weaponLevel, topTierWeapon).toUpperCase();
    const laserLeft = laserHudMs(null, laserState);
    const rankLeft = soonestWeaponChargeMs(weaponCharges);
    const left = laserLeft > 0 ? laserLeft : (activeWeaponId(null) === 'laser' && playtestClockMs < laserState.activeUntil ? 0 : rankLeft);
    if (left > 0) label += '  ' + Math.max(1, Math.ceil(left / 1000)) + 's';
    weaponText.setText(label);
    weaponText.setFill(left > 0 && left < 3000 ? '#ff8877' : '#66f6ff');
}

function updateStatusText() {
    if (!statusText) return;
    const parts = [];
    if (hasShield) parts.push('SHIELD ONLINE');
    if (playtestClockMs < playerPhaseUntil) parts.push('PHASE CLOAK');
    statusText.setText(parts.join('  '));
    statusText.setFill(parts.length ? '#55ffaa' : '#aab2c8');
}

function updatePhaseGhost(ship, until, now) {
    if (!ship || !ship.active) return;
    if (until > now) {
        ship.setAlpha(0.55 + Math.sin(now * 0.02) * 0.25);
    } else if (ship.alpha !== 1) {
        ship.setAlpha(1);
    }
}

function updateShieldVisual(time) {
    if (!shieldVisual || !player) return;
    const now = Number.isFinite(time) ? time : playtestClockMs;

    // Phase cloak: translucent ghost while the timed invulnerability holds.
    const phased = now < playerPhaseUntil;
    if (playerPhaseShown && !phased) updateStatusText();
    playerPhaseShown = phased;
    updatePhaseGhost(player, phased ? playerPhaseUntil : 0, now);
    if (coopEnabled && playerTwo && playerTwo.active && coopState && coopState.p2) {
        const partnerUntil = coopState.p2.phaseUntil || 0;
        updatePhaseGhost(playerTwo, now < partnerUntil ? partnerUntil : 0, now);
    }

    if (!hasShield) {
        shieldVisual.setVisible(false);
        return;
    }

    const pulse = 0.55 + Math.sin((time || 0) * 0.012) * 0.25;
    shieldVisual.setVisible(true);
    shieldVisual.setPosition(player.x, player.y);
    shieldVisual.setScale(1 + Math.sin((time || 0) * 0.01) * 0.05);
    shieldVisual.setFillStyle(0x55ffaa, 0.08 + pulse * 0.08);
    shieldVisual.setStrokeStyle(2, 0x55ffaa, 0.55 + pulse * 0.35);
}

function getWeaponName(level, topId) {
    const rank = Number.isFinite(level) ? level : weaponLevel;
    const tier = topId || topTierWeapon;
    if (rank >= MAX_WEAPON_LEVEL) return tier === 'laser' ? 'Laser' : tier === 'torrent' ? 'Torrent' : 'Spread';
    if (rank >= 2) return 'Twin';
    return 'Single';
}

// ---------------------------------------------------------------------------
// Orientation surface (PR1) — horizontal L1/L2 + vertical L3 top-down
// ---------------------------------------------------------------------------

function isVerticalScroll() {
    return window.NovaWingEnemyMath.isVerticalScrollMode(scrollMode);
}

function isOffscreen(sprite, pad) {
    if (!sprite) return true;
    const edge = Number.isFinite(pad) ? pad : 40;
    const wh = getLevelWorldHeight(currentLevel);
    if (isVerticalScroll()) {
        // Extra pad on both ends: dives spawn at y≈-60, risers at y≈660.
        return sprite.y > wh + edge + 80
            || sprite.y < -edge - 80
            || sprite.x < -edge
            || sprite.x > GAME_WIDTH + edge;
    }
    // Horizontal: primary exit is left edge; also cull far right / vertical bleed.
    return sprite.x < -edge - 30
        || sprite.x > GAME_WIDTH + edge + 30
        || sprite.y < -edge
        || sprite.y > wh + edge;
}

/**
 * Convert a signed legacy speed (negative = left) or magnitude into axis velocity.
 * Positive approach magnitude closes distance from "ahead" of the player.
 */
function getApproachVelocity(speed) {
    const mag = Math.abs(Number.isFinite(speed) ? speed : REGULAR_ENEMY_SPEED);
    if (isVerticalScroll()) {
        // From above, flying down toward the player.
        return { vx: 0, vy: mag };
    }
    return { vx: -mag, vy: 0 };
}

function applyApproachSpeed(sprite, speed) {
    if (!sprite) return;
    const v = getApproachVelocity(speed);
    sprite.baseVelocityX = v.vx;
    sprite.baseVelocityY = v.vy;
}

/**
 * Spawn position on the "ahead" edge of the scroll axis.
 * Horizontal defaults match pre-PR1 (x≈820/860, random Y).
 */
function spawnAhead(options) {
    const opts = options || {};
    if (isVerticalScroll()) {
        const lane = Number.isFinite(opts.lane) ? opts.lane : 0.5;
        return {
            x: Number.isFinite(opts.x)
                ? opts.x
                : Phaser.Math.Linear(80, 720, Phaser.Math.Clamp(lane, 0, 1)),
            y: Number.isFinite(opts.y) ? opts.y : -60
        };
    }
    let y;
    if (Number.isFinite(opts.y)) {
        y = opts.y;
    } else if (Number.isFinite(opts.defaultY)) {
        y = opts.defaultY;
    } else if (opts.defaultYRange && opts.defaultYRange.length === 2) {
        y = Phaser.Math.Between(opts.defaultYRange[0], opts.defaultYRange[1]);
    } else if (Number.isFinite(opts.laneIndex)) {
        y = getWaveLaneY(opts.laneIndex);
    } else {
        y = Phaser.Math.Between(100, 500);
    }
    return {
        x: Number.isFinite(opts.x) ? opts.x : (Number.isFinite(opts.defaultX) ? opts.defaultX : 820),
        y: y
    };
}

function enemyInFireRange(enemy) {
    if (!enemy) return false;
    if (isVerticalScroll()) {
        // Risers fire while climbing through the field; orbiters while on ring.
        if (enemy.enemyType === 'riser') return enemy.y > 80 && enemy.y < 560;
        if (enemy.enemyType === 'orbiter') return true;
        return enemy.y > 40 && enemy.y < 520;
    }
    if (enemy.fireMode === 'plunge') {
        // Divers hold fire until actually visible — no offscreen cheap shots.
        let viewTop = 0;
        try {
            if (enemy.scene && enemy.scene.cameras && enemy.scene.cameras.main) {
                viewTop = enemy.scene.cameras.main.scrollY || 0;
            }
        } catch (e) { /* default above */ }
        if (!Number.isFinite(viewTop)) viewTop = 0;
        if (enemy.y < viewTop - 10 || enemy.y > viewTop + GAME_HEIGHT + 10) return false;
    }
    return enemy.x <= 780 && enemy.x >= 180;
}

/**
 * Aimed enemy shot along the approach axis with perpendicular lead.
 * @param {object} enemy
 * @param {{ muzzleScale?: number, leadPerpendicular?: boolean, speed?: number }} [options]
 */
function getEnemyFireVector(enemy, options) {
    return window.NovaWingEnemyMath.fireVector(enemy, getEnemyTarget(enemy), {
        predictiveAimSeconds: enemy.tracksPlayer
            ? (difficultyFlag('softInterceptorAim', getLevelDifficultyTier() <= 1) ? 0.12 : 0.24)
            : 0,
        ...options
    }, {
        vertical: isVerticalScroll(),
        fallbackSpeed: ENEMY_SHOT_SPEED,
        clamp: (value, lo, hi) => Phaser.Math.Clamp(value, lo, hi)
    });
}

function getEnemyTarget(enemy) {
    return window.NovaWingEnemyMath.nearestShip(
        enemy,
        [player, playerTwo].filter(ship => ship && ship.active),
        (ax, ay, bx, by) => Phaser.Math.Distance.Squared(ax, ay, bx, by)
    );
}

function getPlayerMuzzleAnchor(ship = player) {
    if (!ship) return { x: 0, y: 0 };
    if (combatOrientation === 'up') {
        return {
            x: ship.x,
            y: ship.y - ship.displayHeight * 0.45
        };
    }
    return {
        x: ship.x + ship.displayWidth * 0.5,
        y: ship.y
    };
}

function getPlayerNoseFlashAnchor(muzzle) {
    if (combatOrientation === 'up') {
        return { x: muzzle.x, y: muzzle.y - 8 };
    }
    return { x: muzzle.x + 8, y: muzzle.y };
}

function getAftAnchor() {
    if (!player) return { x: 0, y: 0 };
    if (combatOrientation === 'up') {
        return {
            x: player.x,
            y: player.y + player.displayHeight * 0.42
        };
    }
    return {
        x: player.x - player.displayWidth * 0.46,
        y: player.y
    };
}

function updateScrollVelocity(sprite) {
    if (!sprite || !sprite.active) return;

    const hasX = Number.isFinite(sprite.baseVelocityX);
    const hasY = Number.isFinite(sprite.baseVelocityY);
    if (!hasX && !hasY) return;

    // Canyon walls must scroll at the same boost rate as path events, or gaps open.
    const boostCap = sprite.isWall
        ? difficultyNumber('boostProgressMultiplier', BOOST_LEVEL_PROGRESS_MULTIPLIER)
        : difficultyNumber('boostWorldSpeedMultiplier', BOOST_WORLD_SPEED_MULTIPLIER);
    const multiplier = Phaser.Math.Linear(1, boostCap, boostIntensity);
    if (hasX) sprite.setVelocityX(sprite.baseVelocityX * multiplier);
    if (hasY) sprite.setVelocityY(sprite.baseVelocityY * multiplier);
}

function updateEnemyMovement(enemy, frameDelta) {
    if (!enemy || !enemy.active || !enemy.body) return;

    const dt = playtestStepSeconds(frameDelta, 0.008, 0.05);

    // --- L3 vertical special movers (override scroll for custom paths) ---
    if (enemy.enemyType === 'orbiter') {
        enemy.orbitAngle = (enemy.orbitAngle || 0) + (enemy.orbitOmega || 1.2) * dt;
        if (Number.isFinite(enemy.orbitRadiusTarget) && enemy.orbitRadius > enemy.orbitRadiusTarget) {
            enemy.orbitRadius -= 12 * dt; // shrink ring over ~4s
        }
        const cx = Number.isFinite(enemy.orbitCenterX) ? enemy.orbitCenterX : 400;
        const cy = Number.isFinite(enemy.orbitCenterY) ? enemy.orbitCenterY : 200;
        const r = enemy.orbitRadius || 120;
        const tx = cx + Math.cos(enemy.orbitAngle) * r;
        const ty = cy + Math.sin(enemy.orbitAngle) * r + (enemy.baseVelocityY || 0) * dt * 8;
        enemy.setVelocity((tx - enemy.x) * 8, (ty - enemy.y) * 8);
        return;
    }

    if (enemy.enemyType === 'strafer') {
        updateScrollVelocity(enemy);
        const amp = enemy.strafeAmplitude || 120;
        enemy.strafePhase = (enemy.strafePhase || 0) + 2.7 * dt;
        const home = Number.isFinite(enemy.homeX) ? enemy.homeX : enemy.x;
        const targetX = home + Math.sin(enemy.strafePhase) * amp;
        enemy.setVelocityX((targetX - enemy.x) * 6);
        return;
    }

    if (enemy.enemyType === 'ember') {
        updateScrollVelocity(enemy);
        enemy.weavePhase = (enemy.weavePhase || 0) + 1.8 * dt;
        const amp = enemy.weaveAmplitude || 90;
        const target = getEnemyTarget(enemy);
        if (isVerticalScroll()) {
            const bias = target ? Phaser.Math.Clamp((target.x - enemy.x) * 0.6, -60, 60) : 0;
            enemy.setVelocityX(Math.cos(enemy.weavePhase) * amp + bias);
        } else {
            const bias = target ? Phaser.Math.Clamp((target.y - enemy.y) * 0.6, -60, 60) : 0;
            enemy.setVelocityY(Math.cos(enemy.weavePhase) * amp + bias);
        }
        return;
    }

    if (enemy.enemyType === 'flareMirror') {
        const holdY = Number.isFinite(enemy.holdY) ? enemy.holdY : 200;
        if (enemy.y < holdY - 4) {
            updateScrollVelocity(enemy);
            return;
        }
        const target = getEnemyTarget(enemy);
        const tx = target && Number.isFinite(target.x) ? target.x : 400;
        const align = Phaser.Math.Clamp((tx - enemy.x) * 2.4, -135, 135);
        const push = enemy.x < 90 ? 60 : (enemy.x > 710 ? -60 : 0);
        enemy.setVelocity(align + push, 0);
        return;
    }

    if (enemy.enemyType === 'gateLantern') {
        updateScrollVelocity(enemy);
        const amp = enemy.strafeAmplitude || 90;
        enemy.strafePhase = (enemy.strafePhase || 0) + 1.32 * dt;
        const home = Number.isFinite(enemy.homeX) ? enemy.homeX : enemy.x;
        const targetX = home + Math.sin(enemy.strafePhase) * amp;
        enemy.setVelocityX((targetX - enemy.x) * 4);
        return;
    }

    if (enemy.enemyType === 'sporeLobber') {
        updateScrollVelocity(enemy);
        if (!Number.isFinite(enemy.lobberPhase)) enemy.lobberPhase = gameplayRandom() * Math.PI * 2;
        const now = enemy.scene ? playtestNow(enemy.scene) : 0;
        if (enemy.x < 660) enemy.setVelocityX(-30);
        let bob = Math.sin(now * 0.0025 + enemy.lobberPhase) * 55;
        if (enemy.y < 95) bob = Math.abs(bob) + 20;
        else if (enemy.y > 505) bob = -Math.abs(bob) - 20;
        enemy.setVelocityY(bob);
        return;
    }

    if (enemy.enemyType === 'reefSkimmer') {
        updateScrollVelocity(enemy);
        enemy.weavePhase = (enemy.weavePhase || 0) + 2.6 * dt;
        const amp = enemy.weaveAmplitude || 130;
        const target = getEnemyTarget(enemy);
        if (isVerticalScroll()) {
            const bias = target ? Phaser.Math.Clamp((target.x - enemy.x) * 0.6, -60, 60) : 0;
            enemy.setVelocityX(Math.cos(enemy.weavePhase) * amp + bias);
        } else {
            const bias = target ? Phaser.Math.Clamp((target.y - enemy.y) * 0.6, -60, 60) : 0;
            enemy.setVelocityY(Math.cos(enemy.weavePhase) * amp + bias);
        }
        return;
    }

    if (enemy.enemyType === 'reefAngler') {
        updateScrollVelocity(enemy);
        if (!Number.isFinite(enemy.lobberPhase)) enemy.lobberPhase = gameplayRandom() * Math.PI * 2;
        const now = enemy.scene ? playtestNow(enemy.scene) : 0;
        if (enemy.x < 640) enemy.setVelocityX(-24);
        let bob = Math.sin(now * 0.0018 + enemy.lobberPhase) * 48;
        if (enemy.y < 100) bob = Math.abs(bob) + 20;
        else if (enemy.y > 500) bob = -Math.abs(bob) - 20;
        enemy.setVelocityY(bob);
        return;
    }

    if (enemy.enemyType === 'mineDropper') {
        updateScrollVelocity(enemy);
        const scene = enemy.scene;
        if (scene && scene.time && playtestNow(scene) >= (enemy.nextMineAt || 0)) {
            enemy.nextMineAt = playtestNow(scene) + (enemy.mineIntervalMs || 900);
            const mine = spawnObstacle.call(scene, {
                x: enemy.x,
                y: enemy.y + 20,
                variantKey: 'mine',
                speed: isVerticalScroll() ? -40 : -100,
                scale: 0.85,
                skipPathClamp: true,
                allowDuringBoss: false
            });
            if (mine) {
                enemy.lastMineDeployedAt = playtestNow(scene);
                enemy.enemyAnimationFiredAt = enemy.lastMineDeployedAt;
            }
        }
        return;
    }

    updateScrollVelocity(enemy);

    if (Number.isFinite(enemy.convergeVx) && enemy.body) {
        enemy.setVelocityX(enemy.convergeVx + (enemy.body.velocity.x || 0) * 0.05);
    }

    if (enemy.enemyType === 'splitterDrone' && enemy.body) {
        // Vertical: keep approach on Y (from updateScrollVelocity), bounce drift on X.
        if (isVerticalScroll() && Number.isFinite(enemy.driftVelocityX)) {
            let driftX = enemy.driftVelocityX;
            const minX = Number.isFinite(enemy.minPlayX) ? enemy.minPlayX : 80;
            const maxX = Number.isFinite(enemy.maxPlayX) ? enemy.maxPlayX : 720;

            if (enemy.x <= minX && driftX < 0) {
                enemy.x = minX;
                driftX = Math.abs(driftX) * 0.7;
            } else if (enemy.x >= maxX && driftX > 0) {
                enemy.x = maxX;
                driftX = -Math.abs(driftX) * 0.7;
            }

            enemy.driftVelocityX = driftX * 0.99;
            enemy.setVelocityX(enemy.driftVelocityX);
            // Y already set by updateScrollVelocity (downward approach).
            return;
        }

        let drift = Number.isFinite(enemy.driftVelocityY) ? enemy.driftVelocityY : 0;
        const minY = Number.isFinite(enemy.minPlayY) ? enemy.minPlayY : 80;
        const maxY = Number.isFinite(enemy.maxPlayY) ? enemy.maxPlayY : 520;

        // Horizontal: bounce off top/bottom so drones never leave the playfield.
        if (enemy.y <= minY && drift < 0) {
            enemy.y = minY;
            drift = Math.abs(drift) * 0.7;
        } else if (enemy.y >= maxY && drift > 0) {
            enemy.y = maxY;
            drift = -Math.abs(drift) * 0.7;
        }

        enemy.driftVelocityY = drift * 0.99;
        enemy.setVelocityY(enemy.driftVelocityY);
        return;
    }

    const target = getEnemyTarget(enemy);
    if (!enemy.tracksPlayer || !target || !enemy.body) {
        // Horizontal non-trackers: zero Y so approach stays pure +X scroll.
        // Vertical non-trackers: keep baseVelocityY from updateScrollVelocity.
        if (enemy.body && !isVerticalScroll()) enemy.setVelocityY(0);
        return;
    }

    const vertical = isVerticalScroll();
    const viewTop = enemy.scene && enemy.scene.cameras
        ? enemy.scene.cameras.main.scrollY || 0 : 0;
    enemy.pursuitState = window.NovaWingEnemyMath.pursuitLane(enemy, target, enemy.pursuitState, {
        vertical, dt,
        soft: difficultyFlag('softInterceptorAim', getLevelDifficultyTier() <= 1),
        minLane: vertical ? 40 : viewTop + 40,
        maxLane: vertical ? GAME_WIDTH - 40 : viewTop + GAME_HEIGHT - 40
    });
    const trackSpeed = difficultyNumber('interceptorTrackSpeed', INTERCEPTOR_TRACK_SPEED);
    const trackResponse = difficultyNumber('interceptorTrackResponse', INTERCEPTOR_TRACK_RESPONSE);
    const lateralVelocity = Phaser.Math.Clamp(
        (enemy.pursuitState.lane - (vertical ? enemy.x : enemy.y)) * trackResponse,
        -trackSpeed, trackSpeed
    );
    if (vertical) enemy.setVelocityX(lateralVelocity);
    else enemy.setVelocityY(lateralVelocity);
    if (enemy.facePlayer) updateEnemyFaceAngle(enemy, target, dt);
}

// Visual-only banking, engine pulses and attack cues. Arcade bodies stay unscaled.
// Graphics are owned by the pooled enemy and disposed on release/reset.
function updateEnemyAnimation(enemy, time, frameDelta) {
    if (!enemy.active || !ENEMY_TYPES[enemy.enemyType]) return;
    const interceptorArt = enemy.enemyType === 'interceptor' && !isVerticalScroll() &&
        enemyUsesIdleSheet(enemy, 'enemy2-flight');
    if (enemy.enemyType !== 'interceptor' || isVerticalScroll() ||
        (enemy.texture.key !== 'enemy2' && !interceptorArt)) {
        updateRosterEnemyAnimation(enemy, time, frameDelta);
        return;
    }
    if (!enemy.enemyAnimationFx) {
        enemy.enemyAnimationFx = enemy.scene.add.graphics();
        enemy.enemyAnimationPhase = (enemy.x * 0.13 + enemy.y * 0.07) % (Math.PI * 2);
    }
    const dt = Math.min(Math.max(frameDelta, 0), 100) / 1000;
    const lateral = enemy.body ? enemy.body.velocity.y : 0;
    const targetBank = Phaser.Math.Clamp(-lateral * 0.065, -9, 9);
    enemy.enemyAnimationBank += (targetBank - enemy.enemyAnimationBank) * (1 - Math.exp(-9 * dt));
    const sinceShot = time - enemy.enemyAnimationFiredAt;
    const recoil = sinceShot >= 0 && sinceShot < 180 ? Math.sin(sinceShot / 180 * Math.PI) * 2.2 : 0;
    const faceBase = enemy.facePlayer && !isVerticalScroll() ? (enemy.faceAngle || 0) : 0;
    enemy.setAngle(faceBase + enemy.enemyAnimationBank + recoil);

    const fx = enemy.enemyAnimationFx;
    fx.clear();
    fx.setPosition(enemy.x, enemy.y);
    fx.setRotation(enemy.rotation);
    fx.setDepth(enemy.depth + 0.01);
    const width = enemy.displayWidth;
    const phase = time * 0.028 + enemy.enemyAnimationPhase;
    const thrust = 0.5 + 0.3 * Math.sin(phase) + 0.2 * Math.sin(phase * 1.73);
    const engineX = width * 0.335;
    const length = 14 + thrust * 12 + Math.abs(lateral) * 0.025;
    const bakedThrust = enemyHasBakedThrust(enemy);
    if (!bakedThrust) {
        fx.fillStyle(0x168cff, 0.25 + thrust * 0.15);
        fx.fillTriangle(engineX, -7, engineX + length, 0, engineX, 7);
        fx.fillStyle(0x8dffff, 0.45 + thrust * 0.25);
        fx.fillTriangle(engineX, -3, engineX + length * 0.75, 0, engineX, 3);
    }

    // Telegraph only a shot that is eligible to fire in the current lane.
    const untilShot = enemy.nextShotAt - time;
    const charge = enemy.canShoot && enemyInFireRange(enemy) && untilShot >= 0 && untilShot < 320
        ? 1 - untilShot / 320 : 0;
    const flash = sinceShot >= 0 && sinceShot < 110 ? 1 - sinceShot / 110 : 0;
    const noseX = -width * 0.43;
    if (charge > 0 || flash > 0) {
        fx.fillStyle(0x53ddff, charge * 0.45 + flash * 0.35);
        fx.fillCircle(noseX, 2, 2 + charge * 3 + flash * 5);
        fx.fillStyle(0xe5ffff, Math.max(charge * 0.8, flash));
        fx.fillCircle(noseX, 2, 1 + charge + flash * 2);
        if (flash > 0) {
            fx.fillTriangle(noseX, -1, noseX - 15 * flash, 2, noseX, 5);
        }
    }
}

// Pre-baked Spine poses keep dense waves to a single visible hull per ship. The
// original sprite still owns movement, flight-frame selection, damage and collision.
function updateEnemyPose(enemy, time) {
    const mineBay = enemy.enemyType === 'mineDropper';
    const sinceRelease = time - (mineBay ? enemy.lastMineDeployedAt : enemy.enemyAnimationFiredAt);
    const untilRelease = (mineBay ? enemy.nextMineAt : enemy.nextShotAt) - time;
    const flight = Math.sin(time * 0.005 + enemy.enemyAnimationPhase) * 0.22
        + Phaser.Math.Clamp(enemy.enemyAnimationBank / 30, -0.24, 0.24);
    let bend = flight;
    if (sinceRelease >= 0 && sinceRelease < 240) {
        // Snap through neutral just after release, then settle back into flight.
        bend = sinceRelease < 65 ? 1 - 1.85 * sinceRelease / 65
            : Phaser.Math.Linear(-0.85, flight, (sinceRelease - 65) / 175);
    } else if (untilRelease >= 0 && untilRelease < 320 &&
        (mineBay || (enemy.canShoot && (enemy.usesRadialShot || enemyInFireRange(enemy))))) {
        bend = Phaser.Math.Linear(flight, 1, Phaser.Math.SmoothStep(320 - untilRelease, 0, 270));
    }

    const frame = enemy.texture.key + '/' + Math.round(8 + 8 * bend);
    const textures = enemy.scene.textures;
    if (!textures.exists('enemy-poses') || !textures.get('enemy-poses').has(frame)) {
        if (enemy.poseVisual) enemy.poseVisual.setVisible(false);
        enemy.setVisible(true);
        return;
    }
    if (!enemy.poseVisual) enemy.poseVisual = enemy.scene.add.image(enemy.x, enemy.y, 'enemy-poses', frame);
    const visual = enemy.poseVisual;
    if (visual.frame.name !== frame) visual.setFrame(frame);
    const scale = enemy.displayWidth / 128;
    visual.setPosition(enemy.x, enemy.y).setRotation(enemy.rotation).setScale(scale)
        .setFlip(enemy.flipX, enemy.flipY).setDepth(enemy.depth).setAlpha(enemy.alpha);
    if (enemy.isTinted || enemy.tintMode === Phaser.TintModes.FILL) {
        visual.setTint(enemy.tintTopLeft).setTintMode(enemy.tintMode);
    } else if (visual.isTinted || visual.tintMode === Phaser.TintModes.FILL) {
        visual.clearTint();
    }
    enemy.setVisible(false);
    visual.setVisible(true);
}

function updateRosterEnemyAnimation(enemy, time, frameDelta) {
    if (!enemy.enemyAnimationFx) {
        enemy.enemyAnimationFx = enemy.scene.add.graphics();
        enemy.enemyAnimationPhase = (enemy.x * 0.13 + enemy.y * 0.07) % (Math.PI * 2);
    }
    const type = enemy.enemyType;
    const upright = Boolean(SPRITES[enemy.texture.key]?.upright || ENEMY_TYPES[type].upright);
    // Level-1 darts wear nose-down portrait art. Aiming that nose at the player,
    // or leaving it at rest, points the flame up while the hull slides sideways.
    const dartOnSide = type === 'dart' && !isVerticalScroll();
    let baseAngle = enemy.facePlayer && !isVerticalScroll() && !dartOnSide
        ? (enemy.faceAngle || 0)
        : (upright || !isVerticalScroll() ? 0 : 90);
    if (dartOnSide && enemy.body) {
        const travel = window.NovaWingEnemyMath.noseAngleForVelocity(
            enemy.body.velocity.x, enemy.body.velocity.y, true);
        if (travel != null) baseAngle = travel;
    }
    const dt = Math.min(Math.max(frameDelta, 0), 100) / 1000;
    const phase = time * 0.006 + enemy.enemyAnimationPhase;
    const lateral = enemy.body ? (upright || isVerticalScroll() ? enemy.body.velocity.x : -enemy.body.velocity.y) : 0;
    const heavy = type === 'splitter' || type === 'mineDropper';
    const bankLimit = heavy ? 3 : type === 'strafer' ? 12 : 7;
    const flutter = type === 'splitterDrone' ? Math.sin(phase * 3) * 3 : Math.sin(phase) * (heavy ? 1 : 1.8);
    const targetBank = Phaser.Math.Clamp(lateral * 0.055, -bankLimit, bankLimit) + flutter;
    enemy.enemyAnimationBank += (targetBank - enemy.enemyAnimationBank) * (1 - Math.exp(-8 * dt));
    const sinceShot = time - enemy.enemyAnimationFiredAt;
    const flash = sinceShot >= 0 && sinceShot < 140 ? 1 - sinceShot / 140 : 0;
    enemy.setAngle(baseAngle + enemy.enemyAnimationBank + flash * (heavy ? 1 : 2));

    const fx = enemy.enemyAnimationFx;
    fx.clear();
    fx.setPosition(enemy.x, enemy.y).setRotation(enemy.rotation).setDepth(enemy.depth + 0.01);
    const w = enemy.displayWidth;
    const h = enemy.displayHeight;
    const pulse = 0.5 + Math.sin(phase * 4.7) * 0.3 + Math.sin(phase * 7.1) * 0.2;
    const color = type === 'reefSkimmer' || type === 'reefAngler' ? 0x2ee6c8
        : type === 'orbiter' || type === 'strafer' ? 0xc56aff
        : type === 'riser' || type === 'interceptor' ? 0x56dbff : 0xffaa45;
    const untilShot = enemy.nextShotAt - time;
    const charge = enemy.canShoot && (enemy.usesRadialShot || enemyInFireRange(enemy)) && untilShot >= 0 && untilShot < 320
        ? 1 - untilShot / 320 : 0;
    const glow = (x, y, radius, strength) => {
        fx.fillStyle(color, strength * 0.3);
        fx.fillCircle(x, y, radius * 1.7);
        fx.fillStyle(0xfff3df, strength * 0.65);
        fx.fillCircle(x, y, radius * 0.6);
    };
    const dartHull = enemy.texture.key === 'enemyDart';
    if (dartHull || enemy.texture.key === 'enemyRiser') {
        // Match the paired nozzles on the nose-down delta and nose-up interceptor.
        const engineY = h * (dartHull ? -0.34 : 0.31);
        const engineX = w * (dartHull ? 0.061 : 0.079);
        for (const side of [-1, 1]) {
            const x = side * engineX;
            const trail = (4 + pulse * 5) * (dartHull ? -1 : 1);
            fx.fillStyle(dartHull ? 0xffa74b : 0x66dfff, 0.45);
            fx.fillEllipse(x, engineY + trail / 2, w * 0.11, Math.abs(trail));
            glow(x, engineY, 1.6 + pulse, 0.55);
        }
    } else if (type === 'orbiter') {
        // Counter-rotating core arcs emphasize its circular flight and radial attack.
        const radius = w * (0.15 + charge * 0.025 + flash * 0.08);
        fx.lineStyle(1.5, color, 0.35 + charge * 0.4);
        for (let i = 0; i < 3; i += 1) {
            const a = -phase + i * Math.PI * 2 / 3;
            fx.beginPath();
            fx.arc(0, -h * 0.04, radius, a, a + 0.9);
            fx.strokePath();
        }
        glow(0, -h * 0.04, 3 + charge * 3 + flash * 4, 0.35 + pulse * 0.2 + charge * 0.4);
    } else if (type === 'splitter') {
        glow(w * 0.18, 0, 3 + pulse * 1.5 + charge * 3 + flash * 3, 0.4 + charge * 0.5);
    } else if (type === 'splitterDrone') {
        glow(w * (enemy.flipX ? 0.44 : -0.44), 0, 2 + pulse, 0.55);
    } else if (enemy.animationId === 'prismLens') {
        // Nose petals from the prism-battery manifest. Local graphics only.
        const opening = Math.max(charge, flash * 0.35);
        const hingeX = -w * 0.28;
        const span = 0.5 + opening * 0.85;
        for (let i = 0; i < 3; i++) {
            const angle = -span + span * 2 * (i / 2);
            const length = w * (0.16 + opening * 0.05);
            const tipX = hingeX - Math.cos(angle) * length;
            const tipY = Math.sin(angle) * length;
            fx.fillStyle(0x123043, 1);
            fx.fillTriangle(hingeX, -2, tipX, tipY, hingeX, 2);
            fx.lineStyle(1.2, 0x7ef6ff, 0.45 + opening * 0.5);
            fx.lineBetween(hingeX, 0, tipX, tipY);
        }
        glow(hingeX, 0, 1.5 + opening * 3, 0.25 + opening * 0.6);
    } else if (type === 'mineDropper') {
        const untilMine = enemy.nextMineAt - time;
        const deploy = untilMine >= 0 && untilMine < 350 ? 1 - untilMine / 350 : 0;
        glow(0, h * 0.24, 2 + deploy * 4 + flash * 3, 0.25 + deploy * 0.6 + flash * 0.2);
        glow(-w * 0.22, -h * 0.17, 2, 0.3 + pulse * 0.35);
        glow(w * 0.22, -h * 0.17, 2, 0.65 - pulse * 0.35);
    } else if (type === 'reefSkimmer') {
        // Wake fins: twin contrails that stiffen as the shot charges.
        const opening = Math.max(charge, flash);
        for (const side of [-1, 1]) {
            const baseX = w * 0.18, baseY = side * h * 0.16;
            const len = w * (0.22 + opening * 0.14);
            fx.lineStyle(2, 0x2ee6c8, 0.35 + pulse * 0.2 + opening * 0.4);
            fx.lineBetween(baseX, baseY, baseX + len, baseY + side * pulse * 3);
        }
        glow(-w * 0.34, 0, 2 + opening * 3 + pulse, 0.3 + opening * 0.6);
    } else if (type === 'reefAngler') {
        // The lure bulb breathes; the jaw glow swells with the tide charge.
        glow(-w * 0.42, -h * 0.34, 2.5 + pulse * 1.5, 0.4 + pulse * 0.3);
        glow(-w * 0.36, h * 0.10, 2 + charge * 4 + flash * 4, 0.3 + charge * 0.5 + flash * 0.3);
    } else {
        const noseUp = type === 'riser';
        const direction = enemy.flipX ? -1 : 1;
        const engineX = upright ? 0 : w * 0.29 * direction;
        const engineY = upright ? h * (noseUp ? 0.29 : -0.32) : 0;
        const length = 7 + pulse * 9 + Math.min(Math.abs(lateral) * 0.02, 4);
        if (!enemyHasBakedThrust(enemy)) {
            fx.fillStyle(color, 0.3 + pulse * 0.25);
            if (upright) {
                fx.fillTriangle(engineX - 3, engineY, engineX, engineY + length * (noseUp ? 1 : -1), engineX + 3, engineY);
            } else {
                fx.fillTriangle(engineX, -3, engineX + length * direction, 0, engineX, 3);
            }
            glow(engineX, engineY, 1.5 + pulse, 0.35 + pulse * 0.25);
        }
    }
    if (type !== 'orbiter' && (charge > 0 || flash > 0)) {
        // Keep the firing cue at the actual projectile origin, including rotated art.
        const fire = getEnemyFireVector(enemy);
        const dx = fire.x - enemy.x;
        const dy = fire.y - enemy.y;
        const c = Math.cos(enemy.rotation), sn = Math.sin(enemy.rotation);
        glow(dx * c + dy * sn, -dx * sn + dy * c, 1 + charge * 2 + flash * 4, Math.max(charge, flash));
    }
}

function approachValue(current, target, maxStep) {
    if (current < target) return Math.min(target, current + maxStep);
    if (current > target) return Math.max(target, current - maxStep);
    return target;
}

// eslint-disable-next-line no-unused-vars -- pinned aim-compat wrapper (tests/enemy-facing.test.cjs)
function normalizeAngleDegrees(angle) {
    return window.NovaWingEnemyMath.normalizeAngleDegrees(angle);
}

/**
 * Nose angle (degrees, Phaser clockwise-positive) that points a ship from
 * (fromX, fromY) toward (toX, toY). Side-view hulls rest nose-left;
 * upright hulls rest nose-down. Pure math — no scene access.
 */
function faceAngleToward(fromX, fromY, toX, toY, upright) {
    return window.NovaWingEnemyMath.faceAngleToward(fromX, fromY, toX, toY, upright);
}

/** Shortest-arc step from current toward target, capped at maxStep degrees. */
function turnAngleToward(current, target, maxStep) {
    return window.NovaWingEnemyMath.turnAngleToward(current, target, maxStep);
}

/** True when the enemy's art rests nose-down (vertical-roster sprites). */
function enemyUsesUprightArt(enemy) {
    if (!enemy) return false;
    const texKey = enemy.texture && enemy.texture.key;
    const spriteDef = texKey ? SPRITES[texKey] : null;
    const typeDef = ENEMY_TYPES[enemy.enemyType];
    return Boolean((spriteDef && spriteDef.upright) || (typeDef && typeDef.upright));
}

/** Snap a flank-entry enemy's nose onto the player (spawn pose). */
function snapEnemyFaceAngle(enemy) {
    if (!enemy) return;
    const target = getEnemyTarget(enemy);
    if (!target) return;
    enemy.faceAngle = faceAngleToward(
        enemy.x, enemy.y, target.x, target.y, enemyUsesUprightArt(enemy));
}

/** Steer a flank-entry enemy's nose toward the player at the capped rate. */
function updateEnemyFaceAngle(enemy, target, dt) {
    if (!enemy || !target) return;
    const goal = faceAngleToward(
        enemy.x, enemy.y, target.x, target.y, enemyUsesUprightArt(enemy));
    const current = Number.isFinite(enemy.faceAngle) ? enemy.faceAngle : 0;
    const step = ENEMY_FACE_TURN_DEG_PER_SEC * Math.max(0, dt || 0);
    enemy.faceAngle = turnAngleToward(current, goal, step);
}

function isEditableInputTarget(target) {
    if (!target) return false;
    // Let real dock buttons keep standard keyboard activation; gameplay capture
    // must not turn Space/Enter on a focused button into a shot or launch.
    if (target.closest && target.closest('#touch-dock button')) return true;
    if (target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) return true;
    const tagName = String(target.tagName || '').toLowerCase();
    return tagName === 'input' || tagName === 'textarea' || tagName === 'select' ||
        Boolean(target.isContentEditable);
}

function handleKeyboardDown(event) {
    if (isEditableInputTarget(event.target)) return;
    if (musicDirector) musicDirector.unlock();

    // Own opening controls here because this capture listener runs before Phaser.
    if (openingActive) {
        if (openingBonusNodes) {
            if (!event.repeat && (event.code === 'Escape' || event.key === 'Escape')) {
                openingBonusNodes.forEach(node => node.destroy());
                openingBonusNodes = null;
                if (openingOverlay && openingOverlay.pilotName) openingOverlay.pilotName.setVisible(true);
            }
            event.preventDefault();
            return;
        }
        if (openingLeaderboardOverlay) {
            if (!event.repeat && (event.code === 'Escape' || event.key === 'Escape')) {
                hideOpeningLeaderboard();
            } else if (!event.repeat && event.code === 'ArrowLeft') {
                cycleDifficultyMode(-1);
                refreshOpeningDifficulty();
                refreshOpeningLeaderboard();
            } else if (!event.repeat && event.code === 'ArrowRight') {
                cycleDifficultyMode(1);
                refreshOpeningDifficulty();
                refreshOpeningLeaderboard();
            }
            event.preventDefault();
            return;
        }
        if (!event.repeat && (event.code === 'Enter' || event.code === 'Space') &&
            typeof openingStartCallback === 'function') {
            launchOpeningGame();
        } else if (!event.repeat && event.code === 'ArrowLeft') {
            cycleDifficultyMode(-1);
            refreshOpeningDifficulty();
        } else if (!event.repeat && event.code === 'ArrowRight') {
            cycleDifficultyMode(1);
            refreshOpeningDifficulty();
        }
        event.preventDefault();
        return;
    }

    if (continuePending) {
        if (!event.repeat) {
            const code = event.code || '';
            const key = String(event.key || '').toLowerCase();
            const decline = code === 'Escape' || key === 'escape';
            const accept = code === 'Space' || code === 'Enter' || code === 'KeyC'
                || key === ' ' || key === 'enter' || key === 'c';
            if (decline) declineArcadeContinue();
            else if (accept && continueInputArmed) acceptArcadeContinue();
        }
        event.preventDefault();
        return;
    }

    // Toggles and cycles fire once per physical press: a held key auto-repeats
    // keydown, which would otherwise strobe pause/mute, spin the difficulty
    // and audio pickers, and blow through the restart double-press confirm.
    if (isPauseInput(event)) {
        if (!event.repeat) togglePause();
        event.preventDefault();
        return;
    }

    if (gamePaused) {
        if (isMuteInput(event)) {
            if (!event.repeat) toggleMute();
            event.preventDefault();
            return;
        }
        if (isDifficultyMenuInput(event)) {
            if (!event.repeat) cycleDifficultyMode(event.shiftKey || event.code === 'ArrowLeft' || event.key === 'ArrowLeft' ? -1 : 1);
            event.preventDefault();
            return;
        }
        if (isPauseRestartInput(event)) {
            if (!event.repeat) confirmPauseRestart();
            event.preventDefault();
            return;
        }
        if (isPauseResumeInput(event)) {
            if (!event.repeat) togglePause();
            event.preventDefault();
            return;
        }
        event.preventDefault();
        return;
    }

    if (isMuteInput(event)) {
        if (!event.repeat) toggleMute();
        event.preventDefault();
        return;
    }

    if (isAudioStyleInput(event)) {
        if (!event.repeat) cycleAudioStyle(event.code === 'BracketLeft' || event.key === '[' ? -1 : 1);
        event.preventDefault();
        return;
    }

    if (!event.repeat && !levelEnded) {
        const code = event.code || '';
        if (code === 'KeyQ') {
            cycleTopTierWeapon(null);
            event.preventDefault();
            return;
        }
        if (coopEnabled && code === 'Period') {
            cycleTopTierWeapon(coopState && coopState.p2);
            event.preventDefault();
            return;
        }
    }

    const handledMovement = trackMovementInput(event, true);
    const handledBoost = trackBoostInput(event, true);
    const handledFire = trackFireInput(event, true);

    if (handledMovement || handledBoost || handledFire) {
        event.preventDefault();
    }
}

function isPauseInput(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();
    return PAUSE_INPUT_CODES.has(code) || PAUSE_INPUT_KEYS.has(key);
}

function isDifficultyMenuInput(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();
    return code === 'KeyD' || key === 'd' || code === 'ArrowLeft' || code === 'ArrowRight'
        || key === 'arrowleft' || key === 'arrowright';
}

function isPauseRestartInput(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();
    return code === 'KeyR' || key === 'r';
}

function isPauseResumeInput(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();
    return code === 'Enter' || key === 'enter';
}

function isMuteInput(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();
    return MUTE_INPUT_CODES.has(code) || MUTE_INPUT_KEYS.has(key);
}

function isAudioStyleInput(event) {
    const code = event.code || '';
    const key = event.key || '';
    return code === 'BracketLeft' || code === 'BracketRight' || key === '[' || key === ']';
}

function loadAudioStyle() {
    try {
        const params = new URLSearchParams(window.location.search || '');
        const fromQuery = params.get('sfx') || params.get('audio');
        if (fromQuery) {
            const id = (window.NovaWingAudio && window.NovaWingAudio.resolveStyleId)
                ? window.NovaWingAudio.resolveStyleId(fromQuery)
                : String(fromQuery).toLowerCase();
            saveAudioStyle(id);
            return id;
        }
        return window.localStorage.getItem(AUDIO_STYLE_KEY) || 'genesis';
    } catch (err) {
        return 'genesis';
    }
}

function saveAudioStyle(id) {
    try {
        window.localStorage.setItem(AUDIO_STYLE_KEY, id);
    } catch (err) {
        // ignore
    }
}

function cycleAudioStyle(dir) {
    if (!sfx || typeof sfx.cycleStyle !== 'function') return;
    const kit = sfx.cycleStyle(dir);
    const id = kit && kit.id ? kit.id : sfx.getStyle();
    saveAudioStyle(id);
    updateMuteText();
    const scene = game && game.scene && game.scene.scenes && game.scene.scenes[0];
    if (scene && scene.add) {
        showFloatingText(
            scene,
            400,
            90,
            'AUDIO  ' + (kit && kit.label ? kit.label : String(id).toUpperCase()),
            '#66f6ff',
            { screenSpace: true }
        );
    }
}

function toggleMute() {
    audioMuted = !audioMuted;
    saveAudioMuted(audioMuted);
    if (musicDirector) musicDirector.setMuted(audioMuted);
    updateMuteText();
    if (!audioMuted && musicDirector) musicDirector.unlock();
    if (gamePaused) return;
    const scene = game && game.scene && game.scene.scenes && game.scene.scenes[0];
    if (scene && scene.add) {
        showFloatingText(
            scene,
            400,
            90,
            audioMuted ? 'SOUND OFF' : 'SOUND ON',
            audioMuted ? '#ff8877' : '#66f6ff'
        );
    }
}

function loadAudioMuted() {
    try {
        return window.localStorage.getItem(AUDIO_MUTE_KEY) === '1';
    } catch (err) {
        return false;
    }
}

function saveAudioMuted(muted) {
    try {
        window.localStorage.setItem(AUDIO_MUTE_KEY, muted ? '1' : '0');
    } catch (err) {
        // Ignore storage failures (private mode, etc).
    }
}

function updateMuteText() {
    if (!muteText) return;
    const kit = sfx && sfx.getStyleLabel ? sfx.getStyleLabel() : 'GENESIS';
    const prefix = shouldShowTouchControls() ? '' : 'M  [ ]  ';
    muteText.setText(audioMuted ? prefix + 'OFF  ' + kit : prefix + kit);
    muteText.setFill(audioMuted ? '#ff8877' : '#8aa0c8');
}

function parseDifficultyModeName(name) {
    if (typeof normalizeDifficultyMode === 'function') {
        return normalizeDifficultyMode(name);
    }
    const s = String(name || '').trim().toLowerCase();
    if (s === 'easy' || s === 'casual' || s === 'e') return 'easy';
    if (s === 'hard' || s === 'expert' || s === 'h') return 'hard';
    if (s === 'normal' || s === 'mid' || s === 'medium' || s === 'standard' || s === 'n') {
        return 'normal';
    }
    return null;
}

function loadDifficultyMode() {
    try {
        return parseDifficultyModeName(window.localStorage.getItem(DIFFICULTY_MODE_KEY)) || 'normal';
    } catch (err) {
        return 'normal';
    }
}

function saveDifficultyMode(mode) {
    try {
        window.localStorage.setItem(DIFFICULTY_MODE_KEY, mode);
    } catch (err) {
        // Ignore storage failures (private mode, etc).
    }
}

function resolveDifficultyModeAtBoot() {
    if (isPlaytestBotSession()) return 'normal';
    try {
        const params = new URLSearchParams(window.location.search || '');
        const fromQuery = parseDifficultyModeName(params.get('diff') || params.get('difficulty'));
        if (fromQuery) return fromQuery;
    } catch (err) {
        // ignore
    }
    return loadDifficultyMode();
}

function getDifficultyMode() {
    if (isPlaytestBotSession()) return 'normal';
    const mode = parseDifficultyModeName(difficultyMode);
    return mode || 'normal';
}

function getDifficultyModeMetadata(mode) {
    const id = parseDifficultyModeName(mode || getDifficultyMode()) || 'normal';
    const metadata = window.DIFFICULTY_MODE_METADATA;
    return metadata && metadata[id] ? metadata[id] : { label: id, description: '' };
}

function formatDifficultyModeName(mode) {
    return getDifficultyModeMetadata(mode).label.toUpperCase();
}

function formatDifficultyDescription(mode) {
    return getDifficultyModeMetadata(mode).description;
}

function formatPauseDifficultyLabel() {
    return formatDifficultyToggleLabel() + '\n' + formatDifficultyDescription();
}

function difficultyModeFill(mode) {
    const id = mode || getDifficultyMode();
    if (id === 'easy') return '#55ffaa';
    if (id === 'hard') return '#ff8877';
    return '#66f6ff';
}

function formatDifficultyToggleLabel() {
    if (coopEnabled) return '<  ' + formatDifficultyModeName() + '  >   ·  local co-op unranked';
    const mode = getDifficultyMode();
    const ranked = isLeaderboardEligibleSession();
    return '<  ' + formatDifficultyModeName(mode) + '  >   ·  '
        + (ranked ? 'ranked' : 'unranked');
}

function formatUnrankedReasonLine() {
    if (coopEnabled) return 'Local co-op run — leaderboard and personal best disabled';
    if (leaderboardIneligibleReason === 'difficulty') return 'Flight mode changed during play — leaderboard disabled';
    return 'Debug run — leaderboard disabled';
}

function setDifficultyMode(next) {
    if (isPlaytestBotSession()) return getDifficultyMode();
    const previous = getDifficultyMode();
    const mode = parseDifficultyModeName(next) || 'normal';
    difficultyMode = mode;
    saveDifficultyMode(mode);
    // Title browsing is pre-run. Results pick the next run. Mid-combat swaps unrank.
    const runInProgress = !openingActive && levelStartTime > 0 &&
        !levelEnded && !awaitingNextLevel && !victoryPending && !continuePending;
    if (runInProgress && previous !== mode) markSessionLeaderboardIneligible('difficulty');
    if (openingActive || (typeof levelStartTime === 'number' && levelStartTime === 0)) {
        resetContinueStock();
    } else {
        syncContinueStockToMode();
    }
    reconcileWeaponPower();
    beginWeaponHunt(getActiveScene());
    updatePauseHud();
    refreshPauseOverlay();
    if (!gamePaused && !openingActive) {
        const scene = getActiveScene();
        if (scene && scene.add) {
            showFloatingText(
                scene,
                400,
                90,
                'DIFFICULTY  ' + formatDifficultyModeName(mode),
                difficultyModeFill(mode),
                { screenSpace: true }
            );
        }
    }
    return mode;
}

function cycleDifficultyMode(dir) {
    const step = dir < 0 ? -1 : 1;
    const current = getDifficultyMode();
    const index = Math.max(0, DIFFICULTY_MODES.indexOf(current));
    const next = DIFFICULTY_MODES[(index + step + DIFFICULTY_MODES.length) % DIFFICULTY_MODES.length];
    return setDifficultyMode(next);
}

function updatePauseHud() {
    if (!pauseText) return;
    const touch = shouldShowTouchControls();
    const modeName = formatDifficultyModeName();
    const prefix = touch ? '' : 'P  ';
    if (getDifficultyMode() !== 'normal') {
        pauseText.setText(modeName + '  ' + prefix + 'II');
        pauseText.setFill(difficultyModeFill());
    } else {
        pauseText.setText(prefix + 'II');
        pauseText.setFill('#8aa0c8');
    }
}

function hasUnlimitedPlaytestContinues() {
    if (bonusTestingLevel) return true;
    if (validationTestingLevel) return true;
    try {
        return new URLSearchParams(window.location.search || '').get('playtestContinues') === 'unlimited';
    } catch (error) { return false; }
}

function continueStockForMode(mode) {
    if (hasUnlimitedPlaytestContinues()) return Infinity;
    const id = parseDifficultyModeName(mode || getDifficultyMode()) || 'normal';
    if (typeof getDifficultyContinues === 'function') {
        return getDifficultyContinues(id);
    }
    const n = Number(getDifficultyModeMetadata(id).continues);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function syncContinueStockToMode() {
    continuesRemaining = Math.max(0, continueStockForMode() - continuesUsed);
}

function resetContinueStock() {
    hideContinueOverlay();
    continuePending = false;
    continueInputArmed = false;
    continuesUsed = 0;
    continueUsedThisRun = false;
    continuesRemaining = continueStockForMode();
}

function getContinueState() {
    return {
        pending: Boolean(continuePending),
        remaining: hasUnlimitedPlaytestContinues() ? null : continuesRemaining,
        unlimited: hasUnlimitedPlaytestContinues(),
        used: continuesUsed,
        allowed: hasUnlimitedPlaytestContinues() ? null : continueStockForMode(),
        usedThisRun: Boolean(continueUsedThisRun)
    };
}

function formatContinueStockLine() {
    if (hasUnlimitedPlaytestContinues()) return 'UNLIMITED PLAYTEST CONTINUES';
    const left = Math.max(0, continuesRemaining);
    if (left === 1) return '1 CONTINUE LEFT';
    return left + ' CONTINUES LEFT';
}

function tryArcadeContinue(scene) {
    if (!scene || levelEnded || victoryPending || awaitingNextLevel || continuePending) return false;
    if (isPlaytestBotSession() && !hasUnlimitedPlaytestContinues()) return false;
    if (coopEnabled && hasAnyCoopPilotAlive()) return false;
    syncContinueStockToMode();
    if (continuesRemaining <= 0) return false;

    continuePending = true;
    continueInputArmed = false;
    if (player && player.body) player.setVelocity(0, 0);
    if (playerTwo && playerTwo.body) playerTwo.setVelocity(0, 0);
    holdPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.gameOver, Infinity);
    if (sfx && sfx.warning) sfx.warning();
    if (sfx && sfx.setEngine) sfx.setEngine(0);
    if (scene.physics) scene.physics.pause();
    if (scene.tweens && scene.tweens.pauseAll) scene.tweens.pauseAll();
    if (scene.time) scene.time.paused = true;
    if (touchControls && touchControls.container) touchControls.container.setVisible(false);
    showContinueOverlay(scene);
    return true;
}

function showContinueOverlay(scene) {
    hideContinueOverlay();
    if (!scene || !scene.add) return;

    const touch = shouldShowTouchControls();
    const nodes = [];
    const dim = scene.add.rectangle(400, 300, 800, 600, 0x050814, 0.74)
        .setDepth(40).setScrollFactor(0).setInteractive();
    const title = scene.add.text(400, 168, 'CONTINUE?', {
        fontFamily: 'monospace', resolution: 2, fontStyle: 'bold',
        fontSize: '48px', fill: '#ffe66d', stroke: '#050816', strokeThickness: 8
    }).setOrigin(0.5).setDepth(41).setScrollFactor(0);
    const count = scene.add.text(400, 268, String(CONTINUE_COUNTDOWN_SECONDS), {
        fontFamily: 'monospace', resolution: 2, fontStyle: 'bold',
        fontSize: '84px', fill: '#ffffff', stroke: '#050816', strokeThickness: 8
    }).setOrigin(0.5).setDepth(41).setScrollFactor(0);
    const stock = scene.add.text(400, 348, formatContinueStockLine(), {
        fontFamily: 'monospace', resolution: 2, fontSize: '16px', fill: '#c7ddff',
        stroke: '#050816', strokeThickness: 4
    }).setOrigin(0.5).setDepth(41).setScrollFactor(0);
    const hint = scene.add.text(400, 400, touch
        ? 'TAP TO KEEP FLYING  ·  WAIT TO END THE RUN'
        : 'FIRE / A TO KEEP FLYING  ·  B / ESC TO END', {
        fontFamily: 'monospace', resolution: 2, fontSize: '15px', fill: '#8aa0c8',
        stroke: '#050816', strokeThickness: 4, align: 'center'
    }).setOrigin(0.5).setDepth(41).setScrollFactor(0);
    const ranked = isLeaderboardEligibleSession();
    const note = scene.add.text(400, 442, ranked
        ? 'Your leaderboard entry will show this Continue'
        : formatUnrankedReasonLine(), {
        fontFamily: 'monospace', resolution: 2, fontSize: '13px', fill: '#8aa0c8',
        stroke: '#050816', strokeThickness: 4
    }).setOrigin(0.5).setDepth(41).setScrollFactor(0);
    nodes.push(dim, title, count, stock, hint, note);

    const accept = () => {
        if (continueInputArmed) acceptArcadeContinue(scene);
    };
    dim.on('pointerdown', accept);
    title.setInteractive({ useHandCursor: true }).on('pointerdown', accept);
    count.setInteractive({ useHandCursor: true }).on('pointerdown', accept);

    const startedAt = Date.now();
    const tickTimer = setInterval(() => {
        if (!continuePending) return;
        const left = Math.max(0, CONTINUE_COUNTDOWN_SECONDS - Math.floor((Date.now() - startedAt) / 1000));
        if (count && count.active) count.setText(String(left));
        if (left <= 0) declineArcadeContinue(scene);
    }, 200);
    const armTimer = setTimeout(() => {
        continueInputArmed = true;
    }, 280);

    continueOverlay = { scene, nodes, count, stock, tickTimer, armTimer };
}

function hideContinueOverlay() {
    if (!continueOverlay) {
        continueInputArmed = false;
        return;
    }
    if (continueOverlay.armTimer) clearTimeout(continueOverlay.armTimer);
    if (continueOverlay.tickTimer) clearInterval(continueOverlay.tickTimer);
    (continueOverlay.nodes || []).forEach(node => {
        if (node && node.destroy) node.destroy();
    });
    continueOverlay = null;
    continueInputArmed = false;
}

function reviveShipFromContinue(scene, ship, state) {
    if (!ship || !state) return;
    state.lives = CONTINUE_RESTORE_LIVES;
    state.invulnerableUntil = playtestNow(scene) + CONTINUE_IFRAMES_MS;
    const x = Number.isFinite(ship.x) ? ship.x : 120;
    const y = Number.isFinite(ship.y) ? ship.y : 300;
    if (!ship.active) {
        ship.enableBody(true, x, y, true, true);
    }
    if (ship.body) ship.setVelocity(0, 0);
    ship.clearTint();
    if (ship === playerTwo) ship.setTint(0xffa6e7);
    applyPlayerOrientation(ship, combatOrientation === 'up' ? 'up' : 'right');
    if (combatOrientation !== 'up') {
        playPlayerAnimation(ship, PLAYER_ANIMATION_KEYS.flight, true);
    }
}

function restoreArcadeContinue(scene) {
    lives = CONTINUE_RESTORE_LIVES;
    playerInvulnerableUntil = playtestNow(scene) + CONTINUE_IFRAMES_MS;
    playerAnimationOverride = null;
    playerAnimationOverrideUntil = 0;
    if (boostEnergy < 50) boostEnergy = 50;
    boostLocked = false;
    isBoosting = false;
    deactivateGroup(enemyBullets);

    reviveShipFromContinue(scene, player, coopState);
    if (coopEnabled && playerTwo) {
        reviveShipFromContinue(scene, playerTwo, coopState && coopState.p2);
    }
    if (coopState) {
        coopState.lives = lives;
        coopState.invulnerableUntil = playerInvulnerableUntil;
        if (coopState.p2) {
            coopState.p2.lives = CONTINUE_RESTORE_LIVES;
            coopState.p2.invulnerableUntil = playerInvulnerableUntil;
        }
    }
    updateLivesText();
    updateCoopText();
    updateBoostUi();
    updatePauseHud();
    // Mid-screen: top-center is owned by the boss bar (102), phase banner
    // (134), and weapon hint (150) — a CONTINUE flash there overprints them.
    showFloatingText(scene, 400, 300, 'CONTINUE', '#ffe66d', { screenSpace: true });
    flashVignette(scene, 0xffe66d, 0.32);
}

function acceptArcadeContinue(scene) {
    const active = scene || getActiveScene();
    if (!active || !continuePending || levelEnded || victoryPending) return false;
    if (continuesRemaining <= 0) {
        declineArcadeContinue(active);
        return false;
    }

    continuePending = false;
    continueInputArmed = false;
    continuesRemaining -= 1;
    continuesUsed += 1;
    continueUsedThisRun = true;
    hideContinueOverlay();
    if (active.time) active.time.paused = false;
    restoreArcadeContinue(active);
    if (active.tweens && active.tweens.resumeAll) active.tweens.resumeAll();
    if (active.physics && active.physics.world && active.physics.world.isPaused) {
        active.physics.resume();
    }
    if (touchControls && touchControls.container) touchControls.container.setVisible(true);
    clearBoostInput();
    return true;
}

function declineArcadeContinue(scene) {
    const active = scene || getActiveScene();
    if (!continuePending) return false;
    continuePending = false;
    continueInputArmed = false;
    hideContinueOverlay();
    if (active && active.time) active.time.paused = false;
    if (active && active.tweens && active.tweens.resumeAll) active.tweens.resumeAll();
    if (!active) return false;
    holdPlayerAnimation(active, PLAYER_ANIMATION_KEYS.gameOver, Infinity);
    if (musicDirector) musicDirector.stop();
    if (sfx && sfx.gameOver) sfx.gameOver();
    endLevel.call(active, 'GAME OVER', '#ff5555', {
        skipLeaderboard: !isLeaderboardEligibleSession(),
        scope: getLevelLeaderboardScope(currentLevel)
    });
    return true;
}

function getActiveScene() {
    return game && game.scene && game.scene.scenes && game.scene.scenes[0]
        ? game.scene.scenes[0]
        : null;
}

function canPause() {
    if (isPlaytestBotSession()) return false;
    if (openingActive) return false;
    if (levelEnded || victoryPending || awaitingNextLevel) return false;
    if (continuePending) return false;
    return true;
}

function setHudVisible(visible) {
    [hudPanel, scoreText, livesText, livesIcon, weaponText, boostText, statusText,
        levelText, pauseText].forEach(node => {
        if (node && node.setVisible) node.setVisible(Boolean(visible));
    });
    boostSegments.forEach(node => {
        if (node && node.setVisible) node.setVisible(Boolean(visible));
    });
}

function setOpeningPlayerVisible(visible) {
    if (player && player.setVisible) player.setVisible(visible);
    if (playerTwo && playerTwo.setVisible) playerTwo.setVisible(visible);
}

function hideOpeningOverlay() {
    if (openingBonusNodes) openingBonusNodes.forEach(node => node.destroy());
    openingBonusNodes = null;
    hideOpeningLeaderboard();
    setOpeningPlayerVisible(true);
    if (!openingOverlay) return;
    (openingOverlay.nodes || []).forEach(node => {
        if (node && node.destroy) node.destroy();
    });
    if (openingOverlay.keyHandler && openingOverlay.scene && openingOverlay.scene.input.keyboard) {
        openingOverlay.scene.input.keyboard.off('keydown', openingOverlay.keyHandler);
    }
    if (openingOverlay.pilotName) openingOverlay.pilotName.destroy();
    openingOverlay = null;
    openingStartCallback = null;
}

function formatGameplayControlsHint() {
    if (shouldShowTouchControls()) {
        return 'DRAG TO STEER  ·  HOLD FIRE / BOOST  ·  GUN SWITCHES  ·  AUTO OPTIONAL';
    }
    if (coopEnabled) {
        return 'P1 WASD / SPACE / L SHIFT / Q  ·  P2 ARROWS / ENTER / R SHIFT / .  ·  ESC PAUSE';
    }
    if (readRawGamepads().some(Boolean)) {
        return 'STICK MOVE  ·  LT / B BOOST  ·  RT / A FIRE  ·  Y WEAPON  ·  START PAUSE';
    }
    return 'WASD / ARROWS MOVE  ·  SHIFT BOOST  ·  SPACE FIRE  ·  Q WEAPON  ·  ESC / P PAUSE';
}

function showOpeningOverlay(scene, onPlay) {
    hideOpeningOverlay();
    if (!scene || !scene.add) return;
    openingStartCallback = onPlay;
    const nodes = [];
    setOpeningPlayerVisible(false);
    const dim = scene.add.rectangle(400, 300, 800, 600, 0x030713, 0.38)
        .setDepth(80).setScrollFactor(0).setInteractive();
    nodes.push(dim);
    const titleShip = addOpeningTitleShip(scene);
    if (titleShip) nodes.push(titleShip);

    const eyebrow = scene.add.text(400, 68, 'THE LAST STARFIGHTER SQUADRON', {
        fontFamily: 'monospace', resolution: 2, fontSize: '13px', fill: '#8aa0c8', letterSpacing: 3
    }).setOrigin(0.5).setDepth(81).setScrollFactor(0);
    const title = scene.add.text(400, 136, 'NOVAWING', {
        fontFamily: 'monospace', resolution: 2, fontStyle: 'bold', fontSize: '64px', fill: '#eafcff',
        stroke: '#176c9a', strokeThickness: 10, letterSpacing: 6
    }).setOrigin(0.5).setDepth(81).setScrollFactor(0);
    const rule = scene.add.rectangle(400, 180, 360, 2, 0x66f6ff, 0.85)
        .setDepth(81).setScrollFactor(0);
    const mission = scene.add.text(400, 272, 'CHOOSE FLIGHT MODE', {
        fontFamily: 'monospace', resolution: 2, fontSize: '15px', fill: '#c7ddff', letterSpacing: 2
    }).setOrigin(0.5).setDepth(81).setScrollFactor(0);
    const pilotLabel = scene.add.text(248, 224, 'PILOT', {
        fontFamily: 'monospace', resolution: 2, fontSize: '13px', fill: '#8aa4ff',
        stroke: '#050816', strokeThickness: 3
    }).setOrigin(0.5).setDepth(82).setScrollFactor(0).setInteractive({ useHandCursor: true });
    const pilotName = createPilotNameInput(scene, 430, 224, 230);
    pilotLabel.on('pointerdown', () => {
        if (pilotName.input) pilotName.input.focus();
    });
    pilotName.input.addEventListener('input', () => {
        const cleaned = String(pilotName.input.value).replace(/[^\w .-]/g, '').trim().slice(0, 14);
        if (cleaned) savePlayerName(cleaned);
    });
    pilotName.input.addEventListener('blur', () => commitOpeningPilotName());
    pilotName.input.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        pilotName.input.blur();
    });
    nodes.push(eyebrow, title, rule, mission, pilotLabel);

    const difficultyButtons = [];
    const labels = { easy: 'SPACE CADET', normal: 'HOTSHOT', hard: 'SUPERNOVA' };
    const continueCaptions = { easy: '3 CONTINUES', normal: '1 CONTINUE', hard: 'NO CONTINUES' };
    DIFFICULTY_MODES.forEach((mode, index) => {
        const x = 210 + index * 190;
        const bg = scene.add.rectangle(x, 310, 166, 52, 0x0b1930, 0.96)
            .setDepth(81).setScrollFactor(0).setInteractive({ useHandCursor: true });
        const label = scene.add.text(x, 302, labels[mode], {
            fontFamily: 'monospace', resolution: 2, fontSize: '14px', fill: '#b8c8e8',
            stroke: '#050816', strokeThickness: 3
        }).setOrigin(0.5).setDepth(82).setScrollFactor(0).setInteractive({ useHandCursor: true });
        const caption = scene.add.text(x, 324, continueCaptions[mode], {
            fontFamily: 'monospace', resolution: 2, fontSize: '11px', fill: '#6d7d99',
            stroke: '#050816', strokeThickness: 3
        }).setOrigin(0.5).setDepth(82).setScrollFactor(0);
        const choose = () => {
            setDifficultyMode(mode);
            refreshOpeningDifficulty();
        };
        bg.on('pointerdown', choose);
        label.on('pointerdown', choose);
        caption.setInteractive({ useHandCursor: true }).on('pointerdown', choose);
        difficultyButtons.push({ mode, bg, label, caption });
        nodes.push(bg, label, caption);
    });

    const coopButton = scene.add.rectangle(400, 365, 310, 32, 0x0b1930, 0.96)
        .setDepth(81).setScrollFactor(0).setInteractive({ useHandCursor: true });
    const coopLabel = scene.add.text(400, 365, '', {
        fontFamily: 'monospace', resolution: 2, fontSize: '13px', fill: '#ffb8e8',
        stroke: '#050816', strokeThickness: 3
    }).setOrigin(0.5).setDepth(82).setScrollFactor(0).setInteractive({ useHandCursor: true });
    const toggleCoop = () => {
        requestedCoopEnabled = !coopEnabled;
        openingShownThisSession = false;
        scene.scene.restart();
    };
    coopButton.on('pointerdown', toggleCoop);
    coopLabel.on('pointerdown', toggleCoop);
    nodes.push(coopButton, coopLabel);

    const playBg = scene.add.rectangle(400, 425, 310, 66, 0x12445c, 0.98)
        .setStrokeStyle(2, 0x66f6ff, 0.95).setDepth(81).setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
    const playLabel = scene.add.text(400, 425, 'LAUNCH', {
        fontFamily: 'monospace', resolution: 2, fontStyle: 'bold', fontSize: '24px', fill: '#ffffff',
        stroke: '#050816', strokeThickness: 4, letterSpacing: 3
    }).setOrigin(0.5).setDepth(82).setScrollFactor(0).setInteractive({ useHandCursor: true });
    const controls = scene.add.text(400, 490, formatGameplayControlsHint(), {
            fontFamily: 'monospace', resolution: 2, fontSize: '13px', fill: '#8aa0c8', align: 'center'
        }).setOrigin(0.5).setDepth(81).setScrollFactor(0);
    const recordText = scene.add.text(400, 542, '', {
        fontFamily: 'monospace', resolution: 2, fontSize: '15px', fill: '#ffe66d',
        stroke: '#050816', strokeThickness: 4, letterSpacing: 1
    }).setOrigin(0.5).setDepth(82).setScrollFactor(0).setInteractive({ useHandCursor: true });
    recordText.setName('opening-record');
    const recordRule = scene.add.rectangle(400, 556, recordText.width, 2, 0xffe66d, 0.9)
        .setDepth(82).setScrollFactor(0);
    const openLeaderboard = () => {
        if (!openingActive) return;
        const poster = openingOverlay && openingOverlay.poster;
        showOpeningLeaderboard(scene, poster && poster.scope);
    };
    recordText.on('pointerdown', openLeaderboard);
    nodes.push(playBg, playLabel, controls, recordText, recordRule);

    const bonusButton = scene.add.text(400, 515, 'BONUS TESTING GROUNDS', {
        fontFamily: 'monospace', resolution: 2, fontSize: '14px', fill: '#66f6ff',
        backgroundColor: '#0b1930', padding: { x: 16, y: 7 }
    }).setOrigin(0.5).setDepth(82).setScrollFactor(0)
        .setInteractive({ useHandCursor: true }).setName('bonus-testing-grounds');
    bonusButton.on('pointerdown', () => showBonusTestingGrounds(scene));
    nodes.push(bonusButton);

    playBg.on('pointerdown', launchOpeningGame);
    playLabel.on('pointerdown', launchOpeningGame);
    openingOverlay = {
        scene, nodes, difficultyButtons, coopButton, coopLabel, keyHandler: null,
        recordText, recordRule, recordRequest: 0, poster: null, pilotName
    };
    refreshOpeningDifficulty();
    refreshOpeningCoop();

    scene.tweens.add({ targets: playBg, scaleX: 1.035, scaleY: 1.035, yoyo: true, repeat: -1, duration: 950 });
}

function addOpeningTitleShip(scene) {
    if (!scene || !scene.add || !scene.textures || !scene.textures.exists(PLAYER_DEFAULT_TEXTURE)) return null;
    const titleShip = scene.add.sprite(688, 428, PLAYER_DEFAULT_TEXTURE);
    titleShip.setFlipX(false);
    titleShip.setDepth(81).setScrollFactor(0);
    const src = scene.textures.get(PLAYER_DEFAULT_TEXTURE).getSourceImage();
    const srcW = src && src.width ? src.width : 600;
    const srcH = src && src.height ? src.height : 360;
    const displayWidth = 236;
    titleShip.setDisplaySize(displayWidth, displayWidth * (srcH / srcW));
    if (scene.anims && scene.anims.exists(PLAYER_ANIMATION_KEYS.flight)) {
        titleShip.play(PLAYER_ANIMATION_KEYS.flight);
    }
    scene.tweens.add({
        targets: titleShip,
        y: titleShip.y - 9,
        duration: 1600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
    });
    return titleShip;
}

function refreshOpeningDifficulty() {
    if (!openingOverlay) return;
    const selected = getDifficultyMode();
    openingOverlay.difficultyButtons.forEach(button => {
        const active = button.mode === selected;
        button.bg.setFillStyle(active ? 0x173f5c : 0x0b1930, 0.98);
        button.bg.setStrokeStyle(active ? 2 : 1, active ? 0x66f6ff : 0x405878, active ? 1 : 0.65);
        button.label.setFill(active ? '#ffffff' : '#8aa0c8');
        if (button.caption) button.caption.setFill(active ? '#ffe66d' : '#6d7d99');
    });
    refreshOpeningRecord();
}

function syncOpeningRecordRule() {
    if (!openingOverlay || !openingOverlay.recordRule || !openingOverlay.recordText) return;
    openingOverlay.recordRule.setSize(Math.max(28, openingOverlay.recordText.width), 2);
}

function refreshOpeningRecord() {
    if (!openingOverlay || !openingOverlay.recordText || !openingOverlay.recordText.active) return;
    const difficulty = getDifficultyMode();
    const request = ++openingOverlay.recordRequest;
    const cached = openingOverlay.posterByMode && openingOverlay.posterByMode[difficulty];
    if (cached) {
        openingOverlay.poster = cached;
        openingOverlay.recordText.setText(formatOpeningRecordLine(cached));
        syncOpeningRecordRule();
        return;
    }
    loadPosterRecord(difficulty).then(poster => {
        if (!openingOverlay || openingOverlay.recordRequest !== request) return;
        if (!openingOverlay.recordText || !openingOverlay.recordText.active) return;
        if (getDifficultyMode() !== difficulty) return;
        if (!openingOverlay.posterByMode) openingOverlay.posterByMode = Object.create(null);
        openingOverlay.posterByMode[difficulty] = poster;
        openingOverlay.poster = poster;
        openingOverlay.recordText.setText(formatOpeningRecordLine(poster));
        syncOpeningRecordRule();
    });
}

function refreshOpeningCoop() {
    if (!openingOverlay || !openingOverlay.coopLabel) return;
    const enabled = Boolean(coopEnabled);
    openingOverlay.coopLabel.setText(enabled ? 'LOCAL TWO PLAYER: ON' : 'LOCAL TWO PLAYER: OFF');
    openingOverlay.coopButton.setFillStyle(enabled ? 0x4a1f47 : 0x0b1930, 0.98);
    openingOverlay.coopButton.setStrokeStyle(enabled ? 2 : 1, enabled ? 0xffa6e7 : 0x405878, enabled ? 1 : 0.65);
}

function hideOpeningLeaderboard() {
    if (!openingLeaderboardOverlay) return;
    (openingLeaderboardOverlay.nodes || []).forEach(node => {
        if (node && node.destroy) node.destroy();
    });
    openingLeaderboardOverlay = null;
    if (openingOverlay && openingOverlay.pilotName) openingOverlay.pilotName.setVisible(true);
}

function commitOpeningPilotName() {
    const field = openingOverlay && openingOverlay.pilotName;
    const name = sanitizePlayerName(field && field.input ? field.input.value : getSavedPlayerName());
    if (field && field.input) field.input.value = name;
    savePlayerName(name);
    return name;
}

function launchOpeningGame() {
    if (openingBonusNodes) return;
    if (!openingActive || typeof openingStartCallback !== 'function') return;
    commitOpeningPilotName();
    if (sfx && sfx.unlock) sfx.unlock();
    openingStartCallback();
}

let levelVoteSummary = null;

function isExtraBonusLevel(levelId) {
    const id = Math.floor(Number(levelId));
    if (id < 12 || id > 16) return false;
    const def = typeof getLevelDef === 'function' ? getLevelDef(id) : null;
    return Boolean(def && def.bonus);
}

function formatLikeNames(likes) {
    if (!likes || !likes.length) return 'no likes yet';
    let text = likes[0];
    const hiddenStart = likes.length > 1 && (text + ', ' + likes[1]).length <= 18 ? 2 : 1;
    if (hiddenStart === 2) text += ', ' + likes[1];
    const hidden = likes.length - hiddenStart;
    if (hidden > 0) text += ' +' + hidden;
    return text;
}

function formatExtraLevelVoteLine(levelId) {
    const row = levelVoteSummary && levelVoteSummary.levels
        ? levelVoteSummary.levels.find(item => item.levelId === levelId)
        : null;
    const up = row ? row.up : 0;
    const down = row ? row.down : 0;
    return '▲ ' + up + '  ' + formatLikeNames(row && row.likes) + '   ▼ ' + down;
}

function extraLevelVoteChoice(levelId, pilotName) {
    const row = levelVoteSummary && levelVoteSummary.levels
        ? levelVoteSummary.levels.find(item => item.levelId === levelId)
        : null;
    if (!row) return null;
    const key = sanitizePlayerName(pilotName || '').toLowerCase();
    if (row.likes.some(name => name.toLowerCase() === key)) return 'up';
    if (row.dislikes.some(name => name.toLowerCase() === key)) return 'down';
    return null;
}

function loadLevelVotes() {
    return fetch(LEVEL_VOTES_API_URL, { cache: 'no-store' })
        .then(response => response.ok ? response.json() : null)
        .then(data => {
            if (data && Array.isArray(data.levels)) levelVoteSummary = data;
            return levelVoteSummary;
        })
        .catch(() => levelVoteSummary);
}

function submitLevelVote(levelId, vote) {
    const name = sanitizePlayerName(getSavedPlayerName() || 'Pilot');
    return fetch(LEVEL_VOTES_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ levelId, name, vote })
    }).then(response => {
        if (!response.ok) throw new Error('vote failed');
        return response.json();
    }).then(data => {
        if (data && Array.isArray(data.levels)) levelVoteSummary = { levels: data.levels };
        return data;
    });
}

function showBonusTestingGrounds(scene) {
    if (openingBonusNodes || !openingActive) return;
    commitOpeningPilotName();
    if (openingOverlay && openingOverlay.pilotName) openingOverlay.pilotName.setVisible(false);
    const nodes = [];
    openingBonusNodes = nodes;
    nodes.push(scene.add.rectangle(400, 300, 800, 600, 0x030713, 1)
        .setDepth(90).setScrollFactor(0).setInteractive());
    const text = (y, label, size = '18px', x = 400) => {
        const node = scene.add.text(x, y, label, {
            fontFamily: 'monospace', resolution: 2, fontSize: size, fill: '#c7ddff', align: 'center'
        }).setOrigin(0.5).setDepth(91).setScrollFactor(0);
        nodes.push(node);
        return node;
    };
    text(100, 'BONUS TESTING GROUNDS', '28px');
    text(150, 'Experimental stages • Outside the main campaign\nPractice runs do not enter the leaderboard.', '14px');
    const bonuses = getEffectiveLevelDefs().filter(level => level.bonus);
    const columns = bonuses.length > 8;
    const step = columns ? 42 : (bonuses.length > 4 ? 48 : 60);
    const pilotName = getSavedPlayerName() || 'Pilot';
    const voteButtons = [];
    const paintVoteButton = (node, level) => {
        if (!isExtraBonusLevel(level.id)) return;
        const choice = extraLevelVoteChoice(level.id, pilotName);
        node.setText('LEVEL ' + level.id + ': ' + level.name + '\n' + formatExtraLevelVoteLine(level.id));
        node.setBackgroundColor(choice === 'up' ? '#145c32' : (choice === 'down' ? '#5c2430' : '#12445c'));
    };
    const bindBonus = (node, level) => node
        .setPadding(columns ? 10 : 18, columns ? (isExtraBonusLevel(level.id) ? 4 : 8) : 12)
        .setBackgroundColor('#12445c')
        .setInteractive({ useHandCursor: true }).setName('bonus-level-' + level.id)
        .on('pointerdown', () => {
            bonusTestingLevel = level.id;
            hideOpeningOverlay();
            openingShownThisSession = true;
            scene.scene.restart();
        });
    bonuses.forEach((level, index) => {
        const label = isExtraBonusLevel(level.id)
            ? 'LEVEL ' + level.id + ': ' + level.name + '\n' + formatExtraLevelVoteLine(level.id)
            : 'LEVEL ' + level.id + ': ' + level.name;
        let node;
        if (!columns) {
            node = text(196 + index * step, label, bonuses.length > 4 ? '16px' : '18px');
        } else {
            const column = index < 7 ? 0 : 1;
            const row = column === 0 ? index : index - 7;
            node = text(188 + row * step, label, isExtraBonusLevel(level.id) ? '13px' : '14px', column === 0 ? 220 : 580);
        }
        bindBonus(node, level);
        if (isExtraBonusLevel(level.id)) voteButtons.push({ node, level });
        paintVoteButton(node, level);
    });
    loadLevelVotes().then(() => {
        if (openingBonusNodes !== nodes) return;
        voteButtons.forEach(button => {
            if (button.node.active) paintVoteButton(button.node, button.level);
        });
    });
    text(columns ? 500 : 196 + bonuses.length * step + 18, 'BACK TO MAIN SCREEN').setPadding(18, 12)
        .setInteractive({ useHandCursor: true }).on('pointerdown', () => {
            nodes.forEach(node => node.destroy());
            openingBonusNodes = null;
            if (openingOverlay && openingOverlay.pilotName) openingOverlay.pilotName.setVisible(true);
        });
}

function formatOpeningLeaderboardNote() {
    if (coopEnabled) {
        return 'Two-player runs stay off the board. A ranked clear uses the title-screen name.';
    }
    return 'Set your name on the title screen. A ranked clear posts automatically.';
}

function showOpeningLeaderboard(scene, initialScope) {
    if (!scene || !scene.add || !openingActive) return;
    const touchLayout = shouldShowTouchControls();
    hideOpeningLeaderboard();
    if (openingOverlay && openingOverlay.pilotName) openingOverlay.pilotName.setVisible(false);
    const nodes = [];
    const dim = scene.add.rectangle(400, 300, 800, 600, 0x030713, 0.94)
        .setDepth(90).setScrollFactor(0).setInteractive();
    const panel = scene.add.rectangle(400, 318, 700, 520, 0x050814, 0.98)
        .setStrokeStyle(2, 0x8aa4ff, 0.75).setDepth(91).setScrollFactor(0);
    const heading = scene.add.text(400, 78, 'FASTEST', {
        fontFamily: 'monospace', resolution: 2, fontStyle: 'bold', fontSize: '28px', fill: '#eafcff',
        stroke: '#050816', strokeThickness: 6, letterSpacing: 3
    }).setOrigin(0.5).setDepth(92).setScrollFactor(0);
    const subtitle = scene.add.text(400, 114, '', {
        fontFamily: 'monospace', resolution: 2, fontSize: '15px', fill: '#8aa4ff'
    }).setOrigin(0.5).setDepth(92).setScrollFactor(0);
    const sourceText = scene.add.text(718, 82, '', {
        fontFamily: 'monospace', resolution: 2, fontSize: '12px', fill: '#66f6ff'
    }).setOrigin(1, 0.5).setDepth(92).setScrollFactor(0);
    nodes.push(dim, panel, heading, subtitle, sourceText);

    const modeLabels = { easy: 'SPACE CADET', normal: 'HOTSHOT', hard: 'SUPERNOVA' };
    const modeButtons = [];
    DIFFICULTY_MODES.forEach((mode, index) => {
        const x = 230 + index * 170;
        const bg = scene.add.rectangle(x, 156, 156, 34, 0x0b1930, 0.98)
            .setDepth(92).setScrollFactor(0).setInteractive({ useHandCursor: true });
        const label = scene.add.text(x, 156, modeLabels[mode], {
            fontFamily: 'monospace', resolution: 2, fontSize: touchLayout ? '15px' : '13px', fill: '#8aa0c8',
            stroke: '#050816', strokeThickness: 3
        }).setOrigin(0.5).setDepth(93).setScrollFactor(0).setInteractive({ useHandCursor: true });
        const choose = () => {
            if (!openingLeaderboardOverlay) return;
            setDifficultyMode(mode);
            refreshOpeningDifficulty();
            refreshOpeningLeaderboard();
        };
        bg.on('pointerdown', choose);
        label.on('pointerdown', choose);
        modeButtons.push({ mode, bg, label });
        nodes.push(bg, label);
    });

    const tabScopes = getLeaderboardScopes();
    const tabLeft = 200;
    const tabRight = 600;
    const tabsPerRow = Math.ceil(tabScopes.length / 2);
    const tabs = tabScopes.map((scope, index) => {
        const tabRow = Math.floor(index / tabsPerRow);
        const tabCol = index % tabsPerRow;
        const t = tabsPerRow <= 1 ? 0.5 : tabCol / (tabsPerRow - 1);
        const text = scene.add.text(tabLeft + t * (tabRight - tabLeft), 188 + tabRow * 22, scope === 'campaign' ? 'CAMP' : 'L' + scope.slice('level-'.length), {
            fontFamily: 'monospace', resolution: 2, fontSize: touchLayout ? '17px' : '15px', fill: '#8aa0c8'
        }).setOrigin(0.5).setDepth(92).setScrollFactor(0).setInteractive({ useHandCursor: true });
        text.on('pointerdown', () => {
            if (!openingLeaderboardOverlay) return;
            openingLeaderboardOverlay.scope = scope;
            refreshOpeningLeaderboard();
        });
        nodes.push(text);
        return { scope, text };
    });

    const championText = scene.add.text(400, 224, '', {
        fontFamily: 'monospace', resolution: 2, fontStyle: 'bold', fontSize: '28px', fill: '#ffe66d',
        align: 'center', wordWrap: { width: 620 }
    }).setOrigin(0.5, 0).setDepth(92).setScrollFactor(0).setLineSpacing(2);
    const killsText = scene.add.text(400, 292, '', {
        fontFamily: 'monospace', resolution: 2, fontSize: '14px', fill: '#8aa4ff', align: 'center'
    }).setOrigin(0.5, 0).setDepth(92).setScrollFactor(0);
    const listText = scene.add.text(168, 320, '', {
        fontFamily: 'monospace', resolution: 2, fontSize: touchLayout ? '20px' : '13px', fill: '#c7ddff', align: 'left'
    }).setOrigin(0, 0).setDepth(92).setScrollFactor(0).setLineSpacing(1);
    if (touchLayout) listText.setX(245);
    const noteText = scene.add.text(400, 498, formatOpeningLeaderboardNote(), {
        fontFamily: 'monospace', resolution: 2, fontSize: touchLayout ? '18px' : '13px', fill: '#aebfe0', align: 'center',
        wordWrap: { width: 640 }
    }).setOrigin(0.5).setDepth(92).setScrollFactor(0);
    const backBg = scene.add.rectangle(400, 546, 220, 40, 0x123c4b, 1)
        .setStrokeStyle(2, 0x66f6ff, 0.9).setDepth(92).setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
    const backText = scene.add.text(400, 546, 'BACK', {
        fontFamily: 'monospace', resolution: 2, fontSize: '16px', fill: '#66f6ff',
        stroke: '#050816', strokeThickness: 3
    }).setOrigin(0.5).setDepth(93).setScrollFactor(0).setInteractive({ useHandCursor: true });
    const close = () => hideOpeningLeaderboard();
    backBg.on('pointerdown', close);
    backText.on('pointerdown', close);
    nodes.push(championText, killsText, listText, noteText, backBg, backText);

    const requestedScope = initialScope ? leaderboardScopeBase(initialScope) : '';
    const knownScopes = getLeaderboardScopes();
    openingLeaderboardOverlay = {
        scene,
        nodes,
        scope: knownScopes.indexOf(requestedScope) >= 0 ? requestedScope : (knownScopes[0] || 'level-1'),
        subtitle,
        sourceText,
        modeButtons,
        tabs,
        championText,
        killsText,
        listText,
        noteText,
        touchLayout,
        request: 0
    };
    refreshOpeningLeaderboard();
}

function refreshOpeningLeaderboard() {
    const view = openingLeaderboardOverlay;
    if (!view || !view.listText || !view.listText.active) return;
    const difficulty = getDifficultyMode();
    const selected = view.modeButtons.find(button => button.mode === difficulty);
    view.modeButtons.forEach(button => {
        const active = button === selected;
        button.bg.setFillStyle(active ? 0x173f5c : 0x0b1930, 0.98);
        button.bg.setStrokeStyle(active ? 2 : 1, active ? 0x66f6ff : 0x405878, active ? 1 : 0.65);
        button.label.setFill(active ? '#ffffff' : '#8aa0c8');
    });
    const board = makeLeaderboardScope(view.scope, difficulty);
    view.subtitle.setText(formatLeaderboardTitle(board, difficulty));
    view.tabs.forEach(tab => {
        tab.text.setFill(tab.scope === view.scope ? '#ffe66d' : '#8aa0c8');
    });
    view.noteText.setText(view.touchLayout
        ? 'Top six shown. Ranked clears post automatically.'
        : formatOpeningLeaderboardNote());
    const request = ++view.request;
    loadLeaderboardFromServer(board).then(result => {
        if (openingLeaderboardOverlay !== view || view.request !== request) return;
        if (!view.championText || !view.championText.active) return;
        placeOpeningLeaderboard(view, result.entries || [], board);
        view.sourceText.setText(result.online ? 'ONLINE' : 'OFFLINE');
    });
}

function placeOpeningLeaderboard(view, entries, scope) {
    if (!view.championText || !view.championText.active) return;
    if (!entries.length) {
        view.championText.setStyle({
            fontFamily: 'monospace', fontSize: '16px', fontStyle: 'normal', fill: '#c7ddff', align: 'center'
        });
        if (view.championText.setWordWrapWidth) view.championText.setWordWrapWidth(620);
        view.championText.setText(formatUnclaimedMessage(scope));
        view.killsText.setText('');
        view.listText.setText('');
        return;
    }
    const top = entries[0];
    view.championText.setStyle({
        fontFamily: 'monospace', fontSize: '28px', fontStyle: 'bold', fill: '#ffe66d', align: 'center'
    });
    if (view.championText.setWordWrapWidth) view.championText.setWordWrapWidth(620);
    view.championText.setText(formatPosterTime(top.timeMs) + '\n' + String(top.name || '').toUpperCase());
    view.killsText.setText(top.kills + ' kills' + (top.continues ? ' · ' + formatContinueLabel(top) : ''));
    view.killsText.setY(view.championText.y + view.championText.height + 2);
    view.listText.setText((view.touchLayout
        ? formatCompactRivalLines(entries.slice(1, 6))
        : formatRivalLines(entries.slice(1))).join('\n'));
    view.listText.setY(view.killsText.y + view.killsText.height + 10);
}

function hasSeenTutorial() {
    try { return window.localStorage.getItem(TUTORIAL_SEEN_KEY) === '1'; }
    catch (error) { return false; }
}

function maybeShowFirstRunTutorial(scene) {
    if (isPlaytestBotSession() || hasSeenTutorial()) return;
    try { window.localStorage.setItem(TUTORIAL_SEEN_KEY, '1'); } catch (error) {}
    const touch = shouldShowTouchControls();
    const tutorialY = touch ? 180 : 500;
    const copy = touch
        ? 'DRAG TO STEER\nHOLD FIRE / BOOST  ·  AUTO-FIRE IS OPTIONAL'
        : formatGameplayControlsHint().replace('  ·  ', '\n');
    const panel = scene.add.rectangle(400, tutorialY, 560, 72, 0x071220, 0.9)
        .setStrokeStyle(1, 0x66f6ff, 0.7).setDepth(45).setScrollFactor(0).setAlpha(0);
    const label = scene.add.text(400, tutorialY, copy, {
        fontFamily: 'monospace', resolution: 2, fontSize: '15px', fill: '#e8f0ff', align: 'center',
        lineSpacing: 7, stroke: '#050816', strokeThickness: 3, wordWrap: { width: 530 }
    }).setOrigin(0.5).setDepth(46).setScrollFactor(0).setAlpha(0);
    panel.setSize(560, label.height + 24);
    const tween = scene.tweens.add({ targets: [panel, label], alpha: 1, duration: 250, hold: 3200, yoyo: true,
        onComplete: () => hideFirstRunTutorial() });
    tutorialOverlay = { nodes: [panel, label], tween };
}

function hideFirstRunTutorial() {
    if (!tutorialOverlay) return;
    if (tutorialOverlay.tween && tutorialOverlay.tween.stop) tutorialOverlay.tween.stop();
    (tutorialOverlay.nodes || []).forEach(node => {
        if (node && node.destroy) node.destroy();
    });
    tutorialOverlay = null;
}

function togglePause(scene) {
    setPaused(scene || getActiveScene(), !gamePaused);
}

// Sprite sheets advance in preUpdate, which keeps running while scene.update
// is frozen. Pause and resume them with the rest of the sim.
function setSpriteAnimsPaused(scene, paused) {
    const list = scene && scene.children && scene.children.list;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
        const node = list[i];
        if (!node || node.type !== 'Sprite' || !node.anims) continue;
        if (paused) {
            if (node.anims.isPlaying) node.anims.pause();
        } else if (node.active && node.anims.isPaused) {
            node.anims.resume();
        }
    }
}

function setPaused(scene, paused, options = {}) {
    if (!scene) return;
    const wantPaused = Boolean(paused);
    if (wantPaused === gamePaused) return;
    if (wantPaused && !canPause()) return;

    if (wantPaused) {
        gamePaused = true;
        if (musicDirector) musicDirector.setPaused(true);
        pauseRestartArmed = false;
        pauseClosedPhysics = Boolean(scene.physics && scene.physics.world && scene.physics.world.isPaused);
        if (player && player.body) player.setVelocity(0, 0);
        clearBoostInput();
        if (sfx && sfx.setEngine) sfx.setEngine(0);
        if (!pauseClosedPhysics && scene.physics) scene.physics.pause();
        if (scene.tweens && scene.tweens.pauseAll) scene.tweens.pauseAll();
        if (scene.time) scene.time.paused = true;
        if (touchControls && touchControls.container) touchControls.container.setVisible(false);
        setSpriteAnimsPaused(scene, true);
        showPauseOverlay(scene);
        return;
    }

    gamePaused = false;
    if (musicDirector) musicDirector.setPaused(false);
    pauseRestartArmed = false;
    setSpriteAnimsPaused(scene, false);
    hidePauseOverlay();
    if (scene.time) scene.time.paused = false;
    if (scene.tweens && scene.tweens.resumeAll) scene.tweens.resumeAll();
    if (!options.skipResumePhysics && !pauseClosedPhysics &&
        !levelEnded && !awaitingNextLevel && !victoryPending && scene.physics) {
        scene.physics.resume();
    }
    pauseClosedPhysics = false;
    if (touchControls && touchControls.container && !levelEnded && !awaitingNextLevel) {
        touchControls.container.setVisible(true);
    }
    updatePauseHud();
}

function showPauseOverlay(scene) {
    hidePauseOverlay();
    if (!scene || !scene.add) return;

    const nodes = [];
    const dim = scene.add.rectangle(400, 300, 800, 600, 0x050814, 0.82);
    dim.setDepth(50).setScrollFactor(0);
    dim.setInteractive();
    nodes.push(dim);

    const title = scene.add.text(400, 92, 'PAUSED', {
        fontFamily: 'monospace', resolution: 2,
        fontSize: '36px',
        fill: '#e8f0ff',
        stroke: '#050816',
        strokeThickness: 6
    }).setOrigin(0.5).setDepth(51).setScrollFactor(0);
    nodes.push(title);

    const difficultyBtn = addPauseMenuButton(scene, 160, formatPauseDifficultyLabel(), difficultyModeFill(), () => {
        pauseRestartArmed = false;
        cycleDifficultyMode(1);
    });
    difficultyBtn.label.setFontSize(14).setLineSpacing(3);
    nodes.push(difficultyBtn.bg, difficultyBtn.label);

    const muteBtn = addPauseMenuButton(scene, 226, audioMuted ? 'SOUND OFF' : 'SOUND ON', audioMuted ? '#ffb0a4' : '#e8f0ff', () => {
        pauseRestartArmed = false;
        toggleMute();
        refreshPauseOverlay();
    });
    nodes.push(muteBtn.bg, muteBtn.label);

    const resumeBtn = addPauseMenuButton(scene, 292, 'RESUME', '#66f6ff', () => {
        setPaused(scene, false);
    });
    nodes.push(resumeBtn.bg, resumeBtn.label);

    const restartBtn = addPauseMenuButton(scene, 358, 'RESTART', '#ffcc55', () => {
        confirmPauseRestart(scene);
    });
    nodes.push(restartBtn.bg, restartBtn.label);

    const hint = scene.add.text(400, 440, shouldShowTouchControls()
        ? 'Each flight mode has its own leaderboard'
        : ((readRawGamepads().some(Boolean) ? 'START' : 'ESC / P') + ' resume  ·  D difficulty  ·  R restart'), {
        fontFamily: 'monospace', resolution: 2,
        fontSize: '14px',
        fill: '#8aa0c8',
        stroke: '#050816',
        strokeThickness: 4,
        align: 'center'
    }).setOrigin(0.5).setDepth(51).setScrollFactor(0);
    nodes.push(hint);

    pauseOverlay = {
        nodes: nodes,
        difficultyLabel: difficultyBtn.label,
        muteLabel: muteBtn.label,
        restartLabel: restartBtn.label
    };
}

function addPauseMenuButton(scene, y, label, fill, onClick) {
    const bg = scene.add.rectangle(400, y, 520, 56, 0x102038, 0.92);
    bg.setStrokeStyle(2, 0x8aa4ff, 0.7);
    bg.setDepth(51).setScrollFactor(0);
    bg.setInteractive({ useHandCursor: true });
    const text = scene.add.text(400, y, label, {
        fontFamily: 'monospace', resolution: 2,
        fontSize: '15px',
        fill: fill,
        stroke: '#050816',
        strokeThickness: 4,
        align: 'center'
    }).setOrigin(0.5).setDepth(52).setScrollFactor(0);
    const handle = () => onClick();
    bg.on('pointerdown', handle);
    text.setInteractive({ useHandCursor: true });
    text.on('pointerdown', handle);
    return { bg: bg, label: text };
}

function refreshPauseOverlay() {
    if (!pauseOverlay) return;
    if (pauseOverlay.difficultyLabel && pauseOverlay.difficultyLabel.active) {
        pauseOverlay.difficultyLabel.setText(formatPauseDifficultyLabel());
        pauseOverlay.difficultyLabel.setFill(difficultyModeFill());
    }
    if (pauseOverlay.muteLabel && pauseOverlay.muteLabel.active) {
        pauseOverlay.muteLabel.setText(audioMuted ? 'SOUND OFF' : 'SOUND ON');
        pauseOverlay.muteLabel.setFill(audioMuted ? '#ffb0a4' : '#e8f0ff');
    }
    if (pauseOverlay.restartLabel && pauseOverlay.restartLabel.active) {
        pauseOverlay.restartLabel.setText(pauseRestartArmed ? 'CONFIRM RESTART' : 'RESTART');
        pauseOverlay.restartLabel.setFill(pauseRestartArmed ? '#ff8877' : '#ffcc55');
    }
}

function hidePauseOverlay() {
    if (!pauseOverlay) return;
    const nodes = pauseOverlay.nodes || [];
    nodes.forEach(node => {
        if (node && node.destroy) node.destroy();
    });
    pauseOverlay = null;
}

function confirmPauseRestart(scene) {
    const active = scene || getActiveScene();
    if (!active) return;
    if (!pauseRestartArmed) {
        pauseRestartArmed = true;
        refreshPauseOverlay();
        return;
    }
    setPaused(active, false, { skipResumePhysics: true });
    active.scene.restart();
}

function handleKeyboardUp(event) {
    if (isEditableInputTarget(event.target)) return;
    const handledMovement = trackMovementInput(event, false);
    const handledBoost = trackBoostInput(event, false);
    const handledFire = trackFireInput(event, false);

    if (handledMovement || handledBoost || handledFire) {
        event.preventDefault();
    }
}

function trackFireInput(event, isDown) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();
    const legacyKeyCode = Number(event.keyCode || event.which);
    const isFireInput = FIRE_INPUT_CODES.has(code) ||
        FIRE_INPUT_KEYS.has(key) ||
        legacyKeyCode === 32;

    if (!isFireInput) return false;

    fireHeld = isDown;
    return true;
}

function trackBoostInput(event, isDown) {
    const inputId = getBoostInputId(event);
    if (!inputId) return false;

    if (inputId === 'ShiftRight' && coopEnabled) {
        if (isDown) heldBoostInputs.add(inputId);
        else heldBoostInputs.delete(inputId);
        return true;
    }

    if (isDown) {
        heldBoostInputs.add(inputId);
    } else {
        heldBoostInputs.delete(inputId);
    }

    boostHeld = heldBoostInputs.size > 0;
    return true;
}

function getBoostInputId(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();

    if (BOOST_INPUT_CODES.has(code)) return code;
    if (BOOST_INPUT_KEYS.has(key)) return key;
    return null;
}

function clearBoostInput() {
    heldBoostInputs.clear();
    boostHeld = false;
    fireHeld = false;
    heldMoveInputs.clear();
    heldP1MoveInputs.clear();
    heldP2MoveInputs.clear();
    clearTouchActionState();
}

function clearInputWhenHidden() {
    if (document.hidden) clearBoostInput();
}

function isBoostHeld() {
    if (botInput && botInput.boost != null) return Boolean(botInput.boost);
    return touchBoostHeld ||
        boostHeld ||
        (!coopEnabled && boostKey && boostKey.isDown) ||
        (boostAltKey && boostAltKey.isDown) ||
        (boostZKey && boostZKey.isDown) ||
        isGamepadBoostHeld(1);
}

function isFireHeld() {
    if (gamePaused || continuePending) return false;
    if (botInput && botInput.fire != null) return Boolean(botInput.fire);
    // Touch devices auto-fire so one thumb can stay on the stick (A11 / Fire).
    if (mobileAutoFire && !levelEnded && !victoryPending) return true;
    return touchFireHeld || fireHeld || (spaceKey && spaceKey.isDown) || isGamepadFireHeld(1);
}

/**
 * True for phones, tablets, Kindle Fire / Silk, and coarse-pointer devices.
 * Used for touch UI, auto-fire, and default low FX.
 */
function isMobileOrTabletDevice() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const ua = String(navigator.userAgent || '');
    // Amazon Fire tablets (Silk) + generic Android/iOS tablets/phones.
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|KF[A-Z0-9]{2,}|Fire\s?OS/i.test(ua)) {
        return true;
    }
    try {
        if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
        if (window.matchMedia && window.matchMedia('(hover: none)').matches &&
            window.matchMedia('(max-width: 1024px)').matches) {
            return true;
        }
    } catch (err) {
        // ignore
    }
    const touchPoints = Number(navigator.maxTouchPoints) || 0;
    if (touchPoints > 0 && Math.min(window.innerWidth || 0, window.innerHeight || 0) <= 1100) {
        return true;
    }
    return ('ontouchstart' in window) && touchPoints > 0;
}

/** Apply mobile/tablet defaults (idempotent; safe to call more than once). */
function applyMobileDeviceProfile() {
    const mobile = isMobileOrTabletDevice();
    if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.classList.toggle('touch-device', mobile);
    }
    mobilePerfMode = mobile;
    if (mobile) {
        if (!mobileAutoFireInitialized) {
            mobileAutoFire = true;
            mobileAutoFireInitialized = true;
        }
        // Prefer low FX until FPS proves we can step up.
        if (fxQualityTier !== 'low') fxQualityTier = 'low';
    }
}

function isPortraitViewport() {
    if (typeof window === 'undefined') return false;
    const w = window.innerWidth || 0;
    const h = window.innerHeight || 0;
    return h > w * 1.08;
}

function shouldShowTouchControls() {
    return isMobileOrTabletDevice();
}

/** Game-space layout; enlarged hit targets for thumbs (Fire HD, A11, etc.). */
function getTouchLayout() {
    const mobile = isMobileOrTabletDevice();
    if (!mobile) {
        return {
            stick: Object.assign({}, TOUCH_JOYSTICK),
            fire: Object.assign({}, TOUCH_FIRE_BTN),
            boost: Object.assign({}, TOUCH_BOOST_BTN),
            autoFireLabel: false
        };
    }
    // Larger pads sit in the lower corners of the 800×600 playfield.
    return {
        stick: {
            x: 120,
            y: 505,
            radius: 82,
            knobRadius: 36,
            deadzone: 18
        },
        fire: { x: 700, y: 505, radius: 70 },
        boost: { x: 560, y: 505, radius: 58 },
        autoFireLabel: true
    };
}

function maybeShowOrientationHint(scene) {
    if (!scene || !isMobileOrTabletDevice()) return;
    if (typeof openingActive !== 'undefined' && openingActive) return;
    const now = scene.time ? scene.time.now : Date.now();
    if (isPortraitViewport()) {
        if (orientationHintText && orientationHintText.active) return;
        if (now - orientationHintShownAt < 4000) return;
        orientationHintShownAt = now;
        orientationHintText = showFloatingText(
            scene,
            400,
            300,
            'PORTRAIT DOCK READY\nROTATE FOR A LARGER COMBAT VIEW',
            '#ffcc55',
            { screenSpace: true }
        );
    }
}

function combineAxes(ax, ay, bx, by) {
    const x = Phaser.Math.Clamp((Number(ax) || 0) + (Number(bx) || 0), -1, 1);
    const y = Phaser.Math.Clamp((Number(ay) || 0) + (Number(by) || 0), -1, 1);
    const length = Math.sqrt(x * x + y * y);
    if (length < 0.04) return { x: 0, y: 0 };
    if (length > 1) return { x: x / length, y: y / length };
    return { x: x, y: y };
}

function applyStickDeadzone(x, y, dead) {
    const mag = Math.sqrt(x * x + y * y);
    if (mag < dead) return { x: 0, y: 0 };
    const scaled = Math.min(1, (mag - dead) / (1 - dead));
    const k = scaled / mag;
    return { x: x * k, y: y * k };
}

function padButtonValue(pad, button) {
    if (!pad || !pad.buttons) return 0;
    const value = pad.buttons[button];
    return Number.isFinite(value) ? value : 0;
}

function padButtonHeld(pad, button) {
    return padButtonValue(pad, button) >= GAMEPAD_TRIGGER_THRESHOLD;
}

function snapshotPad(raw, index) {
    const srcButtons = raw && raw.buttons ? raw.buttons : [];
    const count = Math.max(srcButtons.length, 17);
    const buttons = [];
    for (let i = 0; i < count; i++) {
        const button = srcButtons[i];
        if (typeof button === 'number') buttons.push(Phaser.Math.Clamp(button, 0, 1));
        else if (button && Number.isFinite(button.value)) buttons.push(Phaser.Math.Clamp(button.value, 0, 1));
        else buttons.push(button && button.pressed ? 1 : 0);
    }
    const axes = raw && raw.axes ? raw.axes : [];
    return {
        index: Number.isFinite(raw && raw.index) ? raw.index : index,
        id: (raw && raw.id) || 'Gamepad',
        axesX: Number.isFinite(axes[0]) ? Phaser.Math.Clamp(axes[0], -1, 1) : 0,
        axesY: Number.isFinite(axes[1]) ? Phaser.Math.Clamp(axes[1], -1, 1) : 0,
        buttons: buttons
    };
}

function readRawGamepads() {
    const byIndex = [];
    try {
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
            const native = navigator.getGamepads() || [];
            for (let i = 0; i < native.length; i++) {
                const pad = native[i];
                if (pad && pad.connected !== false) byIndex[i] = pad;
            }
        }
    } catch (error) {
        // Some browsers throw if getGamepads is called without a gesture.
    }
    for (let i = 0; i < injectedGamepads.length; i++) {
        if (injectedGamepads[i] && injectedGamepads[i].connected !== false) {
            // Namespaced past native pads so injected bot pads never collide.
            byIndex[1000 + i] = injectedGamepads[i];
        }
    }
    return byIndex;
}

function pollGamepads() {
    const raw = readRawGamepads();
    const snaps = [];
    const justPressed = Object.create(null);
    const stickLeftJust = Object.create(null);
    const stickRightJust = Object.create(null);
    const seen = Object.create(null);

    for (const key of Object.keys(raw)) {
        const i = Number(key);
        if (!raw[i]) continue;
        const pad = snapshotPad(raw[i], i);
        snaps.push(pad);
        seen[pad.index] = true;
        const prevButtons = gamepadPrevButtons[pad.index];
        const pressed = new Set();
        if (!prevButtons) {
            gamepadPrevButtons[pad.index] = pad.buttons.slice();
            gamepadPrevStickX[pad.index] = pad.axesX;
        } else {
            for (let b = 0; b < pad.buttons.length; b++) {
                if (pad.buttons[b] >= GAMEPAD_TRIGGER_THRESHOLD &&
                    (prevButtons[b] || 0) < GAMEPAD_TRIGGER_THRESHOLD) {
                    pressed.add(b);
                }
            }
            gamepadPrevButtons[pad.index] = pad.buttons.slice();
            const prevStick = Number(gamepadPrevStickX[pad.index]) || 0;
            stickLeftJust[pad.index] = pad.axesX <= -GAMEPAD_STICK_MENU_THRESHOLD &&
                prevStick > -GAMEPAD_STICK_MENU_THRESHOLD;
            stickRightJust[pad.index] = pad.axesX >= GAMEPAD_STICK_MENU_THRESHOLD &&
                prevStick < GAMEPAD_STICK_MENU_THRESHOLD;
            gamepadPrevStickX[pad.index] = pad.axesX;
        }
        justPressed[pad.index] = pressed;
    }

    Object.keys(gamepadPrevButtons).forEach(key => {
        if (!seen[key]) {
            delete gamepadPrevButtons[key];
            delete gamepadPrevStickX[key];
        }
    });

    gamepadLive = snaps;
    gamepadJustPressed = justPressed;
    gamepadStickLeftJust = stickLeftJust;
    gamepadStickRightJust = stickRightJust;
    return snaps;
}

function connectedGamepadSnaps() {
    return gamepadLive.slice().sort((a, b) => a.index - b.index);
}

function padForPilot(pilot) {
    const pads = connectedGamepadSnaps();
    if (!pads.length) return null;
    if (coopEnabled) return pads[pilot === 2 ? 1 : 0] || null;
    return pads[0];
}

function getPadMoveAxes(pad) {
    if (!pad) return { x: 0, y: 0 };
    const stick = applyStickDeadzone(pad.axesX, pad.axesY, GAMEPAD_DEADZONE);
    const dx = (padButtonHeld(pad, GAMEPAD_BTN.RIGHT) ? 1 : 0) -
        (padButtonHeld(pad, GAMEPAD_BTN.LEFT) ? 1 : 0);
    const dy = (padButtonHeld(pad, GAMEPAD_BTN.DOWN) ? 1 : 0) -
        (padButtonHeld(pad, GAMEPAD_BTN.UP) ? 1 : 0);
    return combineAxes(stick.x, stick.y, dx, dy);
}

function getGamepadPilotAxes(pilot) {
    return getPadMoveAxes(padForPilot(pilot));
}

function isGamepadFireHeld(pilot) {
    const pad = padForPilot(pilot);
    if (!pad) return false;
    return GAMEPAD_FIRE_BUTTONS.some(button => padButtonHeld(pad, button));
}

function isGamepadBoostHeld(pilot) {
    const pad = padForPilot(pilot);
    if (!pad) return false;
    return GAMEPAD_BOOST_BUTTONS.some(button => padButtonHeld(pad, button));
}

function pilotGamepadJustPressed(pilot, button) {
    const pad = padForPilot(pilot);
    if (!pad || !gamepadJustPressed[pad.index]) return false;
    return gamepadJustPressed[pad.index].has(button);
}

function anyGamepadJustPressed(button) {
    const keys = Object.keys(gamepadJustPressed);
    for (let i = 0; i < keys.length; i++) {
        const set = gamepadJustPressed[keys[i]];
        if (set && set.has(button)) return true;
    }
    return false;
}

function gamepadConfirmJustPressed() {
    return anyGamepadJustPressed(GAMEPAD_BTN.A) ||
        anyGamepadJustPressed(GAMEPAD_BTN.START) ||
        anyGamepadJustPressed(GAMEPAD_BTN.RT);
}

function gamepadLeftJustPressed() {
    if (anyGamepadJustPressed(GAMEPAD_BTN.LEFT) || anyGamepadJustPressed(GAMEPAD_BTN.LB)) return true;
    return Object.keys(gamepadStickLeftJust).some(key => gamepadStickLeftJust[key]);
}

function gamepadRightJustPressed() {
    if (anyGamepadJustPressed(GAMEPAD_BTN.RIGHT) || anyGamepadJustPressed(GAMEPAD_BTN.RB)) return true;
    return Object.keys(gamepadStickRightJust).some(key => gamepadStickRightJust[key]);
}

function nativeConnectedGamepadCount() {
    try {
        const list = (typeof navigator !== 'undefined' && navigator.getGamepads)
            ? navigator.getGamepads()
            : [];
        let count = 0;
        for (let i = 0; i < list.length; i++) {
            if (list[i] && list[i].connected !== false) count += 1;
        }
        return count;
    } catch (error) {
        return 0;
    }
}

function handleGamepadConnected() {
    if (musicDirector) musicDirector.unlock();
    if (sfx && sfx.unlock) sfx.unlock();
    pollGamepads();
    if (isPlaytestBotSession()) return;
    const scene = getActiveScene();
    if (!scene || !scene.add) return;
    const count = nativeConnectedGamepadCount();
    showFloatingText(
        scene,
        400,
        90,
        count >= 2 ? 'P2 CONTROLLER READY' : 'CONTROLLER READY',
        '#66f6ff',
        { screenSpace: true }
    );
}

function handleGamepadDisconnected() {
    pollGamepads();
}

function rumblePilot(pilot, durationMs, strong, weak) {
    if (isPlaytestBotSession()) return;
    const snap = padForPilot(pilot);
    if (!snap) return;
    let pad = null;
    try {
        const list = (typeof navigator !== 'undefined' && navigator.getGamepads)
            ? navigator.getGamepads()
            : [];
        pad = list && list[snap.index];
    } catch (error) {
        return;
    }
    const actuator = pad && pad.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    try {
        const play = actuator.playEffect('dual-rumble', {
            duration: Math.max(40, durationMs || 160),
            startDelay: 0,
            strongMagnitude: Phaser.Math.Clamp(strong || 0.4, 0, 1),
            weakMagnitude: Phaser.Math.Clamp(weak || 0.25, 0, 1)
        });
        if (play && typeof play.catch === 'function') play.catch(() => {});
    } catch (error) {
        // Ignore pads that advertise rumble but reject the effect.
    }
}

function emptyGamepadButton(value) {
    const v = Phaser.Math.Clamp(Number(value) || 0, 0, 1);
    return { pressed: v >= GAMEPAD_TRIGGER_THRESHOLD, touched: v > 0, value: v };
}

function setInjectedGamepad(index, state) {
    const i = Math.max(0, Math.min(3, Math.floor(Number(index) || 0)));
    if (!state || state.connected === false) {
        injectedGamepads[i] = null;
        delete gamepadPrevButtons[i];
        delete gamepadPrevStickX[i];
        pollGamepads();
        return getGamepadDebugState();
    }
    const prev = injectedGamepads[i] || {
        id: 'NovaWing Test Pad',
        index: i,
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => emptyGamepadButton(0))
    };
    const axes = prev.axes.slice();
    if (Array.isArray(state.axes)) {
        for (let a = 0; a < 4 && a < state.axes.length; a++) {
            const value = Number(state.axes[a]);
            if (Number.isFinite(value)) axes[a] = Phaser.Math.Clamp(value, -1, 1);
        }
    }
    const buttons = prev.buttons.map(button => emptyGamepadButton(button && button.value));
    if (Array.isArray(state.buttons)) {
        state.buttons.forEach((value, button) => {
            if (button < buttons.length) {
                buttons[button] = emptyGamepadButton(value && typeof value === 'object' ? value.value : value);
            }
        });
    } else if (state.buttons && typeof state.buttons === 'object') {
        Object.keys(state.buttons).forEach(key => {
            const button = Number(key);
            if (!Number.isFinite(button) || button < 0 || button >= buttons.length) return;
            const value = state.buttons[key];
            buttons[button] = emptyGamepadButton(value && typeof value === 'object' ? value.value : value);
        });
    }
    injectedGamepads[i] = {
        id: state.id || prev.id,
        index: i,
        connected: true,
        mapping: 'standard',
        timestamp: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(),
        axes: axes,
        buttons: buttons
    };
    pollGamepads();
    handleGamepadUi();
    return getGamepadDebugState();
}

function clearInjectedGamepads() {
    injectedGamepads = [];
    gamepadPrevButtons = Object.create(null);
    gamepadPrevStickX = Object.create(null);
    pollGamepads();
}

function getGamepadDebugState() {
    return {
        count: gamepadLive.length,
        coop: Boolean(coopEnabled),
        pads: gamepadLive.map(pad => ({
            index: pad.index,
            id: pad.id,
            x: Number(pad.axesX.toFixed(3)),
            y: Number(pad.axesY.toFixed(3)),
            fire: GAMEPAD_FIRE_BUTTONS.some(button => padButtonHeld(pad, button)),
            boost: GAMEPAD_BOOST_BUTTONS.some(button => padButtonHeld(pad, button)),
            start: padButtonHeld(pad, GAMEPAD_BTN.START)
        }))
    };
}

function handleGamepadUi() {
    if (isPlaytestBotSession()) return;

    if (openingActive) {
        if (openingLeaderboardOverlay) {
            if (anyGamepadJustPressed(GAMEPAD_BTN.B) || anyGamepadJustPressed(GAMEPAD_BTN.SELECT)) {
                hideOpeningLeaderboard();
                return;
            }
            if (gamepadLeftJustPressed()) {
                cycleDifficultyMode(-1);
                refreshOpeningDifficulty();
                refreshOpeningLeaderboard();
                return;
            }
            if (gamepadRightJustPressed()) {
                cycleDifficultyMode(1);
                refreshOpeningDifficulty();
                refreshOpeningLeaderboard();
                return;
            }
            return;
        }
        if (gamepadConfirmJustPressed()) {
            launchOpeningGame();
            return;
        }
        if (gamepadLeftJustPressed()) {
            cycleDifficultyMode(-1);
            refreshOpeningDifficulty();
            return;
        }
        if (gamepadRightJustPressed()) {
            cycleDifficultyMode(1);
            refreshOpeningDifficulty();
            return;
        }
        if (anyGamepadJustPressed(GAMEPAD_BTN.Y) || anyGamepadJustPressed(GAMEPAD_BTN.SELECT)) {
            const scene = getActiveScene();
            if (!scene || !scene.scene) return;
            requestedCoopEnabled = !coopEnabled;
            openingShownThisSession = false;
            scene.scene.restart();
        }
        return;
    }

    if (continuePending) {
        if (anyGamepadJustPressed(GAMEPAD_BTN.B) || anyGamepadJustPressed(GAMEPAD_BTN.SELECT)) {
            declineArcadeContinue();
            return;
        }
        if (continueInputArmed && (gamepadConfirmJustPressed() || anyGamepadJustPressed(GAMEPAD_BTN.X))) {
            acceptArcadeContinue();
        }
        return;
    }

    if (resultsGamepadActions) {
        if (resultsGamepadActions.isNameFocused && resultsGamepadActions.isNameFocused()) return;
        if (anyGamepadJustPressed(GAMEPAD_BTN.X) || anyGamepadJustPressed(GAMEPAD_BTN.B)) {
            if (typeof resultsGamepadActions.restart === 'function') resultsGamepadActions.restart();
            return;
        }
        if (gamepadConfirmJustPressed()) {
            if (typeof resultsGamepadActions.goNext === 'function') resultsGamepadActions.goNext();
            else if (typeof resultsGamepadActions.restart === 'function') resultsGamepadActions.restart();
        }
        return;
    }

    if (gamePaused) {
        if (anyGamepadJustPressed(GAMEPAD_BTN.START) || anyGamepadJustPressed(GAMEPAD_BTN.A) ||
            anyGamepadJustPressed(GAMEPAD_BTN.B)) {
            togglePause();
            return;
        }
        if (anyGamepadJustPressed(GAMEPAD_BTN.SELECT) || anyGamepadJustPressed(GAMEPAD_BTN.Y)) {
            toggleMute();
            refreshPauseOverlay();
            return;
        }
        if (gamepadLeftJustPressed()) {
            cycleDifficultyMode(-1);
            return;
        }
        if (gamepadRightJustPressed()) {
            cycleDifficultyMode(1);
            return;
        }
        if (anyGamepadJustPressed(GAMEPAD_BTN.X)) {
            confirmPauseRestart();
        }
        return;
    }

    if (anyGamepadJustPressed(GAMEPAD_BTN.START)) {
        togglePause();
        return;
    }
    if (anyGamepadJustPressed(GAMEPAD_BTN.SELECT)) {
        toggleMute();
    }
    if (pilotGamepadJustPressed(1, GAMEPAD_BTN.Y)) cycleTopTierWeapon(null);
    if (coopEnabled && coopState && coopState.p2 && pilotGamepadJustPressed(2, GAMEPAD_BTN.Y)) {
        cycleTopTierWeapon(coopState.p2);
    }
}

function getMovementAxes() {
    if (botInput && Number.isFinite(botInput.x) && Number.isFinite(botInput.y)) {
        const bx = Phaser.Math.Clamp(botInput.x, -1, 1);
        const by = Phaser.Math.Clamp(botInput.y, -1, 1);
        const length = Math.sqrt(bx * bx + by * by);
        if (length < 0.04) return { x: 0, y: 0 };
        // Always full-speed in the requested direction for decisive dodges.
        return { x: bx / length, y: by / length };
    }

    if (touchMoveActive) {
        return { x: touchMoveX, y: touchMoveY };
    }

    const inputX = coopEnabled
        ? ((heldP1MoveInputs.has('right') ? 1 : 0) - (heldP1MoveInputs.has('left') ? 1 : 0))
        : ((isMoveHeld('right') ? 1 : 0) - (isMoveHeld('left') ? 1 : 0));
    const inputY = coopEnabled
        ? ((heldP1MoveInputs.has('down') ? 1 : 0) - (heldP1MoveInputs.has('up') ? 1 : 0))
        : ((isMoveHeld('down') ? 1 : 0) - (isMoveHeld('up') ? 1 : 0));
    const gp = getGamepadPilotAxes(1);
    return combineAxes(inputX, inputY, gp.x, gp.y);
}

function setBotInput(input) {
    if (!input) {
        botInput = null;
        return null;
    }
    botInput = {
        x: Number.isFinite(input.x) ? Phaser.Math.Clamp(input.x, -1, 1) : 0,
        y: Number.isFinite(input.y) ? Phaser.Math.Clamp(input.y, -1, 1) : 0,
        fire: input.fire !== false,
        boost: Boolean(input.boost)
    };
    return botInput;
}

function clearTouchActionState() {
    touchMoveX = 0;
    touchMoveY = 0;
    touchMoveActive = false;
    touchFireHeld = false;
    touchBoostHeld = false;

    if (!touchControls) return;

    if (touchControls.dom) {
        resetDomTouchVisuals(touchControls);
        return;
    }

    touchControls.stickPointerId = null;
    touchControls.firePointerId = null;
    touchControls.boostPointerId = null;

    const layout = (touchControls.layout && touchControls.layout.stick)
        ? touchControls.layout
        : getTouchLayout();
    if (touchControls.knob) {
        touchControls.knob.setPosition(layout.stick.x, layout.stick.y);
        touchControls.knob.setFillStyle(0x66f6ff, 0.55);
    }
    if (touchControls.fireBtn) {
        touchControls.fireBtn.setFillStyle(0xff6644, layout.autoFireLabel ? 0.22 : 0.32);
    }
    if (touchControls.boostBtn) {
        touchControls.boostBtn.setFillStyle(0x44aaff, 0.38);
    }
}

function destroyTouchControls() {
    if (!touchControls) {
        clearTouchActionState();
        return;
    }

    if (touchControls.cleanup) touchControls.cleanup();
    if (touchControls.container) touchControls.container.destroy(true);
    touchControls = null;
    clearTouchActionState();
}

function createTouchControls(scene) {
    destroyTouchControls();
    applyMobileDeviceProfile();
    if (!shouldShowTouchControls()) return;

    // The HTML dock supplies native-size controls. Retain the canvas version
    // only as a degraded fallback if an embed omitted the dock markup.
    if (typeof document !== 'undefined' && document.getElementById('touch-dock')) {
        createDomTouchControls(scene);
        return;
    }

    ensureExtraPointers(scene.input, 3);

    const layout = getTouchLayout();
    const stick = layout.stick;
    const fire = layout.fire;
    const boost = layout.boost;

    const depth = 30;
    const labelStyle = {
        fontFamily: 'monospace', resolution: 2,
        fontSize: layout.autoFireLabel ? '16px' : '14px',
        fill: '#e8f0ff',
        stroke: '#050816',
        strokeThickness: 4
    };

    const container = scene.add.container(0, 0);
    container.setDepth(depth);
    container.setScrollFactor(0);

    const stickBase = scene.add.circle(
        stick.x,
        stick.y,
        stick.radius,
        0x081018,
        0.5
    );
    stickBase.setStrokeStyle(3, 0x66f6ff, 0.65);

    const stickKnob = scene.add.circle(
        stick.x,
        stick.y,
        stick.knobRadius,
        0x66f6ff,
        0.6
    );
    stickKnob.setStrokeStyle(2, 0xe8f0ff, 0.9);

    // Oversized invisible hit pad so thumbs don't need perfect aim (A11 / Fire).
    const stickHit = scene.add.circle(
        stick.x,
        stick.y,
        stick.radius + 56,
        0x000000,
        0.001
    );
    stickHit.setInteractive();

    const fireBtn = scene.add.circle(
        fire.x,
        fire.y,
        fire.radius,
        0xff6644,
        layout.autoFireLabel ? 0.22 : 0.35
    );
    fireBtn.setStrokeStyle(3, 0xffaa77, 0.95);
    fireBtn.setInteractive();

    const fireLabel = scene.add.text(
        fire.x,
        fire.y,
        layout.autoFireLabel ? 'AUTO' : 'FIRE',
        labelStyle
    ).setOrigin(0.5);

    const boostBtn = scene.add.circle(
        boost.x,
        boost.y,
        boost.radius,
        0x44aaff,
        0.38
    );
    boostBtn.setStrokeStyle(3, 0x88ddff, 0.95);
    boostBtn.setInteractive();

    const boostLabel = scene.add.text(boost.x, boost.y, 'BOOST', {
        ...labelStyle,
        fontSize: layout.autoFireLabel ? '15px' : '12px'
    }).setOrigin(0.5);

    // Mute is hard on touch — add a small tap target.
    const muteBtn = scene.add.circle(470, 560, 26, 0x202838, 0.55);
    muteBtn.setStrokeStyle(2, 0x8aa0c8, 0.8);
    muteBtn.setInteractive();
    const muteLabel = scene.add.text(470, 560, 'MUTE', {
        fontFamily: 'monospace', resolution: 2,
        fontSize: '11px',
        fill: '#c7ddff',
        stroke: '#050816',
        strokeThickness: 3
    }).setOrigin(0.5);

    const pauseBtn = scene.add.circle(330, 560, 26, 0x202838, 0.55);
    pauseBtn.setStrokeStyle(2, 0x8aa0c8, 0.8);
    pauseBtn.setInteractive();
    const pauseLabel = scene.add.text(330, 560, 'II', {
        fontFamily: 'monospace', resolution: 2,
        fontSize: '12px',
        fill: '#c7ddff',
        stroke: '#050816',
        strokeThickness: 3
    }).setOrigin(0.5);

    container.add([
        stickBase,
        stickKnob,
        stickHit,
        fireBtn,
        fireLabel,
        boostBtn,
        boostLabel,
        muteBtn,
        muteLabel,
        pauseBtn,
        pauseLabel
    ]);

    const controls = {
        container,
        knob: stickKnob,
        fireBtn,
        boostBtn,
        layout: layout,
        stickPointerId: null,
        firePointerId: null,
        boostPointerId: null,
        cleanup: null
    };
    touchControls = controls;

    function updateStickFromPointer(pointer) {
        // pointer.x/y are in game-camera space (correct under Scale.FIT).
        const dx = pointer.x - stick.x;
        const dy = pointer.y - stick.y;
        const distance = Math.sqrt(dx * dx + dy * dy) || 1;
        const maxRadius = stick.radius - 6;
        const clamped = Math.min(distance, maxRadius);
        const nx = dx / distance;
        const ny = dy / distance;

        stickKnob.setPosition(
            stick.x + nx * clamped,
            stick.y + ny * clamped
        );

        if (distance < stick.deadzone) {
            touchMoveX = 0;
            touchMoveY = 0;
            touchMoveActive = true;
            stickKnob.setFillStyle(0x66f6ff, 0.55);
            return;
        }

        // Slight ease near center, full speed outside — easier fine control on small screens.
        const strength = Math.min(1, (distance - stick.deadzone) /
            (maxRadius - stick.deadzone));
        const eased = Math.sqrt(strength);
        touchMoveX = nx * eased;
        touchMoveY = ny * eased;
        touchMoveActive = true;
        stickKnob.setFillStyle(0x88ffff, 0.82);
    }

    function releaseStick() {
        controls.stickPointerId = null;
        touchMoveX = 0;
        touchMoveY = 0;
        touchMoveActive = false;
        stickKnob.setPosition(stick.x, stick.y);
        stickKnob.setFillStyle(0x66f6ff, 0.55);
    }

    stickHit.on('pointerdown', (pointer) => {
        if (controls.stickPointerId !== null) return;
        controls.stickPointerId = pointer.id;
        updateStickFromPointer(pointer);
        if (sfx) sfx.unlock();
    });

    fireBtn.on('pointerdown', (pointer) => {
        if (controls.firePointerId !== null) return;
        controls.firePointerId = pointer.id;
        // Toggle auto-fire when the label is AUTO (mobile default).
        if (layout.autoFireLabel) {
            mobileAutoFire = !mobileAutoFire;
            fireLabel.setText(mobileAutoFire ? 'AUTO' : 'FIRE');
            fireBtn.setFillStyle(mobileAutoFire ? 0xff6644 : 0xff8866, mobileAutoFire ? 0.22 : 0.55);
            showFloatingText(
                scene,
                fire.x,
                fire.y - 70,
                mobileAutoFire ? 'AUTO-FIRE ON' : 'HOLD TO FIRE',
                '#66f6ff',
                { screenSpace: true }
            );
        } else {
            touchFireHeld = true;
            fireBtn.setFillStyle(0xff8866, 0.62);
        }
        if (sfx) sfx.unlock();
    });

    boostBtn.on('pointerdown', (pointer) => {
        if (controls.boostPointerId !== null) return;
        controls.boostPointerId = pointer.id;
        touchBoostHeld = true;
        boostBtn.setFillStyle(0x66ccff, 0.7);
        if (sfx) sfx.unlock();
    });

    muteBtn.on('pointerdown', () => {
        toggleMute();
        if (sfx) sfx.unlock();
    });

    pauseBtn.on('pointerdown', () => {
        togglePause(scene);
        if (sfx) sfx.unlock();
    });

    const onPointerMove = (pointer) => {
        if (controls.stickPointerId === pointer.id) {
            updateStickFromPointer(pointer);
        }
    };

    const onPointerUp = (pointer) => {
        if (controls.stickPointerId === pointer.id) {
            releaseStick();
        }
        if (controls.firePointerId === pointer.id) {
            controls.firePointerId = null;
            if (!layout.autoFireLabel) {
                touchFireHeld = false;
                fireBtn.setFillStyle(0xff6644, 0.32);
            }
        }
        if (controls.boostPointerId === pointer.id) {
            controls.boostPointerId = null;
            touchBoostHeld = false;
            boostBtn.setFillStyle(0x44aaff, 0.38);
        }
    };

    const onGameOut = () => {
        releaseStick();
        controls.firePointerId = null;
        controls.boostPointerId = null;
        touchFireHeld = false;
        touchBoostHeld = false;
    };

    scene.input.on('pointermove', onPointerMove);
    scene.input.on('pointerup', onPointerUp);
    scene.input.on('pointerupoutside', onPointerUp);
    // Silk / some Androids cancel pointers mid-gesture.
    scene.input.on('gameout', onGameOut);

    controls.cleanup = () => {
        scene.input.off('pointermove', onPointerMove);
        scene.input.off('pointerup', onPointerUp);
        scene.input.off('pointerupoutside', onPointerUp);
        scene.input.off('gameout', onGameOut);
    };
}

function createDomTouchControls(scene) {
    const dock = typeof document !== 'undefined' ? document.getElementById('touch-dock') : null;
    if (!dock) return;
    const stick = dock.querySelector('[data-touch="stick"]');
    const knob = stick && stick.querySelector('.touch-stick-knob');
    const fire = dock.querySelector('[data-touch="fire"]');
    const boost = dock.querySelector('[data-touch="boost"]');
    const auto = dock.querySelector('[data-touch="auto"]');
    const pause = dock.querySelector('[data-touch="pause"]');
    const mute = dock.querySelector('[data-touch="mute"]');
    const weapon = dock.querySelector('[data-touch="weapon"]');
    if (!stick || !knob || !fire || !boost || !auto || !pause || !mute) return;

    const dockVisible = !openingActive && !gamePaused && !levelEnded && !victoryPending && !awaitingNextLevel;
    dock.classList.add('is-active');
    dock.style.display = dockVisible ? 'block' : 'none';
    const controls = {
        dom: true, dock, stick, knob, fireBtn: fire, boostBtn: boost, autoBtn: auto,
        stickPointerId: null, firePointerId: null, boostPointerId: null,
        container: {
            visible: dockVisible,
            setVisible(value) { this.visible = Boolean(value); dock.style.display = value ? 'block' : 'none'; },
            destroy() { dock.classList.remove('is-active'); dock.style.display = ''; }
        },
        cleanup: null
    };
    touchControls = controls;

    const resetStick = () => { knob.style.transform = 'translate(0, 0)'; stick.classList.remove('is-active'); };
    const releaseStick = () => {
        controls.stickPointerId = null;
        touchMoveX = touchMoveY = 0;
        touchMoveActive = false;
        resetStick();
    };
    const updateStick = event => {
        const rect = stick.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const max = Math.max(16, rect.width * 0.36);
        const dist = Math.hypot(dx, dy) || 1;
        const clamped = Math.min(dist, max);
        const nx = dx / dist;
        const ny = dy / dist;
        knob.style.transform = 'translate(' + Math.round(nx * clamped) + 'px,' + Math.round(ny * clamped) + 'px)';
        const deadzone = Math.max(10, rect.width * 0.14);
        const strength = dist < deadzone ? 0 : Math.min(1, (dist - deadzone) / (max - deadzone));
        touchMoveX = nx * Math.sqrt(strength);
        touchMoveY = ny * Math.sqrt(strength);
        touchMoveActive = true;
        stick.classList.add('is-active');
    };
    const releaseFire = event => {
        if (event && controls.firePointerId !== event.pointerId) return;
        controls.firePointerId = null;
        touchFireHeld = false;
        fire.classList.remove('is-active');
    };
    const releaseBoost = event => {
        if (event && controls.boostPointerId !== event.pointerId) return;
        controls.boostPointerId = null;
        touchBoostHeld = false;
        boost.classList.remove('is-active');
    };
    const stopPointer = event => { if (event.cancelable) event.preventDefault(); };
    const capturePointer = (element, pointerId) => {
        try { if (element && element.setPointerCapture) element.setPointerCapture(pointerId); }
        catch (error) { /* synthetic and cancelled pointers may not be capturable */ }
    };
    const onStickDown = event => {
        if (controls.stickPointerId !== null) return;
        stopPointer(event); controls.stickPointerId = event.pointerId; capturePointer(stick, event.pointerId); updateStick(event); if (sfx) sfx.unlock();
    };
    const onStickMove = event => { if (controls.stickPointerId === event.pointerId) { stopPointer(event); updateStick(event); } };
    const onStickEnd = event => { if (controls.stickPointerId === event.pointerId) releaseStick(); };
    const onNearStickDown = event => {
        // Forgive thumbs that land just outside the visible stick ring. The
        // dock is pointer-transparent outside its buttons, so near-misses
        // land on body and would otherwise do nothing; claim background
        // touches near the stick so they steer. Buttons, canvas, and overlays
        // keep their own touches (strict target check), so a claimed touch is
        // never stolen from another control.
        if (dock.style.display === 'none' || controls.stickPointerId !== null) return;
        const target = event.target;
        if (target !== document.body && target !== document.documentElement && target !== dock) return;
        const rect = stick.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const grab = rect.width / 2 + 40;
        if (Math.hypot(event.clientX - cx, event.clientY - cy) > grab) return;
        onStickDown(event);
    };
    const onFireDown = event => { if (controls.firePointerId !== null) return; stopPointer(event); controls.firePointerId = event.pointerId; capturePointer(fire, event.pointerId); touchFireHeld = true; fire.classList.add('is-active'); if (sfx) sfx.unlock(); };
    const onBoostDown = event => { if (controls.boostPointerId !== null) return; stopPointer(event); controls.boostPointerId = event.pointerId; capturePointer(boost, event.pointerId); touchBoostHeld = true; boost.classList.add('is-active'); if (sfx) sfx.unlock(); };
    const onAuto = event => { stopPointer(event); mobileAutoFire = !mobileAutoFire; resetDomTouchVisuals(controls); showFloatingText(scene, 400, 120, mobileAutoFire ? 'AUTO-FIRE ON' : 'AUTO-FIRE OFF', '#66f6ff', { screenSpace: true }); };
    const onPause = event => { stopPointer(event); togglePause(scene); };
    const onMute = event => { stopPointer(event); toggleMute(); resetDomTouchVisuals(controls); };
    const onWeapon = event => { stopPointer(event); cycleTopTierWeapon(null); if (sfx) sfx.unlock(); };
    // Pointerdown fires immediately; the follow-up click is always a duplicate
    // within the window, whatever its detail (synthetic and some real-device
    // taps report detail=0). Stamps are per-button so a tap on one control
    // never eats a keyboard activation on another.
    const utilityButton = action => {
        let pointerAt = -Infinity;
        return {
            down: event => { pointerAt = performance.now(); action(event); },
            click: event => {
                if (performance.now() - pointerAt < 450) return;
                action(event);
            }
        };
    };
    const autoButton = utilityButton(onAuto);
    const pauseButton = utilityButton(onPause);
    const muteButton = utilityButton(onMute);
    const weaponButton = utilityButton(onWeapon);
    const onAutoDown = autoButton.down;
    const onPauseDown = pauseButton.down;
    const onMuteDown = muteButton.down;
    const onWeaponDown = weaponButton.down;
    const onAutoClick = autoButton.click;
    const onPauseClick = pauseButton.click;
    const onMuteClick = muteButton.click;
    const onWeaponClick = weaponButton.click;
    const onCancel = () => { releaseStick(); releaseFire(); releaseBoost(); };
    document.addEventListener('pointerdown', onNearStickDown, true);
    stick.addEventListener('pointerdown', onStickDown, { passive: false });
    stick.addEventListener('pointermove', onStickMove, { passive: false });
    stick.addEventListener('pointerup', onStickEnd); stick.addEventListener('pointercancel', onStickEnd); stick.addEventListener('lostpointercapture', onStickEnd);
    fire.addEventListener('pointerdown', onFireDown, { passive: false }); fire.addEventListener('pointerup', releaseFire); fire.addEventListener('pointercancel', releaseFire); fire.addEventListener('lostpointercapture', releaseFire);
    boost.addEventListener('pointerdown', onBoostDown, { passive: false }); boost.addEventListener('pointerup', releaseBoost); boost.addEventListener('pointercancel', releaseBoost); boost.addEventListener('lostpointercapture', releaseBoost);
    auto.addEventListener('pointerdown', onAutoDown, { passive: false }); pause.addEventListener('pointerdown', onPauseDown, { passive: false }); mute.addEventListener('pointerdown', onMuteDown, { passive: false });
    auto.addEventListener('click', onAutoClick); pause.addEventListener('click', onPauseClick); mute.addEventListener('click', onMuteClick);
    if (weapon) {
        weapon.addEventListener('pointerdown', onWeaponDown, { passive: false });
        weapon.addEventListener('click', onWeaponClick);
    }
    window.addEventListener('blur', onCancel); document.addEventListener('visibilitychange', onCancel);
    controls.cleanup = () => {
        document.removeEventListener('pointerdown', onNearStickDown, true);
        stick.removeEventListener('pointerdown', onStickDown); stick.removeEventListener('pointermove', onStickMove); stick.removeEventListener('pointerup', onStickEnd); stick.removeEventListener('pointercancel', onStickEnd); stick.removeEventListener('lostpointercapture', onStickEnd);
        fire.removeEventListener('pointerdown', onFireDown); fire.removeEventListener('pointerup', releaseFire); fire.removeEventListener('pointercancel', releaseFire); fire.removeEventListener('lostpointercapture', releaseFire);
        boost.removeEventListener('pointerdown', onBoostDown); boost.removeEventListener('pointerup', releaseBoost); boost.removeEventListener('pointercancel', releaseBoost); boost.removeEventListener('lostpointercapture', releaseBoost);
        auto.removeEventListener('pointerdown', onAutoDown); pause.removeEventListener('pointerdown', onPauseDown); mute.removeEventListener('pointerdown', onMuteDown);
        auto.removeEventListener('click', onAutoClick); pause.removeEventListener('click', onPauseClick); mute.removeEventListener('click', onMuteClick);
        if (weapon) {
            weapon.removeEventListener('pointerdown', onWeaponDown);
            weapon.removeEventListener('click', onWeaponClick);
        }
        window.removeEventListener('blur', onCancel); document.removeEventListener('visibilitychange', onCancel);
    };
    resetDomTouchVisuals(controls);
}

function resetDomTouchVisuals(controls) {
    if (!controls || !controls.dom) return;
    controls.knob.style.transform = 'translate(0, 0)';
    controls.stick.classList.remove('is-active');
    controls.fireBtn.classList.toggle('is-active', Boolean(touchFireHeld));
    controls.boostBtn.classList.toggle('is-active', Boolean(touchBoostHeld));
    controls.autoBtn.textContent = mobileAutoFire ? 'AUTO: ON' : 'AUTO: OFF';
    controls.autoBtn.setAttribute('aria-pressed', mobileAutoFire ? 'true' : 'false');
}

function ensureExtraPointers(inputPlugin, extraCount) {
    if (!inputPlugin || typeof inputPlugin.addPointer !== 'function') return;
    const manager = inputPlugin.manager;
    const have = manager && Number.isFinite(manager.pointersTotal) ? manager.pointersTotal : 1;
    const want = 1 + extraCount;
    if (have < want) inputPlugin.addPointer(want - have);
}

function trackMovementInput(event, isDown) {
    const inputId = getMovementInputId(event);
    if (!inputId) return false;

    if (isDown) {
        heldMoveInputs.add(inputId);
    } else {
        heldMoveInputs.delete(inputId);
    }

    if (coopEnabled) {
        const target = /^Key[WASD]$/.test(event.code || '') ? heldP1MoveInputs : heldP2MoveInputs;
        if (isDown) target.add(inputId); else target.delete(inputId);
        if (!isDown) {
            const ship = target === heldP1MoveInputs ? player : playerTwo;
            if (ship && ship.active) {
                if ((inputId === 'up' || inputId === 'down') && !target.has('up') && !target.has('down')) ship.setVelocityY(0);
                if ((inputId === 'left' || inputId === 'right') && !target.has('left') && !target.has('right')) ship.setVelocityX(0);
            }
        }
    }

    return true;
}

function getMovementInputId(event) {
    const code = event.code || '';
    const key = String(event.key || '').toLowerCase();

    for (const [direction, input] of Object.entries(MOVEMENT_INPUTS)) {
        if (input.codes.has(code) || input.keys.has(key)) return direction;
    }

    const legacyKeyCode = Number(event.keyCode || event.which);
    if (LEGACY_MOVEMENT_KEY_CODES[legacyKeyCode]) {
        return LEGACY_MOVEMENT_KEY_CODES[legacyKeyCode];
    }

    return null;
}

function isMoveHeld(direction) {
    if (heldMoveInputs.has(direction)) return true;
    if (!cursors || !wasdKeys) return false;

    if (direction === 'left') return (cursors.left && cursors.left.isDown) || (wasdKeys.left && wasdKeys.left.isDown);
    if (direction === 'right') return (cursors.right && cursors.right.isDown) || (wasdKeys.right && wasdKeys.right.isDown);
    if (direction === 'up') return (cursors.up && cursors.up.isDown) || (wasdKeys.up && wasdKeys.up.isDown);
    if (direction === 'down') return (cursors.down && cursors.down.isDown) || (wasdKeys.down && wasdKeys.down.isDown);

    return false;
}

function activateSprite(sprite, x, y) {
    sprite.setActive(true);
    sprite.setVisible(true);
    sprite.setPosition(x, y);
    sprite.clearTint();
    sprite.setAlpha(1);
    sprite.setScale(1);
    sprite.setAngle(0);
    // Clear pooled projectile flags so recycled bullets never keep laser behavior.
    sprite.isBossLaser = false;
    sprite.nextHitEffectAt = null;
    sprite.damage = null;
    sprite.dying = false;
    sprite.combatFlashToken = (sprite.combatFlashToken || 0) + 1;
    resetPooledEnemyState(sprite);

    if (sprite.body) {
        sprite.enableBody(true, x, y, true, true);
        sprite.setVelocity(0, 0);
        sprite.setAngularVelocity(0);
    }
}

function releaseSprite(sprite) {
    if (!sprite) return;
    if (sprite.terrainLighting) sprite.terrainLighting.destroy();
    sprite.terrainLighting = null;

    sprite.clearTint();
    sprite.setAlpha(1);
    sprite.setScale(1);
    sprite.setAngle(0);
    sprite.baseVelocityX = null;
    sprite.baseVelocityY = null;
    sprite.tracksPlayer = false;
    sprite.shotSpeed = null;
    sprite.shotAimScale = null;
    sprite.shotMaxDy = null;
    sprite.shotMaxDx = null;
    sprite.shotCooldownMin = null;
    sprite.shotCooldownMax = null;
    sprite.health = null;
    sprite.dying = false;
    sprite.combatFlashToken = (sprite.combatFlashToken || 0) + 1;
    sprite.canShoot = false;
    sprite.nextShotAt = null;
    sprite.damage = null;
    sprite.isBossLaser = false;
    sprite.nextHitEffectAt = null;
    sprite.enemyType = null;
    sprite.fireMode = null;
    sprite.splitsOnDeath = false;
    sprite.usesMissile = false;
    resetPooledEnemyState(sprite);
    sprite.killScore = null;
    sprite.boostRefill = null;
    sprite.driftVelocityY = null;
    sprite.driftVelocityX = null;
    sprite.minPlayY = null;
    sprite.maxPlayY = null;
    sprite.minPlayX = null;
    sprite.maxPlayX = null;
    sprite.isWall = false;
    sprite.isDangerWall = false;
    if (sprite.body) {
        sprite.setVelocity(0, 0);
        sprite.setAngularVelocity(0);
        sprite.disableBody(true, true);
    } else {
        sprite.setActive(false);
        sprite.setVisible(false);
    }
}

function releasePowerup(scene, powerup) {
    if (scene && powerup) scene.tweens.killTweensOf(powerup);
    if (powerup && powerup.aura) {
        if (scene) scene.tweens.killTweensOf(powerup.aura);
        powerup.aura.destroy();
        powerup.aura = null;
    }
    if (powerup) {
        powerup.powerupType = null;
        if (powerup.clearTint) powerup.clearTint();
    }
    releaseSprite(powerup);
}

function resetPooledEnemyState(sprite) {
    if (!sprite) return;
    if (sprite.poseVisual) sprite.poseVisual.destroy();
    sprite.poseVisual = null;
    sprite.lastMineDeployedAt = -Infinity;
    if (sprite.damageVisual) sprite.damageVisual.destroy();
    sprite.damageVisual = null;
    sprite.spawnHealth = null;
    if (sprite.anims && sprite.anims.isPlaying) sprite.anims.stop();
    if (sprite.enemyAnimationFx) sprite.enemyAnimationFx.destroy();
    sprite.enemyAnimationFx = null;
    sprite.enemyAnimationBank = 0;
    sprite.enemyAnimationFiredAt = -Infinity;
    sprite.enemyAnimationPhase = null;
    sprite.animationId = null;
    sprite.usesRadialShot = false;
    sprite.convergeVx = null;
    sprite.strafeAmplitude = null;
    sprite.strafePhase = null;
    sprite.homeX = null;
    sprite.nextMineAt = null;
    sprite.mineIntervalMs = null;
    sprite.orbitAngle = null;
    sprite.orbitRadius = null;
    sprite.orbitCenterX = null;
    sprite.orbitCenterY = null;
    sprite.orbitOmega = null;
    sprite.orbitRadiusTarget = null;
    sprite.fireMode = null;
    sprite.facePlayer = false;
    sprite.pursuitState = null;
    sprite.faceAngle = 0;
    sprite.usesLobShot = false;
    sprite.usesSporeShot = false;
    sprite.usesTideShot = false;
    sprite.tideSeeker = null;
    sprite.holdY = null;
    sprite.weavePhase = null;
    sprite.lobberPhase = null;
    sprite.sporeWeave = null;
    sprite.isLobbed = false;
    sprite.lobGravity = null;
}

function deactivateGroup(group, releaseChild = releaseSprite) {
    if (group === bullets && projectileTrails) projectileTrails.clear();
    if (!group || typeof group.getChildren !== 'function') return;
    group.getChildren().forEach(child => {
        if (child.active) releaseChild(child);
    });
}

function refillBoost(scene, amount, x, y) {
    const previousBoost = boostEnergy;
    boostEnergy = Math.min(BOOST_MAX, boostEnergy + amount);
    updateBoostUi();

    if (scene && previousBoost < BOOST_MAX && boostEnergy >= BOOST_MAX) {
        showFloatingText(scene, x, y - 34, 'BOOST FULL', '#66f6ff');
    }
}

function updateBoostUi() {
    if (!boostSegments.length || !boostText) return;

    const percent = Phaser.Math.Clamp(boostEnergy / BOOST_MAX, 0, 1);
    const isLocked = boostLocked && boostEnergy < BOOST_REENGAGE_THRESHOLD;
    const activeColor = boostIntensity > 0.12
        ? 0xffffff
        : (isLocked || percent <= 0.2 ? 0xff6677 : (percent <= 0.35 ? 0xffcc55 : 0x66f6ff));
    const activeTextColor = isLocked || percent <= 0.2
        ? '#ff6677'
        : (percent <= 0.35 ? '#ffcc55' : '#66f6ff');
    const filledSegments = percent <= 0 ? 0 : Math.ceil(percent * BOOST_SEGMENT_COUNT);

    boostText.setText('BOOST ' + Math.round(boostEnergy) + '%');
    boostText.setFill(activeTextColor);
    boostSegments.forEach((segment, index) => {
        const isFilled = index < filledSegments;
        segment.setFillStyle(isFilled ? activeColor : 0x10273a, isFilled ? 1 : 0.82);
    });
}

function createBoostTrail(scene) {
    // Skip most trails on Fire / budget Android to keep FPS up.
    if (fxQualityTier === 'low' && Math.random() > 0.28) return;
    if (mobilePerfMode && Math.random() > 0.55) return;

    const aft = getAftAnchor();
    const count = (fxQualityTier === 'low') ? 1 : (boostIntensity > 0.7 ? 3 : 2);
    const vertical = combatOrientation === 'up';

    for (let i = 0; i < count; i++) {
        const trail = scene.add.sprite(
            vertical ? aft.x + Phaser.Math.Between(-14, 14) : aft.x - i * 6,
            vertical ? aft.y + i * 6 : aft.y + Phaser.Math.Between(-14, 14),
            i === 0 ? 'boostSpark' : 'sparkBlue'
        );
        trail.setDepth(1);
        trail.setBlendMode(Phaser.BlendModes.ADD);
        trail.setAlpha(Phaser.Math.Linear(0.3, 0.9, boostIntensity));
        trail.setScale(Phaser.Math.FloatBetween(0.6, 1.5) * Phaser.Math.Linear(0.7, 1.15, boostIntensity));

        scene.tweens.add({
            targets: trail,
            x: vertical
                ? trail.x + Phaser.Math.Between(-10, 10)
                : trail.x - Phaser.Math.Between(50, 78),
            y: vertical
                ? trail.y + Phaser.Math.Between(50, 78)
                : trail.y + Phaser.Math.Between(-10, 10),
            alpha: 0,
            scaleX: 0.12,
            scaleY: 0.2,
            duration: Phaser.Math.Between(200, 280),
            ease: 'Sine.easeOut',
            onComplete: () => trail.destroy()
        });
    }

    if (boostIntensity > 0.55 && Math.random() < 0.45) {
        const glow = scene.add.image(
            vertical ? aft.x : aft.x - 8,
            vertical ? aft.y + 8 : aft.y,
            'glowOrb'
        );
        glow.setDepth(1);
        glow.setTint(0x66f6ff);
        glow.setBlendMode(Phaser.BlendModes.ADD);
        glow.setAlpha(0.35 * boostIntensity);
        glow.setScale(0.55);
        scene.tweens.add({
            targets: glow,
            x: vertical ? glow.x : glow.x - 40,
            y: vertical ? glow.y + 40 : glow.y,
            alpha: 0,
            scale: 0.15,
            duration: 240,
            onComplete: () => glow.destroy()
        });
    }
}

function createMuzzleFlash(scene, x, y, level) {
    const flash = scene.add.image(x, y, 'muzzleFlash');
    flash.setDepth(5);
    flash.setBlendMode(Phaser.BlendModes.ADD);
    flash.setTint(level >= 3 ? 0x66f6ff : 0xffffaa);
    flash.setScale(level >= 3 ? 1.35 : 0.95);
    flash.setAlpha(0.95);

    scene.tweens.add({
        targets: flash,
        alpha: 0,
        scale: level >= 3 ? 1.9 : 1.4,
        duration: 70,
        ease: 'Quad.easeOut',
        onComplete: () => flash.destroy()
    });
}

// Bake atmospheric detail once; scene restarts reuse the same GPU textures.
// A local deterministic noise field keeps cosmetic work out of gameplay RNG.
function getBackgroundTheme(levelId) {
    const def = typeof getLevelDef === 'function' ? getLevelDef(levelId) : null;
    if (def && def.backgroundTheme) return def.backgroundTheme;
    return levelId === 2 ? 'canyon' : (levelId === 3 ? 'singularity' : 'space');
}

function createAtmosphereTextures(scene, theme = 'space') {
    function noise(x, y) {
        const ix = Math.floor(x), iy = Math.floor(y);
        const sx = (x - ix) ** 2 * (3 - 2 * (x - ix));
        const sy = (y - iy) ** 2 * (3 - 2 * (y - iy));
        const hash = (a, b) => {
            let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
            n = Math.imul(n ^ (n >>> 13), 1274126177);
            return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
        };
        const a = hash(ix, iy), b = hash(ix + 1, iy);
        const c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
        return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
    const skyKey = 'deepSpace-' + theme;
    if (!scene.textures.exists(skyKey)) {
        const texture = scene.textures.createCanvas(skyKey, 480, 360);
        const ctx = texture.context;
        const pixels = ctx.createImageData(480, 360);
        for (let y = 0; y < 360; y++) {
            for (let x = 0; x < 480; x++) {
                const n = noise(x / 90 + 7, y / 90 + 3) * 0.55
                    + noise(x / 38, y / 38) * 0.28
                    + noise(x / 14, y / 14) * 0.12
                    + noise(x / 5, y / 5) * 0.05;
                let ribbon = Math.exp(-(((y - 265 + x * 0.37 + 42 * Math.sin(x / 100)) / 85) ** 2));
                if (theme === 'canyon') {
                    // Dust hangs above and below the flight corridor.
                    ribbon = 0.3 + 0.7 * Math.abs(y - 180) / 180;
                } else if (theme === 'singularity') {
                    const dx = x - 315, dy = (y - 115) * 1.25;
                    const radius = Math.hypot(dx, dy);
                    const spiral = Math.sin(Math.atan2(dy, dx) * 3 + radius / 36);
                    ribbon = 0.35 + 0.65 * (spiral * 0.5 + 0.5);
                }
                const cloud = Math.max(0, n - 0.28) ** 1.6 * ribbon * 3.6;
                const violet = (Math.sin(x / 135 + y / 180) + 1) * 0.5;
                const dust = noise(x / 48 + 20, y / 48) * 0.45 + 0.55;
                const i = (y * 480 + x) * 4;
                if (theme === 'canopy') {
                    // Deep teal in the flight lane so cyan lances and magenta
                    // rounds separate from the sky. Warm haze sits on the
                    // jungle borders. The sun stays dimmer than a shot core.
                    const v = y / 359;
                    const lane = Math.exp(-(((v - 0.46) / 0.34) ** 2));
                    const edge = 1 - lane;
                    // Soft clouds stay well under a shot core so the lane never
                    // climbs back to the old washed-out sky.
                    const wisp = Math.max(0, n - 0.36) ** 1.4 * (0.55 + 0.45 * edge);
                    const shaft = Math.exp(-(((x - 390) / 150) ** 2)) * Math.exp(-(((y - 48) / 100) ** 2));
                    pixels.data[i] = Math.min(255, 18 + lane * 8 + edge * 48 + wisp * 48 + shaft * 62);
                    pixels.data[i + 1] = Math.min(255, 58 + lane * 10 + edge * 62 + wisp * 54 + shaft * 42);
                    pixels.data[i + 2] = Math.min(255, 108 + lane * 6 + edge * 18 + wisp * 32 + shaft * 10);
                    pixels.data[i + 3] = 255;
                    continue;
                }
                const palettes = theme === 'canyon'
                    ? [100, 56, 25] : (theme === 'singularity'
                        ? [78 + 20 * violet, 26, 125] : [24 + 28 * violet, 55 - 24 * violet, 100]);
                pixels.data[i] = (theme === 'canyon' ? 12 : 4) + cloud * palettes[0] * dust;
                pixels.data[i + 1] = 7 + cloud * palettes[1] * dust;
                pixels.data[i + 2] = (theme === 'canyon' ? 10 : 17) + cloud * palettes[2] * dust;
                pixels.data[i + 3] = 255;
            }
        }
        ctx.putImageData(pixels, 0, 0);
        if (theme === 'canyon') {
            // Distant rock silhouettes are baked into the sky, well behind hazards.
            for (let i = 0; i < 32; i++) {
                const x = noise(i * 7, 2) * 480;
                const y = i % 2 ? noise(i, 8) * 105 : 255 + noise(i, 6) * 105;
                const radius = 3 + noise(i, 12) * 17;
                ctx.beginPath();
                for (let corner = 0; corner < 7; corner++) {
                    const angle = corner / 7 * Math.PI * 2;
                    const r = radius * (0.65 + noise(i, corner) * 0.35);
                    const px = x + Math.cos(angle) * r, py = y + Math.sin(angle) * r;
                    if (corner === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                const rock = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
                rock.addColorStop(0, '#39302a');
                rock.addColorStop(1, '#100f14');
                ctx.fillStyle = rock;
                ctx.fill();
                ctx.strokeStyle = 'rgba(179,124,73,0.14)';
                ctx.lineWidth = 0.6;
                ctx.stroke();
            }
        }
        texture.refresh();
    }
    if (!scene.textures.exists('distantPlanet')) {
        const texture = scene.textures.createCanvas('distantPlanet', 320, 320);
        const ctx = texture.context;
        const halo = ctx.createRadialGradient(160, 160, 122, 160, 160, 157);
        halo.addColorStop(0, 'rgba(83,183,255,0.28)');
        halo.addColorStop(0.3, 'rgba(50,116,211,0.12)');
        halo.addColorStop(1, 'rgba(30,80,180,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, 320, 320);
        ctx.save();
        ctx.beginPath();
        ctx.arc(160, 160, 125, 0, Math.PI * 2);
        ctx.clip();
        const surface = ctx.createLinearGradient(65, 60, 235, 245);
        surface.addColorStop(0, '#477996');
        surface.addColorStop(0.35, '#24475f');
        surface.addColorStop(1, '#060d20');
        ctx.fillStyle = surface;
        ctx.fillRect(0, 0, 320, 320);
        for (let i = 0; i < 65; i++) {
            const y = 40 + i * 3.8;
            ctx.strokeStyle = `rgba(132,193,212,${0.035 + noise(i, 4) * 0.075})`;
            ctx.lineWidth = 1 + noise(i, 9) * 4;
            ctx.beginPath();
            ctx.moveTo(25, y);
            ctx.bezierCurveTo(100, y - 22, 205, y + 28, 290, y - 14);
            ctx.stroke();
        }
        const shadow = ctx.createRadialGradient(86, 95, 25, 203, 182, 175);
        shadow.addColorStop(0, 'rgba(2,6,18,0)');
        shadow.addColorStop(0.46, 'rgba(2,6,18,0.15)');
        shadow.addColorStop(0.72, 'rgba(2,6,18,0.88)');
        shadow.addColorStop(1, 'rgba(2,6,18,0.99)');
        ctx.fillStyle = shadow;
        ctx.fillRect(0, 0, 320, 320);
        ctx.strokeStyle = 'rgba(140,222,255,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(160, 160, 124, Math.PI * 0.94, Math.PI * 1.64);
        ctx.stroke();
        ctx.restore();
        texture.refresh();
    }
}

function createRingedPlanet(scene) {
    if (scene.textures.exists('ringedPlanet')) return;
    const texture = scene.textures.createCanvas('ringedPlanet', 504, 320);
    const ctx = texture.context;
    // Draw opposite halves of the same tilted dust bands around the planet.
    function paintBands(start, end) {
        ctx.save();
        ctx.translate(252, 160);
        ctx.rotate(-0.28);
        ctx.scale(1, 0.24);
        const bands = [
            [171, 17, 'rgba(94,134,157,.32)'], [186, 9, 'rgba(157,171,174,.54)'],
            [195, 5, 'rgba(192,192,178,.65)'], [202, 3, 'rgba(124,159,172,.5)'],
            [213, 12, 'rgba(155,170,177,.36)'], [225, 3, 'rgba(177,191,198,.42)']
        ];
        for (const [radius, width, color] of bands) {
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.beginPath();
            ctx.arc(0, 0, radius, start, end);
            ctx.stroke();
        }
        ctx.restore();
    }
    paintBands(Math.PI, 2 * Math.PI);
    ctx.drawImage(scene.textures.get('distantPlanet').getSourceImage(), 92, 0);
    paintBands(0, Math.PI);
    texture.refresh();
}

function createBackgroundLayers(scene) {
    const theme = getBackgroundTheme(currentLevel);
    createAtmosphereTextures(scene, theme);
    nebulaGraphics = scene.add.image(400, 300, 'deepSpace-' + theme)
        .setDisplaySize(960, 720).setDepth(-3).setScrollFactor(0);
    scene.distantPlanet = scene.add.image(625, 180, 'distantPlanet')
        .setDisplaySize(275, 275).setAlpha(0.8).setDepth(-0.5).setScrollFactor(0);

    starLayers = [
        { speed: 0.045, size: 1, alpha: 0.35, color: 0x6a7aa0, count: 50, seed: 11 },
        { speed: 0.09, size: 1.5, alpha: 0.55, color: 0xa8b8d8, count: 55, seed: 29 },
        { speed: 0.15, size: 2, alpha: 0.85, color: 0xffffff, count: 40, seed: 47 },
        { speed: 0.22, size: 2.5, alpha: 0.95, color: 0xc8f0ff, count: 18, seed: 73 }
    ].map(layer => {
        const stars = [];
        let seed = layer.seed;
        const random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < layer.count; i++) {
            stars.push({ x: random() * 820, y: random() * 600, twinkle: random() });
        }
        return { ...layer, stars, gfx: scene.add.graphics().setDepth(-1).setScrollFactor(0) };
    });

    applyBackgroundTheme(scene, currentLevel);
    vignette = scene.add.rectangle(400, 300, 800, 600, 0x000000, 0);
    vignette.setDepth(20);
    vignette.setScrollFactor(0);
}

function applyBackgroundTheme(scene, levelId) {
    const theme = getBackgroundTheme(levelId);
    createAtmosphereTextures(scene, theme);
    if (nebulaGraphics) nebulaGraphics.setTexture(currentLevelArt.background || ('deepSpace-' + theme))
        .setDisplaySize(960, 720)
        .setAlpha((currentLevelArt.background ? 0.86 : 1) * (currentLevelArt.backgroundDim || 1));
    if (scene.distantPlanet) {
        const ringed = currentLevelArt.background === 'openSpaceSky';
        if (ringed) createRingedPlanet(scene);
        scene.distantPlanet.setTexture(ringed ? 'ringedPlanet' : 'distantPlanet')
            .setDisplaySize(ringed ? 433 : 275, 275)
            .setVisible(ringed || (!currentLevelArt.background && theme === 'space'));
    }
    const colors = theme === 'canyon'
        ? [0x877568, 0xbca083, 0xffdfb0, 0xffedcf]
        : (theme === 'canopy'
            ? [0x8ec8ff, 0xc8e8ff, 0xfff4c8, 0xffe08a]
            : (theme === 'singularity'
                ? [0x776299, 0xaf90d8, 0xf0d6ff, 0xb9dfff]
                : [0x6a7aa0, 0xa8b8d8, 0xffffff, 0xc8f0ff]));
    const alphas = theme === 'canopy' ? [0, 0, 0, 0]
        : (levelId === 2 ? [0.16, 0.28, 0.45, 0.53] : [0.35, 0.55, 0.85, 0.95]);
    if (starLayers) starLayers.forEach((layer, index) => {
        layer.color = colors[index];
        layer.alpha = alphas[index];
    });
}

function drawBackgroundLayers(scene, frameDelta, time) {
    if (!starLayers) return;

    const boostMul = Phaser.Math.Linear(1, 1.85, boostIntensity);

    // Expansion environments have moving distant wreckage, separate from solid terrain.
    // Canopy Run is a daylight jungle: hull scraps read as gray stamps on the sky.
    if (currentLevel >= 4 && getBackgroundTheme(currentLevel) !== 'canopy') {
        const isNeonReef = currentLevelArt.background === 'neonReef';
        if (!scene.environmentProps || scene.environmentPropsLevel !== currentLevel) {
            (scene.environmentProps || []).forEach(prop => prop.destroy());
            scene.environmentPropsLevel = currentLevel;
            const key = currentLevel === 5 ? 'mineralRock' : currentLevel === 9 ? 'abyssalRib'
                : currentLevel === 10 ? 'stormRing' : currentLevel === 11 ? 'duneHelm'
                : isNeonReef ? 'reefBloom' : 'wreckageHull';
            const propShape = key === 'abyssalRib' || key === 'duneHelm' ? 'tall'
                : key === 'stormRing' || key === 'reefBloom' ? 'square' : 'wide';
            scene.environmentProps = [0, 1, 2, 3].map(i => scene.add.image(
                i * 240, 90 + (i % 3) * 180, key).setDisplaySize(
                    propShape === 'tall' ? 80 + i * 18 : propShape === 'square' ? 88 + i * 22 : 110 + i * 24,
                    propShape === 'tall' ? 108 + i * 24 : propShape === 'square' ? 88 + i * 22 : 65 + i * 12)
                .setDepth(-0.5).setScrollFactor(0).setAlpha(0.16 + i * 0.025));
        }
        scene.environmentProps.forEach((prop, i) => {
            const speed = frameDelta * (0.013 + i * 0.005) * boostMul;
            if (isVerticalScroll()) {
                prop.y += speed;
                if (prop.y > 720) prop.y = -120;
            } else {
                prop.x -= speed;
                if (prop.x < -160) prop.x = 960;
            }
            // Neon Reef: blooms ride the current with a slow vertical surge.
            if (isNeonReef) prop.y += Math.sin(time * 0.001 + i * 1.7) * frameDelta * 0.008;
            prop.rotation += frameDelta * 0.000015 * (i % 2 ? 1 : -1);
        });
    } else if (scene.environmentProps) {
        scene.environmentProps.forEach(prop => prop.destroy());
        scene.environmentProps = null;
    }

    // Scenery mid-layer (selected levels): one slow full-frame drift layer.
    const sceneryKey = currentLevelArt && currentLevelArt.scenery;
    if (sceneryKey) {
        if (!scene.sceneryLayer || scene.sceneryLayerLevel !== currentLevel) {
            if (scene.sceneryLayer) scene.sceneryLayer.destroy();
            scene.sceneryLayerLevel = currentLevel;
            scene.sceneryLayer = scene.add.image(400, 300, sceneryKey)
                .setDisplaySize(960, 720).setDepth(-0.5).setScrollFactor(0).setAlpha(0.9);
        }
        scene.sceneryLayer.x = 400 + Math.sin(time * 0.00002) * 40;
    } else if (scene.sceneryLayer) {
        scene.sceneryLayer.destroy();
        scene.sceneryLayer = null;
    }

    // Move cached images rather than rebuilding cloud geometry every frame.
    if (nebulaGraphics) {
        const openingStage = currentLevel <= 3;
        const drift = time * (openingStage ? 0.00012 : 0.000025);
        // The far cliffs rise and fall slightly as the camera follows the pilot.
        const canyonParallax = currentLevel === 2 ? (450 - scene.cameras.main.scrollY) * 0.064 : 0;
        nebulaGraphics.setPosition(400 + Math.sin(drift) * (openingStage ? 33 : 65),
            300 + Math.cos(drift * 0.7) * (openingStage ? 16 : 45) + canyonParallax);
        nebulaGraphics.setRotation(currentLevel === 3 ? Math.sin(drift * 0.6) * 0.028 : 0);
    }
    if (scene.distantPlanet) {
        const ringed = currentLevel === 1;
        scene.distantPlanet.setPosition(625 + Math.sin(time * (ringed ? -0.000095 : 0.000018)) * 12,
            180 + Math.cos(time * (ringed ? 0.000074 : 0.000014)) * 8);
        scene.distantPlanet.setAlpha(isVerticalScroll() ? 0.35 : 0.8);
    }

    starLayers.forEach((layer, layerIndex) => {
        layer.gfx.clear();
        const speed = layer.speed * boostMul * frameDelta;
        const vertical = isVerticalScroll();
        layer.stars.forEach((star, i) => {
            if (vertical) {
                // Fly "up" → stars stream downward.
                star.y += speed * (1 + (i % 3) * 0.08);
                if (star.y > 610) star.y = -10;
                if (currentLevel === 3) {
                    // Bend the streaming dust gently across the violet shear.
                    star.x += speed * 0.18 * Math.sin(star.y * 0.009 + layerIndex * 0.5);
                    if (star.x < -10) star.x += 820;
                    if (star.x > 810) star.x -= 820;
                }
            } else {
                star.x -= speed * (1 + (i % 3) * 0.08);
                if (star.x < -10) star.x = 810;
            }
            const twinkle = 0.78 + Math.sin(time * 0.0015 + star.twinkle * 12 + layerIndex) * 0.22;
            layer.gfx.fillStyle(layer.color, layer.alpha * twinkle);
            const size = layer.size * (layerIndex === 3 && (i % 5 === 0) ? 1.4 : 1);
            if (currentLevel === 2) {
                // Windblown dust glides past the cliffs at four different depths.
                const y = star.y + Math.sin(time * 0.0008 + star.twinkle * 12) * (2 + layerIndex);
                layer.gfx.fillEllipse(star.x, y, size * 1.7, size * 0.8);
                return;
            }
            layer.gfx.fillCircle(star.x, star.y, size * 0.5);
            if (layerIndex === 3) {
                for (let ring = 3; ring >= 1; ring--) {
                    layer.gfx.fillStyle(layer.color, layer.alpha * twinkle * 0.025 / ring);
                    layer.gfx.fillCircle(star.x, star.y, size * ring * 0.7);
                }
                if (boostIntensity > 0.15) {
                    layer.gfx.lineStyle(size * 0.5, layer.color, boostIntensity * 0.3);
                    layer.gfx.lineBetween(star.x, star.y,
                        star.x + (vertical ? 0 : boostIntensity * 22),
                        star.y - (vertical ? boostIntensity * 22 : 0));
                }
            }
            if (layerIndex >= 2 && i % 7 === 0) {
                layer.gfx.fillStyle(layer.color, layer.alpha * twinkle * 0.35);
                if (vertical) {
                    layer.gfx.fillRect(star.x, star.y - 1, 1, size + 3);
                } else {
                    layer.gfx.fillRect(star.x - 1, star.y, size + 3, 1);
                }
            }
        });
    });
}

function flashVignette(scene, color, strength) {
    if (!vignette) return;
    vignette.setFillStyle(color, Phaser.Math.Clamp(strength || 0.3, 0.05, 0.7));
    vignette.setAlpha(1);
    scene.tweens.killTweensOf(vignette);
    scene.tweens.add({
        targets: vignette,
        alpha: 0,
        duration: 280,
        ease: 'Quad.easeOut'
    });
}

function formatRunTime(ms) {
    const clampedMs = Math.max(0, Math.floor(ms));
    const minutes = Math.floor(clampedMs / 60000);
    const seconds = Math.floor((clampedMs % 60000) / 1000);
    const centiseconds = Math.floor((clampedMs % 1000) / 10);
    return padLeft(minutes, 2, '0') + ':' +
        padLeft(seconds, 2, '0') + '.' +
        padLeft(centiseconds, 2, '0');
}

function padLeft(value, minLength, fillChar) {
    let text = String(value);
    while (text.length < minLength) {
        text = fillChar + text;
    }
    return text;
}

function padRight(value, minLength, fillChar) {
    let text = String(value);
    while (text.length < minLength) {
        text += fillChar;
    }
    return text;
}

function getLeaderboardScopes() {
    return getEffectiveLevelDefs().filter(level => !level.bonus)
        .map(level => 'level-' + level.id).concat('campaign');
}

function leaderboardScopeBase(scope) {
    return String(scope || 'campaign').toLowerCase().replace(/-(easy|normal|hard)$/, '');
}

function parseLeaderboardDifficulty(scope) {
    const cleaned = String(scope || '').toLowerCase();
    if (cleaned.endsWith('-easy')) return 'easy';
    if (cleaned.endsWith('-hard')) return 'hard';
    return 'normal';
}

function sanitizeLeaderboardScope(value) {
    const match = /^(campaign|level-[1-9]\d*)(?:-(easy|normal|hard))?$/.exec(String(value || 'campaign').toLowerCase());
    if (!match) return 'campaign';
    const diff = match[2];
    if (!diff || diff === 'normal') return match[1];
    return match[1] + '-' + diff;
}

function makeLeaderboardScope(base, difficulty) {
    const rawBase = leaderboardScopeBase(base);
    const validBase = /^(campaign|level-[1-9]\d*)$/.test(rawBase) ? rawBase : 'campaign';
    const diff = parseDifficultyModeName(difficulty) || 'normal';
    if (diff === 'easy' || diff === 'hard') return validBase + '-' + diff;
    return validBase;
}

function getLevelLeaderboardScope(levelId, difficulty) {
    const max = Math.max(1, totalLevels());
    const level = Phaser.Math.Clamp(Math.floor(Number(levelId) || 1), 1, max);
    return makeLeaderboardScope('level-' + level, difficulty || getDifficultyMode());
}

function getLeaderboardScopeLabel(scope) {
    const base = leaderboardScopeBase(scope);
    return base === 'campaign' ? 'CAMPAIGN' : 'LEVEL ' + base.slice('level-'.length);
}

function formatLeaderboardTitle(scope, difficulty) {
    const mode = formatDifficultyModeName(difficulty || parseLeaderboardDifficulty(scope));
    return mode + ' · ' + getLeaderboardScopeLabel(scope);
}

function getLocalLeaderboard(scope = 'campaign') {
    const normalizedScope = sanitizeLeaderboardScope(scope);
    try {
        const raw = window.localStorage.getItem(getVersionedLeaderboardKey(normalizedScope));
        const entries = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(entries)) return [];

        return entries
            .map(entry => normalizeLeaderboardEntry({ ...entry, scope: normalizedScope }))
            .filter(Boolean)
            .sort(compareLeaderboardEntries)
            .slice(0, LEADERBOARD_LIMIT);
    } catch (err) {
        return [];
    }
}

function saveLocalLeaderboard(entries, scope = 'campaign') {
    try {
        window.localStorage.setItem(
            getVersionedLeaderboardKey(scope),
            JSON.stringify(entries)
        );
    } catch (err) {
        // Private browsing or storage quotas should not block the result screen.
    }
}

function getVersionedLeaderboardKey(scope = 'campaign') {
    const normalizedScope = sanitizeLeaderboardScope(scope);
    const base = LOCAL_LEADERBOARD_KEY + ':' + GAME_VERSION;
    return normalizedScope === 'campaign' ? base : base + ':' + normalizedScope;
}

function getSavedPlayerName() {
    try {
        return window.localStorage.getItem(PLAYER_NAME_KEY) || '';
    } catch (err) {
        return '';
    }
}

function savePlayerName(name) {
    try {
        window.localStorage.setItem(PLAYER_NAME_KEY, name);
    } catch (err) {
        // Optional convenience only.
    }
}

function getPersonalBestId(scope, difficulty, name) {
    return [
        GAME_VERSION,
        sanitizeLeaderboardScope(scope),
        parseDifficultyModeName(difficulty) || 'normal',
        sanitizePlayerName(name).toLowerCase()
    ].join('|');
}

function legacyPersonalBestId(scope, difficulty, name) {
    return [
        GAME_VERSION,
        sanitizeLeaderboardScope(scope),
        parseDifficultyModeName(difficulty) || 'normal',
        'standard',
        sanitizePlayerName(name).toLowerCase()
    ].join('|');
}

function getPersonalBestScore(scope, difficulty, name) {
    try {
        const scores = JSON.parse(window.localStorage.getItem(PERSONAL_BEST_KEY) || '{}');
        const current = Number(scores[getPersonalBestId(scope, difficulty, name)]);
        const legacy = Number(scores[legacyPersonalBestId(scope, difficulty, name)]);
        const values = [current, legacy].filter((value) => Number.isFinite(value) && value >= 0);
        return values.length ? Math.round(Math.max.apply(null, values)) : 0;
    } catch (err) {
        return 0;
    }
}

function recordPersonalBestScore(scope, difficulty, name, resultScore) {
    const best = Math.max(0, getPersonalBestScore(scope, difficulty, name), Math.round(Number(resultScore) || 0));
    try {
        const scores = JSON.parse(window.localStorage.getItem(PERSONAL_BEST_KEY) || '{}');
        scores[getPersonalBestId(scope, difficulty, name)] = best;
        window.localStorage.setItem(PERSONAL_BEST_KEY, JSON.stringify(scores));
    } catch (err) {
        // Personal best display remains available for this result if storage is blocked.
    }
    return best;
}

function createPilotNameInput(scene, gameX, gameY, gameWidth) {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = getSavedPlayerName() || 'Pilot';
    input.maxLength = 14;
    input.autocomplete = 'nickname';
    input.autocapitalize = 'words';
    input.spellcheck = false;
    input.id = 'pilot-name-input';
    input.className = 'novawing-results-input';
    input.setAttribute('aria-label', 'Pilot name');
    Object.assign(input.style, {
        position: 'fixed',
        zIndex: '1000',
        boxSizing: 'border-box',
        border: '2px solid #66f6ff',
        borderRadius: '4px',
        outline: 'none',
        background: '#081225',
        color: '#ffffff',
        fontFamily: 'monospace', resolution: 2,
        fontWeight: '700',
        textAlign: 'center',
        boxShadow: '0 0 14px rgba(102, 246, 255, .25)',
        touchAction: 'manipulation'
    });
    const stopGameKey = event => event.stopPropagation();
    input.addEventListener('keydown', stopGameKey);
    input.addEventListener('keyup', stopGameKey);
    document.body.appendChild(input);

    const position = () => {
        if (!game.canvas || !input.isConnected) return;
        const rect = game.canvas.getBoundingClientRect();
        const scaleX = rect.width / 800;
        const scaleY = rect.height / 600;
        const inputHeight = Math.max(30, 34 * scaleY);
        input.style.left = (rect.left + (gameX - gameWidth / 2) * scaleX) + 'px';
        input.style.top = (rect.top + gameY * scaleY - inputHeight / 2) + 'px';
        input.style.width = (gameWidth * scaleX) + 'px';
        input.style.height = inputHeight + 'px';
        input.style.fontSize = Math.max(16, 18 * Math.min(scaleX, scaleY)) + 'px';
    };
    const destroy = () => {
        window.removeEventListener('resize', position);
        input.removeEventListener('keydown', stopGameKey);
        input.removeEventListener('keyup', stopGameKey);
        if (input.parentNode) input.parentNode.removeChild(input);
    };
    const setVisible = visible => {
        input.style.display = visible ? '' : 'none';
        input.style.pointerEvents = visible ? 'auto' : 'none';
        if (!visible) input.blur();
        else position();
    };
    window.addEventListener('resize', position);
    position();
    return { input, destroy, setVisible, position };
}

function sanitizePlayerName(value) {
    const cleaned = String(value || '')
        .replace(/[^\w .-]/g, '')
        .trim()
        .slice(0, 14);

    return cleaned || 'Pilot';
}

function sanitizeGameVersion(value) {
    const cleaned = String(value || '')
        .replace(/[^\w.-]/g, '')
        .trim()
        .slice(0, 24);

    return cleaned || GAME_VERSION;
}

function normalizeLeaderboardEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;

    const scope = sanitizeLeaderboardScope(entry.scope);
    const timeMs = Math.round(Number(entry.timeMs));
    const entryScore = Math.round(Number(entry.score));
    const kills = Math.round(Number(entry.kills));
    const accuracy = Math.round(Number(entry.accuracy));

    if (!Number.isFinite(timeMs) || timeMs <= 0) return null;
    if (!Number.isFinite(entryScore) || entryScore < 0) return null;
    if (!Number.isFinite(kills) || kills < 0) return null;
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) return null;

    return {
        id: typeof entry.id === 'string' && entry.id ? entry.id : Date.now() + '-' + Math.random().toString(16).slice(2),
        version: sanitizeGameVersion(entry.version || GAME_VERSION),
        scope,
        name: sanitizePlayerName(entry.name),
        timeMs,
        score: entryScore,
        kills,
        accuracy,
        continues: Math.max(0, Math.min(3, Math.round(Number(entry.continues) || 0))),
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString()
    };
}

function compareLeaderboardEntries(a, b) {
    if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
    if (a.score !== b.score) return b.score - a.score;
    if (a.kills !== b.kills) return b.kills - a.kills;
    return String(a.createdAt).localeCompare(String(b.createdAt));
}

function recordLocalLeaderboard(entry, scope = entry && entry.scope) {
    const normalizedScope = sanitizeLeaderboardScope(scope);
    const currentEntries = getLocalLeaderboard(normalizedScope);
    const savedEntry = normalizeLeaderboardEntry({
        id: Date.now() + '-' + Math.random().toString(16).slice(2),
        version: GAME_VERSION,
        scope: normalizedScope,
        name: entry.name,
        timeMs: entry.timeMs,
        score: entry.score,
        kills: entry.kills,
        accuracy: entry.accuracy,
        continues: entry.continues || 0,
        createdAt: new Date().toISOString()
    });
    if (!savedEntry) return { rank: null, entries: currentEntries };

    const sorted = currentEntries.concat(savedEntry).sort(compareLeaderboardEntries);
    const rank = sorted.findIndex(candidate => candidate.id === savedEntry.id) + 1;
    const entries = sorted.slice(0, LEADERBOARD_LIMIT);
    saveLocalLeaderboard(entries, normalizedScope);

    return { rank, entries };
}

function loadLeaderboardFromServer(scope = 'campaign') {
    const normalizedScope = sanitizeLeaderboardScope(scope);
    if (leaderboardLoadPromises.has(normalizedScope)) {
        return leaderboardLoadPromises.get(normalizedScope);
    }

    if (!window.fetch) {
        const entries = getLocalLeaderboard(normalizedScope);
        return Promise.resolve({ scope: normalizedScope, entries, online: false });
    }

    const loadPromise = fetch(getLeaderboardUrl(normalizedScope), {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
    })
        .then(response => {
            if (!response.ok) throw new Error('Leaderboard unavailable');
            return response.json();
        })
        .then(payload => {
            const entries = normalizeLeaderboardEntries(payload.entries, normalizedScope);
            return { scope: normalizedScope, entries, online: true };
        })
        .catch(() => {
            const entries = getLocalLeaderboard(normalizedScope);
            return { scope: normalizedScope, entries, online: false };
        });

    leaderboardLoadPromises.set(normalizedScope, loadPromise);
    loadPromise.finally(() => leaderboardLoadPromises.delete(normalizedScope));
    return loadPromise;
}

function getLeaderboardUrl(scope = 'campaign') {
    return LEADERBOARD_API_URL + '?version=' + encodeURIComponent(GAME_VERSION) +
        '&scope=' + encodeURIComponent(sanitizeLeaderboardScope(scope));
}

function startScopedRunOnServer(scope) {
    const state = {
        scope: sanitizeLeaderboardScope(scope),
        runId: null,
        tokenPromise: null,
        completePromise: null,
        officialTimeMs: null
    };

    if (!window.fetch) {
        state.tokenPromise = Promise.resolve(null);
        return state;
    }

    state.tokenPromise = fetch(RUN_API_URL, {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ version: GAME_VERSION, scope: state.scope })
    })
        .then(response => {
            if (!response.ok) throw new Error('Run token unavailable');
            return response.json();
        })
        .then(payload => {
            state.runId = typeof payload.runId === 'string' ? payload.runId : null;
            return state.runId;
        })
        .catch(() => {
            state.runId = null;
            return null;
        });

    return state;
}

function getRunAccuracy() {
    return shotsFired > 0
        ? Math.min(100, Math.round((shotsHit / shotsFired) * 100))
        : 0;
}

function getLevelRunAccuracy() {
    const fired = Math.max(0, shotsFired - levelStartShotsFired);
    const hits = Math.max(0, shotsHit - levelStartShotsHit);
    return fired > 0 ? Math.min(100, Math.round((hits / fired) * 100)) : 0;
}

function completeScopedRunOnServer(state, stats = {}) {
    if (!state) return Promise.resolve(null);
    if (state.completePromise) return state.completePromise;
    state.officialTimeMs = null;

    if (!window.fetch) {
        state.completePromise = Promise.resolve(null);
        return state.completePromise;
    }

    const tokenPromise = state.tokenPromise || Promise.resolve(state.runId);
    const score = Math.round(Number(stats.score));
    const kills = Math.round(Number(stats.kills));
    const accuracy = Math.round(Number(
        Number.isFinite(stats.accuracy) ? stats.accuracy : getRunAccuracy()
    ));

    state.completePromise = tokenPromise
        .then(runId => {
            if (!runId) return null;
            if (state.runId && runId !== state.runId) return null;

            return fetch(RUN_API_URL, {
                method: 'PATCH',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    version: GAME_VERSION,
                    scope: state.scope,
                    runId,
                    score,
                    kills,
                    accuracy,
                    continues: stats.continues || 0
                })
            }).then(response => ({ response, runId }));
        })
        .then(result => {
            if (!result || !result.response) return null;
            if (!result.response.ok) throw new Error('Run completion unavailable');
            return result.response.json().then(payload => ({
                ...payload,
                runId: typeof payload.runId === 'string' ? payload.runId : result.runId
            }));
        })
        .then(payload => {
            if (!payload) return null;

            const officialTimeMs = Math.round(Number(payload.timeMs));
            if (Number.isFinite(officialTimeMs) && officialTimeMs > 0) {
                state.officialTimeMs = officialTimeMs;
            }

            return payload;
        })
        .catch(() => null);

    return state.completePromise;
}

function normalizeLeaderboardEntries(entries, scope = 'campaign') {
    const normalizedScope = sanitizeLeaderboardScope(scope);
    if (!Array.isArray(entries)) return [];
    return entries
        .map(entry => normalizeLeaderboardEntry({ ...entry, scope: normalizedScope }))
        .filter(Boolean)
        .sort(compareLeaderboardEntries)
        .slice(0, LEADERBOARD_LIMIT);
}

function submitLeaderboard(entry, state) {
    const sessionGen = runtimeSessionGen;
    const scope = sanitizeLeaderboardScope((state && state.scope) || entry.scope);
    const scopedEntry = { ...entry, scope };
    if (!window.fetch) {
        const result = recordLocalLeaderboard(scopedEntry, scope);
        result.online = false;
        return Promise.resolve(result);
    }

    const completionPromise = state && state.completePromise
        ? state.completePromise
        : completeScopedRunOnServer(state, scopedEntry);

    return completionPromise.then(completion => {
        if (sessionGen !== runtimeSessionGen) {
            return { rank: null, entries: [], entry: scopedEntry, online: false };
        }
        if (!completion) {
            const result = recordLocalLeaderboard(scopedEntry, scope);
            result.online = false;
            return result;
        }

        // Prefer server-locked stats from run completion; name still comes from the player.
        const verifiedEntry = mergeCompletionStats(scopedEntry, completion);
        const runId = typeof completion.runId === 'string' && completion.runId
            ? completion.runId
            : (state && state.runId);

        return fetch(LEADERBOARD_API_URL, {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(createLeaderboardPayload(verifiedEntry, runId, scope))
        })
            .then(response => {
                if (!response.ok) throw new Error('Score submission failed');
                return response.json();
            })
            .then(payload => {
                const entries = normalizeLeaderboardEntries(payload.entries, scope);
                if (sessionGen === runtimeSessionGen) {
                    saveLocalLeaderboard(entries, scope);
                }
                return {
                    rank: Number(payload.rank) || null,
                    entries,
                    entry: normalizeLeaderboardEntry(payload.entry),
                    online: true
                };
            })
            .catch(() => {
                if (sessionGen !== runtimeSessionGen) {
                    return { rank: null, entries: [], entry: verifiedEntry, online: false };
                }
                const result = recordLocalLeaderboard(verifiedEntry, scope);
                result.online = false;
                return result;
            });
    });
}

function mergeCompletionStats(entry, completion) {
    const officialTimeMs = Math.round(Number(completion.timeMs));
    const officialScore = Math.round(Number(completion.score));
    const officialKills = Math.round(Number(completion.kills));
    const officialAccuracy = Math.round(Number(completion.accuracy));

    return {
        ...entry,
        timeMs: Number.isFinite(officialTimeMs) && officialTimeMs > 0
            ? officialTimeMs
            : entry.timeMs,
        score: Number.isFinite(officialScore) ? officialScore : entry.score,
        kills: Number.isFinite(officialKills) ? officialKills : entry.kills,
        accuracy: Number.isFinite(officialAccuracy) ? officialAccuracy : entry.accuracy,
        continues: Number(completion.continues) || 0
    };
}

function createLeaderboardPayload(entry, runId, scope = entry && entry.scope) {
    // Combat stats are locked on the run row; only name + token are needed to post.
    return {
        name: entry.name,
        version: GAME_VERSION,
        scope: sanitizeLeaderboardScope(scope),
        runId
    };
}

function formatPosterTime(ms) {
    return formatRunTime(ms).replace(/^0(?=\d:)/, '');
}

function formatGapLabel(deltaMs) {
    const tenths = Math.round(Math.abs(Number(deltaMs) || 0) / 100) / 10;
    return tenths.toFixed(1).replace(/\.0$/, '') + 's';
}

function titleCaseWords(value) {
    return String(value || '').toLowerCase().replace(/(^|[^a-z0-9])([a-z])/g, function (match, sep, letter) {
        return sep + letter.toUpperCase();
    });
}

function leaderboardStageName(scope) {
    const base = leaderboardScopeBase(scope);
    if (base === 'campaign') return 'The campaign';
    const level = Number(base.slice('level-'.length));
    const def = typeof getLevelDef === 'function' ? getLevelDef(level) : null;
    if (def && def.name) return titleCaseWords(def.name);
    return 'Level ' + level;
}

function formatUnclaimedMessage(scope) {
    return leaderboardStageName(scope) + ' is unclaimed. The first clear holds it.';
}

function formatChallengeTarget(scope) {
    const meta = getDifficultyModeMetadata(parseLeaderboardDifficulty(scope));
    const mode = meta && meta.label ? meta.label : 'Hotshot';
    if (leaderboardScopeBase(scope) === 'campaign') return 'the ' + mode + ' campaign';
    return mode + ' ' + leaderboardStageName(scope);
}

function formatRecordGap(timeMs, holder) {
    if (!holder || !Number.isFinite(Number(holder.timeMs))) {
        return 'You would be the first to hold this.';
    }
    const delta = Number(timeMs) - Number(holder.timeMs);
    if (delta <= -100) {
        return 'You took the record. ' + formatGapLabel(delta) + ' faster than ' + holder.name + '.';
    }
    if (delta >= 100) {
        return formatGapLabel(delta) + ' behind ' + holder.name + '.';
    }
    return 'Tied with ' + holder.name + ' on time.';
}

function formatShareChallenge(entry, holder, shareUrl) {
    const url = shareUrl || (typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '');
    const target = formatChallengeTarget(entry.scope);
    const time = formatPosterTime(entry.timeMs);
    const holderTime = holder && Number(holder.timeMs);
    let sentence;
    if (holder && Number.isFinite(holderTime) && Number(entry.timeMs) < holderTime) {
        sentence = 'I took ' + target + ' from ' + holder.name + '. ' + time + '.';
    } else if (!holder || !Number.isFinite(holderTime) || Number(entry.timeMs) <= holderTime) {
        sentence = 'I hold ' + target + ' in ' + time + '. Beat it.';
    } else {
        sentence = 'I finished ' + target + ' in ' + time + '. ' + holder.name +
            ' holds it in ' + formatPosterTime(holderTime) + '.';
    }
    return url ? sentence + ' ' + url : sentence;
}

function formatContinueLabel(entry) {
    const count = Number(entry && entry.continues) || 0;
    return count > 0 ? count + (count === 1 ? ' CONTINUE' : ' CONTINUES') : '';
}

function formatRivalLines(entries) {
    return entries.map((entry, index) => {
        return padLeft(index + 2, 2, ' ') + '. ' +
            padRight(entry.name, 14, ' ') + '  ' +
            formatRunTime(entry.timeMs) + '  ' +
            (formatContinueLabel(entry) || padLeft(entry.score, 5, ' ') + ' pts');
    });
}

function formatCompactRivalLines(entries) {
    return entries.map((entry, index) =>
        padLeft(index + 2, 2, ' ') + '. ' +
        padRight(String(entry.name || '').slice(0, entry.continues ? 8 : 12), entry.continues ? 8 : 12, ' ') + '  ' +
        formatPosterTime(entry.timeMs) + (entry.continues ? ' ' + formatContinueLabel(entry) : ''));
}

function formatOpeningRecordLine(poster) {
    if (!poster || poster.kind === 'unclaimed' || !poster.entry) {
        return formatDifficultyModeName(poster && poster.difficulty) + '  UNCLAIMED';
    }
    const name = String(poster.entry.name || '').toUpperCase();
    const time = formatPosterTime(poster.entry.timeMs) + (poster.entry.continues ? ' · ' + formatContinueLabel(poster.entry) : '');
    if (poster.kind === 'campaign') return 'CAMPAIGN  ' + time + '  ' + name;
    return 'RECORD  ' + time + '  ' + name;
}

function loadPosterRecord(difficulty) {
    const mode = parseDifficultyModeName(difficulty) || 'normal';
    const campaignScope = makeLeaderboardScope('campaign', mode);
    const levelScope = makeLeaderboardScope('level-1', mode);
    return loadLeaderboardFromServer(campaignScope).then(campaign => {
        const campaignTop = campaign.entries && campaign.entries[0];
        if (campaignTop) {
            return { kind: 'campaign', scope: campaignScope, entry: campaignTop, difficulty: mode };
        }
        return loadLeaderboardFromServer(levelScope).then(level => {
            const levelTop = level.entries && level.entries[0];
            if (levelTop) {
                return { kind: 'level', scope: levelScope, entry: levelTop, difficulty: mode };
            }
            return { kind: 'unclaimed', scope: levelScope, entry: null, difficulty: mode };
        });
    }).catch(() => ({ kind: 'unclaimed', scope: levelScope, entry: null, difficulty: mode }));
}

function showFloatingText(scene, x, y, message, color, options = {}) {
    // Ship-following toasts (pickups, shield breaks) would otherwise hang
    // half off the canvas when earned at the rails.
    const clampedX = Phaser.Math.Clamp(x, 70, 730);
    const text = scene.add.text(clampedX, y, message, {
        fontSize: '17px',
        fill: color,
        fontFamily: 'monospace', resolution: 2,
        stroke: '#050816',
        strokeThickness: 4
    }).setOrigin(0.5).setDepth(12);

    if (options.screenSpace) {
        text.setScrollFactor(0);
    }

    const risePx = Number.isFinite(options.risePx) ? options.risePx : 40;
    scene.tweens.add({
        targets: text,
        y: y - risePx,
        alpha: 0,
        scale: 1.12,
        duration: Number.isFinite(options.duration) ? options.duration : 900,
        ease: 'Sine.easeOut',
        onComplete: () => text.destroy()
    });
}

// One-line stage epitaph for the results card. Keyed by level id; unknown
// ids show nothing.
const LEVEL_LORE = {
    1: 'The void is not empty. It is only waiting for company.',
    2: 'Sable Maw carved this road. It tolls every ship that flies it.',
    3: 'Past the shear, up is the only way out.',
    4: 'The reef sings at night. Tonight it sings for you.',
    5: 'Ice, light, and things that hunt between them.',
    6: 'Someone prayed here once. The guns answered instead.',
    7: 'Every wreck down there was a pilot who almost made it home.',
    8: 'The battery hums in seven colors. Silence each one.',
    9: 'The relay still whispers to ships that died listening.',
    10: 'The spire throws lightning. Ride the gaps between strikes.',
    11: 'The dunes remember every crash. Walk softly.',
    12: 'The garden grows over the guns it swallowed.',
    13: 'The gate opens for the dead and the desperate.',
    14: 'Ash falls upward here. So does the tyrant.',
    15: 'Face the sun and do not blink.',
    16: 'Fast water, low branches, no brakes.',
    17: 'The foundry builds replacements faster than you can break them.'
};

function getLevelLore(levelId) {
    return LEVEL_LORE[levelId] || '';
}

function endLevel(title, color, options = {}) {
    continuePending = false;
    hideContinueOverlay();
    coopHud.forEach(hud => hud.marker.setVisible(false));
    if (projectileTrails) projectileTrails.clear();
    hideFirstRunTutorial();
    const continueToNext = Boolean(options.continueToNext);
    if (continueToNext) {
        if (awaitingNextLevel) return;
        awaitingNextLevel = true;
    } else {
        if (levelEnded) return;
        levelEnded = true;
    }
    levelTransitioning = false;
    clearPathDeadEndWarnings(this);

    if (this.enemySpawnEvent) this.enemySpawnEvent.remove(false);
    if (this.obstacleSpawnEvent) this.obstacleSpawnEvent.remove(false);
    if (this.powerupSpawnEvent) this.powerupSpawnEvent.remove(false);
    if (this.firstPowerupEvent) this.firstPowerupEvent.remove(false);
    clearWeaponRefreshEvent(this);
    if (sfx && sfx.setEngine) sfx.setEngine(0);
    this.physics.pause();

    // Drop boss HUD so it does not linger under the result panel (e.g. game over mid-boss).
    if (bossHealthBar) {
        bossHealthBar.destroy();
        bossHealthBar = null;
    }
    if (bossHealthFill) {
        bossHealthFill.destroy();
        bossHealthFill = null;
    }

    const accuracy = getRunAccuracy();
    const completionTimeMs = options.completionTimeMs || Math.max(0, playtestNow(this) - levelStartTime);
    const completed = Boolean(options.completed);
    levelCompleted = completed;
    const skipLeaderboard = Boolean(options.skipLeaderboard);
    const displayScope = sanitizeLeaderboardScope(options.scope || 'campaign');
    const displayScore = Number.isFinite(options.score) ? options.score : score;
    const displayKills = Number.isFinite(options.kills) ? options.kills : enemiesKilled;
    const displayAccuracy = Number.isFinite(options.accuracy) ? options.accuracy : accuracy;
    let playerName = completed && !skipLeaderboard
        ? sanitizePlayerName(getSavedPlayerName() || 'Pilot')
        : null;
    const resultDifficulty = getDifficultyMode();
    const displayScopeBase = leaderboardScopeBase(displayScope);
    let viewedDifficulty = parseLeaderboardDifficulty(displayScope) || resultDifficulty;
    const unrankedLine = formatUnrankedReasonLine();
    const checkingRecord = 'Checking the record...';
    const resultLine = continueToNext
        ? (skipLeaderboard ? unrankedLine : checkingRecord)
        : (completed && !skipLeaderboard
            ? checkingRecord
            : (completed || skipLeaderboard
                ? unrankedLine
                : 'Complete the boss fight to set a time'));
    let submittedEntry = null;
    let heldRecord = null;
    let heldRecordReady = false;
    const postedTimeMs = () => {
        const official = options.leaderboardState && options.leaderboardState.officialTimeMs;
        return Number.isFinite(official) && official > 0 ? official : completionTimeMs;
    };

    // Keep the results card glued to the viewport even on tall canyon levels.
    if (this.cameras && this.cameras.main) {
        this.cameras.main.setScroll(0, 0);
    }

    if (gamePaused) setPaused(this, false, { skipResumePhysics: true });

    const panel = this.add.rectangle(400, 300, 730, 560, 0x050814, 0.95);
    panel.setStrokeStyle(2, 0x8aa4ff, 0.75);
    panel.setDepth(10);
    panel.setScrollFactor(0);

    const titleText = this.add.text(400, 52, title, {
        fontSize: '34px',
        fill: color,
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);

    const resultLineText = this.add.text(400, 88, resultLine, {
        fontSize: '15px',
        fill: completed ? '#66f6ff' : '#aab2c8',
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);

    const formatResultStats = (timeMs) => [
        (completed ? 'TIME       ' : 'SURVIVED   ') + formatRunTime(timeMs),
        'KILLS      ' + displayKills,
        'SHOTS      ' + (continueToNext
            ? Math.max(0, shotsFired - levelStartShotsFired)
            : shotsFired),
        'ACCURACY   ' + displayAccuracy + '%',
        'WEAPON     ' + getWeaponName()
    ];
    const statsPanel = this.add.rectangle(218, 287, 310, 310, 0x091329, 0.88)
        .setStrokeStyle(1, 0x314d7a, 0.9).setDepth(11).setScrollFactor(0);
    const statsHeading = this.add.text(218, 151, 'RUN SUMMARY', {
        fontSize: '16px', fill: '#8aa4ff', fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0);
    const scoreText = this.add.text(218, 115, 'SCORE  ' + displayScore, {
        fontSize: '25px', fill: '#ffe66d', fontFamily: 'monospace', resolution: 2, fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0);
    const savedName = playerName || sanitizePlayerName(getSavedPlayerName() || 'Pilot');
    const previousBest = getPersonalBestScore(displayScopeBase, resultDifficulty, savedName);
    const eligibleResultScore = completed && !leaderboardDebugTainted ? displayScore : 0;
    if (completed && skipLeaderboard && !leaderboardDebugTainted && !coopEnabled) {
        recordPersonalBestScore(displayScopeBase, resultDifficulty, savedName, displayScore);
    }
    const personalBestText = this.add.text(218, 178, 'PERSONAL BEST  ' + Math.max(previousBest, eligibleResultScore), {
        fontSize: '14px', fill: '#66f6ff', fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0);
    const statsText = this.add.text(92, 207, formatResultStats(completionTimeMs), {
        fontSize: '16px',
        fill: '#c7ddff',
        fontFamily: 'monospace', resolution: 2,
        align: 'left'
    }).setOrigin(0, 0).setDepth(12).setScrollFactor(0).setLineSpacing(7);

    const difficultyHint = this.add.text(218, 370, formatDifficultyToggleLabel(), {
        fontSize: '14px',
        fill: difficultyModeFill(),
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);
    difficultyHint.setInteractive({ useHandCursor: true });

    const loreText = completed && getLevelLore(currentLevel) ? this.add.text(400, 404, getLevelLore(currentLevel), {
        fontSize: '13px',
        fill: '#9fb4d8',
        fontFamily: 'monospace', resolution: 2,
        align: 'center',
        wordWrap: { width: 640 }
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0) : null;

    const refreshResultModeLines = () => {
        difficultyHint.setText('<  MODE: ' + formatDifficultyModeName() + '  >');
        difficultyHint.setFill(difficultyModeFill());
        if (!continueToNext && resultLineText && resultLineText.active) {
            if (coopEnabled) {
                resultLineText.setText('Local co-op run — leaderboard and personal best disabled');
                return;
            }
            if (completed && !skipLeaderboard && heldRecordReady) {
                resultLineText.setText(formatRecordGap(postedTimeMs(), heldRecord));
                return;
            }
            resultLineText.setText(completed
                ? (skipLeaderboard ? unrankedLine : resultLine)
                : 'Complete the boss fight to set a time');
        }
    };
    difficultyHint.on('pointerdown', () => {
        cycleDifficultyMode(1);
        viewedDifficulty = getDifficultyMode();
        refreshResultModeLines();
        selectLeaderboardScope(selectedLeaderboardScope);
    });
    refreshResultModeLines();

    const leaderboardPanel = this.add.rectangle(555, 287, 335, 310, 0x091329, 0.88)
        .setStrokeStyle(1, 0x314d7a, 0.9).setDepth(11).setScrollFactor(0);
    const leaderboardTitle = this.add.text(555, 151, formatLeaderboardTitle(displayScope, viewedDifficulty) + ' FASTEST', {
        fontSize: '15px',
        fill: '#ffffff',
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);

    let selectedLeaderboardScope = displayScopeBase;
    const leaderboardChampion = this.add.text(555, 204, '', {
        fontSize: '16px',
        fill: '#ffe66d',
        fontFamily: 'monospace', resolution: 2,
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: 300 }
    }).setOrigin(0.5, 0).setDepth(12).setScrollFactor(0);
    const compactBoard = shouldShowTouchControls();
    const leaderboardText = this.add.text(408, 248, '', {
        fontSize: compactBoard ? '15px' : '12px',
        fill: '#c7ddff',
        fontFamily: 'monospace', resolution: 2,
        align: 'left'
    }).setOrigin(0, 0).setDepth(11).setScrollFactor(0).setLineSpacing(3);
    const renderResultBoard = (entries, scope) => {
        if (!leaderboardChampion.scene) return;
        if (!entries.length) {
            leaderboardChampion.setStyle({
                fontFamily: 'monospace', fontSize: '13px', fontStyle: 'normal', fill: '#c7ddff', align: 'center'
            });
            if (leaderboardChampion.setWordWrapWidth) leaderboardChampion.setWordWrapWidth(300);
            leaderboardChampion.setText(formatUnclaimedMessage(scope));
            leaderboardText.setText('');
            return;
        }
        const top = entries[0];
        leaderboardChampion.setStyle({
            fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', fill: '#ffe66d', align: 'center'
        });
        if (leaderboardChampion.setWordWrapWidth) leaderboardChampion.setWordWrapWidth(300);
        leaderboardChampion.setText(formatPosterTime(top.timeMs) + '\n' + String(top.name || '').toUpperCase() + '\n' + top.kills + ' kills' + (top.continues ? ' · ' + formatContinueLabel(top) : ''));
        leaderboardText.setText((compactBoard
            ? formatCompactRivalLines(entries.slice(1, 7))
            : formatRivalLines(entries.slice(1))).join('\n'));
        leaderboardText.setY(leaderboardChampion.y + leaderboardChampion.height + 8);
    };

    const tabScopes = getLeaderboardScopes();
    const tabLeft = 400;
    const tabRight = 710;
    const resultTabsPerRow = Math.ceil(tabScopes.length / 2);
    const tabDefs = tabScopes.map((scope, index) => {
        const tabRow = Math.floor(index / resultTabsPerRow);
        const tabCol = index % resultTabsPerRow;
        const t = resultTabsPerRow <= 1 ? 0.5 : tabCol / (resultTabsPerRow - 1);
        return {
            scope: scope,
            label: scope === 'campaign' ? 'CAMP' : 'L' + scope.slice('level-'.length),
            x: tabLeft + t * (tabRight - tabLeft),
            y: 170 + tabRow * 20
        };
    });
    const tabTexts = tabDefs.map(tab => {
        const text = this.add.text(tab.x, tab.y, tab.label, {
            fontSize: '13px',
            fill: tab.scope === displayScopeBase ? '#ffe66d' : '#8aa0c8',
            fontFamily: 'monospace', resolution: 2
        }).setOrigin(0.5).setDepth(11).setScrollFactor(0);
        text.setInteractive({ useHandCursor: true });
        return { ...tab, text };
    });

    const rateExtraLevel = completed && isExtraBonusLevel(currentLevel) && !isPlaytestBotSession();
    const selectLeaderboardScope = scope => {
        if (rateExtraLevel) return;
        selectedLeaderboardScope = leaderboardScopeBase(scope);
        const board = makeLeaderboardScope(selectedLeaderboardScope, viewedDifficulty);
        leaderboardTitle.setText(formatLeaderboardTitle(board, viewedDifficulty) + ' FASTEST');
        tabTexts.forEach(tab => {
            tab.text.setFill(tab.scope === selectedLeaderboardScope ? '#ffe66d' : '#8aa0c8');
        });
        loadLeaderboardFromServer(board).then(result => {
            if (!leaderboardChampion.scene || board !== result.scope) return;
            const entries = result.entries || [];
            if (!heldRecordReady && result.scope === displayScope && completed && !skipLeaderboard) {
                heldRecordReady = true;
                heldRecord = entries[0] || null;
                if (resultLineText.active) resultLineText.setText(formatRecordGap(postedTimeMs(), heldRecord));
            }
            if (makeLeaderboardScope(selectedLeaderboardScope, viewedDifficulty) !== result.scope) return;
            renderResultBoard(entries, result.scope);
        });
    };
    tabTexts.forEach(tab => {
        tab.text.on('pointerdown', () => selectLeaderboardScope(tab.scope));
    });

    const postedName = completed && !skipLeaderboard
        ? sanitizePlayerName(getSavedPlayerName() || 'Pilot')
        : '';
    const nameLabel = this.add.text(218, 430, postedName ? 'PILOT' : '', {
        fontSize: '13px', fill: '#8aa4ff', fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);
    const nameValue = this.add.text(218, 456, postedName ? postedName.toUpperCase() : '', {
        fontSize: '18px', fill: '#ffffff', fontFamily: 'monospace', resolution: 2, fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0);
    const postStatusText = this.add.text(218, 500, postedName ? 'POSTING SCORE...' : '', {
        fontSize: '15px', fill: '#66f6ff', fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0);

    const shareStatusText = this.add.text(555, 430, '', {
        fontSize: '14px',
        fill: '#66f6ff',
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);

    const shareText = this.add.text(555, 458, 'SHARE SCORE', {
        fontSize: '16px',
        fill: '#ffe66d',
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setVisible(false).setScrollFactor(0);
    shareText.setInteractive({ useHandCursor: true });
    shareText.on('pointerdown', () => {
        if (!submittedEntry) return;
        shareScoreResult(submittedEntry, resultLineText, heldRecord);
    });

    const isolatedTestingLevel = bonusTestingLevel || validationTestingLevel;
    const restartX = continueToNext || isolatedTestingLevel ? 275 : 400;
    const restartBg = this.add.rectangle(restartX, 558, 210, 42, 0x252d43, 1)
        .setStrokeStyle(2, 0x8aa4ff, 0.9).setDepth(11).setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
    const restartText = this.add.text(restartX, 558, 'RETRY', {
        fontSize: '18px', fill: '#c7ddff', fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(12).setScrollFactor(0).setInteractive({ useHandCursor: true });
    const actionText = this.add.text(525, 558, continueToNext ? 'NEXT LEVEL' : 'MAIN SCREEN', {
        fontSize: '18px',
        fill: continueToNext ? '#06121a' : '#c7ddff',
        fontFamily: 'monospace', resolution: 2
    }).setOrigin(0.5).setDepth(11).setScrollFactor(0);
    const actionBg = this.add.rectangle(525, 558, 210, 42, continueToNext ? 0x66f6ff : 0x252d43, 1)
        .setStrokeStyle(2, continueToNext ? 0x66f6ff : 0x8aa4ff, 1).setDepth(11).setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
    actionText.setDepth(12);
    actionText.setInteractive({ useHandCursor: true });
    actionBg.setVisible(continueToNext || Boolean(isolatedTestingLevel));
    actionText.setVisible(continueToNext || Boolean(isolatedTestingLevel));
    if (isolatedTestingLevel) {
        const returnToMain = () => {
            cleanupResults();
            bonusTestingLevel = null;
            validationTestingLevel = null;
            openingShownThisSession = false;
            this.scene.restart();
        };
        actionBg.on('pointerdown', returnToMain);
        actionText.on('pointerdown', returnToMain);
    }

    let cleanupResults = () => {};
    const restartScene = () => {
        cleanupResults();
        this.scene.restart();
    };
    let continued = false;
    const overlayNodes = [
        panel, titleText, resultLineText, difficultyHint, loreText, statsPanel, statsHeading, scoreText,
        personalBestText, statsText, leaderboardPanel, leaderboardTitle, leaderboardChampion, leaderboardText,
        nameLabel, nameValue, postStatusText, shareStatusText, shareText, restartBg, restartText, actionBg, actionText
    ];

    const goNext = () => {
        if (!continueToNext || continued || !awaitingNextLevel) return;
        continued = true;
        awaitingNextLevel = false;
        cleanupResults();
        overlayNodes.forEach(node => {
            if (node && node.destroy) node.destroy();
        });
        tabTexts.forEach(tab => {
            if (tab.text && tab.text.destroy) tab.text.destroy();
        });
        if (touchControls && touchControls.container) {
            touchControls.container.setVisible(true);
        }
        beginNextLevel.call(this);
    };

    const keyboard = this.input.keyboard;
    const onEnter = () => {
        if (continueToNext) goNext();
        else restartScene();
    };
    const onSpace = () => {
        goNext();
    };
    const onContinue = () => goNext();
    const onRestart = () => restartScene();

    cleanupResults = () => {
        resultsGamepadActions = null;
        if (keyboard) {
            keyboard.off('keydown-ENTER', onEnter);
            keyboard.off('keydown-SPACE', onSpace);
            keyboard.off('keydown-C', onContinue);
            keyboard.off('keydown-R', onRestart);
        }
    };
    this.events.once('shutdown', cleanupResults);
    resultsGamepadActions = {
        goNext: continueToNext ? goNext : null,
        restart: restartScene,
        isNameFocused: () => false
    };

    if (continueToNext) {
        actionText.on('pointerdown', goNext);
        actionBg.on('pointerdown', goNext);
        if (keyboard) {
            keyboard.on('keydown-ENTER', onEnter);
            keyboard.on('keydown-SPACE', onSpace);
            keyboard.on('keydown-C', onContinue);
            keyboard.on('keydown-R', onRestart);
        }
        if (isPlaytestBotSession()) {
            this.time.delayedCall(800, goNext);
        }
    } else {
        if (keyboard) {
            keyboard.on('keydown-R', onRestart);
            keyboard.on('keydown-ENTER', onEnter);
        }
    }
    restartText.on('pointerdown', restartScene);
    restartBg.on('pointerdown', restartScene);

    // Hide virtual controls under the end-game panel so taps hit continue/share.
    if (touchControls && touchControls.container) {
        touchControls.container.setVisible(false);
    }
    clearTouchActionState();

    const applySubmitResult = (result, fallbackEntry) => {
        if (!resultLineText.scene || !leaderboardChampion.scene) return;
        if (!result) {
            if (postStatusText.scene) postStatusText.setText('SAVED ON THIS DEVICE');
            return;
        }
        const rank = Number(result.rank);
        const rankedInTop = Number.isFinite(rank) && rank > 0 && rank <= LEADERBOARD_LIMIT;
        submittedEntry = result.entry || (fallbackEntry ? normalizeLeaderboardEntry(fallbackEntry) : null);
        if (submittedEntry && Number.isFinite(submittedEntry.timeMs) && submittedEntry.timeMs > 0) {
            statsText.setText(formatResultStats(submittedEntry.timeMs));
            personalBestText.setText('PERSONAL BEST  ' + getPersonalBestScore(
                displayScopeBase,
                resultDifficulty,
                submittedEntry.name
            ));
            if (nameValue.scene) nameValue.setText(String(submittedEntry.name || playerName).toUpperCase());
        }
        if (postStatusText.scene) {
            postStatusText.setText(rankedInTop
                ? (result.online ? 'ONLINE RANK #' : 'LOCAL RANK #') + rank
                : 'OUTSIDE TOP ' + LEADERBOARD_LIMIT);
        }
        if (makeLeaderboardScope(selectedLeaderboardScope, viewedDifficulty) === displayScope) {
            renderResultBoard(result.entries || [], displayScope);
        }
        shareText.setVisible(true);
    };

    if (rateExtraLevel) {
        tabTexts.forEach(tab => tab.text.setVisible(false));
        leaderboardChampion.setVisible(false);
        leaderboardText.setVisible(false);
        shareText.setVisible(false);
        leaderboardTitle.setText('LIKE THIS STAGE?');
        const voteName = sanitizePlayerName(getSavedPlayerName() || 'Pilot');
        const voteHint = this.add.text(555, 196, voteName.toUpperCase(), {
            fontSize: '14px', fill: '#8aa4ff', fontFamily: 'monospace', resolution: 2
        }).setOrigin(0.5).setDepth(12).setScrollFactor(0);
        const voteStatus = this.add.text(555, 400, 'Tap a thumb. Your name is saved with it.', {
            fontSize: '13px', fill: '#c7ddff', fontFamily: 'monospace', resolution: 2,
            align: 'center', wordWrap: { width: 280 }
        }).setOrigin(0.5).setDepth(12).setScrollFactor(0);
        const makeVoteButton = (y, label, vote) => {
            const bg = this.add.rectangle(555, y, 250, 52, 0x12445c, 1)
                .setStrokeStyle(2, 0x66f6ff, 0.9).setDepth(12).setScrollFactor(0)
                .setInteractive({ useHandCursor: true });
            const text = this.add.text(555, y, label, {
                fontSize: '18px', fill: '#eafcff', fontFamily: 'monospace', resolution: 2
            }).setOrigin(0.5).setDepth(13).setScrollFactor(0).setInteractive({ useHandCursor: true });
            return { bg, text, vote };
        };
        const upButton = makeVoteButton(258, 'THUMBS UP', 'up');
        const downButton = makeVoteButton(328, 'THUMBS DOWN', 'down');
        overlayNodes.push(voteHint, voteStatus, upButton.bg, upButton.text, downButton.bg, downButton.text);
        let votePending = false;
        const paintVoteButtons = choice => {
            [upButton, downButton].forEach(button => {
                const selected = button.vote === choice;
                button.bg.setFillStyle(selected ? (button.vote === 'up' ? 0x145c32 : 0x5c2430) : 0x12445c, 1);
                button.text.setFill(selected ? '#ffffff' : '#eafcff');
            });
        };
        paintVoteButtons(extraLevelVoteChoice(currentLevel, voteName));
        const castVote = vote => {
            if (votePending) return;
            votePending = true;
            voteStatus.setText('SAVING...');
            submitLevelVote(currentLevel, vote).then(data => {
                votePending = false;
                if (!voteStatus.scene) return;
                paintVoteButtons(vote);
                const row = (data.levels || []).find(item => item.levelId === currentLevel);
                voteStatus.setText('SAVED FOR ' + voteName.toUpperCase()
                    + (row ? '\n▲ ' + row.up + '   ▼ ' + row.down : ''));
            }).catch(() => {
                votePending = false;
                if (voteStatus.scene) voteStatus.setText('COULD NOT SAVE THE VOTE');
            });
        };
        upButton.bg.on('pointerdown', () => castVote('up'));
        upButton.text.on('pointerdown', () => castVote('up'));
        downButton.bg.on('pointerdown', () => castVote('down'));
        downButton.text.on('pointerdown', () => castVote('down'));
    } else {
        selectLeaderboardScope(displayScope);
    }
    let submissionStarted = false;
    const submitScore = () => {
        if (submissionStarted || !completed || skipLeaderboard) return;
        submissionStarted = true;
        playerName = sanitizePlayerName(getSavedPlayerName() || 'Pilot');
        savePlayerName(playerName);
        if (nameValue.scene) nameValue.setText(playerName.toUpperCase());
        if (postStatusText.scene) postStatusText.setText('POSTING SCORE...');
        const scoreEntry = {
            name: playerName,
            scope: displayScope,
            timeMs: (options.leaderboardState && options.leaderboardState.officialTimeMs) || completionTimeMs,
            score: displayScore,
            kills: displayKills,
            accuracy: displayAccuracy,
            continues: options.continues || 0
        };
        const secondary = options.finalLevelSubmission;
        const secondaryEntry = secondary ? {
            name: playerName,
            scope: secondary.scope,
            timeMs: secondary.timeMs,
            score: secondary.score,
            kills: secondary.kills,
            accuracy: secondary.accuracy,
            continues: secondary.continues || 0
        } : null;
        const primarySubmission = submitLeaderboard(scoreEntry, options.leaderboardState);
        const secondarySubmission = secondaryEntry
            ? submitLeaderboard(secondaryEntry, secondary.leaderboardState)
            : Promise.resolve(null);
        Promise.all([primarySubmission, secondarySubmission]).then(results => {
            const result = results[0];
            recordPersonalBestScore(displayScopeBase, resultDifficulty, playerName, displayScore);
            if (secondaryEntry) {
                recordPersonalBestScore(
                    leaderboardScopeBase(secondaryEntry.scope),
                    resultDifficulty,
                    playerName,
                    secondaryEntry.score
                );
            }
            applySubmitResult(result, scoreEntry);
        });
    };
    if (postedName) submitScore();
}

function shareScoreResult(entry, statusText, holder) {
    const shareUrl = window.location.origin + window.location.pathname;
    const shareText = formatShareChallenge(entry, holder, shareUrl);

    if (navigator.share) {
        navigator.share({
            title: 'NovaWing score',
            text: shareText,
            url: shareUrl
        })
            .then(() => statusText.setText('Share sheet opened'))
            .catch(() => statusText.setText('Share cancelled'));
        return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareText)
            .then(() => statusText.setText('Score copied to clipboard'))
            .catch(() => {
                window.prompt('Copy your score:', shareText);
                statusText.setText('Score ready to copy');
            });
        return;
    }

    window.prompt('Copy your score:', shareText);
    statusText.setText('Score ready to copy');
}

function createWeaponImpact(scene, x, y, kind, direction) {
    const heavy = kind === 'heavy';
    const laser = kind === 'laser';
    const spread = kind === 'spread';
    const count = fxQualityTier === 'low' ? 3 : spread ? 4 : heavy ? 9 : 6;
    const emitter = segmentScope.own(scene.add.particles(x, y, heavy ? 'spark' : 'sparkBlue', {
        lifespan: { min: 70, max: heavy ? 240 : 160 },
        speed: { min: heavy ? 100 : 45, max: heavy ? 220 : 125 },
        angle: { min: direction - (spread ? 35 : 16), max: direction + (spread ? 35 : 16) },
        scale: { start: spread ? 0.5 : heavy ? 1.1 : 0.75, end: 0 },
        alpha: { start: 0.95, end: 0 },
        blendMode: 'ADD', emitting: false
    }).setDepth(4));
    emitter.explode(count, x, y);
    segmentScope.delay(scene, 260, () => emitter.destroy());
    if (!heavy && !laser) return;
    const flare = segmentScope.own(scene.add.graphics().setPosition(x, y).setDepth(5));
    flare.setAngle(direction);
    flare.lineStyle(heavy ? 3 : 2, heavy ? 0xffd38a : 0xa4ffff, 0.9);
    if (laser) {
        flare.lineBetween(-5, 0, 5, 0);
        flare.lineBetween(0, -15, 0, 15);
    } else {
        flare.strokeEllipse(0, 0, 9, 20);
        flare.lineBetween(-8, 0, 12, 0);
    }
    segmentScope.tween(scene, { targets: flare, scaleX: 1.6, scaleY: 1.3,
        alpha: 0, duration: laser ? 100 : 140, onComplete: () => flare.destroy() });
}

function showEnemyArmorDamage(scene, enemy) {
    if (enemy.damageVisual || enemy.health > enemy.spawnHealth * 0.5) return;
    if (!['splitter', 'mineDropper', 'orbiter'].includes(enemy.enemyType)) return;
    const fx = scene.add.graphics().setDepth(enemy.depth + 0.02);
    enemy.damageVisual = fx;
    fx.setPosition(enemy.x, enemy.y).setRotation(enemy.rotation);
    const w = enemy.displayWidth, h = enemy.displayHeight;
    // Dark scoring behind a fine hot seam stays legible on bright armor.
    for (const [thickness, color] of [[4, 0x25191b], [1, 0xffb572]]) {
        fx.lineStyle(thickness, color, 0.9);
        fx.beginPath();
        fx.moveTo(-w * 0.16, -h * 0.18);
        fx.lineTo(w * 0.03, -h * 0.04);
        fx.lineTo(-w * 0.04, h * 0.07);
        fx.lineTo(w * 0.13, h * 0.19);
        fx.strokePath();
    }
    fx.fillStyle(0xff9933, 0.6);
    fx.fillCircle(w * 0.22, 0, 3);
}

function createEnemyBreakup(scene, enemy) {
    // Copy the art before releasing the pooled actor. Wreckage has no body,
    // cannot shoot or pay out again, and never captures a reused enemy.
    if (fxQualityTier === 'low') return;
    const x = enemy.x, y = enemy.y;
    const w = enemy.width, h = enemy.height;
    for (const sign of [-1, 1]) {
        const piece = segmentScope.own(scene.add.image(x, y, enemy.texture.key, enemy.frame.name));
        piece.setScale(enemy.scaleX, enemy.scaleY).setRotation(enemy.rotation);
        piece.setFlip(enemy.flipX, enemy.flipY).setDepth(3).setTint(0x9a8c87);
        piece.setCrop(0, sign < 0 ? 0 : h / 2, w, h / 2);
        segmentScope.tween(scene, { targets: piece,
            x: x - 25, y: y + sign * 25, angle: enemy.angle + sign * 20,
            alpha: 0, duration: 440, ease: 'Quad.easeOut', onComplete: () => piece.destroy() });
    }
    // Two small engine/armor ruptures, rather than another screen-sized flash.
    for (const [delay, offset] of [[60, -10], [120, 12]]) {
        segmentScope.delay(scene, delay, () => {
            createExplosion(scene, x - delay * 0.04, y + offset, 6,
                { palette: 'orange', flash: false, direction: 180, spread: 70 });
        });
    }
}

function createExplosion(scene, x, y, quantity, options = {}) {
    // Budget devices (Fire / A11 class): fewer particles per blast.
    if (fxQualityTier === 'low') {
        quantity = Math.max(4, Math.floor(quantity * 0.35));
    } else if (mobilePerfMode) {
        quantity = Math.max(5, Math.floor(quantity * 0.7));
    }

    const palette = options.palette || 'orange';
    const textureKey = palette === 'cyan'
        ? 'sparkBlue'
        : (palette === 'red' ? 'sparkRed' : 'spark');
    const tint = palette === 'cyan'
        ? 0x66f6ff
        : (palette === 'red' ? 0xff5577 : 0xffcc66);
    const flash = options.flash !== false;
    const ring = Boolean(options.ring);
    const hasDirection = Number.isFinite(options.direction);
    const spread = Phaser.Math.Clamp(Number(options.spread) || 50, 12, 180);
    const particleAngle = hasDirection
        ? { min: options.direction - spread * 0.5, max: options.direction + spread * 0.5 }
        : { min: 0, max: 360 };

    if (flash) {
        const core = scene.add.image(x, y, 'glowOrb');
        core.setDepth(5);
        core.setTint(tint);
        core.setBlendMode(Phaser.BlendModes.ADD);
        core.setScale(Math.min(2.8, 0.6 + quantity * 0.02));
        core.setAlpha(0.85);
        scene.tweens.add({
            targets: core,
            alpha: 0,
            scale: core.scale * 1.8,
            duration: 180,
            ease: 'Quad.easeOut',
            onComplete: () => core.destroy()
        });
        // A short dark edge keeps the burst from becoming a white smear that
        // hides the next round, and it shows up on a bright sky.
        const ink = scene.add.circle(x, y, 5, 0x000000, 0);
        ink.setStrokeStyle(2, 0x041018, 0.75);
        ink.setDepth(4);
        scene.tweens.add({
            targets: ink,
            scale: Math.min(2.2, 1.05 + quantity * 0.025),
            alpha: 0,
            duration: 150,
            ease: 'Quad.easeOut',
            onComplete: () => ink.destroy()
        });
    }

    if (ring) {
        const ringGfx = scene.add.circle(x, y, 8, tint, 0.01);
        ringGfx.setStrokeStyle(2, tint, 0.9);
        ringGfx.setDepth(5);
        ringGfx.setBlendMode(Phaser.BlendModes.ADD);
        scene.tweens.add({
            targets: ringGfx,
            scale: Math.min(4.5, 1.2 + quantity * 0.04),
            alpha: 0,
            duration: 320,
            ease: 'Cubic.easeOut',
            onComplete: () => ringGfx.destroy()
        });
    }

    // Disable continuous emission and trigger the one-shot burst with explode().
    const emitter = scene.add.particles(x, y, textureKey, {
        lifespan: { min: 220, max: 620 },
        speed: { min: 60, max: 40 + quantity * 6 },
        angle: particleAngle,
        scale: { start: 1.4, end: 0 },
        alpha: { start: 1, end: 0 },
        blendMode: 'ADD',
        gravityY: 40,
        emitting: false
    });
    emitter.setDepth(4);

    emitter.explode(quantity, x, y);

    // A handful of larger fragments gives sturdy targets extra weight while
    // keeping the burst bounded and self-cleaning.
    if (options.debris && fxQualityTier !== 'low') {
        const debrisEmitter = scene.add.particles(x, y, textureKey, {
            lifespan: { min: 360, max: 620 },
            speed: { min: 90, max: 175 },
            angle: hasDirection
                ? { min: options.direction - 70, max: options.direction + 70 }
                : { min: 0, max: 360 },
            rotate: { min: -180, max: 180 },
            scale: { start: mobilePerfMode ? 1.25 : 1.6, end: 0.15 },
            alpha: { start: 0.95, end: 0 },
            blendMode: 'ADD',
            gravityY: 110,
            emitting: false
        });
        debrisEmitter.setDepth(4);
        debrisEmitter.explode(mobilePerfMode ? 3 : 5, x, y);
        scene.time.delayedCall(700, () => debrisEmitter.destroy());
    }

    // Secondary ember burst
    if (quantity >= 20) {
        const emberEmitter = scene.add.particles(x, y, 'spark', {
            lifespan: { min: 300, max: 700 },
            speed: { min: 30, max: 120 },
            angle: { min: 0, max: 360 },
            scale: { start: 0.7, end: 0 },
            alpha: { start: 0.8, end: 0 },
            blendMode: 'ADD',
            gravityY: 90,
            emitting: false
        });
        emberEmitter.setDepth(4);
        emberEmitter.explode(Math.floor(quantity * 0.35), x, y);
        scene.time.delayedCall(750, () => emberEmitter.destroy());
    }

    scene.time.delayedCall(700, () => emitter.destroy());
}

function shakeCombatCamera(scene, duration, intensity) {
    if (!scene || !scene.cameras || !scene.cameras.main || gamePaused || levelEnded) return;
    if (fxQualityTier === 'low') return;
    scene.cameras.main.shake(duration, mobilePerfMode ? intensity * 0.65 : intensity, true);
}


// Walk out and back so a sequence that does not close on itself still loops.
function pingPongKeys(keys) {
    if (!keys || keys.length < 3) return keys || [];
    return keys.concat(keys.slice(1, -1).reverse());
}

function createPlayerAnimations(scene) {
    const assets = window.NovaWingAssets || {};
    // Cells 2, 3, 5, and 6 loop the hair over the cockpit. Cruise stays on
    // the short trail so the pilot and the nose stay readable.
    const flight = ['player-flight-0', 'player-flight-1', 'player-flight-4', 'player-flight-1'];
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.flight, flight, 5, -1);
    const boost = (assets.playerBoostKeys || ['player-action-boost', 'player-flight-3']).slice();
    // The last boost cell shrinks the whole ship. Leave it out of the loop.
    if (boost[boost.length - 1] === 'player-boost-4') boost.pop();
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.boost,
        boost.length >= 3 ? pingPongKeys(boost) : boost, 12, -1);
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.hit, [
        'player-action-spin',
        'player-action-inverted'
    ], 8, -1);
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.powerup, [
        'player-celebration-powerup',
        'player-flight-peace'
    ], 6, -1);
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.victory, [
        'player-celebration-victory',
        'player-celebration-spin',
        'player-celebration-ko'
    ], 3, -1);
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.gameOver, [
        'player-action-inverted',
        'player-action-spin'
    ], 4, -1);
    const vertical = assets.playerVerticalKeys || ['playerVertical'];
    createPlayerAnimation(scene, PLAYER_ANIMATION_KEYS.vertical,
        vertical.length >= 3 ? pingPongKeys(vertical) : vertical, 10, -1);
}

function createEnemyAnimations(scene) {
    const assets = window.NovaWingAssets || {};
    const enemy = assets.enemyFlightKeys || ['enemy'];
    createPlayerAnimation(scene, ENEMY_ANIMATION_KEYS.regular,
        enemy.length >= 3 ? pingPongKeys(enemy) : enemy, 10, -1);
    const enemy2 = assets.enemy2FlightKeys || ['enemy2'];
    createPlayerAnimation(scene, ENEMY_ANIMATION_KEYS.interceptor,
        enemy2.length >= 3 ? pingPongKeys(enemy2) : enemy2, 10, -1);
}

function createPlayerAnimation(scene, key, textureKeys, frameRate, repeat) {
    const keys = (textureKeys || []).filter(textureKey => scene.textures.exists(textureKey));
    if (!keys.length) return;
    if (scene.anims.exists(key)) {
        const existing = scene.anims.get(key);
        if (existing && existing.frames && existing.frames.length === keys.length) return;
        scene.anims.remove(key);
    }

    scene.anims.create({
        key,
        frames: keys.map(textureKey => ({ key: textureKey })),
        frameRate,
        repeat
    });
}

// Cosmetic response only: never change the Arcade body, velocity, or shot vector.
function updatePlayerFlightVisuals(ship, time, frameDelta) {
    if (!ship) return;
    if (!ship.active || !ship.visible) {
        if (ship.flightVisual) ship.flightVisual.fx.clear();
        return;
    }
    if (!ship.flightVisual) {
        const fx = ship.scene.add.graphics();
        ship.flightVisual = { fx, bank: 0, x: 0, y: 0, jetX: 0, jetY: 0, vertical: null };
        ship.once('destroy', () => fx.destroy());
    }
    const state = ship.flightVisual;
    const vertical = combatOrientation === 'up';
    const dt = Math.min(Math.max(frameDelta, 0), 100) / 1000;
    const speed = Math.max(1, playerMoveSpeed(0).cruise);
    const x = Phaser.Math.Clamp(ship.body.velocity.x / speed, -1, 1);
    const y = Phaser.Math.Clamp(ship.body.velocity.y / speed, -1, 1);
    if (state.vertical !== vertical) {
        state.bank = state.jetX = state.jetY = 0;
        state.x = x;
        state.y = y;
        state.vertical = vertical;
    }
    const target = (vertical ? x : y) * 8;
    state.bank += (target - state.bank) * (1 - Math.exp(-14 * dt));
    ship.setAngle(state.bank);
    // A change in velocity fires a short opposing jet; release produces braking.
    state.jetX = Phaser.Math.Clamp(state.jetX * Math.exp(-18 * dt) + x - state.x, -1, 1);
    state.jetY = Phaser.Math.Clamp(state.jetY * Math.exp(-18 * dt) + y - state.y, -1, 1);
    state.x = x;
    state.y = y;
    const fx = state.fx;
    fx.clear();
    fx.setPosition(ship.x, ship.y).setDepth(ship.depth + 0.01).setRotation(ship.rotation);
    const halfW = ship.displayWidth * 0.32;
    const halfH = ship.displayHeight * 0.27;
    const color = ship === playerTwo ? 0xffa6e7 : 0x65dfff;
    const jet = (amount, horizontal) => {
        if (Math.abs(amount) < 0.045) return;
        const sign = -Math.sign(amount);
        const length = 4 + Math.abs(amount) * 15;
        const px = horizontal ? sign * halfW : -halfW * 0.15;
        // Side-view art includes the pilot above the hull: mount jets on the
        // fuselage rather than at the transparent bounds of the whole sprite.
        const hullY = vertical ? 0 : ship.displayHeight * 0.15;
        const nozzleY = vertical ? halfH : ship.displayHeight * 0.065;
        const py = hullY + (horizontal ? nozzleY * 0.15 : sign * nozzleY);
        fx.fillStyle(color, 0.55 * Math.min(1, Math.abs(amount) * 3));
        if (horizontal) fx.fillTriangle(px, py - 3, px, py + 3, px + sign * length, py);
        else fx.fillTriangle(px - 3, py, px + 3, py, px, py + sign * length);
        fx.fillStyle(0xe6fbff, 0.85 * Math.min(1, Math.abs(amount) * 3));
        fx.fillCircle(px, py, 1.6);
    };
    jet(state.jetX, true);
    jet(state.jetY, false);
}

// Authored blocks keep a short bevel. Canyon columns skip it: the bevel traced
// every slice and the corridor read as a stack of bricks.
function createTerrainLighting(scene, wall, width, height, options = {}) {
    if (wall.terrainLighting) wall.terrainLighting.destroy();
    wall.terrainLighting = null;
    // Path columns get their edge from the sliced rock. A bevel here drew a
    // rectangle around every column and made the canyon read as bricks.
    if (!scene || !scene.add || options.column) return;
    const fx = scene.add.graphics().setDepth(wall.depth + 0.01).setPosition(wall.x, wall.y);
    wall.terrainLighting = fx;
    const x = -width / 2;
    const y = -height / 2;
    const bevel = Math.min(5, width * 0.08, height * 0.08);
    const light = wall.isDangerWall ? 0xffb0a0 : 0xb6dbe8;
    fx.fillStyle(0x020714, 0.32);
    fx.fillRect(x, y + height - bevel, width, bevel);
    fx.fillRect(x + width - bevel, y + bevel, bevel, height - bevel * 2);
    fx.fillStyle(light, 0.16);
    fx.fillRect(x, y, width, bevel);
    fx.fillRect(x, y + bevel, bevel, height - bevel * 2);
    fx.lineStyle(1, light, 0.4);
    fx.lineBetween(x + 1, y + 1, x + width - 1, y + 1);
    fx.lineBetween(x + 1, y + 1, x + 1, y + height - 1);
    if (options.litEdge) {
        // Keep the lit rim inside the solid body so it marks the open lane.
        const edgeY = options.litEdge === 'top' ? y : y + height - 6;
        fx.fillStyle(0x0d463f, 0.96);
        fx.fillRect(x, edgeY, width, 6);
        fx.fillStyle(0x9cf8ce, 0.96);
        fx.fillRect(x, edgeY + 2, width, 2);
        fx.fillStyle(0xd9ffed, 1);
        fx.fillRect(x + 3, edgeY + 1, 10, 4);
        fx.fillRect(x + width - 13, edgeY + 1, 10, 4);
    }
}

function updatePlayerAnimation(scene, time) {
    if (!player || !player.active) return;

    // Vertical mode: never run horizontal flight-sheet anims (they swap textures).
    if (combatOrientation === 'up') {
        if (playerAnimationOverride && time >= playerAnimationOverrideUntil) {
            playerAnimationOverride = null;
            playerAnimationOverrideUntil = 0;
        }
        ensureVerticalPlayerTexture(player);
        return;
    }

    if (playerAnimationOverride) {
        if (time < playerAnimationOverrideUntil) return;
        playerAnimationOverride = null;
        playerAnimationOverrideUntil = 0;
    }

    const nextAnimation = boostIntensity > 0.28
        ? PLAYER_ANIMATION_KEYS.boost
        : PLAYER_ANIMATION_KEYS.flight;
    playPlayerAnimation(player, nextAnimation);
}

function holdPlayerAnimation(scene, animationKey, durationMs) {
    if (!player || !player.active) return;

    // Hit / powerup / KO poses use the side-view pilot sheet — skip in vertical mode
    // so the upright craft never flickers back to the old ship.
    if (combatOrientation === 'up') {
        ensureVerticalPlayerTexture(player);
        // Still flash the ship for feedback without texture swap.
        if (animationKey === PLAYER_ANIMATION_KEYS.hit || animationKey === PLAYER_ANIMATION_KEYS.gameOver) {
            player.setTint(0xff6688);
            scene.time.delayedCall(140, () => {
                if (player && player.active && combatOrientation === 'up') player.clearTint();
            });
        } else if (animationKey === PLAYER_ANIMATION_KEYS.powerup) {
            player.setTint(0x66f6ff);
            scene.time.delayedCall(160, () => {
                if (player && player.active && combatOrientation === 'up') player.clearTint();
            });
        }
        return;
    }

    playerAnimationOverride = animationKey;
    playerAnimationOverrideUntil = durationMs === Infinity
        ? Infinity
        : playtestNow(scene) + durationMs;
    playPlayerAnimation(player, animationKey, true);
}

function playPlayerAnimation(sprite, animationKey, restart = false) {
    if (!sprite || !sprite.active) return;

    // Hard guard: any code path that tries to play sheet anims mid-vertical must no-op.
    if (combatOrientation === 'up') {
        ensureVerticalPlayerTexture(sprite);
        return;
    }

    if (!restart && currentPlayerAnimation === animationKey) return;

    currentPlayerAnimation = animationKey;
    sprite.play(animationKey);
    applyPlayerShipSize(sprite);

    if (restart && sprite.anims && typeof sprite.anims.restart === 'function' &&
        sprite.anims.currentAnim && sprite.anims.currentAnim.key === animationKey) {
        sprite.anims.restart();
    }
}

/** Keep the upright pilot craft texture + body when in top-down mode. */
function ensureVerticalPlayerTexture(sprite) {
    if (!sprite || !sprite.active) return;
    const scene = sprite.scene;
    const verticalKey = (currentLevelArt && currentLevelArt.playerVertical) || 'playerVertical';
    if (!scene || !scene.textures || !scene.textures.exists(verticalKey)) return;
    sprite.setFlipX(false);
    sprite.setRotation(0);
    sprite.setAngle(0);
    const def = window.NovaWingAssets.sprite(verticalKey, 'playerVertical');
    const useCycle = verticalKey === 'playerVertical' &&
        scene.anims && scene.anims.exists(PLAYER_ANIMATION_KEYS.vertical) &&
        scene.textures.exists('player-vertical-0');
    if (useCycle) {
        if (!sprite.anims || !sprite.anims.currentAnim ||
            sprite.anims.currentAnim.key !== PLAYER_ANIMATION_KEYS.vertical) {
            sprite.play(PLAYER_ANIMATION_KEYS.vertical);
        }
        currentPlayerAnimation = PLAYER_ANIMATION_KEYS.vertical;
    } else {
        const onVertical = sprite.texture && sprite.texture.key === verticalKey;
        if (sprite.anims && sprite.anims.isPlaying) sprite.anims.stop();
        if (!onVertical) {
            sprite.setTexture(verticalKey);
            currentPlayerAnimation = null;
        }
    }
    applyShipSize(sprite, def.displayWidth, def.body);
}

function enemyUsesIdleSheet(enemy, prefix) {
    const key = enemy && enemy.texture && enemy.texture.key;
    return key === prefix.replace(/-flight$/, '') || (typeof key === 'string' && key.startsWith(prefix + '-'));
}

function enemyHasBakedThrust(enemy) {
    const animKey = enemy && enemy.anims && enemy.anims.currentAnim && enemy.anims.currentAnim.key;
    return animKey === ENEMY_ANIMATION_KEYS.regular || animKey === ENEMY_ANIMATION_KEYS.interceptor;
}

function playEnemyIdleAnimation(enemy) {
    if (!enemy || !enemy.scene || !enemy.scene.anims || isVerticalScroll()) return;
    const type = enemy.enemyType;
    const animKey = type === 'interceptor'
        ? ENEMY_ANIMATION_KEYS.interceptor
        : type === 'regular'
            ? ENEMY_ANIMATION_KEYS.regular
            : null;
    if (!animKey || !enemy.scene.anims.exists(animKey)) return;
    const firstFrame = animKey === ENEMY_ANIMATION_KEYS.interceptor ? 'enemy2-flight-0' : 'enemy-flight-0';
    if (!enemy.scene.textures.exists(firstFrame)) return;
    enemy.play(animKey, true);
    const sheet = animKey === ENEMY_ANIMATION_KEYS.interceptor
        ? window.NovaWingAssets.enemyCycleSheets.enemy2
        : window.NovaWingAssets.enemyCycleSheets.enemy;
    if (sheet) applyShipSize(enemy, sheet.displayWidth, sheet.body);
}


function applyShipSize(sprite, displayWidth, bodyConfig) {
    const displayHeight = displayWidth * (sprite.height / sprite.width);
    sprite.setDisplaySize(displayWidth, displayHeight);
    applySpriteBody(sprite, bodyConfig);
}

function applySpriteBody(sprite, bodyConfig) {
    if (!sprite || !sprite.body) return;

    const cfg = bodyConfig || { w: 0.62, h: 0.42, ox: 0.19, oy: 0.29 };
    const width = Math.max(4, sprite.width * cfg.w);
    const height = Math.max(4, sprite.height * cfg.h);
    const offsetX = sprite.width * (cfg.ox != null ? cfg.ox : (1 - cfg.w) / 2);
    const offsetY = sprite.height * (cfg.oy != null ? cfg.oy : (1 - cfg.h) / 2);

    sprite.body.setSize(width, height);
    sprite.body.setOffset(offsetX, offsetY);
}

function applyPlayerShipSize(sprite) {
    applyShipSize(sprite, SPRITES.player.displayWidth, SPRITES.player.body);
}

/**
 * Vertical orientation (PR4b): prefer dedicated upright textures; fallback rotate.
 * @param {Phaser.Physics.Arcade.Sprite} sprite
 * @param {'right'|'up'} orientation
 */
function applyPlayerOrientation(sprite, orientation) {
    if (!sprite) return;
    const scene = sprite.scene;
    const verticalKey = (currentLevelArt && currentLevelArt.playerVertical) || 'playerVertical';
    const hasVerticalArt = scene && scene.textures && scene.textures.exists(verticalKey);

    if (orientation === 'up') {
        playerAnimationOverride = null;
        playerAnimationOverrideUntil = 0;
        currentPlayerAnimation = null;
        if (hasVerticalArt) {
            ensureVerticalPlayerTexture(sprite);
        } else {
            // Fallback placeholder: rotate horizontal frames −90°.
            if (sprite.anims) sprite.anims.stop();
            sprite.setFlipX(true);
            sprite.setRotation(-Math.PI / 2);
            applyPlayerShipSize(sprite);
            if (sprite.body) {
                const w = sprite.body.width;
                const h = sprite.body.height;
                sprite.body.setSize(h, w);
                sprite.body.setOffset(
                    Math.max(0, (sprite.width - h) * 0.5),
                    Math.max(0, (sprite.height - w) * 0.35)
                );
            }
        }
    } else {
        if (sprite.anims) sprite.anims.stop();
        sprite.setFlipX(true);
        sprite.setRotation(0);
        sprite.setAngle(0);
        // Force flight sheet anim after leaving vertical texture.
        currentPlayerAnimation = null;
        if (combatOrientation !== 'up') {
            currentPlayerAnimation = null;
            sprite.play(PLAYER_ANIMATION_KEYS.flight);
            currentPlayerAnimation = PLAYER_ANIMATION_KEYS.flight;
        }
        // The flight animation restores the source dimensions used by the body.
        applyPlayerShipSize(sprite);
    }
}

/**
 * Vertical enemies use dedicated nose-up/down art (no rotation).
 * Horizontal enemies keep classic left-facing art.
 */
function applyEnemyOrientation(enemy) {
    if (!enemy) return;
    const texKey = enemy.texture && enemy.texture.key;
    const spriteDef = texKey ? SPRITES[texKey] : null;
    const typeDef = ENEMY_TYPES[enemy.enemyType];
    if ((spriteDef && spriteDef.upright) || (typeDef && typeDef.upright)) {
        enemy.setFlipX(Boolean(typeDef && typeDef.flipX));
        enemy.setAngle(0);
        enemy.setRotation(0);
        return;
    }
    if (isVerticalScroll()) {
        enemy.setFlipX(false);
        enemy.setAngle(90); // left-facing art → nose down
    } else {
        enemy.setAngle(0);
    }
}

/** Pick vertical texture key for a combat type (from ENEMY_TYPES). */
// Procedural SFX lives in audio.js (loaded before this file).
// createSfx is provided as a global by NovaWingAudio.

function collectActiveSpriteSnapshots(group, mapFn) {
    if (!group || !group.getChildren) return [];
    const out = [];
    group.getChildren().forEach(sprite => {
        if (!sprite || !sprite.active) return;
        const mapped = mapFn(sprite);
        if (mapped) out.push(mapped);
    });
    return out;
}

function bodyCenter(sprite) {
    if (sprite && sprite.body) {
        return {
            x: sprite.body.center.x,
            y: sprite.body.center.y,
            w: sprite.body.halfWidth * 2,
            h: sprite.body.halfHeight * 2,
            vx: sprite.body.velocity.x,
            vy: sprite.body.velocity.y
        };
    }
    return {
        x: sprite.x,
        y: sprite.y,
        w: sprite.displayWidth || 40,
        h: sprite.displayHeight || 40,
        vx: 0,
        vy: 0
    };
}

function snapshotBody(sprite, extra) {
    const body = bodyCenter(sprite);
    return Object.assign({
        x: body.x,
        y: body.y,
        vx: Number.isFinite(body.vx) ? body.vx : (sprite.baseVelocityX || 0),
        vy: Number.isFinite(body.vy) ? body.vy : (sprite.baseVelocityY || 0),
        w: body.w || sprite.displayWidth || 16,
        h: body.h || sprite.displayHeight || 16
    }, extra || {});
}

function soonestFutureMs(now, stamps) {
    let best = null;
    for (let i = 0; i < stamps.length; i++) {
        const stamp = stamps[i];
        if (!Number.isFinite(stamp) || stamp === Infinity) continue;
        const left = stamp - now;
        if (left < 0) continue;
        if (best == null || left < best) best = left;
    }
    return best;
}

function buildPilotFacts() {
    if (!window.NovaWingPilot || !player || !player.active) return null;
    const now = playtestNow(game && game.scene && game.scene.scenes[0] ? game.scene.scenes[0] : null);
    const cruise = Phaser.Math.Linear(BASE_PLAYER_SPEED, BOOST_PLAYER_SPEED, boostIntensity || 0);
    const bullets = collectActiveSpriteSnapshots(enemyBullets, sprite => snapshotBody(sprite, {
        kind: 'bullet',
        type: sprite.isBossLaser ? 'laser' : 'bullet',
        laser: Boolean(sprite.isBossLaser),
        vx: sprite.body ? sprite.body.velocity.x : 0,
        vy: sprite.body ? sprite.body.velocity.y : 0
    }));
    const enemyBodies = collectActiveSpriteSnapshots(enemies, sprite => snapshotBody(sprite, {
        kind: 'enemy',
        type: sprite.enemyType || 'regular'
    }));
    const rocks = collectActiveSpriteSnapshots(obstacles, sprite => snapshotBody(sprite, {
        kind: 'obstacle',
        type: 'obstacle'
    }));
    let bossBody = null;
    if (boss && boss.active) {
        const nextShot = soonestFutureMs(now, [bossNextVolleyAt, bossNextLaserAt, bossNextDroneAt]);
        bossBody = snapshotBody(boss, {
            kind: 'boss',
            type: 'boss',
            phase: bossPhase,
            health: bossHealth,
            maxHealth: bossMaxHealth,
            nextShotMs: nextShot
        });
    }
    let hole = null;
    if ((blackHoleActive || blackHolePreview) && blackHoleConfig) {
        const anchor = blackHoleActive
            ? blackHoleConfig
            : (blackHoleConfig.previewAnchor || { x: 400, y: 40 });
        hole = {
            x: anchor.x != null ? anchor.x : 400,
            y: anchor.y != null ? anchor.y : 260,
            killRadius: blackHoleConfig.killRadius != null ? blackHoleConfig.killRadius : 28
        };
    }
    const ship = snapshotBody(player, {});
    return window.NovaWingPilot.facts({
        ship: ship,
        speed: cruise,
        boostSpeed: BOOST_PLAYER_SPEED,
        canBoost: !boostLocked && boostEnergy > 20,
        bounds: getActiveScene()?.physics?.world?.bounds,
        walls: collectActiveSpriteSnapshots(walls, sprite => snapshotBody(sprite, {kind:'wall'})),
        telegraphs: (getActiveScene()?.children?.list || []).filter(n=>n.active && n.combatTelegraph)
            .map(n=>({...n.combatTelegraph,kind:'telegraphed-laser',
                activeInS:(n.combatTelegraph.activatesAt-now)/1000, endsInS:(n.combatTelegraph.endsAt-now)/1000})),
        ring: blackHoleActive && hazardRingState ? {...hazardRingState,
            x:blackHoleConfig.x,y:blackHoleConfig.y,lethalWidth:HAZARD_RING.lethalWidth,
            activeInS:hazardRingState.phase==='lethal'?0:(hazardRingState.telegraphEndsAt-now)/1000,
            endsInS:hazardRingState.phase==='lethal'?(hazardRingState.lethalEndsAt-now)/1000:
                (hazardRingState.telegraphEndsAt-now+HAZARD_RING.lethalMs)/1000} : null,
        worldW: GAME_WIDTH,
        worldH: (typeof getLevelWorldHeight === 'function'
            ? getLevelWorldHeight(typeof currentLevel === 'number' ? currentLevel : 1)
            : GAME_HEIGHT) || GAME_HEIGHT,
        invulnerableMs: Math.max(0, (playerInvulnerableUntil || 0) - now),
        bullets: bullets,
        enemies: enemyBodies,
        obstacles: rocks,
        boss: bossBody,
        blackHole: blackHoleActive ? hole : null
    });
}

function getBotSnapshot() {
    const levelDef = typeof getLevelDef === 'function'
        ? getLevelDef(typeof currentLevel === 'number' ? currentLevel : 1)
        : null;
    const worldHeight = (typeof getLevelWorldHeight === 'function'
        ? getLevelWorldHeight(typeof currentLevel === 'number' ? currentLevel : 1)
        : GAME_HEIGHT) || GAME_HEIGHT;

    return {
        ready: Boolean(player && player.active),
        time: playtestNow(game && game.scene && game.scene.scenes[0] ? game.scene.scenes[0] : null),
        phase: gamePhase,
        segment: levelSegment,
        scrollMode: scrollMode,
        combatOrientation: combatOrientation,
        blackHole: {
            active: Boolean(blackHoleActive),
            preview: Boolean(blackHolePreview),
            config: blackHoleConfig
        },
        levelEnded: Boolean(levelEnded),
        levelCompleted: Boolean(levelCompleted),
        levelTransitioning: Boolean(levelTransitioning),
        victoryPending: Boolean(victoryPending),
        awaitingNextLevel: Boolean(awaitingNextLevel),
        paused: Boolean(gamePaused),
        continuePending: Boolean(continuePending),
        continuesRemaining: hasUnlimitedPlaytestContinues() ? null : continuesRemaining,
        unlimitedContinues: hasUnlimitedPlaytestContinues(),
        continuesUsed,
        continueUsedThisRun: Boolean(continueUsedThisRun),
        difficultyMode: getDifficultyMode(),
        playtestBot: typeof isPlaytestBotSession === 'function' ? isPlaytestBotSession() : false,
        timeScale: getPlaytestTimeScale(),
        difficulty: getActiveDifficulty(),
        heat: typeof runHeat === 'number' ? runHeat : null,
        level: typeof currentLevel === 'number' ? currentLevel : 1,
        totalLevels: totalLevels(),
        levelName: levelDef && levelDef.name ? levelDef.name : null,
        levelProgressMs: typeof levelProgressMs === 'number' ? levelProgressMs : 0,
        levelDurationMs: getActiveDurationMs(),
        elapsedMs: (typeof levelStartTime === 'number')
            ? Math.max(0, playtestNow(game && game.scene && game.scene.scenes[0] ? game.scene.scenes[0] : null) - levelStartTime)
            : 0,
        score,
        kills: typeof enemiesKilled === 'number' ? enemiesKilled : 0,
        shotsFired: typeof shotsFired === 'number' ? shotsFired : 0,
        lives,
        weaponLevel,
        weaponId: activeWeaponId(null),
        weaponMs: soonestWeaponChargeMs(weaponCharges),
        laserRechargeMs: laserRechargeRemainingMs(laserState),
        hasShield: Boolean(hasShield),
        boostEnergy,
        isBoosting: Boolean(isBoosting),
        boostLocked: Boolean(boostLocked),
        movementRules: {
            baseSpeed: BASE_PLAYER_SPEED, boostSpeed: BOOST_PLAYER_SPEED,
            boostRampPerSecond: BOOST_RAMP_UP_PER_SECOND, boostFadePerSecond: BOOST_FADE_OUT_PER_SECOND,
            boostDrainPerSecond: difficultyNumber('boostDrainPerSecond', BOOST_DRAIN_PER_SECOND),
            boostReengageThreshold: BOOST_REENGAGE_THRESHOLD, boostIntensity,
            damageCooldownMs: isPlaytestBotSession() ? PLAYTEST_BOT_DAMAGE_COOLDOWN_MS
                : difficultyNumber('playerIFramesMs', PLAYER_DAMAGE_COOLDOWN_MS)
        },
        playerInvulnerableUntil: typeof playerInvulnerableUntil === 'number' ? playerInvulnerableUntil : 0,
        world: {
            width: GAME_WIDTH,
            height: worldHeight,
            cameraY: game && game.scene && game.scene.scenes[0]
                ? game.scene.scenes[0].cameras.main.scrollY
                : 0,
            physics: getActiveScene()?.physics?.world ? {
                fixedStep: getActiveScene().physics.world.fixedStep,
                fps: getActiveScene().physics.world.fps,
                timeScale: getActiveScene().physics.world.timeScale,
                remainderMs: getActiveScene().physics.world._elapsed
            } : null,
            bounds: getActiveScene()?.physics?.world?.bounds ? {
                x: getActiveScene().physics.world.bounds.x, y: getActiveScene().physics.world.bounds.y,
                width: getActiveScene().physics.world.bounds.width,
                height: getActiveScene().physics.world.bounds.height
            } : null
        },
        openBands: (typeof currentOpenBands !== 'undefined' && currentOpenBands)
            ? currentOpenBands.map(band => [band[0], band[1]])
            : null,
        pathWarning: getPathWarningState(),
        player: player && player.active ? (() => {
            const b = bodyCenter(player);
            return { x: b.x, y: b.y, vx: b.vx, vy: b.vy, w: b.w, h: b.h,
                spriteX: player.x, spriteY: player.y };
        })() : null,
        enemies: collectActiveSpriteSnapshots(enemies, enemy => {
            const b = bodyCenter(enemy);
            return {
                x: b.x,
                y: b.y,
                vx: Number.isFinite(b.vx) ? b.vx : (enemy.baseVelocityX || 0),
                vy: Number.isFinite(b.vy) ? b.vy : (enemy.baseVelocityY || 0),
                w: b.w,
                h: b.h,
                type: enemy.enemyType || 'regular',
                health: enemy.health || 1,
                canShoot: Boolean(enemy.canShoot),
                nextShotAt: Number.isFinite(enemy.nextShotAt) ? enemy.nextShotAt : null,
                nextMineAt: enemy.enemyType === 'mineDropper' ? enemy.nextMineAt : null,
                movement: {
                    orbitAngle: enemy.orbitAngle, orbitOmega: enemy.orbitOmega,
                    orbitRadius: enemy.orbitRadius, orbitCenterX: enemy.orbitCenterX,
                    orbitCenterY: enemy.orbitCenterY, strafePhase: enemy.strafePhase,
                    strafeAmplitude: enemy.strafeAmplitude, homeX: enemy.homeX
                }
            };
        }),
        obstacles: collectActiveSpriteSnapshots(obstacles, obstacle => {
            const b = bodyCenter(obstacle);
            return {
                x: b.x,
                y: b.y,
                vx: Number.isFinite(b.vx) ? b.vx : (obstacle.baseVelocityX || 0),
                vy: Number.isFinite(b.vy) ? b.vy : (obstacle.baseVelocityY || 0),
                w: b.w,
                h: b.h
            };
        }),
        walls: collectActiveSpriteSnapshots(typeof walls !== 'undefined' ? walls : null, wall => {
            const b = bodyCenter(wall);
            return {
                x: b.x,
                y: b.y,
                vx: Number.isFinite(b.vx) ? b.vx : (wall.baseVelocityX || 0),
                vy: Number.isFinite(b.vy) ? b.vy : (wall.baseVelocityY || 0),
                w: b.w,
                h: b.h,
                danger: Boolean(wall.isDangerWall)
            };
        }),
        enemyBullets: collectActiveSpriteSnapshots(enemyBullets, bullet => {
            const b = bodyCenter(bullet);
            return {
                x: b.x,
                y: b.y,
                vx: b.vx,
                vy: b.vy,
                w: b.w,
                h: b.h,
                isLaser: Boolean(bullet.isBossLaser),
                expiresAt: bullet.isBossLaser ? bullet.combatExpiresAt : null,
                homing: Boolean(bullet.tideSeeker)
            };
        }),
        playerBullets: collectActiveSpriteSnapshots(typeof bullets !== 'undefined' ? bullets : null, bullet => {
            const b = bodyCenter(bullet);
            return {
                x: b.x,
                y: b.y,
                vx: b.vx,
                vy: b.vy,
                w: b.w,
                h: b.h
            };
        }),
        powerups: collectActiveSpriteSnapshots(powerups, powerup => {
            const b = bodyCenter(powerup);
            return {
                x: b.x,
                y: b.y,
                vx: Number.isFinite(b.vx) ? b.vx : (powerup.baseVelocityX || 0),
                vy: Number.isFinite(b.vy) ? b.vy : (powerup.baseVelocityY || 0),
                w: b.w,
                h: b.h,
                type: powerup.powerupType || 'weapon'
            };
        }),
        boss: boss && boss.active ? (() => {
            const b = bodyCenter(boss);
            return {
                x: b.x,
                y: b.y,
                health: bossHealth,
                maxHealth: bossMaxHealth,
                phase: bossPhase,
                encounter: bossEncounterKey,
                behavior: boss.encounterState ? boss.encounterState.id : null,
                attackState: boss.encounterState ? boss.encounterState.mode : null,
                cycle: boss.encounterState ? boss.encounterState.cycle : null,
                nextAt: boss.encounterState ? boss.encounterState.nextAt : null,
                windupUntil: boss.encounterState ? boss.encounterState.windupUntil : null,
                activeUntil: boss.encounterState ? boss.encounterState.activeUntil : null,
                plan: boss.encounterState && boss.encounterState.plan
                    ? Object.assign({}, boss.encounterState.plan) : null,
                vulnerable: NovaWingBosses.vulnerable(boss.encounterState),
                vx: b.vx, vy: b.vy,
                w: b.w,
                h: b.h
            };
        })() : null,
        combatHazards: {
            telegraphs: (getActiveScene()?.children?.list || [])
                .filter(node => node.active && node.combatTelegraph)
                .map(node => Object.assign({}, node.combatTelegraph)),
            ring: blackHoleActive && hazardRingState ? Object.assign({}, hazardRingState, {
                x: blackHoleConfig.x, y: blackHoleConfig.y,
                lethalWidth: HAZARD_RING.lethalWidth,
                telegraphMs: HAZARD_RING.telegraphMs, lethalMs: HAZARD_RING.lethalMs
            }) : null,
            attackTimers: boss && boss.active ? {
                volleyAt: bossNextVolleyAt, laserAt: bossNextLaserAt, droneAt: bossNextDroneAt
            } : null
        },
        pilot: buildPilotFacts()
    };
}

// Test/debug surface for automated and manual verification.
window.__novawingDebug = {
    ready() {
        return Boolean(game && game.isBooted && game.scene && game.scene.scenes && game.scene.scenes[0]);
    },
    getOpeningState() {
        return {
            active: openingActive,
            difficulty: getDifficultyMode(),
            hasOverlay: Boolean(openingOverlay),
            leaderboardOpen: Boolean(openingLeaderboardOverlay),
            runStarted: levelStartTime > 0
        };
    },
    startGame() {
        if (!openingActive || typeof openingStartCallback !== 'function') return false;
        launchOpeningGame();
        return true;
    },
    probeRuntime() {
        return {
            level: currentLevel,
            segment: levelSegment,
            phase: gamePhase,
            bosses: Boolean(bosses),
            sfx: Boolean(sfx && sfx.warning),
            opening: openingActive
        };
    },
    shouldShowTouchControls,
    getMobileProfile() {
        return {
            mobile: isMobileOrTabletDevice(),
            autoFire: Boolean(mobileAutoFire),
            perfMode: Boolean(mobilePerfMode),
            fxTier: fxQualityTier,
            portrait: isPortraitViewport()
        };
    },
    getTouchState() {
        return {
            hasControls: Boolean(touchControls && touchControls.container && touchControls.container.visible),
            touchMoveActive,
            touchFireHeld,
            touchBoostHeld,
            touchMoveX,
            touchMoveY,
            autoFire: Boolean(mobileAutoFire),
            domDock: Boolean(touchControls && touchControls.dom),
            stickPointerId: touchControls ? touchControls.stickPointerId : null,
            firePointerId: touchControls ? touchControls.firePointerId : null,
            boostPointerId: touchControls ? touchControls.boostPointerId : null
        };
    },
    getPlayerState() {
        if (!player) return null;
        return {
            x: player.x,
            y: player.y,
            vx: player.body ? player.body.velocity.x : 0,
            vy: player.body ? player.body.velocity.y : 0,
            levelEnded,
            continuePending: Boolean(continuePending)
        };
    },
    // Cheap stop signal for in-page fast play. Full snapshots stay on getBotSnapshot.
    getFastProbe() {
        return {
            ready: Boolean(player && player.active),
            level: currentLevel,
            phase: gamePhase,
            segment: levelSegment,
            levelEnded: Boolean(levelEnded),
            levelCompleted: Boolean(levelCompleted),
            levelTransitioning: Boolean(levelTransitioning),
            victoryPending: Boolean(victoryPending),
            awaitingNextLevel: Boolean(awaitingNextLevel),
            continuePending: Boolean(continuePending)
        };
    },
    getCoopState() {
        const describe = (ship, state) => ({
            id: state ? state.id : null,
            active: Boolean(ship && ship.active),
            x: ship ? ship.x : null, y: ship ? ship.y : null,
            vx: ship && ship.body ? ship.body.velocity.x : 0,
            vy: ship && ship.body ? ship.body.velocity.y : 0,
            lives: state ? state.lives : 0,
            weaponLevel: state ? state.weaponLevel : 0,
            shield: Boolean(state && state.hasShield),
            boostEnergy: state ? state.boostEnergy : 0,
            shots: state ? state.shots : 0
        });
        const p1 = describe(player, coopState);
        const p2 = describe(playerTwo, coopState && coopState.p2);
        return { enabled: coopEnabled, mode: coopEnabled ? 'local-coop' : 'solo', levelEnded: Boolean(levelEnded),
            p1, p2, players: [p1, p2] };
    },
    applyCoopPlayerHit(id, options) {
        const scene = getActiveScene();
        const ship = Number(id) === 2 ? playerTwo : player;
        const state = getCoopPilotState(ship);
        if (!scene || !ship || !state) return null;
        if (options && options.lethal) state.lives = 1;
        if (ship === player) { lives = state.lives; hasShield = false; playerInvulnerableUntil = 0; playerPhaseUntil = 0; }
        state.hasShield = false;
        state.invulnerableUntil = 0;
        damagePlayer.call(scene, ship);
        return window.__novawingDebug.getCoopState();
    },
    getBotSnapshot,
    setBotInput,
    clearBotInput() {
        botInput = null;
    },
    getSegment() {
        return levelSegment;
    },
    getScrollMode() {
        return scrollMode;
    },
    getCombatOrientation() {
        return combatOrientation;
    },
    getMusicState() { return musicDirector && musicDirector.getState(); },
    getAudioStyle() {
        return sfx && sfx.getStyle ? sfx.getStyle() : null;
    },
    setAudioStyle(id) {
        if (!sfx || !sfx.setStyle) return null;
        const next = sfx.setStyle(id);
        saveAudioStyle(next);
        updateMuteText();
        return next;
    },
    getDifficulty: getActiveDifficulty,
    getDifficultyMode: getDifficultyMode,
    setDifficultyMode: setDifficultyMode,
    isLeaderboardEligibleSession,
    cycleDifficultyMode: cycleDifficultyMode,
    togglePause() {
        togglePause();
        return Boolean(gamePaused);
    },
    applyPlayerHit(options) {
        const scene = getActiveScene();
        if (!scene) return null;
        const opts = options && typeof options === 'object' ? options : {};
        if (opts.lethal) lives = 1;
        hasShield = false;
        playerInvulnerableUntil = 0;
        playerPhaseUntil = 0;
        damagePlayer.call(scene);
        return {
            lives: lives,
            levelEnded: Boolean(levelEnded),
            continuePending: Boolean(continuePending),
            continuesRemaining,
            segment: levelSegment
        };
    },
    getContinueState,
    acceptContinue() {
        return acceptArcadeContinue(getActiveScene());
    },
    declineContinue() {
        return declineArcadeContinue(getActiveScene());
    },
    getTotalLevels: totalLevels,
    /**
     * Skip waves → boss fight. encounter: 'standard' | 'intro' | 'final' | true.
     * Used by RL boss-practice demos (?boss=1) and playtests.
     */
    startBoss(encounter) {
        const scene = game && game.scene && game.scene.scenes && game.scene.scenes[0];
        if (!scene) return false;
        markSessionLeaderboardIneligible();
        return debugSkipToBoss(scene, encounter || getDebugBossSkip() || 'standard');
    },
    /**
     * Debug jump to a named L3 segment. Invalidates transition timers and
     * resets camera zoom/rotation so mid-cinematic jumps do not leave half state.
     * Prefer jumping from a stable segment; mid-transition jumps force-clear the flip.
     */
    setSegment(id) {
        const scene = game && game.scene && game.scene.scenes && game.scene.scenes[0];
        if (!scene || !id) return false;
        markSessionLeaderboardIneligible();
        if (levelTransitioning || levelSegment === 'transition') {
            levelTransitioning = false;
            if (scene.cameras && scene.cameras.main) {
                scene.cameras.main.setZoom(1);
                scene.cameras.main.setRotation(0);
            }
        }
        // Bump gen before advance so any in-flight transition delayedCalls no-op.
        segmentEnterGen += 1;
        advanceLevelSegment(scene, id, 'debug');
        return true;
    },
    getMovementAxes,
    isFireHeld,
    isBoostHeld,
    getGamepadState: getGamepadDebugState,
    setGamepad(index, state) {
        return setInjectedGamepad(index, state);
    },
    clearGamepads() {
        clearInjectedGamepads();
        return getGamepadDebugState();
    },
    getScale() {
        if (!game || !game.scale) return null;
        return {
            width: game.scale.width,
            height: game.scale.height,
            displaySize: {
                width: game.scale.displaySize ? game.scale.displaySize.width : null,
                height: game.scale.displaySize ? game.scale.displaySize.height : null
            },
            canvasWidth: game.canvas ? game.canvas.clientWidth : null,
            canvasHeight: game.canvas ? game.canvas.clientHeight : null,
            mode: game.scale.scaleMode
        };
    },
    debugWeaponState() {
        return {
            weaponLevel,
            weaponId: activeWeaponId(null),
            topTierWeapon,
            weaponMs: soonestWeaponChargeMs(weaponCharges),
            laserActiveMs: Math.max(0, laserState.activeUntil - playtestClockMs),
            laserRechargeMs: laserRechargeRemainingMs(laserState),
            text: weaponText && weaponText.text ? weaponText.text : '',
            randomWaves: difficultyFlag('randomWaves', false),
            weaponPowerMs: weaponPowerDurationMs()
        };
    },
    debugLaserProbe() {
        const scene = getActiveScene();
        if (!scene) return null;
        const count = group => (group && group.getChildren
            ? group.getChildren().filter(child => child.active).length
            : 0);
        const beforeSwitch = {
            changed: cycleTopTierWeapon(null),
            weaponLevel,
            topTierWeapon
        };
        while (weaponLevel < MAX_WEAPON_LEVEL) applyWeaponPowerup(scene, 400, 280);
        const toLaser = cycleTopTierWeapon(null);
        const spawned = spawnEnemy.call(scene, {
            x: 520, y: 280, type: 'regular', skipPathClamp: true
        });
        const bossBefore = count(bosses);
        const now = Math.max(playtestClockMs, laserState.readyAt);
        fireBullet.call(scene, now);
        updateLaserBursts(scene, now);
        const meltUntil = laserState.activeUntil;
        const readyAt = laserState.readyAt;
        fireBullet.call(scene, meltUntil + 20);
        const rechargeHeld = laserState.activeUntil === meltUntil;
        fireBullet.call(scene, readyAt);
        const restarted = laserState.activeUntil > meltUntil;
        cycleTopTierWeapon(null);
        // With three top-tier guns the first cycle lands on Torrent; keep
        // cycling so the probe leaves the pilot on Spread as before.
        let guard = TOP_TIER_WEAPONS.length;
        while (activeWeaponId(null) !== 'spread' && guard-- > 0) cycleTopTierWeapon(null);
        const bulletsBefore = count(bullets);
        fireBullet.call(scene, readyAt + 5000);
        laserState.activeUntil = playtestClockMs;
        laserState.readyAt = playtestClockMs;
        lastFired = playtestClockMs;
        updateWeaponText();
        return {
            beforeSwitch,
            toLaser,
            spawned: Boolean(spawned),
            melted: Boolean(spawned && !spawned.active),
            bossBefore,
            bossAfter: count(bosses),
            meltMs: meltUntil - now,
            rechargeMs: readyAt - meltUntil,
            rechargeHeld,
            restarted,
            spreadId: activeWeaponId(null),
            bulletsBefore,
            bulletsAfter: count(bullets),
            text: weaponText && weaponText.text ? weaponText.text : ''
        };
    },
    debugGrantWeapon() {
        const scene = getActiveScene();
        if (!scene) return null;
        applyWeaponPowerup(scene, player ? player.x : 400, player ? player.y : 300);
        return window.__novawingDebug.debugWeaponState();
    },
    debugAgeWeapons(ms) {
        const scene = getActiveScene();
        if (!scene) return null;
        tickSupernovaWeapons(scene, ms);
        return window.__novawingDebug.debugWeaponState();
    },
    debugWaveKeys() {
        return getLevelWavePatterns().map(pattern => pattern.key);
    }
};
