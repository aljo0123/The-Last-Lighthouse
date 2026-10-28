import { createRequire } from "node:module";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const URL = "http://127.0.0.1:4173/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
page.on("console", (m) => console.log(`[${m.type()}]`, m.text()));

await page.goto(URL);
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 30_000 });
await page.waitForTimeout(2500);

for (const key of ["ObservatoryScene", "LighthouseUpperScene", "TitleScene"]) {
  console.log(`\n===== ${key} =====`);
  const res = await page.evaluate(async (k) => {
    const game = window.__phaserGame;
    const before = game.scene.getScenes(true).map((s) => s.scene.key);
    const source = game.scene.getScenes(true).find((s) => s.scene.key !== k);
    let threw = null;
    try {
      source.scene.start(k, { devCheatBypass: true });
    } catch (e) {
      threw = String(e && e.stack ? e.stack : e);
    }
    await new Promise((r) => setTimeout(r, 2500));
    const status = {
      isActive: game.scene.isActive(k),
      isSleeping: game.scene.isSleeping(k),
      isPaused: game.scene.isPaused(k),
      isPausedAbove: game.scene.isPausedAbove?.(k),
      numeric: game.scene.getScene(k)?.sys?.settings?.status
    };
    const active = game.scene.getScenes(true).map((s) => s.scene.key);
    const inst = game.scene.getScene(k);
    let extras = {};
    try {
      extras = {
        hasCreate: typeof inst.create === "function",
        hasUpdate: typeof inst.update === "function",
        sysActive: inst.sys.isActive(),
        sysSleeping: inst.sys.isSleeping(),
        sysVisible: inst.sys.isVisible(),
        children: inst.children?.list?.length ?? -1,
        player: inst.player ? { x: inst.player.x, y: inst.player.y } : null
      };
    } catch (e) {
      extras = { probeError: String(e) };
    }
    return { before, source: source?.scene.key, threw, status, active, extras };
  }, key);
  console.log(JSON.stringify(res, null, 2));
}

await browser.close();
