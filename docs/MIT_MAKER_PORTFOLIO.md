# MIT Maker Portfolio Preparation

This is a preparation document, not a completed SlideRoom submission. It records the current state of the public project and the additional evidence needed before submission.

Project repository: <https://github.com/aljo0123/The-Last-Lighthouse>
Published commit checked: `376849412e91d5abd6c9e51498ca7bb9071e870c`

## MIT Requirements

The [official Maker Portfolio instructions](https://mitadmissions.org/apply/firstyear/portfolios-additional-material/) say the portfolio:

- Allows up to 25 media attachments, each with a clear explanation.
- Should show the making and development process, not only the finished result.
- Must distinguish completed work from work in progress.
- Allows at most 2 minutes of video total; video should clarify a moving project, not act as a promotional reel. MIT says video demonstrations are required for projects with moving parts.
- For code projects, must include the codebase and a working demonstration (video, live, or executable). If reviewers cannot access the demonstration, they cannot review the project.

The Last Lighthouse is a code project with moving gameplay. A focused video of approximately 75-90 seconds would meet the time limit while demonstrating the game. Keep descriptions factual and identify development/QA captures as such.

## Readiness Summary

**Strong foundation:** the repository is public; README instructions explain how to install dependencies and run the Vite app; the code, tests, generators, phase reports, and visual audit materials are available. The project record includes concrete engineering investigations and corrections.

**Not submission-ready yet:** there is no verified public live demo (the repository has no homepage URL, and the conventional GitHub Pages URL returned 404); no verified set of genuine gameplay screenshots or demo video is available. A retrospective Phase 3B report has since been prepared, but no contemporaneous work log exists. The screenshot files currently under `public/assets/screenshots/` are local, untracked, and visibly inconsistent with their filenames. Do not submit them as labeled.

The README supports a local executable path (`npm install`, `npm run dev`, or `npm run build`). This is useful, but a reviewer would need to clone the repository and run it. Provide a directly accessible demo or a genuine short video to make review straightforward. The local `127.0.0.1` address is not a public demo.

## Factual Project and Contribution Basis

[PROJECT_DESCRIPTION.md](PROJECT_DESCRIPTION.md) is a first-person summary of the owner's stated motivation and project direction. It describes Poki/CrazyGames as a historical ambition, not a current release target or a completed publication.

The development record attributes project direction, narrative intent, priorities, constraints, review, and acceptance to the owner. It attributes implementation in the documented coding sessions to OpenCode/AI coding assistance. Do not claim that every line or asset was independently created by the owner. Exact authorship splits and dates for early work cannot be established because the project had no Git history before the baseline after Phase 2D; personal pre-code notes/sketches are not in the repository.

The source of `public/assets/cutscene/opening-cinematic.jpg` has not been verified. Do not claim owner authorship, a generation method, or rights provenance for that image until confirmed. The art-pipeline preview script renders the separate `public/assets/game/opening-village.svg` and does not establish the JPG's origin.

## Requirements Checklist

| Requirement | Current evidence | Status / next action |
|---|---|---|
| Up to 25 attachments | Proposed plan below uses 20 media items, plus the codebase link | Within limit; reduce further if individual images do not add information |
| Clear explanation for every attachment | Proposed captions are included below | Write a short SlideRoom explanation for every uploaded item; state capture type and context |
| Build/development process | Phase reports, generators, probes, tests, and before/after QA captures | Strong documentary evidence; label debug/test setup and prioritize process over decorative results |
| Completed vs in-progress work | Village implementation and 29 assets are in the published commit | The implementation is published; the Phase 3B report is retrospective, not a contemporaneous work log |
| Video duration | No verified portfolio video exists | Record one 75-90 second gameplay demonstration; keep total submitted video under 2 minutes |
| Codebase plus working demo | Public GitHub source and local run instructions exist; no live homepage/deployment verified | Add an accessible hosted demo or provide the short playable video and maintain reproducible run instructions |

## Evidence Inventory

| Evidence | What it demonstrates | Provenance and suitable use | Caption / limitation |
|---|---|---|---|
| `src/main.js`, `src/audio.js`, `package.json`, `README.md` | Phaser 4/Vite app, 12 registered scenes, local saves, systems, dependencies, and run commands | Published source. Suitable codebase evidence; link the repository rather than screenshotting code | "Published game source and local run instructions." This is not a public hosted demo. |
| `scripts/generate-*-art.mjs`, `public/assets/art/` | Seeded pixel-art generation, PNG encoder, and generated scene art; the Village contribution adds 8 tiles and 21 props | Published source and outputs. Suitable process evidence; do not extend this claim to the opening cinematic JPG | "Scene pixel art is generated by reproducible Node scripts." |
| `tests/e2e/` and `docs/TESTING_AND_QUALITY.md` | Interaction, puzzle, save/reload, regression, audio, and production-build checks | Published test code and documentation. Tests use development hooks or controlled setup in many cases, so they are test evidence, not natural-play footage | "Playwright checks for progression, persistence, regressions, and production loading." The final 50/50 result is documented, but its raw passing output is absent from the repository. |
| `artifacts/phase1-audit/` | Pre-art scene baseline, scene statistics, and NORMAL/LIGHT audit images | The capture script injects progression flags, directly starts scenes, changes state, and repositions the player. Suitable only as labeled audit/process evidence | "Automated Phase 1 baseline capture; developer setup used." Do not call it a gameplay screenshot. |
| `artifacts/tunnels-upgrade/` | Tunnels before/after visuals and clue/door locations | `capture-tunnels.mjs` injects flags, directly launches the scene, uses the developer panel, and teleports the player. Suitable only as labeled QA/process evidence | "Automated visual QA capture after the Tunnels art pass." |
| `artifacts/lighthouse-upgrade/` and `artifacts/lighthouse-upper-upgrade/` | Lighthouse and lamp-room before/after visual work; `probe-band.mjs` and `probe-scene.mjs` support debugging claims | Capture scripts inject progression and directly launch scenes; they also reposition players and set world state. Suitable as labeled engineering evidence, not genuine play | "Development capture used to check rendering and layer order." |
| `artifacts/lens-polish/` | Later Observatory views after a measured lens-alignment correction | Later surviving after-set; capture method is not retained with these images. The original Phase 2C after-set is missing. Use only as later visual evidence and label its timing accurately | "Later Observatory capture after lens alignment; not the missing original Phase 2C set." |
| `artifacts/phase3a-hud-polish/title-screen.png` | Actual title-screen UI as rendered by the game | Capture script takes it on initial title boot before its later direct scene starts. Suitable as a static title-screen illustration, not gameplay proof | "Title screen as rendered in the game." |
| `artifacts/phase3a-hud-polish/village-hud-normal.png`, `village-prompt.png`, `forest-hud.png` | HUD and panel styling | Capture script directly starts Village/Forest scenes with `devCheatBypass`; process/QA evidence only | "HUD QA capture using a development scene launch." |
| `artifacts/village-upgrade/` | Published Village art in five viewpoints and both state labels, plus capture helper and probe | `capture-village.mjs` waits for boot, stops the title, sets NORMAL/LIGHT through the F2 developer panel, and drives fixed keyboard routes. Suitable as explicitly labeled art QA evidence, not as an unassisted gameplay record | "Automated Village art QA capture; state selected with the development panel." |
| `test-results/` | Automated test screenshots, including scene and panel visuals | E2E test setup includes camera manipulation, direct scene starts, `GOTO`, and `SOLVEALL`. Do not present these as genuine gameplay | If used at all, label the exact test context; preferably omit. |
| `public/assets/screenshots/01-title-screen.png`, `02-opening-atmosphere.png`, `03-village-normal.png` | Three local screenshot files | Untracked; dimensions 1601x881, 1592x875, and 1615x902. The visible HUD says LIGHT and shows Old Key/Brass Lens plus completed tree/echo progress across the set; contents do not match title/opening/NORMAL filenames. Provenance is unverified. Exclude until replaced and verified | No accurate captions can be assigned from the filenames. Do not use as genuine portfolio evidence. |
| `docs/phases/` and `docs/VISUAL_DEVELOPMENT_CASE_STUDY.md` | Phase goals, decisions, iterations, defects, and reported results | Documentation is available; early history is reconstructed. The Phase 2C after images and Phase 1 `audit-report.md` are missing | "Development record; early dates/details reconstructed where indicated." |
| `docs/INDIVIDUAL_CONTRIBUTIONS.md`, `docs/PROJECT_DESCRIPTION.md` | Owner-reported motivation, direction, decisions, review, AI assistance, and limits | First-person/self-reported contribution evidence; not independent proof of personal authorship | Keep claims in the owner's own words; disclose OpenCode assistance and avoid authorship percentages. |
| `docs/TECHNICAL_ARCHITECTURE.md` | System architecture, Mermaid diagram, local storage, audio, scene list, and engineering challenges | Source-linked technical summary. Suitable for a rendered architecture attachment after review | "How scenes, shared systems, saved state, audio, and generated assets connect." |

## Main Evidence Gaps

- **Genuine gameplay:** no verified normal-play screenshots show the title-to-opening transition, Village exploration, state switching with `L`, Old Key pickup, Observatory interaction, or lighthouse finale. Capture these in a fresh recording session through normal progression.
- **Working demonstration:** no live public deployment is verified. GitHub's repository `homepageUrl` is empty; the conventional Pages URL returned 404. Decide whether to deploy a static build or rely on an accessible video plus the repository's executable instructions.
- **Development process:** source, probes, reports, and debug/QA images show iteration, but preserve their actual method in captions. Do not relabel them as natural gameplay.
- **Phase 2C:** the ten original Observatory after-captures are missing. `lens-polish/` is a later set and must stay identified as such; do not recreate or backdate the lost images.
- **Phase 3B:** the Village implementation, generator, assets, and selected captures are published. A retrospective technical report is available, but no contemporaneous Phase 3B work log exists.
- **Test result provenance:** docs report a 50/50 finalization run, but its raw passing output is not in the repository. Two untracked local logs report 49/50 from the superseded production smoke test that used timed blind-walking to the Old Key. Its focused abandoned-house persistence test passed in those runs. Do not present those older logs as results for the published production test.
- **Opening image:** provenance for `opening-cinematic.jpg` remains unverified.
- **Decision-making:** existing reports document technical decisions and verification choices; there are no pre-code sketches or contemporaneous notes in the repository. Present the owner's role as self-reported direction, scope, review, and acceptance, not as independently verified authorship history.

## Proposed Attachment Plan

Target 20 media items plus the public codebase link, leaving room below MIT's 25-item maximum. Every submitted item needs its own short description. New items below require genuine normal-play capture; no debug shortcuts or injected state. Existing QA images may only be used as process evidence with their method disclosed.

| # | Proposed attachment | Source/status | Suggested explanation |
|---|---|---|---|
| Link | Public codebase | Existing: <https://github.com/aljo0123/The-Last-Lighthouse> | "The source repository for the published Phaser/Vite game, tests, generated scene-art scripts, and development record." |
| 1 | Short gameplay demonstration (75-90 seconds) | New; record actual play. One video only; total portfolio video remains below 2 minutes | "A short normal-play demonstration of exploration, the NORMAL/LIGHT mechanic, an interaction, a puzzle clue, and later lighthouse progression." Avoid claiming completion unless shown. |
| 2 | Title screen | Existing: `artifacts/phase3a-hud-polish/title-screen.png` | "The game's title screen and start menu." Static UI capture, not gameplay. |
| 3 | Opening atmosphere | New screenshot from a normally started game | "The island and lighthouse as shown during the opening." Verify the cinematic image's source/rights before submission. |
| 4 | Village in NORMAL | New natural-play screenshot; keep HUD visible | "Aster explores the Village in NORMAL." |
| 5 | Village in LIGHT | New screenshot at the same location, switched with the in-game `L` key | "The same Village view in LIGHT, showing the state-dependent visual clues." |
| 6 | Old Key interaction prompt | New natural-play screenshot at the abandoned-house table | "The Old Key prompt appears when Aster reaches the item." |
| 7 | Old Key collected | New screenshot after pressing `E`, with the inventory visible | "Collecting the Old Key updates the inventory." |
| 8 | Save persistence | New screenshot after a normal reload/continue, showing the collected item remains | "The Old Key remains in browser-local progress after reloading." Do not inspect or alter an existing save to manufacture this state. |
| 9 | Forest puzzle progress | New normal-play screenshot of a real clue or tree-circle/Echo Gate step | "A clue in the Forest advances the route." Caption only the progress actually visible. |
| 10 | Tunnels interaction | New normal-play screenshot of a clue or sealed-door prompt | "An underground clue contributes to the puzzle sequence." |
| 11 | Research Station interaction | New normal-play screenshot of a calibration/experiment step | "The Research Station connects earlier clues to the Observatory route." |
| 12 | Observatory clue | New normal-play screenshot of the astronomical log or star chart interaction | "The Observatory clues build evidence for the meridian." |
| 13 | Meridian puzzle progress | New screenshot showing an actual interaction/progress state | "The three-ring meridian uses the collected clues." Do not label it solved unless it is solved in the capture. |
| 14 | Lighthouse progression | New screenshot of a naturally reached foundation interaction, or ending if actually reached | "The Observatory bearing leads to the lighthouse." State whether this is an interaction or completed ending. |
| 15 | Tunnels before-art baseline | Existing: `artifacts/phase1-audit/UndergroundTunnelsScene-normal.png` | "Phase 1 automated baseline capture before the Tunnels art pass; scene setup used development flags." |
| 16 | Tunnels after-art QA | Existing: `artifacts/tunnels-upgrade/tunnels-NORMAL-sealed-door.png` | "Automated QA capture after the Tunnels art pass; not natural gameplay." |
| 17 | Lighthouse before-art baseline | Existing: `artifacts/phase1-audit/LighthouseScene-normal.png` | "Phase 1 automated Lighthouse baseline before visual changes." |
| 18 | Lighthouse after-art QA | Existing: `artifacts/lighthouse-upgrade/lighthouse-NORMAL-crystal.png` | "Automated visual QA of the crystal art; direct scene setup was used." |
| 19 | Generated Village asset example | Existing: `public/assets/art/tiles/tile-village-grass-a.png` plus `scripts/generate-village-art.mjs` link | "A Village tile generated by the committed seeded art script." This demonstrates the asset pipeline, not gameplay. |
| 20 | Architecture diagram | New export from the Mermaid diagram in `docs/TECHNICAL_ARCHITECTURE.md` | "A source-checked map of the browser runtime, scenes, shared systems, local saves, audio, build, and tests." |

This plan deliberately does not nominate the mislabelled files under `public/assets/screenshots/`, the missing Phase 2C after-set, or a fabricated Phase 3B report.

## Demo Accessibility and Next Steps

The codebase is public, and the README provides local `npm install` / `npm run dev` instructions. A local `127.0.0.1` URL is not accessible to admissions reviewers. No homepage is configured and the conventional GitHub Pages URL returned 404 during this audit. Before submission, either deploy a working static build and verify it externally, or provide the short genuine gameplay video as the accessible demonstration alongside the repository. Do not claim a hosted demo until it is tested from outside the development machine.

Recommended order:

1. Confirm the source and applicable rights/attribution for `opening-cinematic.jpg`.
2. Verify the approved screenshot folder contents and capture genuine screenshots from normal play for title/opening, Village states, Old Key, puzzle clues, and lighthouse progression. Keep original captures and note how each was reached.
3. Record one focused 75-90 second gameplay clip; keep total video under two minutes. Do not use developer state or claim unsolved content is complete.
4. Review the attachment descriptions and choose a small set emphasizing process, verified gameplay, and source evidence.
5. Keep the Phase 2C missing-capture note; do not recreate historical screenshots. The Phase 3B technical report is retrospective and must not be presented as a contemporaneous work log.
6. Re-run the production build and full tests against the final published source and preserve the raw outputs before citing exact counts. Reconcile the old 49/50 local logs as superseded test evidence, not as the published test suite's result.
