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
| [PROJECT_DESCRIPTION.md](PROJECT_DESCRIPTION.md) | First-person project description with AI-assistance disclosure |
| [MIT_MAKER_PORTFOLIO.md](MIT_MAKER_PORTFOLIO.md) | Readiness audit, evidence gaps, demo access, and proposed attachments |
| [PORTFOLIO_EVIDENCE.md](PORTFOLIO_EVIDENCE.md) | Claim → evidence map (files, screenshots, tests) |
| [VISUAL_DEVELOPMENT_CASE_STUDY.md](VISUAL_DEVELOPMENT_CASE_STUDY.md) | Screenshot-driven chronology of the visual overhaul |
| [phases/](phases/) | Phase reports, including the retrospective [Phase 3B Village report](phases/PHASE_3B_VILLAGE_ART.md) |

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
| `artifacts/tunnels-upgrade/` | Capture script + 10 before/after screenshots (NORMAL/LIGHT × 5 locations; probe JSONs live at repo root, not here) |
| `artifacts/observatory-upgrade/` | ⚠️ Capture script only — the 10 Phase 2C "after" screenshots named in [phases/PHASE_2C_OBSERVATORY_ART.md](phases/PHASE_2C_OBSERVATORY_ART.md) are **not present** (verified during the screenshot-evidence audit; not recreated) |
| `artifacts/lens-polish/` | 10 post-lens-alignment Observatory screenshots (NORMAL/LIGHT × 5 locations) — also the surviving after-set for the Phase 2C artwork pass itself |
| `artifacts/lighthouse-upgrade/` | Capture script, band-probe script, 10 screenshots (NORMAL/LIGHT × 5 locations) |
| `artifacts/lighthouse-upper-upgrade/` | Capture/probe scripts and 10 NORMAL/LIGHT screenshots |
| `artifacts/phase3a-hud-polish/` | HUD polish captures and capture script |
| `artifacts/village-upgrade/` | 12 committed files: capture helper, `probe-boot.png`, and 10 Village NORMAL/LIGHT screenshots (5 viewpoints each); see retrospective [Phase 3B report](phases/PHASE_3B_VILLAGE_ART.md) |

Note: the `lens-polish/` directory contains the *after* captures for the
telescope lens alignment. Because the Phase 2C "after" set is missing, the
available before/after pairing for the Observatory artwork pass is
phase1-audit (before) → lens-polish (after).

## Screenshot-evidence audit (Git baseline session)

Verified during the Git-baseline work against the evidence directories present
at that time. The Village evidence was added later and is listed separately
above; its phase report is retrospective, not a contemporaneous development
log.

| Directory | Files on disk | Docs claim | Verdict |
|---|---|---|---|
| `phase1-audit/` | 45 | 45 | ✅ complete |
| `phase2a-fixes/` | 31 | 31 | ✅ complete |
| `town-hall-review/` | 3 | 3 | ✅ complete |
| `tunnels-upgrade/` | 11 (10 PNG + capture script) | 10 + script | ✅ complete (probe JSONs live at repo root, not here — see caveat) |
| `observatory-upgrade/` | ⚠️ 1 (capture script only) | 11 | ❌ **10 screenshots missing** |
| `lens-polish/` | 10 | 10 | ✅ complete |
| `lighthouse-upgrade/` | 12 | 12 | ✅ complete |
| `lighthouse-upper-upgrade/` | 12 (10 PNG + capture + probe scripts) | 12 | ✅ complete (created during Phase 2E) |

Caveat: the tunnels probe JSONs (`probe-test.json`, `probe-test2.json`)
referenced in [PORTFOLIO_EVIDENCE.md](PORTFOLIO_EVIDENCE.md) are at the repo
root (session scratch, git-ignored), not inside `tunnels-upgrade/`. The
directory-mismatch on `observatory-upgrade/` is **not** repairable from
surviving files — no attempt was made to recreate historical screenshots.

## Version-control caveat

The project had **no Git repository** for its entire history up to and
including Phase 2D (verified: `Test-Path .git` → `False`). Historical diffs
and precise dates before the documentation's creation cannot be reconstructed
from VCS. Where a date or pre-change state could not be verified, the phase
reports say so explicitly rather than inventing it.

A Git baseline was established after the screenshot-evidence audit
(commit `a5e8aa2`, "Initial commit: phase 1 audit + phase 2a-2d development
state"); all subsequent phases have version-controlled history.
