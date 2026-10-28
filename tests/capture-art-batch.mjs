import { chromium } from "@playwright/test";

const OUT_DIR = process.env.OUT_DIR;
const BASE_URL = "http://127.0.0.1:4173";

async function setWorldState(page, state) {
  await page.keyboard.press("F2");
  const panel = page.getByLabel("Developer cheat panel");
  await panel.waitFor({ state: "visible" });
  await panel.locator("input").fill(state);
  await panel.locator("input").press("Enter");
  await page.waitForTimeout(400);
  await page.keyboard.press("F2");
  await panel.waitFor({ state: "hidden" });
  await page.waitForTimeout(200);
}

async function waitForScene(page, key) {
  await page.waitForFunction((sceneKey) =>
    window.__phaserGame?.scene.getScenes(true).some((scene) =>
      scene.sys.settings.key === sceneKey && scene.player
    ), key, { timeout: 15000 });
  await page.waitForTimeout(250);
}

async function gotoScene(page, command, sceneKey) {
  await page.keyboard.press("F2");
  const panel = page.getByLabel("Developer cheat panel");
  await panel.waitFor({ state: "visible" });
  await panel.locator("input").fill(command);
  await panel.locator("input").press("Enter");
  await panel.waitFor({ state: "hidden" });
  await waitForScene(page, sceneKey);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => {
  localStorage.clear();
  localStorage.setItem("lighthouseWorldState", "NORMAL");
  localStorage.setItem("oldKey", "false");
  localStorage.setItem("brassLens", "true");
  localStorage.setItem("lighthouseUpperClueFound", "true");
});
await page.goto(BASE_URL);
await waitForScene(page, "VillageScene");

const capture = async (name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${OUT_DIR}/${name}.png` });
  console.log(`captured ${name}`);
};

// Village: overview and forest sign. The Old Key and radio now live inside the
// abandoned house, captured further below.
await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("VillageScene");
  scene.cameras.main.stopFollow();
  scene.cameras.main.centerOn(455, 1150);
});
await capture("village-sign-normal");
await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("VillageScene");
  scene.cameras.main.centerOn(900, 850);
});
await capture("village-normal");
await setWorldState(page, "LIGHT");
await capture("village-light");
await setWorldState(page, "NORMAL");

// Abandoned house: the room, the key on the table, and the radio in the nook.
await gotoScene(page, "GOTO HOUSE", "AbandonedHouseScene");
await capture("house-normal");
await setWorldState(page, "LIGHT");
await capture("house-light");
await setWorldState(page, "NORMAL");

await gotoScene(page, "GOTO FOREST", "ForestScene");
await capture("forest-normal");
await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("ForestScene");
  scene.cameras.main.stopFollow();
  scene.cameras.main.centerOn(520, 600);
});
await capture("forest-ferns-a");
await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("ForestScene");
  scene.cameras.main.centerOn(2350, 1350);
});
await capture("forest-ferns-b");
await setWorldState(page, "LIGHT");
await capture("forest-light");
await setWorldState(page, "NORMAL");

await gotoScene(page, "GOTO LIGHTHOUSE", "LighthouseScene");
await capture("lighthouse-normal");
await setWorldState(page, "LIGHT");
await capture("lighthouse-light");

await browser.close();
console.log("done");
