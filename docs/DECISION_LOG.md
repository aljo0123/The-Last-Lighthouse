# Decision Log — The Last Lighthouse

Decisions with real project consequences, each with the alternative that was
considered and the reason for the choice. Where the decision was made during a
specific phase, the phase report has the fuller story.

## D1 — Scene pixel art as deterministic generated PNGs

**Decision:** scene-art assets in the documented generator pipeline are
produced by Node scripts that draw pixels and encode PNGs with a hand-written
encoder. The Village exterior generator and its 29 generated images are now
included in the published repository. The retrospective Phase 3B report is
based on surviving source and evidence rather than a contemporaneous work log;
see `ART_PIPELINE.md` for the asset and cinematic-provenance scope.
**Alternatives:** external sprite packs (rejected: licensing + originality for
a portfolio piece); hand-drawn in an editor (rejected: not reproducible, no
pipeline, and edits can't be diffed).
**Reason:** a seeded script makes the art a *program artifact* — reviewable,
diffable, regenerable byte-identically, and provably original. This is the
single most portfolio-relevant property of the artwork side.

## D2 — Collision geometry and artwork are strictly separate

**Decision:** physics bodies stay plain rectangles; art is layered as separate
sprites, with decorated rectangles set to alpha 0 rather than removed.
**Alternative:** replacing rectangles with sprites that carry bodies.
**Reason:** artwork iteration then cannot move walls, resize colliders, or
change interaction ranges by accident. This rule caught one real mistake
during Phase 2D (a physics body briefly added to the crystal) which was
reverted before any run.

## D3 — Invisible interaction markers instead of interacting with artwork

**Decision:** interactables target alpha-0.01 marker circles/radii, not visual
objects.
**Reason:** prompt ranges (e.g. telescope 130 px, chart 155 px) are gameplay
tuning constants; tying them to art sprites would make every visual polish
pass a gameplay risk.

## D4 — Every art layer has a rectangle fallback

**Decision:** `addArtSprite` returns `null` on missing textures, and each
layer's call site restores the pre-art rendering in that case.
**Reason:** a broken build path or missing asset degrades to the previous look
instead of crashing the scene. Verified across all suites passing after each
phase.

## D5 — Test seams stay out of production

**Decision:** the cheat panel and `window.__phaserGame` are enabled only in
Vite development mode. Production builds cannot enable them with `?dev=1`.
**Alternative:** stripping debug hooks from the bundle.
**Reason:** development E2E tests use these seams, while production smoke tests
exercise the published game without them. This keeps production gameplay free
of developer shortcuts without reducing development coverage.

## D6 — Timeout raised on one test instead of weakening it

**Decision:** `test.setTimeout(60_000)` on the deeper-tunnel test only.
**Alternatives considered:** splitting the test into three (rejected: it is
one end-to-end persistence story); raising the global timeout (rejected:
would mask future regressions); leaving it flaky (rejected).
**Reason:** measurement showed ~8 s nominal runtime; only the multi-boot tail
under load crossed 30 s. The fix matches the sibling test's existing pattern
and changes zero assertions. Evidence-first: the "pre-existing?" question was
answered by probing rather than assumption, since there is no Git history.

## D7 — Live scene probing instead of guessing at render bugs

**Decision:** when a full-width cyan band appeared in Phase 2D captures, a
small probe script enumerated visible scene children and found the legacy
crystal triangle reporting ~7.4M px width.
**Alternative:** trial-and-error edits.
**Reason:** the band's source was not guessable from the screenshot; the probe
turned a cosmetic mystery into a one-line containment (hide the degenerate
triangle behind the new art) with zero gameplay impact.

## D8 — Preserve NORMAL/LIGHT readability through tinting, not re-authoring

**Decision:** world-state contrast for generated art is maintained by tinting
the art layer (`floorArt.setTint`) in `applyWorldState`, alongside the
existing fill recolors.
**Alternative:** generating two texture variants per state.
**Reason:** keeps asset count and load time unchanged, and keeps the state
switch logic in the one place that already owns it. Chosen after the first
attempt (untinted art) visibly muted the state distinction in captures.

## D9 — Evidence-linked documentation

**Decision:** completed phases record evidence, a phase report, and relevant
documentation updates. Work that is still under review is identified as such.
**Reason:** portfolio claims should be traceable from claim → implementation or
artifact → test result. Historical gaps are identified rather than recreated.
