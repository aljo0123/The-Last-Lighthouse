# Phase 2C — Observatory Artwork Pass (with lens-polish follow-up)

**Status:** complete (two sub-efforts: the artwork pass, and the separately
approved lens-alignment polish)

## Objectives and original problems

Phase 1 audit showed the Observatory as flat placeholders (bare circle
telescope ring, "LOG" text box, plain chart table). Objective: a mysterious
astronomical research chamber in original pixel art — detailed telescope,
celestial instruments, star charts, brass mechanisms, stone architecture —
with all gameplay preserved.

## Initial inspection findings

- `ObservatoryScene` (main.js:8226–8760), world 2200×1500.
- Decorative: floor/wall fills, 28 star-speck circles, telescope pedestal/tube
  visuals, log box, chart table/surface.
- Gameplay-critical: physics bodies, interaction ranges (log 125, chart 155,
  telescope 130, rings 100, exits 100), `chartHiddenLines/Points` LIGHT-only
  visibility, `telescopeLens` recolor, ring `setFillStyle` in puzzle logic,
  `lighthouseSightline`, bearing-route toggles.

## Implementation

- New generator `scripts/generate-observatory-art.mjs` — 14 assets:
  `tile-observatory-floor` (marble chequer + brass inlay),
  `tile-observatory-wall` (stone + star frieze), `ob-telescope` (brass
  refractor, finder scope, counterweight), `ob-meridian-ring`,
  `ob-chart-table`, `ob-log-book`, `ob-globe`, `ob-orrery`, `ob-astrolabe`,
  `ob-star-specks`, `ob-candle-stand`, `ob-rug`, `ob-dome-aperture`,
  `ob-shutter-crank`.
- Scene changes with fallbacks; ring/table/log visuals replaced by art with
  the original rectangles kept (alpha 0) as hitboxes.
- Pre-requisite executed first: one-line test hardening
  (`test.setTimeout(60_000)` at game.spec.js:360), confirmed with the default
  Playwright command: 3 tunnels tests passed (25.7 s).

## Gameplay left unchanged

Spawn (400, 750), collisions, all interaction ranges/prompts, evidence chain
(log → chart → telescope NORMAL+LIGHT), three-ring meridian sequence,
objectives, camera/HUD; other scenes untouched.

## Build commands and results

| Command | Result |
|---|---|
| `node scripts/generate-observatory-art.mjs` | 14 assets written |
| `npm run build` | ✓ built in 1.68s |

## Tests executed

| Command | Result |
|---|---|
| `game.spec.js` + `gameplay-regressions.spec.js` + `audio.spec.js` | 28 passed (4.0m), incl. both Observatory tests |

## Screenshots

- **Before:** `artifacts/phase1-audit/ObservatoryScene-{normal,light}.png`
- **After:** ⚠️ `artifacts/observatory-upgrade/` contains only the capture
  script (`capture-observatory.mjs`); the 10 screenshots named here at
  documentation time are **not present** on disk (verified during the
  screenshot-evidence audit; not recreated, per the no-fabrication rule).
  Current-state Observatory captures exist as the *lens-polish* after-set:
  `artifacts/lens-polish/observatory-{NORMAL,LIGHT}-{west-entry,telescope,meridian-rings,chart-gallery,deep-corner}.png`
  — which therefore serves as the surviving visual record of the completed
  artwork pass (it was taken after the lens fix, which itself came after this
  pass).

## Follow-up: telescope lens alignment (separate approved task)

- **Issue:** lens glow floated ~11 px off the artwork's eyepiece; the old tube
  rectangle was invisible.
- **Diagnosis (computed, not guessed):** sprite centered at (1000, 706) at
  1.2× from a 200×150 source puts the drawn eyepiece at (1079, 657); the lens
  circle was at (1087, 649) r=16.
- **Fix:** one edit in `createObservatoryFixtures` — lens moved to
  (1079, 657) r=13 with a derivation comment. Only position/radius changed;
  `setFillStyle` recolor path untouched.
- **Verification:** build ✓ (2.46s); `--grep "Observatory|observatory"` →
  4 passed (1.2m); 10 fresh captures in `artifacts/lens-polish/`. **Note
  (from the later screenshot-evidence audit):** this lens-polish set is also
  the only surviving "after" capture record for the Phase 2C artwork pass
  itself — the observatory-upgrade screenshots were verified missing, so the
  report's Screenshots section has been amended rather than the history being
  recreated. Glow sits on the eyepiece; LIGHT recolor still driven by
  `applyObservatoryWorldState`.

## Defects and resolutions

- Lens offset (above) — fixed by computed repositioning.
- The old tube rectangle being invisible was intentional (art carries
  visuals); documented rather than "fixed" to avoid touching gameplay objects.

## Remaining limitations

- The legacy placeholder triangle (crystal) issue discovered later belongs to
  Phase 2D; recorded there.

## What this phase demonstrates

Computed alignment of procedural art with gameplay objects, and a
minimal-change polish pass with its own evidence set rather than re-editing
the phase's history.
