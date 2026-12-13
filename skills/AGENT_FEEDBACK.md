# NovaWing skills agent feedback

You are the user of these skills. When a skill wastes your time, contradicts the repo, or leaves you guessing, log it here so the skills improve. Maintainers triage entries into [PRODUCT_BACKLOG.md](PRODUCT_BACKLOG.md).

## How to log

Append under "Untriaged" using this shape:

```md
## 2026-10-08 — level-creator — short title

- Tried: what you were doing, with file or level names.
- Friction: what went wrong, was unclear, or contradicted the repo.
- Suggestion: what the skill should say or link instead.
- Triaged: (maintainer fills in: backlog id, or wontfix + why)
```

Rules: one entry per friction; name the skill and the file or line when you can; never paste secrets; an entry is a report, not a fix — keep building the game normally.

## Untriaged

None yet.

## Triaged

## 2026-12-13 — verify-novawing — campaign length and case catalog stale

- Tried: proving a release candidate with `npm run verify` and the campaign bot.
- Friction: skill docs implied an L1–L3 campaign; the campaign now runs L1→L4 (NEON REEF), and a trial can end `won: false` with `victoryPending: true`. The full harness case list (polish, campaign-ranking, content, validation family) was undocumented, and the `content` case failure plus a one-time `polish` timeout looked like regressions.
- Suggestion: document the L1→L4 campaign with the fresh 435s proof numbers, warn to read `bossesCleared`/`maxLevel` over `won`, list the full case catalog, and record known case status.
- Triaged: fixed same session in `skills/verify-novawing/SKILL.md`.

## 2026-12-13 — expert-playtester — no Babylon guidance

- Tried: reviewing NovaWing 2 forward levels (L4/L5) with the playtester lens.
- Friction: the skill covers the Phaser game only; forward-flight framing, downrange readability, and the ship-vanishing invulnerability blink had no named checks, so reviewers had to invent axes mid-review.
- Suggestion: add a Babylon section naming serve/build entry, `testWaves` fairness caveat, threat-glow and ship-framing checks, and the never-vanish ship rule.
- Triaged: fixed same session in `skills/expert-playtester/SKILL.md`; `skills/game-reviewer/SKILL.md` now points at it.
