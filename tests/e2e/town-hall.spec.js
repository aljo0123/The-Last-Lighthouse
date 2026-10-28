import { expect, test } from "@playwright/test";

// Coverage for the Town Hall interior: the hall can be entered from the village
// and left again, the three clues display their historical records, the cabinet
// combination puzzle unlocks the Brass Lens, and the upgraded artwork renders
// with rich municipal oak, exposed beams, and warm atmospheric lighting.

const TOWN_HALL_SCENE = "TownHallScene";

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

async function dismissTitleScreen(page) {
  const titleActive = await page.evaluate(() =>
    Boolean(window.__phaserGame?.scene.isActive("TitleScene"))
  );

  if (!titleActive) {
    return;
  }

  await page.keyboard.press("Escape");
  await page.waitForFunction(() =>
    !window.__phaserGame?.scene.isActive("TitleScene")
  );
}

async function waitForScene(page, sceneKey) {
  await page.waitForFunction((key) => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === key && scene.player && scene.interactionSystem
  ), sceneKey, { timeout: 15_000 });
  await page.waitForTimeout(200);
}

async function bootToVillage(page) {
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene" && scene.player
  ), undefined, { timeout: 15_000 });
}

async function openCheatPanel(page) {
  await page.waitForFunction(() => Boolean(document.querySelector('[aria-label="Developer cheat panel"]')));
  const panel = page.getByLabel("Developer cheat panel");
  if (!(await panel.isVisible())) {
    await page.keyboard.press("F2");
  }
  await expect(panel).toBeVisible();
  return panel;
}

async function runDevCommand(page, command) {
  const panel = await openCheatPanel(page);
  await panel.locator("input").fill(command);
  await panel.locator("input").press("Enter");
}

async function startSceneFromCheat(page, command, sceneKey) {
  await runDevCommand(page, command);
  await waitForScene(page, sceneKey);
}

async function resetActivePlayer(page, x, y) {
  await page.evaluate(({ x: playerX, y: playerY }) => {
    const scene = window.__phaserGame.scene.getScenes(true).find((activeScene) => activeScene.player);
    scene.player.body.reset(playerX, playerY);
    scene.player.setPosition(playerX, playerY);
    scene.player.body.setVelocity(0, 0);
  }, { x, y });
}

async function interactWithE(page) {
  await page.keyboard.down("e");
  await page.waitForTimeout(250);
  await page.keyboard.up("e");
}

function sceneText(page, sceneKey, property) {
  return page.evaluate(({ key, name }) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return scene[name]?.text ?? "";
  }, { key: sceneKey, name: property });
}

test("the town hall can be entered from the village and exited safely", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  // The hall is gated on the Old Key, so grant it up front: this test is about
  // the trip through the door, not about finding the key.
  await page.addInitScript(() => localStorage.setItem("oldKey", "true"));
  await bootToVillage(page);
  await dismissTitleScreen(page);

  // Walk up to Town Hall door
  await resetActivePlayer(page, 1250, 580);
  await expect.poll(() => sceneText(page, "VillageScene", "interactionText"))
    .toContain("Town Hall");

  await interactWithE(page);
  await waitForScene(page, TOWN_HALL_SCENE);

  // Verify player is inside Town Hall
  const inside = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return {
      hasPlayer: Boolean(scene.player),
      hasExitDoor: Boolean(scene.exitDoor),
      brassLensCollected: scene.brassLensCollected
    };
  }, TOWN_HALL_SCENE);
  expect(inside.hasPlayer).toBe(true);
  expect(inside.hasExitDoor).toBe(true);

  // Leave Town Hall
  await resetActivePlayer(page, 480, 500);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "interactionText"))
    .toContain("leave the Town Hall");
  await interactWithE(page);

  await waitForScene(page, "VillageScene");
  // Spawns back in front of Town Hall
  const villagePos = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    return { x: scene.player.x, y: scene.player.y };
  });
  expect(villagePos.x).toBeCloseTo(1250, 0);
  expect(villagePos.y).toBeCloseTo(590, 0);

  await expectNoBrowserErrors(errors);
});

test("all three clues can be inspected and reveal their historic messages", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO TOWNHALL", TOWN_HALL_SCENE);

  // 1. Inspect the Old Map
  await resetActivePlayer(page, 275, 130);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "interactionText"))
    .toContain("old map");
  await interactWithE(page);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "puzzleMessage"))
    .toContain("The map marks the Moon as the first seal.");

  // 2. Inspect the Mayor's Note
  await resetActivePlayer(page, 650, 260);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "interactionText"))
    .toContain("mayor's note");
  await interactWithE(page);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "puzzleMessage"))
    .toContain("The mayor wrote that the Eye follows the Moon.");

  // 3. Inspect the Lighthouse Record
  await resetActivePlayer(page, 275, 290);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "interactionText"))
    .toContain("lighthouse record");
  await interactWithE(page);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "puzzleMessage"))
    .toContain("The record says the Lighthouse is the final seal.");

  await expectNoBrowserErrors(errors);
});

test("cabinet combination puzzle opens and awards the Brass Lens", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO TOWNHALL", TOWN_HALL_SCENE);

  // Cabinet inspection
  await resetActivePlayer(page, 690, 390);
  await expect.poll(() => sceneText(page, TOWN_HALL_SCENE, "interactionText"))
    .toContain("locked cabinet");
  await interactWithE(page);

  // Combination overlay is visible
  await expect.poll(() => page.evaluate((key) =>
    Boolean(window.__phaserGame.scene.getScene(key).puzzleOverlay.visible)
  , TOWN_HALL_SCENE)).toBe(true);

  // Input combination: 1 (MOON), 2 (EYE), 3 (LIGHTHOUSE)
  await page.keyboard.press("1");
  await page.waitForTimeout(150);
  await page.keyboard.press("2");
  await page.waitForTimeout(150);
  await page.keyboard.press("3");

  // Cabinet opens, Brass Lens is collected
  await expect.poll(() => page.evaluate(() => localStorage.getItem("brassLens"))).toBe("true");
  const cabinetState = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return {
      brassLensCollected: scene.brassLensCollected,
      puzzleOpen: scene.puzzleOpen,
      cabinetArtVisible: scene.cabinetArt?.visible,
      cabinetOpenArtVisible: scene.cabinetOpenArt?.visible
    };
  }, TOWN_HALL_SCENE);
  expect(cabinetState.brassLensCollected).toBe(true);
  expect(cabinetState.puzzleOpen).toBe(false);
  expect(cabinetState.cabinetArtVisible).toBe(false);
  expect(cabinetState.cabinetOpenArtVisible).toBe(true);

  await expectNoBrowserErrors(errors);
});

test("town hall visual artwork renders upgraded tiles, beams, and furniture", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO TOWNHALL", TOWN_HALL_SCENE);

  const artState = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    const textureKeys = scene.children.list.map((c) => c.texture?.key).filter(Boolean);
    return {
      hasFloor: textureKeys.includes("tile-townhall-floor"),
      hasWall: textureKeys.includes("tile-townhall-wall"),
      hasBeam: textureKeys.includes("th-beam"),
      hasRug: textureKeys.includes("th-rug"),
      hasReceptionDesk: textureKeys.includes("th-reception-desk"),
      hasCouncilTable: textureKeys.includes("th-council-table"),
      hasShelf: textureKeys.includes("th-shelf"),
      hasCabinet: textureKeys.includes("th-cabinet"),
      hasMap: textureKeys.includes("th-map"),
      hasMayorNote: textureKeys.includes("th-mayor-note"),
      hasRecord: textureKeys.includes("th-lighthouse-record"),
      solidsCount: scene.solidObjects.length
    };
  }, TOWN_HALL_SCENE);

  expect(artState.hasFloor).toBe(true);
  expect(artState.hasWall).toBe(true);
  expect(artState.hasBeam).toBe(true);
  expect(artState.hasRug).toBe(true);
  expect(artState.hasReceptionDesk).toBe(true);
  expect(artState.hasCouncilTable).toBe(true);
  expect(artState.hasShelf).toBe(true);
  expect(artState.hasCabinet).toBe(true);
  expect(artState.hasMap).toBe(true);
  expect(artState.hasMayorNote).toBe(true);
  expect(artState.hasRecord).toBe(true);
  expect(artState.solidsCount).toBeGreaterThanOrEqual(10);

  // Responds to LIGHT world state
  await runDevCommand(page, "LIGHT");
  const lightState = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return {
      mapGlowVisible: scene.mapGlow?.visible,
      noteGlowVisible: scene.noteGlow?.visible,
      recordGlowVisible: scene.recordGlow?.visible
    };
  }, TOWN_HALL_SCENE);

  expect(lightState.mapGlowVisible).toBe(true);
  expect(lightState.noteGlowVisible).toBe(true);
  expect(lightState.recordGlowVisible).toBe(true);

  await expectNoBrowserErrors(errors);
});

