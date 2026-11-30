# Development Journal — The Last Lighthouse

Chronological index. Detailed evidence for each entry lives in the linked
phase report and its `artifacts/` directory. Entries marked *(reconstructed)*
were written from surviving evidence after the fact; unverifiable details are
flagged in the phase report.

| When | What happened | Where documented |
|---|---|---|
| Initial build | Game created: Phaser 4 + Vite, twelve scenes, one file per system (`src/main.js` ~7,960 lines, `src/audio.js`), SVG game assets, opening cutscene pipeline, audio director with NORMAL/LIGHT ambience layers. *(reconstructed)* | [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) |
| Early art expansion | Pixel-art generators written for the abandoned house, radio station, and town hall; assets under `public/assets/art/{tiles,props}` with `ah-`, `rs-`, `th-` prefixes. *(reconstructed)* | [ART_PIPELINE.md](ART_PIPELINE.md) |
| Phase 1 | Full audit of every scene: screenshots in both world states plus east/southeast vantages, per-scene child/texture statistics, capture tooling committed beside the screenshots. | [phases/PHASE_1_AUDIT.md](phases/PHASE_1_AUDIT.md) |
| Phase 2A | Town Hall fixes: doorway trigger alignment, vault combination modal, HUD issues; post-fix audit re-captured. *(partially documented)* | [phases/PHASE_2A_TOWNHALL_FIXES.md](phases/PHASE_2A_TOWNHALL_FIXES.md) |
| Phase 2B | Underground Tunnels artwork: 19 deterministic PNGs, art layered over collision geometry, tests + before/after evidence. | [phases/PHASE_2B_TUNNELS_ART.md](phases/PHASE_2B_TUNNELS_ART.md) |
| Post-2B | One-line test hardening: 60s timeout on the multi-boot tunnels test after a verified flake analysis. | [phases/PHASE_2B_TUNNELS_ART.md](phases/PHASE_2B_TUNNELS_ART.md), [TESTING_AND_QUALITY.md](TESTING_AND_QUALITY.md) |
| Phase 2C | Observatory artwork: 14 assets; telescope lens alignment follow-up (1-line visual fix) verified separately. | [phases/PHASE_2C_OBSERVATORY_ART.md](phases/PHASE_2C_OBSERVATORY_ART.md) |
| Phase 2D | Lighthouse interior artwork: 15 assets; three layering defects and one crash introduced and fixed during verification; legacy crystal triangle band identified and contained. | [phases/PHASE_2D_LIGHTHOUSE_ART.md](phases/PHASE_2D_LIGHTHOUSE_ART.md) |
| Git baseline | Repository initialized after 2D; `.gitignore` hardened for root session clutter; initial commit `a5e8aa2` (pre-2D state, no remote). | [README.md](README.md) |
| Screenshot audit | Every evidence directory verified against doc claims; Phase 2C after-set found missing (marked, not recreated); Phase 1 `audit-report.md` also missing. | [phases/PHASE_2C_OBSERVATORY_ART.md](phases/PHASE_2C_OBSERVATORY_ART.md), [PORTFOLIO_EVIDENCE.md](PORTFOLIO_EVIDENCE.md) |
| Visual case study | `docs/VISUAL_DEVELOPMENT_CASE_STUDY.md` created: chronological before/after for Phases 1–2D from actual captures. | [VISUAL_DEVELOPMENT_CASE_STUDY.md](VISUAL_DEVELOPMENT_CASE_STUDY.md) |
| Phase 2E | Lighthouse Upper lamp-room artwork: 13 assets; loader-rejected PNGs (CRC bug) caught by probe and fixed; layering and decal placement verified in captures. Tests: lighthouse 2 passed, regressions+audio 11 passed. | [phases/PHASE_2E_LIGHTHOUSE_UPPER_ART.md](phases/PHASE_2E_LIGHTHOUSE_UPPER_ART.md) |
| Phase 3A | HUD polish: in-game HUD title removed (title screen keeps it), objective promoted, top bar lightened, nine dialogue/puzzle panels moved to a restrained translucent plate style; story-ending + vault modals deliberately left opaque. Tests: 46 passed across six suites. | [phases/PHASE_3A_HUD_POLISH.md](phases/PHASE_3A_HUD_POLISH.md) |
| Phase 3B implementation | Village exterior generator, 29 generated images, scene integration, and 10 NORMAL/LIGHT captures are included in published commit `3768494`. The retrospective [Phase 3B report](phases/PHASE_3B_VILLAGE_ART.md) uses surviving source and evidence; it does not reconstruct an undocumented sequence or assert unrecorded tests. | `scripts/generate-village-art.mjs`, `src/main.js`, `public/assets/art/`, `artifacts/village-upgrade/` |
| Finalization checks | The finalization record reports a successful 2.40 s production build and 50/50 Playwright tests (7.2 min), including 4/4 production-build tests. Two retained local logs are from an earlier production-test revision and report 49/50; see [TESTING_AND_QUALITY.md](TESTING_AND_QUALITY.md). | [TESTING_AND_QUALITY.md](TESTING_AND_QUALITY.md) |
| Phase 3B documentation | Retrospective technical report prepared; no contemporaneous Phase 3B work log is available. | [phases/PHASE_3B_VILLAGE_ART.md](phases/PHASE_3B_VILLAGE_ART.md) |
