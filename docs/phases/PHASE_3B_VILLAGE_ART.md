# Phase 3B — Village Exterior Art (Retrospective Report)

**Status:** implementation published in `3768494`; this report is retrospective. No contemporaneous Phase 3B report or step-by-step development log was present when it was prepared. Descriptions below are based on the published source, generator, assets, test code, and surviving capture files; they do not reconstruct an undocumented timeline.

## Scope

The published Phase 3B change adds a generated pixel-art exterior treatment to `VillageScene`. The scene remains a 2400×1600 world with the existing Village buildings, entrances, player, collisions, interactions, inventory, objectives, camera follow, and local progression. The changes documented here describe the visual and asset integration, not a new progression or puzzle feature.

## Generated asset set

`scripts/generate-village-art.mjs` writes 29 PNGs beneath `public/assets/art/`:

- **8 tiles:** three grass variants; horizontal and vertical path tiles; horizontal and vertical path-edge tiles; and one path-corner tile.
- **21 props:** abandoned house, Town Hall, radio station, lighthouse, oak/pine/willow trees, undergrowth, shore rock, driftwood, fence, signpost, barrel, crate, rope coil, buoy, tidal puddle, moss stone, gulls, wheelbarrow, and notice board.

The generator contains its own small pixel canvas and PNG encoder, uses Node.js standard-library modules, a named palette, and fixed seeds. These facts establish a reproducible script-based pipeline; they do not establish that the owner manually authored every line or pixel. The contribution record attributes documented implementation to OpenCode/AI coding assistance with owner direction and review.

## Village integration

`BootScene` loads the generated Village assets. The building and tree PNGs are loaded under existing texture keys so current scene references keep their names. The Village scene uses a tiled grass surface and tiled paths, adds deterministic grass-tuft placement along road shoulders, and places decorative coastal and village props. Two gull sprites use slow tweens for motion.

The new dressing in `createVillageDressing()` is decorative: its comment explicitly says it adds no physics bodies or interactions. Existing building solids, player collision setup, entrance targets, and interaction ranges remain represented separately from the artwork. The scene retains fallback paths for older ground/path assets when the corresponding Village tile textures are absent.

## NORMAL and LIGHT states

NORMAL/LIGHT is a shared game world state persisted in browser `localStorage`. `VillageScene.applyWorldState()` reapplies atmosphere and updates the HUD. The Phase 3B Village turf and props are not given a separate Village-specific tint or clue-reveal handler in this integration. The NORMAL/LIGHT filenames in the saved Village capture set indicate the state used for those QA captures; they should not be described as proof that the Village art itself changes between states or as evidence of unaided play.

## Verification and evidence

The published commit contains the generator, all 29 generated assets, and 12 files under `artifacts/village-upgrade/`: the capture helper, `probe-boot.png`, and five NORMAL plus five LIGHT viewpoint captures. The capture helper waits for the opening flow, stops the title overlay, sets NORMAL/LIGHT with the F2 development panel, and uses fixed keyboard movement for its viewpoints. These are development/visual-QA captures, not genuine gameplay evidence. The two untracked `bisect-*-afterState.png` files and empty `probe-bisect.mjs` are local investigation artifacts and are not part of this report's committed evidence set.

Verification available for the published app includes:

- `npm run build` passed during portfolio preparation; Vite emitted its existing large-chunk advisory.
- `npx playwright test tests/e2e/production-build.spec.js --reporter=list` passed 4/4 during portfolio preparation. The suite checks nested-path asset loading, absence of production developer tools, and a title/cutscene/movement smoke path. Its output was directed to a temporary directory outside the repository.
- The finalization documentation reports a 50/50 full Playwright run, but its raw passing output is not in the repository. Two retained local logs showing 49/50 came from an earlier production-test revision whose timed Old Key walk failed. They are not results for the published production test. No phase-specific raw full-suite transcript is claimed here.

## Limitations

- This is a retrospective summary based on the published commit and surviving files, not a contemporaneous development diary. No exact implementation dates or intermediate design sequence are claimed.
- The saved Village captures were made with development tooling and must be captioned as QA/process evidence, not natural-play screenshots.
- The original Phase 2C Observatory after-capture set remains missing; later `lens-polish` captures are not substitutes for that historical set.
- The source and attribution of `public/assets/cutscene/opening-cinematic.jpg` remain unverified and are outside the generated Village asset set.
- The separately reported 50/50 full-suite result has no raw pass transcript in the published repository.
