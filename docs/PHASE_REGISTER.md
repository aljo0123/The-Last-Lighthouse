# Phase Register — The Last Lighthouse

Status values: `complete` · `ongoing` · `planned` · `partially documented` · `published (retrospective report)`
(partially documented = the phase happened and its evidence exists, but some
historical detail could not be verified — see the phase report for what is
marked `[TO CONFIRM]`).

| Phase | Scope | Status | Report | Evidence directory |
|---|---|---|---|---|
| 1 | Full-scene visual/technical audit of every scene | complete | [phases/PHASE_1_AUDIT.md](phases/PHASE_1_AUDIT.md) | `artifacts/phase1-audit/` |
| 2A | Town Hall defect fixes (door alignment, vault modal, HUD) | complete (partially documented) | [phases/PHASE_2A_TOWNHALL_FIXES.md](phases/PHASE_2A_TOWNHALL_FIXES.md) | `artifacts/phase2a-fixes/`, `artifacts/town-hall-review/` |
| 2B | Underground Tunnels original artwork pass | complete | [phases/PHASE_2B_TUNNELS_ART.md](phases/PHASE_2B_TUNNELS_ART.md) | `artifacts/tunnels-upgrade/` |
| 2C | Observatory original artwork pass + lens polish follow-up | complete | [phases/PHASE_2C_OBSERVATORY_ART.md](phases/PHASE_2C_OBSERVATORY_ART.md) | `artifacts/observatory-upgrade/`, `artifacts/lens-polish/` |
| 2D | Lighthouse interior original artwork pass | complete | [phases/PHASE_2D_LIGHTHOUSE_ART.md](phases/PHASE_2D_LIGHTHOUSE_ART.md) | `artifacts/lighthouse-upgrade/` |
| 2E | Lighthouse Upper lamp-room artwork pass | complete | [phases/PHASE_2E_LIGHTHOUSE_UPPER_ART.md](phases/PHASE_2E_LIGHTHOUSE_UPPER_ART.md) | `artifacts/lighthouse-upper-upgrade/` |
| 3A | HUD/interface polish: in-game HUD title removed, translucent panel style | complete | [phases/PHASE_3A_HUD_POLISH.md](phases/PHASE_3A_HUD_POLISH.md) | `artifacts/phase3a-hud-polish/` |
| 3B | Village exterior generator, scene integration, 29 generated assets, and 10 NORMAL/LIGHT captures are published; report is retrospective, with no contemporaneous work log | published (retrospective report) | [phases/PHASE_3B_VILLAGE_ART.md](phases/PHASE_3B_VILLAGE_ART.md) | `artifacts/village-upgrade/` |

## Pre-documentation history (reconstructed from evidence only)

Before this documentation system existed, the project already contained:
the game itself (`src/main.js`, `src/audio.js`), the opening cutscene artwork
pipeline (`scripts/render-cutscene-art.mjs`), the first art generators
(abandoned house, radio station, town hall), the phase 1 audit and phase 2A
evidence, and the full Playwright suite. Those phases' reports were written
afterwards and are marked accordingly; anything that could not be verified
from surviving files is flagged rather than guessed.
