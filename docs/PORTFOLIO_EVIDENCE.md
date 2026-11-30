# Portfolio Evidence Map — The Last Lighthouse

Each row connects a portfolio claim to implementation, test, or artifact evidence.
Historical rows describe the documented art phases; current finalization checks
are listed separately below. The root README and contribution record give a
short project overview and transparent authorship context.

This map describes project outcomes, not sole authorship. The development
record attributes documented implementation to AI coding assistance, with the
owner providing direction, scope, review, and acceptance; exact early
authorship splits cannot be established. See
[INDIVIDUAL_CONTRIBUTIONS.md](INDIVIDUAL_CONTRIBUTIONS.md).

## Claims → evidence

| # | Claim | Evidence |
|---|---|---|
| 1 | Multi-scene browser game using Phaser 4, JavaScript, and Vite | `src/main.js`, `src/audio.js`, `package.json`; build results are summarized below |
| 2 | NORMAL/LIGHT world states affect puzzle clues, visuals, and audio mix | `WORLD_STATES`, `toggleLightShift()`, scene world-state handlers, `src/audio.js`; state transition assertions in `game.spec.js` and `audio.spec.js` |
| 3 | Multi-scene narrative and gated puzzle chain | Scene gating and ending review in `src/main.js`; opening text and narrative assertions in `opening-cutscene.spec.js` |
| 4 | Procedural scene pixel-art pipeline | `scripts/generate-*.mjs`, `docs/ART_PIPELINE.md`; seeded generators and PNG encoder are inspectable. Asset counts in older phases are historical. The opening cinematic JPG has unverified provenance. |
| 5 | Custom PNG encoder with no image-library dependency | `scripts/generate-tunnels-art.mjs` (CRC32, IHDR/IDAT/IEND assembly) |
| 6 | Visual layers are separate from physics and interaction geometry | `addArtSprite`, plain collision rectangles, marker-based interaction system; Village exterior integration and assets are included in the published commit |
| 6b | Established a version-controlled baseline for the portfolio | Git initialized post-2D (commit `a5e8aa2`); screenshot-evidence audit recorded in `docs/README.md`; case study in `docs/VISUAL_DEVELOPMENT_CASE_STUDY.md` |
| 7 | A live probe isolated a visual-only defect | `artifacts/lighthouse-upgrade/probe-band.mjs`; the legacy crystal triangle reported ~7.4M px width and was hidden behind the new art |
| 8 | A measured timeout adjustment preserved test assertions | Historical probe and test results in `docs/TESTING_AND_QUALITY.md`; the timeout is scoped to one test in `tests/e2e/game.spec.js` |
| 9 | Regression coverage spans gameplay and audio during the art changes | `tests/e2e/gameplay-regressions.spec.js`, `tests/e2e/audio.spec.js`, and `production-build.spec.js` |
| 10 | Production bundle checks nested-path loading and dev-tool exclusion | `tests/e2e/production-build.spec.js`; finalization notes report 4/4, with run-version context below |
| 11 | Preserved screenshot evidence across documented visual phases | Phase evidence directories listed below. ⚠️ The Phase 2C after-set under `artifacts/observatory-upgrade/` is missing; `lens-polish/` is the later surviving Observatory capture set. |
| 12 | Art-loading fallback branches preserve a base rendering | `addArtSprite` null-check and scene fallback branches |
| 13 | Engineering decisions and trade-offs are documented | `docs/DECISION_LOG.md` (D1–D9), documented phase reports under `docs/phases/` |
| 14 | Disclosed AI-assisted implementation and limits on historical authorship claims | `docs/INDIVIDUAL_CONTRIBUTIONS.md` |

## Current finalization verification
- Production build: `npm run build` passed in 2.40 s; Vite reported the known
  large JavaScript chunk advisory (1,561.67 kB minified).
- The finalization record reports `npx playwright test --reporter=list` passed
  50/50 in Chromium with one worker; it reports 4/4 production-build tests.
  The published repository does not include the raw output for that passing
  run.
- Two retained local logs show 49/50 from an earlier production-test revision
  whose timed blind walk attempted the Old Key pickup. That assertion was
  removed before publication; the published production smoke test covers
  startup, cutscene, and movement. The focused abandoned-house development test
  covers Old Key pickup and persistence and passed in those runs. These older
  logs are not results for the published production test.

## Evidence directory map (historical audit)

- `artifacts/phase1-audit/` — 45 files. Full audit: `<Scene>-normal/-light/-east/-southeast.png` for all scenes, `00-TitleScene-boot.png`, `99-OpeningCutsceneScene.png`, `capture-all.mjs`, `capture-boot.mjs`, `probe-scene.mjs`, `debug-start.mjs`, `verify-hud.mjs`. (The `audit-report.md` named in the Phase 1 report is **not present** — verified; not recreated.) **Do not modify.**
- `artifacts/phase2a-fixes/` — 31 files. Post-fix re-audit incl. `TownHallScene-combination-modal.png`, `debug-start.mjs`, `serve-audit.mjs`.
- `artifacts/town-hall-review/` — 3 focused Town Hall captures.
- `artifacts/tunnels-upgrade/` — `capture-tunnels.mjs` + 10 screenshots + probe JSON outputs (`probe-test.json`, `probe-test2.json`).
- `artifacts/observatory-upgrade/` — ⚠️ **evidence gap:** only `capture-observatory.mjs` exists; the 10 Phase 2C "after" screenshots do not (verified during the screenshot audit, not recreated). Use `lens-polish/` as the current-state Observatory set.
- `artifacts/lens-polish/` — 10 screenshots (lens alignment "after").
- `artifacts/lighthouse-upgrade/` — `capture-lighthouse.mjs`, `probe-band.mjs`, 10 screenshots.
- `artifacts/lighthouse-upper-upgrade/` — `capture-lighthouse-upper.mjs`, `probe-scene.mjs`, 10 screenshots (Phase 2E: NORMAL/LIGHT × 5 vantages; captured against the production dist).
- `artifacts/village-upgrade/` — 12 files in the published commit: the capture
  helper, `probe-boot.png`, and 10 NORMAL/LIGHT scene captures. See the
  retrospective [Phase 3B report](phases/PHASE_3B_VILLAGE_ART.md); no
  contemporaneous Phase 3B work log is available.

## Honest boundaries for portfolio use

- Do not claim player numbers, awards, or external impact — no such evidence
  exists.
- Do not claim the generated scene pixel art was drawn by hand in an editor;
  its committed generators and assets are inspectable (see row 4). The Village
  set is published; its Phase 3B report is retrospective, not contemporaneous.
- The provenance of `public/assets/cutscene/opening-cinematic.jpg` is not
  documented. Do not claim owner authorship or a generation method for it until
  its source and applicable attribution are confirmed.
- Do not claim the whole codebase was hand-written — see the attribution doc.
- Frame impact as engineering practice (reproducibility, preservation of
  gameplay under visual change, evidence-based debugging), with individual
  contributions described separately from AI-assisted implementation.
