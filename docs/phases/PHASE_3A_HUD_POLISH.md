# Phase 3A — HUD and Interface Polish

**Status:** complete

## Objectives and original problems

The gameplay HUD repeated the game title ("THE LAST LIGHTHOUSE", 22px, top
left) on every scene — redundant with the title screen, and it competed with
the objective line for attention. Additionally, several dialogue/caption
panels used fully opaque near-black backgrounds that read as heavy solid
blocks over the artwork rather than as interface chrome.

## Initial inspection findings (recorded before editing)

- `createGameUI` (main.js:973): top bar rect (960×70, `0x101614`, alpha 0.9),
  `titleText` "THE LAST LIGHTHOUSE" at (20, 15) depth 101; objective at
  (20, 48); world state centered at (480, 20); inventory right (940, 20);
  MENU right (940, 46); prompt centered bottom (480, 505); mute badge
  bottom-left.
- HUD title occurrences: **in-game HUD only at main.js:988**. Other
  "THE LAST LIGHTHOUSE" strings belong to the title screen (main.js:2461) and
  the story-ending panel (`endingTitle`, Lighthouse scene) — both intentional
  and preserved.
- Solid-background text panels (all `backgroundColor` on Text objects):
  `puzzleMessage` (Abandoned House/Forest clue panels, #101614), house note
  panel (#0e1412), forest echo strip + tree sequence strip (#101614), upper
  journal story text (#101614). Opaque screen-space puzzle strips: tunnels
  sealed-door panel (0.92), research calibration (0.94), research experiment
  (0.94), observatory mystery (0.94), observatory discovery (0.94), research
  finding (0.94).
- Regression risk check: **no test asserts `titleText`** (verified by grep
  over all spec files), so removal is test-safe; `updateWorldStateUI` writes
  to `worldStateText` (kept, world state must remain visible);
  `interactionText`'s empty-Text background quirk already handled by its
  `setText` wrapper.

## Implementation

- **HUD title removed.** `scene.titleText` deleted; objective promoted to the
  primary left slot at (20, 30), size 14→15px, bold, brighter `#e6ead9`;
  world state and inventory aligned to the same 30px baseline; MENU moved to
  y 56; the top bar lightened from alpha 0.9 → **0.55** so scene art reads
  through it.
- **Translucent panel style** applied where solid blocks met artwork:
  `#101614cc` (70% dark) for the four text-panel backgrounds listed above;
  screen-space puzzle strips eased 0.92–0.94 → **0.72**; discovery/finding
  overlays → **0.70**.
- Deliberately left opaque: the story-ending panel (0x0b1211, 0.97) and the
  Town Hall vault modal — full-screen reading modals, not HUD chrome.
- Prompt/interaction geometry, ranges, and all world-state information
  unchanged.

## Gameplay left unchanged

No interaction ranges, prompts, sfx, puzzle logic, save flags, spawns, or
physics touched. Only visual text/panel styling and one removed HUD label.
Dev hooks and tests seams untouched.

## Build commands and results

| Command | Result |
|---|---|
| `npm run build` | ✓ built in 2.70s |

## Tests executed

| Command | Result |
|---|---|
| `npx playwright test game.spec.js gameplay-regressions.spec.js audio.spec.js town-hall.spec.js abandoned-house.spec.js opening-cutscene.spec.js` | **46 passed (6.0m)** |

## Screenshots

- **After:** `artifacts/phase3a-hud-polish/title-screen.png` (title preserved),
  `village-hud-normal.png` (title removed, rebalanced HUD, lighter bar),
  `village-prompt.png`, `forest-hud.png` — capture script
  `artifacts/phase3a-hud-polish/capture-hud.mjs`, console errors: none.
- **Before:** no dedicated pre-change capture was taken this session; the
  pre-change HUD (with the title) is visible in every Phase 1/2 evidence
  capture, e.g. `artifacts/phase1-audit/VillageScene-normal.png`.

## Remaining limitations

- The `[TO CONFIRM]` items in INDIVIDUAL_CONTRIBUTIONS are unchanged.
- Dialogue styling is uniform now but not pixel-art-styled (still Arial); a
  future pass could add a pixel font.

## What this phase demonstrates

Scope discipline (a UI change that touches nine files' worth of panels while
preserving every gameplay constant), test-safety verification *before*
editing, and the judgement call of leaving full-screen modals opaque because
opacity there serves readability, not decoration.
