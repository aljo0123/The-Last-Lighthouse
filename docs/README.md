# The Last Lighthouse — Documentation System

This directory is the permanent development record for **The Last Lighthouse**
(Phaser + Vite, single-page browser game). It supports a portfolio use case:
every claim here is tied to a file, script, screenshot, or test result that
exists in this repository.

## Index

| Document | Purpose |
|---|---|
| [PHASE_REGISTER.md](PHASE_REGISTER.md) | Index of every development phase and its status |
| [DEVELOPMENT_JOURNAL.md](DEVELOPMENT_JOURNAL.md) | Chronological development history |
| [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) | Architecture, systems, scene structure, key decisions |
| [ART_PIPELINE.md](ART_PIPELINE.md) | Original artwork generation, conventions, reproducibility |
| [TESTING_AND_QUALITY.md](TESTING_AND_QUALITY.md) | Test suites, build verification, known issues |
| [DECISION_LOG.md](DECISION_LOG.md) | Design/engineering decisions, alternatives, rationale |
| [INDIVIDUAL_CONTRIBUTIONS.md](INDIVIDUAL_CONTRIBUTIONS.md) | Evidence-based record of individual contribution |
| [PORTFOLIO_EVIDENCE.md](PORTFOLIO_EVIDENCE.md) | Claim → evidence map (files, screenshots, tests) |
| [phases/](phases/) | One detailed report per phase |

## Rules followed by this documentation system

1. **Evidence is an archive.** Directories under `artifacts/` are never
   overwritten or reorganized casually. New phases get their own directory.
2. **No fabrication.** Test counts, dates, and metrics are recorded only when a
   command output or file confirms them. Anything unverifiable is marked
   `[TO CONFIRM]`.
3. **Phases stay separate.** Each phase has its own report under `phases/`;
   the journal only indexes and cross-links.
4. **Documentation is updated at the end of every phase**, not deferred to the
   end of the project.

## Evidence directories (verified to exist)

| Directory | Contents |
|---|---|
| `artifacts/phase1-audit/` | 45 files: full-scene audit screenshots (NORMAL/LIGHT/east/southeast), capture scripts (`capture-all.mjs`, `capture-boot.mjs`, `probe-scene.mjs`, `debug-start.mjs`) |
| `artifacts/phase2a-fixes/` | 31 files: post-fix audit screenshots incl. `TownHallScene-combination-modal.png` |
| `artifacts/town-hall-review/` | 3 Town Hall review captures |
| `artifacts/tunnels-upgrade/` | Capture script + 10 before/after screenshots (NORMAL/LIGHT × 5 locations) |
| `artifacts/observatory-upgrade/` | Capture script + 10 screenshots (NORMAL/LIGHT × 5 locations) |
| `artifacts/lens-polish/` | 10 post-lens-alignment Observatory screenshots (the "after" set for the lens polish) |
| `artifacts/lighthouse-upgrade/` | Capture script, band-probe script, 10 screenshots (NORMAL/LIGHT × 5 locations) |

Note: the `lens-polish/` directory contains the *after* captures for the
telescope lens alignment; the *before* set is the Phase 2C set in
`observatory-upgrade/`. Both are preserved.

## Version-control caveat

The project directory currently has **no Git repository** (verified:
`Test-Path .git` → `False`). Historical diffs and precise dates before the
documentation's creation cannot be reconstructed from VCS. Where a date or
pre-change state could not be verified, the phase reports say so explicitly
rather than inventing it.
