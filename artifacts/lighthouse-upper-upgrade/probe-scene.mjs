import { createRequire } from "node:module";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const URL = process.env.AUDIT_URL ?? "http://127.0.0.1:4175/game/?dev=1";

const ENTRY_FLAGS = [
  "oldKey", "brassLens", "lighthouseLightPuzzleSolved", "lighthouseUpperClueFound",
  "forestTreePuzzleSolved", "forestEchoGateSolved", "sealedDoorPuzzleSolved",
  "deepTunnelResearchRecordFound", "tunnelLogFound", "tunnelSymbolsFound",
  "researchStationCalibrationSolved", "researchStationExperimentSolved",
  "observatoryAstronomicalLogRead", "observatoryStarChartRead",
  "observatoryNormalTraceFound", "observatoryLightTraceFound",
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
page.on("requestfailed", (r) => errors.push(`REQFAIL: ${r.url()} ${r.failure()?.errorText}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`CONSOLE: ${m.text()}`); });

await page.goto(URL, { timeout: 60_000 });
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 90_000 });
await page.waitForTimeout(4000);

await page.evaluate(() => {
  const game = window.__phaserGame;
  game.scene.stop("TitleScene");
  const source = game.scene.getScenes(true)[0];
  if (source) source.scene.start("LighthouseUpperScene", { devCheatBypass: true });
});
await page.waitForFunction(() => window.__phaserGame?.scene.isActive("LighthouseUpperScene"), undefined, { timeout: 15_000 });
await page.waitForTimeout(2000);

const report = await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScene("LighthouseUpperScene");
  const keys = [
    "tile-lighthouse-upper-floor", "tile-lighthouse-upper-wall",
    "lu-lantern-core", "lu-storm-pane", "lu-keeper-journal", "lu-barometer",
    "lu-chart-drawer", "lu-rain-barrel", "lu-signal-flags", "lu-sea-spray",
    "lu-rope-coil", "lu-lamp-glow", "lu-moon-veil"
  ];
  const textures = keys.map((k) => [k, scene.textures.exists(k)]);
  const kids = scene.children.list.map((c) => ({
    type: c.type, texture: c.texture?.key ?? null, depth: c.depth,
    x: Math.round(c.x), y: Math.round(c.y), alpha: c.alpha, visible: c.visible
  }));
  return { textures, kids, floorArt: scene.floorArt ? "set" : "missing" };
});
console.log(JSON.stringify(report, null, 2));
console.log("=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");
await browser.close();
