import { chromium } from "@playwright/test";

// Captures the Town Hall interior (normal and LIGHT world states) and reports
// how the frame reads: mean luminance, how much of the frame is lit, and a
// coarse ASCII map of the picture.
//
// Usage: node scripts/serve-dist.mjs 4175 game &  (or vite dev on 4173)
//        node scripts/capture-town-hall.mjs [url] [outDir]

const URL = process.env.TOWN_HALL_URL ?? "http://127.0.0.1:4173/";
const OUT_DIR = process.env.TOWN_HALL_OUT ?? "test-results";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (error) => console.log("PAGEERROR:", error.message));

await page.goto(URL);
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 30_000 });
await page.waitForTimeout(2500);

async function startTownHall() {
  await page.evaluate(() => {
    const game = window.__phaserGame;
    if (game.scene.isActive("TitleScene")) {
      game.scene.stop("TitleScene");
    }
    game.scene.getScene("VillageScene").scene.start("TownHallScene");
  });
  await page.waitForFunction(() => window.__phaserGame?.scene.isActive("TownHallScene"), undefined, { timeout: 15_000 });
  await page.waitForTimeout(1200);
}

async function placePlayer(x, y) {
  await page.evaluate(({ x: px, y: py }) => {
    const scene = window.__phaserGame.scene.getScene("TownHallScene");
    scene.player.body.reset(px, py);
    scene.player.setPosition(px, py);
    scene.player.body.setVelocity(0, 0);
  }, { x, y });
  await page.waitForTimeout(400);
}

// The Town Hall binds L to the light shift, which is the same path the game
// uses in play.
async function toggleLightShift() {
  await page.keyboard.press("l");
  await page.waitForTimeout(400);
}

async function capture(name) {
  const buffer = await page.locator("canvas").screenshot({ path: `${OUT_DIR}/${name}.png` });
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

    const columns = 100;
    const rows = 45;
    const cellWidth = image.width / columns;
    const cellHeight = image.height / rows;
    const ramp = " .:-=+*#%@";

    const rowsOut = [];
    let sum = 0;
    let lit = 0;
    const total = pixels.length / 4;

    for (let row = 0; row < rows; row += 1) {
      let line = "";
      for (let column = 0; column < columns; column += 1) {
        let cellSum = 0;
        let cellCount = 0;
        for (let y = Math.floor(row * cellHeight); y < Math.floor((row + 1) * cellHeight); y += 1) {
          for (let x = Math.floor(column * cellWidth); x < Math.floor((column + 1) * cellWidth); x += 1) {
            const index = (y * image.width + x) * 4;
            cellSum += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
            cellCount += 1;
          }
        }
        const value = cellSum / cellCount;
        line += ramp[Math.min(ramp.length - 1, Math.floor((value / 255) * ramp.length))];
      }
      rowsOut.push(line);
    }

    for (let i = 0; i < pixels.length; i += 4) {
      const luminance = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      sum += luminance;
      if (luminance > 12) lit += 1;
    }

    return {
      mean: sum / total,
      nonBlackPct: (lit / total) * 100,
      ascii: rowsOut.join("\n")
    };
  }, buffer.toString("base64"));

  console.log(`\n=== ${name}.png ===`);
  console.log(`mean=${stats.mean.toFixed(2)} nonBlack=${stats.nonBlackPct.toFixed(1)}%`);
  console.log(stats.ascii);
}

await startTownHall();
await placePlayer(480, 445);
await capture("town-hall-normal");

await toggleLightShift();
await capture("town-hall-light");

// The clue positions put the player high in the room, so check how the hall
// reads when standing at the old map on the rear wall.
await placePlayer(275, 130);
await capture("town-hall-at-map");

await browser.close();
