import { expect, test } from "@playwright/test";

// Coverage for the abandoned house interior: the house can be entered from the
// village and left again, the portrait opens an inspection panel that owns the
// keyboard, and the portrait only repeats the order the Town Hall already
// taught without touching the progression flags.

const HOUSE_SCENE = "AbandonedHouseScene";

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

function panelIsOpen(page) {
  return page.evaluate((key) =>
    Boolean(window.__phaserGame.scene.getScene(key)?.inspectionPanel?.isOpen)
  , HOUSE_SCENE);
}

test("the abandoned house can be entered from the village and left again", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await dismissTitleScreen(page);

  const door = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("VillageScene");
    return {
      x: scene.abandonedHouse.door.x,
      y: scene.abandonedHouse.door.y,
      fillAlpha: scene.abandonedHouse.door.fillAlpha
    };
  });
  // The trigger sits on the doorway the house artwork draws.
  expect(door.x).toBe(414);
  expect(door.y).toBe(526);
  // The artwork draws the door, so the trigger must not paint over it.
  expect(door.fillAlpha).toBe(0);

  await resetActivePlayer(page, 414, 556);
  await expect.poll(() => sceneText(page, "VillageScene", "interactionText"))
    .toContain("abandoned house");

  await interactWithE(page);
  await waitForScene(page, HOUSE_SCENE);

  // The Old Key now waits inside the abandoned house, along with the radio.
  expect(await page.evaluate(() => localStorage.getItem("oldKey"))).toBeNull();
  const houseItems = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return {
      keyCollected: scene.keyCollected,
      hasOldKey: Boolean(scene.oldKey),
      hasRadio: Boolean(scene.radio)
    };
  }, HOUSE_SCENE);
  expect(houseItems).toEqual({ keyCollected: false, hasOldKey: true, hasRadio: true });

  await resetActivePlayer(page, 232, 360);
  await expect.poll(() => sceneText(page, HOUSE_SCENE, "interactionText"))
    .toContain("Old Key");
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("oldKey"))).toBe("true");

  await resetActivePlayer(page, 472, 486);
  await expect.poll(() => sceneText(page, HOUSE_SCENE, "interactionText"))
    .toContain("leave the house");

  await interactWithE(page);
  await waitForScene(page, "VillageScene");

  // Leaving puts the player back in front of the house.
  const spawn = await playerPosition(page, "VillageScene");
  expect(spawn.x).toBeCloseTo(414, 0);
  expect(spawn.y).toBeCloseTo(592, 0);

  // The old village pickup is gone: standing where it used to be is quiet.
  await resetActivePlayer(page, 500, 650);
  await page.waitForTimeout(250);
  expect(await sceneText(page, "VillageScene", "interactionText")).not.toContain("Old Key");
  await expectNoBrowserErrors(errors);
});

test("the portrait opens an inspection panel that owns the keyboard", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO HOUSE", HOUSE_SCENE);

  const painting = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return { x: scene.painting.x, y: scene.painting.y, texture: scene.painting.texture.key };
  }, HOUSE_SCENE);
  expect(painting.texture).toBe("ah-painting");

  await resetActivePlayer(page, painting.x, 190);
  await expect.poll(() => sceneText(page, HOUSE_SCENE, "interactionText"))
    .toContain("painting");

  await interactWithE(page);
  await expect.poll(() => panelIsOpen(page)).toBe(true);

  // The panel is really on screen and it is not an empty frame.
  const frame = await page.locator("canvas").screenshot({ path: "test-results/abandoned-house-panel.png" });
  expect(frame.byteLength).toBeGreaterThan(1000);

  // While the panel is open the player cannot walk away from it.
  const before = await playerPosition(page, HOUSE_SCENE);
  await holdKey(page, "ArrowRight", 700);
  const after = await playerPosition(page, HOUSE_SCENE);
  expect(Math.abs(after.x - before.x)).toBeLessThan(2);
  expect(Math.abs(after.y - before.y)).toBeLessThan(2);

  // No other interaction fires behind the panel.
  expect(await sceneText(page, HOUSE_SCENE, "interactionText")).toBe("");

  // Escape closes the panel instead of pulling the title menu over it.
  await page.keyboard.press("Escape");
  await expect.poll(() => panelIsOpen(page)).toBe(false);
  expect(await page.evaluate(() => window.__phaserGame.scene.isActive("TitleScene"))).toBe(false);

  // The panel can be opened again and closed with the interact key.
  await interactWithE(page);
  await expect.poll(() => panelIsOpen(page)).toBe(true);
  await interactWithE(page);
  await expect.poll(() => panelIsOpen(page)).toBe(false);
  await expectNoBrowserErrors(errors);
});

test("the inspection panel stays centred in every corner of the room", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO HOUSE", HOUSE_SCENE);

  const corners = [
    [280, 190],
    [820, 450],
    [140, 460]
  ];

  const scrolls = [];

  for (const [x, y] of corners) {
    await resetActivePlayer(page, x, y);
    await page.waitForTimeout(250);

    await page.evaluate((key) => {
      window.__phaserGame.scene.getScene(key).inspectionPanel.open();
    }, HOUSE_SCENE);
    await expect.poll(() => panelIsOpen(page)).toBe(true);

    const placement = await page.evaluate((key) => {
      const scene = window.__phaserGame.scene.getScene(key);
      const camera = scene.cameras.main;
      const frame = scene.inspectionPanel.frame;
      return {
        scrollFactorX: frame.scrollFactorX,
        scrollFactorY: frame.scrollFactorY,
        // Where the frame is actually drawn on the screen.
        screenX: frame.x - camera.scrollX * frame.scrollFactorX,
        screenY: frame.y - camera.scrollY * frame.scrollFactorY,
        scrollX: camera.scrollX,
        scrollY: camera.scrollY,
        childrenInside: scene.inspectionPanel.children.every((child) => {
          const halfWidth = (child.displayWidth ?? 0) / 2;
          const halfHeight = (child.displayHeight ?? 0) / 2;
          return child.x - halfWidth >= 0
            && child.x + halfWidth <= 960
            && child.y - halfHeight >= 0
            && child.y + halfHeight <= 540;
        })
      };
    }, HOUSE_SCENE);

    // The frame is pinned to the camera, so it is drawn in the middle of the
    // screen in every corner of the room.
    expect(placement.scrollFactorX).toBe(0);
    expect(placement.scrollFactorY).toBe(0);
    expect(placement.screenX).toBeCloseTo(480, 0);
    expect(placement.screenY).toBeCloseTo(272, 0);
    // Every part of the panel stays inside the screen.
    expect(placement.childrenInside).toBe(true);
    scrolls.push([placement.scrollX, placement.scrollY]);

    await page.keyboard.press("Escape");
    await expect.poll(() => panelIsOpen(page)).toBe(false);
  }

  // The room is a single screen, so the camera cannot drag the panel around.
  for (const [scrollX, scrollY] of scrolls) {
    expect(scrollX).toBe(0);
    expect(scrollY).toBe(0);
  }
  await expectNoBrowserErrors(errors);
});

test("the framed painting shows its title and developer credit without touching progression", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO HOUSE", HOUSE_SCENE);

  const before = await page.evaluate(() => Object.keys(localStorage).sort());

  await resetActivePlayer(page, 280, 190);
  await interactWithE(page);
  await expect.poll(() => panelIsOpen(page)).toBe(true);

  const texts = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return scene.inspectionPanel.children
      .filter((child) => child.type === "Text")
      .map((child) => child.text);
  }, HOUSE_SCENE);

  expect(texts.some((text) => text.includes("A Painting Left Behind"))).toBe(true);
  const caption = texts.find((text) => text.includes("Joyson D'Souza"));
  expect(caption).toBeTruthy();
  expect(caption).toContain("Developer of The Last Lighthouse");
  expect(caption).toContain("weathered wall");

  // The house is a place to look, not a place to unlock: no flag is written.
  const after = await page.evaluate(() => Object.keys(localStorage).sort());
  expect(after).toEqual(before);
  await expectNoBrowserErrors(errors);
});

test("the radio can be inspected and the Old Key persists across a reload", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO HOUSE", HOUSE_SCENE);

  // The radio lives on the crates in the storage nook.
  await resetActivePlayer(page, 770, 432);
  await expect.poll(() => sceneText(page, HOUSE_SCENE, "interactionText"))
    .toContain("radio");
  await interactWithE(page);
  await expect.poll(() => sceneText(page, HOUSE_SCENE, "houseNoteText"))
    .toContain("crackles to life");

  // Pick up the key, then reload the page and confirm the save sticks.
  await resetActivePlayer(page, 232, 360);
  await interactWithE(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("oldKey"))).toBe("true");

  await page.reload();
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "VillageScene" && scene.player
  ), undefined, { timeout: 15_000 });
  await startSceneFromCheat(page, "GOTO HOUSE", HOUSE_SCENE);

  const restored = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return {
      keyCollected: scene.keyCollected,
      hasOldKey: Boolean(scene.oldKey)
    };
  }, HOUSE_SCENE);
  expect(restored.keyCollected).toBe(true);
  // The pickup is not re-created once the key has been collected.
  expect(restored.hasOldKey).toBe(false);
  await expectNoBrowserErrors(errors);
});

test("the house is a room of its own and answers the world state", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToVillage(page);
  await startSceneFromCheat(page, "GOTO HOUSE", HOUSE_SCENE);

  const room = await page.evaluate((key) => {
    const scene = window.__phaserGame.scene.getScene(key);
    return {
      objective: scene.objectiveText.text,
      painting: Boolean(scene.painting),
      lantern: Boolean(scene.lanternGlow),
      note: Boolean(scene.letter),
      exitDoor: Boolean(scene.exitDoor),
      solids: scene.solidObjects.length,
      glowVisible: scene.paintingGlow.visible
    };
  }, HOUSE_SCENE);

  expect(room.objective).toContain("abandoned house");
  expect(room.painting).toBe(true);
  expect(room.lantern).toBe(true);
  expect(room.note).toBe(true);
  expect(room.exitDoor).toBe(true);
  // Walls, the partition and the furniture all block the player.
  expect(room.solids).toBeGreaterThan(6);
  expect(room.glowVisible).toBe(false);

  // In LIGHT the marks on the portrait answer.
  await runDevCommand(page, "LIGHT");
  await expect.poll(() => page.evaluate((key) =>
    window.__phaserGame.scene.getScene(key).paintingGlow.visible
  , HOUSE_SCENE)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("lighthouseWorldState"))).toBe("LIGHT");
  await expectNoBrowserErrors(errors);
});
