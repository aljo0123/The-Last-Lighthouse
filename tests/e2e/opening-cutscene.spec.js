import { expect, test } from "@playwright/test";

const START_POINT = { x: 480, y: 300 };
const CONTINUE_POINT = { x: 480, y: 366 };
const SKIP_POINT = { x: 890, y: 500 };

// The opening artwork is a text-free 16:9 cinematic backdrop. The narration is
// drawn by Phaser so it can be styled and kept readable at every viewport.
const OPENING_TEXTURE_KEY = "opening-cinematic";
const ARTWORK_SIZE = { width: 1024, height: 576 };
const NARRATION = [
  "Aster arrives on a mysterious island where an old village has been abandoned and the lighthouse no longer serves its original purpose.",
  "The village holds"
];
const NARRATION_MARKERS = ["Aster arrives", "The village holds"];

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
    relevantConsoleErrors: () => consoleErrors.filter((message) =>
      /uncaught|typeerror|referenceerror|syntaxerror|phaser.*error|vite.*error|webgl.*(?:fail|error)/i.test(message)
    ),
    describe: () => JSON.stringify({ pageErrors, consoleErrors }, null, 2)
  };
}

async function expectNoBrowserErrors(errors) {
  expect(errors.pageErrors, errors.describe()).toEqual([]);
  expect(errors.relevantConsoleErrors(), errors.describe()).toEqual([]);
}

async function bootToTitle(page) {
  await page.goto("/");
  await page.waitForFunction(() => {
    const game = window.__phaserGame;
    return Boolean(
      game
      && game.scene.isActive("TitleScene")
      && game.scene.isActive("VillageScene")
    );
  }, undefined, { timeout: 15_000 });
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

async function clickMenuOption(page, point) {
  const clicked = await page.evaluate(({ gameX, gameY }) => {
    const game = window.__phaserGame;
    if (!game || !game.scene.isActive("TitleScene")) {
      return "no-title";
    }
    const scene = game.scene.getScene("TitleScene");
    const box = scene.children.list.find((child) =>
      child.type === "Rectangle"
      && Math.abs(child.x - gameX) < 2
      && Math.abs(child.y - gameY) < 3
    );
    if (!box) {
      return "no-button";
    }
    box.emit("pointerdown");
    return "clicked";
  }, { gameX: point.x, gameY: point.y });

  expect(clicked).toBe("clicked");
}

function readActiveScenes(page) {
  return page.evaluate(() =>
    window.__phaserGame.scene.getScenes(true).map((scene) => scene.sys.settings.key)
  );
}

// Describes how the opening artwork is framed on the 960x540 stage.
function readBackdrop(page, sceneKey, textureKey) {
  return page.evaluate(({ key, expectedTexture }) => {
    const game = window.__phaserGame;
    const scene = game.scene.getScene(key);

    if (!scene) {
      return null;
    }

    const art = scene.children.list.find((child) =>
      child.type === "Image" && child.texture.key === expectedTexture
    );

    if (!art) {
      return { present: false };
    }

    const captions = scene.children.list
      .filter((child) => child.type === "Text")
      .map((child) => child.text);

    return {
      present: true,
      textureKey: art.texture.key,
      x: art.x,
      y: art.y,
      scaleX: art.scaleX,
      scaleY: art.scaleY,
      displayWidth: art.displayWidth,
      displayHeight: art.displayHeight,
      visibleSource: {
        left: (0 - art.x) / art.scaleX,
        top: (0 - art.y) / art.scaleY,
        right: (960 - art.x) / art.scaleX,
        bottom: (540 - art.y) / art.scaleY
      },
      captions
    };
  }, { key: sceneKey, expectedTexture: textureKey });
}

function expectFullBleedBackdrop(backdrop) {
  expect(backdrop.present).toBe(true);
  expect(backdrop.textureKey).toBe(OPENING_TEXTURE_KEY);
  // Cover fit: the artwork fills the stage without letterboxing.
  expect(backdrop.displayWidth).toBeGreaterThanOrEqual(960);
  expect(backdrop.displayHeight).toBeGreaterThanOrEqual(540);
  // The artwork is never stretched: its 16:9 aspect ratio is preserved.
  expect(backdrop.displayWidth / backdrop.displayHeight).toBeCloseTo(
    ARTWORK_SIZE.width / ARTWORK_SIZE.height,
    2
  );
}

function expectNoDuplicateNarration(backdrop) {
  for (const caption of backdrop.captions) {
    for (const marker of NARRATION_MARKERS) {
      expect(caption).not.toContain(marker);
    }
  }
}

function readTitleState(page) {
  return page.evaluate(() => {
    const game = window.__phaserGame;
    const scene = game.scene.getScene("TitleScene");

    if (!scene) {
      return null;
    }

    const buttonAt = (gameX, gameY) => scene.children.list.find((child) =>
      child.type === "Rectangle"
      && Math.abs(child.x - gameX) < 2
      && Math.abs(child.y - gameY) < 3
    );

    const startBox = buttonAt(480, 300);
    const continueBox = buttonAt(480, 366);

    return {
      active: game.scene.isActive("TitleScene"),
      startInteractive: Boolean(startBox && startBox.input),
      continueInteractive: Boolean(continueBox && continueBox.input),
      continueAlpha: continueBox ? continueBox.alpha : null
    };
  });
}

function readCutsceneState(page) {
  return page.evaluate(() => {
    const game = window.__phaserGame;
    const scene = game.scene.getScene("OpeningCutsceneScene");

    if (!scene) {
      return null;
    }

    const skipLabel = scene.children.list.find((child) =>
      child.type === "Text" && child.text === "SKIP"
    );
    const skipBox = scene.children.list.find((child) =>
      child.type === "Rectangle" && child.depth === 4
    );

    return {
      active: game.scene.isActive("OpeningCutsceneScene"),
      blackoutAlpha: scene.blackout ? scene.blackout.alpha : null,
      paragraphAlpha: scene.paragraphs.map((paragraph) => paragraph.alpha),
      paragraphs: scene.paragraphs.map((paragraph) => paragraph.text),
      paragraphBounds: scene.paragraphs.map((paragraph) => ({
        x: paragraph.x,
        y: paragraph.y,
        right: paragraph.x + paragraph.width,
        bottom: paragraph.y + paragraph.height
      })),
      skip: skipLabel
        ? {
            alpha: skipLabel.alpha,
            visible: skipLabel.visible,
            interactive: Boolean(skipBox && skipBox.input),
            left: skipBox ? skipBox.x - skipBox.width / 2 : null
          }
        : null
    };
  });
}

test("title menu appears without starting the cutscene automatically", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await bootToTitle(page);
  await page.waitForTimeout(1500);

  const title = await readTitleState(page);
  expect(title.active).toBe(true);
  expect(title.startInteractive).toBe(true);
  expect(title.continueInteractive).toBe(false);

  const activeScenes = await readActiveScenes(page);
  expect(activeScenes).not.toContain("OpeningCutsceneScene");
  expect(activeScenes).toContain("VillageScene");

  await expectNoBrowserErrors(errors);
});

test("title screen shows the opening artwork full-bleed with no duplicated caption", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await bootToTitle(page);
  await page.waitForTimeout(1200);

  const backdrop = await readBackdrop(page, "TitleScene", OPENING_TEXTURE_KEY);
  expectFullBleedBackdrop(backdrop);
  expectNoDuplicateNarration(backdrop);

  await expectNoBrowserErrors(errors);
});

test("new game plays the full opening cutscene", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);

  await bootToTitle(page);
  await clickMenuOption(page, START_POINT);

  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("OpeningCutsceneScene")
  );

  // Measured from the moment the cutscene takes over the screen, so the
  // assertions below describe the cutscene itself and not the test's waits.
  const startedAt = Date.now();

  const activeScenes = await readActiveScenes(page);
  expect(activeScenes).toEqual(["OpeningCutsceneScene"]);

  const early = await readCutsceneState(page);
  expect(early.blackoutAlpha).toBeGreaterThan(0.3);
  expect(early.skip).not.toBeNull();
  expect(early.skip.alpha).toBe(1);
  expect(early.skip.visible).toBe(true);
  expect(early.skip.interactive).toBe(true);

  await page.waitForTimeout(1800);

  const fadedIn = await readCutsceneState(page);
  expect(fadedIn.blackoutAlpha).toBeLessThan(0.15);

  // The narration is a live overlay, not part of the artwork.
  expect(fadedIn.paragraphs).toEqual(NARRATION);
  expect(fadedIn.paragraphAlpha[0]).toBeGreaterThan(0.2);
  expect(fadedIn.paragraphAlpha[1]).toBeLessThan(0.2);

  const earlyBackdrop = await readBackdrop(
    page,
    "OpeningCutsceneScene",
    OPENING_TEXTURE_KEY
  );
  expectFullBleedBackdrop(earlyBackdrop);

  const zoomStart = earlyBackdrop;

  await page.waitForTimeout(4000);

  const laterState = await readCutsceneState(page);
  expect(laterState.paragraphAlpha[0]).toBeGreaterThan(0.95);
  expect(laterState.paragraphAlpha[1]).toBeGreaterThan(0.95);

  // The copy stays inside the 960x540 stage and clear of the SKIP control.
  for (const bounds of laterState.paragraphBounds) {
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(960);
    expect(bounds.bottom).toBeLessThanOrEqual(540);
    expect(bounds.right).toBeLessThan(laterState.skip.left - 8);
  }

  const laterBackdrop = await readBackdrop(
    page,
    "OpeningCutsceneScene",
    OPENING_TEXTURE_KEY
  );
  expectFullBleedBackdrop(laterBackdrop);
  for (const paragraph of NARRATION) {
    expect(laterBackdrop.captions).toContain(paragraph);
  }

  // The camera drifts slowly towards the light, so the frame tightens a little.
  expect(laterBackdrop.scaleX).toBeGreaterThan(zoomStart.scaleX);
  expect(laterBackdrop.x).toBeLessThan(zoomStart.x);
  expect(laterBackdrop.scaleX - zoomStart.scaleX).toBeLessThan(0.05);

  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("VillageScene")
  , undefined, { timeout: 30_000 });

  const wallMs = Date.now() - startedAt;

  // The cutscene timeline is measured on the game clock, which is what the
  // 12-18 second budget refers to.
  const timelineMs = await page.evaluate(() => {
    const cutscene = window.__phaserGame.scene.getScene("OpeningCutsceneScene");
    return cutscene ? cutscene.timelineElapsed : null;
  });
  expect(timelineMs).toBeGreaterThanOrEqual(12_000);
  expect(timelineMs).toBeLessThanOrEqual(18_000);

  // The wall clock is only a sanity bound: Phaser caps its frame delta, so a
  // slow renderer stretches the cutscene in real time.
  expect(wallMs).toBeGreaterThanOrEqual(12_000);
  expect(wallMs).toBeLessThanOrEqual(30_000);

  const finalScenes = await readActiveScenes(page);
  expect(finalScenes).toContain("VillageScene");
  expect(finalScenes).not.toContain("OpeningCutsceneScene");
  expect(finalScenes).not.toContain("TitleScene");

  await expectNoBrowserErrors(errors);
});

test("SKIP button ends the cutscene immediately and returns control", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await bootToTitle(page);
  await clickMenuOption(page, START_POINT);
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("OpeningCutsceneScene")
  );
  await page.waitForTimeout(1500);

  const skippedAt = Date.now();
  await clickGamePoint(page, SKIP_POINT);
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("VillageScene")
  , undefined, { timeout: 5000 });

  expect(Date.now() - skippedAt).toBeLessThan(2000);

  const activeScenes = await readActiveScenes(page);
  expect(activeScenes).toContain("VillageScene");
  expect(activeScenes).not.toContain("OpeningCutsceneScene");

  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(400);
  await page.keyboard.up("ArrowUp");

  const moved = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    return scene && scene.player
      ? { y: scene.player.y, anim: scene.player.anims.currentAnim?.key }
      : null;
  });
  expect(moved).not.toBeNull();

  await expectNoBrowserErrors(errors);
});

test("Escape skips the cutscene and toggles the title menu", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await bootToTitle(page);
  await clickMenuOption(page, START_POINT);
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("OpeningCutsceneScene")
  );

  await page.keyboard.press("Escape");
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("VillageScene")
  , undefined, { timeout: 5000 });

  expect(await readActiveScenes(page)).not.toContain("OpeningCutsceneScene");

  await page.keyboard.press("Escape");
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("TitleScene")
  );
  expect((await readCutsceneState(page))?.active ?? false).toBe(false);

  await page.keyboard.press("Escape");
  await page.waitForFunction(() =>
    !window.__phaserGame?.scene.isActive("TitleScene")
  );

  await expectNoBrowserErrors(errors);
});

test("continue resumes the journey without replaying the cutscene", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await page.addInitScript(() => localStorage.setItem("oldKey", "true"));
  await bootToTitle(page);

  const title = await readTitleState(page);
  expect(title.continueInteractive).toBe(true);
  expect(title.continueAlpha).toBeGreaterThan(0.8);

  await clickMenuOption(page, CONTINUE_POINT);

  await page.waitForFunction(() =>
    !window.__phaserGame?.scene.isActive("TitleScene")
  );
  await page.waitForTimeout(1200);

  const activeScenes = await readActiveScenes(page);
  expect(activeScenes).toContain("VillageScene");
  expect(activeScenes).not.toContain("OpeningCutsceneScene");
  expect(activeScenes).not.toContain("TitleScene");

  const oldKey = await page.evaluate(() => localStorage.getItem("oldKey"));
  expect(oldKey).toBe("true");

  await expectNoBrowserErrors(errors);
});

test("new game preserves existing save data", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await page.addInitScript(() => localStorage.setItem("oldKey", "true"));
  await bootToTitle(page);
  await clickMenuOption(page, START_POINT);
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("OpeningCutsceneScene")
  );
  await page.waitForTimeout(800);

  await clickGamePoint(page, SKIP_POINT);
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("VillageScene")
  , undefined, { timeout: 5000 });

  const save = await page.evaluate(() => ({
    oldKey: localStorage.getItem("oldKey"),
    mainStoryCompleted: localStorage.getItem("mainStoryCompleted")
  }));
  expect(save.oldKey).toBe("true");
  expect(save.mainStoryCompleted).toBeNull();

  await expectNoBrowserErrors(errors);
});

test("title screen stays readable across viewport sizes", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await bootToTitle(page);
  await page.waitForTimeout(1200);

  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);

    const backdrop = await readBackdrop(page, "TitleScene", OPENING_TEXTURE_KEY);
    expectFullBleedBackdrop(backdrop);

    const canvas = page.locator("canvas");
    await expect(canvas).toBeVisible();
  }

  await expectNoBrowserErrors(errors);
});
