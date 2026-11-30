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

## Architecture Diagram

```mermaid
flowchart TB
  subgraph Build[Build and assets]
    Vite[Vite dev server and production build]
    HTML[index.html]
    Main[src/main.js: Phaser configuration and scenes]
    Generators[scripts/generate-*-art.mjs]
    Assets[public/assets: generated art and game assets]
    Vite --> HTML --> Main
    Generators --> Assets
  end

  subgraph Runtime[Browser runtime]
    Boot[BootScene: preload assets]
    Scenes[11 scenes: Village, Town Hall, Abandoned House, Lighthouse, Forest, Tunnels, Research Station, Observatory, Lighthouse Upper, Title, Opening Cutscene]
    Shared[Shared gameplay systems: movement, collisions, interactions, world state, progression]
    Storage[(Browser localStorage)]
    Audio[src/audio.js: AudioDirector]
    WebAudio[Web Audio API: synthesized audio]
    Main --> Boot --> Scenes
    Main --> Shared
    Scenes --> Shared
    Shared --> Storage
    Main --> Audio --> WebAudio
    Assets --> Boot
  end

  Tests[Playwright E2E tests]
  Dev[Vite development server]
  Dist[Production dist]
  DistServer[scripts/serve-dist.mjs at /game/]
  Tests --> Dev
  Vite --> Dist --> DistServer
  Tests --> DistServer
```

The scene list is a set of runtime scenes, not a claim that play follows a
single linear chain. Playwright uses development-only scene hooks for focused
tests; production-build checks also exercise the built game without those
hooks. Generated scene-art PNGs are distinct from the opening cinematic JPG,
whose provenance is unverified (see `ART_PIPELINE.md`).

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

## Documented Engineering Challenges

| Challenge | Investigation and resolution | Evidence |
|---|---|---|
| Phase 2E PNGs silently fell back to placeholders | Phaser rejected generated PNGs because a copied CRC-table loop differed from the proven encoder. A live texture probe exposed the failed loads; restoring the verified loop allowed the assets to load. | [Phase 2E report](phases/PHASE_2E_LIGHTHOUSE_UPPER_ART.md), `artifacts/lighthouse-upper-upgrade/probe-scene.mjs` |
| Cyan band across the Lighthouse | A scene-child probe found a legacy crystal triangle with an approximately 7.4-million-pixel width. The visual was hidden behind the new art while retaining the existing puzzle visual update behavior. | [Phase 2D report](phases/PHASE_2D_LIGHTHOUSE_ART.md), `artifacts/lighthouse-upgrade/probe-band.mjs` |
| Art layers hidden under base fills | Tunnels/Lighthouse/upper-room tile layers rendered below opaque floor or wall fills. Depth ordering was corrected and the scenes were recaptured. Collision bodies remained separate from decorative art. | [Phase 2B report](phases/PHASE_2B_TUNNELS_ART.md), [Phase 2D report](phases/PHASE_2D_LIGHTHOUSE_ART.md), [Phase 2E report](phases/PHASE_2E_LIGHTHOUSE_UPPER_ART.md) |
| Observatory lens glow missed the eyepiece | The report documents a measured offset of about 11 pixels and a coordinate-based repositioning, followed by a focused test and later captures. The original Phase 2C after-set is missing; the surviving `lens-polish` captures are later evidence, not the lost original set. | [Phase 2C report](phases/PHASE_2C_OBSERVATORY_ART.md), `artifacts/lens-polish/` |
| Multi-boot tunnel test exceeded its timeout under load | A probe measured an approximately 8-second nominal runtime; the timeout was raised for this one test only, without weakening assertions. | [Phase 2B report](phases/PHASE_2B_TUNNELS_ART.md), [Testing and Quality](TESTING_AND_QUALITY.md) |
