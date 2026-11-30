# Individual Contributions — The Last Lighthouse

This record is **evidence-based**. Every entry points to files, commands, or
artifacts that exist in this repository. It deliberately distinguishes between
work done directly, work done with AI coding assistance, and work whose
authorship cannot be verified.

## Project purpose and concept

The game follows Aster through an abandoned island village whose lighthouse
connects to an older resonance system. Exploration moves through the forest,
underground tunnels, research station, observatory, and lighthouse finale. The
NORMAL/LIGHT world-state mechanic changes clues, puzzle conditions, and the
presentation of the world. These elements are evidenced by the opening
narration, ending review, and state-driven puzzle logic in `src/main.js`.

The puzzle chain (forest echo gate → tunnels sealed door → research station
calibration/experiment → observatory meridian → lighthouse crystal and
foundation bearing) is gated by story/progression values persisted in browser
`localStorage`.

**Attribution:** the project record attributes project direction and narrative
intent to the owner. Implementation in the documented coding sessions was
developed with AI coding assistance; the record identifies OpenCode as the
coding agent. The owner's documented contributions are direction, scope,
constraints, review, and acceptance. This does not claim that every line or
asset was manually authored by the owner. Personal pre-code notes or sketches
are not present in the repository and are not claimed.

## Owner contributions supported by the development record

The development record describes the documented phases as interactive
AI-assisted work directed and reviewed by the project owner. It attributes
implementation in those sessions to OpenCode. The owner's contributions
supported by that record are:

- **Project direction and scope:** selected work priorities and specified
  constraints such as preserving gameplay during art changes and avoiding
  feature creep during finalization.
- **Review and acceptance:** requested visual/test evidence, distinguished
  verified findings from assumptions, and set approval gates before committing
  or pushing. Phase reports document examples of provisional acceptance and
  verification-only follow-up.
- **Portfolio stewardship:** requested transparent attribution, accurate
  evidence, and explicit limitations, including not reconstructing missing
  historical evidence.

## Work implemented with AI coding assistance (OpenCode)

The development record attributes the following implementation work to AI
assistance, with the owner providing direction and review:

- The documented scene-art generators and their generated PNG assets
  (`scripts/generate-*.mjs`, `public/assets/art/`), including the published
  Village generator and its 29 assets.
- Art-layer integration, fallback paths, and depth fixes in documented scene
  upgrades.
- Playwright test maintenance, including measured timeout hardening of a
  multi-boot persistence test and production-build verification.
- The screenshot-capture and probe tooling under `artifacts/`.
- This documentation system.

**Tools used:** OpenCode (AI coding agent), VS Code, Node.js, Phaser, Vite,
Playwright, PowerShell. **No** external art asset packs or image-editing
output were used for the generated sets.

## Technical work and problem-solving evidence
- **Phaser/JavaScript architecture:** scenes and shared systems in `src/main.js`,
  with location-aware sound and state mixing separated into `src/audio.js`.
- **Puzzle and world-state systems:** NORMAL/LIGHT transitions, interaction
  markers, scene prerequisites, and puzzle flags are implemented in the scenes;
  E2E tests verify puzzle order, gated access, state switching, and safe returns.
- **Persistence:** world state and progression flags use browser `localStorage`;
  tests verify saved state across reloads. Saves are browser-local, not cloud
  synced.
- **Art/physics separation:** generated art sprites are separate from physics
  bodies, preserving collider geometry during visual upgrades.
- **Debugging lessons:** live probes traced an oversized legacy triangle to a
  cyan rendering band and exposed malformed PNG CRC generation when Phaser
  silently fell back to placeholders. Findings and fixes are documented in
  phase reports.
- **Testing method:** Playwright uses Chromium, one worker, development-only
  scene hooks for focused stateful coverage, and a production build served at a
  nested path for deployment checks. The finalization record and the superseded
  49/50 local logs are distinguished in `TESTING_AND_QUALITY.md`.
- **Process lesson:** capture and probe before editing; keep art separate from
  collision and puzzle logic; document failures and evidence gaps rather than
  reconstructing missing history.

## What cannot be claimed

- The exact split of hand-typed vs AI-generated code lines before the
  documentation era is not measurable; those earliest phases predate the Git
  baseline. Statements like "X% authored manually" would be fabrication.
- Hours worked, user/download metrics, awards, or external impact are not
  claimed anywhere in these docs, because no evidence exists for them.
- Authorship of the earliest phases (game bootstrap, first generators) is
  reconstructed from file evidence only and marked *(reconstructed)*. The
  owner should review this attribution summary before submitting it.

## Skills demonstrated by evidence

| Skill | Evidence |
|---|---|
| Systems design | World-state architecture, scene gating, interaction system (main.js) |
| Evidence-based engineering | Probe-based identification of the crystal-triangle band; measured timeout analysis; Phase 2E CRC/loader-failure diagnosis (AI-assisted implementation, owner-directed review) |
| Procedural pixel-art pipeline | Deterministic generator scripts and generated assets, including the published Village set; implementation attribution is described above |
| Test engineering process | Playwright suites, production-build verification, and timeout hardening without assertion changes; implementation attribution is described above |
| Technical writing | This documentation system, phase reports |
| Process management | Incremental phases, evidence preservation rules, verification gates, Git baseline + screenshot audit |

## Remaining attribution limits

- The exact start date and hand-typed/AI-assisted line split for the earliest
  code cannot be verified because those phases predate the Git baseline.
- Personal notes or sketches outside this repository are not included in the
  evidence record.
