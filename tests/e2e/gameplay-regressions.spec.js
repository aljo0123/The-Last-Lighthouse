import { expect, test } from "@playwright/test";

// Regression coverage for the gameplay bug clearance pass. Every test here
// pins down a single fix so a later change cannot silently reopen the bug.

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

async function holdKey(page, key, duration) {
  await page.keyboard.down(key);
  await page.waitForTimeout(duration);
  await page.keyboard.up(key);
}

function playerPosition(page, sceneKey) {
  return page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return { x: scene.player.x, y: scene.player.y };
  }, sceneKey);
}

function sceneText(page, sceneKey, property) {
  return page.evaluate(({ key, name }) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return scene[name]?.text ?? "";
  }, { key: sceneKey, name: property });
}

test("the town hall door trigger sits on the drawn doorway and opens from the wall", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => localStorage.setItem("oldKey", "true"));
  await bootToVillage(page);
  await dismissTitleScreen(page);

  const door = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    return {
      x: scene.townHall.door.x,
      y: scene.townHall.door.y,
      fillAlpha: scene.townHall.door.fillAlpha,
      visible: scene.townHall.door.visible
    };
  });
  // The threshold of the doorway that the town hall artwork draws.
  expect(door.x).toBe(1250);
  expect(door.y).toBe(501);
  // The artwork draws the door, so the trigger must not paint over it.
  expect(door.fillAlpha).toBe(0);
  expect(door.visible).toBe(true);

  // The spawn point in front of the hall is too far from the drawn doorway.
  await resetActivePlayer(page, 1250, 590);
  await page.waitForTimeout(250);
  expect(await sceneText(page, "VillageScene", "interactionText")).toBe("");

  // Pressed against the wall below the doorway the prompt shows up.
  await resetActivePlayer(page, 1250, 556);
  await expect.poll(() => sceneText(page, "VillageScene", "interactionText"))
    .toContain("Town Hall");

  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "TownHallScene"
  ), undefined, { timeout: 10_000 });
  await expectNoBrowserErrors(errors);
});

test("the anchored foundation bearing survives a reload", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("researchStationExperimentSolved", "true");
    localStorage.setItem("lighthouseLightPuzzleSolved", "true");
    localStorage.setItem("brassLens", "true");
    localStorage.setItem("observatoryMysteryPuzzleSolved", "true");
    localStorage.setItem("lighthouseWorldState", "NORMAL");
  });
  await bootToVillage(page);

  const enterLighthouse = async () => {
    await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("LighthouseScene", {
      fromObservatory: true
    }));
    await waitForScene(page, "LighthouseScene");
  };

  await enterLighthouse();
  await resetActivePlayer(page, 480, 260);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("LighthouseScene").foundationAlignmentStage
  )).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem("lighthouseFoundationAnchored"))).toBe("true");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ), undefined, { timeout: 15_000 });
  await enterLighthouse();

  const restored = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("LighthouseScene");
    return {
      stage: scene.foundationAlignmentStage,
      objective: scene.objectiveText.text,
      mark: scene.foundationRegisterMark.fillColor
    };
  });
  expect(restored.stage).toBe(1);
  expect(restored.objective).toContain("Switch to LIGHT");
  expect(restored.mark).toBe(0xd6cf93);

  // A return that fades in NORMAL releases the anchor again.
  await resetActivePlayer(page, 480, 260);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("LighthouseScene").foundationAlignmentStage
  )).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("lighthouseFoundationAnchored"))).toBeNull();
  await expectNoBrowserErrors(errors);
});

test("the observatory reacts to a world state change", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => localStorage.setItem("researchStationExperimentSolved", "true"));
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO OBSERVATORY", "ObservatoryScene");

  const before = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      state: localStorage.getItem("lighthouseWorldState"),
      hiddenLines: scene.chartHiddenLines.map((line) => line.visible),
      sightline: scene.lighthouseSightline.visible
    };
  });
  expect(before.state).toBe("NORMAL");
  expect(before.hiddenLines.every((visible) => visible === false)).toBe(true);
  expect(before.sightline).toBe(false);

  await runDevCommand(page, "LIGHT");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");

  const after = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      hiddenLines: scene.chartHiddenLines.map((line) => line.visible),
      sightline: scene.lighthouseSightline.visible
    };
  });
  expect(after.hiddenLines.every((visible) => visible === true)).toBe(true);
  expect(after.sightline).toBe(true);
  await expectNoBrowserErrors(errors);
});

test("the finished story objective is shown in every scene", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("mainStoryCompleted", "true");
    localStorage.setItem("researchStationExperimentSolved", "true");
  });
  await bootToVillage(page);
  await dismissTitleScreen(page);

  expect(await sceneText(page, "VillageScene", "objectiveText")).toContain("Story complete");

  await startSceneFromCheat(page, "GOTO TUNNELS", "UndergroundTunnelsScene");
  expect(await sceneText(page, "UndergroundTunnelsScene", "objectiveText")).toContain("Story complete");

  await startSceneFromCheat(page, "GOTO RESEARCH", "ResearchStationScene");
  expect(await sceneText(page, "ResearchStationScene", "objectiveText")).toContain("Story complete");

  await startSceneFromCheat(page, "GOTO OBSERVATORY", "ObservatoryScene");
  expect(await sceneText(page, "ObservatoryScene", "objectiveText")).toContain("Story complete");
  await expectNoBrowserErrors(errors);
});

test("the lighthouse light cannot be shifted before the brass lens is restored", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("researchStationExperimentSolved", "true");
    localStorage.setItem("lighthouseLightPuzzleSolved", "true");
    localStorage.setItem("observatoryMysteryPuzzleSolved", "true");
  });
  await bootToVillage(page);
  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("LighthouseScene", {
    fromObservatory: true
  }));
  await waitForScene(page, "LighthouseScene");

  // A spot inside the room that is out of reach of every interaction.
  await resetActivePlayer(page, 200, 400);
  await page.keyboard.press("L");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => localStorage.getItem("lighthouseWorldState"))).toBe("NORMAL");
  expect(await page.evaluate(() =>
    window.__phaserGame.scene.getScene("LighthouseScene").lensBlockedMessage
  )).toContain("Brass Lens");
  expect(await sceneText(page, "LighthouseScene", "interactionText")).toContain("Brass Lens");

  // With the lens in place the light shift works again.
  await page.evaluate(() => localStorage.setItem("brassLens", "true"));
  await page.evaluate(() => window.__phaserGame.scene.getScene("LighthouseScene").scene.restart());
  await waitForScene(page, "LighthouseScene");
  await resetActivePlayer(page, 200, 400);
  await page.keyboard.press("L");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await expectNoBrowserErrors(errors);
});

test("the title overlay blocks village interactions", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);

  // The title screen is open on top of the live village.
  await resetActivePlayer(page, 414, 556);
  await page.waitForTimeout(250);
  expect(await sceneText(page, "VillageScene", "interactionText")).toBe("");
  await interactWithE(page);
  expect(await page.evaluate(() =>
    window.__phaserGame.scene.isActive("AbandonedHouseScene")
  )).toBe(false);

  await dismissTitleScreen(page);
  await expect.poll(() => sceneText(page, "VillageScene", "interactionText"))
    .toContain("abandoned house");
  await interactWithE(page);
  await waitForScene(page, "AbandonedHouseScene");
  await expectNoBrowserErrors(errors);
});

test("the forest route stays closed until the tree circle is solved", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO FOREST", "ForestScene");

  // North of the route the treeline closes the way east.
  await resetActivePlayer(page, 2600, 400);
  await holdKey(page, "ArrowRight", 3500);
  const north = await playerPosition(page, "ForestScene");
  expect(north.x).toBeLessThan(2680);

  // In the corridor the player gets past the treeline and stops at the logs.
  await resetActivePlayer(page, 2600, 1100);
  await holdKey(page, "ArrowRight", 3500);
  const corridor = await playerPosition(page, "ForestScene");
  expect(corridor.x).toBeGreaterThan(2690);
  expect(corridor.x).toBeLessThan(2740);
  await expectNoBrowserErrors(errors);
});

test("the echo gate cannot be walked around", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO FOREST", "ForestScene");

  // The gap below the gate is closed by the gatehouse wall.
  await resetActivePlayer(page, 3300, 1300);
  await holdKey(page, "ArrowRight", 3500);
  const below = await playerPosition(page, "ForestScene");
  expect(below.x).toBeLessThan(3390);

  // The gate itself is still reachable from the west and opens the tunnels.
  await page.evaluate(() => {
    localStorage.setItem("forestEchoGateSolved", "true");
    const scene = window.__phaserGame.scene.getScene("ForestScene");
    scene.echoGateSolved = true;
    scene.echoGateBlock.body.enable = false;
    scene.echoGateBlock.setVisible(false);
  });
  await resetActivePlayer(page, 3300, 1100);
  await expect.poll(() => sceneText(page, "ForestScene", "interactionText"))
    .toContain("Echo Gate stands open");
  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "UndergroundTunnelsScene"
  ), undefined, { timeout: 10_000 });
  await expectNoBrowserErrors(errors);
});
