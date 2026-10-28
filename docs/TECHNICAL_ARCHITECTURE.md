# Technical Architecture — The Last Lighthouse

Verified against the codebase during the documentation phase. Line numbers
refer to `src/main.js` as of Phase 2D and will drift with future edits.

## Stack

| Layer | Choice | Evidence |
|---|---|---|
| Rendering/game engine | Phaser 4 (`^4.2.1`) | `package.json` |
| Build/dev server | Vite 8 + Rolldown | `package.json`, `vite.config.js` |
| E2E testing | Playwright (`@playwright/test`), chromium-only project | `playwright.config.js` |
| Audio | Web Audio, custom director | `src/audio.js` |
| Game code | Single ES module per system: `src/main.js` (~7,959 lines, 279 KB), `src/audio.js` | file sizes |

## Scene list (verified from `config.scene`, end of `src/main.js`)

`BootScene` → `VillageScene` → `TownHallScene` → `AbandonedHouseScene` →
`LighthouseScene` → `ForestScene` → `UndergroundTunnelsScene` →
`ResearchStationScene` → `ObservatoryScene` → `LighthouseUpperScene` →
`TitleScene` → `OpeningCutsceneScene`.

Resolution: 960×540, `Phaser.Scale.FIT`, centered, 320×180 min to 1920×1080
max; arcade physics, no debug.

## Core systems

- **World state (`WORLD_STATES`, `src/main.js` ~line 30):** `NORMAL` and
  `LIGHT`, persisted in `localStorage["lighthouseWorldState"]`. Every scene
  implements an `apply*WorldState()` that recolors fills, toggles LIGHT-only
  reveals, and re-applies atmosphere. `toggleLightShift()` (line ~205) is the
  single mutation point; the Lighthouse's mechanism interaction and the `L`
  key both funnel into it.
- **Progression gating:** every gated scene checks its prerequisite flag in
  `create()` and redirects (`scene.start`) instead of rendering — e.g.
  `UndergroundTunnelsScene` requires `forestEchoGateSolved`
  (main.js:6675-6681), `ObservatoryScene` requires
  `researchStationExperimentSolved` (main.js:8232-8238). Story flags are
  `localStorage` booleans listed in `capture-all.mjs`'s `ENTRY_FLAGS`.
- **Interaction system:** `InteractionSystem(player, key, text)` with
  `addInteractable({ target, range, prompt, sfx, action, isAvailable })`.
  Interaction targets are often invisible marker objects (alpha 0.01 circles)
  so prompt ranges are independent of artwork size — the reason art layers can
  be changed without touching gameplay.
- **Collision pattern:** `createSolidRectangle` (main.js:6654) creates the
  physics body as a plain rectangle pushed into `scene.solidObjects`; player
  colliders are attached once after world construction. Art layers are
  separate sprites at their own depths, never the collider itself.
- **Atmosphere:** shared procedural vignette texture (`ATMOSPHERE_TEXTURE_KEY`,
  main.js:234) with per-scene `atmospherePalette` overrides (wash colors,
  alpha scales, vignette strength). Created once, re-applied per world state.
- **Audio director:** `src/audio.js` defines per-location ambience layers
  (`tunnels`, `research`, `village`, `forest`, `lighthouse`, `observatory`,
  …), world-state mixing, and one-shot SFX (`clue`, `progress`, `locked`,
  `door`, `success`, `failure`, `discovery`, `swell`). The tunnels bed owns a
  drip timer (audio.js:810-814).
- **Developer tooling:** cheat panel + `GOTO <SCENE>` / `UNLOCK` / `SOLVEALL`
  / `LIGHT` / `NORMAL` / `RESET` commands, and `window.__phaserGame` /
  `window.__sealedDoorTestScene` hooks. Build-time gated: enabled in dev, and
  in production only with an explicit `?dev=1` (main.js:8-15). These are test
  infrastructure and are deliberately retained.

| Rendering depth conventions used by the art passes

- Ground fills: `-9`; pattern layer above them: `-8` (tunnels) / `+0.1`
  over the floor rect (lighthouse); wall art: `+0.2` above floor
  (lighthouse) / `+0.5` over pier solids (lamp room). Floor fill sits at
  `-9` in the lamp room so the deck tileSprite at `-8` renders above it.
- Props sit at 2–6; player and interactive glows above.
- `addArtSprite(scene, key, x, y, w, h, depth)` (main.js:224) returns `null`
  when the texture is missing — every art layer added in Phases 2B–2E has a
  fallback branch that restores the original rectangle rendering.

## Asset loading

All art PNGs are loaded in `BootScene.preload()` (main.js:1902+) by prefix
groups (`ah-`, `rs-`, `th-`, `tu-`, `ob-`, `lh-`, `lu-`, tiles `tile-*`),
resolved against `ASSET_BASE` so a build served from a nested path (`/game/`)
works — which is exactly how the production-build test serves it.

## Notable implementation decisions (details in DECISION_LOG.md)

- Collision geometry and artwork are strictly separated; art never carries the
  body.
- Zero-alpha collision rectangles keep the original geometry while the visible
  layer moves to art.
- The legacy crystal triangle in the Lighthouse is hidden behind new art
  because its geometry degenerates to a ~7.4M px-wide band.
- Deterministic seeded generation makes every PNG byte-reproducible.
