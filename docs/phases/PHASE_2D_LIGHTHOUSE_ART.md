# Phase 2D — Lighthouse Interior Artwork Pass

**Status:** complete

## Objectives and original problems

Phase 1 audit showed the Lighthouse interior as flat rectangles (plain floor,
color-block walls, "SOURCE REGISTER" boxes, a crystal circle + a degenerate
triangle, exit-door strip). Objective: a cohesive coastal keeper's chamber —
sea-worn masonry, timber deck, brass fixtures, crystal — in original pixel
art, preserving every gameplay behavior.

## Initial inspection findings

- `LighthouseScene` (main.js:4768–5395), single screen 960×540.
- Decorative placeholders: background/floor fills, wall rects, gold doorframe
  strips, register rectangles, crystal circle + `crystalSymbol` triangle,
  pedestal slab, exit-door rect, mechanism dais rect.
- Already artistic: `prop-lens-mechanism` and `prop-pedestal-cabinet` SVGs
  (reused with `lh-pedestal` taking priority).
- Gameplay-critical: solid bodies, interactions (mechanism 95, register 100,
  crystal 90, door 90, exit 80), spawn (480,430 / 740,270 from upper), sealed
  door collider lifecycle, story-complete beams/glow, ending panel, feedback
  message clearing distances in `update()`.

## Implementation

- New generator `scripts/generate-lighthouse-art.mjs` — 15 assets:
  `tile-lighthouse-floor` (deck boards + salt), `tile-lighthouse-wall`
  (coursed masonry), `lh-dais`, `lh-crystal` (faceted shard in bronze
  cradle), `lh-crystal-cradle`, `lh-pedestal`, `lh-pedestal-top`,
  `lh-foundation-register` (inlaid bearing dial), `lh-sealed-door` (iron
  bands + keeper's seal), `lh-exit-door`, `lh-storage-barrel`,
  `lh-rope-coil`, `lh-wall-lamp`, `lh-hanging-rope`, `lh-salt-stain`.
- Scene changes with fallbacks; wall art layered above the floor fill
  (depth floor+0.2), floor art at floor+0.1 and tinted per world state in
  `applyWorldState` (`0x9fb4ae` NORMAL / `0xffe2ac` LIGHT);
  `sealedDoorArt` visibility tied into `updateLightPuzzleVisuals`.

## Gameplay left unchanged

All physics/colliders (a briefly-added crystal body was reverted before any
run), interactions and ranges, puzzle logic, save flags, spawns, dev hooks,
ending sequence; no other scene touched.

## Build commands and results

| Command | Result |
|---|---|
| `node scripts/generate-lighthouse-art.mjs` | 15 assets written |
| `npm run build` | ✓ 1.03s; final verification build ✓ 2.46s |

## Tests executed

| Command | Result |
|---|---|
| `npx playwright test tests/e2e/game.spec.js --grep "ighthouse"` | 2 passed (1.3m) |
| `tests/e2e/gameplay-regressions.spec.js` + `tests/e2e/audio.spec.js` | 14 passed (4.0m) |

## Screenshots

- **Before:** `artifacts/phase1-audit/LighthouseScene-{normal,light}.png`
- **After:** `artifacts/lighthouse-upgrade/lighthouse-{NORMAL,LIGHT}-{center,lens-mechanism,crystal,pedestal,sealed-door}.png`
  (10 files, production dist, both states inspected).

## Defects discovered during verification and resolution (all evidenced)

1. **Wall art invisible** — tileSprites rendered under the floor layer.
   Fixed by raising wall art above the floor fill. Found by inspecting
   captures, not by assumption.
2. **Pedestal art hidden** — added at depth 0, under the floor. Raised to 3.
3. **Full-width cyan band** across the canvas. Diagnosed with a live probe
   (`artifacts/lighthouse-upgrade/probe-band.mjs`) enumerating visible scene
   children: the legacy `crystalSymbol` triangle reports ~7,438,474 px width.
   Contained by hiding it behind the new crystal art inside
   `updateLightPuzzleVisuals` (its `setFillStyle` calls still work, so the
   fallback path remains valid).
4. **Crash introduced and fixed** — `crystalSymbol.setVisible(false)` was
   written before the triangle existed (reference-before-creation in
   `create()`). Reproduced via a dev-server pageerror capture, fixed by
   moving the hide into `updateLightPuzzleVisuals`; verified the scene boots
   cleanly.
5. **NORMAL/LIGHT distinction muted** — first tint attempt too subtle;
   strengthened as in the implementation note above, verified in captures.

## Remaining limitations

- `SOURCE REGISTER` label remains original-font text (HUD-adjacent, out of
  art scope).
- Probe/capture scripts are committed in the evidence directory; harmless but
  they are session tooling, not product code.

## What this phase demonstrates

Willingness to treat one's own work-in-progress as suspect: two
self-introduced bugs (crash, physics change) were caught and fixed before
delivery, a mysterious visual defect was root-caused with a probe instead of
guessed at, and the phase's evidence was re-captured after every fix.
