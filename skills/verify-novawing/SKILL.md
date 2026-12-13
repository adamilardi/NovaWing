---
name: verify-novawing
description: Drive NovaWing the way a player and the bots do, and prove the game still boots, plays, and is not throwing. Use after gameplay, pause, difficulty, L3, controller, or bot-contract changes; for /verify-novawing, "verify the game", "run the bots", "playtest", or "make sure it still plays".
---

# Verify NovaWing

Proof is a Playwright run against a live canvas, not `node --check` alone. Syntax check is doctor, not play.

The feature map under `features/` is the source of which user paths exist. A run that only hits one convenient entry is incomplete when the map lists others.

## Launch

Prefer an isolated server the run owns:

```bash
node scripts/verify-novawing.mjs
```

That binds a free `127.0.0.1` port, waits until `/` answers, drives cases, writes `.verify-runs/<id>/`, then SIGTERM only the child it started.

Reuse a server you already started only when asked, or when `VERIFY_URL` / `NOVAWING_URL` is set:

```bash
NOVAWING_URL=http://127.0.0.1:4000/ node scripts/verify-novawing.mjs --doctor
```

Ready signal: HTTP 200 on `/` and `window.__novawingDebug.ready() === true`.

Do not kill by process name. Do not stop a server this run did not spawn.

## Doctor

Run this first whenever anything looks off:

```bash
npm run check
node scripts/verify-novawing.mjs --doctor
```

`--doctor` is `boot` only: status, canvas size, `getBotSnapshot().ready`, zero `pageerror`. Fail the instance if any of those miss. Do not drive pause, bots, or segment jumps on a doctor failure.

## Drive

Default gate (after a gameplay change):

```bash
npm run verify
```

Cases: `boot`, `desktop-move`, `controller`, `pause`, `difficulty`, `continues`, then the heuristic bot plays **L1, L2, and L3**. Each level starts at `?bot=1&level=N` and runs until win, death, or the cap (`VERIFY_L1_MS` default 120s, `VERIFY_L2_MS` default 150s, `VERIFY_L3_MS` default 240s). If L3 never reaches the vertical gauntlet, the same case jumps to `topdown` and the bot plays that too (`VERIFY_L3_GAUNTLET_MS` default 45s).

The default run is 9 cases. The harness has more — `polish`, `campaign-ranking`, `combat-polish`, `graphics-polish`, `flight-polish`, `pacing-routes`, `content`, `performance`, the `validation*` family, `laser`, `local-coop`, `coop-mode-picker`, `coop-level-scenarios`, `l2-canyon`, `l3-topdown`, `rl-policy` (full list in the `CASES` map in `scripts/verify-novawing.mjs`). Run one with `--case <ids>`. The NovaWing 2 Babylon prototype has its own proof: `node prototypes/novawing2/verify.mjs babylon` (CI's `play-smoke` job runs only this skill's `--doctor`).

One mapped feature:

```bash
node scripts/verify-novawing.mjs --case boot
node scripts/verify-novawing.mjs --case controller
node scripts/verify-novawing.mjs --case continues
node scripts/verify-novawing.mjs --case l1-bot
node scripts/verify-novawing.mjs --case l2-bot
node scripts/verify-novawing.mjs --case l3-bot
```

Full coverage (same level bots plus RL policy on L1–L3; a missing `rl/weights/bc-policy.json` fails the case):

```bash
npm run verify:full
```

Manual / heuristic bot (campaign, needs a server on `NOVAWING_URL` or :4000):

```bash
RECORD_VIDEO=0 DURATION_MS=90000 npm run bot
```

The campaign now runs **L1→L4** (NEON REEF is campaign level 4; bonus starts at L5). Fresh proof (2026-12-13): 435s sim time, 3 bosses cleared and the L4 boss killed (`victoryPending: true`) when the trial ended, score 36090, `continuesUsed: 4`. Read `bossesCleared` and `maxLevel`, not `won` alone: a trial can end with `won: false` while `victoryPending` is true because the results advance that registers the campaign win has not run yet.

Named playtest scenarios (heuristic by default, `EXPERT=policy` for the RL weights):

```bash
SCENARIO=l1-start,l2-canyon,l3-intro TRIALS=1 npm run rl:playtest
EXPERT=policy SCENARIO=l1-start TRIALS=1 npm run rl:playtest
```

Stable handles:

- Canvas: `#game-container canvas`
- Debug: `window.__novawingDebug` (`ready`, `getBotSnapshot`, `getPlayerState`, `setBotInput`, `setGamepad`, `togglePause`, `getDifficultyMode`, `setSegment`)
- Query: `?bot=1` (unranked, extra lives, 8× clock), `?level=1|2|3`, `?diff=easy|normal|hard`, `?timescale=` (bot clock; `TIMESCALE=1` keeps real time)
- Headless live bots and controlled playtests step fixed 16 ms frames inside the page and skip drawing. Wall-time caps still apply. `FAST_PLAY=0` keeps the animation-frame clock. `HEADLESS=0` and `RECORD_VIDEO=1` keep drawing.
- Snapshot: `getBotSnapshot().timeScale`, `.time` / `.elapsedMs` follow the playtest clock on bot sessions
- Chromium: headless unless `HEADLESS=0`. Headed windows steal desktop focus.

User-path keys for pause/difficulty: `P` / `Esc` pause, `D` / arrows cycle difficulty. Do not use debug setters for those cases.

`setSegment` is allowed only for the L3 jump entry in `features/level-3-singularity.md`. It is not a substitute for a campaign clear.

## Evidence

Artifacts live in `.verify-runs/<runId>/` and `.verify-runs/latest.json`. Cleanup must not delete them.

A case passes only with:

- The action (key, bot install, or named scenario)
- The resulting snapshot fields (progress, score, pause flag, segment/orientation, pageerrors)
- A screenshot in that run directory for canvas cases

`pageerror` is always a fail. Heuristic/RL death is not a fail. A level bot fails unless the ship moved, fired, or scored a kill during the run. The wave clock, enemies already on screen, and a segment written by `setSegment` do not count. L2 still has to show walls, and L3 still has to reach vertical combat (intro play plus the topdown fallback). `rl-policy` also fails when the weights file is missing, the policy tick throws, or it never writes an action.

`npm run check` is not play proof.

Known case status (2026-12-13, do not chase blindly):

- `content` currently fails on atlas sprites: the game crops atlas cells to canvas textures, so `texture.getSourceImage()` never equals the authored source image the case asserts. This predates recent work (no texture code changed) and the case is not in the default gate or CI. Fix the case assertion or the atlas path deliberately, with the texture owner.
- `polish` can flake once with a 30s `waitForFunction` timeout at its RETRY step (observed 2026-12-13; an isolated RETRY probe restarted in 2.5s and the rerun passed). Rerun the case once before treating a lone timeout as a regression.

## Cleanup

If the harness spawned `server.js`, it SIGTERMs that child on exit (SIGKILL after 2s). Leave `npm start` on :4000 alone.

Proof files stay under `.verify-runs/`.

## Helpers

| Command | What it proves |
|---|---|
| `npm run verify` | Boot/move/controller/pause/difficulty/continues, then heuristic bot on L1+L2+L3 |
| `npm run verify:doctor` | Boot only |
| `npm run verify:full` | Same, plus RL policy on L1–L3. Missing weights fail the case |
| `node scripts/verify-novawing.mjs --case <ids>` | Subset |
| `npm run rl:playtest` | Scenario taxonomy (needs a live URL) |
| `npm run bot` | Heuristic campaign attempt (needs a live URL) |
