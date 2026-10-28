# Phase 2E — Lighthouse Upper Artwork Pass

**Status:** complete

## Objectives and original problems

Phase 1 audit showed the Lighthouse Upper lamp room as flat placeholder
rectangles: a bare color-block room, plank-ruled floor lines, a plain
window opening, box-shaped furniture and a strip-shaped journal. Objective:
a cohesive coastal lamp room — salt-bleached deck, pale cladding, the
lantern assembly as centrepiece, the keeper's journal on its reading stand —
in original pixel art, preserving every gameplay behavior.

## Initial inspection findings

- `LighthouseUpperScene` (main.js ~6609), single screen 960×540.
- Decorative placeholders: background/floor fills, plank ruling lines,
  window rectangles/circles/ellipses/triangles, furniture rectangles,
  journal rectangle + line, exit-door rect.
- Gameplay-critical (preserved): scene gate on `lighthouseLightPuzzleSolved`,
  solid bodies + colliders, spawn (135, 430), journal interaction (range 90,
  clue → `lighthouseUpperClueFound` flag, story text, objective updates),
  exit interaction (range 80, `returnFromUpper`), camera follow, atmosphere
  palette, dev hooks.

## Implementation

- New generator `scripts/generate-lighthouse-upper-art.mjs` — 13 assets:
  `tile-lighthouse-upper-floor` (salt-bleached deck boards),
  `tile-lighthouse-upper-wall` (pale vertical cladding), `lu-lantern-core`
  (brass column + crystalline lamp ring + crown), `lu-storm-pane`,
  `lu-keeper-journal` (open journal on reading stand — the interaction
  focus), `lu-barometer`, `lu-chart-drawer`, `lu-rain-barrel`,
  `lu-signal-flags`, `lu-sea-spray`, `lu-rope-coil`, `lu-lamp-glow`,
  `lu-moon-veil`. Same conventions as prior generators (hand-written PNG
  encoder, seeded LCG, per-scene palette derived from the keeper's chamber
  one shade brighter).
- Scene changes (main.js): preload group for the 13 `lu-*` keys + 2 upper
  tiles; art layers with fallbacks; floor fill moved to depth −9 with deck
  tileSprite at −8; wall cladding tileSprites over the three pier solids at
  depth 0.5; placeholder plank lines hidden only when floor art loads;
  journal placeholder rectangle set alpha 0 when journal art loads (the
  rectangle stays as the interaction target); lantern glow/core, window
  moon-veil, and non-colliding dressing added at decorative depths.
- `applyUpperWorldState()` (mirroring DECISION_LOG D8): floor + wall art
  tinted `0x9fb4ae` NORMAL / `0xffe2ac` LIGHT.

## Gameplay left unchanged

Scene gate, physics/colliders, both interaction ranges and their
actions/sfx, save flags (`oldKey`, `brassLens`, `lighthouseUpperClueFound`),
spawn point, world-state key handling, atmosphere palette values, camera,
dev hooks (`devCheatBypass` path, cheat panel), `window.__phaserGame` seam.
No other scene touched; no existing assets deleted or modified.

## Build commands and results

| Command | Result |
|---|---|
| `node scripts/generate-lighthouse-upper-art.mjs` | 13 assets written |
| `npm run build` | ✓ 1.43s (plus intermediate verification builds, all clean) |

## Tests executed

| Command | Result |
|---|---|
| `npx playwright test tests/e2e/game.spec.js --grep "ighthouse"` | 2 passed (29.0s + 6.6s) |
| `npx playwright test tests/e2e/gameplay-regressions.spec.js tests/e2e/audio.spec.js` | 11 passed |

## Screenshots

- **Before:** `artifacts/phase1-audit/LighthouseUpperScene-{normal,light}.png`
- **After:** `artifacts/lighthouse-upper-upgrade/lighthouse-upper-{NORMAL,LIGHT}-{center,lantern,journal,chart-drawer,exit}.png`
  (10 files, production dist, both states inspected).

## Defects discovered during verification and resolution (all evidenced)

1. **New PNGs rejected by Phaser** — console reported
   "Failed to process file … image lu-lantern-core" for every `lu-` asset,
   scene fell back to placeholders. Root cause: this session's generator
   copied the shared CRC-table build but with the `c >>>= 1` increment moved
   outside the branch, corrupting every CRC. Fixed by restoring the exact
   proven encoder loop; all 13 assets then loaded. Found by a live probe
   (`probe-scene.mjs`), not by assumption.
2. **Tile art invisible** — the deck/wall tileSprites at depth −8/−7
   rendered under the depth-0 placeholder fills (the Phase 2D layering
   lesson). Fixed by moving the floor fill to −9 and raising the cladding
   to 0.5; the plank ruling lines are hidden only on the art path.
3. **Moon-veil decal misplaced** — first placement floated a small cloud
   patch over the wall next to the window. Resized to the window opening
   (340×136 at depth −5, matching the sky rectangle).
4. **Signal flags over the window** — initial position (350, 120) hung the
   pennants inside the sky opening. Moved to the wall pier at (255, 130).

## Remaining limitations

- The barometer and rope coil are small dressing pieces; they are placed
  for balance but could deserve dedicated wall plates in a future polish.
- `SOURCE REGISTER`-style text labels elsewhere are out of art scope
  (unchanged from Phase 2D).

## What this phase demonstrates

The same verification-first discipline as 2B–2D applied to a fresh scene:
a broken CRC routine was caught by console-error probing rather than
accepting the fallback look, the inherited layering rule was applied
proactively (floor fill under art), and every fix was re-captured before
sign-off. No gameplay object moved; the journal's interaction target is
invisible art-coincident geometry, per DECISION_LOG D3.
