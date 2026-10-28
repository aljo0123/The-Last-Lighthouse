# Phase 2B — Underground Tunnels Artwork Pass

**Status:** complete · **Follow-up (test reliability):** complete

## Objectives and original problems

Phase 1 audit showed the Underground Tunnels rendered as flat placeholder
rectangles (dark field, no pixel art). Objective: replace decorative
placeholders with original, cohesive pixel art while preserving every gameplay
behavior.

## Initial inspection findings

- `UndergroundTunnelsScene` (main.js:6664–7416), world 5000×2200.
- Decorative placeholders: floor fills + checker pattern, wall rectangles,
  support beams (24×150 rects + 60×16 caps), crate rects, pool + ripple bars,
  cable rects, root rects, symbol/equipment/log boxes, sealed-door rects.
- Gameplay-critical (preserved): all `solidObjects` bodies, interaction ranges
  (log 95, symbols 110, mechanisms 95, doorway 120, exits 100–120), spawn
  logic (`returnFromResearchStation` → 4620,1200 else 150,1100), puzzle
  sequence, NORMAL/LIGHT `applyTunnelWorldState`, camera/HUD.

## Implementation

- New generator `scripts/generate-tunnels-art.mjs` — same conventions as prior
  generators (hand-written PNG encoder, seeded LCG, per-scene palette).
- 19 assets: `tile-tunnels-floor` (flagstones+silt), `tile-tunnels-wall`
  (ashlar+moss), and 17 `tu-*` props (support, pipe-run, pipe-vertical, crate,
  barrel, lantern, debris, moss-patch, water-pool, wall-symbols,
  maintenance-log, broken-equipment, sealed-door, resonance-core,
  survey-record, return-chain, station-portal).
- Scene changes (main.js): preload group for the 19 keys; art layers with
  fallbacks in `createTunnelFloor`, `createTunnelWall` (collision rects set to
  alpha 0, art tileSprite above), supports/crates/log/equipment/symbols/door,
  `createPool`, deep-chamber props; non-colliding dressing (pipes, barrels,
  lanterns, debris, moss).

## Decisions and alternatives

- Art-over-collision layering instead of replacing bodies (see DECISION_LOG
  D2/D3/D4).
- Kept `prop-crate` as a secondary fallback for crates before falling back to
  plain rectangles.

## Gameplay left unchanged (explicit)

Movement, collisions, spawn positions, exits, interaction ranges, clues,
puzzle logic, world-state behavior, progression gates, camera/HUD. No other
scene touched; no assets deleted.

## Build commands and results

| Command | Result |
|---|---|
| `node scripts/generate-tunnels-art.mjs` | 19 assets written |
| `npm run build` | ✓ built in 5.98s |

## Tests executed

| Command | Result |
|---|---|
| `npx playwright test tests/e2e/game.spec.js --grep tunnel --timeout 90000` | 3 passed |
| `tests/e2e/gameplay-regressions.spec.js` | 8 passed |
| `tests/e2e/audio.spec.js` | passed |
| `npx playwright test tests/e2e/production-build.spec.js` | 4 passed |
| default-timeout run of the tunnels tests (pre-fix) | 1 failed: "deeper tunnel interactions…" exhausted 30s at the post-reload persistence re-check stage |

## Screenshots

- **Before:** `artifacts/phase1-audit/UndergroundTunnelsScene-{normal,light,east,southeast}.png`
- **After:** `artifacts/tunnels-upgrade/tunnels-{NORMAL,LIGHT}-{west-spawn,mid-log,symbols,sealed-door,deep-chamber}.png`
  (10 files) — captured against the production dist, both states inspected
  visually.

## Defects discovered during verification and resolution

- **Default-timeout flake.** Follow-up (verification-only, no file changes)
  established: not deterministic (8,154 ms pass alone; 4,372/7,251/8,206 ms
  with all three tests); no Git history and no baseline reports existed, so
  "pre-existing" was *not* claimed; the slow segment is the second scene boot
  after `page.reload()` under concurrent server/browser load. Resolution:
  `test.setTimeout(60_000)` added to the test at `tests/e2e/game.spec.js:360`
  (matching its sibling's pattern; zero assertion changes). Verified: all 3
  tunnels tests pass with the default command (25.7 s).

## Remaining limitations / follow-ups

- The tunnels generator's seed values are arbitrary constants; fine, but a
  future pass could document chosen seeds per asset for aesthetics tracking.

## What this phase demonstrates

Scope discipline (art-only change under strict preservation rules), honest
test reporting (the flake was reported, not hidden), and evidence-driven
triage of a flaky test before any fix was chosen.
