# Technical Architecture — The Last Lighthouse

Reviewed against the current implementation for portfolio preparation. Approximate
line references are intentionally omitted because `src/main.js` changes often.

## Stack

| Layer | Choice | Evidence |
|---|---|---|
| Rendering/game engine | Phaser 4 (`^4.2.1`) | `package.json` |
| Build/dev server | Vite 8 + Rolldown | `package.json`, `vite.config.js` |
| E2E testing | Playwright (`@playwright/test`), chromium-only project | `playwright.config.js` |
| Audio | Web Audio, custom director | `src/audio.js` |
| Game code | `src/main.js` (scene and shared gameplay systems), `src/audio.js` (audio director) | source layout |

## Scene list (verified from `config.scene`, end of `src/main.js`)

Registered scenes: `BootScene`, `VillageScene`, `TownHallScene`,
`AbandonedHouseScene`, `LighthouseScene`, `ForestScene`,
`UndergroundTunnelsScene`, `ResearchStationScene`, `ObservatoryScene`,
`LighthouseUpperScene`, `TitleScene`, and `OpeningCutsceneScene`. The menu and
opening cutscene can be launched over the persistent world scenes; the list is
not a simple linear scene-transition sequence.

Resolution: 960×540, `Phaser.Scale.FIT`, centered, 320×180 min to 1920×1080
max; arcade physics, no debug.

## Core systems

- **World state (`WORLD_STATES`):** `NORMAL` and `LIGHT`, persisted in
  `localStorage["lighthouseWorldState"]`. Scene handlers recolor fills, toggle
  LIGHT-only reveals, and re-apply atmosphere. `toggleLightShift()` is the
  shared mutation point; player controls and scene interactions funnel into it.
- **Progression gating:** gated scenes check prerequisites before enabling
  access; for example, the tunnels require `forestEchoGateSolved`, and the
  Observatory requires `researchStationExperimentSolved`. Story progression
  and the NORMAL/LIGHT world state are stored as strings in browser
  `localStorage` (progress flags use `"true"`). Saves are local to that browser
  profile; they are not synced to a server or cloud account.
- **Interaction system:** `InteractionSystem(player, key, text)` with
  `addInteractable({ target, range, prompt, sfx, action, isAvailable })`.
  Interaction targets are often invisible marker objects (alpha 0.01 circles)
  so prompt ranges are independent of artwork size — the reason art layers can
  be changed without touching gameplay.
- **Collision pattern:** `createSolidRectangle` creates the physics body as a
  plain rectangle pushed into `scene.solidObjects`; player colliders are attached
  after world construction. Art layers are separate sprites, not colliders.
- **Atmosphere:** shared procedural vignette texture with per-scene
  `atmospherePalette` overrides (wash colors, alpha scales, vignette strength),
  re-applied per world state.
- **Audio director:** `src/audio.js` defines per-location ambience layers
  (`tunnels`, `research`, `village`, `forest`, `lighthouse`, `observatory`,
  …), world-state mixing, and one-shot SFX (`clue`, `progress`, `locked`,
  `door`, `success`, `failure`, `discovery`, `swell`). Location ambience layers
  are mixed with the current world state.
- **Developer tooling:** the cheat panel, `GOTO <SCENE>` / `UNLOCK` /
  `SOLVEALL` / `LIGHT` / `NORMAL` / `RESET` commands, and scene debug hooks are
  enabled only in Vite development mode. Production tests verify they stay
  unavailable, including with `?dev=1`.

## Rendering depth conventions used by the art passes

- Scene-specific depth values layer ground fills, tile patterns, walls, props,
  players, prompts, and modal UI. Preserve these existing relationships when
  changing a scene's art.
- Props, player, interactive glows, and UI use scene-specific depth layers;
  preserve their ordering when adjusting visual presentation.
- `addArtSprite(scene, key, x, y, w, h, depth)` returns `null` when the texture
  is missing; scene art layers use fallback branches to retain a usable base
  rendering.

## Asset loading

Assets are loaded by `BootScene` using scene-specific key groups and resolved
against Vite's `BASE_URL` (`ASSET_BASE`). This supports nested deployment paths;
the production-build tests serve the bundle under `/game/` and check asset
loading.

## Notable implementation decisions (details in DECISION_LOG.md)

- Collision geometry and artwork are strictly separated; art never carries the
  body.
- Zero-alpha collision rectangles keep the original geometry while the visible
  layer moves to art.
- The legacy crystal triangle in the Lighthouse is hidden behind new art
  because its geometry degenerates to a ~7.4M px-wide band.
- Seeded asset generation makes generated PNG output reproducible when scripts
  are run with their fixed seeds.
