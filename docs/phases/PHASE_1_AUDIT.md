# Phase 1 — Full-Scene Audit

**Status:** complete · **Report written:** during the documentation phase
*(reconstructed from surviving evidence; flagged where unverifiable)*

## Objectives and original problems

Establish a baseline of every scene's visual and technical state before any
artwork passes: capture every scene in both world states from multiple
vantages, measure each scene's object composition, and produce tooling that
later phases could reuse for before/after evidence.

## Inspection findings / baseline evidence

- Audit covered all gameplay scenes plus title and opening cutscene:
  Village, Town Hall, Abandoned House, Lighthouse, Forest, Underground
  Tunnels, Research Station, Observatory, Lighthouse Upper.
- Per scene: player position, physics bounds, child counts split by
  textures/rectangles/texts, texture keys in use, and world-state label.
- The screenshots show all scenes at their pre-art state — flat placeholder
  rectangles/circles for most environments (e.g. Underground Tunnels was a
  dark flat rectangle field with no pixel art; Observatory had a flat
  telescope and plain tables).

## Files created

- `artifacts/phase1-audit/capture-all.mjs` — Playwright script: boot, per-scene
  stats, world-state switching, multi-vantage screenshots.
- `artifacts/phase1-audit/capture-boot.mjs`, `probe-scene.mjs`,
  `debug-start.mjs` — focused boot/probe helpers.
- 45 files total in `artifacts/phase1-audit/` including `audit-report.md`.

## Implementation details

- Sets all progression flags from `ENTRY_FLAGS` before starting a scene so
  every gated scene renders its full contents; `mainStoryCompleted` is
  deliberately left off to avoid story-end side effects.
- Uses the dev seam (`window.__phaserGame`) and `GOTO`-style scene starts
  with `{ devCheatBypass: true }`.
- Computes luminance statistics (mean brightness, non-black %, quantized
  color count, edge energy, near-black fraction) per capture — an objective
  baseline against which later art passes could be compared.

## Gameplay left unchanged

This phase changed no game code; it is pure evidence-gathering tooling.

## Build/tests

Not recorded at the time. *(Not verifiable — no logs survive.)*

## Evidence paths

- `artifacts/phase1-audit/` — 45 files. Key examples:
  `UndergroundTunnelsScene-normal.png`, `ObservatoryScene-normal.png`,
  `LighthouseScene-normal.png`, `TownHallScene-light.png`,
  `00-TitleScene-boot.png`, `99-OpeningCutsceneScene.png`.
  *(Audit note: an `audit-report.md` was mentioned in this report at
  documentation time but is **not present** in the directory — verified
  during the screenshot-evidence audit; not recreated.)*

## Defects discovered

The audit's purpose was to find them; per-scene findings were folded into
later phases (Town Hall fixes in 2A, art passes in 2B–2D). The audit itself
recorded no runtime errors during capture.

## Remaining limitations

- No Git history exists, so no diff-level record of the code state at audit
  time. `(unverifiable)`
- Exact audit date cannot be established from surviving files. `(unverifiable)`

## What this phase demonstrates

A measurement-first engineering habit: before changing anything, capture an
objective, replayable baseline — and commit the tooling that produced it so
the baseline can be regenerated or extended rather than trusted blindly.
