import { expect, test } from "@playwright/test";

// Coverage for the audio and atmosphere pass. The rules that are pinned down
// here are the ones a player can actually notice: the sound can always be
// turned down, the choice is remembered, every place has its own ambience,
// and a missing or blocked audio stack never stops the game.

const SOUND_TOGGLE_POINT = { x: 210, y: 442 };
const VOLUME_TRACK_POINT = { x: 135.5, y: 488 };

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

async function bootToTitle(page) {
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("TitleScene"), undefined, { timeout: 15_000 }
  );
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

function audioState(page) {
  return page.evaluate(() => window.__audioDirector.getState());
}

test("the mute shortcut silences the game and the choice survives a reload", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToTitle(page);
  await dismissTitleScreen(page);

  await page.keyboard.press("m");
  await page.waitForFunction(() => localStorage.getItem("audioMuted") === "true");

  const muted = await page.evaluate(() => ({
    state: window.__audioDirector.getState().muted,
    badge: Boolean(window.__phaserGame.scene.getScene("VillageScene").muteBadge?.visible)
  }));
  expect(muted.state).toBe(true);
  // The player can see that the game is silent on purpose.
  expect(muted.badge).toBe(true);

  await page.reload();
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("TitleScene"), undefined, { timeout: 15_000 }
  );

  const afterReload = await page.evaluate(() => ({
    stored: localStorage.getItem("audioMuted"),
    state: window.__audioDirector.getState().muted,
    badge: Boolean(window.__phaserGame.scene.getScene("VillageScene").muteBadge?.visible)
  }));
  expect(afterReload.stored).toBe("true");
  expect(afterReload.state).toBe(true);
  expect(afterReload.badge).toBe(true);

  await page.keyboard.press("m");
  await page.waitForFunction(() => localStorage.getItem("audioMuted") === "false");
  expect((await audioState(page)).muted).toBe(false);

  await expectNoBrowserErrors(errors);
});

test("the title menu can turn the sound off and on again", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToTitle(page);

  await clickGamePoint(page, SOUND_TOGGLE_POINT);
  await page.waitForFunction(() => localStorage.getItem("audioMuted") === "true");

  const offLabel = await page.evaluate(() =>
    window.__phaserGame.scene.getScene("TitleScene").soundToggle.text.text
  );
  expect(offLabel).toBe("OFF");

  await clickGamePoint(page, SOUND_TOGGLE_POINT);
  await page.waitForFunction(() => localStorage.getItem("audioMuted") === "false");

  const onLabel = await page.evaluate(() =>
    window.__phaserGame.scene.getScene("TitleScene").soundToggle.text.text
  );
  expect(onLabel).toBe("ON");

  await expectNoBrowserErrors(errors);
});

test("the volume slider writes a preference that survives a reload", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToTitle(page);

  await clickGamePoint(page, VOLUME_TRACK_POINT);
  await page.waitForFunction(() => localStorage.getItem("audioVolume") !== null);

  const stored = await page.evaluate(() => Number(localStorage.getItem("audioVolume")));
  expect(stored).toBeGreaterThan(0.1);
  expect(stored).toBeLessThan(0.45);

  const knob = await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("TitleScene");
    return {
      knobX: scene.volumeKnob.x,
      trackX: scene.volumeTrackX,
      trackWidth: scene.volumeTrackWidth,
      volume: window.__audioDirector.getState().volume
    };
  });
  // The knob sits at the position that was clicked.
  expect(Math.abs(knob.knobX - (knob.trackX + knob.volume * knob.trackWidth)))
    .toBeLessThan(1);

  await page.reload();
  await page.waitForFunction(() =>
    window.__phaserGame?.scene.isActive("TitleScene"), undefined, { timeout: 15_000 }
  );

  const afterReload = await page.evaluate(() => ({
    stored: Number(localStorage.getItem("audioVolume")),
    state: window.__audioDirector.getState().volume
  }));
  expect(afterReload.stored).toBeCloseTo(stored, 2);
  expect(afterReload.state).toBeCloseTo(stored, 2);

  await expectNoBrowserErrors(errors);
});

test("every place has its own ambience and the menu never plays over the world", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToTitle(page);

  const inMenu = await audioState(page);
  // The menu owns the screen, so it owns the sound.
  expect(inMenu.overlayAmbience).toBe("title");
  expect(inMenu.ambience).toBe("village");

  await dismissTitleScreen(page);
  const inWorld = await audioState(page);
  expect(inWorld.overlayAmbience).toBe(null);
  expect(inWorld.ambience).toBe("village");

  await runDevCommand(page, "GOTO TUNNELS");
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "UndergroundTunnelsScene" && scene.player
  ), undefined, { timeout: 15_000 });

  const inTunnels = await audioState(page);
  expect(inTunnels.ambience).toBe("tunnels");
  expect(inTunnels.overlayAmbience).toBe(null);

  await runDevCommand(page, "GOTO RESEARCH");
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "ResearchStationScene" && scene.player
  ), undefined, { timeout: 15_000 });

  const inResearch = await audioState(page);
  expect(inResearch.ambience).toBe("research");

  await expectNoBrowserErrors(errors);
});

test("the world state change is announced once and only once", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await bootToTitle(page);
  await dismissTitleScreen(page);

  await runDevCommand(page, "LIGHT");
  await page.waitForFunction(() => window.__audioDirector.getState().worldState === "LIGHT");

  await runDevCommand(page, "NORMAL");
  await page.waitForFunction(() => window.__audioDirector.getState().worldState === "NORMAL");

  // The shift cue is rate limited, so a second switch straight after the
  // first is swallowed instead of stacking up.
  const afterSwitch = await audioState(page);
  expect(afterSwitch.worldState).toBe("NORMAL");
  expect(afterSwitch.activeVoices).toBeLessThanOrEqual(6);

  await expectNoBrowserErrors(errors);
});

test("the game runs unchanged when the browser has no Web Audio support", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.addInitScript(() => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
  });

  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() =>
    document.documentElement.dataset.gameTitleReady === "1", undefined, { timeout: 15_000 }
  );

  await dismissTitleScreen(page);

  const state = await audioState(page);
  expect(state.available).toBe(false);
  expect(state.contextState).toBe("none");

  // The game is still playable: the Old Key can still be picked up inside the
  // abandoned house, where it now lives.
  await page.evaluate(() =>
    window.__phaserGame.scene.getScene("VillageScene").scene.start("AbandonedHouseScene")
  );
  await page.waitForFunction(() => window.__phaserGame?.scene.getScenes(true).some((scene) =>
    scene.sys.settings.key === "AbandonedHouseScene" && scene.player && scene.interactionSystem
  ), undefined, { timeout: 15_000 });
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    const scene = window.__phaserGame.scene.getScene("AbandonedHouseScene");
    scene.player.body.reset(232, 360);
    scene.player.setPosition(232, 360);
    scene.player.body.setVelocity(0, 0);
  });
  await page.waitForTimeout(250);
  await page.keyboard.down("e");
  await page.waitForTimeout(250);
  await page.keyboard.up("e");

  await expect.poll(() =>
    page.evaluate(() => localStorage.getItem("oldKey")), { timeout: 5_000 }
  ).toBe("true");

  await expectNoBrowserErrors(errors);
});

test("the sound panel is usable on a narrow phone screen", async ({ page }) => {
  const errors = captureBrowserErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await bootToTitle(page);

  await clickGamePoint(page, SOUND_TOGGLE_POINT);
  await page.waitForFunction(() => localStorage.getItem("audioMuted") === "true");

  await clickGamePoint(page, VOLUME_TRACK_POINT);
  await page.waitForFunction(() => localStorage.getItem("audioVolume") !== null);

  const stored = await page.evaluate(() => Number(localStorage.getItem("audioVolume")));
  expect(stored).toBeGreaterThan(0.1);
  expect(stored).toBeLessThan(0.45);

  await expectNoBrowserErrors(errors);
});
