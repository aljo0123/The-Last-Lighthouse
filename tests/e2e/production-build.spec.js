import { expect, test } from "@playwright/test";

// The production build is served from a nested path, the way a game portal
// hosts it, so the relative asset base is exercised for real.
const DIST_ORIGIN = "http://127.0.0.1:4174";
const DIST_URL = `${DIST_ORIGIN}/game/`;

const START_POINT = { x: 480, y: 300 };
const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;

function captureBrowserErrors(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  return {
    pageErrors,
    consoleErrors,
    describe: () => JSON.stringify({ pageErrors, consoleErrors }, null, 2)
  };
}

function collectNetworkFailures(page) {
  const failures = [];
  page.on("requestfailed", (request) => {
    failures.push(`FAILED ${request.url()} (${request.failure()?.errorText ?? "unknown"})`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failures.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });
  return failures;
}

async function waitForTitleReady(page) {
  await page.waitForFunction(
    () => document.documentElement.dataset.gameTitleReady === "1",
    undefined,
    { timeout: 30_000 }
  );
}

async function canvasPoint(page, { x, y }) {
  return page.evaluate(({ gameX, gameY }) => {
    const canvas = document.querySelector("canvas");
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + gameX * (rect.width / 960),
      y: rect.top + gameY * (rect.height / 540)
    };
  }, { gameX: x, gameY: y });
}

async function clickGamePoint(page, point) {
  const screenPoint = await canvasPoint(page, point);
  await page.mouse.move(screenPoint.x, screenPoint.y);
  await page.mouse.click(screenPoint.x, screenPoint.y);
}

// Luminance statistics of a rendered frame, decoded in the page so the test
// needs no image dependency.
async function readFrameStats(page, buffer) {
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, image.width, image.height);

    let sum = 0;
    let sumSquares = 0;
    let nonBlack = 0;
    const total = pixels.length / 4;

    for (let i = 0; i < pixels.length; i += 4) {
      const luminance =
        0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      sum += luminance;
      sumSquares += luminance * luminance;
      if (luminance > 12) {
        nonBlack += 1;
      }
    }

    const mean = sum / total;

    return {
      width: image.width,
      height: image.height,
      mean,
      stdDev: Math.sqrt(Math.max(sumSquares / total - mean * mean, 0)),
      nonBlackPct: (nonBlack / total) * 100
    };
  }, buffer.toString("base64"));
}

// Share of pixels that visibly changed between two frames of the same canvas.
async function readFrameDiff(page, first, second) {
  return page.evaluate(async ([firstData, secondData]) => {
    const decode = async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      return {
        width: image.width,
        height: image.height,
        pixels: context.getImageData(0, 0, image.width, image.height).data
      };
    };

    const firstFrame = await decode(firstData);
    const secondFrame = await decode(secondData);
    const width = Math.min(firstFrame.width, secondFrame.width);
    const height = Math.min(firstFrame.height, secondFrame.height);
    let changed = 0;
    let total = 0;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const firstIndex = (y * firstFrame.width + x) * 4;
        const secondIndex = (y * secondFrame.width + x) * 4;
        const delta =
          Math.abs(firstFrame.pixels[firstIndex] - secondFrame.pixels[secondIndex]) +
          Math.abs(firstFrame.pixels[firstIndex + 1] - secondFrame.pixels[secondIndex + 1]) +
          Math.abs(firstFrame.pixels[firstIndex + 2] - secondFrame.pixels[secondIndex + 2]);
        if (delta > 24) {
          changed += 1;
        }
        total += 1;
      }
    }

    return { changedPct: (changed / total) * 100, width, height };
  }, [first.toString("base64"), second.toString("base64")]);
}

test("production build boots from a nested path and loads every asset", async ({ page }) => {
  test.setTimeout(120_000);
  const failures = collectNetworkFailures(page);
  const errors = captureBrowserErrors(page);

  await page.goto(DIST_URL);
  await waitForTitleReady(page);

  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();

  const frame = await readFrameStats(page, await canvas.screenshot());
  expect(frame.width).toBeGreaterThan(0);
  expect(frame.height).toBeGreaterThan(0);
  // A real scene is rendered: the opening artwork covers the frame and is not
  // a flat colour.
  expect(frame.nonBlackPct).toBeGreaterThan(5);
  expect(frame.stdDev).toBeGreaterThan(5);

  expect(failures, failures.join("\n")).toEqual([]);
  expect(errors.pageErrors, errors.describe()).toEqual([]);
});

test("production build ships without the developer cheat panel", async ({ page }) => {
  test.setTimeout(60_000);

  await page.goto(DIST_URL);
  await waitForTitleReady(page);

  await expect(page.getByLabel("Developer cheat panel")).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.__phaserGame)).toBe("undefined");

  const bodyText = await page.evaluate(() => document.body.innerText);
  expect(bodyText).not.toContain("Developer cheat panel");
  expect(bodyText).not.toContain("UNLOCK");
  expect(bodyText).not.toContain("GOTO");
});

test("production build is playable from the title screen", async ({ page }) => {
  test.setTimeout(180_000);
  const failures = collectNetworkFailures(page);
  const errors = captureBrowserErrors(page);

  await page.goto(DIST_URL);
  await waitForTitleReady(page);

  const canvas = page.locator("canvas");
  const titleFrame = await canvas.screenshot();

  await clickGamePoint(page, START_POINT);
  await page.waitForTimeout(2500);

  // The opening cutscene takes over the screen.
  const cutsceneFrame = await canvas.screenshot();
  const cutsceneDiff = await readFrameDiff(page, titleFrame, cutsceneFrame);
  expect(cutsceneDiff.changedPct).toBeGreaterThan(5);

  // Escape skips the cutscene and hands control to the village.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2000);

  const villageFrame = await canvas.screenshot();
  const villageDiff = await readFrameDiff(page, cutsceneFrame, villageFrame);
  expect(villageDiff.changedPct).toBeGreaterThan(5);

  // Walking changes the frame, so the game keeps updating and accepting input.
  const beforeMove = await canvas.screenshot();
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(1200);
  await page.keyboard.up("ArrowRight");
  await page.waitForTimeout(200);

  const afterMove = await canvas.screenshot();
  const moveDiff = await readFrameDiff(page, beforeMove, afterMove);
  expect(moveDiff.changedPct).toBeGreaterThan(0.5);



  expect(failures, failures.join("\n")).toEqual([]);
  expect(errors.pageErrors, errors.describe()).toEqual([]);
  expect(errors.consoleErrors, errors.describe()).toEqual([]);
});

test("?dev=1 cannot enable developer tools in a production build", async ({ page }) => {
  test.setTimeout(90_000);

  await page.goto(`${DIST_URL}?dev=1`);
  await waitForTitleReady(page);

  const panel = page.getByLabel("Developer cheat panel");
  await expect(panel).toHaveCount(0);
  await page.keyboard.press("F2");
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.__phaserGame)).toBe("undefined");
  expect(await page.evaluate(() => typeof window.__audioDirector)).toBe("undefined");
});
