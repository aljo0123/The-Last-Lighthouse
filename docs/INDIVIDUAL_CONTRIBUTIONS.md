# Individual Contributions — The Last Lighthouse

This record is **evidence-based**. Every entry points to files, commands, or
artifacts that exist in this repository. It deliberately distinguishes between
work done directly, work done with AI coding assistance, and work whose
authorship cannot be verified.

## Project concept and design

- The game's concept — Aster, an abandoned island village, a lighthouse that
  is no longer a warning but part of a buried resonance circuit, and the
  NORMAL/LIGHT world-state mechanic — is embedded in the codebase: opening
  narration (`OPENING_NARRATION`, main.js:38), the story-complete ending text
  (`showEndingReview`, main.js:5283-5288), and the state-driven puzzle logic
  in every scene.
- The puzzle chain (forest echo gate → tunnels sealed door → research station
  calibration/experiment → observatory meridian → lighthouse crystal and
  foundation bearing) is implemented in the scene files and gated by
  `localStorage` flags.
- **Attribution:** the design intent and narrative are the project owner's;
  the code implementing them was written interactively with AI assistance
  through OpenCode, as described below. `[TO CONFIRM by owner: any design
  documents, sketches, or notes that predate the code, if they exist.]`

## Direct contributions verified by artifacts (Phases 2B–2D era)

The phases documented in `docs/phases/` were executed in interactive sessions
where the project owner directed the work and OpenCode implemented it. The
owner's verifiable contributions during these phases:

- **Direction and acceptance decisions** — choosing which scene to upgrade,
  setting scope rules ("artwork only, preserve gameplay"), and accepting or
  rejecting results (the Phase 2B pass was "provisionally accepted" pending a
  verification-only follow-up; the timeout fix was explicitly approved before
  it was applied). These decisions are recorded in the phase reports.
- **Verification-first behavior** — requesting evidence (before/after
  screenshots, honest failure reporting) rather than claims. The Phase 2B
  follow-up explicitly required checking whether a test failure pre-dated the
  changes *before* claiming it was pre-existing, which led to the probe-based
  analysis in D6.
- **Approval gates** — e.g. "Do not increase the timeout or weaken assertions
  just to make the test pass."

## Work implemented with AI coding assistance (OpenCode)

The following were implemented in this repository with AI assistance, with the
owner reviewing and directing:

- All six art generators and their 100+ generated PNGs
  (`scripts/generate-*.mjs`, `public/assets/art/`).
- The art layering code in the four upgraded scenes, including the fallback
  paths and depth fixes.
- The Playwright test suite maintenance (including the one-line timeout fix at
  `tests/e2e/game.spec.js:360`).
- The screenshot-capture and probe tooling under `artifacts/`.
- This documentation system.

**Tools used:** OpenCode (AI coding agent), VS Code, Node.js, Phaser, Vite,
Playwright, PowerShell. **No** external art asset packs or image-editing
output were used for the generated sets.

## What cannot be claimed

- The exact split of hand-typed vs AI-generated code lines before the
  documentation era is not measurable (no Git history; verified
  `Test-Path .git` → `False`). Statements like "X% authored manually" would be
  fabrication and are not made.
- Hours worked, user/download metrics, awards, or external impact are not
  claimed anywhere in these docs, because no evidence exists for them.
- Authorship of the earliest phases (game bootstrap, first generators) is
  reconstructed from file evidence only and marked *(reconstructed)*.

## Skills demonstrated by evidence

| Skill | Evidence |
|---|---|
| Systems design | World-state architecture, scene gating, interaction system (main.js) |
| Debugging discipline | Probe-based identification of the crystal-triangle band; timeout flake root-cause analysis; Phase 2E CRC/loader-failure diagnosis |
| Original digital art | 7 generators, 110+ assets, `docs/ART_PIPELINE.md` |
| Test engineering | Playwright suites, production-build verification, timeout hardening without assertion changes |
| Technical writing | This documentation system, phase reports |
| Process management | Incremental phases, evidence preservation rules, verification gates, Git baseline + screenshot audit |

## Items for the owner to confirm or complete

1. `[TO CONFIRM]` Personal design notes/mood boards for the game concept, if
   they exist outside the repo.
2. `[TO CONFIRM]` The date range when development began (no VCS or timestamp
   evidence survives for the earliest work).
3. `[TO CONFIRM]` Whether the owner hand-edited any generator scripts or art
   files directly, to refine the attribution split above.
