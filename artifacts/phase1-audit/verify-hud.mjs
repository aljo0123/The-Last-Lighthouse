import { createRequire } from "node:module";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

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
  for (const k of flags) localStorage.setItem(k, "true");
  localStorage.setItem("lighthouseWorldState", "NORMAL");
}, ENTRY_FLAGS);
const page = await context.newPage();
await page.goto("http://127.0.0.1:4173/");
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 30_000 });
await page.waitForTimeout(2500);

async function startScene(key) {
  await page.evaluate((k) => {
    const game = window.__phaserGame;
    if (game.scene.isActive("TitleScene") && k !== "TitleScene") game.scene.stop("TitleScene");
    const active = game.scene.getScenes(true).filter((s) => s.scene.key !== k);
    const source = active.find((s) => s.scene.key !== "TitleScene") ?? active[0];
    if (source) source.scene.start(k, { devCheatBypass: true });
  }, key);
  await page.waitForFunction((k) => window.__phaserGame?.scene.isActive(k), key, { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1600);
}

// Analyse bright (text-coloured) pixels in a horizontal band of the canvas.
async function analyzeBand(y0, y1, label) {
  const buf = await page.locator("canvas").screenshot();
  return page.evaluate(
    async ({ data, y0, y1 }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const c = document.createElement("canvas");
      c.width = image.width;
      c.height = image.height;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0);
      const { data: px } = ctx.getImageData(0, 0, image.width, image.height);
      const cols = [];
      for (let x = 0; x < image.width; x += 1) {
        let hit = 0;
        for (let y = y0; y < Math.min(y1, image.height); y += 1) {
          const i = (y * image.width + x) * 4;
          const lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
          if (lum > 150) hit += 1;
        }
        cols.push(hit);
      }
      const first = cols.findIndex((v) => v > 0);
      const last = cols.length - 1 - [...cols].reverse().findIndex((v) => v > 0);
      const segments = [];
      let run = -1;
      for (let x = 0; x < cols.length; x += 1) {
        if (cols[x] > 0 && run < 0) run = x;
        if ((cols[x] === 0 || x === cols.length - 1) && run >= 0) {
          segments.push([run, x]);
          run = -1;
        }
      }
      return { width: image.width, first, last, brightSegments: segments.filter((s) => s[1] - s[0] > 4) };
    },
    { data: buf.toString("base64"), y0, y1 }
  );
}

const scenes = ["VillageScene", "TownHallScene", "ResearchStationScene", "UndergroundTunnelsScene", "ObservatoryScene", "ForestScene", "LighthouseScene"];

for (const s of scenes) {
  await startScene(s);
  const band = await analyzeBand(0, 96, "top");
  const zoom = await page.evaluate(() => window.__phaserGame.scene.getScenes(true)[0]?.cameras?.main?.zoom);
  console.log(`\n${s}  zoom=${zoom}`);
  console.log(`  top band ${band.width}px, bright text spans x=${band.first}..${band.last}`);
  console.log(`  segments (>4px): ${JSON.stringify(band.brightSegments.slice(0, 12))}`);
}

// --- Probe: does the empty interactionText leave a visible box? -------------
await startScene("VillageScene");
const boxBefore = await analyzeBand(470, 545, "prompt");
console.log(`\nVillage prompt band BEFORE: ${JSON.stringify(boxBefore)}`);

const probe = await page.evaluate(() => {
  const game = window.__phaserGame;
  const scene = game.scene.getScenes(true)[0];
  const t = scene.interactionText;
  const out = {
    text: JSON.stringify(t.text),
    visible: t.visible,
    width: Math.round(t.width),
    height: Math.round(t.height),
    styleBg: t.style.backgroundColor,
    x: t.x,
    y: t.y
  };
  return out;
});
console.log("interactionText:", JSON.stringify(probe));

async function luminanceGrid() {
  const data = (await page.locator("canvas").screenshot()).toString("base64");
  return page.evaluate(async (d) => {
    const image = new Image();
    image.src = `data:image/png;base64,${d}`;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const { data: px } = ctx.getImageData(0, 0, image.width, image.height);
    const rows = [];
    for (let y = 630; y < 720; y += 12) {
      let row = `y=${String(y).padStart(3)}: `;
      for (let x = 590; x < 700; x += 14) {
        const i = (y * image.width + x) * 4;
        const lum = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
        row += String(lum).padStart(4);
      }
      rows.push(row);
    }
    return rows;
  }, data);
}

console.log("\nbottom-centre luminance grid (x=590..690 step 14) BEFORE hiding interactionText:");
console.log((await luminanceGrid()).join("\n"));

await page.evaluate(() => {
  const scene = window.__phaserGame.scene.getScenes(true)[0];
  scene.interactionText.visible = false;
});
await page.waitForTimeout(300);
console.log("\nAFTER hiding interactionText:");
console.log((await luminanceGrid()).join("\n"));

await browser.close();
