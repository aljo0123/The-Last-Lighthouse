import { createRequire } from "node:module";
const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.addInitScript(() => {
  localStorage.setItem("lighthouseWorldState", "NORMAL");
});
const page = await context.newPage();
await page.goto("http://127.0.0.1:4175/game/?dev=1", { timeout: 60_000 });
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 90_000 });
await page.waitForTimeout(3000);

await page.evaluate(() => {
  const game = window.__phaserGame;
  game.scene.stop("TitleScene");
  const source = game.scene.getScenes(true)[0];
  if (source) source.scene.start("LighthouseScene", { devCheatBypass: true });
});
await page.waitForFunction(() => window.__phaserGame?.scene.isActive("LighthouseScene"), undefined, { timeout: 15_000 });
await page.waitForTimeout(1500);

const report = await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("LighthouseScene");
  const out = [];
  for (const obj of scene.children.list) {
    const visible = obj.visible !== false && (obj.alpha ?? 1) > 0.02;
    if (!visible) continue;
    const w = obj.width ?? 0;
    const h = obj.height ?? 0;
    // Anything unusually wide (screen-space suspects) or crossing y=259.
    if (w > 500 || (obj.y !== undefined && Math.abs(obj.y - 259) < 40 && w > 200)) {
      out.push({
        type: obj.type,
        x: obj.x, y: obj.y, w, h,
        depth: obj.depth,
        scrollFactorX: obj.scrollFactorX,
        alpha: obj.alpha,
        fillColor: obj.fillColor !== undefined ? obj.fillColor.toString(16) : undefined,
        texture: obj.texture?.key,
        visible: obj.visible
      });
    }
  }
  return out;
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
