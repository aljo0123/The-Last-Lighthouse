# Portfolio Evidence Map — The Last Lighthouse

Each row connects a portfolio claim to implementation, test, or artifact evidence.
Historical rows describe the documented art phases; current finalization checks
are listed separately below. The root README and contribution record give a
short project overview and transparent authorship context.

## Claims → evidence

| # | Claim | Evidence |
|---|---|---|
| 1 | Built a multi-scene browser game with Phaser 4, JavaScript, and Vite | `src/main.js`, `src/audio.js`, `package.json`; current production build passes |
| 2 | Implemented NORMAL/LIGHT world states that affect puzzle clues, visuals, and audio mix | `WORLD_STATES`, `toggleLightShift()`, scene world-state handlers, `src/audio.js`; state transition assertions in `game.spec.js` and `audio.spec.js` |
| 3 | Implemented a multi-scene narrative and gated puzzle chain | Scene gating and ending review in `src/main.js`; opening text and narrative assertions in `opening-cutscene.spec.js`; see attribution limits in `INDIVIDUAL_CONTRIBUTIONS.md` |
| 4 | Built an original procedural pixel-art pipeline | `scripts/generate-*.mjs`, `docs/ART_PIPELINE.md`; seeded generators and PNG encoder are inspectable. Asset counts in the older phases are historical, not a verified current total. |
| 5 | Wrote a custom PNG encoder (no image libraries) | `scripts/generate-tunnels-art.mjs` lines 1–100 (CRC32, IHDR/IDAT/IEND assembly) |
| 6 | Separated visual layers from physics and interactions during scene-art work | `addArtSprite`, plain collision rectangles, marker-based interaction system; final regression and scene suites pass. Village exterior art is still uncommitted work and not claimed as finalized. |
| 6b | Established a version-controlled baseline for the portfolio | Git initialized post-2D (commit `a5e8aa2`); screenshot-evidence audit recorded in `docs/README.md`; case study in `docs/VISUAL_DEVELOPMENT_CASE_STUDY.md` |
| 7 | Diagnosed a visual-only defect to its root cause with a live probe | `artifacts/lighthouse-upgrade/probe-band.mjs` output → crystal triangle ~7.4M px width → one-line containment |
| 8 | Measured and hardened a slow persistence test without weakening its assertions | Historical probe and test results in `docs/TESTING_AND_QUALITY.md`; timeout is scoped to one test in `tests/e2e/game.spec.js` |
| 9 | Maintained regression test coverage across an art overhaul | `tests/e2e/gameplay-regressions.spec.js` (8 tests), `tests/e2e/audio.spec.js`, `production-build.spec.js` (4 tests) |
| 10 | Verified the production bundle loads under a nested path and excludes dev tools | `tests/e2e/production-build.spec.js` (4/4 current finalization run) |
| 11 | Preserved screenshot evidence across documented visual phases | Phase evidence directories listed below. ⚠️ The Phase 2C after-set under `artifacts/observatory-upgrade/` is missing; `lens-polish/` is the later surviving Observatory capture set. |
| 12 | Engineered for graceful degradation | `addArtSprite` null-check + fallback branches in all four upgraded scenes |
| 13 | Documented engineering decisions and trade-offs | `docs/DECISION_LOG.md` (D1–D9), per-phase reports under `docs/phases/` |
| 14 | Disclosed AI-assisted implementation and limits on historical authorship claims | `docs/INDIVIDUAL_CONTRIBUTIONS.md` |

## Current finalization verification
- Production build: `npm run build` passed in 2.40 s; Vite reported the known
  large JavaScript chunk advisory (1,561.67 kB minified).
- End-to-end suite: `npx playwright test --reporter=list` passed 50/50 in
  Chromium with one worker; production-build suite passed 4/4.
- These results verify the current working tree, including uncommitted changes;
  they do not imply every working-tree change has been staged or approved.

## Evidence directory map (historical audit)

- `artifacts/phase1-audit/` — 45 files. Full audit: `<Scene>-normal/-light/-east/-southeast.png` for all scenes, `00-TitleScene-boot.png`, `99-OpeningCutsceneScene.png`, `capture-all.mjs`, `capture-boot.mjs`, `probe-scene.mjs`, `debug-start.mjs`, `verify-hud.mjs`. (The `audit-report.md` named in the Phase 1 report is **not present** — verified; not recreated.) **Do not modify.**
- `artifacts/phase2a-fixes/` — 31 files. Post-fix re-audit incl. `TownHallScene-combination-modal.png`, `debug-start.mjs`, `serve-audit.mjs`.
- `artifacts/town-hall-review/` — 3 focused Town Hall captures.
- `artifacts/tunnels-upgrade/` — `capture-tunnels.mjs` + 10 screenshots + probe JSON outputs (`probe-test.json`, `probe-test2.json`).
- `artifacts/observatory-upgrade/` — ⚠️ **evidence gap:** only `capture-observatory.mjs` exists; the 10 Phase 2C "after" screenshots do not (verified during the screenshot audit, not recreated). Use `lens-polish/` as the current-state Observatory set.
- `artifacts/lens-polish/` — 10 screenshots (lens alignment "after").
- `artifacts/lighthouse-upgrade/` — `capture-lighthouse.mjs`, `probe-band.mjs`, 10 screenshots.
- `artifacts/lighthouse-upper-upgrade/` — `capture-lighthouse-upper.mjs`, `probe-scene.mjs`, 10 screenshots (Phase 2E: NORMAL/LIGHT × 5 vantages; captured against the production dist).
- `artifacts/village-upgrade/` — uncommitted working-tree evidence for the in-progress village exterior art: 10 NORMAL/LIGHT scene captures plus probe/capture images and scripts. Review before deciding whether to include; do not treat this as a completed phase.

## Honest boundaries for portfolio use

- Do not claim player numbers, awards, or external impact — no such evidence
  exists.
- Do not claim the artwork was drawn by hand in an editor — it is generated by
  scripts (which is itself a strong claim, see row 4). Some generated village
  assets and their generator are still uncommitted and must not be described as
  part of a committed portfolio version until explicitly selected.
- Do not claim the whole codebase was hand-written — see the attribution doc.
- Frame impact as engineering practice (reproducibility, preservation of
  gameplay under visual change, evidence-based debugging); do not claim the
  uncommitted Phase 3B art is finalized or accepted without owner review.
