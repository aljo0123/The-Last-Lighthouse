import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const URL = process.env.AUDIT_URL ?? "http://127.0.0.1:4173/";
const OUT = process.env.AUDIT_OUT ?? "C:/Users/DELL/AppData/Local/Temp/opencode/audit-shots";

mkdirSync(OUT, { recursive: true });

// Progression flags required to ENTER the gated scenes (Observatory,
// LighthouseUpper). Mirrors the game's own UNLOCK / SOLVEALL developer
// commands so every scene renders its full contents. mainStoryCompleted is
// deliberately left off to avoid story-end side effects.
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

await page.goto(URL);
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 30_000 });
await page.waitForTimeout(2500);

async function setWorldState(state) {
  await page.keyboard.press("F2");
  await page.waitForTimeout(200);
  await page.keyboard.type(state, { delay: 10 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
}

async function startScene(key) {
  await page.evaluate((k) => {
    const game = window.__phaserGame;
    const target = game.scene.getScene(k);
    if (!target) return;
    if (game.scene.isActive("TitleScene") && k !== "TitleScene") {
      game.scene.stop("TitleScene");
    }
    const active = game.scene.getScenes(true).filter((s) => s.scene.key !== k);
    const source = active.find((s) => s.scene.key !== "TitleScene") ?? active[0];
    if (source) source.scene.start(k, { devCheatBypass: true });
    else {
      target.scene.stop();
      target.scene.start(k, { devCheatBypass: true });
    }
  }, key);
  await page
    .waitForFunction((k) => window.__phaserGame?.scene.isActive(k), key, { timeout: 15_000 })
    .catch(() => errors.push(`TIMEOUT: ${key} did not become active`));
  await page.waitForTimeout(1700);
}

async function movePlayer(x, y) {
  await page.evaluate(
    ({ x: px, y: py }) => {
      const game = window.__phaserGame;
      const scene = game.scene.getScenes(true).find((s) => s.player);
      if (!scene?.player) return;
      scene.player.body.reset(px, py);
      scene.player.setPosition(px, py);
      scene.player.body.setVelocity(0, 0);
    },
    { x, y }
  );
  await page.waitForTimeout(600);
}

async function sceneInfo() {
  return page.evaluate(() => {
    const game = window.__phaserGame;
    const scene = game.scene.getScenes(true).find((s) => s.scene.key !== "TitleScene") ?? game.scene.getScenes(true)[0];
    if (!scene) return null;
    const b = scene.physics?.world?.bounds;
    let textures = 0;
    let rects = 0;
    let texts = 0;
    let noDepth = 0;
    const keys = new Set();
    for (const obj of scene.children?.list ?? []) {
      if (obj.type === "Text" || obj.type === "BitmapText") texts += 1;
      else if (obj.type === "Rectangle" || obj.type === "Graphics") rects += 1;
      else if (obj.texture?.key) {
        textures += 1;
        keys.add(obj.texture.key);
        if (obj.depth === undefined || obj.depth === 0) noDepth += 1;
      }
    }
    return {
      key: scene.scene.key,
      player: scene.player ? { x: Math.round(scene.player.x), y: Math.round(scene.player.y) } : null,
      bounds: b ? { width: Math.round(b.width), height: Math.round(b.height) } : null,
      children: scene.children?.list?.length ?? -1,
      textures,
      rects,
      texts,
      unsortedTextures: noDepth,
      textureKeys: [...keys],
      worldState: scene.worldStateText?.text ?? null
    };
  });
}

async function capture(name) {
  const buffer = await page.locator("canvas").screenshot({ path: `${OUT}/${name}.png` });
  const stats = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, image.width, image.height);
    const total = pixels.length / 4;
    let sum = 0;
    let lit = 0;
    const colors = new Set();
    let edgeSum = 0;
    let edgeCount = 0;
    let bandFlat = 0;
    let bandCount = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const l = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      sum += l;
      if (l > 12) lit += 1;
      const px = (i / 4) % image.width;
      const py = Math.floor(i / 4 / image.width);
      if (px % 16 === 0 && py % 16 === 0) colors.add(`${pixels[i] >> 4},${pixels[i + 1] >> 4},${pixels[i + 2] >> 4}`);
      if (px > 0 && py > 0) {
        const left = (py * image.width + px - 1) * 4;
        edgeSum += Math.abs(pixels[i] - pixels[left]) + Math.abs(pixels[i + 1] - pixels[left + 1]);
        edgeCount += 1;
      }
      if (py > 100 && py < image.height - 40) {
        bandFlat += 1;
        if (l <= 6) bandCount += 1;
      }
    }
    return {
      mean: sum / total,
      nonBlackPct: (lit / total) * 100,
      quantizedColors: colors.size,
      avgEdge: edgeSum / edgeCount,
      nearBlackInField: (bandCount / bandFlat) * 100
    };
  }, buffer.toString("base64"));
  console.log(
    `${name.padEnd(38)} mean=${stats.mean.toFixed(1).padStart(6)} nonBlack=${stats.nonBlackPct.toFixed(1).padStart(5)}% colors=${String(stats.quantizedColors).padStart(4)} edge=${stats.avgEdge.toFixed(2).padStart(5)} nearBlack=${stats.nearBlackInField.toFixed(1)}%`
  );
  return stats;
}

// ---- 1. Title overlay, captured exactly as it boots -------------------------
console.log("boot:", await page.evaluate(() => window.__phaserGame.scene.getScenes(true).map((s) => s.scene.key)));
await capture("00-TitleScene-boot");
console.log("titleInfo:", JSON.stringify(await sceneInfo()));

// ---- 2. Gameplay scenes ----------------------------------------------------
const scenes = [
  "VillageScene",
  "TownHallScene",
  "AbandonedHouseScene",
  "LighthouseScene",
  "ForestScene",
  "UndergroundTunnelsScene",
  "ResearchStationScene",
  "ObservatoryScene",
  "LighthouseUpperScene"
];

const report = {};
for (const key of scenes) {
  await startScene(key);
  const info = await sceneInfo();
  report[key] = info;
  console.log(`\n### ${key} ${JSON.stringify(info)}`);

  const ok = info && info.key === key;
  if (!ok) {
    console.log(`  !! scene did not land on ${key}`);
    continue;
  }

  await setWorldState("NORMAL");
  await page.waitForTimeout(300);
  await capture(`${key}-normal`);

  await setWorldState("LIGHT");
  await page.waitForTimeout(450);
  await capture(`${key}-light`);

  await setWorldState("NORMAL");

  if (info.bounds && info.bounds.width > 1400 && info.player) {
    const x = Math.min(info.bounds.width - 80, info.player.x + 900);
    await movePlayer(x, info.player.y);
    await capture(`${key}-east`);
    const y = Math.min(info.bounds.height - 60, info.player.y + 700);
    if (y - info.player.y > 200) {
      await movePlayer(x, y);
      await capture(`${key}-southeast`);
    }
  }
}

// ---- 3. Opening cutscene last (it takes over the stage) --------------------
await startScene("OpeningCutsceneScene");
console.log(`\n### OpeningCutsceneScene ${JSON.stringify(await sceneInfo())}`);
await page.waitForTimeout(800);
await capture("99-OpeningCutsceneScene");

console.log("\n=== ERRORS ===");
console.log(errors.length ? errors.join("\n") : "none");

await browser.close();
