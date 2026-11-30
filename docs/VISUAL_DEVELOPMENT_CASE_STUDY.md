# Visual Development Case Study — The Last Lighthouse

A chronological, screenshot-driven record of the visual overhaul of **The
Last Lighthouse** (Phaser 4 + Vite). Every image below is an actual capture
that exists in this repository; phases with incomplete evidence say so
explicitly. See [PHASE_REGISTER.md](PHASE_REGISTER.md) for the phase index
and [PORTFOLIO_EVIDENCE.md](PORTFOLIO_EVIDENCE.md) for the claim→evidence map.

The scene pixel-art assets discussed below were produced by committed, seeded
generator scripts; this does not establish the provenance of every image asset
in the game. The opening cinematic JPG is not covered by this claim because its
source and attribution have not been verified. No claim is made here about
hand-drawing or authorship of that JPG.

---

## Phase 1 — Initial visual audit (baseline)

**Original problem.** The game was functionally complete but most scenes were
built from flat placeholder rectangles and circles. Before changing anything,
a full audit captured every scene in both world states (NORMAL/LIGHT) plus
east/southeast vantages, with per-scene object and texture statistics.

| | |
|---|---|
| ![Underground Tunnels before](../artifacts/phase1-audit/UndergroundTunnelsScene-normal.png) | ![Observatory before](../artifacts/phase1-audit/ObservatoryScene-normal.png) |
| *Underground Tunnels, NORMAL — flat rectangle field* | *Observatory, NORMAL — bare placeholder ring, “LOG” box* |

**Evidence:** `artifacts/phase1-audit/` (45 files) — the complete pre-art
baseline for every scene, plus the capture/probe tooling that produced it.
This directory is the “before” source for Phases 2A–2D below.

**Demonstrates:** measurement-first engineering — an objective, replayable
baseline was committed before any visual change.

---

## Phase 2A — Town Hall fixes

**Original problem.** Phase 1 audit findings in the Town Hall: entrance
doorway alignment, the vault combination modal, and HUD presentation.

| |
|---|
| ![Town Hall combination modal after](../artifacts/phase2a-fixes/TownHallScene-combination-modal.png) |
| *Town Hall vault combination modal — post-fix re-audit capture* |

**What changed.** Doorway trigger alignment and modal/HUD presentation fixes;
the whole scene set was re-captured afterwards in
`artifacts/phase2a-fixes/` (31 files), with a focused review in
`artifacts/town-hall-review/` (3 files).

**Limitations.** This phase predates both the documentation system and the
Git baseline. Exact code edits and test results for it are not recoverable —
the phase report marks them `[TO CONFIRM]` rather than inventing them. There
is no dedicated “before” pair for the modal itself (the pre-fix capture set
is the general Phase 1 audit).

---

## Phase 2B — Underground Tunnels artwork

**Original problem.** The Tunnels rendered as a dark field of flat
rectangles — no pixel art at all.

**Before** (`artifacts/phase1-audit/`):

| | |
|---|---|
| ![Tunnels before, NORMAL](../artifacts/phase1-audit/UndergroundTunnelsScene-normal.png) | ![Tunnels before, LIGHT](../artifacts/phase1-audit/UndergroundTunnelsScene-light.png) |
| *Before — NORMAL state* | *Before — LIGHT state* |

**After** (`artifacts/tunnels-upgrade/`):

| | |
|---|---|
| ![Tunnels after, NORMAL, west spawn](../artifacts/tunnels-upgrade/tunnels-NORMAL-west-spawn.png) | ![Tunnels after, NORMAL, sealed door](../artifacts/tunnels-upgrade/tunnels-NORMAL-sealed-door.png) |
| *After — west spawn, NORMAL* | *After — sealed door, NORMAL* |
| ![Tunnels after, LIGHT, deep chamber](../artifacts/tunnels-upgrade/tunnels-LIGHT-deep-chamber.png) | ![Tunnels after, LIGHT, symbols](../artifacts/tunnels-upgrade/tunnels-LIGHT-symbols.png) |
| *After — deep chamber, LIGHT* | *After — wall symbols, LIGHT* |

**Visual/technical changes.** 19 deterministic PNGs from
`scripts/generate-tunnels-art.mjs` (hand-written PNG encoder, seeded LCG):
flagstone/silt floor, ashlar+moss walls, supports, pipes, crates, lantern,
water pool, wall symbols, sealed door, resonance core, and more. Art layers
sit above zero-alpha collision rectangles, each with a fallback to the
original rendering if a texture is missing.

**Build/tests (recorded in the phase report):** `npm run build` ✓ 5.98 s;
tunnels tests 3 passed, regressions 8 passed, production-build 4 passed.
A default-timeout flake was root-caused by measurement and fixed with one
`test.setTimeout(60_000)` — no assertion weakened.

**Demonstrates:** scope discipline (art-only change under strict gameplay
preservation) and honest flake triage.

---

## Phase 2C — Observatory artwork + lens polish

**Original problem.** Flat telescope ring, “LOG” text box, plain chart table.

**Before** (`artifacts/phase1-audit/`):

| | |
|---|---|
| ![Observatory before, NORMAL](../artifacts/phase1-audit/ObservatoryScene-normal.png) | ![Observatory before, LIGHT](../artifacts/phase1-audit/ObservatoryScene-light.png) |
| *Before — NORMAL* | *Before — LIGHT* |

**After** (`artifacts/lens-polish/` — see evidence note below):

| | |
|---|---|
| ![Observatory after, NORMAL, telescope](../artifacts/lens-polish/observatory-NORMAL-telescope.png) | ![Observatory after, LIGHT, meridian rings](../artifacts/lens-polish/observatory-LIGHT-meridian-rings.png) |
| *After — brass refractor, NORMAL* | *After — meridian rings, LIGHT* |
| ![Observatory after, NORMAL, chart gallery](../artifacts/lens-polish/observatory-NORMAL-chart-gallery.png) | ![Observatory after, LIGHT, west entry](../artifacts/lens-polish/observatory-LIGHT-west-entry.png) |
| *After — chart gallery, NORMAL* | *After — west entry, LIGHT* |

**Visual/technical changes.** 14 assets from
`scripts/generate-observatory-art.mjs`: marble chequer floor with brass
inlay, stone walls with star frieze, brass refractor telescope, meridian
rings, chart table, log book, globe, orrery, astrolabe, candle stand, rug,
dome aperture, shutter crank. A follow-up polish moved the lens glow
~11 px to sit exactly on the artwork’s eyepiece — a computed fix, not a
trial-and-error one.

**⚠️ Evidence note (audit finding).** The original Phase 2C “after” set
(`artifacts/observatory-upgrade/`, 10 screenshots) was **verified missing**
during the screenshot-evidence audit — only `capture-observatory.mjs`
survives. It was not recreated. The images above are the surviving
*lens-polish* captures, which postdate the artwork pass and the lens fix;
the true phase-2C-moment captures are lost. This is recorded in the phase
report and in `docs/README.md`.

**Build/tests (recorded):** build ✓ 1.68 s; combined suite 28 passed (4.0 m);
lens-polish re-run 4 passed (1.2 m).

---

## Phase 2D — Lighthouse interior artwork

**Original problem.** Flat floor fill, color-block walls, “SOURCE REGISTER”
boxes, a placeholder crystal circle plus a degenerate legacy triangle.

**Before** (`artifacts/phase1-audit/`):

| | |
|---|---|
| ![Lighthouse before, NORMAL](../artifacts/phase1-audit/LighthouseScene-normal.png) | ![Lighthouse before, LIGHT](../artifacts/phase1-audit/LighthouseScene-light.png) |
| *Before — NORMAL* | *Before — LIGHT* |

**After** (`artifacts/lighthouse-upgrade/`):

| | |
|---|---|
| ![Lighthouse after, NORMAL, center](../artifacts/lighthouse-upgrade/lighthouse-NORMAL-center.png) | ![Lighthouse after, LIGHT, center](../artifacts/lighthouse-upgrade/lighthouse-LIGHT-center.png) |
| *After — center, NORMAL* | *After — center, LIGHT* |
| ![Lighthouse after, NORMAL, crystal](../artifacts/lighthouse-upgrade/lighthouse-NORMAL-crystal.png) | ![Lighthouse after, LIGHT, crystal](../artifacts/lighthouse-upgrade/lighthouse-LIGHT-crystal.png) |
| *After — crystal, NORMAL* | *After — crystal, LIGHT* |
| ![Lighthouse after, NORMAL, sealed door](../artifacts/lighthouse-upgrade/lighthouse-NORMAL-sealed-door.png) | ![Lighthouse after, LIGHT, lens mechanism](../artifacts/lighthouse-upgrade/lighthouse-LIGHT-lens-mechanism.png) |
| *After — sealed door, NORMAL* | *After — lens mechanism, LIGHT* |

**Visual/technical changes.** 15 assets from
`scripts/generate-lighthouse-art.mjs`: deck boards with salt wear, coursed
masonry, faceted crystal in a bronze cradle, inlaid bearing dial, iron-banded
sealed door with keeper’s seal, barrels, rope coils, wall lamps, salt stains.
Floor/wall art is tinted per world state (`applyWorldState`) so the
NORMAL/LIGHT distinction stays readable.

**Debugging story worth highlighting.** A full-width cyan band appeared in
captures. A live probe (`artifacts/lighthouse-upgrade/probe-band.mjs`)
enumerated scene children and found the legacy `crystalSymbol` triangle
reporting ~7.4 M px width — contained with a one-line hide behind the new
art. Two self-introduced bugs (a crash from a reference-before-creation, and
a briefly-added physics body) were caught and fixed before delivery.

**Build/tests (recorded):** build ✓ 1.03 s (final verification 2.46 s);
`--grep "ighthouse"` 2 passed (1.3 m); regressions + audio 14 passed (4.0 m).

---

## Phase 2E — Lighthouse Upper artwork

**Original problem.** The lamp room was flat placeholder rectangles: a bare
room color block, ruled plank lines, a plain window opening, box furniture
and a strip-shaped journal.

**Before** (`artifacts/phase1-audit/`):

| | |
|---|---|
| ![Lighthouse Upper before, NORMAL](../artifacts/phase1-audit/LighthouseUpperScene-normal.png) | ![Lighthouse Upper before, LIGHT](../artifacts/phase1-audit/LighthouseUpperScene-light.png) |
| *Before — NORMAL* | *Before — LIGHT* |

**After** (`artifacts/lighthouse-upper-upgrade/`):

| | |
|---|---|
| ![Lighthouse Upper after, NORMAL, center](../artifacts/lighthouse-upper-upgrade/lighthouse-upper-NORMAL-center.png) | ![Lighthouse Upper after, LIGHT, center](../artifacts/lighthouse-upper-upgrade/lighthouse-upper-LIGHT-center.png) |
| *After — lantern room, NORMAL* | *After — lantern room, LIGHT* |
| ![Lighthouse Upper after, NORMAL, journal](../artifacts/lighthouse-upper-upgrade/lighthouse-upper-NORMAL-journal.png) | ![Lighthouse Upper after, LIGHT, lantern](../artifacts/lighthouse-upper-upgrade/lighthouse-upper-LIGHT-lantern.png) |
| *After — keeper's journal, NORMAL* | *After — lantern core, LIGHT* |

**Visual/technical changes.** 13 assets from
`scripts/generate-lighthouse-upper-art.mjs`: salt-bleached deck boards, pale
cladding, the lantern assembly (brass column, crystalline lamp ring, crown),
storm-glass panes, the keeper's journal on its reading stand, barometer,
chart cabinet, rain barrel, signal pennants, spray streaks and a moon-veil
behind the window glass. Floor/wall art is tinted per world state — the
NORMAL/LIGHT distinction stays readable (DECISION_LOG D8).

**Debugging story worth highlighting.** The first generation run produced
PNGs Phaser silently rejected (a divergent CRC-table loop in the new
generator); the scenes degraded to placeholders exactly as the fallback
design intends. A live probe (`probe-scene.mjs`) reporting
`textures.exists()` caught it — the fix restored the proven encoder loop,
and the loader errors disappeared. The familiar layering trap (tiles under
the floor fill) was then fixed proactively, with captures verifying each
step.

**Build/tests (recorded):** build ✓ 1.43 s; `--grep "ighthouse"` 2 passed
(29.0 s + 6.6 s); regressions + audio 11 passed.

---

## Evidence-integrity notes

- All original screenshots are preserved unmodified; nothing was renamed,
  moved, or overwritten.
- Known gaps (verified, marked, not reconstructed): the Phase 2C after-set
  (`observatory-upgrade/`) and the Phase 1 `audit-report.md`. The tunnels
  probe JSONs referenced in some docs live at the repo root (session
  scratch) rather than in `tunnels-upgrade/`.
- Git baseline: commit `a5e8aa2` (no remote; never pushed). Phase 2E and
  documentation updates are committed after it.
