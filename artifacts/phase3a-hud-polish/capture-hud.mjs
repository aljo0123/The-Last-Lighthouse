import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const URL = process.env.AUDIT_URL ?? "http://127.0.0.1:4175/game/?dev=1";
const OUT = process.env.AUDIT_OUT ?? "artifacts/phase3a-hud-polish";

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.addInitScript(() => {
  localStorage.setItem("lighthouseWorldState", "NORMAL");
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));

await page.goto(URL, { timeout: 60_000 });
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 90_000 });
await page.waitForTimeout(3500);

// Title screen (must still show the game title).
await page.locator("canvas").screenshot({ path: `${OUT}/title-screen.png` });
console.log("captured title-screen");

// Village with the new HUD.
await page.evaluate(() => {
  const game = window.__phaserGame;
  game.scene.stop("TitleScene");
  const source = game.scene.getScenes(true)[0];
  if (source) source.scene.start("VillageScene", { devCheatBypass: true });
});
await page.waitForFunction(() => window.__phaserGame?.scene.isActive("VillageScene"), undefined, { timeout: 15_000 });
await page.waitForTimeout(1700);
await page.locator("canvas").screenshot({ path: `${OUT}/village-hud-normal.png` });
console.log("captured village-hud-normal");

// Interaction prompt plate (walk to a default prompt) — capture as-is.
await page.keyboard.press("E");
await page.waitForTimeout(500);
await page.locator("canvas").screenshot({ path: `${OUT}/village-prompt.png` });
console.log("captured village-prompt");

// Forest echo puzzle strip (translucent panel check).
await page.evaluate(() => {
  const game = window.__phaserGame;
  const source = game.scene.getScenes(true)[0];
  if (source) source.scene.start("ForestScene", { devCheatBypass: true });
});
await page.waitForFunction(() => window.__phaserGame?.scene.isActive("ForestScene"), undefined, { timeout: 15_000 });
await page.waitForTimeout(1700);
await page.locator("canvas").screenshot({ path: `${OUT}/forest-hud.png` });
console.log("captured forest-hud");

console.log("=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");

await browser.close();
