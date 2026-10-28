import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));

await page.goto("http://127.0.0.1:4173/");
await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((s) => s.player), undefined, { timeout: 20000 });

const sample = (label) => page.evaluate(async (labelName) => {
  const game = window.__phaserGame;
  const start = performance.now();
  const frames0 = game.loop.frame;
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const frames1 = game.loop.frame;
  return {
    label: labelName,
    fps: Math.round((frames1 - frames0) / ((performance.now() - start) / 1000)),
    elapsed: Math.round(performance.now() - start),
    activeScenes: game.scene.getScenes(true).map((s) => s.sys.settings.key),
    textures: game.textures.getTextureKeys().length
  };
}, label);

console.log(await sample("with title menu"));
await page.evaluate(() => window.__phaserGame.scene.stop("TitleScene"));
console.log(await sample("without title menu"));

const t0 = Date.now();
const ret = await page.evaluate(() => {
  const p = window.__phaserGame.scene.getScene("VillageScene").scene.start("TownHallScene");
  return typeof p;
});
console.log("evaluate returning typeof took", Date.now() - t0, "ms ->", ret);

await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((s) => s.sys.settings.key === "TownHallScene" && s.player), undefined, { timeout: 15000 });
console.log(await sample("townhall"));

await browser.close();
