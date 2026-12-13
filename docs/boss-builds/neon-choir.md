# Neon Choir

Campaign level 4, NEON REEF. Horizontal fight. The choir sings tide
resonance: horizontal beam lanes that bracket the pilot, plus delayed
seeker motes that bloom at walking slots beside the lanes. Phase 1 is
one lane and two motes. Phase 2 uses two lanes and three motes. Phase 3
adds two three-angle volleys after the beams stop. Motes detonate into slow homing orbs,
so the safe pocket is beside the lanes — never inside them. The boss
stays exposed throughout the fight. A short damage floor in phases 1
and 2 gives their patterns time to appear under sustained fire.

Production sprite: `assets/bosses/neon-choir.png` (`neonChoir`, display
width 340). Background: `assets/levels/neon-reef.png`. Animation
manifest: `assets/levels/neon-reef/animation-manifest.json` (version 1).
Behavior id: `neonChoir` in `src/boss-director.js`, attack kind
`tideResonance` (exclusive: no other behavior returns it). Parts are
slices of that sprite — crowns lunge on windup, fins/tail breathe, hull
recoils on fire. Crown charge rings and mote links preview the exact
plan; root collision stays on the unarticulated body (crowns + hull,
tendrils excluded).

Practice entry is `?level=4&diff=hard`. Windup lasts 1,250 ms in every mode.
Telegraphs, motes, and delayed detonations all run on the simulation
clock and clean up on defeat/retry/skip via the segment scope.
