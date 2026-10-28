import { createRequire } from "node:module";
const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
// Slow every asset so the loader stays up.
await page.route("**/assets/**", async (route) => { await new Promise(r => setTimeout(r, 120)); await route.continue(); });
let caught = 0;
await page.goto("http://127.0.0.1:4173/");
for (let i = 0; i < 120 && caught < 2; i++) {
  const st = await page.evaluate(() => {
    const g = window.__phaserGame;
    if (!g) return null;
    const b = g.scene.getScene("BootScene");
    return { status: b?.sys?.settings?.status, active: b?.sys?.isActive?.(), keys: g.scene.getScenes(true).map(s => s.scene.key) };
  }).catch(() => null);
  if (st && (st.active || (st.status >= 1 && st.status <= 5))) {
    await page.locator("canvas").screenshot({ path: `C:/Users/DELL/AppData/Local/Temp/opencode/audit-shots/00b-BootScene.png` });
    caught++;
  }
  await page.waitForTimeout(40);
}
console.log("caught:", caught);
await browser.close();
