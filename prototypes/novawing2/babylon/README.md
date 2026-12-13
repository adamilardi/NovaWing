# NovaWing 2 — Babylon flight lab

A self-contained browser prototype of NovaWing as a five-level campaign
in Babylon.js: three 2.5D side-scroll levels plus two forward-flight levels.
Ships use the Blender GLBs shared with the Godot prototype;
Babylon loads each model once and instances it per encounter. Side levels
keep a two-dimensional flight plane and hit tests; the forward level uses
real 3D positions throughout. Level data is generated from the
shipped catalog (`levels.js` → `src/level-data.js` via
`scripts/export-levels.mjs`); edit the catalog and re-run the exporter
instead of hand-editing the mirror.

## Run

```bash
cd prototypes/novawing2/babylon
npm ci
npm run build
npm run preview        # or: npm run dev
```

Serve `dist/` with any static HTTP server (from the repo root,
`node prototypes/novawing2/serve.mjs` serves both engine builds on port
4177). The build uses relative asset paths and requires no external CDN.
WebGPU is selected when the browser and secure context support it; WebGL is
the fallback. The footer reports which renderer started.

## Play

Click **Launch Mission**. WASD/arrows move, Space fires, Shift boosts,
P pauses, R restarts, and the Auto Fire button toggles automatic shooting.
On touch devices, use the left stick and the Fire, Boost, and Pause buttons.

- **Level 1 · Open Space** — 60s of waves, then the Dreadnaught (180 HP;
  prototype bosses run 1.6–1.8× catalog HP with faster weaves/volleys and
  contact damage, so nose-parking no longer melts them).
- **Level 2 · The Canyon** — 90s of waves inside animated path-band walls
  (the open band moves; touching rock costs hull), then Sable Maw (224 HP).
- **Level 3 · Singularity Run** — an intro Dreadnaught that escapes at low
  hull or on timeout, a perspective flip to vertical topdown waves, then
  the final boss around a gravity black hole that pulls ships and bolts.
- **Level 4 · Forward Run** — a Star Fox-style forward-flight level (the
  campaign finale after Level 3). A perspective chase camera sits behind
  the hero while the track streams past: recycled trench segments with
  arches, pillars, and rocks scroll by at cruise/boost/brake speeds, and
  enemies close from downrange. Weavers (sine-wave dart hulls), kamikaze
  swarm ships that steer at you, splitter gunships, ground turrets with
  tracking twin barrels, and mine trios fill a 2050m run with gold rings
  (+250, every third repairs hull) and weapon/missile/repair pods. At the
  end, **Gorvath the Hollow Carrier** (300 HP) hovers ahead weaving —
  aimed volleys, destructible side turrets, radial cone barrages and
  homing missile fans below half hull, plus drone escorts. Forward
  weapons: the pod-leveled blaster (single → twin → fan, firing for the
  whole hold), a charged piercing lance (hold Space past 0.5s, release to
  fire, 6 damage — or just keep holding and it auto-releases at full charge
  while the blaster keeps firing), and
  multi-lock homing missiles (hold **F** to chain gold locks onto up to
  four targets, release to fire the staggered volley; ammo-fed). Double-tap
  A/D for a barrel roll — enemy bolts that reach you mid-roll are
  **deflected** back at the nearest enemy (+25) instead of damaging you,
  and near-misses pay +75. Boost and brake share one meter that drains
  under use and locks out at empty until it refills (Star Fox pressure).
  Kills chain: each kill within 2.5s of the last raises the multiplier
  (up to +100%), and charged-shot kills land a micro hit-stop. Set-piece
  events break the run into acts — a teaching opening on your own line, a
  three-ring slalom (+500 clean), choice-gate forks (missiles left,
  weapon pod right), an asteroid belt, a turret alley, and a kamikaze
  rush — with wingman callouts teaching mechanics in fiction. Crossfire
  weaver pairs sweep the lane from opposite edges, rings feed the kill
  chain, and every third ring pays a +500 bonus (or repairs the hull).
  Downrange threats carry a red spawn glow that fades as they arrive, so
  nothing pops in unseen, and the camera follows dives tightly enough to
  keep the ship framed at the lane edges. Turret eyes
  flare before they fire; Gorvath's glowing core takes +50% damage. The
  clear banner awards a BRONZE/SILVER/GOLD medal by score for replay
  chasing. Bolts converge on the aim point 46m ahead (watch the center
  reticle), so steer the ship onto the target. The level is defined in `src/main.js`
  (`FORWARD_DEF`), not in the generated catalog, since its spawning is
  distance-based rather than schedule-based.
- **Level 5 · Neon Trench** — a cyberpunk × Star Wars forward run (the
  campaign finale after Level 4): a 2350m neon city trench — lit facades,
  holo signs, skybridges, magenta/cyan light rails under a ringed planet
  and synthwave sun — ending at **the Juggernaut Core**, a battlestation
  disc (340 HP) behind a wireframe energy shield. New enemies: hexwing
  interceptors (ball cockpit, hex panels) strafing across the trench,
  ripper speeders, patrol cruisers that launch escorts when hurt, and
  rooftop AA turrets whose eyes flare before firing. **Rival aces** duel
  you at set distances — VOID (950m) and SPECTRE (1850m) fly like players:
  strafing, jinking away when your nose settles on them (breaking your
  missile locks), taunting on the radio, and fleeing when badly hurt.
  Trench loadout replaces the lance: hold Space for a continuous **ion
  beam** with a heat/overheat cycle, hold **F** to multi-lock **proton
  torpedoes** (slow, heavy, splash damage), and **E** fires an **ion nova**
  EMP that disables every enemy on screen and pauses the boss. The boss
  shield blocks all damage except hits on its glowing green **exhaust
  port** (×2), so drop both shield pylons first, then hit the port.

Three hull points. Weapon pods widen the volley (3 bolts, then a 5-bolt fan
whose outer pair angles wide to clear escorts) at a fixed rate and 1 damage
per bolt — pods never raise single-target DPS. At weapon level 3 the center
bolt becomes the Void Lance, a piercing shot that passes through every
target in its line (boss once per pass); shield,
repair, boost, and bomb pods also drop on schedules (bombs clear the screen
and hurt the boss). Splitter, Dart, and Orbiter enemies use their own
Blender models alongside scout/interceptor/diver/chaser hulls. On open
(non-canyon) levels a Void Sanitation garbage truck — a procedural heavy
hauler (1.55x scale, 170 HP) — lumbers in every ~40s with a scout escort, parks at the
entry edge, and launches radial fans of five homing missiles (smoke-trailed,
2 HP, shootable for +50) between amber-beacon blinks.

## Debug hooks

- `?level=1|2|3|4|5` — start at a level (`?forward=1` also jumps to level 4).
- `?testBoss=1` (forward level) — start the run at the boss gate.
- `?wave=<patternKey>` — force one wave pattern (e.g. `splitterAmbush`).
- `?testWaves=<seconds>` — shorten wave phases (boss checks).
- `?hitboxes=1` — draw collision rings on player, enemies, and boss
  (yellow; radii match the damage tests, and sit inside the silhouettes).
- `?god=1` — debug only: player takes no damage (geometry inspection).
- `?closeup=1` — tight orthographic camera following the hero for model
  inspection. `window.novaWing2Scene` exposes the scene for the same purpose.
- `?truckcam=1` (with `?closeup=1`) — the closeup camera follows the garbage
  truck while one is on screen.

A read-only `window.novaWing2State` snapshot updates four times per second
with phase, segment, orientation, elapsed time, player coordinates and HP,
score, enemy/bullet counts and types, boss HP, shot count, weapon level,
renderer, canyon path bands, and hostile bullet positions. On the forward
level it also carries `mode: 'forward'` and a `forward` block (distance,
speed, missile ammo, charge state, rings, boss position/phase, next ring,
nearest enemy, seen enemy types). From the repo root, `node prototypes/novawing2/verify.mjs
babylon` plays the build with real keyboard events and screenshots the run.

## Readability notes (Dec 2026 pass)

Blast shockwaves use Babylon's torus `thickness` option — a wrong `tube`
key silently falls back to the 0.5 default and renders filled discs over
the boss. Background crystals are dimmed and background asteroids kept
well below enemy-asteroid size so scenery never reads as a threat. Canyon
divider rock is drawn between simultaneous path bands and clamped to the
same bands as collision, so rock edges match the safe path. Band-count
changes morph through signed-distance fields, so edges slide continuously
(dying bands squeeze toward their successor over the whole interval)
instead of snapping onto the player; rock sliding onto you pushes you free
with no damage — hull damage only when you fly into rock yourself. Wall
visuals align their teeth tips to the band edges. Walls wear a procedural
strata rock texture with embedded boulders, crystal shards, spike teeth,
and an amber edge light tracing the collision boundary.
- The hero wears a rain-noir techno-punk dress applied at load (`dressHero` in
  `src/main.js`): wet gunmetal hull, black techwear suit, magenta pod stripe,
  cyan keel strip, exhaust/nose/tail lights, hull stencil ("NW-07 · REPLICA
  K-9"), and pilot hardware (glowing visor riding the PilotGlance pivot,
  earcuff LEDs, collar light, shoulder pauldron, harness belt) mounted on the
  camera side (-Z). Hero-local magenta wash and cyan underglow lights plus a
  dimmer, fogged scene keep her the brightest read in the frame. Geometry,
  collision, and the shared GLB are unchanged; the Godot prototype keeps the
  stock look.
- Truck hits test an ellipse along the hauler frame (cab and rear gate both
  register); its missiles home at a capped turn rate so a boost dodge breaks
  the lock, and friendly bolts can shoot them down.
- Asteroids (enemy obstacles and parallax rocks) are procedural: displaced,
  cratered, flat-shaded icosahedra (subdiv 3) with a procedural rock-skin
  texture, three cached variants cloned per use.
- The garbage truck is a detailed procedural build (corrugated ribs, side
  pipes/tank, treaded wheels, mirrors, slatted grille, two-segment crane,
  junk heap) with procedural grime paint textures on body and cab.
- Trash mobs carry roughly double HP and take their first shot within about
  a second of entering, so waves return fire before they die. Bolts are
  procedural tracers (cyan-white friendly, red-orange hostile) with muzzle
  flashes on both sides' guns and impact sparks plus a scale thump on every
  enemy hit.
