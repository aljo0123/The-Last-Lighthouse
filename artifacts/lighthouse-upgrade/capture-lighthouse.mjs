import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const URL = process.env.AUDIT_URL ?? "http://127.0.0.1:4175/game/?dev=1";
const OUT = process.env.AUDIT_OUT ?? "artifacts/lighthouse-upgrade";

mkdirSync(OUT, { recursive: true });

const ENTRY_FLAGS = [
  "oldKey",
  "brassLens",
  "lighthouseLightPuzzleSolved",
  "lighthouseUpperClueFound",
  "forestTreePuzzleSolved",
  "forestEchoGateSolved",
  "sealedDoorPuzzleSolved",
  "deepTunnelResearchRecordFound",
  "tunnelLogFound",
  "tunnelSymbolsFound",
  "researchStationCalibrationSolved",
  "researchStationExperimentSolved",
  "observatoryAstronomicalLogRead",
  "observatoryStarChartRead",
  "observatoryNormalTraceFound",
  "observatoryLightTraceFound",
  "observatoryMysteryPuzzleSolved"
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.addInitScript((flags) => {
  for (const key of flags) localStorage.setItem(key, "true");
  localStorage.setItem("lighthouseWorldState", "NORMAL");
  localStorage.removeItem("mainStoryCompleted");
}, ENTRY_FLAGS);

const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));

await page.goto(URL, { timeout: 60_000 });
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 90_000 });
await page.waitForTimeout(4000);

async function setWorldState(state) {
  await page.keyboard.press("F2");
  await page.waitForTimeout(200);
  await page.keyboard.type(state, { delay: 10 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
}

await page.evaluate(() => {
  const game = window.__phaserGame;
  game.scene.stop("TitleScene");
  const source = game.scene.getScenes(true)[0];
  if (source) source.scene.start("LighthouseScene", { devCheatBypass: true });
});
await page.waitForFunction(() => window.__phaserGame?.scene.isActive("LighthouseScene"), undefined, { timeout: 15_000 });
await page.waitForTimeout(1700);

const spots = [
  ["center", 480, 430],
  ["lens-mechanism", 480, 220],
  ["crystal", 290, 330],
  ["pedestal", 600, 330],
  ["sealed-door", 740, 270],
  ["exit", 480, 430]
];

for (const state of ["NORMAL", "LIGHT"]) {
  await setWorldState(state);
  await page.waitForTimeout(400);
  for (const [name, x, y] of spots) {
    if (name === "exit") continue; // same vantage as center; captured once per state below
    await page.evaluate(({ px, py }) => {
      const scene = window.__phaserGame.scene.getScene("LighthouseScene");
      scene.player.body.reset(px, py);
      scene.player.setPosition(px, py);
      scene.player.body.setVelocity(0, 0);
    }, { px: x, py: y });
    await page.waitForTimeout(700);
    await page.locator("canvas").screenshot({ path: `${OUT}/lighthouse-${state}-${name}.png` });
    console.log(`captured lighthouse-${state}-${name}`);
  }
}

console.log("=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");

await browser.close();
