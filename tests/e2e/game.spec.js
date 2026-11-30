import { expect, test } from "@playwright/test";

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

async function startTunnelsFromCheat(page) {
  const panel = page.getByLabel("Developer cheat panel");
  // The canvas is created before the first scene finishes create(). Wait for
  // both the active scene and its cheat panel before sending F2, otherwise the
  // shortcut can arrive before the scene installs its keyboard handler.
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.player && scene.interactionSystem
  ) && Boolean(document.querySelector('[aria-label="Developer cheat panel"]')));
  await page.keyboard.press("F2");
  await expect(panel).toBeVisible();
  const input = panel.locator("input");
  await input.fill("GOTO TUNNELS");
  await input.press("Enter");

  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "UndergroundTunnelsScene"
      && scene.player
      && scene.interactionSystem
  ), undefined, { timeout: 15_000 });
  await page.waitForTimeout(200);
}

async function resetTunnelPlayer(page, x, y) {
  await page.evaluate(({ x: playerX, y: playerY }) => {
    const scene = window.__phaserGame.scene.getScene("UndergroundTunnelsScene");
    scene.player.body.reset(playerX, playerY);
    scene.player.setPosition(playerX, playerY);
    scene.player.body.setVelocity(0, 0);
  }, { x, y });
}

async function startResearchFromCheat(page) {
  const panel = page.getByLabel("Developer cheat panel");
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.player && scene.interactionSystem
  ) && Boolean(document.querySelector('[aria-label="Developer cheat panel"]')));
  await page.keyboard.press("F2");
  await expect(panel).toBeVisible();
  const input = panel.locator("input");
  await input.fill("GOTO RESEARCH");
  await input.press("Enter");
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene"
      && scene.player
      && scene.interactionSystem
  ), undefined, { timeout: 15_000 });
  await page.waitForTimeout(200);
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

// Phaser only reports a key press when a frame is rendered while the key is
// held down. A quick press can slip between two frames in the headless
// browser, so the light key is held long enough for a frame to pass.
async function pressLightKey(page) {
  await page.keyboard.down("l");
  await page.waitForTimeout(200);
  await page.keyboard.up("l");
}

async function setDeveloperWorldState(page, state) {
  await page.keyboard.press("F2");
  const panel = page.getByLabel("Developer cheat panel");
  await expect(panel).toBeVisible();
  const input = panel.locator("input");
  await input.fill(state);
  await input.press("Enter");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe(state);
  await page.keyboard.press("F2");
}

// The game boots into the title screen layered over the live village. Tests
// that need to look at the village itself close the title screen first.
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

test("loads the game canvas without uncaught JavaScript errors", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate((element) => element.width > 0 && element.height > 0)).toBe(true);

  await expectNoBrowserErrors(errors);
});

test("shared adventurer animates and captures the first visual pass", async ({ page }, testInfo) => {
  // The walk to the adventurer, the capture and the developer command add up
  // to more than the default 30s budget on a slow renderer.
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene" && scene.player
  ));
  await dismissTitleScreen(page);

  const village = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    return {
      texture: scene.player.texture?.key,
      bodyRadius: scene.player.body.radius,
      bodyWidth: scene.player.body.width,
      bodyHeight: scene.player.body.height,
      position: { x: scene.player.x, y: scene.player.y },
      houseTexture: scene.buildings.length > 0 && scene.townHall.art?.texture.key,
      lighthouseTexture: scene.lighthouse.art?.texture.key,
      townHallCollision: {
        width: scene.buildings.find((building) => building.width === 450)?.body.width,
        height: scene.buildings.find((building) => building.width === 450)?.body.height
      }
    };
  });
  expect(village.texture).toBe("player-adventurer");
  // The adventurer frame renders at 0.9 scale, so the deliberate 16px raw
  // radius becomes a 28.8px world collider that clears the scene doorways.
  expect(village.bodyRadius).toBe(16);
  expect(village.bodyWidth).toBeCloseTo(28.8);
  expect(village.bodyHeight).toBeCloseTo(28.8);
  expect(village.houseTexture).toBe("building-townhall");
  expect(village.lighthouseTexture).toBe("lighthouse-exterior");
  expect(village.townHallCollision).toEqual({ width: 450, height: 300 });
  await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    const camera = scene.cameras.main;
    camera.stopFollow();
    camera.setZoom(1.15);
    camera.centerOn(420, 420);
  });
  await page.screenshot({ path: testInfo.outputPath("visuals/village.png") });
  await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    scene.cameras.main.centerOn(2050, 300);
  });
  await page.screenshot({ path: testInfo.outputPath("visuals/village-lighthouse.png") });
  await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    scene.cameras.main.setZoom(1.15);
    scene.cameras.main.startFollow(scene.player, true, 0.08, 0.08);
  });

  await page.keyboard.down("ArrowUp");
  await expect.poll(() => page.evaluate(() => {
    const player = window.__phaserGame.scene.getScene("VillageScene").player;
    return player.anims?.currentAnim?.key;
  })).toBe("player-walk-up");
  await page.keyboard.up("ArrowUp");

  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("TownHallScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "TownHallScene" && scene.player
  ));
  const townHallTextures = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("TownHallScene");
    return scene.children.list
      .filter((child) => child.texture?.key?.startsWith("prop-"))
      .map((child) => child.texture.key);
  });
  expect(townHallTextures).toContain("prop-shelf");
  expect(townHallTextures).toContain("prop-worktable");
  expect(townHallTextures).toContain("prop-cabinet");
  await page.screenshot({ path: testInfo.outputPath("visuals/town-hall.png") });

  const scenes = [
    ["GOTO FOREST", "ForestScene", "forest"],
    ["GOTO TUNNELS", "UndergroundTunnelsScene", "tunnels"],
    ["GOTO RESEARCH", "ResearchStationScene", "research-station"],
    ["GOTO LIGHTHOUSE", "LighthouseScene", "lighthouse"],
    ["GOTO OBSERVATORY", "ObservatoryScene", "observatory"]
  ];

  for (const [command, sceneKey, screenshotName] of scenes) {
    if (sceneKey === "ObservatoryScene") {
      await page.keyboard.press("F2");
      const setupPanel = page.getByLabel("Developer cheat panel");
      await expect(setupPanel).toBeVisible();
      await setupPanel.locator("input").fill("SOLVEALL");
      await setupPanel.locator("input").press("Enter");
      await page.keyboard.press("F2");
    }
    await page.keyboard.press("F2");
    const panel = page.getByLabel("Developer cheat panel");
    await expect(panel).toBeVisible();
    await panel.locator("input").fill(command);
    await panel.locator("input").press("Enter");
    await page.waitForFunction((key) => window.__phaserGame?.scene.getScenes(true).some((scene) =>
      scene.sys.settings.key === key && scene.player
    ), sceneKey, { timeout: 15_000 });
    await page.waitForTimeout(250);
    if (sceneKey === "ForestScene") {
      const forestState = await page.evaluate(() => {
        const scene = window.__phaserGame.scene.getScene("ForestScene");
        const player = scene.player;
        const before = { x: player.x, y: player.y, bodyWidth: player.body.width };
        const treeCount = scene.forestTreeVisuals.length;
        scene.applyWorldState();
        const normalTint = scene.forestTreeVisuals[0]?.tintTopLeft;
        return { before, treeCount, normalTint };
      });
      expect(forestState.treeCount).toBeGreaterThan(20);
      await setDeveloperWorldState(page, "LIGHT");
      const lightTint = await page.evaluate(() =>
        window.__phaserGame.scene.getScene("ForestScene").forestTreeVisuals[0]?.tintTopLeft
      );
      expect(lightTint).not.toBe(forestState.normalTint);
      const afterLight = await page.evaluate(() => {
        const scene = window.__phaserGame.scene.getScene("ForestScene");
        return { x: scene.player.x, y: scene.player.y, bodyWidth: scene.player.body.width };
      });
      expect(afterLight).toEqual(forestState.before);
      await setDeveloperWorldState(page, "NORMAL");
    }
    await page.screenshot({ path: testInfo.outputPath(`visuals/${screenshotName}.png`) });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: testInfo.outputPath("visuals/observatory-narrow.png") });
  await expectNoBrowserErrors(errors);
});

test("GOTO TUNNELS starts the tunnel scene and keeps the game responsive", async ({ page }) => {
  const errors = captureBrowserErrors(page);

  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).length > 0);

  await page.keyboard.press("F2");
  const panel = page.getByLabel("Developer cheat panel");
  await expect(panel).toBeVisible();
  const input = panel.locator("input");
  await input.fill("GOTO TUNNELS");
  await input.press("Enter");

  await page.waitForFunction(() => {
    const game = window.__phaserGame;
    const tunnel = game?.scene.getScenes(true).find((scene) =>
      scene.sys.settings.key === "UndergroundTunnelsScene"
    );
    return Boolean(tunnel?.player && tunnel?.interactionSystem);
  }, undefined, { timeout: 15_000 });

  const frameBefore = await page.evaluate(() => window.__phaserGame.loop.frame);
  await expect.poll(() => page.evaluate(() => window.__phaserGame.loop.frame), {
    timeout: 3_000
  }).toBeGreaterThan(frameBefore + 10);

  await expectNoBrowserErrors(errors);
});

test("deeper chamber stays gated until the sealed doorway is solved and remains open after reload", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await startTunnelsFromCheat(page);

  const initialGate = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("UndergroundTunnelsScene");
    return {
      solved: scene.sealedDoorPuzzleSolved,
      colliderEnabled: scene.sealedDoorway.body.enable
    };
  });
  expect(initialGate).toEqual({ solved: false, colliderEnabled: true });

  await resetTunnelPlayer(page, 3270, 1100);
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(750);
  await page.keyboard.up("ArrowRight");
  const blockedX = await page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").player.x
  );
  expect(blockedX).toBeLessThan(3305);

  await page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").solveSealedDoorPuzzle()
  );
  expect(await page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").sealedDoorway.body.enable
  )).toBe(false);
  await resetTunnelPlayer(page, 4085, 1100);
  await page.keyboard.down("ArrowRight");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").player.x
  ), { timeout: 4_000 }).toBeGreaterThan(4140);
  await page.keyboard.up("ArrowRight");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await startTunnelsFromCheat(page);
  const persistedGate = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("UndergroundTunnelsScene");
    return {
      saved: localStorage.getItem("sealedDoorPuzzleSolved"),
      solved: scene.sealedDoorPuzzleSolved,
      colliderEnabled: scene.sealedDoorway.body.enable
    };
  });
  expect(persistedGate).toEqual({ saved: "true", solved: true, colliderEnabled: false });

  await expectNoBrowserErrors(errors);
});

test("deeper tunnel interactions reveal clues, save the Research Station record, and provide a safe return", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = captureBrowserErrors(page);
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await startTunnelsFromCheat(page);
  await page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").solveSealedDoorPuzzle()
  );

  await resetTunnelPlayer(page, 4380, 1080);
  await page.keyboard.down("e");
  await page.waitForTimeout(100);
  await page.keyboard.up("e");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").deepResonanceLastState
  )).toBe("NORMAL");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").objectiveText.text
  )).toContain("cold in NORMAL");

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").deepInscription.visible
  )).toBe(true);
  await page.keyboard.down("e");
  await page.waitForTimeout(100);
  await page.keyboard.up("e");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").deepResonanceLastState
  )).toBe("LIGHT");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").objectiveText.text
  )).toContain("Three pale bands answer the beam");

  await resetTunnelPlayer(page, 4630, 1420);
  await page.keyboard.press("E");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("deepTunnelResearchRecordFound")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("UndergroundTunnelsScene").interactionText.text
  )).toContain("Research Station");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await startTunnelsFromCheat(page);
  const persistedRecord = await page.evaluate(() => ({
    found: localStorage.getItem("deepTunnelResearchRecordFound"),
    state: localStorage.getItem("lighthouseWorldState"),
    sceneFlag: window.__phaserGame.scene.getScene("UndergroundTunnelsScene").deepTunnelResearchRecordFound,
    recordReadable: window.__phaserGame.scene.getScene("UndergroundTunnelsScene").deepResearchRecordText.visible
  }));
  expect(persistedRecord).toEqual({
    found: "true",
    state: "LIGHT",
    sceneFlag: true,
    recordReadable: true
  });

  await resetTunnelPlayer(page, 4220, 1480);
  await page.keyboard.press("E");
  await expect.poll(() => page.evaluate(() => ({
    x: window.__phaserGame.scene.getScene("UndergroundTunnelsScene").player.x,
    y: window.__phaserGame.scene.getScene("UndergroundTunnelsScene").player.y
  })), { timeout: 10_000 }).toEqual({ x: 3200, y: 1100 });

  await expectNoBrowserErrors(errors);
});

test("Research Station access is gated by the deeper-tunnel record and returns safely", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = captureBrowserErrors(page);
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));

  await page.evaluate(() =>
    window.__phaserGame.scene.getScene("VillageScene").scene.start("ResearchStationScene")
  );
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  expect(await page.evaluate(() => localStorage.getItem("deepTunnelResearchRecordFound")))
    .toBeNull();
  expect(await page.evaluate(() => window.__phaserGame.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene"
  ))).toBe(false);

  await startTunnelsFromCheat(page);
  await page.evaluate(() => {
    const tunnel = window.__phaserGame.scene.getScene("UndergroundTunnelsScene");
    tunnel.solveSealedDoorPuzzle();
    tunnel.inspectDeepResearchRecord();
  });
  await resetActivePlayer(page, 4790, 1100);
  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene"
      && scene.player
      && scene.interactionSystem
  ));
  const stationSpawn = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return { x: station.player.x, y: station.player.y };
  });
  expect(stationSpawn).toEqual({ x: 620, y: 900 });

  await resetActivePlayer(page, 500, 900);
  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "UndergroundTunnelsScene"
  ));
  const tunnelReturnSpawn = await page.evaluate(() => {
    const tunnel = window.__phaserGame.scene.getScene("UndergroundTunnelsScene");
    return { x: tunnel.player.x, y: tunnel.player.y };
  });
  expect(tunnelReturnSpawn).toEqual({ x: 4620, y: 1200 });
  await expectNoBrowserErrors(errors);
});

test("Research Station calibration enforces the logged NORMAL/LIGHT sequence and persists", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await startResearchFromCheat(page);

  await resetActivePlayer(page, 650, 820);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchFindingText.text
  )).toContain("Ground the coil in NORMAL");

  await resetActivePlayer(page, 1080, 1100);
  await interactWithE(page);
  const rejected = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      sequence: station.researchCalibrationSequence,
      solved: station.researchCalibrationSolved,
      status: station.researchPuzzleSequenceText.text
    };
  });
  expect(rejected.sequence).toEqual([]);
  expect(rejected.solved).toBe(false);
  expect(rejected.status).toContain("reset without damage");

  await resetActivePlayer(page, 820, 1100);
  await interactWithE(page);
  expect(await page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchCalibrationSequence
  )).toEqual(["GROUND"]);

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").calibrationLightClue.visible
  )).toBe(true);
  await resetActivePlayer(page, 1080, 1100);
  await interactWithE(page);
  expect(await page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchCalibrationSequence
  )).toEqual(["GROUND", "PRISM"]);

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("NORMAL");
  await resetActivePlayer(page, 1340, 1100);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("researchStationCalibrationSolved")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchPuzzleSequenceText.text
  )).toContain("CALIBRATION COMPLETE");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await startResearchFromCheat(page);
  const savedCalibration = await page.evaluate(() => ({
    solved: window.__phaserGame.scene.getScene("ResearchStationScene").researchCalibrationSolved,
    saved: localStorage.getItem("researchStationCalibrationSolved"),
    worldState: localStorage.getItem("lighthouseWorldState")
  }));
  expect(savedCalibration).toEqual({
    solved: true,
    saved: "true",
    worldState: "NORMAL"
  });
  await expectNoBrowserErrors(errors);
});

test("Research Station archive and abandoned receiver connect the forest, lighthouse, and core", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await startResearchFromCheat(page);

  await resetActivePlayer(page, 2280, 1645);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchFindingText.text
  )).toContain("receiver is quiet");

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchFindingText.text
  )).toContain("same crescent, eye, and tower pattern");

  await resetActivePlayer(page, 2430, 840);
  await interactWithE(page);
  const archive = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      read: station.researchArchiveRead,
      finding: station.researchFindingText.text
    };
  });
  expect(archive.read).toBe(true);
  expect(archive.finding).toContain("forest gate");
  expect(archive.finding).toContain("recovered core");
  await expectNoBrowserErrors(errors);
});

test("Research Station recovery experiment requires calibration, follows its three-room NORMAL/LIGHT protocol, and persists", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await startResearchFromCheat(page);

  await resetActivePlayer(page, 1210, 900);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchExperimentStatusText.text
  )).toContain("Calibration required");
  expect(await page.evaluate(() => localStorage.getItem("researchStationExperimentSolved"))).toBeNull();

  await page.evaluate(() => localStorage.setItem("researchStationCalibrationSolved", "true"));
  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await startResearchFromCheat(page);

  // The office archive is a decoy in NORMAL: it preserves the narrative record but does not advance.
  await resetActivePlayer(page, 2430, 840);
  await interactWithE(page);
  let experiment = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      stage: station.researchExperimentStage,
      officeEvidence: station.researchExperimentEvidence.office,
      archiveRead: station.researchArchiveRead,
      status: station.researchExperimentStatusText.text
    };
  });
  expect(experiment.stage).toBe(0);
  expect(experiment.officeEvidence).toBe(false);
  expect(experiment.archiveRead).toBe(true);
  expect(experiment.status).toContain("Trace reset safely");

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState"))).toBe("LIGHT");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchExperimentStage
  )).toBe(1);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchFindingText.text
  )).toContain("The returning glow reveals the office trace");

  // A laboratory action in LIGHT is rejected; office evidence remains collected.
  await resetActivePlayer(page, 1210, 900);
  await interactWithE(page);
  experiment = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      stage: station.researchExperimentStage,
      officeEvidence: station.researchExperimentEvidence.office,
      progress: station.researchExperimentProgressText.text
    };
  });
  expect(experiment.stage).toBe(0);
  expect(experiment.officeEvidence).toBe(true);
  expect(experiment.progress).toContain("OFFICE TRACE [x]");

  // Repeat the office reading in LIGHT, then take the laboratory baseline in NORMAL.
  await resetActivePlayer(page, 2430, 840);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").researchExperimentStage
  )).toBe(1);
  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState"))).toBe("NORMAL");
  await resetActivePlayer(page, 1210, 900);
  await interactWithE(page);
  experiment = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      stage: station.researchExperimentStage,
      officeEvidence: station.researchExperimentEvidence.office,
      labEvidence: station.researchExperimentEvidence.laboratory,
      progress: station.researchExperimentProgressText.text
    };
  });
  expect(experiment.stage).toBe(2);
  expect(experiment.officeEvidence).toBe(true);
  expect(experiment.labEvidence).toBe(true);
  expect(experiment.progress).toContain("LAB BASELINE [x]");

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState"))).toBe("LIGHT");
  await resetActivePlayer(page, 2280, 1730);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("researchStationExperimentSolved")))
    .toBe("true");
  const completion = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      solved: station.researchExperimentSolved,
      progress: station.researchExperimentProgressText.text,
      objective: station.objectiveText.text,
      finding: station.researchFindingText.text
    };
  });
  expect(completion.solved).toBe(true);
  expect(completion.progress).toContain("EQUIPMENT ECHO [x]");
  expect(completion.objective).toContain("Observatory");
  expect(completion.finding).toContain("did not create the signal");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await startResearchFromCheat(page);
  const savedExperiment = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    return {
      solved: station.researchExperimentSolved,
      saved: localStorage.getItem("researchStationExperimentSolved"),
      objective: station.objectiveText.text,
      progress: station.researchExperimentProgressText.text
    };
  });
  expect(savedExperiment.solved).toBe(true);
  expect(savedExperiment.saved).toBe("true");
  expect(savedExperiment.objective).toContain("Observatory");
  expect(savedExperiment.progress).toContain("OFFICE TRACE [x]");
  await expectNoBrowserErrors(errors);
});

test("Observatory direct entry is blocked until the Research Station experiment is solved", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("deepTunnelResearchRecordFound", "true");
    localStorage.removeItem("researchStationExperimentSolved");
  });
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));

  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("ObservatoryScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene" && scene.player && scene.interactionSystem
  ));
  expect(await page.evaluate(() => ({
    experimentSolved: localStorage.getItem("researchStationExperimentSolved"),
    observatoryActive: window.__phaserGame.scene.getScenes(true).some((scene) =>
      scene.sys.settings.key === "ObservatoryScene"
    )
  }))).toEqual({ experimentSolved: null, observatoryActive: false });
  await expectNoBrowserErrors(errors);
});

test("Observatory route, discoveries, NORMAL/LIGHT observations, persistence, and safe return work", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("deepTunnelResearchRecordFound", "true");
    localStorage.setItem("researchStationExperimentSolved", "true");
    if (sessionStorage.getItem("observatory-test-setup") !== "done") {
      localStorage.setItem("lighthouseWorldState", "NORMAL");
      sessionStorage.setItem("observatory-test-setup", "done");
    }
  });
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("ResearchStationScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene" && scene.player && scene.interactionSystem
  ));

  // Reach the Observatory relay by walking across the station's main laboratory.
  await page.keyboard.down("ArrowRight");
  await page.waitForFunction(() => {
    const scene = window.__phaserGame.scene.getScene("ResearchStationScene");
    return Math.hypot(
      scene.player.x - scene.observatoryRelay.x,
      scene.player.y - scene.observatoryRelay.y
    ) <= 95;
  }, undefined, { timeout: 8_000 });
  await page.keyboard.up("ArrowRight");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ResearchStationScene").interactionText.text
  )).toContain("Follow the signal to the Observatory");
  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ObservatoryScene" && scene.player && scene.interactionSystem
  ));

  let observatory = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      spawn: { x: scene.player.x, y: scene.player.y },
      log: scene.astronomicalLog.active,
      chart: scene.starChartTarget.active,
      telescope: scene.telescopeTarget.active,
      connectedGallery: scene.starChartTable.active,
      solidCount: scene.solidObjects.length
    };
  });
  expect(observatory.spawn).toEqual({ x: 400, y: 750 });
  expect(observatory).toMatchObject({ log: true, chart: true, telescope: true, connectedGallery: true });
  expect(observatory.solidCount).toBeGreaterThanOrEqual(14);

  // Walk from the entrance to the log and on through the opening into the chart gallery.
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowDown");
  await page.waitForTimeout(650);
  await page.keyboard.up("ArrowRight");
  await page.keyboard.up("ArrowDown");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").interactionText.text
  )).toContain("Read the Astronomical Log");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryAstronomicalLogRead")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").discoveryText.text
  )).toContain("second pulse from the same bearing");

  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(5_100);
  await page.keyboard.up("ArrowRight");
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(500);
  await page.keyboard.up("ArrowUp");
  await page.keyboard.down("ArrowRight");
  await page.waitForFunction(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return Math.hypot(
      scene.player.x - scene.starChartTarget.x,
      scene.player.y - scene.starChartTarget.y
    ) <= 145;
  }, undefined, { timeout: 8_000 });
  await page.keyboard.up("ArrowRight");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").interactionText.text
  )).toContain("Compare the Star Chart");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryStarChartRead")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").discoveryText.text
  )).toContain("three harmonics in the recovered core");

  // The chart gallery is connected by walking space; test the instrument state responses directly.
  await resetActivePlayer(page, 1000, 530);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").interactionText.text
  )).toContain("Observe through the Telescope");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryNormalTraceFound")))
    .toBe("true");
  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await expect.poll(() => page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return scene.chartHiddenLines.every((line) => line.visible)
      && scene.lighthouseSightline.visible;
  })).toBe(true);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryLightTraceFound")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").discoveryText.text
  )).toContain("answered from beyond the visible horizon");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").objectiveText.text
  )).toContain("records align");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("ObservatoryScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ObservatoryScene" && scene.player && scene.interactionSystem
  ));
  observatory = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      flags: [
        localStorage.getItem("observatoryAstronomicalLogRead"),
        localStorage.getItem("observatoryStarChartRead"),
        localStorage.getItem("observatoryNormalTraceFound"),
        localStorage.getItem("observatoryLightTraceFound")
      ],
      objective: scene.objectiveText.text,
      state: localStorage.getItem("lighthouseWorldState")
    };
  });
  expect(observatory.flags).toEqual(["true", "true", "true", "true"]);
  expect(observatory.objective).toContain("records align");
  expect(observatory.state).toBe("LIGHT");

  // The entrance return marker is beside the safe spawn and restores the station's existing entry point.
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").interactionText.text
  )).toContain("Return to the Research Station");
  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene" && scene.player && scene.interactionSystem
  ));
  const stationSpawn = await page.evaluate(() => {
    const station = window.__phaserGame.scene.getScene("ResearchStationScene");
    const player = station.player.body;
    const clearOfSolids = station.solidObjects.every((solid) => {
      const body = solid.body;
      return player.right <= body.left || player.left >= body.right
        || player.bottom <= body.top || player.top >= body.bottom;
    });
    return { x: station.player.x, y: station.player.y, clearOfSolids };
  });
  expect(stationSpawn).toEqual({ x: 620, y: 900, clearOfSolids: true });
  await expectNoBrowserErrors(errors);
});

test("Observatory meridian puzzle requires its evidence, uses both states, resets safely, and persists its solution", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("researchStationExperimentSolved", "true");
    if (sessionStorage.getItem("observatory-mystery-test-setup") !== "done") {
      localStorage.setItem("lighthouseWorldState", "NORMAL");
      [
        "observatoryAstronomicalLogRead",
        "observatoryStarChartRead",
        "observatoryNormalTraceFound",
        "observatoryLightTraceFound",
        "observatoryMysteryPuzzleSolved"
      ].forEach((key) => localStorage.removeItem(key));
      sessionStorage.setItem("observatory-mystery-test-setup", "done");
    }
  });
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("ObservatoryScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ObservatoryScene" && scene.player && scene.interactionSystem
  ));

  await resetActivePlayer(page, 1000, 900);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").interactionText.text
  )).toContain("Align RETURN AXIS");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").mysteryPuzzleStatusText.text
  )).toContain("Evidence missing");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").discoveryText.text
  )).toContain("astronomical log, star chart, telescope reading in NORMAL, telescope reading in LIGHT");
  expect(await page.evaluate(() => localStorage.getItem("observatoryMysteryPuzzleSolved"))).toBeNull();

  // Discover the required clues through the actual E interactions, including one reading in each state.
  await resetActivePlayer(page, 500, 930);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryAstronomicalLogRead")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").discoveryText.text
  )).toContain("fixed bearing against the steady NORMAL sky");

  await resetActivePlayer(page, 1672, 750);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryStarChartRead")))
    .toBe("true");
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").discoveryText.text
  )).toContain("tower the fixed bearing");

  await resetActivePlayer(page, 1000, 530);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryNormalTraceFound")))
    .toBe("true");
  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryLightTraceFound")))
    .toBe("true");

  // A wrong marker/state returns the apparatus to its start but keeps the discovered records.
  await resetActivePlayer(page, 1000, 900);
  await interactWithE(page);
  let puzzle = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      stage: scene.observatoryMysteryPuzzleStage,
      status: scene.mysteryPuzzleStatusText.text,
      evidence: [
        localStorage.getItem("observatoryAstronomicalLogRead"),
        localStorage.getItem("observatoryStarChartRead"),
        localStorage.getItem("observatoryNormalTraceFound"),
        localStorage.getItem("observatoryLightTraceFound")
      ]
    };
  });
  expect(puzzle.stage).toBe(0);
  expect(puzzle.status).toContain("Restart at the fixed bearing in NORMAL");
  expect(puzzle.evidence).toEqual(["true", "true", "true", "true"]);

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("NORMAL");
  await resetActivePlayer(page, 820, 900);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").observatoryMysteryPuzzleStage
  )).toBe(1);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").mysteryPuzzleStatusText.text
  )).toContain("Switch to LIGHT");

  // The return-axis control is intentionally tried in NORMAL; recovery does not remove clue evidence.
  await resetActivePlayer(page, 1000, 900);
  await interactWithE(page);
  puzzle = await page.evaluate(() => ({
    stage: window.__phaserGame.scene.getScene("ObservatoryScene").observatoryMysteryPuzzleStage,
    logRead: localStorage.getItem("observatoryAstronomicalLogRead"),
    lightTrace: localStorage.getItem("observatoryLightTraceFound")
  }));
  expect(puzzle).toEqual({ stage: 0, logRead: "true", lightTrace: "true" });

  // Complete the evidence-derived alignment: fixed tower bearing in NORMAL, then return and terminal marks in LIGHT.
  await resetActivePlayer(page, 820, 900);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").observatoryMysteryPuzzleStage
  )).toBe(1);
  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await resetActivePlayer(page, 1000, 900);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").observatoryMysteryPuzzleStage
  )).toBe(2);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").mysteryPuzzleStatusText.text
  )).toContain("set the crescent terminal");
  await resetActivePlayer(page, 1180, 900);
  await interactWithE(page);

  await expect.poll(() => page.evaluate(() => localStorage.getItem("observatoryMysteryPuzzleSolved")))
    .toBe("true");
  const solved = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      solved: scene.observatoryMysteryPuzzleSolved,
      progress: scene.mysteryPuzzleProgressText.text,
      objective: scene.objectiveText.text,
      clue: scene.discoveryText.text,
      controlsActivated: scene.observatoryMysteryControls.every((control) => control.activated)
    };
  });
  expect(solved.solved).toBe(true);
  expect(solved.progress).toBe("ALIGNMENT: COMPLETE");
  expect(solved.objective).toContain("lighthouse foundation");
  expect(solved.clue).toContain("resonance core");
  expect(solved.clue).toContain("same bearing");
  expect(solved.controlsActivated).toBe(true);

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("ObservatoryScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ObservatoryScene" && scene.player && scene.interactionSystem
  ));
  const restored = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      solved: scene.observatoryMysteryPuzzleSolved,
      progress: scene.mysteryPuzzleProgressText.text,
      objective: scene.objectiveText.text,
      controlsActivated: scene.observatoryMysteryControls.every((control) => control.activated),
      puzzleRegistrations: scene.interactionSystem.interactables.filter((item) =>
        scene.observatoryMysteryControls.some((control) => control.ring === item.target)
      ).length
    };
  });
  expect(restored).toEqual({
    solved: true,
    progress: "ALIGNMENT: COMPLETE",
    objective: "Objective: Follow the source bearing to the lighthouse foundation and restore its lens crystal.",
    controlsActivated: true,
    puzzleRegistrations: 3
  });
  await expectNoBrowserErrors(errors);
});

test("lighthouse finale is gated by the Observatory bearing, uses NORMAL then LIGHT, and can be reviewed after reload", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem("researchStationExperimentSolved", "true");
    localStorage.setItem("lighthouseLightPuzzleSolved", "true");
    localStorage.setItem("brassLens", "true");
    localStorage.setItem("lighthouseWorldState", "LIGHT");
  });
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  await page.evaluate(() => window.__phaserGame.scene.getScene("VillageScene").scene.start("ObservatoryScene"));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ObservatoryScene" && scene.player && scene.interactionSystem
  ));

  await resetActivePlayer(page, 650, 750);
  const unavailableRoute = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("ObservatoryScene");
    return {
      solved: scene.observatoryMysteryPuzzleSolved,
      routeVisible: scene.sourceBearingRouteRing.visible,
      routeAvailable: scene.interactionSystem.interactables.some((item) =>
        item.target === scene.sourceBearingRoute && item.isAvailable()
      )
    };
  });
  expect(unavailableRoute).toEqual({ solved: false, routeVisible: false, routeAvailable: false });

  // Directly supplying the normal Observatory route data cannot bypass its saved prerequisite.
  await page.evaluate(() => window.__phaserGame.scene.getScene("ObservatoryScene").scene.start("LighthouseScene", {
    fromObservatory: true
  }));
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ObservatoryScene" && scene.player && scene.interactionSystem
  ));
  await page.evaluate(() => {
    localStorage.setItem("observatoryMysteryPuzzleSolved", "true");
    window.__phaserGame.scene.getScene("ObservatoryScene").refreshDeveloperProgress();
  });
  await resetActivePlayer(page, 650, 750);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("ObservatoryScene").interactionText.text
  )).toContain("Follow the source bearing");
  await interactWithE(page);
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "LighthouseScene" && scene.player && scene.interactionSystem
  ));

  await resetActivePlayer(page, 480, 260);
  await interactWithE(page);
  const rejectedState = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("LighthouseScene");
    return {
      completed: localStorage.getItem("mainStoryCompleted"),
      stage: scene.foundationAlignmentStage,
      feedback: scene.foundationFeedbackMessage
    };
  });
  expect(rejectedState.completed).toBeNull();
  expect(rejectedState.stage).toBe(0);
  expect(rejectedState.feedback).toContain("Switch to NORMAL");

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("NORMAL");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("LighthouseScene");
    return scene.foundationAlignmentStage === 1
      && scene.foundationFeedbackMessage.includes("Switch to LIGHT");
  })).toBe(true);

  await pressLightKey(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lighthouseWorldState")))
    .toBe("LIGHT");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("mainStoryCompleted")))
    .toBe("true");
  const ending = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("LighthouseScene");
    return {
      visible: scene.endingPanel.visible,
      story: scene.endingText.text,
      objective: scene.objectiveText.text,
      beamVisible: scene.endingBeam.visible && scene.endingReturnBeam.visible
    };
  });
  expect(ending.visible).toBe(true);
  expect(ending.story).toContain("buried resonance core");
  expect(ending.story).toContain("Beyond the horizon");
  expect(ending.objective).toContain("Story complete");
  expect(ending.beamVisible).toBe(true);

  // The same source register closes and reopens a review without completing the story again.
  await interactWithE(page);
  expect(await page.evaluate(() => localStorage.getItem("mainStoryCompleted"))).toBe("true");
  expect(await page.evaluate(() => window.__phaserGame.scene.getScene("LighthouseScene").endingPanel.visible))
    .toBe(false);

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene"
  ));
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("VillageScene").objectiveText.text
  )).toContain("Story complete");

  await page.keyboard.press("F2");
  const panel = page.getByLabel("Developer cheat panel");
  await expect(panel).toBeVisible();
  await panel.locator("input").fill("GOTO LIGHTHOUSE");
  await panel.locator("input").press("Enter");
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "LighthouseScene" && scene.player && scene.interactionSystem
  ));
  await resetActivePlayer(page, 480, 260);
  await expect.poll(() => page.evaluate(() =>
    window.__phaserGame.scene.getScene("LighthouseScene").interactionText.text
  )).toContain("Review the ending");
  await interactWithE(page);
  const restoredEnding = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("LighthouseScene");
    return {
      completed: localStorage.getItem("mainStoryCompleted"),
      panelVisible: scene.endingPanel.visible,
      beamVisible: scene.endingBeam.visible,
      objective: scene.objectiveText.text
    };
  });
  expect(restoredEnding).toEqual({
    completed: "true",
    panelVisible: true,
    beamVisible: true,
    objective: "Story complete: The lighthouse signal has found its answer."
  });
  await expectNoBrowserErrors(errors);
});
