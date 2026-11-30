import { chromium } from "@playwright/test";

// Phase 3B Village capture: boots the production dist, jumps straight into the
// VillageScene at fixed viewpoints, captures NORMAL and LIGHT states, and logs
// console errors + texture-load failures so a broken PNG cannot hide behind a
// silent fallback.

const URL = process.env.VILLAGE_URL ?? "http://127.0.0.1:4173/?dev=1";
const OUT_DIR = process.env.VILLAGE_OUT ?? "artifacts/village-upgrade";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const consoleErrors = [];
page.on("console", (message) => {
  const text = message.text();
  if (message.type() === "error") {
    consoleErrors.push(text);
  }
});
page.on("pageerror", (error) => consoleErrors.push(`PAGEERROR: ${error.message}`));

await page.goto(URL);
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 30_000 });
// Wait for the full boot flow: load complete → VillageScene live → opening
// cutscene finished handing over. Capturing before the cutscene ends records
// its overlay instead of the world.
await page.waitForFunction(() => {
  const game = window.__phaserGame;
  return game?.scene.isActive("VillageScene") && !game.scene.isActive("OpeningCutsceneScene");
}, undefined, { timeout: 90_000 });
// Match the verified probe timing: the world scene needs a few seconds after
// the cutscene hands over before its renderer is stable for capture.
await page.waitForTimeout(5000);
// The title menu may sit over the live VillageScene; dismiss it so the
// captures see the world. (The opening cutscene is NOT stopped: interrupting
// it mid-run blanks the world render in the production build — verified by
// bisect probes — so captures simply wait for it to hand over.)
await page.evaluate(() => {
  const game = window.__phaserGame;
  if (game.scene.isActive("TitleScene")) {
    game.scene.stop("TitleScene");
  }
});
await page.waitForTimeout(1200);

await page.locator("canvas").screenshot({ path: `${OUT_DIR}/probe-boot.png` });
console.log("captured probe-boot.png");

// New textures must be present in the texture manager.
const textureCheck = await page.evaluate(() => {
  const keys = [
    "tile-village-grass-a", "tile-village-grass-b", "tile-village-grass-c",
    "tile-village-path", "tile-village-path-v", "tile-village-path-edge",
    "tile-village-path-edge-v", "tile-village-path-corner",
    "building-abandoned-house", "building-townhall", "building-radio-station",
    "lighthouse-exterior", "tree-canopy-oak", "tree-canopy-pine", "tree-canopy-willow",
    "vi-undergrowth", "vi-shore-rock", "vi-driftwood", "vi-fence-run", "vi-signpost",
    "vi-barrel", "vi-crate", "vi-rope-coil", "vi-buoy", "vi-tidal-puddle",
    "vi-moss-stone", "vi-gulls", "vi-wheelbarrow", "vi-notice-board"
  ];
  const scene = window.__phaserGame.scene.getScene("VillageScene");
  return keys.map((key) => ({ key, loaded: scene.textures.exists(key) }));
});
const missing = textureCheck.filter((entry) => !entry.loaded);
console.log(`textures loaded: ${textureCheck.length - missing.length}/${textureCheck.length}`);
if (missing.length) {
  console.log("MISSING:", missing.map((entry) => entry.key).join(", "));
}

const VIEWPOINTS = [
  // [name, key sequence: [key, ms][]] — the player walks there with real
  // input so the camera behaves exactly as in play (teleporting the player
  // body or hijacking the camera desyncs the render in this flow).
  ["center", []],
  ["townhall", [["ArrowRight", 700], ["ArrowUp", 450]]],
  ["lighthouse", [["ArrowRight", 2600]]],
  ["forest", [["ArrowLeft", 2400], ["ArrowDown", 500]]],
  ["house", [["ArrowRight", 1000], ["ArrowLeft", 1500], ["ArrowUp", 350]]]
];

const diag = await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("VillageScene");
  const cam = scene.cameras.main;
  return {
    camAlpha: cam.alpha,
    scroll: { x: cam.scrollX, y: cam.scrollY },
    zoom: cam.zoom,
    children: scene.children.length,
    overlay: scene.transitionOverlay ? scene.transitionOverlay.alpha : null,
    activeScenes: window.__phaserGame.scene.scenes.filter((s) => s.scene.isActive()).map((s) => s.scene.key),
    fadeEffect: cam.fadeEffect ? { running: cam.fadeEffect.isRunning, progress: cam.fadeEffect.progress, direction: cam.fadeEffect.direction } : null,
    flashEffect: cam.flashEffect ? { running: cam.flashEffect.isRunning } : null,
    sceneStatus: scene.sys.settings.status
  };
});
console.log("DIAG:", JSON.stringify(diag));

for (const state of ["NORMAL", "LIGHT"]) {
  // Drive the state through the game's own F2 dev panel (`LIGHT` / `NORMAL`
  // commands), which updates worldState.current, the audio director and the
  // scene in one place — writing localStorage directly leaves the in-memory
  // state stale and LIGHT captures record NORMAL.
  await page.keyboard.press("F2");
  await page.waitForTimeout(200);
  await page.keyboard.type(state, { delay: 10 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);

  for (const [name, steps] of VIEWPOINTS) {
    for (const [key, ms] of steps) {
      await page.keyboard.down(key);
      await page.waitForTimeout(ms);
      await page.keyboard.up(key);
    }
    await page.waitForTimeout(600);
    await page.locator("canvas").screenshot({ path: `${OUT_DIR}/village-${state}-${name}.png` });
    console.log(`captured village-${state}-${name}.png`);
  }
}

console.log(`\nconsole errors: ${consoleErrors.length}`);
consoleErrors.slice(0, 20).forEach((error) => console.log("  ", error));

await browser.close();
