import Phaser from "phaser";
import { AUDIO_STORAGE_KEYS, audioDirector } from "./audio.js";
import "./style.css";

// Developer tools are available only from Vite's development server. This
// build-time gate cannot be enabled with a URL query in a production build.
const DEV_CHEATS_ENABLED = import.meta.env.DEV;

// Keep the scene graph hook development-only as well.
const DEV_DEBUG_HOOK_ENABLED = DEV_CHEATS_ENABLED;

// Runtime asset URLs are resolved against the deployment base so the built
// bundle keeps working when it is served from a nested path (portals host the
// game inside a subdirectory rather than at the origin root).
const ASSET_BASE = import.meta.env.BASE_URL;
const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;
const VILLAGE_START = { x: 900, y: 850 };
const TOWN_HALL_ENTRANCE = { x: 1250, y: 590 };
const ABANDONED_HOUSE_ENTRANCE = { x: 414, y: 592 };
const LIGHTHOUSE_ENTRANCE = { x: 2050, y: 535 };
const VILLAGE_FOREST_ENTRANCE = { x: 380, y: 1230 };
const CABINET_COMBINATION = ["MOON", "EYE", "LIGHTHOUSE"];
const SEALED_DOOR_SEQUENCE = ["MOON", "EYE", "LIGHTHOUSE"];
const WORLD_STATES = Object.freeze({
  NORMAL: "NORMAL",
  LIGHT: "LIGHT"
});

// Opening narration, verbatim. The two entries are shown as two paragraphs
// over the cutscene artwork, which is intentionally text-free so the copy can
// be scaled and styled for the current viewport.
const OPENING_NARRATION = Object.freeze([
  "Aster arrives on a mysterious island where an old village has been abandoned and the lighthouse no longer serves its original purpose.",
  "The village holds"
]);

// The cinematic opening artwork. It is a text-free backdrop; the narration is
// rendered by the game so it stays readable at every size.
const OPENING_CUTSCENE_IMAGE = Object.freeze({
  key: "opening-cinematic",
  url: `${ASSET_BASE}assets/cutscene/opening-cinematic.jpg`
});

// Timeline of the opening cutscene, in milliseconds. The full run stays inside
// the 12-18 second budget: endAt + outroFade.
const OPENING_CUTSCENE = Object.freeze({
  fadeIn: 900,
  firstParagraphAt: 950,
  secondParagraphAt: 2250,
  textFade: 1150,
  endAt: 15200,
  outroFade: 700,
  zoom: 1.04,
  // Normalised position of the lighthouse glow inside the opening artwork.
  // The camera drifts towards it while the narration stays in frame.
  light: Object.freeze({ x: 0.82, y: 0.4 }),
  // Normalised position of the lighthouse lamp inside opening-village.svg.
  lamp: Object.freeze({ x: 0.7854, y: 0.2509 })
});

// Village world-depth sorting. World objects are ordered by the world-space Y of
// their ground-contact point so the player can pass in front of and behind them.
// The scale keeps every world depth below the shared atmosphere/UI layers (94+).
const ART_PALETTE = Object.freeze({
  skyTop: 0x7a8b4a,
  skyHorizon: 0x7fbf7a,
  sea: 0x7fbf88,
  grass: 0x6aa65a,
  grassDark: 0x4f8a3f,
  path: 0x9c8a5c,
  pathEdge: 0x7a6a45,
  wood: 0x7a5f3a,
  stone: 0x6b6f5d,
  shadow: 0x10140f,
  glowWarm: 0xf0c994,
  glowCool: 0xb6f1d4
});

const VILLAGE_DEPTH_MIN = 1;
const VILLAGE_DEPTH_PER_PIXEL = 0.05;
const VILLAGE_PLAYER_FOOT_OFFSET = 18;
// Fraction of each texture's height where its artwork meets the ground. This is
// the sorting anchor and is intentionally not always the vertical centre.
const VILLAGE_ART_GROUND = Object.freeze({
  "building-abandoned-house": 264 / 280,
  "building-townhall": 281 / 300,
  "building-radio-station": 264 / 280,
  "rs-building": 264 / 280,
  "lighthouse-exterior": 466 / 580,
  "tree-canopy-oak": 165 / 180,
  "tree-canopy-pine": 170 / 190,
  "tree-canopy-willow": 164 / 190,
  "sign-forest": 98 / 104,
  "prop-radio": 74 / 84,
  "rs-field-radio": 78 / 84,
  "rs-antenna": 172 / 180,
  "rs-crate": 45 / 48,
  "rs-paper-scatter": 36 / 40,
  "rs-notice-board": 52 / 56,
  "rs-junction-box": 50 / 52,
  "rs-cable-bundle": 28 / 32,
  "undergrowth": 63 / 76,
  "shore-rock": 61 / 84,
  "item-old-key": 30 / 36,
  // Village pixel-art set (Phase 3B) — ground-contact fractions measured from
  // the generated canvases.
  "vi-house-abandoned": 268 / 280,
  "vi-town-hall": 292 / 300,
  "vi-radio-station": 268 / 280,
  "vi-lighthouse": 466 / 580,
  "vi-tree-oak": 140 / 148,
  "vi-tree-pine": 140 / 148,
  "vi-tree-willow": 140 / 148,
  "vi-undergrowth": 34 / 38,
  "vi-shore-rock": 27 / 32,
  "vi-fence-run": 62 / 64,
  "vi-signpost": 92 / 96,
  "vi-barrel": 45 / 48,
  "vi-crate": 38 / 40,
  "vi-rope-coil": 22 / 24,
  "vi-buoy": 37 / 40,
  "vi-tidal-puddle": 22 / 28,
  "vi-moss-stone": 26 / 28,
  "vi-wheelbarrow": 37 / 40,
  "vi-notice-board": 80 / 84
});
// The threshold of the doorway drawn inside each building's artwork, in the
// artwork's own pixel space. The door trigger has to sit on the drawn doorway
// instead of on the base of the building collider, otherwise the prompt
// appears far away from the door.
const BUILDING_DOOR_ANCHORS = Object.freeze({
  "OLD TOWN HALL": { x: 225, y: 251, width: 66 },
  "RADIO STATION": { x: 208, y: 247, width: 66 },
  "ABANDONED HOUSE": { x: 204, y: 246, width: 41 }
});
const DEV_GAME_STORAGE_KEYS = [
  "lighthouseWorldState",
  "oldKey",
  "brassLens",
  "lighthouseLightPuzzleSolved",
  "lighthouseUpperClueFound",
  "lighthouseFoundationAnchored",
  "forestTreePuzzleSolved",
  "forestEchoGateSolved",
  "tunnelLogFound",
  "tunnelSymbolsFound",
  "sealedDoorPuzzleSolved",
  "deepTunnelResearchRecordFound",
  "researchStationCalibrationSolved",
  "researchStationExperimentSolved",
  "observatoryAstronomicalLogRead",
  "observatoryStarChartRead",
  "observatoryNormalTraceFound",
  "observatoryLightTraceFound",
  "observatoryMysteryPuzzleSolved",
  "mainStoryCompleted"
];
// Flags written by earlier builds that the game no longer reads. The developer
// reset still clears them so old saves do not keep dead keys around.
const DEV_LEGACY_STORAGE_KEYS = [
  "radioInspected"
];
// The audio preferences live in the same save store as the game progress, but
// they are kept apart from the progression flags: muting the game must never
// make the title screen think a journey has been started.
const DEV_AUDIO_STORAGE_KEYS = [...AUDIO_STORAGE_KEYS];
const DEV_PUZZLE_FLAGS = [
  "lighthouseLightPuzzleSolved",
  "forestTreePuzzleSolved",
  "forestEchoGateSolved",
  "sealedDoorPuzzleSolved",
  "researchStationCalibrationSolved",
  "researchStationExperimentSolved",
  "observatoryAstronomicalLogRead",
  "observatoryStarChartRead",
  "observatoryNormalTraceFound",
  "observatoryLightTraceFound",
  "observatoryMysteryPuzzleSolved",
  "mainStoryCompleted"
];
let developerCheatController = null;
let developerCheatPanelOpen = false;
// Set while the opening cutscene runs so no gameplay scene can move or interact.
let openingCutsceneActive = false;
let phaserGame = null;
let menuShortcutInstalled = false;
// Set while a puzzle panel owns the keyboard, so global shortcuts stay out of
// the way of the puzzle input.
let puzzleInputActive = false;
let audioShortcutInstalled = false;
// Dialogue/inspection blocks player movement and requires stepwise input.
let dialogueActive = false;
// Set while an inspection panel is on screen. The panel owns the keyboard, so
// the global Escape shortcut is handed to it instead of opening the menu.
let activeInspectionPanel = null;

function loadWorldState() {
  const savedState = localStorage.getItem("lighthouseWorldState");

  if (savedState === WORLD_STATES.LIGHT) {
    return WORLD_STATES.LIGHT;
  }

  if (savedState === WORLD_STATES.NORMAL) {
    return WORLD_STATES.NORMAL;
  }

  localStorage.setItem("lighthouseWorldState", WORLD_STATES.NORMAL);
  return WORLD_STATES.NORMAL;
}

const worldState = {
  current: loadWorldState()
};

// The audio engine starts in the saved world state without announcing the
// change, so loading a LIGHT save is silent.
audioDirector.setWorldState(worldState.current, false);

function toggleLightShift() {
  const nextState = worldState.current === WORLD_STATES.NORMAL
    ? WORLD_STATES.LIGHT
    : WORLD_STATES.NORMAL;

  return setWorldState(nextState);
}

function setWorldState(nextState) {
  if (nextState !== WORLD_STATES.NORMAL && nextState !== WORLD_STATES.LIGHT) {
    return worldState.current;
  }

  worldState.current = nextState;
  localStorage.setItem("lighthouseWorldState", worldState.current);
  audioDirector.setWorldState(worldState.current);
  return worldState.current;
}

function addArtSprite(scene, textureKey, x, y, width, height, depth = 0) {
  if (!scene.textures.exists(textureKey)) {
    return null;
  }

  return scene.add.image(x, y, textureKey)
    .setDisplaySize(width, height)
    .setDepth(depth);
}

const ATMOSPHERE_TEXTURE_KEY = "atmosphere-vignette";
const ATMOSPHERE_STYLES = {
  [WORLD_STATES.NORMAL]: {
    washColor: 0x2e4450,
    washAlpha: 0.1,
    vignetteAlpha: 0.4
  },
  [WORLD_STATES.LIGHT]: {
    washColor: 0xd8b379,
    washAlpha: 0.07,
    vignetteAlpha: 0.28
  }
};

function ensureAtmosphereTexture(scene) {
  if (scene.textures.exists(ATMOSPHERE_TEXTURE_KEY)) {
    return;
  }

  const width = 256;
  const height = 144;
  const edgeColor = 0x05080a;
  const edgeAlpha = (edgeDistance) => {
    const falloff = Phaser.Math.Clamp(1 - edgeDistance / 0.55, 0, 1);
    return Math.pow(falloff, 1.6);
  };
  const graphics = scene.make.graphics({ add: false });

  // Vertical bands darken the top and bottom edges of the frame.
  for (let y = 0; y < height; y += 1) {
    const edgeDistance = Math.min(y, height - 1 - y) / (height / 2);
    graphics.fillStyle(edgeColor, edgeAlpha(edgeDistance) * 0.5);
    graphics.fillRect(0, y, width, 1);
  }

  // Horizontal bands darken the sides; the corners composite both passes.
  for (let x = 0; x < width; x += 1) {
    const edgeDistance = Math.min(x, width - 1 - x) / (width / 2);
    graphics.fillStyle(edgeColor, edgeAlpha(edgeDistance) * 0.45);
    graphics.fillRect(x, 0, 1, height);
  }

  graphics.generateTexture(ATMOSPHERE_TEXTURE_KEY, width, height);
  graphics.destroy();
}

// A soft radial glow used for lamplight and for the marks on the portrait.
// It is drawn once and then reused by every scene that needs a light pool.
const GLOW_TEXTURE_KEY = "soft-glow";

function ensureGlowTexture(scene) {
  if (scene.textures.exists(GLOW_TEXTURE_KEY)) {
    return;
  }

  const size = 128;
  const graphics = scene.make.graphics({ add: false });
  const steps = 20;

  // Concentric discs drawn from the outside in build a soft falloff.
  for (let i = 0; i < steps; i += 1) {
    const t = i / steps;
    graphics.fillStyle(0xffffff, 0.09 * (1 - t) + 0.015);
    graphics.fillCircle(size / 2, size / 2, (size / 2) * (1 - t));
  }

  graphics.generateTexture(GLOW_TEXTURE_KEY, size, size);
  graphics.destroy();
}

function createAtmosphere(scene) {
  ensureAtmosphereTexture(scene);
  const normalStyle = ATMOSPHERE_STYLES[WORLD_STATES.NORMAL];

  scene.atmosphereWash = scene.add
    .rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH * 1.35,
      GAME_HEIGHT * 1.35,
      normalStyle.washColor,
      normalStyle.washAlpha
    )
    .setScrollFactor(0)
    .setDepth(94);

  scene.atmosphereVignette = scene.add
    .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, ATMOSPHERE_TEXTURE_KEY)
    .setDisplaySize(GAME_WIDTH * 1.35, GAME_HEIGHT * 1.35)
    .setScrollFactor(0)
    .setDepth(95);

  applyAtmosphere(scene);
}

// Scenes may set `atmospherePalette` to retint the shared wash and vignette
// for their room (warm interiors, cold tunnels, night sky) while keeping the
// NORMAL/LIGHT contrast the puzzles read through.
function applyAtmosphere(scene) {
  const style =
    ATMOSPHERE_STYLES[worldState.current] ||
    ATMOSPHERE_STYLES[WORLD_STATES.NORMAL];
  const palette = scene.atmospherePalette;
  const lightShifted = worldState.current === WORLD_STATES.LIGHT;

  const washColor = palette
    ? ((lightShifted ? palette.lightWashColor : palette.normalWashColor) ??
      style.washColor)
    : style.washColor;
  const washAlphaScale = palette
    ? (lightShifted
        ? palette.lightWashAlphaScale
        : palette.normalWashAlphaScale) ?? 1
    : 1;
  const vignetteAlphaScale = palette?.vignetteAlphaScale ?? 1;

  scene.atmosphereWash?.setFillStyle(
    washColor,
    style.washAlpha * washAlphaScale
  );
  scene.atmosphereVignette?.setAlpha(style.vignetteAlpha * vignetteAlphaScale);
}

// Area changes dip to black and rise again so moving between scenes never
// snaps. Only transitions started through `startSceneWithFade` fade in on
// arrival; direct scene.start calls (boot, cutscene, developer jumps) stay
// instant, and so do the test-driven starts that capture screenshots.
const SCENE_TRANSITION = { out: 150, in: 200 };
let sceneFadeInPending = false;

function getTransitionOverlay(scene) {
  if (scene.transitionOverlay?.active) {
    return scene.transitionOverlay;
  }

  scene.transitionOverlay = scene.add
    .rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
      0x000000,
      0
    )
    .setScrollFactor(0)
    .setDepth(500);

  return scene.transitionOverlay;
}

function startSceneWithFade(scene, targetKey, data) {
  // A dip is already carrying this scene out, or a previous transition was
  // interrupted and its overlay died with the old scene life.
  if (scene.sceneTransitionPending && scene.transitionOverlay?.active) {
    return;
  }

  scene.sceneTransitionPending = true;
  scene.transitionTween?.remove();

  const overlay = getTransitionOverlay(scene);
  overlay.setAlpha(0);

  scene.transitionTween = scene.tweens.add({
    targets: overlay,
    alpha: 1,
    duration: SCENE_TRANSITION.out,
    ease: "Sine.easeIn",
    onComplete: () => {
      scene.sceneTransitionPending = false;
      scene.transitionTween = null;

      // The overlay dies with the scene; if something else already moved the
      // game on, starting the target now would yank it back.
      if (!overlay.active) {
        return;
      }

      sceneFadeInPending = true;
      scene.scene.start(targetKey, data);
    }
  });
}

function fadeInSceneOnArrival(scene) {
  if (!sceneFadeInPending) {
    return;
  }

  sceneFadeInPending = false;

  const overlay = getTransitionOverlay(scene);
  overlay.setAlpha(1);

  scene.transitionTween = scene.tweens.add({
    targets: overlay,
    alpha: 0,
    duration: SCENE_TRANSITION.in,
    ease: "Sine.easeOut",
    onComplete: () => {
      scene.transitionTween = null;
      overlay.destroy();
    }
  });
}

function refreshSceneWorldState(scene) {
  if (typeof scene.applyWorldState === "function") {
    scene.applyWorldState();
  } else if (typeof scene.applyEchoWorldState === "function") {
    scene.applyEchoWorldState();
    updateWorldStateUI(scene);
  } else if (typeof scene.applyTunnelWorldState === "function") {
    scene.applyTunnelWorldState();
  } else if (typeof scene.applyResearchWorldState === "function") {
    scene.applyResearchWorldState();
  } else if (typeof scene.applyHouseWorldState === "function") {
    scene.applyHouseWorldState();
  } else if (typeof scene.applyTownHallWorldState === "function") {
    scene.applyTownHallWorldState();
  } else if (typeof scene.applyObservatoryWorldState === "function") {
    scene.applyObservatoryWorldState();
  } else if (scene.worldStateText) {
    updateWorldStateUI(scene);
  }
}

function writeDeveloperFlags(flags) {
  flags.forEach((key) => localStorage.setItem(key, "true"));
}

function refreshSceneDeveloperProgress(scene) {
  if (typeof scene.refreshDeveloperProgress === "function") {
    scene.refreshDeveloperProgress();
  }
}

function getDeveloperDebugInfo(scene) {
  const progressionFlags = DEV_GAME_STORAGE_KEYS
    .filter((key) => key !== "lighthouseWorldState")
    .map((key) => `${key}: ${localStorage.getItem(key) === "true"}`);
  const inventory = [
    localStorage.getItem("oldKey") === "true" ? "Old Key" : "",
    localStorage.getItem("brassLens") === "true" ? "Brass Lens" : ""
  ].filter(Boolean);
  const playerPosition = scene.player
    ? `(${Math.round(scene.player.x)}, ${Math.round(scene.player.y)})`
    : "unavailable in this scene";

  return [
    `Scene: ${scene.sys.settings.key}`,
    `World state: ${worldState.current}`,
    `Inventory: ${inventory.length ? inventory.join(", ") : "Empty"}`,
    `Player: ${playerPosition}`,
    "Progression flags:",
    ...progressionFlags
  ].join("\n");
}

function executeDeveloperCommand(scene, commandText, statusElement) {
  const command = commandText.trim().toUpperCase().replace(/\s+/g, " ");

  if (command === "UNLOCK") {
    writeDeveloperFlags([
      "oldKey",
      "brassLens",
      "lighthouseLightPuzzleSolved",
      "lighthouseUpperClueFound",
      "forestTreePuzzleSolved",
      "forestEchoGateSolved",
      "sealedDoorPuzzleSolved",
      "deepTunnelResearchRecordFound",
      "researchStationCalibrationSolved",
      "researchStationExperimentSolved",
      "observatoryAstronomicalLogRead",
      "observatoryStarChartRead",
      "observatoryNormalTraceFound",
      "observatoryLightTraceFound",
      "observatoryMysteryPuzzleSolved",
      "mainStoryCompleted"
    ]);
    refreshSceneDeveloperProgress(scene);
    statusElement.textContent = "All implemented progression gates unlocked.";
    return;
  }

  if (command === "SOLVEALL") {
    writeDeveloperFlags([
      ...DEV_PUZZLE_FLAGS,
      "oldKey",
      "brassLens",
      "lighthouseUpperClueFound"
    ]);
    refreshSceneDeveloperProgress(scene);
    statusElement.textContent = "All implemented puzzles marked solved.";
    return;
  }

  if (command === "ALLKEYS") {
    writeDeveloperFlags(["oldKey", "brassLens"]);
    statusElement.textContent = "Old Key and Brass Lens added.";
    return;
  }

  if (command === "LIGHT" || command === "NORMAL") {
    setWorldState(command === "LIGHT" ? WORLD_STATES.LIGHT : WORLD_STATES.NORMAL);
    refreshSceneWorldState(scene);
    statusElement.textContent = `World state set to ${worldState.current}.`;
    return;
  }

  if (command === "RESET") {
    DEV_GAME_STORAGE_KEYS
      .concat(DEV_LEGACY_STORAGE_KEYS)
      .concat(DEV_AUDIO_STORAGE_KEYS)
      .forEach((key) => localStorage.removeItem(key));
    statusElement.textContent = "Game progression cleared. Reloading...";
    window.location.reload();
    return;
  }

  if (command === "DEBUG") {
    statusElement.textContent = getDeveloperDebugInfo(scene);
    return;
  }

  if (command === "GOTO FOREST") {
    stopTitleMenuIfOpen();
    scene.scene.start("ForestScene", { devCheatBypass: true });
    return;
  }

  if (command === "GOTO TUNNELS") {
    stopTitleMenuIfOpen();
    scene.scene.start("UndergroundTunnelsScene", { devCheatBypass: true });
    return;
  }

  if (command === "GOTO RESEARCH" || command === "GOTO RESEARCH STATION") {
    stopTitleMenuIfOpen();
    scene.scene.start("ResearchStationScene", { devCheatBypass: true });
    return;
  }

  if (command === "GOTO HOUSE" || command === "GOTO ABANDONED HOUSE") {
    stopTitleMenuIfOpen();
    scene.scene.start("AbandonedHouseScene", { devCheatBypass: true });
    return;
  }

  if (command === "GOTO TOWNHALL" || command === "GOTO TOWN HALL") {
    stopTitleMenuIfOpen();
    scene.scene.start("TownHallScene", { devCheatBypass: true });
    return;
  }

  if (command === "GOTO OBSERVATORY") {
    stopTitleMenuIfOpen();
    scene.scene.start("ObservatoryScene");
    return;
  }

  if (command === "GOTO LIGHTHOUSE") {
    stopTitleMenuIfOpen();
    scene.scene.start("LighthouseScene", { devCheatBypass: true });
    return;
  }

  statusElement.textContent = command
    ? `Unknown command: ${command}`
    : "Enter a command.";
}

function installDeveloperCheats(scene) {
  if (!DEV_CHEATS_ENABLED) {
    return;
  }

  developerCheatController?.destroy();

  const panel = document.createElement("section");
  panel.setAttribute("aria-label", "Developer cheat panel");
  Object.assign(panel.style, {
    position: "fixed",
    top: "16px",
    right: "16px",
    zIndex: "10000",
    display: "none",
    width: "min(340px, calc(100vw - 32px))",
    boxSizing: "border-box",
    padding: "14px",
    border: "1px solid #8c9a8d",
    borderRadius: "6px",
    background: "rgba(13, 20, 17, 0.97)",
    color: "#e8eee8",
    font: "13px/1.45 Arial, sans-serif",
    textAlign: "left",
    boxShadow: "0 6px 24px rgba(0, 0, 0, 0.45)"
  });

  const heading = document.createElement("strong");
  heading.textContent = "DEVELOPER MODE";
  heading.style.display = "block";
  heading.style.marginBottom = "8px";

  const commands = document.createElement("div");
  commands.textContent = "UNLOCK | SOLVEALL | ALLKEYS | LIGHT | NORMAL | RESET | DEBUG | GOTO HOUSE | GOTO TOWNHALL | GOTO FOREST | GOTO TUNNELS | GOTO RESEARCH | GOTO OBSERVATORY | GOTO LIGHTHOUSE";
  commands.style.marginBottom = "10px";
  commands.style.color = "#b9c8bb";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "Enter command, then press Enter";
  input.autocomplete = "off";
  input.spellcheck = false;
  Object.assign(input.style, {
    width: "100%",
    boxSizing: "border-box",
    padding: "8px",
    border: "1px solid #69796c",
    borderRadius: "4px",
    background: "#202a24",
    color: "#fff",
    font: "inherit"
  });

  const status = document.createElement("pre");
  status.textContent = "F2 or Escape closes this panel.";
  Object.assign(status.style, {
    maxHeight: "220px",
    overflow: "auto",
    margin: "10px 0 0",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    color: "#d4dfd5",
    font: "12px/1.4 Consolas, monospace"
  });

  panel.append(heading, commands, input, status);
  document.body.append(panel);

  const resetPhaserKeys = () => scene.input.keyboard?.resetKeys();
  const closePanel = () => {
    developerCheatPanelOpen = false;
    panel.style.display = "none";
    input.blur();
    resetPhaserKeys();
  };
  const onWindowKeyDown = (event) => {
    if (!DEV_CHEATS_ENABLED) {
      return;
    }

    if (event.code === "F2") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (developerCheatPanelOpen) {
        closePanel();
      } else {
        developerCheatPanelOpen = true;
        panel.style.display = "block";
        resetPhaserKeys();
        input.focus();
      }
      return;
    }

    if (!developerCheatPanelOpen) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closePanel();
    } else if (event.target !== input) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  const onWindowKeyUp = (event) => {
    if (DEV_CHEATS_ENABLED && developerCheatPanelOpen && event.target !== input) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  const stopInputKeyPropagation = (event) => event.stopPropagation();
  const onInputKeyDown = (event) => {
    event.stopPropagation();
    if (event.key !== "Enter") {
      return;
    }

    event.preventDefault();
    executeDeveloperCommand(scene, input.value, status);
    input.value = "";
  };
  const onSceneShutdown = () => controller.destroy();

  input.addEventListener("keydown", onInputKeyDown);
  input.addEventListener("keyup", stopInputKeyPropagation);
  window.addEventListener("keydown", onWindowKeyDown, true);
  window.addEventListener("keyup", onWindowKeyUp, true);

  const controller = {
    destroy() {
      window.removeEventListener("keydown", onWindowKeyDown, true);
      window.removeEventListener("keyup", onWindowKeyUp, true);
      input.removeEventListener("keydown", onInputKeyDown);
      input.removeEventListener("keyup", stopInputKeyPropagation);
      scene.events.off("shutdown", onSceneShutdown);
      panel.remove();
      input.blur();
      developerCheatPanelOpen = false;
      resetPhaserKeys();
      if (developerCheatController === controller) {
        developerCheatController = null;
      }
    }
  };

  developerCheatController = controller;
  scene.events.once("shutdown", onSceneShutdown);
}

function updateWorldStateUI(scene) {
  scene.worldStateText.setText(`WORLD STATE: ${worldState.current}`);
}

function createPlayer(scene, x, y) {
  const hasCharacterTexture = scene.textures.exists("player-adventurer");
  const player = hasCharacterTexture
    ? scene.add.sprite(x, y, "player-adventurer", 0).setScale(0.9)
    : scene.add.circle(x, y, 18, 0xd9e7ff);

  scene.physics.add.existing(player);
  player.body.setCollideWorldBounds(true);
  player.body.setCircle(16);
  player.setDepth(10);
  player.playerFacing = "down";

  // A soft ground shadow anchors the adventurer to the floor art in every
  // scene without per-scene sprite work; movePlayer keeps it tracking.
  player.playerShadow = scene.add
    .ellipse(x, y + 16, 34, 14, 0x04070a, 0.38)
    .setDepth(9);

  return player;
}

function updatePlayerShadow(player) {
  player.playerShadow?.setPosition(player.x, player.y + 16);
}

function createPlayerControls(scene) {
  scene.cursors = scene.input.keyboard.createCursorKeys();

  scene.keys = scene.input.keyboard.addKeys({
    W: Phaser.Input.Keyboard.KeyCodes.W,
    A: Phaser.Input.Keyboard.KeyCodes.A,
    S: Phaser.Input.Keyboard.KeyCodes.S,
    D: Phaser.Input.Keyboard.KeyCodes.D,
    E: Phaser.Input.Keyboard.KeyCodes.E
  });
}

function movePlayer(scene) {
  updatePlayerShadow(scene.player);

  if (developerCheatPanelOpen || openingCutsceneActive || isTitleMenuOpen() || puzzleInputActive || dialogueActive || (scene.sceneTransitionPending && scene.transitionOverlay?.active)) {
    if (scene.player?.body) {
      scene.player.body.setVelocity(0, 0);
    }
    if (scene.lastFootstepTime) {
      scene.lastFootstepTime = 0;
    }
    stopPlayerAnimation(scene.player);
    return;
  }

  const speed = 220;

  let x = 0;
  let y = 0;

  if (scene.cursors.left.isDown || scene.keys.A.isDown) {
    x -= 1;
  }

  if (scene.cursors.right.isDown || scene.keys.D.isDown) {
    x += 1;
  }

  if (scene.cursors.up.isDown || scene.keys.W.isDown) {
    y -= 1;
  }

  if (scene.cursors.down.isDown || scene.keys.S.isDown) {
    y += 1;
  }

  const length = Math.hypot(x, y);

  if (length > 0) {
    x /= length;
    y /= length;
  }

  scene.player.body.setVelocity(
    x * speed,
    y * speed
  );

  if (length === 0) {
    if (scene.lastFootstepTime) {
      scene.lastFootstepTime = 0;
    }
    stopPlayerAnimation(scene.player);
    return;
  }

  const facing = Math.abs(x) > Math.abs(y)
    ? (x < 0 ? "left" : "right")
    : (y < 0 ? "up" : "down");
  scene.player.playerFacing = facing;
  const animationKey = `player-walk-${facing}`;
  if (
    scene.player.anims
    && scene.anims.exists(animationKey)
    && scene.player.anims.currentAnim?.key !== animationKey
  ) {
    scene.player.anims.play(animationKey);
  } else if (
    scene.player.anims
    && scene.anims.exists(animationKey)
    && !scene.player.anims.isPlaying
  ) {
    scene.player.anims.play(animationKey);
  }

  const now = scene.time?.now ?? Date.now();
  if (!scene.lastFootstepTime || now - scene.lastFootstepTime > 320) {
    scene.lastFootstepTime = now;
    try {
      audioDirector.playSfx("footstep");
    } catch (e) {}
  }
}

function stopPlayerAnimation(player) {
  if (!player.anims || !player.playerFacing) {
    return;
  }

  const idleFrames = { down: 0, left: 3, right: 6, up: 9 };
  const idleFrame = idleFrames[player.playerFacing] ?? 0;
  if (player.anims.isPlaying) {
    player.anims.stop();
  }
  if (player.frame?.index !== idleFrame) {
    player.setFrame(idleFrame);
  }
}

// Several scenes zoom the world camera (Village 1.15, Tunnels, Research and
// Observatory 1.05). Phaser applies that zoom to everything it renders:
// setScrollFactor(0) only cancels the camera scroll translation, because
// TransformMatrix.copyWithScrollFactorFrom keeps the camera scale (src.a,
// src.d) in the matrix. A zoomed camera therefore scales the HUD about the
// screen centre and pushes its outer edges off the canvas. Screen-anchored UI
// gets its own camera instead, drawn on top of the world at zoom 1.
function installScreenSpaceCamera(scene) {
  const existing = scene.screenSpaceCamera;

  if (existing && scene.cameras.cameras.indexOf(existing) !== -1) {
    syncScreenSpaceCamera(scene);
    return;
  }

  const camera = scene.cameras.add(0, 0, GAME_WIDTH, GAME_HEIGHT);
  camera.setName("screen-space");
  camera.setRoundPixels(true);
  camera.setScroll(0, 0);

  scene.screenSpaceCamera = camera;

  // Objects keep appearing after create() returns (the [E] marker, lazily
  // built inspection panels, the scene transition dip), so the sweep runs
  // every frame. It only writes when a filter actually changes, so once the
  // display list settles the loop does nothing but read two numbers.
  // postupdate hands (time, delta) to its listeners, so the sweep closes over
  // the scene instead of reading it from the arguments. Never call off() with
  // an undefined fn: eventemitter3 then drops every listener for the event,
  // including the Arcade world's own postUpdate that copies body positions
  // back onto the sprites.
  const sweep = () => syncScreenSpaceCamera(scene);
  if (scene.screenSpaceSweep) {
    scene.events.off("postupdate", scene.screenSpaceSweep, scene);
  }
  scene.screenSpaceSweep = sweep;
  scene.events.on("postupdate", sweep, scene);

  syncScreenSpaceCamera(scene);
}

function syncScreenSpaceCamera(scene) {
  const screenCamera = scene?.screenSpaceCamera;
  const worldCamera = scene?.cameras?.main;

  if (!screenCamera || !worldCamera || screenCamera === worldCamera) {
    return;
  }

  const worldFilter = worldCamera.id;
  const screenFilter = screenCamera.id;
  const children = scene.children?.list;

  if (!children) {
    return;
  }

  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];

    if (!child || typeof child.cameraFilter !== "number") {
      continue;
    }

    const onScreen = child.scrollFactorX === 0 && child.scrollFactorY === 0;
    const wanted = onScreen
      ? (child.cameraFilter | worldFilter) & ~screenFilter
      : (child.cameraFilter | screenFilter) & ~worldFilter;

    if (wanted !== child.cameraFilter) {
      child.cameraFilter = wanted;
    }
  }
}

function createGameUI(scene) {
  installScreenSpaceCamera(scene);

  scene.add
    .rectangle(
      GAME_WIDTH / 2,
      35,
      GAME_WIDTH,
      70,
      0x101614,
      0.55
    )
    .setScrollFactor(0)
    .setDepth(100);

  // Phase 3A: the HUD no longer repeats the game title — the title screen owns
  // it. Objective takes the primary left slot; the bar is lighter so the art
  // above which it hangs stays readable.
  scene.objectiveText = scene.add.text(
    20,
    30,
    "",
    {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#e6ead9",
      fontStyle: "bold"
    }
  )
    .setScrollFactor(0)
    .setDepth(101);

  scene.worldStateText = scene.add.text(
    GAME_WIDTH / 2,
    30,
    "",
    {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#c9d3cc",
      fontStyle: "bold"
    }
  )
    .setOrigin(0.5, 0)
    .setScrollFactor(0)
    .setDepth(101);

  scene.inventoryText = scene.add.text(
    GAME_WIDTH - 20,
    30,
    "",
    {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#f1e6c8"
    }
  )
    .setOrigin(1, 0)
    .setScrollFactor(0)
    .setDepth(101);

  scene.menuButton = scene.add
    .text(GAME_WIDTH - 20, 56, "MENU (Esc)", {
      fontFamily: "Arial",
      fontSize: "13px",
      color: "#aebaa9"
    })
    .setOrigin(1, 0)
    .setScrollFactor(0)
    .setDepth(101)
    .setInteractive({ useHandCursor: true })
    .on("pointerover", () => scene.menuButton.setColor("#f1e6c8"))
    .on("pointerout", () => scene.menuButton.setColor("#aebaa9"))
    .on("pointerdown", () => {
      audioDirector.playSfx("ui");
      toggleTitleMenu();
    });

  scene.interactionText = scene.add.text(
    GAME_WIDTH / 2,
    GAME_HEIGHT - 35,
    "",
    {
      fontFamily: "Arial",
      fontSize: "18px",
      color: "#ffffff",
      backgroundColor: "#101614",
      padding: {
        left: 12,
        right: 12,
        top: 8,
        bottom: 8
      }
    }
  )
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(101);

  // An empty Text still paints its padded background, which left a 24x36
  // plate parked at the bottom centre of every scene. The chrome follows the
  // message instead: the box only exists while there is something to say.
  const setPromptText = scene.interactionText.setText.bind(scene.interactionText);
  scene.interactionText.setText = (value) => {
    const result = setPromptText(value);
    scene.interactionText.setVisible(scene.interactionText.text.length > 0);
    return result;
  };
  scene.interactionText.setVisible(false);

  // A small badge in the corner tells the player that the sound is off, so
  // silence is never mistaken for a broken game.
  scene.muteBadge = scene.add
    .text(20, GAME_HEIGHT - 26, "SOUND OFF (M)", {
      fontFamily: "Arial",
      fontSize: "13px",
      color: "#e2b875"
    })
    .setOrigin(0, 0.5)
    .setScrollFactor(0)
    .setDepth(101)
    .setVisible(audioDirector.isMuted());

  const unsubscribeFromAudio = audioDirector.onChange((state) => {
    scene.muteBadge?.setVisible(state.muted);
  });
  scene.events.once("shutdown", () => {
    unsubscribeFromAudio();
  });

  updateWorldStateUI(scene);
  installDeveloperCheats(scene);
}

function updateInventoryUI(scene) {
  const inventory = [];

  if (scene.keyCollected) {
    inventory.push("Old Key");
  }

  if (scene.brassLensCollected) {
    inventory.push("Brass Lens");
  }

  scene.inventoryText.setText(
    inventory.length > 0
      ? `Inventory: ${inventory.join(", ")}`
      : "Inventory: Empty"
  );
}

// Every scene shows the same completion line once the story is finished, so
// the scene specific objective helpers have to defer to it.
const STORY_COMPLETE_OBJECTIVE = "Story complete: The lighthouse signal has found its answer.";

function getStoryCompleteObjective(suffix = "") {
  return localStorage.getItem("mainStoryCompleted") === "true"
    ? `${STORY_COMPLETE_OBJECTIVE}${suffix}`
    : null;
}

function getObjectiveText(
  hasOldKey,
  hasBrassLens = false,
  hasUpperClueFound = localStorage.getItem("lighthouseUpperClueFound") === "true",
  forestTreePuzzleSolved = localStorage.getItem("forestTreePuzzleSolved") === "true",
  forestEchoGateSolved = localStorage.getItem("forestEchoGateSolved") === "true"
) {
  const storyComplete = getStoryCompleteObjective();
  if (storyComplete) {
    return storyComplete;
  }

  if (localStorage.getItem("observatoryMysteryPuzzleSolved") === "true") {
    return localStorage.getItem("lighthouseLightPuzzleSolved") === "true"
      ? "Objective: At the lighthouse foundation, anchor the bearing in NORMAL, then release the returning signal in LIGHT."
      : "Objective: Carry the Observatory bearing to the lighthouse and restore its lens crystal.";
  }

  if (forestEchoGateSolved) {
    return "Objective: Explore what lies beyond the Echo Gate.";
  }

  if (forestTreePuzzleSolved) {
    return "Objective: Follow the path deeper into the forest.";
  }

  if (hasUpperClueFound) {
    return "Objective: Explore the Mysterious Forest.";
  }

  if (hasBrassLens) {
    return "Objective: Take the Brass Lens to the lighthouse.";
  }

  return hasOldKey
    ? "Objective: Find out why the lighthouse is still active."
    : "Objective: Find the Old Key.";
}

class InteractionSystem {
  constructor(player, interactKey, promptText) {
    this.player = player;
    this.interactKey = interactKey;
    this.promptText = promptText;
    this.scene = player?.scene;
    this.interactables = [];
    this.indicator = null;
  }

  addInteractable({
    target,
    range = 75,
    prompt,
    action,
    isAvailable = () => true,
    sfx = null
  }) {
    this.interactables.push({
      target,
      range,
      prompt,
      action,
      isAvailable,
      sfx
    });
  }

  ensureIndicator() {
    if (this.indicator || !this.scene) {
      return;
    }
    this.indicator = this.scene.add
      .text(0, 0, "[E]", {
        fontFamily: "Arial",
        fontSize: "12px",
        fontStyle: "bold",
        color: "#f1e6c8",
        backgroundColor: "#101614cc",
        padding: { left: 4, right: 4, top: 2, bottom: 2 }
      })
      .setOrigin(0.5, 1)
      .setDepth(150)
      .setScrollFactor(1)
      .setVisible(false);
  }

  // The prompt lives in a fixed band at the bottom centre of the screen,
  // which is exactly where a door on the edge of a room the camera cannot
  // scroll drops the player and its [E] marker. Lift the plate above whatever
  // would otherwise print underneath it, and keep it on its authored baseline
  // whenever nothing is in the way.
  layoutPrompt() {
    const text = this.promptText;

    if (!text) {
      return;
    }

    const baseY = GAME_HEIGHT - 35;
    text.y = baseY;

    if (!text.text) {
      return;
    }

    const camera = (this.scene || this.player?.scene)?.cameras?.main;

    if (!camera) {
      return;
    }

    const halfHeight = text.height / 2;
    const bandTop = baseY - halfHeight;
    const toScreenY = (worldY) =>
      GAME_HEIGHT / 2 + (worldY - camera.scrollY - GAME_HEIGHT / 2) * camera.zoom;

    let ceiling = bandTop;

    if (this.indicator?.visible) {
      const markerBottom = toScreenY(this.indicator.y);

      if (markerBottom > bandTop) {
        ceiling = Math.min(ceiling, markerBottom - this.indicator.height - 6);
      }
    }

    if (this.player) {
      const playerY = toScreenY(this.player.y);
      const playerBottom = playerY + this.player.displayHeight / 2;

      if (playerBottom > bandTop) {
        ceiling = Math.min(ceiling, playerY - this.player.displayHeight / 2 - 6);
      }
    }

    // Never let the lift hide the plate under the objective line.
    text.y = Math.max(ceiling + halfHeight, 96);
  }

  update() {
    const scene = this.scene || this.player?.scene;
    if (developerCheatPanelOpen || openingCutsceneActive || isTitleMenuOpen() || puzzleInputActive || dialogueActive || (scene?.sceneTransitionPending && scene?.transitionOverlay?.active)) {
      this.promptText.setText("");
      this.indicator?.setVisible(false);
      if (this.player?.body) {
        this.player.body.setVelocity(0, 0);
      }
      stopPlayerAnimation(this.player);
      return;
    }

    let nearest = null;
    let nearestDistance = Infinity;

    this.interactables.forEach((interactable) => {
      const { target, range, isAvailable } = interactable;

      if (!target.active || !target.visible || !isAvailable()) {
        return;
      }

      const distance = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        target.x,
        target.y
      );

      if (distance <= range && distance < nearestDistance) {
        nearest = interactable;
        nearestDistance = distance;
      }
    });

    const prompt = typeof nearest?.prompt === "function"
      ? nearest.prompt()
      : nearest?.prompt;

    this.promptText.setText(prompt ?? "");

    this.ensureIndicator();
    if (nearest && nearest.target) {
      this.indicator?.setPosition(nearest.target.x, nearest.target.y - 12);
      this.indicator?.setVisible(true);
    } else {
      this.indicator?.setVisible(false);
    }

    this.layoutPrompt();

    if (nearest && Phaser.Input.Keyboard.JustDown(this.interactKey)) {
      // The cue is played before the action so a scene change cannot swallow
      // the sound of the thing that was just used.
      if (nearest.sfx) {
        audioDirector.playSfx(nearest.sfx);
      }

      nearest.action();
    }
  }
}

// A modal inspection panel for artwork and other readable objects. While it is
// open it owns the keyboard: the player cannot walk, no other interaction can
// fire behind it, and Escape closes it instead of opening the title menu.
//
// The panel is a screen overlay: every part of it is pinned to the camera so it
// stays centred wherever the player is standing. It reads like a gallery card -
// the artwork hangs in the left column and the label runs down the right - and
// every position is measured from the finished text, so the rows can never grow
// into one another.
function createInspectionPanel(scene, options = {}) {
  const {
    title = "",
    textureKey = null,
    caption = "",
    onClose = null
  } = options;

  const PANEL_BG = 0x141a18;
  const MAT_BG = 0x0a0f0d;
  const MAT_EDGE = 0x5a4a33;
  const GOLD = 0x8a7449;
  const BUTTON_BG = 0x2b322c;
  const BUTTON_HOVER_BG = 0x3a4436;
  const CREAM = "#f1e6c8";
  const CREAM_HOVER = "#fff6dd";

  // The centre is pinned to (480, 272): the e2e suite asserts it in every
  // corner of the room, so only the height is allowed to flex with the content.
  const FRAME_WIDTH = 820;
  const FRAME_CX = GAME_WIDTH / 2;
  const FRAME_CY = 272;
  const FRAME_MIN_HEIGHT = 300;
  const FRAME_MAX_HEIGHT = GAME_HEIGHT - 40;
  const PAD = 24;
  const COLUMN_GAP = 24;
  const MAT_PAD = 9;
  const ART_MAX_WIDTH = 400;
  const ART_MAX_HEIGHT = 330;
  const RULE_WIDTH = 200;
  const RULE_HEIGHT = 1;
  const HEAD_GAP = 10;
  const RULE_GAP = 16;
  const FOOT_GAP = 16;
  const BUTTON_WIDTH = 230;
  const BUTTON_HEIGHT = 34;
  const CROSS_SIZE = 30;
  const CAPTION_FONT_SIZE = 15;
  const CAPTION_MIN_FONT_SIZE = 12;
  const DEPTH_BACKDROP = 318;
  const DEPTH_FRAME = 319;
  const DEPTH = 320;
  const DEPTH_LABEL = 321;

  const artSource =
    textureKey && scene.textures.exists(textureKey)
      ? scene.textures.get(textureKey).source[0]
      : null;

  // The artwork keeps its pixel grid: the panel only ever scales it by a whole
  // number when one still fills most of the box, so the pixels stay square
  // instead of turning to mush.
  let artScale = 1;
  if (artSource) {
    const exact = Math.min(ART_MAX_WIDTH / artSource.width, ART_MAX_HEIGHT / artSource.height);
    const whole = Math.floor(exact);
    artScale = whole >= 1 && whole / exact >= 0.85 ? whole : exact;
  }

  const artWidth = artSource ? artSource.width * artScale : 0;
  const artHeight = artSource ? artSource.height * artScale : 0;
  const artBlockWidth = artSource ? artWidth + MAT_PAD * 2 : 0;
  const artBlockHeight = artSource ? artHeight + MAT_PAD * 2 : 0;
  const labelWidth = artSource
    ? FRAME_WIDTH - PAD * 2 - artBlockWidth - COLUMN_GAP
    : FRAME_WIDTH - PAD * 2;
  // The title stops short of the corner close button so a long title can never
  // run underneath it.
  const titleWrapWidth = labelWidth - CROSS_SIZE - 46;
  const captionWrapWidth = labelWidth - 16;

  const titleText = scene.add
    .text(FRAME_CX, FRAME_CY, title, {
      fontFamily: "Arial",
      fontSize: "20px",
      color: CREAM,
      fontStyle: "bold",
      align: "center",
      wordWrap: { width: titleWrapWidth }
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(DEPTH);

  const captionText = scene.add
    .text(FRAME_CX, FRAME_CY, caption, {
      fontFamily: "Arial",
      fontSize: `${CAPTION_FONT_SIZE}px`,
      color: "#d5ddcf",
      align: "center",
      lineSpacing: 5,
      wordWrap: { width: captionWrapWidth }
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(DEPTH);

  // Everything in the label column except the caption: the title and rule hang
  // from the top of the frame, the close button is pinned to the bottom.
  const fixedStack =
    titleText.height + HEAD_GAP + RULE_HEIGHT + RULE_GAP + FOOT_GAP + BUTTON_HEIGHT;

  // The frame grows with the caption up to the screen margin; past that the
  // caption is stepped down a size instead of being clipped or overlapped.
  if (fixedStack + captionText.height + PAD * 2 > FRAME_MAX_HEIGHT) {
    while (
      captionText.height > FRAME_MAX_HEIGHT - PAD * 2 - fixedStack &&
      parseInt(captionText.style.fontSize, 10) > CAPTION_MIN_FONT_SIZE
    ) {
      captionText.setFontSize(parseInt(captionText.style.fontSize, 10) - 1);
    }
  }

  const frameHeight = Phaser.Math.Clamp(
    Math.max(artBlockHeight, fixedStack + captionText.height) + PAD * 2,
    FRAME_MIN_HEIGHT,
    FRAME_MAX_HEIGHT
  );

  const children = [];

  const backdrop = scene.add
    .rectangle(FRAME_CX, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05080a, 0.86)
    .setInteractive()
    .setScrollFactor(0)
    .setDepth(DEPTH_BACKDROP);
  children.push(backdrop);

  const frame = scene.add
    .rectangle(FRAME_CX, FRAME_CY, FRAME_WIDTH, frameHeight, PANEL_BG, 0.99)
    .setStrokeStyle(3, GOLD)
    .setScrollFactor(0)
    .setDepth(DEPTH_FRAME);
  children.push(frame);

  // A hairline inset inside the frame gives the card a finished edge.
  const frameAccent = scene.add
    .rectangle(FRAME_CX, FRAME_CY, FRAME_WIDTH - 10, frameHeight - 10, 0x000000, 0)
    .setStrokeStyle(1, GOLD, 0.3)
    .setScrollFactor(0)
    .setDepth(DEPTH_FRAME);
  children.push(frameAccent);

  const titleRule = scene.add
    .rectangle(FRAME_CX, FRAME_CY, RULE_WIDTH, RULE_HEIGHT, GOLD, 0.5)
    .setScrollFactor(0)
    .setDepth(DEPTH);

  // A dark mat, a soft drop shadow and a thin inner bevel separate the painting
  // from the panel so the clue reads as an object under examination, not a
  // floating image.
  const artShadow = artSource
    ? scene.add
        .rectangle(FRAME_CX, FRAME_CY, artBlockWidth, artBlockHeight, 0x000000, 0.45)
        .setScrollFactor(0)
        .setDepth(DEPTH)
    : null;
  const artMat = artSource
    ? scene.add
        .rectangle(FRAME_CX, FRAME_CY, artBlockWidth, artBlockHeight, MAT_BG, 0.94)
        .setStrokeStyle(2, MAT_EDGE)
        .setScrollFactor(0)
        .setDepth(DEPTH)
    : null;
  const artEdge = artSource
    ? scene.add
        .rectangle(FRAME_CX, FRAME_CY, artWidth, artHeight, 0x000000, 0)
        .setStrokeStyle(1, GOLD, 0.7)
        .setScrollFactor(0)
        .setDepth(DEPTH)
    : null;
  const artwork = artSource
    ? scene.add
        .image(FRAME_CX, FRAME_CY, textureKey)
        .setScale(artScale)
        .setScrollFactor(0)
        .setDepth(DEPTH)
    : null;
  // One light sweep crosses the painting as the card settles into place.
  const shine =
    artSource && scene.textures.exists(GLOW_TEXTURE_KEY)
      ? scene.add
          .image(FRAME_CX, FRAME_CY, GLOW_TEXTURE_KEY)
          .setDisplaySize(150, artHeight + 44)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0)
          .setScrollFactor(0)
          .setDepth(DEPTH)
      : null;

  const cardContent = [
    titleText,
    titleRule,
    artShadow,
    artMat,
    artEdge,
    artwork,
    shine,
    captionText
  ].filter(Boolean);
  cardContent.forEach((child) => children.push(child));

  const closeButton = scene.add
    .rectangle(FRAME_CX, FRAME_CY, BUTTON_WIDTH, BUTTON_HEIGHT, BUTTON_BG)
    .setStrokeStyle(2, GOLD)
    .setInteractive({ useHandCursor: true })
    .setScrollFactor(0)
    .setDepth(DEPTH);
  const closeLabel = scene.add
    .text(FRAME_CX, FRAME_CY, "CLOSE   (E / ESC)", {
      fontFamily: "Arial",
      fontSize: "14px",
      color: CREAM,
      fontStyle: "bold"
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(DEPTH_LABEL);
  children.push(closeButton);
  children.push(closeLabel);

  // A corner cross gives touch players a second, obvious way out of the panel.
  const crossButton = scene.add
    .rectangle(FRAME_CX, FRAME_CY, CROSS_SIZE, CROSS_SIZE, BUTTON_BG)
    .setStrokeStyle(2, GOLD)
    .setInteractive({ useHandCursor: true })
    .setScrollFactor(0)
    .setDepth(DEPTH);
  const crossLabel = scene.add
    .text(FRAME_CX, FRAME_CY, "X", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: CREAM,
      fontStyle: "bold"
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(DEPTH_LABEL);
  children.push(crossButton);
  children.push(crossLabel);

  const shellGroup = [frame, frameAccent];
  const headGroup = [titleText, titleRule];
  const artGroup = [artShadow, artMat, artEdge, artwork].filter(Boolean);
  const bodyGroup = [captionText];
  const footGroup = [closeButton, closeLabel, crossButton, crossLabel];

  // Vertical anchors for the label column, filled in by layout().
  const y = { title: 0, caption: 0, button: 0 };
  const frameBounds = { left: 0, top: 0, right: 0, bottom: 0 };
  let shineFromX = FRAME_CX;
  let shineToX = FRAME_CX;

  const layout = () => {
    const top = FRAME_CY - frameHeight / 2;
    const bottom = FRAME_CY + frameHeight / 2;
    const left = FRAME_CX - FRAME_WIDTH / 2;
    const right = left + FRAME_WIDTH;

    frameBounds.left = left;
    frameBounds.top = top;
    frameBounds.right = right;
    frameBounds.bottom = bottom;

    // The painting is centred on the frame so both columns share a horizon.
    if (artwork) {
      const artCx = left + PAD + artBlockWidth / 2;
      artShadow.setPosition(artCx, FRAME_CY + 6);
      artMat.setPosition(artCx, FRAME_CY);
      artEdge.setPosition(artCx, FRAME_CY);
      artwork.setPosition(artCx, FRAME_CY);
      shine?.setPosition(artCx, FRAME_CY);
      shineFromX = artCx - artWidth / 2 + 70;
      shineToX = artCx + artWidth / 2 - 70;
    }

    // Title and rule hang from the top, the button is pinned to the bottom, and
    // the caption is centred in whatever is left between them.
    const labelLeft = artwork
      ? left + PAD + artBlockWidth + COLUMN_GAP
      : left + PAD;
    const labelRight = right - PAD;
    const labelCx = (labelLeft + labelRight) / 2;

    let cursor = top + PAD;
    y.title = cursor + titleText.height / 2;
    titleText.setPosition(labelCx, y.title);
    cursor += titleText.height + HEAD_GAP;

    const ruleY = cursor + RULE_HEIGHT / 2;
    titleRule.setPosition(labelCx, ruleY);
    cursor += RULE_HEIGHT + RULE_GAP;

    y.button = bottom - PAD - BUTTON_HEIGHT / 2;
    y.caption = (cursor + (y.button - BUTTON_HEIGHT / 2 - FOOT_GAP)) / 2;
    captionText.setPosition(labelCx, y.caption);

    closeButton.setPosition(labelCx, y.button);
    closeLabel.setPosition(labelCx, y.button);

    const crossCx = labelRight - CROSS_SIZE / 2;
    const crossCy = top + PAD + CROSS_SIZE / 2;
    crossButton.setPosition(crossCx, crossCy);
    crossLabel.setPosition(crossCx, crossCy - 1);
  };

  const setCloseHover = (hovered) => {
    closeButton.setFillStyle(hovered ? BUTTON_HOVER_BG : BUTTON_BG);
    closeLabel.setColor(hovered ? CREAM_HOVER : CREAM);
  };

  const setCrossHover = (hovered) => {
    crossButton.setFillStyle(hovered ? BUTTON_HOVER_BG : BUTTON_BG);
    crossLabel.setColor(hovered ? CREAM_HOVER : CREAM);
  };

  const clearHovers = () => {
    setCloseHover(false);
    setCrossHover(false);
  };

  const applyRestState = () => {
    frame.setScale(1);
    frameAccent.setScale(1);
    titleRule.setScale(1, 1);
    titleText.y = y.title;
    captionText.y = y.caption;
    artShadow?.setScale(1);
    artMat?.setScale(1);
    artEdge?.setScale(1);
    artwork?.setScale(artScale);
    shine?.setPosition(shineFromX, FRAME_CY);
    shine?.setAlpha(0);
    closeButton.setScale(1);
    closeLabel.setScale(1);
    crossButton.setScale(1);
    crossLabel.setScale(1);
    clearHovers();
  };

  const setPanelVisible = (visible) => {
    children.forEach((child) => child.setVisible(visible));
  };

  layout();
  applyRestState();
  setPanelVisible(false);

  let idlePulse = null;

  const startIdlePulse = () => {
    if (!controller.isOpen || controller.closing) {
      return;
    }

    idlePulse = scene.tweens.add({
      targets: [closeButton, closeLabel],
      scale: { from: 1, to: 1.035 },
      duration: 1150,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
      delay: 160
    });
  };

  const controller = {
    children,
    frame,
    isOpen: false,
    closing: false,
    open() {
      if (controller.isOpen || controller.closing) {
        return;
      }

      controller.isOpen = true;
      activeInspectionPanel = controller;
      puzzleInputActive = true;
      scene.player?.body?.setVelocity(0, 0);
      scene.interactionText?.setText("");

      applyRestState();
      setPanelVisible(true);
      children.forEach((child) => child.setAlpha(0));

      // Staged entrance: the card lands first, then the heading, the artwork,
      // the caption and finally the controls, so the eye follows the reading
      // order instead of taking the whole panel at once.
      frame.setScale(0.95);
      titleRule.setScale(0.45, 1);
      titleText.y = y.title - 12;
      captionText.y = y.caption + 12;
      if (artwork) {
        artwork.setScale(artScale * 0.92);
        artMat.setScale(0.94);
        artEdge.setScale(0.94);
        artShadow.setScale(0.94);
      }
      footGroup.forEach((item) => item.setScale(0.9));

      scene.tweens.add({ targets: backdrop, alpha: 1, duration: 200, ease: "Sine.easeOut" });
      scene.tweens.add({ targets: shellGroup, alpha: 1, delay: 30, duration: 240, ease: "Sine.easeOut" });
      scene.tweens.add({ targets: frame, scale: 1, delay: 30, duration: 340, ease: "Back.easeOut(1.1)" });
      scene.tweens.add({ targets: headGroup, alpha: 1, delay: 100, duration: 240, ease: "Sine.easeOut" });
      scene.tweens.add({ targets: titleRule, scaleX: 1, delay: 100, duration: 340, ease: "Cubic.easeOut" });
      scene.tweens.add({ targets: titleText, y: y.title, delay: 120, duration: 340, ease: "Cubic.easeOut" });

      if (artGroup.length) {
        scene.tweens.add({ targets: artGroup, alpha: 1, delay: 170, duration: 260, ease: "Sine.easeOut" });
        scene.tweens.add({
          targets: artwork,
          scaleX: artScale,
          scaleY: artScale,
          delay: 170,
          duration: 460,
          ease: "Back.easeOut(1.2)"
        });
        scene.tweens.add({
          targets: [artMat, artEdge, artShadow],
          scale: 1,
          delay: 170,
          duration: 420,
          ease: "Back.easeOut(1.05)"
        });
      }

      if (shine && artwork) {
        scene.tweens.add({ targets: shine, x: shineToX, delay: 300, duration: 720, ease: "Sine.easeInOut" });
        scene.tweens.add({
          targets: shine,
          alpha: { from: 0, to: 0.5 },
          delay: 300,
          duration: 360,
          yoyo: true,
          repeat: 1,
          ease: "Sine.easeInOut"
        });
      }

      scene.tweens.add({ targets: bodyGroup, alpha: 1, delay: 280, duration: 260, ease: "Sine.easeOut" });
      scene.tweens.add({ targets: captionText, y: y.caption, delay: 300, duration: 360, ease: "Cubic.easeOut" });

      scene.tweens.add({ targets: footGroup, alpha: 1, delay: 370, duration: 240, ease: "Sine.easeOut" });
      scene.tweens.add({
        targets: footGroup,
        scale: 1,
        delay: 370,
        duration: 360,
        ease: "Back.easeOut(1.4)",
        onComplete: startIdlePulse
      });
    },
    close() {
      if (!controller.isOpen || controller.closing) {
        return;
      }

      controller.closing = true;
      idlePulse?.remove();
      idlePulse = null;
      scene.tweens.killTweensOf(children);

      // The exit mirrors the entrance in reverse, but briskly: the player has
      // already seen the card and is waiting to move again.
      const fade = (targets, delay, onComplete) =>
        scene.tweens.add({
          targets,
          alpha: 0,
          delay,
          duration: 150,
          ease: "Sine.easeIn",
          onComplete
        });

      fade([backdrop], 0);
      fade(shellGroup, 15);
      fade(headGroup, 30);
      if (artGroup.length) {
        fade(artGroup, 45);
      }
      if (shine) {
        fade([shine], 45);
      }
      fade(bodyGroup, 60);
      fade(footGroup, 75, () => {
        setPanelVisible(false);
        children.forEach((child) => child.setAlpha(1));
        applyRestState();
        controller.isOpen = false;
        controller.closing = false;

        if (activeInspectionPanel === controller) {
          activeInspectionPanel = null;
        }

        puzzleInputActive = false;
        onClose?.();
      });
      scene.tweens.add({ targets: frame, scale: 0.97, duration: 240, ease: "Sine.easeIn" });
    }
  };

  const requestClose = () => {
    audioDirector.playSfx("ui");
    controller.close();
  };

  closeButton.on("pointerdown", requestClose);
  crossButton.on("pointerdown", requestClose);
  closeButton.on("pointerover", () => setCloseHover(true));
  closeButton.on("pointerout", () => setCloseHover(false));
  crossButton.on("pointerover", () => setCrossHover(true));
  crossButton.on("pointerout", () => setCrossHover(false));

  // Only the dark gutter dismisses the card: a click on the painting itself is
  // just a look around, not a request to leave.
  backdrop.on("pointerdown", (pointer, localX, localY) => {
    const inside =
      localX >= frameBounds.left &&
      localX <= frameBounds.right &&
      localY >= frameBounds.top &&
      localY <= frameBounds.bottom;

    if (inside) {
      return;
    }

    controller.close();
  });

  scene.events.once("shutdown", () => {
    if (activeInspectionPanel === controller) {
      activeInspectionPanel = null;
    }
    puzzleInputActive = false;
  });

  return controller;
}

class BootScene extends Phaser.Scene {
  constructor() {
    super("BootScene");
  }

  preload() {
    this.load.image("opening-village", `${ASSET_BASE}assets/game/opening-village.svg`);
    this.load.image(OPENING_CUTSCENE_IMAGE.key, OPENING_CUTSCENE_IMAGE.url);
    this.load.spritesheet(
      "player-adventurer",
      `${ASSET_BASE}assets/game/player-adventurer-v2.png`,
      { frameWidth: 48, frameHeight: 48 }
    );
    this.load.image("island-ground", `${ASSET_BASE}assets/game/island-ground.svg`);
    this.load.image("island-path", `${ASSET_BASE}assets/game/island-path.svg`);
    [
      "tree-canopy-oak",
      "tree-canopy-pine",
      "tree-canopy-willow",
      "undergrowth",
      "shore-rock",
      "fallen-branch",
      "building-abandoned-house",
      "building-townhall",
      "building-radio-station",
      "lighthouse-exterior",
      "prop-shelf",
      "prop-worktable",
      "prop-crate",
      "prop-cabinet",
      "plant-ferns",
      "item-old-key",
      "prop-radio",
      "sign-forest",
      "prop-lens-mechanism",
      "prop-pedestal-cabinet"
    ].forEach((key) => this.load.image(key, `${ASSET_BASE}assets/game/${key}.svg`));
    // Village exterior set (Phase 3B): coastal ground tiles and building/prop
    // artwork from scripts/generate-village-art.mjs. The building/trees load
    // OVER the legacy SVG keys above with the same texture key — the scene's
    // key contract (and the tests asserting `building-townhall` etc.) stays
    // intact while the pixels upgrade to the generated set.
    const PHASE_3B_BUILDING_FILES = {
      "building-abandoned-house": "vi-house-abandoned",
      "building-townhall": "vi-town-hall",
      "building-radio-station": "vi-radio-station",
      "lighthouse-exterior": "vi-lighthouse",
      "tree-canopy-oak": "vi-tree-oak",
      "tree-canopy-pine": "vi-tree-pine",
      "tree-canopy-willow": "vi-tree-willow"
    };
    Object.entries(PHASE_3B_BUILDING_FILES).forEach(([key, file]) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${file}.png`)
    );
    [
      "tile-village-grass-a",
      "tile-village-grass-b",
      "tile-village-grass-c",
      "tile-village-path",
      "tile-village-path-v",
      "tile-village-path-edge",
      "tile-village-path-edge-v",
      "tile-village-path-corner"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    // The abandoned house interior is drawn from its own pixel-art set so the
    // room reads as a different building from the Town Hall.
    [
      "tile-abandoned-floor",
      "tile-abandoned-floor-broken",
      "tile-abandoned-plank",
      "tile-abandoned-plaster"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "ah-painting",
      "ah-table",
      "ah-shelf",
      "ah-crate",
      "ah-cobweb",
      "ah-chair",
      "ah-lantern",
      "ah-letter",
      "ah-window",
      "ah-hook",
      "ah-corner",
      "ah-rug",
      "ah-debris",
      "ah-wall-stain",
      "ah-mouse-hole",
      "ah-books"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
    // Radio station set: a dedicated concrete-and-radio exterior plus the
    // floor, wall and equipment art used inside the Research Station.
    [
      "tile-rs-floor",
      "tile-rs-wall"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "rs-building",
      "rs-field-radio",
      "rs-radio-desk",
      "rs-relay-rack",
      "rs-storage-shelf",
      "rs-cable-bundle",
      "rs-crate",
      "rs-paper-scatter",
      "rs-antenna",
      "rs-junction-box",
      "rs-notice-board"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
    // Town Hall interior set: high-detail municipal oak, wainscoting, archive
    // shelves, locked vault cabinet, maps, notes, and heraldic runner rug.
    [
      "tile-townhall-floor",
      "tile-townhall-wall",
      "tile-townhall-plank"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "th-shelf",
      "th-worktable",
      "th-cabinet",
      "th-cabinet-open",
      "th-crate",
      "th-beam",
      "th-reception-desk",
      "th-council-table",
      "th-map",
      "th-mayor-note",
      "th-lighthouse-record",
      "th-rug",
      "th-sconce",
      "th-window",
      "th-scattered-papers",
      "th-banner",
      "th-doorway"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
    // Underground Tunnels set: cold ashlar stone, timber supports, corroded
    // pipe runs and the props the tunnel clues are attached to.
    [
      "tile-tunnels-floor",
      "tile-tunnels-wall"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "tu-support",
      "tu-pipe-run",
      "tu-pipe-vertical",
      "tu-crate",
      "tu-barrel",
      "tu-lantern",
      "tu-debris",
      "tu-moss-patch",
      "tu-water-pool",
      "tu-wall-symbols",
      "tu-maintenance-log",
      "tu-broken-equipment",
      "tu-sealed-door",
      "tu-resonance-core",
      "tu-survey-record",
      "tu-return-chain",
      "tu-station-portal"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
    // Observatory set: brass instruments, marble chequer and stone frieze
    // for the astronomical research chamber.
    [
      "tile-observatory-floor",
      "tile-observatory-wall"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "ob-telescope",
      "ob-meridian-ring",
      "ob-chart-table",
      "ob-log-book",
      "ob-globe",
      "ob-orrery",
      "ob-astrolabe",
      "ob-star-specks",
      "ob-candle-stand",
      "ob-rug",
      "ob-dome-aperture",
      "ob-shutter-crank"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
    // Lighthouse interior set: sea-worn deck boards, curved masonry and the
    // brass-and-crystal fixtures of the keeper's chamber.
    [
      "tile-lighthouse-floor",
      "tile-lighthouse-wall",
      "tile-lighthouse-upper-floor",
      "tile-lighthouse-upper-wall"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "lh-dais",
      "lh-crystal",
      "lh-crystal-cradle",
      "lh-pedestal",
      "lh-pedestal-top",
      "lh-foundation-register",
      "lh-sealed-door",
      "lh-exit-door",
      "lh-storage-barrel",
      "lh-rope-coil",
      "lh-wall-lamp",
      "lh-hanging-rope",
      "lh-salt-stain",
      "lu-lantern-core",
      "lu-storm-pane",
      "lu-keeper-journal",
      "lu-barometer",
      "lu-chart-drawer",
      "lu-rain-barrel",
      "lu-signal-flags",
      "lu-sea-spray",
      "lu-rope-coil",
      "lu-lamp-glow",
      "lu-moon-veil"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
  }

  create() {
    const walkAnimations = [
      ["down", 0],
      ["left", 3],
      ["right", 6],
      ["up", 9]
    ];
    walkAnimations.forEach(([direction, start]) => {
      const key = `player-walk-${direction}`;
      if (!this.anims.exists(key) && this.textures.exists("player-adventurer")) {
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers("player-adventurer", {
            start,
            end: start + 2
          }),
          frameRate: 7,
          repeat: -1
        });
      }
    });
    // Village exterior set (Phase 3B): coastal ground tiles and building/prop
    // artwork, generated by scripts/generate-village-art.mjs.
    [
      "tile-village-grass-a",
      "tile-village-grass-b",
      "tile-village-grass-c",
      "tile-village-path",
      "tile-village-path-edge",
      "tile-village-path-corner"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/tiles/${key}.png`)
    );
    [
      "vi-undergrowth",
      "vi-shore-rock",
      "vi-driftwood",
      "vi-fence-run",
      "vi-signpost",
      "vi-barrel",
      "vi-crate",
      "vi-rope-coil",
      "vi-buoy",
      "vi-tidal-puddle",
      "vi-moss-stone",
      "vi-gulls",
      "vi-wheelbarrow",
      "vi-notice-board"
    ].forEach((key) =>
      this.load.image(key, `${ASSET_BASE}assets/art/props/${key}.png`)
    );
    this.load.start();
    this.scene.start("VillageScene");
    this.scene.launch("TitleScene");
  }
}

function hasSavedProgress() {
  return DEV_GAME_STORAGE_KEYS.some(
    (key) => key !== "lighthouseWorldState" && localStorage.getItem(key) === "true"
  );
}

function toggleTitleMenu() {
  if (!phaserGame || openingCutsceneActive) {
    return;
  }

  if (phaserGame.scene.isActive("TitleScene")) {
    stopTitleMenuIfOpen();
  } else {
    phaserGame.scene.start("TitleScene");
  }
}

// The title menu is an overlay on top of the live village, so anything that
// swaps the active gameplay scene has to take the overlay down with it.
function isTitleMenuOpen() {
  return Boolean(phaserGame?.scene.isActive("TitleScene"));
}

function stopTitleMenuIfOpen() {
  if (isTitleMenuOpen()) {
    phaserGame.scene.stop("TitleScene");
  }
}

function installMenuShortcut() {
  if (menuShortcutInstalled) {
    return;
  }
  menuShortcutInstalled = true;

  window.addEventListener("keydown", (event) => {
    if (event.code !== "Escape") return;
    if (developerCheatPanelOpen || !phaserGame) return;

    const scenes = phaserGame.scene;

    if (scenes.isActive("OpeningCutsceneScene")) {
      scenes.getScene("OpeningCutsceneScene")?.skipCutscene();
      return;
    }

    // An open inspection panel owns Escape: it closes the panel instead of
    // pulling the title menu over the artwork the player is reading.
    if (activeInspectionPanel?.isOpen) {
      activeInspectionPanel.close();
      return;
    }

    if (scenes.isActive("TitleScene")) {
      scenes.stop("TitleScene");
      return;
    }

    scenes.start("TitleScene");
  }, true);
}

// The mute shortcut works in every scene, including the menu, so the player
// can silence the game without going back to the settings panel first.
function installAudioShortcut() {
  if (audioShortcutInstalled) {
    return;
  }
  audioShortcutInstalled = true;

  window.addEventListener("keydown", (event) => {
    if (event.repeat) return;
    if (event.code !== "KeyM" && event.key?.toLowerCase() !== "m") return;
    if (developerCheatPanelOpen || puzzleInputActive) return;

    const target = event.target;
    if (
      target instanceof HTMLElement
      && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
    ) {
      return;
    }

    event.preventDefault();
    audioDirector.toggleMute();
    audioDirector.playSfx("ui");
  });
}

function ensureOpeningScrimTexture(scene) {
  const textureKey = "opening-text-scrim";

  if (scene.textures.exists(textureKey)) {
    return textureKey;
  }

  const width = 4;
  const height = 256;
  const graphics = scene.make.graphics({ add: false });

  for (let y = 0; y < height; y += 1) {
    const progress = y / (height - 1);
    graphics.fillStyle(0x04090b, Math.pow(progress, 1.35) * 0.88);
    graphics.fillRect(0, y, width, 1);
  }

  graphics.generateTexture(textureKey, width, height);
  graphics.destroy();

  return textureKey;
}

// Fits an opening artwork into the 16:9 game frame with a "cover" fit: the
// image keeps its own aspect ratio and fills the frame, so it is never
// stretched or distorted. The vertical crop is anchored to the top of the
// artwork so the lighthouse and horizon stay in frame.
//
// Returns the image plus a `setZoom` helper that re-frames the artwork around
// a fixed on-screen pivot without breaking the cover fit.
function createOpeningBackdrop(scene, textureKey, options = {}) {
  const { pivot = null, sourceTop = 0, sourceLeft = null } = options;

  if (!scene.textures.exists(textureKey)) {
    return null;
  }

  const source = scene.textures.get(textureKey).source[0];
  const sourceWidth = source.width;
  const sourceHeight = source.height;

  if (!sourceWidth || !sourceHeight) {
    return null;
  }

  const baseScale = Math.max(GAME_WIDTH / sourceWidth, GAME_HEIGHT / sourceHeight);
  const visibleSourceWidth = GAME_WIDTH / baseScale;
  const visibleSourceHeight = GAME_HEIGHT / baseScale;

  const maxLeft = Math.max(0, sourceWidth - visibleSourceWidth);
  const maxTop = Math.max(0, sourceHeight - visibleSourceHeight);
  const left = Phaser.Math.Clamp(sourceLeft ?? maxLeft / 2, 0, maxLeft);
  const top = Phaser.Math.Clamp(sourceTop, 0, maxTop);

  const art = scene.add
    .image(0, 0, textureKey)
    .setOrigin(0, 0)
    .setDisplaySize(sourceWidth * baseScale, sourceHeight * baseScale);

  // The pivot is given in normalised source-texture coordinates.
  const pivotSourceX = pivot ? pivot.x * sourceWidth : sourceWidth / 2;
  const pivotSourceY = pivot ? pivot.y * sourceHeight : sourceHeight / 2;
  const pivotScreenX = -left * baseScale + pivotSourceX * baseScale;
  const pivotScreenY = -top * baseScale + pivotSourceY * baseScale;

  // Re-frames the artwork at a given zoom while keeping the pivot at the same
  // place on screen.
  const setZoom = (zoom) => {
    const scale = baseScale * zoom;

    art.setDisplaySize(sourceWidth * scale, sourceHeight * scale);
    art.setPosition(
      pivotScreenX - pivotSourceX * scale,
      pivotScreenY - pivotSourceY * scale
    );
  };

  setZoom(1);

  return { art, baseScale, sourceWidth, sourceHeight, sourceTop: top, setZoom };
}

// Graduated scrim used behind the title menu: light over the top of the
// artwork, heavy over the menu block in the lower half.
function ensureOpeningMenuScrimTexture(scene) {
  const textureKey = "opening-menu-scrim";

  if (scene.textures.exists(textureKey)) {
    return textureKey;
  }

  const width = 4;
  const height = 256;
  const graphics = scene.make.graphics({ add: false });

  for (let y = 0; y < height; y += 1) {
    const progress = y / (height - 1);
    const alpha = 0.26 + Math.pow(progress, 1.6) * 0.68;
    graphics.fillStyle(0x04090b, alpha);
    graphics.fillRect(0, y, width, 1);
  }

  graphics.generateTexture(textureKey, width, height);
  graphics.destroy();

  return textureKey;
}

function createMenuButton(scene, x, y, width, height, label, options = {}) {
  const { enabled = true, onClick, fontSize = "18px" } = options;

  const box = scene.add
    .rectangle(x, y, width, height, 0x0e1a1a, 0.88)
    .setStrokeStyle(2, enabled ? 0xb8c4a1 : 0x566157, enabled ? 0.9 : 0.55);

  const text = scene.add
    .text(x, y, label, {
      fontFamily: "Arial, sans-serif",
      fontSize,
      fontStyle: "bold",
      color: enabled ? "#f1e6c8" : "#6f7c72"
    })
    .setOrigin(0.5);

  if (!enabled) {
    box.setAlpha(0.75);
    return { box, text };
  }

  box.setInteractive({ useHandCursor: true });
  box.on("pointerover", () => {
    scene.tweens.add({
      targets: box,
      scaleX: 1.03,
      scaleY: 1.03,
      duration: 140,
      ease: "Sine.easeOut"
    });
    scene.tweens.add({
      targets: text,
      scaleX: 1.03,
      scaleY: 1.03,
      duration: 140,
      ease: "Sine.easeOut"
    });
    box.setFillStyle(0x1b2c2a, 0.94);
    text.setColor("#ffffff");
  });
  box.on("pointerout", () => {
    scene.tweens.add({
      targets: [box, text],
      scaleX: 1,
      scaleY: 1,
      duration: 140,
      ease: "Sine.easeOut"
    });
    box.setFillStyle(0x0e1a1a, 0.88);
    text.setColor("#f1e6c8");
  });
  box.on("pointerdown", () => {
    if (typeof onClick === "function") {
      onClick();
    }
  });

  return { box, text };
}

class TitleScene extends Phaser.Scene {
  constructor() {
    super("TitleScene");
  }

  create() {
    this.isTransitioning = false;

    // The menu is an overlay on top of the world it was opened for. The world
    // is captured on the first update, once every scene has booted, and the
    // overlay closes again when that world is replaced.
    this.hostScenes = null;

    // The opening artwork is the backdrop of the title screen. It is text-free;
    // the menu draws its own title block over the lower half.
    const backdrop = createOpeningBackdrop(this, OPENING_CUTSCENE_IMAGE.key);

    if (!backdrop) {
      const hasFallbackArt = this.textures.exists("opening-village");

      if (hasFallbackArt) {
    this.add
      .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, "opening-village")
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setDepth(-5);
      }

      this.add.rectangle(
        GAME_WIDTH / 2,
        GAME_HEIGHT / 2,
        GAME_WIDTH,
        GAME_HEIGHT,
        0x06100f,
        hasFallbackArt ? 0.84 : 1
      );
    } else {
      // Light over the artwork, heavy over the menu block below.
      const scrimTexture = ensureOpeningMenuScrimTexture(this);
      this.add
        .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, scrimTexture)
        .setDisplaySize(GAME_WIDTH, GAME_HEIGHT);
    }

    ensureAtmosphereTexture(this);
    this.add
      .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, ATMOSPHERE_TEXTURE_KEY)
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setAlpha(backdrop ? 0.32 : 0.55);

    // Keep the title block in the quieter middle band of the artwork.
    this.add
      .text(GAME_WIDTH / 2, 206, "THE LAST LIGHTHOUSE", {
        fontFamily: "Arial, sans-serif",
        fontSize: "44px",
        fontStyle: "bold",
        color: "#f1e6c8"
      })
      .setOrigin(0.5);

    this.add
      .text(GAME_WIDTH / 2, 244, "A quiet island. A light that still burns.", {
        fontFamily: "Georgia, Times New Roman, serif",
        fontSize: "18px",
        fontStyle: "italic",
        color: "#9fb3a8"
      })
      .setOrigin(0.5);

    createMenuButton(this, GAME_WIDTH / 2, 300, 300, 50, "START", {
      onClick: () => {
        audioDirector.playSfx("ui");
        this.startNewGame();
      }
    });

    const canContinue = hasSavedProgress();

    createMenuButton(this, GAME_WIDTH / 2, 366, 300, 50, "CONTINUE", {
      enabled: canContinue,
      onClick: () => {
        audioDirector.playSfx("ui");
        this.closeMenu();
      }
    });

    if (!canContinue) {
      this.add
        .text(GAME_WIDTH / 2, 410, "No saved journey yet.", {
          fontFamily: "Arial, sans-serif",
          fontSize: "14px",
          color: "#8fa197"
        })
        .setOrigin(0.5);
    }

    this.createSoundSettings();

    this.add
      .text(GAME_WIDTH / 2, 486, "Esc returns to the game", {
        fontFamily: "Arial",
        fontSize: "13px",
        color: "#8fa197"
      })
      .setOrigin(0.5);

    this.createFadeIn();

    // The menu is an overlay on top of the world, so it brings its own quiet
    // bed and the world underneath steps aside while it is open.
    audioDirector.setOverlayAmbience("title");
    this.events.once("shutdown", () => {
      audioDirector.clearOverlayAmbience();
    });

    // A neutral, non-sensitive boot signal so the production build can be
    // verified end to end without exposing the game instance to the console.
    document.documentElement.dataset.gameTitleReady = "1";
  }

  update() {
    if (this.isTransitioning) {
      return;
    }

    const activeKeys = new Set(
      this.scene.manager.getScenes(true).map((scene) => scene.sys.settings.key)
    );

    if (this.hostScenes === null) {
      this.hostScenes = [...activeKeys].filter((key) => key !== "TitleScene");
      return;
    }

    if (!this.hostScenes.some((key) => activeKeys.has(key))) {
      this.closeMenu();
    }
  }

  // The sound settings live in the menu, because the menu is the one screen
  // that is always available. The preferences are written to the same local
  // storage as the rest of the game, so they survive a reload.
  createSoundSettings() {
    const panelX = 16;
    const panelY = 424;
    const panelWidth = 244;
    const panelHeight = 96;

    this.add
      .rectangle(
        panelX + panelWidth / 2,
        panelY + panelHeight / 2,
        panelWidth,
        panelHeight,
        0x0b1514,
        0.86
      )
      .setStrokeStyle(1, 0x3c4a42, 0.9);

    this.add
      .text(panelX + 14, panelY + 12, "SOUND", {
        fontFamily: "Arial, sans-serif",
        fontSize: "12px",
        color: "#9fb3a8"
      })
      .setOrigin(0, 0);

    this.soundToggle = createMenuButton(
      this,
      panelX + panelWidth - 50,
      panelY + 18,
      84,
      24,
      audioDirector.isMuted() ? "OFF" : "ON",
      {
        fontSize: "12px",
        onClick: () => {
          audioDirector.toggleMute();
          audioDirector.playSfx("ui");
          this.syncSoundSettings();
        }
      }
    );

    this.add
      .text(panelX + 14, panelY + 58, "VOLUME", {
        fontFamily: "Arial, sans-serif",
        fontSize: "12px",
        color: "#9fb3a8"
      })
      .setOrigin(0, 0);

    this.volumeTrackX = panelX + 84;
    this.volumeTrackWidth = 142;
    const trackY = panelY + 64;

    this.add
      .rectangle(
        this.volumeTrackX + this.volumeTrackWidth / 2,
        trackY,
        this.volumeTrackWidth,
        4,
        0x2f3d36
      );

    this.volumeKnob = this.add
      .circle(this.volumeTrackX, trackY, 7, 0xf1e6c8)
      .setOrigin(0.5);

    // The track is the touch and click target, so the slider works on a
    // phone as well as with a mouse.
    const track = this.add
      .rectangle(
        this.volumeTrackX + this.volumeTrackWidth / 2,
        trackY,
        this.volumeTrackWidth,
        26,
        0xffffff,
        0.01
      )
      .setInteractive({ useHandCursor: true });

    const applyVolume = (pointer) => {
      const ratio = Phaser.Math.Clamp(
        (pointer.x - this.volumeTrackX) / this.volumeTrackWidth,
        0,
        1
      );
      audioDirector.setVolume(ratio);
      this.syncSoundSettings();
    };

    track.on("pointerdown", (pointer) => {
      applyVolume(pointer);
      audioDirector.playSfx("ui");
    });
    track.on("pointermove", (pointer) => {
      if (pointer.isDown) {
        applyVolume(pointer);
      }
    });

    this.add
      .text(panelX + 14, panelY + 78, "M toggles sound anywhere", {
        fontFamily: "Arial, sans-serif",
        fontSize: "10px",
        color: "#74857c"
      })
      .setOrigin(0, 0);

    this.soundSettingsUnsubscribe = audioDirector.onChange(() => {
      this.syncSoundSettings();
    });
    this.events.once("shutdown", () => {
      this.soundSettingsUnsubscribe?.();
    });

    this.syncSoundSettings();
  }

  syncSoundSettings() {
    const muted = audioDirector.isMuted();
    const volume = audioDirector.getVolume();

    if (this.soundToggle) {
      this.soundToggle.text.setText(muted ? "OFF" : "ON");
      this.soundToggle.text.setColor(muted ? "#6f7c72" : "#f1e6c8");
      this.soundToggle.box.setStrokeStyle(
        2,
        muted ? 0x566157 : 0xb8c4a1,
        muted ? 0.55 : 0.9
      );
    }

    if (this.volumeKnob) {
      this.volumeKnob.x = this.volumeTrackX + volume * this.volumeTrackWidth;
    }
  }

  // Subtle fade-in so the opening screen resolves out of black instead of
  // snapping on.
  createFadeIn() {
    const blackout = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 1)
      .setDepth(100);

    this.tweens.add({
      targets: blackout,
      alpha: 0,
      duration: OPENING_CUTSCENE.fadeIn,
      ease: "Sine.easeOut",
      onComplete: () => blackout.destroy()
    });
  }

  startNewGame() {
    if (this.isTransitioning || openingCutsceneActive || this.scene.isActive("OpeningCutsceneScene")) {
      return;
    }

    this.isTransitioning = true;

    // The cutscene owns the screen, so every other running scene is stopped
    // first and the cutscene takes over from a clean stage.
    this.scene.manager
      .getScenes(true)
      .map((scene) => scene.sys.settings.key)
      .filter((key) => key !== "TitleScene")
      .forEach((key) => this.scene.stop(key));

    this.scene.start("OpeningCutsceneScene");
  }

  closeMenu() {
    if (this.isTransitioning) {
      return;
    }

    this.isTransitioning = true;
    this.scene.stop();
  }
}

class OpeningCutsceneScene extends Phaser.Scene {
  constructor() {
    super("OpeningCutsceneScene");
  }

  create() {
    this.isFinishing = false;
    openingCutsceneActive = true;
    this.events.once("shutdown", () => {
      openingCutsceneActive = false;
    });

    // The cutscene owns the screen, so it also owns the sound. The bed is
    // started here and the world scene that comes back sets its own.
    audioDirector.setGameplayAmbience("cutscene");
    audioDirector.playSfx("swell");

    this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05090b)
      .setDepth(0);

    // The artwork is text-free, so the narration is always drawn as a live
    // overlay. The camera drifts gently towards the lighthouse while the
    // lower-third copy stays readable.
    const backdrop = createOpeningBackdrop(this, OPENING_CUTSCENE_IMAGE.key, {
      pivot: OPENING_CUTSCENE.light
    });

    if (backdrop) {
      this.openingArt = backdrop.art;
      this.openingArt.setDepth(1);

      this.driftTween = this.tweens.addCounter({
        from: 1,
        to: OPENING_CUTSCENE.zoom,
        duration: OPENING_CUTSCENE.endAt,
        ease: "Linear",
        onUpdate: (tween) => backdrop.setZoom(tween.getValue())
      });
    } else {
      this.createFallbackArtwork();
    }

    this.createNarrationOverlay();
    this.createSkipControl();

    this.blackout = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 1)
      .setDepth(10)
      .setAlpha(1);

    this.tweens.add({
      targets: this.blackout,
      alpha: 0,
      duration: OPENING_CUTSCENE.fadeIn,
      ease: "Sine.easeOut"
    });

    this.time.delayedCall(OPENING_CUTSCENE.endAt, () => this.finishNaturally());
  }

  // Used only when the opening artwork is unavailable: the original vector
  // artwork so the cutscene still has a backdrop. The narration overlay is
  // created separately and works with either artwork.
  createFallbackArtwork() {
    if (this.textures.exists("opening-village")) {
      const art = this.add
        .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, "opening-village")
        .setDepth(1);

      art.setDisplaySize(GAME_WIDTH * 1.06, GAME_HEIGHT * 1.06);

      const baseScale = art.scaleX;
      const targetScale = baseScale * OPENING_CUTSCENE.zoom;
      const ratio = targetScale / baseScale;
      const lampX = GAME_WIDTH / 2 + (OPENING_CUTSCENE.lamp.x - 0.5) * art.displayWidth;
      const lampY = GAME_HEIGHT / 2 + (OPENING_CUTSCENE.lamp.y - 0.5) * art.displayHeight;

      this.driftTween = this.tweens.add({
        targets: art,
        scaleX: targetScale,
        scaleY: targetScale,
        x: lampX + (art.x - lampX) * ratio,
        y: lampY + (art.y - lampY) * ratio,
        duration: OPENING_CUTSCENE.endAt,
        ease: "Linear"
      });
    } else {
      this.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x16303a)
        .setDepth(1);
    }
  }

  createNarrationOverlay() {
    const scrimTexture = ensureOpeningScrimTexture(this);
    const scrim = this.add
      .image(GAME_WIDTH / 2, GAME_HEIGHT - 6, scrimTexture)
      .setOrigin(0.5, 1)
      .setDepth(2)
      .setDisplaySize(GAME_WIDTH, 250)
      .setAlpha(0);

    const narrationStyle = {
      fontFamily: "Georgia, Times New Roman, serif",
      fontSize: "22px",
      color: "#f1ecdf",
      lineSpacing: 9,
      wordWrap: { width: 700, useAdvancedWrap: true },
      shadow: {
        offsetX: 0,
        offsetY: 2,
        color: "#000000",
        blur: 8,
        fill: true
      }
    };

    this.paragraphs = OPENING_NARRATION.map((paragraph) =>
      this.add
        .text(64, GAME_HEIGHT, paragraph, narrationStyle)
        .setOrigin(0, 0)
        .setDepth(3)
        .setAlpha(0)
    );

    const paragraphGap = 18;
    const blockHeight =
      this.paragraphs[0].height + paragraphGap + this.paragraphs[1].height;
    const blockTop = GAME_HEIGHT - 32 - blockHeight;

    this.paragraphs[0].setY(blockTop);
    this.paragraphs[1].setY(blockTop + this.paragraphs[0].height + paragraphGap);

    this.tweens.add({
      targets: scrim,
      alpha: 0.95,
      duration: OPENING_CUTSCENE.textFade,
      delay: OPENING_CUTSCENE.firstParagraphAt,
      ease: "Sine.easeOut"
    });

    this.tweens.add({
      targets: this.paragraphs[0],
      alpha: 1,
      duration: 1000,
      delay: OPENING_CUTSCENE.firstParagraphAt,
      ease: "Sine.easeOut"
    });

    this.tweens.add({
      targets: this.paragraphs[1],
      alpha: 1,
      duration: 1000,
      delay: OPENING_CUTSCENE.secondParagraphAt,
      ease: "Sine.easeOut"
    });
  }

  createSkipControl() {
    const boxX = GAME_WIDTH - 70;
    const boxY = GAME_HEIGHT - 40;

    const box = this.add
      .rectangle(boxX, boxY, 116, 38, 0x0a1315, 0.78)
      .setStrokeStyle(2, 0xb8c4a1, 0.8)
      .setDepth(4)
      .setInteractive({ useHandCursor: true });

    const label = this.add
      .text(boxX, boxY, "SKIP", {
        fontFamily: "Arial, sans-serif",
        fontSize: "15px",
        fontStyle: "bold",
        color: "#e9e0c8"
      })
      .setOrigin(0.5)
      .setDepth(4);

    box.on("pointerover", () => {
      box.setFillStyle(0x1b2c2a, 0.94);
      label.setColor("#ffffff");
    });
    box.on("pointerout", () => {
      box.setFillStyle(0x0a1315, 0.78);
      label.setColor("#e9e0c8");
    });
    box.on("pointerdown", () => this.skipCutscene());
  }

  finishNaturally() {
    if (this.isFinishing) {
      return;
    }

    this.outroTween = this.tweens.add({
      targets: this.blackout,
      alpha: 1,
      duration: OPENING_CUTSCENE.outroFade,
      ease: "Sine.easeIn",
      onComplete: () => this.finishCutscene()
    });
  }

  skipCutscene() {
    if (this.isFinishing) {
      return;
    }

    this.blackout.setAlpha(1);
    this.finishCutscene();
  }

  finishCutscene() {
    if (this.isFinishing) {
      return;
    }

    this.isFinishing = true;

    // How long the cutscene actually ran, measured on the game clock. The
    // wall clock is not a reliable measure here because Phaser caps its frame
    // delta, so a slow renderer stretches the cutscene in real time.
    this.timelineElapsed =
      (this.driftTween?.elapsed ?? 0) + (this.outroTween?.elapsed ?? 0);

    this.scene.start("VillageScene");
  }
}

class VillageScene extends Phaser.Scene {
  constructor() {
    super("VillageScene");
  }

  init(data) {
    this.returnToTownHall = data?.returnToTownHall === true;
    this.returnToLighthouse = data?.returnToLighthouse === true;
    this.returnToForest = data?.returnToForest === true;
    this.returnToAbandonedHouse = data?.returnToAbandonedHouse === true;
  }

  create() {
    // World
    this.physics.world.setBounds(0, 0, 2400, 1600);

    // Background — matches the turf base tone so any sliver visible past the
    // world edge blends instead of reading as a flat band.
    this.add
      .rectangle(1200, 800, 2400, 1600, ART_PALETTE.grassMid)
      .setDepth(-10);

    // Shared, seamless ground texture; all buildings and collision bodies stay independent.
    // Suppressed when the Phase 3B turf is present — the legacy SVG texture
    // shows through the new tiles as pale blocks (verified on captures).
    if (this.textures.exists("island-ground") && !this.textures.exists("tile-village-grass-a")) {
      this.add.tileSprite(1200, 800, 2400, 1600, "island-ground")
        .setDepth(-9)
        .setAlpha(0.82);
    }

    // Phase 3B: village pixel-art turf. Three grass variants tile across the
    // world in a deterministic pseudo-random order (LCG, so no column banding),
    // with a salt-meadow drift band along the south coast.
    this.villageGroundArt = [];
    if (this.textures.exists("tile-village-grass-a")) {
      // Phase 3B turf: one seamless tileSprite (integer 2x tileScale, square
      // pixels, no grid seams). A second offset layer was tried to break the
      // repetition, but its rectangular boundary read as a huge colour block
      // on captures — the single texture's clump scatter carries the
      // variation instead.
      // Oversized by one tile margin so camera edge cases never expose the
      // fallback fill beyond the world bounds.
      this.add.tileSprite(1200, 800, 2400 + 192, 1600 + 192, "tile-village-grass-a")
        .setDepth(-8.5)
        .setTileScale(2, 2);
      // A darker sward band low on the map suggesting the coastal meadow.
      // Kept very faint so it reads as tonal variation, never as a stripe.
      this.villageGroundArt.push(
        this.add.rectangle(1200, 1420, 2400, 320, ART_PALETTE.grassDark, 0.1)
          .setDepth(-8.4)
      );
    }

    // Roads
    if (this.textures.exists("tile-village-path")) {
      // Packed-earth roads with grass-edged borders instead of a flat strip.
      // tileSprite keeps the art square (no stretching); the edge tiles sit on
      // the shoulders with the grass fringe facing outward.
      // Roads keep square pixels via tileScale (texture repeats at 2x) —
      // scale/displaySize are left untouched so nothing is stretched.
      this.add.tileSprite(1200, 850, 2400, 176, "tile-village-path")
        .setDepth(-0.95)
        .setTileScale(2, 2);
      this.add.tileSprite(900, 800, 176, 1600, "tile-village-path-v")
        .setDepth(-0.94)
        .setTileScale(2, 2);
      // Grass tufts scattered along the road shoulders (deterministic LCG, so
      // the layout is stable between runs). Fringe strips were tried first but
      // read as hedges and crossed the perpendicular road at the intersection;
      // an irregular tuft scatter softens the road edge without bands.
      let tuftState = 0x2a77;
      const nextTuft = () => {
        tuftState = (tuftState * 1664525 + 1013904223) >>> 0;
        return tuftState / 0x100000000;
      };
      for (let index = 0; index < 60; index += 1) {
        const alongX = nextTuft() * 2400;
        const alongY = nextTuft() * 1600;
        const spots = [
          [alongX, 850 - 100 - nextTuft() * 30],
          [alongX, 850 + 100 + nextTuft() * 30],
          [900 - 100 - nextTuft() * 30, alongY],
          [900 + 100 + nextTuft() * 30, alongY]
        ];
        spots.forEach(([tx, ty]) => {
          if (Math.abs(ty - 850) < 140 && Math.abs(tx - 900) < 140) {
            return; // keep the crossing clear
          }
          addArtSprite(this, "vi-undergrowth", tx, ty, 44, 34, this.artGroundDepth(ty, 34, "vi-undergrowth"));
        });
      }
    } else if (this.textures.exists("island-path")) {
      this.add.tileSprite(1200, 850, 2400, 180, "island-path")
        .setDepth(-1)
        .setAlpha(0.9);
      this.add.tileSprite(900, 800, 180, 1600, "island-path")
        .setDepth(-1)
        .setAlpha(0.9);
      this.add.tileSprite(1200, 850, 2400, 6, "island-path")
        .setDepth(-0.9)
        .setAlpha(0.4)
        .setTint(ART_PALETTE.pathEdge);
    } else {
      this.add.rectangle(1200, 850, 2400, 180, ART_PALETTE.path).setDepth(-1);
      this.add.rectangle(900, 800, 180, 1600, ART_PALETTE.path).setDepth(-1);
      this.add.rectangle(1200, 850, 2400, 6, ART_PALETTE.pathEdge).setDepth(-0.9);
    }

    // Road markings — legacy decoration, hidden under the Phase 3B road art
    // (its pebble/rut texture carries the detail instead).
    if (!this.textures.exists("tile-village-path")) {
      for (let x = 40; x < 2400; x += 100) {
        this.add.rectangle(x, 850, 50, 5, 0xb9a67a).setDepth(-0.99);
      }
    }

    // Buildings
    this.buildings = [];

    this.abandonedHouse = this.createBuilding(
      420,
      420,
      420,
      280,
      "ABANDONED HOUSE"
    );

    this.townHall = this.createBuilding(
      1250,
      400,
      450,
      300,
      "OLD TOWN HALL"
    );

    this.createBuilding(
      1800,
      1050,
      420,
      280,
      "RADIO STATION"
    );

    // Lighthouse
    this.lighthouse = this.createLighthouse(2050, 300);

    // Forest approach
    this.forestEntrance = this.createForestEntrance();

    // Player
    const spawn = this.returnToForest
      ? VILLAGE_FOREST_ENTRANCE
      : this.returnToLighthouse
        ? LIGHTHOUSE_ENTRANCE
      : this.returnToTownHall
        ? TOWN_HALL_ENTRANCE
      : this.returnToAbandonedHouse
        ? ABANDONED_HOUSE_ENTRANCE
        : VILLAGE_START;

    this.player = createPlayer(this, spawn.x, spawn.y);
    this.updatePlayerDepth();

    this.buildings.forEach((building) => {
      this.physics.add.collider(this.player, building);
    });

    // Movement
    createPlayerControls(this);

    // Camera
    this.cameras.main.setBounds(0, 0, 2400, 1600);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setZoom(1.15);
    this.cameras.main.setRoundPixels(true);

    // Interaction
    this.keyCollected = localStorage.getItem("oldKey") === "true";
    this.brassLensCollected = localStorage.getItem("brassLens") === "true";

    // The Old Key and the radio both live in the abandoned house now, so the
    // village no longer spawns a pickup or a field radio of its own.

    this.createRadioStationExterior();
    this.createVillageDressing();

    // UI
    this.createUI();

    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.interactionSystem.addInteractable({
      target: this.abandonedHouse.door,
      // The door of the abandoned house is drawn well above the base of the
      // building, so the player has to stand closer to reach it.
      range: 80,
      prompt: "Press E to enter the abandoned house",
      sfx: "door",
      action: () => {
        startSceneWithFade(this, "AbandonedHouseScene", {
          returnToAbandonedHouse: true
        });
      }
    });

    this.interactionSystem.addInteractable({
      target: this.townHall.door,
      // The drawn threshold sits above the building's base, so the player has
      // to stand closer to the wall to reach it.
      range: 80,
      prompt: () => this.keyCollected
        ? "Press E to enter the Town Hall"
        : "The Town Hall is locked.",
      sfx: "door",
      action: () => {
        if (!this.keyCollected) {
          this.interactionText.setText("The Town Hall is locked.");
          audioDirector.playSfx("locked");
          return;
        }

        startSceneWithFade(this, "TownHallScene");
      }
    });

    this.interactionSystem.addInteractable({
      target: this.lighthouse.entrance,
      range: 110,
      prompt: () => this.brassLensCollected
        ? "The Brass Lens fits perfectly."
        : "The mechanism is completely dark.",
      sfx: "door",
      action: () => {
        if (!this.brassLensCollected) {
          this.interactionText.setText(
            "The mechanism is completely dark."
          );
          audioDirector.playSfx("locked");
          return;
        }

        this.interactionText.setText(
          "The Brass Lens fits perfectly."
        );
        startSceneWithFade(this, "LighthouseScene");
      }
    });

    this.interactionSystem.addInteractable({
      target: this.forestEntrance.sign,
      range: 110,
      prompt: () => localStorage.getItem("lighthouseUpperClueFound") === "true"
        ? "E: Enter Forest"
        : "The forest feels connected to the lighthouse somehow.",
      sfx: "door",
      action: () => {
        if (localStorage.getItem("lighthouseUpperClueFound") !== "true") {
          this.interactionText.setText(
            "The forest feels connected to the lighthouse somehow."
          );
          audioDirector.playSfx("locked");
          return;
        }

        startSceneWithFade(this, "ForestScene");
      }
    });

    this.objectiveText.setText(
      getObjectiveText(this.keyCollected, this.brassLensCollected)
    );

    this.interactionText.setText("");

    createAtmosphere(this);
    audioDirector.setGameplayAmbience("village");
    fadeInSceneOnArrival(this);
  }

  applyWorldState() {
    applyAtmosphere(this);
    updateWorldStateUI(this);
  }

  update() {
    this.handleMovement();
    this.updatePlayerDepth();
    this.handleInteraction();
    this.updateUI();
  }

  worldDepthAt(worldY) {
    return VILLAGE_DEPTH_MIN + worldY * VILLAGE_DEPTH_PER_PIXEL;
  }

  artGroundDepth(centerY, displayHeight, textureKey, extra = 0) {
    const groundFraction = VILLAGE_ART_GROUND[textureKey] ?? 0.5;
    const groundY = centerY + (groundFraction - 0.5) * displayHeight;
    return this.worldDepthAt(groundY) + extra;
  }

  updatePlayerDepth() {
    this.player.setDepth(this.worldDepthAt(this.player.y + VILLAGE_PLAYER_FOOT_OFFSET));
  }

  handleMovement() {
    movePlayer(this);
  }

  handleInteraction() {
    this.interactionSystem.update();
  }

  updateUI() {
    updateInventoryUI(this);
  }

  createBuilding(x, y, width, height, name) {
    const building = this.add.rectangle(
      x,
      y,
      width,
      height,
      0x493f36,
      0
    );

    this.physics.add.existing(building, true);
    this.buildings.push(building);

    const artKey = name === "OLD TOWN HALL"
      ? "building-townhall"
      : name === "RADIO STATION"
        ? this.textures.exists("rs-building")
          ? "rs-building"
          : "building-radio-station"
        : "building-abandoned-house";
    // The building's sorting anchor is the base of its artwork, not its centre.
    const buildingDepth = this.artGroundDepth(y, height, artKey);
    building.setDepth(buildingDepth);
    const buildingArt = addArtSprite(this, artKey, x, y, width, height, buildingDepth);
    if (!buildingArt) {
      building.setFillStyle(0x493f36, 1);
      this.add.rectangle(x, y - height / 2 + 25, width, 50, 0x302a25)
        .setDepth(buildingDepth);
    }

    if (!(name === "RADIO STATION" && buildingArt)) {
      this.add.text(
        x,
        y,
        name,
        {
          fontFamily: "Arial",
          fontSize: "18px",
          color: "#eee6d8",
          fontStyle: "bold"
        }
      ).setOrigin(0.5).setDepth(buildingDepth + 0.1);
    }

    // Door
    const doorAnchor = BUILDING_DOOR_ANCHORS[name] ?? {
      x: width / 2,
      y: height - 30,
      width: 55
    };
    const doorX = x - width / 2 + doorAnchor.x;
    const doorY = y - height / 2 + doorAnchor.y;
    // The artwork already draws the doorway, so the trigger stays invisible and
    // only carries the interaction anchor.
    const door = this.add.rectangle(
      doorX,
      doorY,
      doorAnchor.width,
      12,
      0x1d1815,
      buildingArt ? 0 : 1
    ).setDepth(Math.max(this.worldDepthAt(doorY), buildingDepth + 0.05));

    return { door, art: buildingArt };
  }

  createRadioStationExterior() {
    // Street-level dressing around the station. These props are deliberately
    // decorative and do not touch the building collider.
    [
      ["rs-antenna", 2100, 1000, 80, 180],
      ["rs-crate", 1560, 1205, 48, 48],
      ["rs-crate", 2085, 1210, 48, 48],
      ["rs-notice-board", 1545, 1180, 72, 56],
      ["rs-junction-box", 2038, 1185, 40, 52],
      ["rs-paper-scatter", 1690, 1215, 56, 40],
      ["rs-cable-bundle", 1900, 1220, 92, 23]
    ].forEach(([key, x, y, width, height]) => {
      addArtSprite(
        this,
        key,
        x,
        y,
        width,
        height,
        this.artGroundDepth(y, height, key)
      );
    });
  }

  createVillageDressing() {
    // Phase 3B: non-colliding coastal dressing that ties the scene together.
    // Everything here is decorative — no physics bodies, no interactions.
    const props = [
      // Fence runs framing the approach to the Town Hall.
      ["vi-fence-run", 1080, 700, 96, 64],
      ["vi-fence-run", 1176, 700, 96, 64],
      ["vi-fence-run", 1330, 700, 96, 64],
      ["vi-fence-run", 1426, 700, 96, 64],
      // Shoreline cluster below the lighthouse shelf.
      ["vi-shore-rock", 2180, 700, 46, 32],
      ["vi-shore-rock", 2240, 676, 38, 27],
      ["vi-driftwood", 2120, 730, 56, 22],
      ["vi-buoy", 2265, 725, 28, 40],
      ["vi-rope-coil", 2100, 690, 36, 24],
      // Tidal puddles glinting on the south meadow.
      ["vi-tidal-puddle", 640, 1420, 64, 28],
      ["vi-tidal-puddle", 1420, 1465, 64, 28],
      ["vi-tidal-puddle", 1900, 1390, 64, 28],
      // Working clutter near the radio station and the house.
      ["vi-barrel", 240, 640, 40, 48],
      ["vi-crate", 300, 655, 44, 40],
      ["vi-wheelbarrow", 1490, 930, 64, 40],
      ["vi-notice-board", 1010, 690, 72, 84],
      ["vi-moss-stone", 760, 1080, 40, 28],
      ["vi-moss-stone", 1660, 1150, 40, 28],
      ["vi-undergrowth", 480, 880, 50, 38],
      ["vi-undergrowth", 1580, 1120, 50, 38],
      ["vi-undergrowth", 2280, 1220, 50, 38],
      ["vi-shore-rock", 1120, 1300, 46, 32],
      ["vi-driftwood", 350, 1500, 56, 22]
    ];

    props.forEach(([key, x, y, width, height]) => {
      if (!this.textures.exists(key)) {
        return;
      }
      addArtSprite(
        this,
        key,
        x,
        y,
        width,
        height,
        this.artGroundDepth(y, height, key)
      );
    });

    // A drift of distant gulls above the sea shelf; slow drift animation only.
    if (this.textures.exists("vi-gulls")) {
      const gulls = this.add.image(2050, 430, "vi-gulls").setDepth(-2).setAlpha(0.7);
      const gulls2 = this.add.image(620, 560, "vi-gulls").setDepth(-2).setAlpha(0.55).setFlipX(true);
      this.tweens.add({
        targets: gulls,
        x: "+=90",
        y: "-=24",
        duration: 26000,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut"
      });
      this.tweens.add({
        targets: gulls2,
        x: "-=70",
        y: "+=18",
        duration: 32000,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut"
      });
    }
  }

  createForestEntrance() {
    // Legacy dirt wedge for the forest approach — hidden when the Phase 3B
    // turf is in place so the palette stays coherent.
    if (!this.textures.exists("tile-village-grass-a")) {
      this.add.rectangle(500, 1070, 500, 112, 0x6c543a)
        .setRotation(-0.72)
        .setDepth(-1);
      this.add.rectangle(475, 1080, 490, 56, 0x806448, 0.5)
        .setRotation(-0.72)
        .setDepth(-1);
    }

    const treePositions = [
      [190, 1050], [260, 1010], [500, 1030], [575, 1080],
      [205, 1325], [515, 1360], [590, 1280]
    ];

    const variants = ["tree-canopy-oak", "tree-canopy-pine", "tree-canopy-willow"];

    treePositions.forEach(([x, y], index) => {
      const variant = variants[index % variants.length];
      // Trees sort from the base of the trunk artwork so the canopy occludes
      // the player when they walk behind it.
      const canopyDepth = this.artGroundDepth(y - 15, 148, variant);
      const trunk = this.add.rectangle(x, y + 18, 30, 70, 0x4c3b2e, 0)
        .setDepth(canopyDepth);
      this.physics.add.existing(trunk, true);
      this.buildings.push(trunk);
      const canopy = addArtSprite(this, variant, x, y - 15, 132, 148, canopyDepth);
      if (!canopy) {
        trunk.setFillStyle(0x4c3b2e, 1);
        this.add.ellipse(x, y - 30, 112, 86, index % 2 === 0 ? 0x233b30 : 0x294333)
          .setDepth(canopyDepth);
        this.add.ellipse(x - 18, y - 48, 72, 56, 0x314c37)
          .setDepth(canopyDepth);
      }
    });

    const signDepth = this.artGroundDepth(1192, 92, "sign-forest");
    const signArt = addArtSprite(this, "sign-forest", 455, 1192, 84, 92, signDepth);

    if (!signArt) {
      this.add.rectangle(455, 1192, 72, 88, 0x574632).setDepth(signDepth);
      this.add.rectangle(455, 1192, 60, 76, 0x8a7857).setDepth(signDepth);
    }

    this.add.text(455, 1182, "MYSTERIOUS\nFOREST", {
      fontFamily: "Arial",
      fontSize: "10px",
      color: "#f1e6c8",
      fontStyle: "bold",
      align: "center"
    }).setOrigin(0.5).setDepth(signDepth + 0.1);

    this.add.rectangle(405, 1110, 9, 120, 0x594735)
      .setRotation(-0.72)
      .setDepth(this.worldDepthAt(1110 + 60));
    this.add.rectangle(425, 1116, 9, 74, 0x594735)
      .setRotation(-0.72)
      .setDepth(this.worldDepthAt(1116 + 37));
    addArtSprite(this, "shore-rock", 345, 1195, 46, 32, this.artGroundDepth(1195, 32, "shore-rock"));
    addArtSprite(this, "undergrowth", 530, 1238, 50, 38, this.artGroundDepth(1238, 38, "undergrowth"));

    return {
      sign: this.add.rectangle(455, 1192, 60, 76, 0x8a7857, 0).setDepth(signDepth)
    };
  }

  createLighthouse(x, y) {
    // The lighthouse anchors to the base of its tower structure (the platform
    // it stands on), which sits well below the artwork's vertical centre.
    const lighthouseDepth = this.artGroundDepth(y + 5, 580, "lighthouse-exterior");
    const lighthouseArt = addArtSprite(
      this,
      "lighthouse-exterior",
      x,
      y + 5,
      460,
      580,
      lighthouseDepth
    );
    if (!lighthouseArt) {
      this.add.ellipse(x, y + 205, 440, 170, 0x62635b).setDepth(lighthouseDepth);
      this.add.ellipse(x, y + 205, 390, 135, 0x77776b).setDepth(lighthouseDepth);
      this.add.rectangle(x, y + 290, 90, 190, 0x625f54).setDepth(lighthouseDepth);
      this.add.rectangle(x - 48, y - 70, 12, 335, 0x62665f, 0.8).setDepth(lighthouseDepth);
      this.add.rectangle(x + 48, y - 70, 12, 335, 0x85877d, 0.8).setDepth(lighthouseDepth);
      this.add.rectangle(x, y - 238, 170, 24, 0x565a54).setDepth(lighthouseDepth);
      this.add.rectangle(x, y - 202, 115, 62, 0x494f4b).setDepth(lighthouseDepth);
      this.add.rectangle(x, y - 202, 90, 40, 0x32413e).setDepth(lighthouseDepth);
      this.add.rectangle(x - 30, y - 202, 7, 40, 0xb19a67).setDepth(lighthouseDepth);
      this.add.rectangle(x + 30, y - 202, 7, 40, 0xb19a67).setDepth(lighthouseDepth);
      this.add.circle(x, y - 202, 17, 0xf3d878, 0.75).setDepth(lighthouseDepth);
      this.add.circle(x, y - 202, 9, 0xffffff, 0.95).setDepth(lighthouseDepth);
      this.add.rectangle(x, y - 163, 125, 12, 0x565a54).setDepth(lighthouseDepth);
      this.add.rectangle(x, y + 130, 230, 110, 0x5d625f).setDepth(lighthouseDepth);
      this.add.rectangle(x - 88, y + 130, 8, 94, 0x85877d, 0.8).setDepth(lighthouseDepth);
      this.add.rectangle(x + 88, y + 130, 8, 94, 0x62665f, 0.8).setDepth(lighthouseDepth);
      this.add.rectangle(x, y + 151, 84, 68, 0x292a26).setDepth(lighthouseDepth);
    }

    const tower = this.add.rectangle(x, y - 65, 145, 350, 0x73756c, lighthouseArt ? 0 : 1)
      .setDepth(lighthouseDepth);
    this.physics.add.existing(tower, true);
    this.buildings.push(tower);

    const leftWall = this.add.rectangle(
      x - 76,
      y + 130,
      78,
      100,
      0x5d625f,
      lighthouseArt ? 0 : 1
    ).setDepth(lighthouseDepth);
    const rightWall = this.add.rectangle(
      x + 76,
      y + 130,
      78,
      100,
      0x5d625f,
      lighthouseArt ? 0 : 1
    ).setDepth(lighthouseDepth);
    [leftWall, rightWall].forEach((wall) => {
      this.physics.add.existing(wall, true);
      this.buildings.push(wall);
    });

    const entranceDepth = Math.max(this.worldDepthAt(y + 168), lighthouseDepth + 0.05);
    const entrance = this.add.rectangle(
      x,
      y + 168,
      72,
      48,
      0x30241c
    ).setDepth(entranceDepth);
    this.add.circle(x + 22, y + 168, 4, 0xd4ac62).setDepth(entranceDepth + 0.01);

    if (lighthouseArt) {
      addArtSprite(this, "shore-rock", x - 190, y + 220, 55, 36, this.artGroundDepth(y + 220, 36, "shore-rock"));
      addArtSprite(this, "undergrowth", x + 183, y + 224, 55, 36, this.artGroundDepth(y + 224, 36, "undergrowth"));
    } else {
      this.add.ellipse(x - 190, y + 220, 48, 30, 0x77766b).setDepth(lighthouseDepth);
      this.add.ellipse(x + 183, y + 224, 38, 24, 0x696a61).setDepth(lighthouseDepth);
      this.add.ellipse(x - 145, y + 240, 24, 14, 0x53594f).setDepth(lighthouseDepth);
      this.add.ellipse(x + 145, y + 246, 28, 16, 0x53594f).setDepth(lighthouseDepth);
      for (let index = 0; index < 5; index += 1) {
        const grassX = x - 225 + index * 18;
        this.add.line(0, 0, grassX, y + 185, grassX - 5, y + 168, 0x788064)
          .setLineWidth(3)
          .setDepth(lighthouseDepth);
      }
      this.add.rectangle(x - 240, y + 165, 74, 7, 0x544a3c).setRotation(-0.12)
        .setDepth(lighthouseDepth);
      this.add.rectangle(x - 208, y + 181, 7, 34, 0x554b3c).setRotation(-0.12)
        .setDepth(lighthouseDepth);
      this.add.rectangle(x - 170, y + 160, 7, 24, 0x554b3c).setRotation(0.2)
        .setDepth(lighthouseDepth);
    }

    this.add.text(
      x,
      y + 276,
      "LIGHTHOUSE",
      {
        fontFamily: "Arial",
        fontSize: "20px",
        color: "#eee6d8",
        fontStyle: "bold"
      }
    ).setOrigin(0.5).setDepth(lighthouseDepth + 0.1);

    return { entrance, art: lighthouseArt };
  }

  createUI() {
    createGameUI(this);
  }
}

class TownHallScene extends Phaser.Scene {
  constructor() {
    super("TownHallScene");
  }

  create() {
    ensureGlowTexture(this);
    this.keyCollected = localStorage.getItem("oldKey") === "true";
    this.brassLensCollected = localStorage.getItem("brassLens") === "true";
    this.solidObjects = [];
    this.puzzleSelection = [];
    this.puzzleOpen = false;

    this.physics.world.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Deep architectural backdrop
    this.add.rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
      0x100e0b
    ).setDepth(-10);

    // Detailed polished parquet floor, opening at the foot of the panelling.
    if (this.textures.exists("tile-townhall-floor")) {
      this.add.tileSprite(480, 340, 816, 296, "tile-townhall-floor").setDepth(0);
    } else {
      this.add.rectangle(
        GAME_WIDTH / 2,
        340,
        816,
        296,
        0x354039
      ).setDepth(0);
    }

    // Majestic heraldic town hall runner rug down the central aisle
    if (this.textures.exists("th-rug")) {
      this.rug = this.add.image(480, 320, "th-rug").setDepth(0.4);
    } else {
      this.add.rectangle(480, 320, 390, 150, 0x57473a, 0.85).setDepth(0.4);
      this.add.rectangle(480, 320, 370, 130, 0x665342, 0.7).setDepth(0.4);
    }

    // Scattered municipal records on floor
    if (this.textures.exists("th-scattered-papers")) {
      this.add.image(236, 345, "th-scattered-papers").setDepth(0.5).setAngle(-12);
      this.add.image(744, 258, "th-scattered-papers").setDepth(0.5).setAngle(15);
    }

    // Solid collision walls (exact geometry preserved)
    this.createSolidRectangle(480, 32, 880, 40, 0x514b40, 0);
    this.createSolidRectangle(32, 270, 40, 440, 0x514b40, 0);
    this.createSolidRectangle(928, 270, 40, 440, 0x514b40, 0);
    this.createSolidRectangle(220, 510, 360, 40, 0x514b40, 0);
    this.createSolidRectangle(740, 510, 360, 40, 0x514b40, 0);

    // The full height of the municipal panelling: crown moulding, aged
    // plaster, dado rail, oak wainscot and skirting.
    if (this.textures.exists("tile-townhall-wall")) {
      this.add.tileSprite(480, 128, 864, 128, "tile-townhall-wall").setDepth(1);
    } else {
      this.add.rectangle(480, 128, 864, 128, 0x514b40).setDepth(1);
    }
    if (this.textures.exists("tile-townhall-plank")) {
      this.add.tileSprite(52, 270, 32, 440, "tile-townhall-plank").setDepth(1);
      this.add.tileSprite(908, 270, 32, 440, "tile-townhall-plank").setDepth(1);
      this.add.tileSprite(275, 510, 310, 32, "tile-townhall-plank").setDepth(1);
      this.add.tileSprite(685, 510, 310, 32, "tile-townhall-plank").setDepth(1);
    }
    // Contact shadow where the skirting meets the parquet.
    this.add.rectangle(480, 193, 864, 5, 0x120c08, 0.55).setDepth(1.05);

    // Exposed heavy ceiling timber beam and cross brackets
    if (this.textures.exists("th-beam")) {
      this.add.image(480, 74, "th-beam").setScale(6.8, 1).setDepth(2.2);
      [145, 320, 480, 640, 815].forEach((bx) => {
        this.add.rectangle(bx, 73, 16, 22, 0x362214).setDepth(2.3);
        this.add.rectangle(bx, 85, 12, 4, 0x523620).setDepth(2.3);
        this.add.rectangle(bx, 88, 18, 6, 0x120e0a, 0.4).setDepth(1.2);
      });
    }

    // Arched leaded windows standing on the dado rail above the reception desk.
    if (this.textures.exists("th-window")) {
      this.add.image(400, 114, "th-window").setDepth(1.5);
      this.add.image(560, 114, "th-window").setDepth(1.5);
    } else {
      this.add.rectangle(400, 114, 44, 56, 0x617c7b).setDepth(1.5);
      this.add.rectangle(560, 114, 44, 56, 0x617c7b).setDepth(1.5);
    }

    // Daylight pooling on the parquet in front of each window, with the shaft
    // of light that connects the glass to the floor.
    this.windowLightL = this.add.circle(400, 250, 120, 0xf6d48c, 0.09).setDepth(0.6);
    this.windowLightR = this.add.circle(560, 250, 120, 0xf6d48c, 0.09).setDepth(0.6);
    this.lightShafts = [];
    this.lightShaftMotes = [];
    [400, 560].forEach((wx) => {
      const shaft = this.add.graphics().setDepth(0.55);
      shaft.fillStyle(0xf6e0ac, 0.075);
      shaft.fillPoints(
        [
          { x: wx - 20, y: 86 },
          { x: wx + 20, y: 86 },
          { x: wx + 52, y: 300 },
          { x: wx - 52, y: 300 }
        ],
        true
      );
      this.lightShafts.push(shaft);

      // Dust hanging in the shaft.
      const moteSpots = [
        [wx - 16, 150], [wx + 12, 186], [wx - 24, 224], [wx + 20, 258],
        [wx - 8, 296], [wx + 30, 210], [wx - 30, 176]
      ];
      moteSpots.forEach(([mx, my], index) => {
        const mote = this.add.circle(mx, my, 1.6, 0xffe9b8, 0.14).setDepth(0.65);
        this.lightShaftMotes.push(mote);
        this.tweens.add({
          targets: mote,
          y: my - 48,
          scale: { from: 0.7, to: 1.35 },
          duration: 4200 + index * 320,
          yoyo: true,
          repeat: -1,
          delay: index * 260
        });
      });
    });

    // Brass hurricane wall sconces on the plaster between the furniture.
    this.sconces = [];
    [340, 630].forEach((sx) => {
      if (this.textures.exists("th-sconce")) {
        this.add.image(sx, 110, "th-sconce").setDepth(2.4);
      }
      const glow = this.add.image(sx, 104, "soft-glow")
        .setTint(0xf8c468)
        .setAlpha(0.32)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(2.5);
      this.sconces.push(glow);
    });

    // Heraldic town banner hung on the clear stretch of wall to the east.
    if (this.textures.exists("th-banner")) {
      this.add.image(685, 132, "th-banner").setDepth(2);
    } else {
      this.add.rectangle(685, 132, 56, 96, 0x782024).setDepth(2);
      this.add.rectangle(685, 132, 40, 80, 0xc49a48, 0.5).setDepth(2);
    }

    // Archive shelves (exact solids and positions preserved)
    [145, 815].forEach((x, index) => {
      const shelf = this.createSolidRectangle(x, 205, 105, 190, 0x493c30, 0);
      addArtSprite(this, "prop-shelf", x, 205, 105, 190, 2);
      let art = null;
      if (this.textures.exists("th-shelf")) {
        art = this.add.image(x, 205, "th-shelf").setDisplaySize(112, 192);
      }
      if (index === 0) {
        this.shelfArtL = art;
      } else {
        this.shelfArtR = art;
      }
      shelf.setDepth(1);
    });

    // Grand reception desk (rear table)
    const rearTable = this.createSolidRectangle(480, 175, 230, 85, 0x604936, 0);
    addArtSprite(this, "prop-worktable", 480, 175, 245, 120, 2);
    this.rearDeskArt = null;
    if (this.textures.exists("th-reception-desk")) {
      this.rearDeskArt = this.add.image(480, 175, "th-reception-desk").setDisplaySize(248, 122);
    } else if (this.textures.exists("th-worktable")) {
      this.rearDeskArt = this.add.image(480, 175, "th-worktable").setScale(0.96);
    }
    rearTable.setDepth(1);

    // Council conference table
    const councilTable = this.createSolidRectangle(480, 350, 150, 75, 0x514333, 0);
    addArtSprite(this, "prop-worktable", 480, 350, 168, 94, 2);
    this.councilTableArt = null;
    if (this.textures.exists("th-council-table")) {
      this.councilTableArt = this.add.image(480, 350, "th-council-table").setDisplaySize(176, 98);
    } else if (this.textures.exists("th-worktable")) {
      this.councilTableArt = this.add.image(480, 350, "th-worktable").setScale(0.66);
    }
    councilTable.setDepth(1);

    // Municipal crates
    [355, 605].forEach((x, index) => {
      const crate = this.createSolidRectangle(x, 350, 55, 55, 0x493c30, 0);
      addArtSprite(this, "prop-crate", x, 350, 60, 60, 2);
      let art = null;
      if (this.textures.exists("th-crate")) {
        art = this.add.image(x, 350, "th-crate").setDisplaySize(58, 58);
      }
      if (index === 0) {
        this.crateArtL = art;
      } else {
        this.crateArtR = art;
      }
      crate.setDepth(1);
    });

    // Clue 1: The Old Map
    if (this.textures.exists("th-map")) {
      this.oldMap = this.add.image(275, 112, "th-map").setDepth(3).setDisplaySize(100, 72);
    } else {
      this.oldMap = this.add.rectangle(275, 112, 100, 72, 0x66513a);
      this.add.rectangle(275, 112, 86, 58, 0xd0bd8d);
      this.add.circle(258, 105, 11, 0x8e7449);
      this.add.circle(261, 105, 7, 0xd0bd8d);
      this.add.line(0, 0, 276, 96, 300, 124, 0x83734c).setLineWidth(2);
      this.add.line(0, 0, 300, 124, 254, 128, 0x83734c).setLineWidth(2);
    }
    this.mapGlow = this.add.image(275, 112, "soft-glow")
      .setTint(0xf0c868)
      .setAlpha(0.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.2)
      .setVisible(false);

    // Clue 2: Mayor's Note
    if (this.textures.exists("th-mayor-note")) {
      this.mayorNote = this.add.image(650, 242, "th-mayor-note").setDepth(3).setDisplaySize(64, 48);
    } else {
      this.mayorNote = this.add.rectangle(650, 242, 62, 48, 0xe0d4b5);
      this.add.line(0, 0, 629, 232, 670, 232, 0x786b52).setLineWidth(2);
      this.add.line(0, 0, 629, 242, 665, 242, 0x786b52).setLineWidth(2);
      this.add.line(0, 0, 629, 252, 657, 252, 0x786b52).setLineWidth(2);
    }
    this.noteGlow = this.add.image(650, 242, "soft-glow")
      .setTint(0xf0c868)
      .setAlpha(0.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.2)
      .setVisible(false);

    // Clue 3: Lighthouse Record
    if (this.textures.exists("th-lighthouse-record")) {
      this.lighthouseRecord = this.add.image(275, 278, "th-lighthouse-record").setDepth(3).setDisplaySize(76, 58);
    } else {
      this.lighthouseRecord = this.add.rectangle(275, 278, 76, 58, 0xbbaa80);
      this.add.line(0, 0, 248, 260, 300, 260, 0x766849).setLineWidth(2);
      this.add.line(0, 0, 248, 270, 300, 270, 0x766849).setLineWidth(2);
      this.add.line(0, 0, 248, 280, 286, 280, 0x766849).setLineWidth(2);
    }
    this.recordGlow = this.add.image(275, 278, "soft-glow")
      .setTint(0xf0c868)
      .setAlpha(0.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.2)
      .setVisible(false);

    // Locked Town Archives Vault Cabinet
    this.cabinet = this.createSolidRectangle(
      690,
      360,
      120,
      120,
      0x493729,
      0
    );
    addArtSprite(this, "prop-cabinet", 690, 360, 120, 120, 2);

    if (this.textures.exists("th-cabinet")) {
      this.cabinetArt = this.add.image(690, 360, "th-cabinet").setDepth(4.5).setDisplaySize(124, 124).setVisible(!this.brassLensCollected);
    }
    if (this.textures.exists("th-cabinet-open")) {
      this.cabinetOpenArt = this.add.image(690, 360, "th-cabinet-open").setDepth(4.5).setDisplaySize(124, 124).setVisible(this.brassLensCollected);
    }
    this.cabinetInterior = this.add.rectangle(
      690,
      360,
      100,
      100,
      0x211e18
    ).setDepth(4).setVisible(this.brassLensCollected);
    this.cabinetDoor = this.add.rectangle(
      690,
      360,
      108,
      108,
      0x604832
    ).setDepth(4).setVisible(false);
    this.cabinetOpenDoor = this.add.rectangle(
      624,
      360,
      16,
      98,
      0x604832
    ).setDepth(4).setVisible(this.brassLensCollected);
    this.brassLensVisual = this.add.circle(
      690,
      360,
      15,
      0xd5a943
    ).setDepth(5).setVisible(this.brassLensCollected);

    // The way back out: a framed opening in the south wall with the leaves
    // folded back against the jambs.
    if (this.textures.exists("th-doorway")) {
      this.add.image(480, 510, "th-doorway").setDepth(1.2);
    } else {
      this.add.rectangle(480, 510, 100, 34, 0x080b0c).setDepth(1.1);
      this.add.rectangle(480, 528, 100, 6, 0x6b5f50).setDepth(1.2);
    }

    // Interaction target only; the artwork above carries the read of the door.
    this.exitDoor = this.add.rectangle(
      480,
      510,
      100,
      24,
      0x30241c,
      0
    );
    this.add.circle(512, 508, 4, 0xd4ac62).setDepth(1.3);

    // Tall furniture is sorted by the player's footing so the hall keeps a
    // believable sense of depth as the player walks the room.
    this.depthSortedFurniture = [];
    const trackFurniture = (sprite, baseY, depth) => {
      if (!sprite) {
        return;
      }
      sprite.setDepth(depth);
      this.depthSortedFurniture.push({ sprite, baseY, depth });
    };
    trackFurniture(this.shelfArtL, 301, 4);
    trackFurniture(this.shelfArtR, 301, 4);
    trackFurniture(this.rearDeskArt, 236, 4);
    trackFurniture(this.councilTableArt, 399, 4);
    trackFurniture(this.crateArtL, 379, 4);
    trackFurniture(this.crateArtR, 379, 4);
    trackFurniture(this.cabinetArt, 422, 4.5);
    trackFurniture(this.cabinetOpenArt, 422, 4.5);

    this.player = createPlayer(this, 480, 445);
    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });

    createPlayerControls(this);

    this.cameras.main.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    // Warm lamplight interior: the shared wash leans brown and the vignette
    // closes in, so the hall feels lit from within rather than open sky.
    this.atmospherePalette = {
      normalWashColor: 0x201b15,
      lightWashColor: 0xf1cfa3,
      normalWashAlphaScale: 1.26,
      lightWashAlphaScale: 1.42,
      vignetteAlphaScale: 1.18
    };
    createAtmosphere(this);

    createGameUI(this);
    this.objectiveText.setText(
      getObjectiveText(this.keyCollected, this.brassLensCollected)
    );
    this.createPuzzleMessage();
    this.createCombinationInterface();

    this.puzzleKeys = this.input.keyboard.addKeys({
      ONE: Phaser.Input.Keyboard.KeyCodes.ONE,
      TWO: Phaser.Input.Keyboard.KeyCodes.TWO,
      THREE: Phaser.Input.Keyboard.KeyCodes.THREE,
      ESC: Phaser.Input.Keyboard.KeyCodes.ESC
    });
    this.lightShiftKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L);

    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.interactionSystem.addInteractable({
      target: this.exitDoor,
      range: 80,
      prompt: "Press E to leave the Town Hall",
      sfx: "door",
      action: () => {
        startSceneWithFade(this, "VillageScene", { returnToTownHall: true });
      }
    });

    this.registerClue(
      this.oldMap,
      "Press E to inspect the old map",
      "The map marks the Moon as the first seal."
    );
    this.registerClue(
      this.mayorNote,
      "Press E to inspect the mayor's note",
      "The mayor wrote that the Eye follows the Moon."
    );
    this.registerClue(
      this.lighthouseRecord,
      "Press E to inspect the lighthouse record",
      "The record says the Lighthouse is the final seal."
    );

    this.interactionSystem.addInteractable({
      target: this.cabinet,
      range: 100,
      prompt: "Press E to inspect the locked cabinet",
      isAvailable: () => !this.brassLensCollected,
      sfx: "locked",
      action: () => this.openCombinationInterface()
    });

    this.applyTownHallWorldState();

    audioDirector.setGameplayAmbience("townhall");
    fadeInSceneOnArrival(this);
  }

  applyTownHallWorldState() {
    const lightShifted = worldState.current === WORLD_STATES.LIGHT;
    this.mapGlow?.setVisible(lightShifted);
    this.noteGlow?.setVisible(lightShifted);
    this.recordGlow?.setVisible(lightShifted);
    this.windowLightL?.setAlpha(lightShifted ? 0.22 : 0.09);
    this.windowLightR?.setAlpha(lightShifted ? 0.22 : 0.09);
    this.sconces?.forEach((s) => s.setAlpha(lightShifted ? 0.48 : 0.32));
    this.lightShafts?.forEach((shaft) => shaft.setAlpha(lightShifted ? 1.35 : 0.55));
    this.lightShaftMotes?.forEach((mote) => mote.setAlpha(lightShifted ? 0.34 : 0.14));
    applyAtmosphere(this);
    updateWorldStateUI(this);
  }

  handleLightShift() {
    if (!this.lightShiftKey || !Phaser.Input.Keyboard.JustDown(this.lightShiftKey)) {
      return;
    }
    if (puzzleInputActive) {
      return;
    }
    toggleLightShift();
    this.applyTownHallWorldState();
  }

  update() {
    if (this.puzzleOpen) {
      this.handleCombinationInput();
    } else {
      this.handleLightShift();
      movePlayer(this);
      this.interactionSystem.update();
    }

    this.sortFurnitureByDepth();
    updateInventoryUI(this);
  }

  sortFurnitureByDepth() {
    if (!this.depthSortedFurniture?.length || !this.player) {
      return;
    }
    const playerFront = this.player.y + 16;
    this.depthSortedFurniture.forEach(({ sprite, baseY, depth }) => {
      sprite.setDepth(playerFront < baseY ? depth + 10 : depth);
    });
  }

  registerClue(target, prompt, message) {
    this.interactionSystem.addInteractable({
      target,
      range: 90,
      prompt,
      sfx: "clue",
      action: () => this.showPuzzleMessage(message)
    });
  }

  createPuzzleMessage() {
    // Phase 3A: panels share one translucent sea-glass plate instead of the
    // solid black blocks that parked flat rectangles over every scene.
    this.puzzleMessage = this.add.text(
      GAME_WIDTH / 2,
      105,
      "",
      {
        fontFamily: "Arial",
        fontSize: "16px",
        color: "#f1e6c8",
        backgroundColor: "#101614cc",
        padding: { left: 12, right: 12, top: 8, bottom: 8 },
        wordWrap: { width: 760 }
      }
    )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(110)
      .setVisible(false);
  }

  showPuzzleMessage(message) {
    if (this.dialogueController) {
      this.dialogueController.show(message);
      return;
    }
    this.messageTimer?.remove(false);
    this.puzzleMessage.setText(message).setVisible(true);
    this.messageTimer = this.time.delayedCall(3500, () => {
      this.puzzleMessage.setVisible(false);
    });
  }

  createCombinationInterface() {
    // The town hall camera can never scroll (its bounds match the viewport),
    // so anchoring the modal to the screen renders identically while keeping
    // it above the HUD, which now draws from its own camera.
    this.puzzleOverlay = this.add.container(0, 0)
      .setScrollFactor(0)
      .setDepth(200)
      .setVisible(false);

    const shade = this.add.rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
      0x000000,
      0.78
    ).setInteractive();

    const panel = this.add.rectangle(
      GAME_WIDTH / 2,
      300,
      720,
      330,
      0x202722
    ).setStrokeStyle(2, 0x9b8356);

    const title = this.add.text(
      GAME_WIDTH / 2,
      190,
      "CABINET COMBINATION",
      {
        fontFamily: "Arial",
        fontSize: "22px",
        color: "#f1e6c8",
        fontStyle: "bold"
      }
    ).setOrigin(0.5);

    this.puzzleProgressText = this.add.text(
      GAME_WIDTH / 2,
      238,
      "",
      {
        fontFamily: "Arial",
        fontSize: "17px",
        color: "#c9d3cc"
      }
    ).setOrigin(0.5);

    this.puzzleStatusText = this.add.text(
      GAME_WIDTH / 2,
      270,
      "",
      {
        fontFamily: "Arial",
        fontSize: "16px",
        color: "#e2b875"
      }
    ).setOrigin(0.5);

    const buttons = [
      { symbol: "MOON", x: 280, hint: "1" },
      { symbol: "EYE", x: 480, hint: "2" },
      { symbol: "LIGHTHOUSE", x: 680, hint: "3" }
    ];

    const children = [shade, panel, title, this.puzzleProgressText, this.puzzleStatusText];

    buttons.forEach(({ symbol, x, hint }) => {
      const button = this.add.rectangle(x, 340, 170, 76, 0x514333)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(x, 340, `${symbol} (${hint})`, {
        fontFamily: "Arial",
        fontSize: "16px",
        color: "#f1e6c8",
        fontStyle: "bold"
      }).setOrigin(0.5);

      button.on("pointerdown", () => this.selectPuzzleSymbol(symbol));
      children.push(button, label);
    });

    const instructions = this.add.text(
      GAME_WIDTH / 2,
      425,
      "Select three symbols in order. Press ESC to close.",
      {
        fontFamily: "Arial",
        fontSize: "15px",
        color: "#c9d3cc"
      }
    ).setOrigin(0.5);
    children.push(instructions);

    this.puzzleOverlay.add(children);
    this.updatePuzzleProgress();
  }

  openCombinationInterface() {
    this.puzzleSelection = [];
    this.puzzleOpen = true;
    puzzleInputActive = true;
    this.player.body.setVelocity(0, 0);
    this.interactionText.setText("");
    this.puzzleStatusText.setText("");
    this.updatePuzzleProgress();
    this.puzzleOverlay.setVisible(true);
  }

  handleCombinationInput() {
    if (Phaser.Input.Keyboard.JustDown(this.puzzleKeys.ESC)) {
      this.closeCombinationInterface();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.puzzleKeys.ONE)) {
      this.selectPuzzleSymbol("MOON");
    } else if (Phaser.Input.Keyboard.JustDown(this.puzzleKeys.TWO)) {
      this.selectPuzzleSymbol("EYE");
    } else if (Phaser.Input.Keyboard.JustDown(this.puzzleKeys.THREE)) {
      this.selectPuzzleSymbol("LIGHTHOUSE");
    }
  }

  selectPuzzleSymbol(symbol) {
    if (!this.puzzleOpen) {
      return;
    }

    this.puzzleSelection.push(symbol);
    this.puzzleStatusText.setText("");
    this.updatePuzzleProgress();

    if (this.puzzleSelection.length < CABINET_COMBINATION.length) {
      return;
    }

    const isCorrect = this.puzzleSelection.every(
      (selectedSymbol, index) => selectedSymbol === CABINET_COMBINATION[index]
    );

    if (isCorrect) {
      this.unlockCabinet();
      return;
    }

    this.puzzleSelection = [];
    this.puzzleStatusText.setText("The mechanism rejects the combination.");
    this.updatePuzzleProgress();
    audioDirector.playSfx("failure");
  }

  updatePuzzleProgress() {
    if (!this.puzzleProgressText) {
      return;
    }

    const entered = this.puzzleSelection.length > 0
      ? this.puzzleSelection.join(" -> ")
      : "-";

    this.puzzleProgressText.setText(`Entered: ${entered}`);
  }

  closeCombinationInterface() {
    this.puzzleOpen = false;
    puzzleInputActive = false;
    this.puzzleOverlay.setVisible(false);
  }

  unlockCabinet() {
    if (this.brassLensCollected) {
      this.closeCombinationInterface();
      return;
    }

    this.brassLensCollected = true;
    localStorage.setItem("brassLens", "true");
    this.cabinetArt?.setVisible(false);
    this.cabinetOpenArt?.setVisible(true);
    this.cabinetDoor.setVisible(false);
    this.cabinetInterior.setVisible(true);
    this.cabinetOpenDoor.setVisible(true);
    this.brassLensVisual.setVisible(true);
    this.objectiveText.setText(
      getObjectiveText(this.keyCollected, this.brassLensCollected)
    );
    updateInventoryUI(this);
    this.closeCombinationInterface();
    this.showPuzzleMessage("The cabinet opens. You found the Brass Lens.");
    audioDirector.playSfx("pickup");
  }

  createSolidRectangle(x, y, width, height, color, alpha = 1) {
    const solid = this.add.rectangle(x, y, width, height, color, alpha);

    this.physics.add.existing(solid, true);
    this.solidObjects.push(solid);

    return solid;
  }
}

// The abandoned house interior. The room fills one screen the way the Town
// Hall does, but it is laid out differently: a hall with the keeper's
// portrait on the north wall, and a storage nook behind a half collapsed
// partition on the east side.
const HOUSE_ROOM = Object.freeze({
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  floorLeft: 80,
  floorRight: 912,
  floorTop: 102,
  floorBottom: 510,
  partitionLeft: 672,
  partitionRight: 704,
  partitionBottom: 342,
  doorLeft: 432,
  doorRight: 512,
  playerSpawn: { x: 472, y: 486 }
});

// House world-depth sorting. Props are ordered by the world Y of their ground
// contact point, so the player passes in front of and behind the furniture.
const HOUSE_DEPTH_MIN = 5;
const HOUSE_DEPTH_PER_PIXEL = 0.02;
const HOUSE_PLAYER_FOOT_OFFSET = 18;

const HOUSE_PAINTING_TITLE = "A Painting Left Behind";
const HOUSE_PAINTING_CAPTION =
  "A small painting hangs on the weathered wall. Despite the dust surrounding it, the frame has been carefully preserved.\n\nCreated by Joyson D'Souza — Developer of The Last Lighthouse.";
const HOUSE_NOTE_TEXT =
  "The tower keeps the old order: the moon first, the eye after the moon, the tower last. I copied it into the portrait so the next keeper would not have to ask the hall twice. I left the old key on the table and the radio in the nook. - R.";
const HOUSE_LANTERN_TEXT =
  "The wick is still alight after all this time and the glass is warm to the touch. Nobody has come in to feed it.";
const HOUSE_HOOK_TEXT =
  "An empty iron hook with a thin ring of clean paint where something hung for years.";
const HOUSE_LIGHT_TEXT =
  "The paint lifts. The three marks answer the light, the same order as the hall taught.";
const HOUSE_DARK_TEXT =
  "The paint settles back. The room is as dim as it was.";

class AbandonedHouseScene extends Phaser.Scene {
  constructor() {
    super("AbandonedHouseScene");
  }

  init(data) {
    this.returnToAbandonedHouse = data?.returnToAbandonedHouse === true;
  }

  create() {
    this.keyCollected = localStorage.getItem("oldKey") === "true";
    this.brassLensCollected = localStorage.getItem("brassLens") === "true";
    this.solidObjects = [];
    this.paintingInspected = false;

    this.physics.world.setBounds(0, 0, HOUSE_ROOM.width, HOUSE_ROOM.height);

    ensureGlowTexture(this);

    this.createHouseBackground();
    this.createHouseFloor();
    this.createHouseWalls();
    this.createHouseDoorway();
    this.createHouseProps();

    this.player = createPlayer(this, HOUSE_ROOM.playerSpawn.x, HOUSE_ROOM.playerSpawn.y);
    this.updatePlayerDepth();

    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });

    createPlayerControls(this);

    this.cameras.main.setBounds(0, 0, HOUSE_ROOM.width, HOUSE_ROOM.height);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    // The house is a stopped room: the shared wash leans cold and the
    // vignette closes in, so it never reads like the Town Hall's warm hall.
    this.atmospherePalette = {
      normalWashColor: 0x16222a,
      lightWashColor: 0xe6d2a6,
      normalWashAlphaScale: 1.32,
      lightWashAlphaScale: 1.16,
      vignetteAlphaScale: 1.28
    };
    createAtmosphere(this);

    createGameUI(this);
    this.objectiveText.setText(this.getHouseObjective());
    this.createHouseNotePanel();

    this.lightShiftKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L);

    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.inspectionPanel = createInspectionPanel(this, {
      title: HOUSE_PAINTING_TITLE,
      textureKey: "ah-painting",
      caption: HOUSE_PAINTING_CAPTION
    });

    this.createHouseInteractions();

    this.applyHouseWorldState();

    audioDirector.setGameplayAmbience("house");
    fadeInSceneOnArrival(this);
  }

  getHouseObjective() {
    const storyComplete = getStoryCompleteObjective();
    if (storyComplete) {
      return storyComplete;
    }

    return "Objective: Search the abandoned house for clues about the lighthouse. Press L to shift the light.";
  }

  houseDepthAt(worldY) {
    return HOUSE_DEPTH_MIN + worldY * HOUSE_DEPTH_PER_PIXEL;
  }

  updatePlayerDepth() {
    const depth = this.houseDepthAt(this.player.y + HOUSE_PLAYER_FOOT_OFFSET);
    this.player.setDepth(depth);
    this.player.playerShadow?.setDepth(depth - 0.05);
  }

  addHouseArt(textureKey, x, y, depth) {
    if (!this.textures.exists(textureKey)) {
      return null;
    }

    return this.add.image(x, y, textureKey).setDepth(depth);
  }

  createHouseSolid(x, y, width, height) {
    const body = this.add.rectangle(x, y, width, height, 0x241d17, 0);
    this.physics.add.existing(body, true);
    this.solidObjects.push(body);
    return body;
  }

  createHouseBackground() {
    this.add
      .rectangle(
        HOUSE_ROOM.width / 2,
        HOUSE_ROOM.height / 2,
        HOUSE_ROOM.width,
        HOUSE_ROOM.height,
        0x0d1012
      )
      .setDepth(-20);
  }

  createHouseFloor() {
    const hallWidth = HOUSE_ROOM.partitionRight - HOUSE_ROOM.floorLeft;
    const nookWidth = HOUSE_ROOM.floorRight - HOUSE_ROOM.partitionRight;
    const floorHeight = HOUSE_ROOM.floorBottom - HOUSE_ROOM.floorTop;

    if (this.textures.exists("tile-abandoned-floor")) {
      this.add
        .tileSprite(
          HOUSE_ROOM.floorLeft + hallWidth / 2,
          HOUSE_ROOM.floorTop + floorHeight / 2,
          hallWidth,
          floorHeight,
          "tile-abandoned-floor"
        )
        .setDepth(0);
      this.add
        .tileSprite(
          HOUSE_ROOM.partitionRight + nookWidth / 2,
          HOUSE_ROOM.floorTop + floorHeight / 2,
          nookWidth,
          floorHeight,
          "tile-abandoned-floor"
        )
        .setDepth(0);
    } else {
      this.add
        .rectangle(
          HOUSE_ROOM.floorLeft + hallWidth / 2,
          HOUSE_ROOM.floorTop + floorHeight / 2,
          hallWidth,
          floorHeight,
          0x2c2823
        )
        .setDepth(0);
      this.add
        .rectangle(
          HOUSE_ROOM.partitionRight + nookWidth / 2,
          HOUSE_ROOM.floorTop + floorHeight / 2,
          nookWidth,
          floorHeight,
          0x2c2823
        )
        .setDepth(0);
    }

    // A threadbare runner leads from the doorway to the portrait wall and
    // breaks up the repeated boards without blocking the walkable route.
    this.rug = this.addHouseArt("ah-rug", 480, 352, 0.62);

    // Boards that gave way with the roof.
    if (this.textures.exists("tile-abandoned-floor-broken")) {
      [
        [248, 208],
        [522, 432],
        [648, 296],
        [886, 468],
        [858, 214]
      ].forEach(([x, y]) => {
        this.add.image(x, y, "tile-abandoned-floor-broken").setDepth(0.5);
      });
    }
  }

  addWallBand(x, y, width, height, textureKey, fallbackColor) {
    if (this.textures.exists(textureKey)) {
      this.add.tileSprite(x, y, width, height, textureKey).setDepth(1);
    } else {
      this.add.rectangle(x, y, width, height, fallbackColor).setDepth(1);
    }

    return this.createHouseSolid(x, y, width, height);
  }

  createHouseWalls() {
    const plankKey = "tile-abandoned-plank";
    const plasterKey = "tile-abandoned-plaster";
    const wallColor = 0x2b241d;

    // North wall in plaster: it is the wall the portrait hangs on. It sits
    // just below the status bar so the portrait is never hidden by the HUD.
    this.addWallBand(480, 86, 928, 32, plasterKey, wallColor);
    // West wall in plank: it is thicker because it carries the boarded window.
    this.addWallBand(48, 290, 64, 440, plankKey, wallColor);
    // East wall in plank.
    this.addWallBand(928, 290, 32, 440, plankKey, wallColor);
    // South wall in plank, split around the open doorway.
    this.addWallBand(224, 526, 416, 32, plankKey, wallColor);
    this.addWallBand(728, 526, 432, 32, plankKey, wallColor);
    // The collapsed partition that splits the storage nook off the hall.
    this.addWallBand(688, 222, 32, 240, plankKey, wallColor);

    // A darker skirting line where the walls meet the floor.
    this.add.rectangle(480, 100, 928, 5, 0x1b1712, 0.55).setDepth(1.1);
  }

  createHouseDoorway() {
    // The open doorway back to the village.
    this.add.rectangle(472, 526, 80, 32, 0x080b0c).setDepth(1.1);
    this.add.rectangle(472, 522, 64, 22, 0x8fb3c9, 0.1).setDepth(1.2);
    // The door itself hangs off a single hinge.
    this.add.rectangle(438, 520, 11, 26, 0x4a3a2b).setDepth(1.3).setAngle(-7);
    this.add.rectangle(434, 510, 13, 5, 0x5d4834).setDepth(1.4);

    this.exitDoor = this.add.rectangle(472, 516, 78, 26, 0x1b1712, 0).setDepth(2);
  }

  createHouseProps() {
    // The boarded window on the west wall, and the moonlight it lets in.
    this.addHouseArt("ah-window", 48, 220, 1.5);
    this.createHouseMoonlight();

    // The keeper's portrait on the north wall.
    this.painting = this.addHouseArt("ah-painting", 280, 118, 3);
    // A faint halo keeps the portrait readable in the dim room so the player
    // knows there is something to walk up to.
    this.paintingHalo = this.add
      .image(280, 118, "soft-glow")
      .setTint(0x8c7a55)
      .setAlpha(0.16)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(2.9);
    this.paintingGlow = this.add
      .image(280, 118, "soft-glow")
      .setTint(0xf6d79a)
      .setAlpha(0.26)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.1)
      .setVisible(false);

    // Cobwebs in the ceiling corners.
    this.addHouseArt("ah-cobweb", 100, 120, 2.6);
    this.addHouseArt("ah-cobweb", 884, 120, 2.6);

    // Corner posts where the walls meet.
    this.addHouseArt("ah-corner", 92, 108, 2.5);
    this.addHouseArt("ah-corner", 900, 108, 2.5);
    this.addHouseArt("ah-corner", 92, 496, 2.5);
    this.addHouseArt("ah-corner", 900, 496, 2.5);

    // The long table along the west wall.
    this.addHouseArt("ah-table", 250, 300, this.houseDepthAt(332));
    this.createHouseSolid(250, 302, 118, 52);

    // The keeper's note, left on the table.
    this.letter = this.addHouseArt("ah-letter", 216, 282, this.houseDepthAt(332) + 0.2);

    // A chair that has been knocked over and never stood up again.
    this.addHouseArt("ah-chair", 352, 392, this.houseDepthAt(412));

    // A shelf pushed up against the partition.
    this.addHouseArt("ah-shelf", 616, 210, this.houseDepthAt(274));
    this.createHouseSolid(616, 214, 88, 116);

    // Crates stacked in the nook.
    this.addHouseArt("ah-crate", 760, 400, this.houseDepthAt(424));
    this.createHouseSolid(760, 400, 44, 44);
    this.addHouseArt("ah-crate", 800, 396, this.houseDepthAt(420));
    this.createHouseSolid(800, 396, 44, 44);
    this.addHouseArt("ah-crate", 760, 352, this.houseDepthAt(376));

    // The keeper's lantern, still burning.
    this.addHouseArt("ah-lantern", 856, 452, this.houseDepthAt(468));
    this.lanternGlow = this.add
      .image(856, 452, "soft-glow")
      .setTint(0xf6c477)
      .setAlpha(0.34)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(this.houseDepthAt(468) + 0.1);

    // Damp bloom and a hairline crack on the north wall.
    this.addHouseArt("ah-wall-stain", 602, 120, 2.4);

    // The skirting has been gnawed through at the foot of the south wall.
    this.addHouseArt("ah-mouse-hole", 604, 518, 2.6);

    // Swept-into-the-corner debris and a stack of swollen books.
    this.debris = this.addHouseArt("ah-debris", 394, 474, this.houseDepthAt(496));
    this.debrisNook = this.addHouseArt("ah-debris", 838, 322, this.houseDepthAt(340));
    this.books = this.addHouseArt("ah-books", 582, 438, this.houseDepthAt(460));

    // An empty hook by the wall.
    this.hook = this.addHouseArt("ah-hook", 86, 420, 3);

    this.createHouseDamageDetails();
  }

  createHouseDamageDetails() {
    // Hairline cracks crawling up the tall side walls and across the boards.
    const cracks = this.add.graphics().setDepth(1.15);
    cracks.lineStyle(1, 0x120e0a, 0.55);
    const crack = (points) => {
      cracks.beginPath();
      cracks.moveTo(points[0][0], points[0][1]);
      points.slice(1).forEach(([x, y]) => cracks.lineTo(x, y));
      cracks.strokePath();
    };
    crack([[74, 196], [66, 224], [78, 250], [70, 284], [82, 312]]);
    crack([[918, 240], [928, 268], [920, 296], [932, 328]]);
    crack([[300, 468], [318, 478], [332, 470], [352, 484]]);

    // Sagging roof beams just above the north wall.
    const beams = this.add.graphics().setDepth(2.2);
    beams.fillStyle(0x171009, 0.9);
    beams.fillPoints(
      [{ x: 104, y: 60 }, { x: 246, y: 68 }, { x: 246, y: 80 }, { x: 104, y: 72 }],
      true
    );
    beams.fillPoints(
      [{ x: 704, y: 68 }, { x: 858, y: 60 }, { x: 858, y: 72 }, { x: 704, y: 80 }],
      true
    );

    // Faint cobweb strands in the upper corners.
    const webs = this.add.graphics().setDepth(2.55);
    webs.lineStyle(1, 0xcfd8d0, 0.14);
    const web = (x, y, dir) => {
      for (let i = 1; i <= 3; i += 1) {
        webs.beginPath();
        webs.moveTo(x, y);
        webs.lineTo(x + dir * i * 14, y + i * 10);
        webs.strokePath();
        webs.beginPath();
        webs.moveTo(x, y);
        webs.lineTo(x + dir * i * 10, y + i * 16);
        webs.strokePath();
      }
    };
    web(96, 74, 1);
    web(864, 74, -1);
  }

  createHouseMoonlight() {
    const shaft = this.add.graphics().setDepth(1.2);
    shaft.fillStyle(0x9fc0d8, 0.18);
    shaft.fillPoints(
      [
        { x: 80, y: 196 },
        { x: 112, y: 196 },
        { x: 330, y: 470 },
        { x: 248, y: 470 }
      ],
      true
    );
    this.moonShaft = shaft;

    // Dust hanging in the shaft.
    this.motes = [];
    const moteSpots = [
      [110, 230], [150, 250], [170, 300], [200, 340], [230, 380],
      [260, 420], [290, 450], [250, 440], [300, 468], [140, 290]
    ];

    moteSpots.forEach(([x, y], index) => {
      const mote = this.add.circle(x, y, 1.6, 0xdce9f5, 0.5).setDepth(2.2);
      this.motes.push(mote);

      this.tweens.add({
        targets: mote,
        y: y - 54,
        alpha: 0.12,
        duration: 4200 + index * 320,
        yoyo: true,
        repeat: -1,
        delay: index * 260
      });
    });
  }

  createHouseNotePanel() {
    this.houseNoteText = this.add
      .text(GAME_WIDTH / 2, 452, "", {
        fontFamily: "Arial",
        fontSize: "14px",
        color: "#d9e0d2",
        backgroundColor: "#101614cc",
        padding: {
          left: 14,
          right: 14,
          top: 10,
          bottom: 10
        },
        align: "center",
        lineSpacing: 4,
        wordWrap: { width: 700 }
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(96)
      .setVisible(false);
  }

  showHouseNote(text) {
    this.houseNoteText.setText(text).setVisible(true);
  }

  createHouseInteractions() {
    this.interactionSystem.addInteractable({
      target: this.painting,
      range: 90,
      prompt: "Press E to inspect the painting",
      sfx: "discovery",
      action: () => {
        this.paintingInspected = true;
        this.inspectionPanel.open();
      }
    });

    if (this.hook) {
      this.interactionSystem.addInteractable({
        target: this.hook,
        range: 74,
        prompt: "Press E to inspect the empty hook",
        sfx: "discovery",
        action: () => {
          this.showHouseNote(HOUSE_HOOK_TEXT);
        }
      });
    }

    this.interactionSystem.addInteractable({
      target: this.letter,
      range: 80,
      prompt: "Press E to read the keeper's note",
      sfx: "discovery",
      action: () => {
        this.showHouseNote(HOUSE_NOTE_TEXT);
      }
    });

    this.interactionSystem.addInteractable({
      target: this.lanternGlow,
      range: 80,
      prompt: "Press E to look into the lantern",
      sfx: "discovery",
      action: () => {
        this.showHouseNote(HOUSE_LANTERN_TEXT);
      }
    });

    // The Old Key now rests on the long table below the keeper's note.
    if (!this.keyCollected) {
      const keyDepth = this.houseDepthAt(324) + 0.2;
      this.oldKey = this.add.circle(232, 288, 9, 0xf5c542).setDepth(keyDepth);
      this.oldKeyArt = addArtSprite(this, "item-old-key", 232, 288, 40, 20, keyDepth);
      if (this.oldKeyArt) {
        this.oldKey.setAlpha(0);
      }

      this.interactionSystem.addInteractable({
        target: this.oldKey,
        range: 84,
        prompt: "Press E to pick up the Old Key",
        sfx: "pickup",
        action: () => {
          this.keyCollected = true;
          this.oldKey.setVisible(false);
          this.oldKeyArt?.setVisible(false);
          localStorage.setItem("oldKey", "true");
          this.objectiveText.setText(this.getHouseObjective());
          this.interactionText.setText("You found the Old Key.");
        }
      });
    }

    // The radio sits on top of the stacked crates in the storage nook.
    const radioDepth = this.houseDepthAt(384);
    this.radio = this.add.rectangle(770, 356, 70, 45, 0x594f42, 0).setDepth(radioDepth);
    const radioArt = addArtSprite(this, "prop-radio", 770, 356, 84, 63, radioDepth);
    if (!radioArt) {
      this.radio.setFillStyle(0x594f42, 1);
    }

    this.interactionSystem.addInteractable({
      target: this.radio,
      range: 92,
      prompt: "Press E to inspect the radio",
      sfx: "discovery",
      action: () => {
        this.showHouseNote("The radio suddenly crackles to life...");
      }
    });

    this.interactionSystem.addInteractable({
      target: this.exitDoor,
      range: 90,
      prompt: "Press E to leave the house",
      sfx: "door",
      action: () => {
        startSceneWithFade(this, "VillageScene", { returnToAbandonedHouse: true });
      }
    });
  }

  applyHouseWorldState() {
    const lightShifted = worldState.current === WORLD_STATES.LIGHT;

    this.paintingGlow?.setVisible(lightShifted);
    this.paintingHalo?.setAlpha(lightShifted ? 0.26 : 0.14);
    this.moonShaft?.setAlpha(lightShifted ? 1 : 0.45);
    this.lanternGlow?.setAlpha(lightShifted ? 0.46 : 0.34);
    this.motes?.forEach((mote) => mote.setAlpha(lightShifted ? 0.9 : 0.5));

    applyAtmosphere(this);
    updateWorldStateUI(this);
  }

  handleLightShift() {
    if (!Phaser.Input.Keyboard.JustDown(this.lightShiftKey)) {
      return;
    }

    if (puzzleInputActive) {
      return;
    }

    toggleLightShift();
    this.applyHouseWorldState();
    this.showHouseNote(
      worldState.current === WORLD_STATES.LIGHT ? HOUSE_LIGHT_TEXT : HOUSE_DARK_TEXT
    );
  }

  handleInspectionInput() {
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      this.inspectionPanel.close();
    }
  }

  update() {
    if (this.inspectionPanel?.isOpen) {
      this.handleInspectionInput();
      updateInventoryUI(this);
      return;
    }

    movePlayer(this);
    this.updatePlayerDepth();
    this.handleLightShift();
    this.interactionSystem.update();
    updateInventoryUI(this);
  }
}

class LighthouseScene extends Phaser.Scene {
  constructor() {
    super("LighthouseScene");
  }

  init(data) {
    this.returnFromUpper = data?.returnFromUpper === true;
    this.fromObservatory = data?.fromObservatory === true;
    this.devCheatBypass = data?.devCheatBypass === true;
  }

  create() {
    if (
      this.fromObservatory
      && localStorage.getItem("observatoryMysteryPuzzleSolved") !== "true"
    ) {
      this.scene.start("ObservatoryScene");
      return;
    }

    this.keyCollected = localStorage.getItem("oldKey") === "true";
    this.brassLensCollected = localStorage.getItem("brassLens") === "true";
    this.lightPuzzleSolved =
      localStorage.getItem("lighthouseLightPuzzleSolved") === "true";
    this.observatoryMysteryPuzzleSolved =
      localStorage.getItem("observatoryMysteryPuzzleSolved") === "true";
    this.mainStoryCompleted = localStorage.getItem("mainStoryCompleted") === "true";
    // The anchored bearing is kept, so a reload does not force the player to
    // anchor it a second time.
    this.foundationAlignmentStage = this.mainStoryCompleted
      ? 2
      : localStorage.getItem("lighthouseFoundationAnchored") === "true"
        ? 1
        : 0;
    this.lensBlockedMessage = "";
    this.solidObjects = [];

    this.physics.world.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);

    this.roomBackground = this.add.rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
      0x17201e
    );
    this.roomFloor = this.add.rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      720,
      450,
      0x35413d
    );

    // Sea-worn deck boards over the floor fill. The layer is tinted per world
    // state in applyWorldState so the NORMAL/LIGHT recolor still reads.
    this.floorArt = null;
    if (this.textures.exists("tile-lighthouse-floor")) {
      this.floorArt = this.add.tileSprite(GAME_WIDTH / 2, GAME_HEIGHT / 2, 720, 450, "tile-lighthouse-floor")
        .setDepth(this.roomFloor.depth + 0.1);
    }

    this.add.rectangle(480, 288, 390, 280, 0x3f4943, 0.6);
    this.roomAmbient = this.add.ellipse(480, 170, 250, 110, 0x66746c, 0.35);
    this.endingBeam = this.add.line(0, 0, 290, 295, 480, 145, 0xb8f5de, 0.75)
      .setLineWidth(5)
      .setDepth(4)
      .setVisible(this.mainStoryCompleted);
    this.endingReturnBeam = this.add.line(0, 0, 480, 145, 790, 270, 0xe8d6a0, 0.65)
      .setLineWidth(4)
      .setDepth(4)
      .setVisible(this.mainStoryCompleted);
    this.foundationGlow = this.add.circle(480, 145, 56, 0xb5ffe1, 0.25)
      .setVisible(this.mainStoryCompleted)
      .setDepth(4);

    // The bottom wall is split to leave the entrance accessible.
    const wallRects = [
      this.createSolidRectangle(480, 50, 720, 40, 0x62655c),
      this.createSolidRectangle(140, 270, 40, 400, 0x62655c),
      this.createSolidRectangle(820, 130, 40, 120, 0x62655c),
      this.createSolidRectangle(820, 410, 40, 120, 0x62655c),
      this.createSolidRectangle(330, 490, 340, 40, 0x62655c),
      this.createSolidRectangle(630, 490, 140, 40, 0x62655c)
    ];
    wallRects.forEach((wall) => {
      if (this.textures.exists("tile-lighthouse-wall")) {
        wall.setFillStyle(0x62655c, 0);
        this.add.tileSprite(wall.x, wall.y, wall.width, wall.height, "tile-lighthouse-wall")
          .setDepth(this.roomFloor.depth + 0.2);
      }
    });

    this.sealedDoor = this.add.rectangle(
      820,
      270,
      40,
      160,
      0x4c504b
    ).setVisible(!this.lightPuzzleSolved);
    this.physics.add.existing(this.sealedDoor, true);
    const sealedDoorArt = addArtSprite(this, "lh-sealed-door", 820, 270, 50, 164, this.sealedDoor.depth);
    if (sealedDoorArt) {
      sealedDoorArt.setVisible(!this.lightPuzzleSolved);
      this.sealedDoorArt = sealedDoorArt;
    }
    this.openDoorGlow = this.add.rectangle(
      820,
      270,
      18,
      148,
      0x8ce5d5,
      0.3
    ).setVisible(this.lightPuzzleSolved);
    this.doorTarget = this.add.rectangle(
      790,
      270,
      12,
      56,
      0xa18b5e,
      0.8
    );

    this.add.rectangle(330, 50, 180, 10, 0x9b8356);
    this.add.rectangle(630, 50, 180, 10, 0x9b8356);

    // Mechanism dais and housing.
    const mechanismDais = this.createSolidRectangle(480, 150, 170, 90, 0x51483a);
    addArtSprite(this, "lh-dais", 480, 156, 192, 110, 1);
    const mechanismArt = addArtSprite(this, "prop-lens-mechanism", 480, 162, 157, 94, 2);

    if (!mechanismArt) {
      this.add.rectangle(480, 196, 140, 22, 0x302b24);
      this.add.rectangle(480, 176, 94, 16, 0x82704e);
    }

    this.mechanism = this.add.circle(480, 145, 36, 0x8b7650);

    if (mechanismArt) {
      mechanismDais.setAlpha(0);
      this.mechanism.setAlpha(0);
    } else {
      this.add.circle(480, 145, 25, 0x35413d);
      this.add.circle(480, 145, 16, 0xc29b51, 0.75);
      this.add.rectangle(480, 145, 8, 48, 0xc5a75f);
      this.add.rectangle(480, 145, 48, 8, 0xc5a75f);
    }

    this.foundationRegisterBase = this.add.rectangle(480, 260, 116, 32, 0x4a5148, 0)
      .setDepth(1);
    addArtSprite(this, "lh-foundation-register", 480, 258, 148, 64, 1);
    this.foundationRegister = this.add.rectangle(480, 242, 58, 10, 0xb3a06f)
      .setDepth(2)
      .setStrokeStyle(2, 0xe3d4a2);
    this.foundationRegisterMark = this.add.circle(480, 260, 8, 0x777a66)
      .setDepth(3);
    if (this.foundationAlignmentStage === 1) {
      this.foundationRegisterMark.setFillStyle(0xd6cf93);
    }
    this.foundationRegisterTarget = this.add.circle(480, 260, 34, 0xffffff, 0.01);
    this.foundationMessage = this.add.text(480, 215, "SOURCE REGISTER", {
      fontFamily: "Arial",
      fontSize: "11px",
      color: "#d7cfaa",
      fontStyle: "bold"
    }).setOrigin(0.5).setDepth(1);

    this.endingPanel = this.add.rectangle(480, 270, 840, 276, 0x0b1211, 0.97)
      .setScrollFactor(0)
      .setDepth(120)
      .setStrokeStyle(2, 0xb8c4a1)
      .setVisible(false);
    this.endingTitle = this.add.text(480, 170, "THE LAST LIGHTHOUSE", {
      fontFamily: "Arial",
      fontSize: "23px",
      color: "#f1e6c8",
      fontStyle: "bold",
      align: "center"
    }).setOrigin(0.5).setScrollFactor(0).setDepth(121).setVisible(false);
    this.endingText = this.add.text(480, 278, "", {
      fontFamily: "Arial",
      fontSize: "16px",
      color: "#e0e6d7",
      lineSpacing: 8,
      wordWrap: { width: 760 },
      align: "center"
    }).setOrigin(0.5).setScrollFactor(0).setDepth(121).setVisible(false);
    this.endingHint = this.add.text(480, 380, "E: Close this record. Return to the source register to review it again.", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#aebaa9",
      align: "center"
    }).setOrigin(0.5).setScrollFactor(0).setDepth(121).setVisible(false);

    // Keep this open floor area available for a future device.
    this.add.rectangle(480, 345, 230, 100, 0x29322e, 0.35)
      .setStrokeStyle(2, 0x747364, 0.5);
    this.add.text(480, 345, "", {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#c9d3cc"
    }).setOrigin(0.5);

    // Keeper's dressing: barrel, rope coil, wall lamps, hanging rope, salt.
    addArtSprite(this, "lh-storage-barrel", 152, 420, 60, 78, 3);
    addArtSprite(this, "lh-rope-coil", 792, 430, 78, 48, 3);
    addArtSprite(this, "lh-wall-lamp", 176, 120, 46, 66, 2);
    addArtSprite(this, "lh-wall-lamp", 786, 120, 46, 66, 2);
    addArtSprite(this, "lh-hanging-rope", 668, 120, 36, 118, 2);
    addArtSprite(this, "lh-salt-stain", 236, 470, 90, 56, -6);
    addArtSprite(this, "lh-salt-stain", 724, 200, 80, 50, -6);

    this.crystalGlow = this.add.circle(
      290,
      295,
      46,
      0x61dcff,
      0.24
    ).setVisible(false);
    this.crystal = this.add.circle(290, 295, 22, 0x29343a, 0)
      .setDepth(3);
    const crystalArt = addArtSprite(this, "lh-crystal", 290, 288, 96, 128, 4);
    if (crystalArt) {
      this.crystalArt = crystalArt;
    } else {
      this.crystal.setFillStyle(0x29343a, 1);
    }
    addArtSprite(this, "lh-crystal-cradle", 290, 350, 96, 40, 3);
    this.crystalSymbol = this.add.triangle(
      290,
      295,
      0,
      -24,
      19,
      0,
      0x71808a
    )
      .setOrigin(0.5);
    this.crystalBase = this.createSolidRectangle(
      290,
      350,
      82,
      24,
      0x454b49
    );

    this.pedestalBase = this.createSolidRectangle(
      600,
      355,
      96,
      76,
      0x454945
    );
    const pedestalArt = addArtSprite(this, "lh-pedestal", 600, 360, 116, 128, 3)
      ?? addArtSprite(this, "prop-pedestal-cabinet", 600, 362, 110, 82, 3);

    if (pedestalArt) {
      this.pedestalBase.setAlpha(0);
    }

    this.pedestalTop = this.add.rectangle(
      600,
      310,
      112,
      18,
      0x5a5e58,
      0
    );
    addArtSprite(this, "lh-pedestal-top", 600, 310, 116, 24, 2);
    this.pedestalSwitch = this.add.circle(600, 296, 12, 0x383d39);
    this.pedestalGlow = this.add.circle(
      600,
      296,
      30,
      0x75e2cc,
      0.25
    ).setVisible(false);

    this.exitDoor = this.add.rectangle(480, 490, 100, 22, 0x30241c, 0);
    addArtSprite(this, "lh-exit-door", 480, 486, 112, 40, 1);
    this.add.circle(510, 490, 4, 0xd4ac62);

    const spawn = this.returnFromUpper
      ? { x: 740, y: 270 }
      : { x: 480, y: 430 };
    this.player = createPlayer(this, spawn.x, spawn.y);
    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });
    if (!this.lightPuzzleSolved) {
      this.lightPuzzleDoorCollider = this.physics.add.collider(
        this.player,
        this.sealedDoor
      );
    }

    createPlayerControls(this);
    this.lightShiftKey = this.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.L
    );
    this.cameras.main.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    createGameUI(this);
    this.objectiveText.setText(this.getLighthouseObjective());

    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.interactionSystem.addInteractable({
      target: this.mechanism,
      range: 95,
      prompt: () => this.mechanismFeedbackMessage
        || "Something is waiting inside the lens.",
      sfx: "shift",
      action: () => {
        if (!this.brassLensCollected) {
          this.setMechanismFeedback(
            "Something is waiting inside the lens."
          );
          audioDirector.playSfx("locked");
          return;
        }

        const newState = this.toggleLightShift();
        this.setMechanismFeedback(
          newState === WORLD_STATES.LIGHT
            ? "The lens awakens..."
            : "The lighthouse responds to the lens..."
        );
      }
    });

    this.interactionSystem.addInteractable({
      target: this.foundationRegisterTarget,
      range: 100,
      prompt: () => this.foundationFeedbackMessage || (this.mainStoryCompleted
        ? "E: Review the ending"
        : this.observatoryMysteryPuzzleSolved
          ? this.lightPuzzleSolved
            ? this.foundationAlignmentStage === 0
              ? "E: Anchor the bearing in NORMAL"
              : "E: Release the return in LIGHT"
            : "E: Inspect the source register"
          : "E: Inspect the source register"),
      sfx: "progress",
      action: () => this.interactWithFoundationRegister()
    });

    this.interactionSystem.addInteractable({
      target: this.crystal,
      range: 90,
      prompt: () => this.crystalFeedbackMessage || (
        this.lightPuzzleSolved
          ? "The crystal is already active."
          : worldState.current === WORLD_STATES.LIGHT
            ? "E: Activate Crystal"
            : "E: Inspect Crystal"
      ),
      sfx: "progress",
      action: () => {
        if (this.lightPuzzleSolved) {
          this.crystalFeedbackMessage = "The crystal is already active.";
          return;
        }

        if (worldState.current !== WORLD_STATES.LIGHT) {
          this.crystalFeedbackMessage = "The crystal is cold and lifeless.";
          audioDirector.playSfx("locked");
          return;
        }

        this.solveLightPuzzle();
      }
    });

    this.interactionSystem.addInteractable({
      target: this.doorTarget,
      range: 90,
      prompt: () => this.doorFeedbackMessage || (
        this.lightPuzzleSolved ? "E: Enter" : "E: Inspect Door"
      ),
      sfx: "door",
      action: () => {
        if (!this.lightPuzzleSolved) {
          this.doorFeedbackMessage = "The sealed door will not move.";
          audioDirector.playSfx("locked");
          return;
        }

        startSceneWithFade(this, "LighthouseUpperScene");
      }
    });

    this.interactionSystem.addInteractable({
      target: this.exitDoor,
      range: 80,
      prompt: "Press E to leave the lighthouse",
      sfx: "door",
      action: () => {
        startSceneWithFade(this, "VillageScene", { returnToLighthouse: true });
      }
    });

    createAtmosphere(this);

    this.applyWorldState();

    audioDirector.setGameplayAmbience("lighthouse");
    fadeInSceneOnArrival(this);
  }

  update() {
    if (Phaser.Input.Keyboard.JustDown(this.lightShiftKey)) {
      this.toggleLightShift();
    }

    if (
      Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        this.mechanism.x,
        this.mechanism.y
      ) > 95
    ) {
      this.mechanismFeedbackMessage = "";
    }

    if (Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      this.crystal.x,
      this.crystal.y
    ) > 90) {
      this.crystalFeedbackMessage = "";
    }

    if (Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      this.doorTarget.x,
      this.doorTarget.y
    ) > 90) {
      this.doorFeedbackMessage = "";
    }

    if (Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      this.foundationRegisterTarget.x,
      this.foundationRegisterTarget.y
    ) > 100) {
      this.foundationFeedbackMessage = "";
    }

    movePlayer(this);
    this.interactionSystem.update();
    if (!this.interactionText.text && this.lensBlockedMessage) {
      this.interactionText.setText(this.lensBlockedMessage);
    }
    updateInventoryUI(this);
  }

  getLighthouseObjective() {
    if (this.mainStoryCompleted) {
      return STORY_COMPLETE_OBJECTIVE;
    }
    if (this.observatoryMysteryPuzzleSolved) {
      if (!this.lightPuzzleSolved) {
        return "Objective: Restore the lighthouse crystal, then return to the source register.";
      }
      return this.foundationAlignmentStage === 0
        ? "Objective: Anchor the Observatory bearing at the foundation in NORMAL."
        : "Objective: Switch to LIGHT and release the returning signal at the foundation.";
    }
    return getObjectiveText(this.keyCollected, this.brassLensCollected);
  }

  interactWithFoundationRegister() {
    if (this.mainStoryCompleted) {
      this.toggleEndingReview();
      return;
    }
    if (!this.observatoryMysteryPuzzleSolved) {
      this.setFoundationFeedback("The register is blank. First complete the Observatory meridian and bring its fixed bearing here.");
      return;
    }
    if (!this.lightPuzzleSolved) {
      this.setFoundationFeedback("The source register cannot hold a bearing until the lighthouse crystal is restored.");
      return;
    }
    this.alignFoundationBearing();
  }

  alignFoundationBearing() {
    if (this.mainStoryCompleted) {
      this.showEndingReview();
      return;
    }
    if (!this.observatoryMysteryPuzzleSolved) {
      this.setFoundationFeedback("The Observatory's fixed bearing is missing. The source register remains dark.");
      return;
    }
    if (!this.lightPuzzleSolved) {
      this.setFoundationFeedback("Restore the lighthouse crystal before setting the source bearing.");
      return;
    }
    if (this.foundationAlignmentStage === 0) {
      if (worldState.current !== WORLD_STATES.NORMAL) {
        this.foundationAlignmentStage = 0;
        this.setFoundationFeedback("The reference stars are obscured. Switch to NORMAL; the alignment is ready to begin again.");
        this.objectiveText.setText(this.getLighthouseObjective());
        return;
      }
      this.foundationAlignmentStage = 1;
      localStorage.setItem("lighthouseFoundationAnchored", "true");
      this.foundationRegisterMark.setFillStyle(0xd6cf93);
      this.setFoundationFeedback("The steady bearing is anchored. Switch to LIGHT and interact again to release the returning pulse.");
      this.objectiveText.setText(this.getLighthouseObjective());
      return;
    }
    if (worldState.current !== WORLD_STATES.LIGHT) {
      this.foundationAlignmentStage = 0;
      localStorage.removeItem("lighthouseFoundationAnchored");
      this.foundationRegisterMark.setFillStyle(0x777a66);
      this.setFoundationFeedback("The return signal faded. Switch to NORMAL and anchor the bearing again; no evidence was lost.");
      this.objectiveText.setText(this.getLighthouseObjective());
      audioDirector.playSfx("failure");
      return;
    }

    this.completeMainStory();
  }

  completeMainStory() {
    if (this.mainStoryCompleted) {
      return;
    }
    this.mainStoryCompleted = true;
    this.foundationAlignmentStage = 2;
    localStorage.setItem("mainStoryCompleted", "true");
    this.foundationRegisterMark.setFillStyle(0xb9f5d7);
    this.endingBeam.setVisible(true);
    this.endingReturnBeam.setVisible(true);
    this.foundationGlow.setVisible(true);
    this.tweens.add({
      targets: [this.foundationGlow, this.roomAmbient],
      alpha: { from: 0.18, to: 0.8 },
      duration: 1400,
      yoyo: true,
      repeat: 1
    });
    this.objectiveText.setText(this.getLighthouseObjective());
    this.setFoundationFeedback("The returning pulse settles into silence. The lighthouse signal has found its answer.");
    this.showEndingReview();
    audioDirector.playSfx("swell");
  }

  showEndingReview() {
    this.endingText.setText(
      "The beam was never a warning. It was a call carried through the island's buried resonance core. The forest marks and tunnel mechanisms tuned that path; the Research Station measured its echo, and the Observatory fixed its bearing.\n\nBeyond the horizon, something answered along the same line. The lighthouse returned that answer through the core, completing a circuit that had mistaken repetition for a signal still waiting to be heard.\n\nYou held the source steady, then let the answering light pass. For the first time, the beacon goes dark by choice."
    );
    this.setEndingReviewVisible(true);
  }

  toggleEndingReview() {
    this.setEndingReviewVisible(!this.endingPanel.visible);
  }

  setEndingReviewVisible(visible) {
    this.endingPanel.setVisible(visible);
    this.endingTitle.setVisible(visible);
    this.endingText.setVisible(visible);
    this.endingHint.setVisible(visible);
  }

  setFoundationFeedback(message) {
    this.foundationFeedbackMessage = message;
  }

  refreshDeveloperProgress() {
    this.observatoryMysteryPuzzleSolved = localStorage.getItem("observatoryMysteryPuzzleSolved") === "true";
    this.mainStoryCompleted = localStorage.getItem("mainStoryCompleted") === "true";
    this.objectiveText?.setText(this.getLighthouseObjective());
    if (this.mainStoryCompleted) {
      this.endingBeam?.setVisible(true);
      this.endingReturnBeam?.setVisible(true);
      this.foundationGlow?.setVisible(true);
    }
  }

  toggleLightShift() {
    if (!this.brassLensCollected && !this.devCheatBypass) {
      // The light can only be shifted once the Brass Lens is back in place.
      this.lensBlockedMessage = "The lens carriage is empty. The Brass Lens has to be back in place before the light can be shifted.";
      this.setMechanismFeedback(this.lensBlockedMessage);
      return null;
    }

    this.lensBlockedMessage = "";
    const state = toggleLightShift();
    this.crystalFeedbackMessage = "";
    this.applyWorldState();
    return state;
  }

  applyWorldState() {
    const lightActive = worldState.current === WORLD_STATES.LIGHT;
    if (lightActive) {
      this.roomBackground.setFillStyle(0x29261f);
      this.roomFloor.setFillStyle(0x5a503b);
      this.roomAmbient.setFillStyle(0xd0a858, 0.45);
    } else {
      this.roomBackground.setFillStyle(0x17201e);
      this.roomFloor.setFillStyle(0x35413d);
      this.roomAmbient.setFillStyle(0x66746c, 0.35);
    }

    // Keep the artwork reading the same NORMAL/LIGHT contrast as the fills.
    this.floorArt?.setTint(lightActive ? 0xffe2ac : 0x9fb4ae);

    updateWorldStateUI(this);
    this.updateLightPuzzleVisuals();
    applyAtmosphere(this);
  }

  updateLightPuzzleVisuals() {
    const crystalActive = this.lightPuzzleSolved
      || worldState.current === WORLD_STATES.LIGHT;

    this.crystalGlow.setVisible(crystalActive);
    this.crystal.setFillStyle(crystalActive ? 0x74e4ff : 0x29343a);
    this.crystalSymbol.setFillStyle(crystalActive ? 0xd6fbff : 0x71808a);
    this.pedestalBase.setFillStyle(
      this.lightPuzzleSolved ? 0x66775f : 0x454945
    );
    this.pedestalTop.setFillStyle(
      this.lightPuzzleSolved ? 0x9d9565 : 0x5a5e58
    );
    this.pedestalSwitch.setFillStyle(
      this.lightPuzzleSolved ? 0x76e3c9 : 0x383d39
    );
    this.pedestalGlow.setVisible(this.lightPuzzleSolved);
    this.sealedDoor.setVisible(!this.lightPuzzleSolved);
    this.sealedDoorArt?.setVisible(!this.lightPuzzleSolved);
    this.openDoorGlow.setVisible(this.lightPuzzleSolved);

    // With the crystal artwork present, the shard carries the facet; the
    // legacy triangle renders as a full-width band (its geometry reports
    // ~7.4M px wide), so it stays hidden behind the art.
    if (this.crystalArt) {
      this.crystalSymbol.setVisible(false);
    }
  }

  solveLightPuzzle() {
    if (this.lightPuzzleSolved) {
      return;
    }

    this.lightPuzzleSolved = true;
    localStorage.setItem("lighthouseLightPuzzleSolved", "true");
    this.lightPuzzleDoorCollider?.destroy();
    this.lightPuzzleDoorCollider = null;
    this.crystalFeedbackMessage = "The crystal responds to the lighthouse.";
    this.updateLightPuzzleVisuals();
    this.objectiveText.setText(this.getLighthouseObjective());
    audioDirector.playSfx("success");
  }

  setMechanismFeedback(message) {
    this.mechanismFeedbackMessage = message;
  }

  createSolidRectangle(x, y, width, height, color) {
    const solid = this.add.rectangle(x, y, width, height, color);

    this.physics.add.existing(solid, true);
    this.solidObjects.push(solid);

    return solid;
  }
}

class ForestScene extends Phaser.Scene {
  constructor() {
    super("ForestScene");
  }

  init(data) {
    this.returnToEchoGate = data?.returnToEchoGate === true;
    this.devCheatBypass = data?.devCheatBypass === true;
  }

  create() {
    if (
      !this.devCheatBypass
      && localStorage.getItem("lighthouseUpperClueFound") !== "true"
    ) {
      this.scene.start("VillageScene", { returnToForest: true });
      return;
    }

    this.keyCollected = localStorage.getItem("oldKey") === "true";
    this.brassLensCollected = localStorage.getItem("brassLens") === "true";
    this.treePuzzleSolved =
      localStorage.getItem("forestTreePuzzleSolved") === "true";
    this.echoGateSolved =
      localStorage.getItem("forestEchoGateSolved") === "true";
    this.solidObjects = [];
    this.forestTreeIndex = 0;
    this.forestTreeVisuals = [];
    this.forestGroundProps = [];

    this.physics.world.setBounds(0, 0, 3600, 2200);

    this.add.rectangle(1800, 1100, 3600, 2200, 0x15231d)
      .setDepth(-10);

    if (this.textures.exists("island-ground")) {
      this.add.tileSprite(1800, 1100, 3600, 2200, "island-ground")
        .setDepth(-5)
        .setAlpha(0.66)
        .setTint(0xc9d9c5);
    }

    this.drawPath(170, 1100, 1020, 1080, 78);
    this.drawPath(1010, 1080, 1190, 735, 76);
    this.drawPath(1190, 735, 1680, 760, 72);
    this.drawPath(1680, 760, 1815, 1080, 72);
    this.drawPath(1680, 760, 2180, 585, 70);
    this.drawPath(1815, 1080, 2620, 1100, 76);
    this.drawPath(1420, 1080, 1500, 1460, 60);

    this.add.rectangle(1460, 1170, 300, 190, 0x2a4332, 0.62)
      .setDepth(-3);
    this.add.rectangle(2300, 890, 400, 350, 0x243a2d, 0.58)
      .setDepth(-3);

    this.createForestTree(355, 830, 1.1);
    this.createForestTree(510, 1350, 1.25);
    this.createForestTree(710, 825, 1.05);
    this.createForestTree(865, 1325, 1.15);
    this.createForestTree(1000, 430, 1.3);
    this.createForestTree(1450, 390, 1.1);
    this.createForestTree(1560, 970, 1.2);
    this.createForestTree(1960, 430, 1.15);
    this.createForestTree(2070, 970, 1.3);
    this.createForestTree(2460, 870, 1.15);
    this.createForestTree(2570, 1410, 1.2);
    this.createForestTree(1250, 1610, 1.25);
    this.createForestTree(1780, 1510, 1.3);
    this.createForestTree(2130, 1700, 1.2);
    this.createForestTree(300, 420, 1.2);
    this.createForestTree(580, 300, 1);
    this.createForestTree(780, 570, 0.9);
    this.createForestTree(930, 1620, 1.2);
    this.createForestTree(1050, 1900, 1.1);
    this.createForestTree(1390, 270, 1.25);
    this.createForestTree(1620, 470, 1);
    this.createForestTree(1950, 1450, 1.1);
    this.createForestTree(2310, 1580, 1.1);
    this.createForestTree(2700, 1580, 1.2);
    this.createForestTree(2820, 560, 1.1);
    this.createForestTree(2900, 1770, 1.1);

    this.createRock(660, 1010, 62, 42);
    this.createRock(900, 1190, 76, 48);
    this.createRock(1360, 920, 58, 40);
    this.createRock(2010, 1230, 82, 48);
    this.createRock(2460, 1260, 64, 42);

    [
      [435, 890, 0.62], [780, 1370, 0.58], [955, 940, 0.7],
      [1140, 1390, 0.58], [1515, 825, 0.64], [1970, 1155, 0.6],
      [2500, 960, 0.7], [2640, 1450, 0.54]
    ].forEach(([x, y, scale]) => {
      const shrub = addArtSprite(this, "undergrowth", x, y, 120 * scale, 76 * scale, 1);
      if (shrub) this.forestGroundProps.push(shrub);
    });

    [
      [520, 600, 0.85], [840, 1650, 0.78], [1620, 1330, 0.8],
      [1830, 610, 0.8], [2350, 1350, 0.85], [2750, 760, 0.78]
    ].forEach(([x, y, scale]) => {
      const ferns = addArtSprite(this, "plant-ferns", x, y, 120 * scale, 80 * scale, 1);
      if (ferns) this.forestGroundProps.push(ferns);
    });
    [[1120, 1180], [1660, 1245], [2225, 1115]].forEach(([x, y]) => {
      const branch = addArtSprite(this, "fallen-branch", x, y, 96, 36, 1);
      if (branch) this.forestGroundProps.push(branch);
    });

    // Entrance arch, sign and clear route back to the village.
    this.add.rectangle(82, 1020, 24, 190, 0x5a4730);
    this.add.rectangle(255, 1020, 24, 190, 0x5a4730);
    this.add.rectangle(168, 929, 214, 22, 0x604832);
    this.add.rectangle(168, 929, 194, 8, 0x9a7856);
    this.forestExit = this.add.rectangle(168, 1095, 36, 72, 0x8b7651);
    this.add.rectangle(168, 1095, 28, 64, 0x4d4939);
    this.add.text(168, 1092, "VILLAGE", {
      fontFamily: "Arial",
      fontSize: "10px",
      color: "#f1e6c8",
      fontStyle: "bold"
    }).setOrigin(0.5);

    // Old Stone Shrine.
    this.createSolidRectangle(1190, 650, 220, 38, 0x747468);
    this.createSolidRectangle(1100, 574, 34, 150, 0x77796f);
    this.createSolidRectangle(1280, 574, 34, 150, 0x77796f);
    this.add.rectangle(1190, 485, 224, 24, 0x77796f);
    this.add.triangle(1190, 455, 1070, 468, 1310, 468, 0x77796f);
    this.shrineMarking = this.add.circle(1190, 575, 24, 0x988657);
    this.add.circle(1190, 575, 14, 0x485044);
    this.add.line(0, 0, 1180, 558, 1200, 592, 0xd2bd80)
      .setLineWidth(3);
    this.add.line(0, 0, 1200, 558, 1180, 592, 0xd2bd80)
      .setLineWidth(3);

    // Fallen Watchtower and snapped beams.
    this.createSolidRectangle(1820, 1020, 230, 22, 0x5b4732)
      .setRotation(-0.38);
    this.createSolidRectangle(1740, 1090, 180, 20, 0x624a32)
      .setRotation(0.24);
    this.createSolidRectangle(1890, 1065, 140, 18, 0x624a32)
      .setRotation(-0.2);
    this.add.rectangle(1810, 970, 180, 12, 0x6b5336)
      .setRotation(-0.12);
    this.add.rectangle(1760, 930, 12, 95, 0x59442f)
      .setRotation(-0.42);
    this.add.rectangle(1870, 940, 12, 78, 0x59442f)
      .setRotation(0.54);
    this.watchtowerTarget = this.add.circle(1820, 975, 16, 0x8c754c, 0.65);

    // Strange Tree Circle and its four marked trees.
    const circleTrees = [
      [2180, 535], [2280, 465], [2390, 535],
      [2390, 660], [2280, 730], [2180, 660]
    ];
    circleTrees.forEach(([x, y], index) => {
      this.createForestTree(x, y, 1.05);
      this.add.circle(x, y + 34, 5, index % 2 === 0 ? 0x9c8855 : 0x718567, 0.8);
    });
    this.treeCircleTarget = this.add.ellipse(2285, 597, 160, 112, 0x89906d, 0.22)
      .setStrokeStyle(3, 0x9a9065, 0.7);
    this.treeCircleGlow = this.add.ellipse(
      2285,
      597,
      230,
      172,
      0x9ce9d5,
      0.16
    ).setVisible(this.treePuzzleSolved);

    const treeSymbols = [
      { symbol: "MOON", x: 2180, y: 535 },
      { symbol: "WAVE", x: 2390, y: 535 },
      { symbol: "EYE", x: 2390, y: 660 },
      { symbol: "LIGHTHOUSE", x: 2180, y: 660 }
    ];
    this.treePuzzleSequence = [];
    this.treePuzzleFeedback = "";
    this.treePuzzleTrees = treeSymbols.map(({ symbol, x, y }) => {
      const iconY = y - 112;
      const glow = this.add.circle(
        x,
        iconY,
        42,
        0x9ce9d5,
        0.28
      ).setVisible(this.treePuzzleSolved).setDepth(4);
      const target = this.add.circle(
        x,
        iconY,
        30,
        this.treePuzzleSolved ? 0x556c50 : 0x263830
      )
        .setStrokeStyle(3, this.treePuzzleSolved ? 0xd8ca8f : 0x787767)
        .setDepth(5);
      this.drawForestPuzzleSymbol(
        symbol,
        x,
        iconY,
        1,
        this.treePuzzleSolved ? 0xe9d995 : 0xb9ad82,
        0x263830
      );
      this.add.text(x, iconY + 48, symbol, {
        fontFamily: "Arial",
        fontSize: symbol === "LIGHTHOUSE" ? "9px" : "11px",
        color: "#e1d7b4",
        fontStyle: "bold"
      }).setOrigin(0.5).setDepth(6);

      return { symbol, target, glow };
    });

    // A worn slab shows the symbols as a visual sequence, not a written answer.
    this.treeSequenceSlab = this.createSolidRectangle(
      2040,
      735,
      270,
      62,
      0x69675a
    );
    this.add.rectangle(2040, 735, 246, 42, 0x45483f);
    this.add.line(0, 0, 1926, 735, 2154, 735, 0xa59b7b)
      .setLineWidth(2);
    const clueSymbols = ["MOON", "WAVE", "EYE", "LIGHTHOUSE"];
    const clueSymbolXs = [1960, 2015, 2070, 2125];
    clueSymbols.forEach((symbol, index) => {
      this.drawForestPuzzleSymbol(
        symbol,
        clueSymbolXs[index],
        735,
        0.48,
        0xd5c99b,
        0x45483f
      );
      if (index < clueSymbols.length - 1) {
        this.add.triangle(
          clueSymbolXs[index] + 27,
          735,
          clueSymbolXs[index] + 22,
          730,
          clueSymbolXs[index] + 22,
          740,
          0x9c906c
        );
      }
    });
    this.treeSequenceClueTarget = this.add.circle(2040, 735, 18, 0xffffff, 0);

    // Blocked route deeper into the forest.
    this.blockedPathSolids = [];
    if (this.treePuzzleSolved) {
      this.drawPath(2620, 1100, 2935, 1100, 76);
    } else {
      this.blockedPathSolids.push(
        this.createSolidRectangle(2760, 1080, 44, 250, 0x564534),
        this.createSolidRectangle(2840, 1100, 54, 235, 0x5d4934),
        this.createSolidRectangle(2920, 1080, 48, 260, 0x51412f),
        this.createRock(2765, 1185, 170, 82)
      );
      // A treeline seals the rest of the forest, so the blocked route can only
      // be passed through the gap the fallen logs leave open.
      this.createForestTreeline(2700, -100, 1000);
      this.createForestTreeline(2700, 1250, 2350);
      this.blockedPathSolids.push(
        this.createSolidRectangle(2700, 531, 44, 1062, 0x22351f, 0),
        this.createSolidRectangle(2700, 1669, 44, 1062, 0x22351f, 0)
      );
    }
    this.blockedPathTarget = this.add.rectangle(2840, 1000, 70, 24, 0x806546);
    this.blockedPathLabel = this.add.text(
      2840,
      964,
      this.treePuzzleSolved ? "PATH OPEN" : "PATH BLOCKED",
      {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#d0c19a",
      fontStyle: "bold"
      }
    ).setOrigin(0.5);

    if (this.treePuzzleSolved) {
      this.drawPath(2935, 1100, 3110, 1100, 76);
    }

    // Echo Gate approach beyond the Strange Tree Circle path.
    this.add.rectangle(3225, 1100, 500, 400, 0x344531, 0.38)
      .setDepth(-3);
    // The gate walls close the whole crossing, so the gate itself cannot be
    // walked around or under.
    this.createSolidRectangle(3400, 475, 40, 950, 0x514938);
    this.createSolidRectangle(3400, 1825, 40, 1150, 0x514938);
    this.createSolidRectangle(3340, 1100, 30, 300, 0x756d5d);
    this.createSolidRectangle(3460, 1100, 30, 300, 0x756d5d);

    this.echoGateBlock = this.add.rectangle(
      3400,
      1100,
      86,
      300,
      0x5b5c52
    ).setVisible(!this.echoGateSolved);
    this.physics.add.existing(this.echoGateBlock, true);
    if (this.echoGateSolved) {
      this.echoGateBlock.body.enable = false;
    }

    this.echoGateOpenGlow = this.add.rectangle(
      3400,
      1100,
      72,
      280,
      0x8ce5d5,
      0.22
    ).setVisible(this.echoGateSolved);
    this.add.rectangle(3400, 956, 180, 24, 0x756d5d);
    this.add.triangle(3400, 934, 3310, 956, 3490, 956, 0x756d5d);
    this.add.rectangle(3340, 950, 46, 18, 0x918365);
    this.add.rectangle(3460, 950, 46, 18, 0x918365);

    if (this.echoGateSolved) {
      this.drawPath(3445, 1100, 3575, 1100, 76);
    }

    this.echoGateTarget = this.add.circle(3400, 1100, 22, 0xffffff, 0.01);
    this.echoMechanismBase = this.createSolidRectangle(
      3260,
      1168,
      116,
      32,
      0x514b3e
    );
    this.echoMechanism = this.add.circle(
      3260,
      1100,
      32,
      this.echoGateSolved ? 0x8b9a68 : 0x444a42
    );
    this.add.circle(3260, 1100, 22, 0x2f3832);
    this.echoMechanismGlow = this.add.circle(
      3260,
      1100,
      50,
      0x9ce9d5,
      0.24
    ).setVisible(this.echoGateSolved);
    this.echoMechanismSymbol = this.add.text(3260, 1100, "ECHO", {
      fontFamily: "Arial",
      fontSize: "10px",
      color: this.echoGateSolved ? "#f0dda0" : "#a49b7d",
      fontStyle: "bold"
    }).setOrigin(0.5);

    this.echoSequence = [];
    this.echoFeedbackMessage = "";
    this.echoSequenceText = this.add.text(
      GAME_WIDTH / 2,
      108,
      this.echoGateSolved ? "ECHO SEQUENCE: COMPLETE" : "",
      {
        fontFamily: "Arial",
        fontSize: "14px",
        color: "#e6d49a",
        fontStyle: "bold",
        backgroundColor: "#101614cc",
        padding: { left: 10, right: 10, top: 5, bottom: 5 }
      }
    )
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(101);

    this.echoMarkers = [
      {
        symbol: "SUN",
        x: 3110,
        y: 970,
        normalClue: "At dawn, the eastern stone catches the first light.",
        lightClue: "The sun is the first echo."
      },
      {
        symbol: "EYE",
        x: 3110,
        y: 1100,
        normalClue: "After the first light, an open gaze watches the path.",
        lightClue: "The eye follows the sun."
      },
      {
        symbol: "WAVE",
        x: 3110,
        y: 1230,
        normalClue: "The final groove curls like water around the last stone.",
        lightClue: "The wave closes the echo."
      }
    ].map((marker) => {
      this.createSolidRectangle(
        marker.x,
        marker.y + 30,
        78,
        26,
        0x686456
      );
      const glow = this.add.circle(
        marker.x,
        marker.y - 20,
        42,
        0xf0cf75,
        0.24
      ).setVisible(this.echoGateSolved);
      const symbol = this.add.text(
        marker.x,
        marker.y - 20,
        marker.symbol,
        {
          fontFamily: "Arial",
          fontSize: "12px",
          color: this.echoGateSolved ? "#fff0bd" : "#b2ac98",
          fontStyle: "bold"
        }
      ).setOrigin(0.5);
      const target = this.add.circle(
        marker.x,
        marker.y - 20,
        42,
        0xffffff,
        0.01
      );

      return { ...marker, glow, symbolObject: symbol, target };
    });

    // Optional story fragment in a quiet clearing.
    this.storyFragment = this.add.rectangle(1500, 1450, 34, 42, 0xc5b58e);
    this.add.line(0, 0, 1489, 1443, 1511, 1443, 0x73674f)
      .setLineWidth(2);
    this.add.circle(1500, 1490, 42, 0x8d865f, 0.22);

    const fogBanks = [
      this.add.ellipse(620, 600, 450, 95, 0x9eb0a0, 0.055),
      this.add.ellipse(1510, 1270, 560, 110, 0x9eb0a0, 0.05),
      this.add.ellipse(2470, 795, 490, 100, 0x9eb0a0, 0.05)
    ];
    fogBanks.forEach((fog, index) => {
      this.tweens.add({
        targets: fog,
        y: fog.y + 30,
        duration: 6500 + index * 700,
        yoyo: true,
        repeat: -1,
        ease: "Sine.InOut"
      });
    });

    const spawn = this.returnToEchoGate
      ? { x: 3190, y: 1100 }
      : { x: 168, y: 1185 };
    this.player = createPlayer(this, spawn.x, spawn.y);
    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });
    if (this.echoGateSolved) {
      this.echoGateBlock.body.enable = false;
    } else {
      this.echoGateCollider = this.physics.add.collider(
        this.player,
        this.echoGateBlock
      );
    }

    createPlayerControls(this);
    this.cameras.main.setBounds(0, 0, 3600, 2200);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    createGameUI(this);
    this.objectiveText.setText(
      getObjectiveText(
        this.keyCollected,
        this.brassLensCollected,
        true,
        this.treePuzzleSolved,
        this.echoGateSolved
      )
    );
    this.treeSequenceText = this.add.text(
      GAME_WIDTH / 2,
      82,
      this.treePuzzleSolved ? "TREE SEQUENCE: COMPLETE" : "",
      {
        fontFamily: "Arial",
        fontSize: "14px",
        color: "#e6d49a",
        fontStyle: "bold",
        backgroundColor: "#101614cc",
        padding: { left: 10, right: 10, top: 5, bottom: 5 }
      }
    )
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(101);
    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.interactionSystem.addInteractable({
      target: this.forestExit,
      range: 100,
      prompt: "E: Return to Village",
      sfx: "door",
      action: () => {
        startSceneWithFade(this, "VillageScene", { returnToForest: true });
      }
    });

    this.interactionSystem.addInteractable({
      target: this.shrineMarking,
      range: 140,
      prompt: () => this.forestFeedbackMessage || "E: Inspect Shrine",
      sfx: "clue",
      action: () => this.showForestMessage(
        "The stone is covered in the same markings found inside the lighthouse."
      )
    });

    this.interactionSystem.addInteractable({
      target: this.watchtowerTarget,
      range: 110,
      prompt: () => this.forestFeedbackMessage || "E: Inspect Watchtower",
      sfx: "clue",
      action: () => this.showForestMessage(
        "Someone was watching the forest from here."
      )
    });

    this.interactionSystem.addInteractable({
      target: this.treeCircleTarget,
      range: 60,
      prompt: () => this.forestFeedbackMessage || "E: Examine Trees",
      sfx: "progress",
      action: () => this.showForestMessage(
        "The trees seem deliberately arranged..."
      )
    });

    this.treePuzzleTrees.forEach((tree) => {
      this.interactionSystem.addInteractable({
        target: tree.target,
        range: 115,
        prompt: () => this.treePuzzleSolved
          ? "The tree circle is already active."
          : this.treePuzzleFeedback || "E: Touch Tree",
        sfx: "progress",
        action: () => this.activatePuzzleTree(tree.symbol)
      });
    });

    this.interactionSystem.addInteractable({
      target: this.treeSequenceClueTarget,
      range: 125,
      prompt: () => this.treeClueFeedback || "E: Inspect Stone Slab",
      sfx: "clue",
      action: () => this.showTreeSequenceClue()
    });

    this.interactionSystem.addInteractable({
      target: this.blockedPathTarget,
      range: 110,
      prompt: () => this.treePuzzleSolved
        ? "The path deeper into the forest is open."
        : this.forestFeedbackMessage || "E: Inspect the blocked path",
      sfx: "locked",
      action: () => this.showForestMessage(
        this.treePuzzleSolved
          ? "A newly opened trail leads deeper into the forest."
          : "The fallen trees hide whatever lies beyond."
      )
    });

    this.interactionSystem.addInteractable({
      target: this.storyFragment,
      range: 90,
      prompt: () => this.forestFeedbackMessage || "E: Read the torn page",
      sfx: "clue",
      action: () => this.showForestMessage(
        "A note in the margin reads: 'The lights move when the forest grows quiet.'"
      )
    });

    this.echoMarkers.forEach((marker, index) => {
      this.interactionSystem.addInteractable({
        target: marker.target,
        range: 115,
        prompt: () => this.echoFeedbackMessage || (
          this.echoGateSolved
            ? "The stone marker is resonating."
            : worldState.current === WORLD_STATES.LIGHT
              ? `E: Align ${marker.symbol} Marker`
              : `E: Inspect Marker ${index + 1}`
        ),
        sfx: "progress",
        action: () => this.interactEchoMarker(marker)
      });
    });

    this.interactionSystem.addInteractable({
      target: this.echoMechanism,
      range: 115,
      isAvailable: () => !this.echoGateSolved,
      prompt: () => this.echoFeedbackMessage || (
        worldState.current === WORLD_STATES.LIGHT
          ? "E: Listen to the active mechanism"
          : "E: Awaken the Echo mechanism"
      ),
      sfx: "progress",
      action: () => this.interactEchoMechanism()
    });

    this.interactionSystem.addInteractable({
      target: this.echoGateTarget,
      range: 120,
      prompt: () => this.echoFeedbackMessage || (
        this.echoGateSolved
          ? "The Echo Gate stands open."
          : "E: Inspect Echo Gate"
      ),
      sfx: "door",
      action: () => {
        if (this.echoGateSolved) {
          startSceneWithFade(this, "UndergroundTunnelsScene");
          return;
        }

        this.showEchoFeedback(
          "The sealed gate answers with three silent tones."
        );
        audioDirector.playSfx("locked");
      }
    });

    this.atmospherePalette = {
      normalWashColor: 0x1a281e,
      lightWashColor: 0xc9d9b8,
      normalWashAlphaScale: 1.08,
      lightWashAlphaScale: 1.16,
      vignetteAlphaScale: 1.12
    };
    createAtmosphere(this);

    this.applyWorldState();

    audioDirector.setGameplayAmbience("forest");
    fadeInSceneOnArrival(this);
  }

  update() {
    movePlayer(this);
    this.interactionSystem.update();
    updateInventoryUI(this);
  }

  applyWorldState() {
    const lightActive = worldState.current === WORLD_STATES.LIGHT;
    this.forestTreeVisuals?.forEach((tree) => {
      if (lightActive) {
        tree.setTint(0xc1d8b2);
      } else {
        tree.clearTint();
      }
    });
    this.forestGroundProps?.forEach((prop) => {
      if (lightActive) {
        prop.setTint(0xc2dcb5);
      } else {
        prop.clearTint();
      }
    });
    updateWorldStateUI(this);
    this.applyEchoWorldState();
    applyAtmosphere(this);
  }

  applyEchoWorldState() {
    const lightActive = worldState.current === WORLD_STATES.LIGHT;

    this.echoMarkers.forEach((marker) => {
      const markerActive = this.echoGateSolved || lightActive;
      marker.symbolObject.setVisible(markerActive);
      marker.symbolObject.setColor(
        this.echoGateSolved ? "#fff0bd" : "#e3d8a8"
      );
      marker.glow.setVisible(markerActive);
      marker.glow.setFillStyle(
        this.echoGateSolved ? 0xffdf91 : 0x91e4c5,
        this.echoGateSolved ? 0.42 : 0.24
      );
      if (marker.activated || this.echoGateSolved) {
        marker.glow.setScale(1.18);
      } else {
        marker.glow.setScale(1);
      }
    });

    this.echoMechanism.setFillStyle(
      this.echoGateSolved
        ? 0x9a8858
        : lightActive
          ? 0x728d69
          : 0x444a42
    );
    this.echoMechanismSymbol.setText(
      this.echoGateSolved ? "ECHOES" : lightActive ? "ECHO" : "DARK"
    );
    this.echoMechanismSymbol.setColor(
      lightActive || this.echoGateSolved ? "#f0dda0" : "#a49b7d"
    );
    this.echoMechanismGlow.setVisible(lightActive || this.echoGateSolved);
    this.echoGateBlock.setVisible(!this.echoGateSolved);
    this.echoGateOpenGlow.setVisible(this.echoGateSolved);
  }

  interactEchoMarker(marker) {
    if (this.echoGateSolved) {
      this.showEchoFeedback("The marker is already resonating.");
      return;
    }

    if (worldState.current !== WORLD_STATES.LIGHT) {
      this.showEchoFeedback(marker.normalClue);
      return;
    }

    const correctSequence = ["SUN", "EYE", "WAVE"];
    const expectedSymbol = correctSequence[this.echoSequence.length];

    if (marker.symbol !== expectedSymbol) {
      this.echoSequence = [];
      this.echoMarkers.forEach((echoMarker) => {
        echoMarker.activated = false;
      });
      this.echoSequenceText.setText("ECHO SEQUENCE: -");
      this.applyEchoWorldState();
      this.showEchoFeedback("The echoes fade. The sequence was wrong.");
      audioDirector.playSfx("failure");
      return;
    }

    marker.activated = true;
    this.echoSequence.push(marker.symbol);
    this.echoSequenceText.setText(
      `ECHO SEQUENCE: ${this.echoSequence.join(" -> ")}`
    );
    this.applyEchoWorldState();
    this.showEchoFeedback(marker.lightClue);

    if (this.echoSequence.length === correctSequence.length) {
      this.solveEchoGate();
    }
  }

  interactEchoMechanism() {
    if (this.echoGateSolved) {
      this.showEchoFeedback("The Echo Gate is already open.");
      return;
    }

    const newState = toggleLightShift();
    this.applyWorldState();
    this.showEchoFeedback(
      newState === WORLD_STATES.LIGHT
        ? "Hidden markings answer from the three stones."
        : "The hidden markings retreat into shadow."
    );
  }

  showEchoFeedback(message) {
    this.echoFeedbackMessage = message;
    if (this.dialogueController) {
      this.dialogueController.show(message);
      return;
    }
    this.interactionText.setText(message);
    this.echoFeedbackTimer?.remove(false);
    this.echoFeedbackTimer = this.time.delayedCall(4000, () => {
      this.echoFeedbackMessage = "";
    });
  }

  solveEchoGate() {
    if (this.echoGateSolved) {
      return;
    }

    this.echoGateSolved = true;
    localStorage.setItem("forestEchoGateSolved", "true");
    this.echoMarkers.forEach((marker) => {
      marker.activated = true;
    });
    this.echoGateCollider?.destroy();
    this.echoGateCollider = null;
    this.echoGateBlock.body.enable = false;
    this.drawPath(3445, 1100, 3575, 1100, 76);
    this.echoSequenceText.setText("ECHO SEQUENCE: COMPLETE");
    this.objectiveText.setText(
      getObjectiveText(
        this.keyCollected,
        this.brassLensCollected,
        true,
        this.treePuzzleSolved,
        true
      )
    );
    this.applyEchoWorldState();
    this.showEchoFeedback("The echoes join. The Echo Gate opens.");
    audioDirector.playSfx("discovery");
  }

  drawForestPuzzleSymbol(symbol, x, y, scale, color, backgroundColor) {
    const size = scale;
    const addForeground = (shape) => shape.setDepth(6);

    if (symbol === "MOON") {
      addForeground(this.add.circle(x - 2 * size, y, 14 * size, color));
      addForeground(this.add.circle(
        x + 5 * size,
        y - 4 * size,
        12 * size,
        backgroundColor
      ));
      return;
    }

    if (symbol === "WAVE") {
      [-8, 0, 8].forEach((offset) => {
        addForeground(this.add.line(
          0,
          0,
          x - 16 * size,
          y + offset * size,
          x - 7 * size,
          y + (offset - 5) * size,
          color
        ).setLineWidth(Math.max(1, 3 * size)));
        addForeground(this.add.line(
          0,
          0,
          x - 7 * size,
          y + (offset - 5) * size,
          x + 3 * size,
          y + offset * size,
          color
        ).setLineWidth(Math.max(1, 3 * size)));
        addForeground(this.add.line(
          0,
          0,
          x + 3 * size,
          y + offset * size,
          x + 15 * size,
          y + (offset - 5) * size,
          color
        ).setLineWidth(Math.max(1, 3 * size)));
      });
      return;
    }

    if (symbol === "EYE") {
      addForeground(this.add.ellipse(x, y, 30 * size, 19 * size, color));
      addForeground(this.add.circle(x, y, 6 * size, backgroundColor));
      addForeground(this.add.circle(x, y, 3 * size, color));
      return;
    }

    if (symbol === "LIGHTHOUSE") {
      addForeground(this.add.line(
        0,
        0,
        x - 6 * size,
        y - 11 * size,
        x - 25 * size,
        y - 19 * size,
        color
      ).setLineWidth(Math.max(1, 3 * size)));
      addForeground(this.add.line(
        0,
        0,
        x + 6 * size,
        y - 11 * size,
        x + 25 * size,
        y - 19 * size,
        color
      ).setLineWidth(Math.max(1, 3 * size)));
      addForeground(this.add.rectangle(x, y + 4 * size, 12 * size, 22 * size, color));
      addForeground(this.add.rectangle(x, y - 11 * size, 18 * size, 9 * size, color));
      addForeground(this.add.rectangle(x, y - 11 * size, 4 * size, 7 * size, backgroundColor));
      addForeground(this.add.rectangle(x, y + 17 * size, 20 * size, 4 * size, color));
    }
  }

  showTreeSequenceClue() {
    this.treeClueFeedback =
      "A crescent, a flowing line, an open eye, and a beacon are carved in order.";
    this.interactionText.setText(this.treeClueFeedback);
    this.treeClueFeedbackTimer?.remove(false);
    this.treeClueFeedbackTimer = this.time.delayedCall(10000, () => {
      this.treeClueFeedback = "";
    });
  }

  activatePuzzleTree(symbol) {
    if (this.treePuzzleSolved) {
      return;
    }

    const correctSequence = ["MOON", "WAVE", "EYE", "LIGHTHOUSE"];
    const expectedSymbol = correctSequence[this.treePuzzleSequence.length];

    if (symbol !== expectedSymbol) {
      this.treePuzzleSequence = [];
      this.treePuzzleTrees.forEach((tree) => {
        tree.glow.setVisible(false);
        tree.target.setFillStyle(0x263830);
      });
      this.treeSequenceText.setText("TREE SEQUENCE: -");
      this.showTreePuzzleFeedback(
        "The symbols fade. The sequence was wrong."
      );
      audioDirector.playSfx("failure");
      return;
    }

    this.treePuzzleSequence.push(symbol);
    const activatedTree = this.treePuzzleTrees.find(
      (tree) => tree.symbol === symbol
    );
    activatedTree.glow.setVisible(true);
    activatedTree.target.setFillStyle(0x667751);
    this.treeSequenceText.setText(
      `TREE SEQUENCE: ${this.treePuzzleSequence.join(" -> ")}`
    );
    this.showTreePuzzleFeedback(`${symbol} answers the touch.`);

    if (this.treePuzzleSequence.length === correctSequence.length) {
      this.solveTreePuzzle();
    }
  }

  showTreePuzzleFeedback(message) {
    this.treePuzzleFeedback = message;
    this.interactionText.setText(message);
    this.treePuzzleFeedbackTimer?.remove(false);
    this.treePuzzleFeedbackTimer = this.time.delayedCall(2500, () => {
      this.treePuzzleFeedback = "";
    });
  }

  solveTreePuzzle() {
    if (this.treePuzzleSolved) {
      return;
    }

    this.treePuzzleSolved = true;
    localStorage.setItem("forestTreePuzzleSolved", "true");
    audioDirector.playSfx("success");

    this.treePuzzleTrees.forEach((tree) => {
      tree.glow.setVisible(true);
      tree.target.setFillStyle(0x667751);
    });

    this.treeCircleGlow.setVisible(true);
    this.tweens.add({
      targets: this.treeCircleGlow,
      scaleX: 1.28,
      scaleY: 1.28,
      alpha: 0.42,
      duration: 700,
      yoyo: true,
      repeat: 2,
      ease: "Sine.InOut"
    });

    this.blockedPathSolids.forEach((solid) => {
      solid.body.enable = false;
      solid.setVisible(false);
    });
    this.drawPath(2620, 1100, 2935, 1100, 76);
    this.blockedPathLabel.setText("PATH OPEN");
    this.treeSequenceText.setText("TREE SEQUENCE: COMPLETE");
    this.objectiveText.setText(
      getObjectiveText(
        this.keyCollected,
        this.brassLensCollected,
        true,
        true
      )
    );
    this.showTreePuzzleFeedback(
      "The circle awakens. A path opens deeper in the forest."
    );
  }

  drawPath(x1, y1, x2, y2, width) {
    const length = Phaser.Math.Distance.Between(x1, y1, x2, y2);
    const angle = Phaser.Math.Angle.Between(x1, y1, x2, y2);
    const path = this.textures.exists("island-path")
      ? this.add.tileSprite(
        (x1 + x2) / 2,
        (y1 + y2) / 2,
        length,
        width,
        "island-path"
      ).setAlpha(0.88)
      : this.add.rectangle(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      length,
      width,
      0x624a34,
      0.88
      );
    path.setRotation(angle);
    path.setDepth(-2);

    this.add.rectangle(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      length,
      width * 0.28,
      0x8a6b48,
      0.28
    ).setRotation(angle).setDepth(-1);
  }

  createForestTree(x, y, scale = 1, solid = true) {
    const variants = ["tree-canopy-oak", "tree-canopy-pine", "tree-canopy-willow"];
    const variantIndex = (this.forestTreeIndex + Math.round(x + y)) % variants.length;
    this.forestTreeIndex += 1;
    const canopy = addArtSprite(
      this,
      variants[variantIndex],
      x,
      y - 22 * scale,
      146 * scale,
      164 * scale,
      3
    );
    if (canopy) {
      this.forestTreeVisuals.push(canopy);
      if (!solid) {
        return;
      }
    }

    const trunk = this.createSolidRectangle(
      x,
      y + 20 * scale,
      28 * scale,
      76 * scale,
      0x49392d,
      0
    );
    trunk.setDepth(1);

    if (!canopy) {
      trunk.setFillStyle(0x49392d, 1);
      this.add.ellipse(x, y - 35 * scale, 118 * scale, 92 * scale, 0x203a2a).setDepth(2);
      this.add.ellipse(x - 18 * scale, y - 51 * scale, 72 * scale, 54 * scale, 0x2d4a33).setDepth(3);
    }
  }

  // A dense treeline that seals the forest. The canopies are decoration, the
  // blocking itself is done by the invisible wall that stands behind them.
  createForestTreeline(x, yStart, yEnd) {
    const step = 62;
    for (let y = yStart; y <= yEnd; y += step) {
      const jitter = ((Math.abs(y) % 124) - 62) * 0.18;
      this.createForestTree(x + jitter, y, 1.05, false);
    }
  }

  createRock(x, y, width, height) {
    const rock = this.createSolidRectangle(x, y, width, height, 0x68685e, 0);
    rock.setRotation(-0.12);
    rock.setDepth(1);
    const rockArt = addArtSprite(this, "shore-rock", x, y, width * 1.35, height * 1.35, 2);
    if (!rockArt) {
      rock.setFillStyle(0x68685e, 1);
      this.add.ellipse(x - 8, y - 8, width * 0.65, height * 0.4, 0x858579, 0.45).setDepth(2);
    }

    return rock;
  }

  showForestMessage(message) {
    this.forestFeedbackMessage = message;
    this.interactionText.setText(message);
    this.forestFeedbackTimer?.remove(false);
    this.forestFeedbackTimer = this.time.delayedCall(9000, () => {
      this.forestFeedbackMessage = "";
    });
  }

  createSolidRectangle(x, y, width, height, color, alpha = 1) {
    const solid = this.add.rectangle(x, y, width, height, color, alpha);

    this.physics.add.existing(solid, true);
    this.solidObjects.push(solid);

    return solid;
  }
}

class LighthouseUpperScene extends Phaser.Scene {
  constructor() {
    super("LighthouseUpperScene");
  }

  create() {
    if (localStorage.getItem("lighthouseLightPuzzleSolved") !== "true") {
      this.scene.start("LighthouseScene");
      return;
    }

    this.keyCollected = localStorage.getItem("oldKey") === "true";
    this.brassLensCollected = localStorage.getItem("brassLens") === "true";
    this.clueFound = localStorage.getItem("lighthouseUpperClueFound") === "true";
    this.solidObjects = [];

    this.physics.world.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Decorative placeholder fills kept exactly as before; art layers sit
    // above them and tint with the world state (Phase 2E). The floor fill
    // drops to depth -9 so the deck tileSprite at -8 renders above it —
    // the Phase 2D lesson (wall art under the floor layer).
    this.add.rectangle(480, 270, GAME_WIDTH, GAME_HEIGHT, 0x161e1d)
      .setDepth(-10);
    this.add.rectangle(480, 270, 860, 460, 0x4a4438)
      .setDepth(-9);

    const plankLines = [];
    for (let y = 80; y <= 460; y += 34) {
      plankLines.push(
        this.add.line(0, 0, 55, y, 905, y, 0x74654e, 0.28)
          .setLineWidth(2)
          .setDepth(-1)
      );
    }

    // Lamp-room deck and wall cladding (Phase 2E art pass), layered above
    // the placeholder fills with the original rectangle rendering as the
    // fallback when a texture is missing.
    if (this.textures.exists("tile-lighthouse-upper-floor")) {
      this.floorArt = this.add.tileSprite(480, 270, 860, 460, "tile-lighthouse-upper-floor")
        .setDepth(-8);
      // The placeholder plank lines would stripe the deck art; hide them
      // only when the art loaded (fallback path keeps them).
      plankLines.forEach((line) => line.setVisible(false));
    }
    if (this.textures.exists("tile-lighthouse-upper-wall")) {
      // Cladding over the top band and side piers, above the solids but
      // below props/player.
      this.wallArtTop = this.add.tileSprite(480, 45, 840, 50, "tile-lighthouse-upper-wall")
        .setDepth(0.5);
      this.wallArtLeft = this.add.tileSprite(55, 270, 50, 450, "tile-lighthouse-upper-wall")
        .setDepth(0.5);
      this.wallArtRight = this.add.tileSprite(905, 270, 50, 450, "tile-lighthouse-upper-wall")
        .setDepth(0.5);
    }

    this.createSolidRectangle(480, 45, 840, 50, 0x5b594f);
    this.createSolidRectangle(55, 270, 50, 450, 0x5b594f);
    this.createSolidRectangle(905, 270, 50, 450, 0x5b594f);
    this.createSolidRectangle(80, 490, 40, 50, 0x5b594f);
    this.createSolidRectangle(530, 490, 740, 50, 0x5b594f);

    // The window frames a distant island and forest silhouette.
    const windowArt = this.add.rectangle(520, 140, 372, 166, 0x342c23);
    windowArt.setDepth(-6);
    this.add.rectangle(520, 140, 340, 136, 0x243b47).setDepth(-6);
    this.add.circle(630, 105, 22, 0xd7c997, 0.78).setDepth(-6);
    this.add.ellipse(515, 183, 300, 42, 0x23342f).setDepth(-6);
    this.add.ellipse(480, 178, 110, 30, 0x1b3028).setDepth(-6);
    this.add.ellipse(590, 176, 100, 26, 0x1b3028).setDepth(-6);

    [445, 470, 495, 535, 565, 595].forEach((x, index) => {
      const height = 25 + (index % 3) * 9;
      this.add.triangle(
        x,
        157,
        x - 11,
        157 + height,
        x + 11,
        157 + height,
        0x17271f
      ).setDepth(-6);
    });

    this.add.rectangle(520, 56, 18, 130, 0x806a49).setDepth(-6);
    this.add.rectangle(350, 140, 14, 150, 0x806a49).setDepth(-6);
    this.add.rectangle(690, 140, 14, 150, 0x806a49).setDepth(-6);
    this.add.rectangle(520, 225, 354, 14, 0x806a49).setDepth(-6);

    this.createSolidRectangle(265, 345, 92, 90, 0x584c3c);
    this.createSolidRectangle(760, 350, 82, 100, 0x554938);
    this.add.rectangle(265, 308, 96, 12, 0x786346).setDepth(1);
    this.add.rectangle(760, 307, 86, 12, 0x786346).setDepth(1);

    this.createSolidRectangle(535, 355, 160, 62, 0x544735);
    this.add.rectangle(535, 321, 172, 14, 0x7a6648).setDepth(1);
    this.journal = this.add.rectangle(525, 308, 42, 10, 0xb6a47d);
    this.add.line(0, 0, 510, 307, 540, 307, 0x665b48)
      .setLineWidth(2)
      .setDepth(1);

    // Keeper's journal on its reading stand — art replaces the placeholder
    // rectangle visual, which stays in place as the interaction target
    // (hidden behind the art at the same position).
    const journalArt = addArtSprite(this, "lu-keeper-journal", 525, 310, 88, 56, 2);
    if (journalArt) {
      this.journal.setAlpha(0);
    }

    this.add.circle(170, 145, 28, 0xb0925d, 0.35);
    this.add.circle(170, 145, 7, 0xd8be81, 0.8);
    this.add.rectangle(845, 176, 34, 58, 0x4d473d);
    this.add.rectangle(845, 141, 30, 12, 0x806a49);

    // Wall dressing and lamp-room fixtures (Phase 2E art pass). None of
    // these carry physics bodies — the solids above are unchanged.
    addArtSprite(this, "lu-barometer", 170, 150, 44, 72, 2);
    addArtSprite(this, "lu-chart-drawer", 265, 355, 96, 72, 1);
    addArtSprite(this, "lu-rain-barrel", 845, 385, 64, 76, 1);
    addArtSprite(this, "lu-signal-flags", 255, 130, 52, 60, 2);
    addArtSprite(this, "lu-storm-pane", 790, 150, 72, 96, 2);
    addArtSprite(this, "lu-rope-coil", 130, 470, 56, 40, 2);
    addArtSprite(this, "lu-sea-spray", 400, 470, 90, 56, -6);
    addArtSprite(this, "lu-sea-spray", 720, 250, 80, 50, -6);

    this.exitDoor = this.add.rectangle(130, 490, 56, 16, 0x33261c);
    this.add.circle(148, 490, 3, 0xd4ac62);

    // Lantern assembly — the room's centrepiece. Glow decal sits behind,
    // core in front, drawn above the placeholder rectangles. The moon-veil
    // sits inside the window opening (its salt-cloud sky), not floating
    // over the wall.
    addArtSprite(this, "lu-lamp-glow", 520, 170, 160, 160, -5);
    addArtSprite(this, "lu-lantern-core", 520, 170, 120, 150, 3);
    addArtSprite(this, "lu-moon-veil", 520, 140, 340, 136, -5);

    this.player = createPlayer(this, 135, 430);
    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });

    createPlayerControls(this);
    this.cameras.main.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    // High and airy: the vignette eases off and the wash brightens, so the
    // top of the tower reads as open sky after the rooms below.
    this.atmospherePalette = {
      normalWashColor: 0x2a4050,
      lightWashColor: 0xe6c88f,
      normalWashAlphaScale: 0.9,
      lightWashAlphaScale: 1.1,
      vignetteAlphaScale: 0.75
    };
    createAtmosphere(this);

    createGameUI(this);
    this.objectiveText.setText(
      getObjectiveText(
        this.keyCollected,
        this.brassLensCollected,
        this.clueFound
      )
    );

    this.storyText = this.add.text(
      GAME_WIDTH / 2,
      300,
      "",
      {
        fontFamily: "Arial",
        fontSize: "17px",
        color: "#f1e6c8",
        backgroundColor: "#101614cc",
        padding: { left: 14, right: 14, top: 10, bottom: 10 },
        wordWrap: { width: 760 },
        align: "center"
      }
    )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(110)
      .setVisible(false);

    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.interactionSystem.addInteractable({
      target: this.journal,
      range: 90,
      prompt: () => this.clueFound
        ? "The journal mentions the forest and a second key."
        : "E: Inspect Journal",
      sfx: "clue",
      action: () => this.inspectJournal()
    });

    this.interactionSystem.addInteractable({
      target: this.exitDoor,
      range: 80,
      prompt: "E: Return",
      sfx: "door",
      action: () => {
        startSceneWithFade(this, "LighthouseScene", { returnFromUpper: true });
      }
    });

    audioDirector.setGameplayAmbience("lighthouse-upper");
    this.applyUpperWorldState();
    fadeInSceneOnArrival(this);
  }

  // Phase 2E: keep the NORMAL/LIGHT distinction readable over the new art by
  // tinting the art layers in the same spirit as the Lighthouse scene below
  // (DECISION_LOG D8) — cool sea-glass in NORMAL, warm lantern amber in
  // LIGHT. Fill recolors and gameplay behavior are untouched.
  applyUpperWorldState() {
    const state = worldState.current;
    const tint = state === WORLD_STATES.LIGHT ? 0xffe2ac : 0x9fb4ae;
    this.floorArt?.setTint(tint);
    this.wallArtTop?.setTint(tint);
    this.wallArtLeft?.setTint(tint);
    this.wallArtRight?.setTint(tint);
  }

  update() {
    movePlayer(this);
    this.interactionSystem.update();
    updateInventoryUI(this);
  }

  inspectJournal() {
    if (this.clueFound) {
      this.showStoryMessage(
        "The journal mentions the forest and a second key."
      );
      return;
    }

    this.clueFound = true;
    localStorage.setItem("lighthouseUpperClueFound", "true");
    this.objectiveText.setText(
      getObjectiveText(
        this.keyCollected,
        this.brassLensCollected,
        this.clueFound
      )
    );
    this.showStoryMessage(
      "Observation Log - Day 17\n" +
      "The lighthouse beam reached the forest tonight.\n" +
      "For a few seconds, the trees reflected the same symbols carved into the lighthouse mechanism.\n" +
      "If the old records are correct, the forest is hiding the second key."
    );
  }

  showStoryMessage(message) {
    this.storyText.setText(message).setVisible(true);
    this.storyMessageTimer?.remove(false);
    this.storyMessageTimer = this.time.delayedCall(9000, () => {
      this.storyText.setVisible(false);
    });
  }

  createSolidRectangle(x, y, width, height, color) {
    const solid = this.add.rectangle(x, y, width, height, color);

    this.physics.add.existing(solid, true);
    this.solidObjects.push(solid);

    return solid;
  }
}

class UndergroundTunnelsScene extends Phaser.Scene {
  constructor() {
    super("UndergroundTunnelsScene");
  }

  init(data) {
    this.devCheatBypass = data?.devCheatBypass === true;
    this.returnFromResearchStation = data?.returnFromResearchStation === true;
  }

  create() {
    if (
      !this.devCheatBypass
      && localStorage.getItem("forestEchoGateSolved") !== "true"
    ) {
      this.scene.start("ForestScene");
      return;
    }

    this.tunnelLogFound = localStorage.getItem("tunnelLogFound") === "true";
    this.tunnelSymbolsFound = localStorage.getItem("tunnelSymbolsFound") === "true";
    this.sealedDoorPuzzleSolved = localStorage.getItem("sealedDoorPuzzleSolved") === "true";
    this.deepTunnelResearchRecordFound = localStorage.getItem("deepTunnelResearchRecordFound") === "true";
    this.deepSectionEntered = false;
    this.deepResonanceLastState = null;
    this.sealedDoorSequence = [];
    this.solidObjects = [];

    this.physics.world.setBounds(0, 0, 5000, 2200);
    this.add.rectangle(2500, 1100, 5000, 2200, 0x111817)
      .setDepth(-20);

    this.createTunnelFloor();
    this.createTunnelWalls();
    this.createTunnelFeatures();
    this.createDeeperTunnelFeatures();
    this.createSealedDoorPuzzle();

    const returnSpawn = this.returnFromResearchStation
      && this.deepTunnelResearchRecordFound
      ? { x: 4620, y: 1200 }
      : { x: 150, y: 1100 };
    this.player = createPlayer(this, returnSpawn.x, returnSpawn.y);
    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });

    createPlayerControls(this);
    this.lightShiftKey = this.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.L
    );
    this.cameras.main.setBounds(0, 0, 5000, 2200);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setZoom(1.05);

    // Deep and cold: a heavier wash and a tight vignette press in around the
    // player in NORMAL; LIGHT reads like a lantern lit against the dark.
    this.atmospherePalette = {
      normalWashColor: 0x0a1620,
      lightWashColor: 0xc9a35f,
      normalWashAlphaScale: 2.1,
      lightWashAlphaScale: 2.4,
      vignetteAlphaScale: 1.45
    };
    createAtmosphere(this);

    createGameUI(this);
    if (import.meta.env.DEV) {
      window.__sealedDoorTestScene = this;
    }
    this.objectiveText.setText(this.getObjectiveText());

    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );

    this.createTunnelInteractions();
    this.applyTunnelWorldState();

    audioDirector.setGameplayAmbience("tunnels");
    fadeInSceneOnArrival(this);
  }

  createTunnelFloor() {
    const floorSections = [
      [900, 1100, 1300, 520, 0x222b28],
      [1900, 850, 850, 400, 0x202927],
      [2550, 1500, 900, 500, 0x1d2724],
      [3220, 1100, 520, 620, 0x202a27],
      [2920, 850, 720, 350, 0x202927],
      [3600, 1100, 650, 620, 0x202a27],
      [4110, 1100, 260, 470, 0x252d29],
      [4530, 1130, 860, 980, 0x252c29]
    ];

    floorSections.forEach(([x, y, width, height, color]) => {
      this.add.rectangle(x, y, width, height, color, 0.95)
        .setDepth(-9);
    });

    if (this.textures.exists("tile-tunnels-floor")) {
      floorSections.forEach(([x, y, width, height]) => {
        this.add.tileSprite(x, y, width, height, "tile-tunnels-floor")
          .setDepth(-8);
      });
    } else {
      for (let x = 140; x < 4900; x += 120) {
        for (let y = 120; y < 2080; y += 120) {
          if ((x + y) % 240 < 120) {
            this.add.rectangle(x, y, 74, 74, 0x1a2421, 0.72)
              .setDepth(-8);
          }
        }
      }
    }

    this.add.rectangle(805, 1100, 850, 18, 0x6d6b5e, 0.18)
      .setDepth(-7);
    this.add.rectangle(1900, 850, 18, 320, 0x6d6b5e, 0.18)
      .setDepth(-7);
    this.add.rectangle(2550, 1500, 18, 360, 0x6d6b5e, 0.18)
      .setDepth(-7);
  }

  createTunnelWalls() {
    const walls = [
      [80, 1100, 40, 2040],
      [4920, 1100, 40, 2040],
      [2500, 80, 4840, 40],
      [2500, 2120, 4840, 40],
      [520, 870, 40, 460],
      [520, 1340, 40, 500],
      [1460, 620, 40, 420],
      [1460, 1230, 40, 620],
      [2180, 520, 40, 420],
      [2180, 1210, 40, 650],
      [2860, 580, 40, 420],
      [2860, 1260, 40, 600],
      [3260, 400, 40, 500],
      [3260, 1420, 40, 500],
      [1120, 620, 760, 40],
      [1600, 1060, 40, 420],
      [1960, 1080, 40, 500],
      [2380, 1180, 40, 500],
      [2760, 610, 40, 420],
      [2760, 1370, 40, 520],
      [3600, 950, 1000, 40],
      [3600, 1250, 1000, 40],
      [4100, 800, 40, 300],
      [4100, 1435, 40, 370],
      [4530, 640, 860, 40],
      [4530, 1640, 860, 40]
    ];

    walls.forEach(([x, y, width, height]) => {
      this.createTunnelWall(x, y, width, height);
    });

    this.sealedDoorway = this.add.rectangle(3340, 1100, 70, 260, 0x4d4c47)
      .setDepth(5);
    this.physics.add.existing(this.sealedDoorway, true);
    this.solidObjects.push(this.sealedDoorway);
    const doorwayArt = addArtSprite(this, "tu-sealed-door", 3340, 1100, 78, 268, 5);
    if (!doorwayArt) {
      this.add.rectangle(3340, 1100, 46, 210, 0x151817)
        .setDepth(6);
      this.add.circle(3340, 1100, 10, 0x5d5b51)
        .setDepth(7);
    }
    this.sealedDoorOpenGlow = this.add.rectangle(3340, 1100, 88, 270, 0x72d9b8, 0.12)
      .setVisible(this.sealedDoorPuzzleSolved)
      .setDepth(4);

    if (this.sealedDoorPuzzleSolved) {
      this.sealedDoorway.body.enable = false;
      this.sealedDoorway.setVisible(false);
    }
  }

  createTunnelWall(x, y, width, height) {
    const wall = this.add.rectangle(x, y, width, height, 0x343c39);
    this.physics.add.existing(wall, true);
    this.solidObjects.push(wall);

    // Ashlar stone facing over the collision body; the collision rectangle
    // itself stays invisible so the geometry is untouched.
    if (this.textures.exists("tile-tunnels-wall")) {
      wall.setFillStyle(0x343c39, 0);
      this.add.tileSprite(x, y, width, height, "tile-tunnels-wall")
        .setDepth(wall.depth);
    }

    return wall;
  }

  createTunnelFeatures() {
    const supportPositions = [
      [520, 710], [1080, 520], [1340, 1420], [1780, 560],
      [2050, 1330], [2380, 660], [2760, 1280], [3180, 580]
    ];

    supportPositions.forEach(([x, y]) => {
      const support = this.add.rectangle(x, y, 24, 150, 0x4d3b2c, 0)
        .setDepth(4);
      this.physics.add.existing(support, true);
      this.solidObjects.push(support);
      const supportArt = addArtSprite(this, "tu-support", x, y, 66, 160, 4);
      if (!supportArt) {
        support.setFillStyle(0x4d3b2c, 1);
        this.add.rectangle(x - 18, y - 70, 60, 16, 0x6f5b3d)
          .setDepth(5);
      }
    });

    const cratePositions = [
      [760, 760], [1030, 1320], [1690, 690], [1980, 1030],
      [2410, 1420], [2700, 900], [3060, 1280]
    ];

    cratePositions.forEach(([x, y], index) => {
      const crate = this.add.rectangle(x, y, 88, 88, index % 2 ? 0x554b3c : 0x4b4136, 0)
        .setDepth(3);
      this.physics.add.existing(crate, true);
      this.solidObjects.push(crate);
      const crateArt = addArtSprite(this, "tu-crate", x, y, 98, 98, 4)
        ?? addArtSprite(this, "prop-crate", x, y, 98, 98, 4);
      if (!crateArt) {
        crate.setFillStyle(index % 2 ? 0x554b3c : 0x4b4136, 1);
        crate.setStrokeStyle(5, 0x76624a);
        this.add.rectangle(x, y, 48, 48, 0x36332d, 0.55).setDepth(4);
      }
    });

    this.createPool(2400, 1560, 300, 120);
    this.createCable(575, 930, 800, 32);
    this.createCable(1980, 548, 420, 32);
    this.createCable(2440, 1510, 520, 32);

    // Decorative pipe runs along the tunnel walls (no collision).
    addArtSprite(this, "tu-pipe-run", 1560, 662, 560, 44, 3);
    addArtSprite(this, "tu-pipe-run", 3830, 900, 480, 44, 3);
    addArtSprite(this, "tu-pipe-vertical", 2210, 760, 44, 170, 3);
    addArtSprite(this, "tu-pipe-vertical", 3660, 1080, 44, 190, 3);

    // Environmental dressing: barrels, lanterns, rubble and moss.
    addArtSprite(this, "tu-barrel", 1085, 1390, 62, 80, 4);
    addArtSprite(this, "tu-barrel", 2935, 905, 62, 80, 4);
    addArtSprite(this, "tu-lantern", 1120, 590, 34, 54, 5);
    addArtSprite(this, "tu-lantern", 2740, 660, 34, 54, 5);
    addArtSprite(this, "tu-lantern", 4200, 900, 34, 54, 5);
    addArtSprite(this, "tu-debris", 1330, 1470, 130, 60, 3);
    addArtSprite(this, "tu-debris", 3060, 950, 120, 56, 3);
    addArtSprite(this, "tu-debris", 4420, 1520, 140, 62, 3);
    addArtSprite(this, "tu-moss-patch", 760, 1420, 150, 46, -6);
    addArtSprite(this, "tu-moss-patch", 3480, 1330, 150, 46, -6);
    addArtSprite(this, "tu-moss-patch", 4640, 1550, 170, 50, -6);

    this.roots = [
      this.add.rectangle(220, 220, 20, 1300, 0x2f4a36, 0.45),
      this.add.rectangle(3370, 520, 20, 1050, 0x2f4a36, 0.45),
      this.add.rectangle(700, 200, 1180, 20, 0x2f4a36, 0.45)
    ];

    this.tunnelSymbols = this.add.rectangle(1390, 1250, 90, 90, 0x5e5a48, 0)
      .setDepth(5);
    this.physics.add.existing(this.tunnelSymbols, true);
    this.solidObjects.push(this.tunnelSymbols);
    const symbolArt = addArtSprite(this, "tu-wall-symbols", 1390, 1250, 96, 96, 5);
    if (!symbolArt) {
      this.tunnelSymbols.setFillStyle(0x5e5a48, 1);
    }
    this.tunnelSymbolMarks = this.add.text(1390, 1250, "^\nO\n~", {
      fontFamily: "Arial",
      fontSize: "26px",
      color: "#b4b394",
      align: "center"
    }).setOrigin(0.5).setDepth(6).setVisible(false);

    this.brokenEquipment = this.add.rectangle(2050, 1030, 140, 100, 0x373b38, 0)
      .setDepth(4);
    this.physics.add.existing(this.brokenEquipment, true);
    this.solidObjects.push(this.brokenEquipment);
    const equipmentArt = addArtSprite(this, "tu-broken-equipment", 2050, 1030, 150, 108, 4);
    if (!equipmentArt) {
      this.brokenEquipment.setFillStyle(0x373b38, 1);
      this.add.rectangle(2050, 1030, 90, 54, 0x4c514d, 0.8)
        .setDepth(5);
      this.add.rectangle(2050, 990, 110, 12, 0x8a5f45)
        .setDepth(6);
    }

    this.maintenanceLog = this.add.rectangle(1780, 850, 90, 130, 0x4b4032, 0)
      .setDepth(4);
    this.physics.add.existing(this.maintenanceLog, true);
    this.solidObjects.push(this.maintenanceLog);
    const logArt = addArtSprite(this, "tu-maintenance-log", 1780, 850, 96, 118, 4);
    if (!logArt) {
      this.maintenanceLog.setFillStyle(0x4b4032, 1);
    }
    this.add.text(1780, 850, "3", {
      fontFamily: "Arial",
      fontSize: "24px",
      color: "#d8c794"
    }).setOrigin(0.5).setDepth(5);

    this.tunnelGlow = this.add.rectangle(1800, 1100, 3200, 2000, 0x050908, 0.55)
      .setDepth(20);
  }

  createDeeperTunnelFeatures() {
    this.deepChamberGlow = this.add.rectangle(4530, 1130, 820, 930, 0x93c79b, 0.16)
      .setDepth(19)
      .setVisible(false);

    [170, 118, 66].forEach((radius, index) => {
      this.add.circle(4380, 1040, radius, 0x6d8c70, 0.035)
        .setStrokeStyle(3, index === 0 ? 0x617663 : 0x82967a, 0.5)
        .setDepth(-4 + index);
    });

    this.deepResonanceMarker = this.add.circle(4380, 1040, 24, 0x65725e)
      .setDepth(5);
    addArtSprite(this, "tu-resonance-core", 4380, 1040, 62, 78, 6);
    this.add.circle(4380, 1040, 12, 0x9ca875, 0.65)
      .setDepth(6);

    this.deepInscription = this.add.text(
      4530,
      755,
      "THE EARTH REMEMBERS EACH BEAM\nTHREE PULSES ANSWER BELOW",
      {
        fontFamily: "Arial",
        fontSize: "22px",
        color: "#c8ddb5",
        align: "center",
        lineSpacing: 8,
        wordWrap: { width: 720 }
      }
    ).setOrigin(0.5).setDepth(7).setVisible(false);

    this.deepResearchRecord = this.add.rectangle(4630, 1360, 88, 54, 0x8a7650)
      .setDepth(5)
      .setStrokeStyle(3, 0xc5b27c);
    addArtSprite(this, "tu-survey-record", 4630, 1360, 88, 56, 6);
    this.add.text(4630, 1360, "R", {
      fontFamily: "Arial",
      fontSize: "20px",
      color: "#4a4939",
      fontStyle: "bold"
    }).setOrigin(0.5).setDepth(7);
    this.deepResearchRecordText = this.add.text(
      4630,
      1500,
      "SURVEY RECORD 07\nResonant samples carry the lighthouse pulse below the island.\nSend the recovered core to the Research Station on the North Shelf; its receiver can verify the signal.",
      {
        fontFamily: "Arial",
        fontSize: "16px",
        color: "#e1d6ae",
        align: "center",
        lineSpacing: 5,
        wordWrap: { width: 400 }
      }
    )
      .setOrigin(0.5)
      .setDepth(7)
      .setVisible(this.deepTunnelResearchRecordFound);

    this.deepReturnChain = this.add.circle(4220, 1480, 22, 0x94794c)
      .setDepth(5)
      .setStrokeStyle(4, 0xc1a66d);
    addArtSprite(this, "tu-return-chain", 4220, 1470, 40, 128, 6);

    addArtSprite(this, "tu-station-portal", 4790, 1100, 96, 246, 2);
    this.add.rectangle(4790, 1100, 90, 240, 0x36433a, 0)
      .setDepth(2)
      .setStrokeStyle(5, 0x829274);
    this.add.text(4790, 950, "NORTH SHELF\nRESEARCH STATION", {
      fontFamily: "Arial",
      fontSize: "16px",
      color: "#d6dfc7",
      align: "center",
      lineSpacing: 5
    }).setOrigin(0.5).setDepth(7);
    this.researchStationEntry = this.add.circle(4790, 1100, 18, 0xffffff, 0.01)
      .setDepth(3);
  }

  createSealedDoorPuzzle() {
    const mechanismData = [
      { x: 2980, y: 1020, symbol: "MOON", glyph: "M" },
      { x: 3080, y: 1160, symbol: "EYE", glyph: "E" },
      { x: 3190, y: 1000, symbol: "LIGHTHOUSE", glyph: "L" }
    ];

    this.sealedDoorMechanisms = mechanismData.map((mechanism, index) => {
      const target = this.add.circle(mechanism.x, mechanism.y, 28, 0x4d514b)
        .setDepth(5);
      this.physics.add.existing(target, true);
      const glyph = this.add.text(mechanism.x, mechanism.y, mechanism.glyph, {
        fontFamily: "Arial",
        fontSize: "30px",
        color: "#a8b8a8"
      }).setOrigin(0.5).setDepth(6).setVisible(false);
      const rim = this.add.circle(mechanism.x, mechanism.y, 36, 0x6b6b5e, 0.18)
        .setDepth(4);

      return { ...mechanism, target, glyph, rim, index };
    });

    this.puzzlePanel = this.add.rectangle(GAME_WIDTH / 2, 435, 760, 72, 0x101614, 0.72)
      .setScrollFactor(0)
      .setDepth(100);
    this.puzzleTitle = this.add.text(22, 416, "SEALED DOOR SEQUENCE", {
      fontFamily: "Arial",
      fontSize: "16px",
      color: "#d4e0d4"
    }).setScrollFactor(0).setDepth(101);
    this.puzzleSequenceText = this.add.text(360, 418, "CURRENT: -", {
      fontFamily: "Arial",
      fontSize: "16px",
      color: "#b7c9bc"
    }).setScrollFactor(0).setDepth(101);
    this.puzzleStatusText = this.add.text(22, 444, "Explore the markers and watch the light.", {
      fontFamily: "Arial",
      fontSize: "13px",
      color: "#8da18f"
    }).setScrollFactor(0).setDepth(101);

    if (this.sealedDoorPuzzleSolved) {
      this.puzzleSequenceText.setText("CURRENT: COMPLETE");
      this.puzzleStatusText.setText("The doorway is open. The deeper passage is accessible.");
    }
  }

  createPool(x, y, width, height) {
    const pool = this.add.rectangle(x, y, width, height, 0x17424a, 0.5)
      .setDepth(-6)
      .setStrokeStyle(3, 0x4a7f86, 0.45);
    if (!addArtSprite(this, "tu-water-pool", x, y, width + 40, height + 50, -5)) {
      for (let i = 0; i < 7; i++) {
        this.add.rectangle(x - width / 2 + 35 + i * 42, y + 15, 18, 4, 0x789ba0, 0.35)
          .setDepth(-5);
      }
    }
    return pool;
  }

  createCable(x, y, length, width) {
    const cable = this.add.rectangle(x + length / 2, y, length, width, 0x4b4d48)
      .setDepth(2);
    this.add.circle(x, y, 8, 0x77745f).setDepth(3);
    this.add.circle(x + length, y, 8, 0x77745f).setDepth(3);
    return cable;
  }

  createTunnelInteractions() {
    this.interactionSystem.addInteractable({
      target: this.maintenanceLog,
      range: 95,
      prompt: () => this.tunnelLogFound
        ? "The maintenance log has already been read."
        : "E: Read Maintenance Log",
      sfx: "clue",
      action: () => this.inspectMaintenanceLog()
    });

    this.interactionSystem.addInteractable({
      target: this.brokenEquipment,
      range: 105,
      prompt: "E: Inspect Broken Equipment",
      sfx: "clue",
      action: () => this.interactionText.setText(
        "The machine is dead, but the cables still run deeper into the tunnels."
      )
    });

    this.interactionSystem.addInteractable({
      target: this.tunnelSymbols,
      range: 110,
      prompt: () => {
        if (!this.tunnelSymbolsFound) {
          return "E: Examine Wall Symbols";
        }

        return worldState.current === WORLD_STATES.LIGHT
          ? "E: Read the revealed wall inscription"
          : "The wall symbols have already been examined.";
      },
      sfx: "clue",
      action: () => this.inspectTunnelSymbols()
    });

    this.sealedDoorMechanisms.forEach((mechanism) => {
      this.interactionSystem.addInteractable({
        target: mechanism.target,
        range: 95,
        isAvailable: () => !this.sealedDoorPuzzleSolved,
        prompt: () => this.sealedDoorPuzzleSolved
          ? "The mechanism is already settled."
          : `E: Select ${mechanism.symbol} Marker`,
        sfx: "progress",
        action: () => this.selectSealedDoorMechanism(mechanism)
      });
    });

    this.interactionSystem.addInteractable({
      target: this.sealedDoorway,
      range: 120,
      prompt: () => this.sealedDoorPuzzleSolved
        ? "The deeper tunnel passage is open."
        : "E: Inspect Sealed Doorway",
      sfx: "locked",
      action: () => this.inspectSealedDoorway()
    });

    this.interactionSystem.addInteractable({
      target: this.createTunnelExit(),
      range: 100,
      prompt: "E: Return to Forest",
      sfx: "door",
      action: () => startSceneWithFade(this, "ForestScene", { returnToEchoGate: true })
    });

    this.interactionSystem.addInteractable({
      target: this.createFloodedPassageMarker(),
      range: 120,
      prompt: "E: Inspect Flooded Passage",
      sfx: "locked",
      action: () => this.interactionText.setText(
        "Water blocks the direct route. Follow the raised edge around the passage."
      )
    });

    this.interactionSystem.addInteractable({
      target: this.deepResonanceMarker,
      range: 100,
      isAvailable: () => this.sealedDoorPuzzleSolved,
      prompt: "E: Examine Resonance Core",
      sfx: "progress",
      action: () => this.inspectDeepResonanceCore()
    });

    this.interactionSystem.addInteractable({
      target: this.deepResearchRecord,
      range: 105,
      isAvailable: () => this.sealedDoorPuzzleSolved,
      prompt: () => this.deepTunnelResearchRecordFound
        ? "The Research Station field record is already secured."
        : "E: Read Survey Field Record",
      sfx: "clue",
      action: () => this.inspectDeepResearchRecord()
    });

    this.interactionSystem.addInteractable({
      target: this.deepReturnChain,
      range: 100,
      isAvailable: () => this.sealedDoorPuzzleSolved,
      prompt: "E: Pull the return chain to the doorway",
      sfx: "door",
      action: () => this.returnToSealedDoorway()
    });

    this.interactionSystem.addInteractable({
      target: this.researchStationEntry,
      range: 110,
      isAvailable: () => this.sealedDoorPuzzleSolved && this.deepTunnelResearchRecordFound,
      prompt: "E: Enter the Research Station — North Shelf",
      sfx: "door",
      action: () => startSceneWithFade(this, "ResearchStationScene", {
        devCheatBypass: this.devCheatBypass
      })
    });
  }

  inspectDeepResonanceCore() {
    this.deepResonanceLastState = worldState.current;
    this.deepResonanceMarker.setFillStyle(
      worldState.current === WORLD_STATES.LIGHT ? 0xb0db9b : 0x65725e
    );
    this.objectiveText.setText(worldState.current === WORLD_STATES.LIGHT
      ? "Three pale bands answer the beam; their pulse fades toward a distant station receiver."
      : "The mineral core is cold in NORMAL. Faint grooves point inward, but no pulse is visible.");
    this.interactionText.setText(worldState.current === WORLD_STATES.LIGHT
      ? "In LIGHT, three pale bands answer the beam. Their pulse fades toward a distant station receiver."
      : "The mineral core is cold in NORMAL. Hairline grooves point inward, but no pulse is visible.");
  }

  inspectDeepResearchRecord() {
    this.deepTunnelResearchRecordFound = true;
    localStorage.setItem("deepTunnelResearchRecordFound", "true");
    this.deepResearchRecordText.setVisible(true);
    this.interactionText.setText(
      "Survey Record 07: Resonant samples carry the lighthouse pulse below the island. " +
      "Send the recovered core to the Research Station on the North Shelf; its receiver can verify the signal."
    );
    this.objectiveText.setText(this.getObjectiveText());
  }

  returnToSealedDoorway() {
    this.player.body.reset(3200, 1100);
    this.player.setPosition(3200, 1100);
    this.player.body.setVelocity(0, 0);
  }

  createTunnelExit() {
    const exit = this.add.circle(150, 1100, 22, 0xffffff, 0.01);
    exit.setDepth(3);
    return exit;
  }

  createFloodedPassageMarker() {
    const marker = this.add.circle(2550, 1500, 22, 0xffffff, 0.01);
    marker.setDepth(3);
    return marker;
  }

  inspectMaintenanceLog() {
    if (this.tunnelLogFound) {
      return;
    }

    this.tunnelLogFound = true;
    localStorage.setItem("tunnelLogFound", "true");
    this.interactionText.setText(
      "Maintenance Log - Section 3\n\n" +
      "The lighthouse was never built only to guide ships.\n\n" +
      "The underground machinery predates the village.\n\n" +
      "We were ordered to keep the lower chambers sealed.\n\n" +
      "Something beneath the island responds whenever the lighthouse beam changes."
    );
    this.objectiveText.setText(this.getObjectiveText());
  }

  inspectTunnelSymbols() {
    if (!this.tunnelSymbolsFound) {
      this.tunnelSymbolsFound = true;
      localStorage.setItem("tunnelSymbolsFound", "true");
    }

    const lightActive = worldState.current === WORLD_STATES.LIGHT;
    this.interactionText.setText(lightActive
      ? "Under LIGHT, the grooves resolve: a line runs from the crescent to the eye, rises from the eye to the tower, then curls back to the crescent. A worn notch aligns with the crescent."
      : "The markings are older than the village: a crescent, an open eye, and a tower. Their connecting grooves vanish in the dark."
    );
    this.objectiveText.setText(this.getObjectiveText());
  }

  inspectSealedDoorway() {
    if (this.sealedDoorPuzzleSolved) {
      this.interactionText.setText(
        "The stone doorway has opened. The deeper tunnel section is now accessible."
      );
      return;
    }

    this.interactionText.setText(
      "The sealed doorway has three stone markers. Their meanings change with the lighthouse beam."
    );
    this.objectiveText.setText(
      "Objective: Decode the three-marker sequence and open the sealed doorway."
    );
  }

  selectSealedDoorMechanism(mechanism) {
    if (this.sealedDoorPuzzleSolved) {
      return;
    }

    const expected = SEALED_DOOR_SEQUENCE[this.sealedDoorSequence.length];
    if (mechanism.symbol !== expected) {
      this.sealedDoorSequence = [];
      this.updateSealedDoorPuzzleUI("WRONG - sequence reset");
      this.interactionText.setText(
        "The stone marker rejects the first step. The sequence resets."
      );
      this.sealedDoorMechanisms.forEach((item) => {
        item.rim.setFillStyle(0x6b6b5e, 0.18);
        item.glyph.setAlpha(1);
      });
      audioDirector.playSfx("failure");
      return;
    }

    this.sealedDoorSequence.push(mechanism.symbol);
    mechanism.rim.setFillStyle(0x79d7b8, 0.55);
    mechanism.glyph.setAlpha(0.95);
    this.updateSealedDoorPuzzleUI(`${this.sealedDoorSequence.join(" -> ")}`);

    if (this.sealedDoorSequence.length === SEALED_DOOR_SEQUENCE.length) {
      this.solveSealedDoorPuzzle();
      return;
    }

    this.interactionText.setText(
      `Marker ${this.sealedDoorSequence.length} accepted. Continue the sequence.`
    );
  }

  updateSealedDoorPuzzleUI(status) {
    this.puzzleSequenceText.setText(`CURRENT: ${status}`);
    this.puzzleStatusText.setText(
      "The doorway will open only when the complete cycle is restored."
    );
  }

  solveSealedDoorPuzzle() {
    this.sealedDoorPuzzleSolved = true;
    localStorage.setItem("sealedDoorPuzzleSolved", "true");
    audioDirector.playSfx("success");
    this.sealedDoorway.body.enable = false;
    this.sealedDoorway.setVisible(false);
    this.sealedDoorOpenGlow.setVisible(true);
    this.sealedDoorOpenGlow.setAlpha(0.35);
    this.tweens.add({
      targets: this.sealedDoorOpenGlow,
      alpha: 0.9,
      duration: 350,
      yoyo: true,
      repeat: 1,
      ease: "Sine.InOut"
    });
    this.puzzleSequenceText.setText("CURRENT: COMPLETE");
    this.puzzleStatusText.setText("The doorway opens. The deeper passage is accessible.");
    this.interactionText.setText(
      "The sealed doorway groans open. A narrow tunnel leads deeper into the island."
    );
    this.objectiveText.setText(
      "Objective: Enter the deeper tunnel section."
    );
  }

  getObjectiveText() {
    const storyComplete = getStoryCompleteObjective();
    if (storyComplete) {
      return storyComplete;
    }
    if (this.sealedDoorPuzzleSolved) {
      if (!this.deepSectionEntered) {
        return "Objective: Enter the deeper tunnel section.";
      }

      return this.deepTunnelResearchRecordFound
        ? "Objective: The survey record points toward the Research Station."
        : "Objective: Search the chamber for a Research Station field record.";
    }
    if (this.tunnelLogFound && this.tunnelSymbolsFound) {
      return "Objective: Decode the sealed doorway sequence.";
    }

    return "Objective: Explore the Underground Tunnels.";
  }

  applyTunnelWorldState() {
    const lightActive = worldState.current === WORLD_STATES.LIGHT;
    this.tunnelGlow.setFillStyle(lightActive ? 0x0b1511 : 0x050908, lightActive ? 0.34 : 0.55);
    this.tunnelGlow.setVisible(lightActive);
    this.roots.forEach((root) => {
      root.setAlpha(lightActive ? 0.75 : 0.35);
    });

    this.tunnelSymbols.setFillStyle(
      lightActive ? 0x596c55 : 0x5e5a48
    );
    this.tunnelSymbols.setDepth(lightActive ? 6 : 5);
    this.tunnelSymbolMarks.setVisible(lightActive);
    this.sealedDoorMechanisms.forEach((mechanism) => {
      mechanism.glyph.setVisible(lightActive);
      mechanism.rim.setAlpha(lightActive ? 0.55 : 0.18);
    });
    this.deepChamberGlow.setVisible(lightActive && this.sealedDoorPuzzleSolved);
    this.deepInscription.setVisible(lightActive && this.sealedDoorPuzzleSolved);
    applyAtmosphere(this);

    if (lightActive && !this.sealedDoorPuzzleSolved) {
      this.puzzleStatusText.setText(
        "LIGHT reveals the carved route. Follow the groove from its notched crescent to the eye, then toward the tower."
      );
    } else if (!this.sealedDoorPuzzleSolved) {
      this.puzzleStatusText.setText(
        "Explore the markers and watch the light. The doorway is still sealed."
      );
    }

    updateWorldStateUI(this);
  }

  update() {
    movePlayer(this);
    this.interactionSystem.update();
    updateInventoryUI(this);

    const enteredDeepChamber = this.sealedDoorPuzzleSolved
      && this.player.x >= 4120
      && this.player.y >= 660
      && this.player.y <= 1600;
    if (enteredDeepChamber !== this.deepSectionEntered) {
      this.deepSectionEntered = enteredDeepChamber;
      this.objectiveText.setText(this.getObjectiveText());
    }

    if (Phaser.Input.Keyboard.JustDown(this.lightShiftKey)) {
      toggleLightShift();
      this.applyTunnelWorldState();
    }
  }
}

class ResearchStationScene extends Phaser.Scene {
  constructor() {
    super("ResearchStationScene");
  }

  init(data) {
    this.devCheatBypass = data?.devCheatBypass === true;
  }

  create() {
    if (
      !this.devCheatBypass
      && localStorage.getItem("deepTunnelResearchRecordFound") !== "true"
    ) {
      this.scene.start("UndergroundTunnelsScene");
      return;
    }

    this.researchCalibrationSolved = localStorage.getItem("researchStationCalibrationSolved") === "true";
    this.researchExperimentSolved = localStorage.getItem("researchStationExperimentSolved") === "true";
    this.researchExperimentStage = 0;
    this.researchExperimentEvidence = { office: false, laboratory: false, equipment: false };
    this.researchCalibrationSequence = [];
    this.researchLogRead = false;
    this.researchArchiveRead = false;
    this.researchDeviceInspected = false;
    this.researchDeviceLastState = null;
    this.solidObjects = [];

    this.physics.world.setBounds(0, 0, 3200, 2200);
    this.add.rectangle(1600, 1100, 3200, 2200, 0x131b1c)
      .setDepth(-20);
    this.createStationFloors();
    this.createStationWalls();
    this.createRadioStationDecor();
    this.createStationFixtures();

    this.player = createPlayer(this, 620, 900);
    this.solidObjects.forEach((solid) => {
      this.physics.add.collider(this.player, solid);
    });

    createPlayerControls(this);
    this.lightShiftKey = this.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.L
    );
    this.cameras.main.setBounds(0, 0, 3200, 2200);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setZoom(1.05);

    // Sterile station light: a clean steel wash with a pale green cast in
    // LIGHT, and a slightly tighter frame than the open island scenes.
    this.atmospherePalette = {
      normalWashColor: 0x23303a,
      lightWashColor: 0xd2dcc4,
      normalWashAlphaScale: 1.2,
      lightWashAlphaScale: 1.3,
      vignetteAlphaScale: 0.95
    };
    createAtmosphere(this);

    createGameUI(this);
    this.objectiveText.setText(this.getResearchObjective());
    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );
    this.createResearchInteractions();
    this.applyResearchWorldState();
    if (this.researchExperimentSolved) {
      this.researchExperimentEvidence = { office: true, laboratory: true, equipment: true };
      this.updateResearchExperimentUI("Experiment complete. The Observatory is the next comparison site.");
    } else if (this.researchCalibrationSolved) {
      this.updateResearchExperimentUI("Calibration complete. Find the recovery protocol in the research office.");
    }

    audioDirector.setGameplayAmbience("research");
    fadeInSceneOnArrival(this);
  }

  createStationFloors() {
    [
      [950, 900, 1100, 1100, 0x28312e],
      [2275, 900, 1050, 1100, 0x29312e],
      [2275, 1800, 1050, 400, 0x252e2c],
      [1625, 850, 250, 400, 0x303633],
      [2255, 1525, 350, 150, 0x303633]
    ].forEach(([x, y, width, height, color]) => {
      this.add.rectangle(x, y, width, height, color, 0.96)
        .setDepth(-9);
    });

    this.add.text(500, 390, "MAIN LABORATORY", {
      fontFamily: "Arial",
      fontSize: "22px",
      color: "#d8d2b3",
      fontStyle: "bold"
    }).setDepth(2);
    this.add.text(1840, 390, "RESEARCH OFFICE", {
      fontFamily: "Arial",
      fontSize: "22px",
      color: "#d8d2b3",
      fontStyle: "bold"
    }).setDepth(2);
    this.add.text(1840, 1640, "EQUIPMENT ROOM", {
      fontFamily: "Arial",
      fontSize: "22px",
      color: "#d8d2b3",
      fontStyle: "bold"
    }).setDepth(2);
    this.add.rectangle(950, 900, 900, 760, 0x708071, 0.025)
      .setStrokeStyle(3, 0x6f7e6c, 0.4)
      .setDepth(-7);
  }

  createStationWalls() {
    const walls = [
      [100, 1100, 40, 1900],
      [3100, 1100, 40, 1900],
      [1600, 100, 3000, 40],
      [1600, 2100, 3000, 40],

      [950, 350, 1100, 40],
      [950, 1450, 1100, 40],
      [400, 500, 40, 300],
      [400, 1250, 40, 400],
      [1500, 500, 40, 300],
      [1500, 1250, 40, 400],

      [1625, 650, 250, 40],
      [1625, 1050, 250, 40],

      [2275, 350, 1050, 40],
      [1915, 1450, 330, 40],
      [2615, 1450, 370, 40],
      [1750, 500, 40, 300],
      [1750, 1250, 40, 400],
      [2800, 900, 40, 1100],

      [1915, 1600, 330, 40],
      [2615, 1600, 370, 40],
      [2275, 2000, 1050, 40],
      [1750, 1800, 40, 400],
      [2800, 1800, 40, 400],
      [2080, 1525, 40, 150],
      [2430, 1525, 40, 150]
    ];

    walls.forEach(([x, y, width, height]) => {
      const wall = this.add.rectangle(x, y, width, height, 0x505951);
      this.physics.add.existing(wall, true);
      this.solidObjects.push(wall);
    });
  }

  createRadioStationDecor() {
    if (
      !this.textures.exists("tile-rs-floor")
      || !this.textures.exists("tile-rs-wall")
      || !this.textures.exists("rs-radio-desk")
    ) {
      return;
    }

    // Floor panels sit just above the original room fills; wall panels sit
    // above the solid wall rectangles but below every fixture and the player.
    [
      [950, 900, 1100, 1100],
      [2275, 900, 1050, 1100],
      [2275, 1800, 1050, 400],
      [1625, 850, 250, 400],
      [2255, 1525, 350, 150]
    ].forEach(([x, y, width, height]) => {
      this.add.tileSprite(x, y, width, height, "tile-rs-floor")
        .setDepth(-8.5)
        .setAlpha(0.82)
        .setTilePosition(x % 64, y % 64);
    });

    [
      [950, 350, 1100, 40],
      [950, 1450, 1100, 40],
      [1625, 650, 250, 40],
      [1625, 1050, 250, 40],
      [2275, 350, 1050, 40],
      [1915, 1450, 330, 40],
      [2615, 1450, 370, 40],
      [2275, 2000, 1050, 40],
      [100, 1100, 40, 1900],
      [3100, 1100, 40, 1900],
      [1750, 500, 40, 300],
      [1750, 1250, 40, 400],
      [2800, 900, 40, 1100],
      [1750, 1800, 40, 400]
    ].forEach(([x, y, width, height]) => {
      this.add.tileSprite(x, y, width, height, "tile-rs-wall")
        .setDepth(0.2)
        .setAlpha(0.6)
        .setTilePosition(y % 64, x % 64);
    });

    // Room dressing stays out of interaction ranges and adds no colliders.
    [
      ["rs-radio-desk", 820, 485, 192, 112],
      ["rs-relay-rack", 1380, 485, 64, 128],
      ["rs-storage-shelf", 470, 520, 96, 128],
      ["rs-junction-box", 1450, 430, 40, 52],
      ["rs-paper-scatter", 700, 1010, 56, 40],
      ["rs-crate", 1350, 1390, 48, 48],

      ["rs-notice-board", 1900, 420, 72, 56],
      ["rs-radio-desk", 2400, 485, 192, 112],
      ["rs-storage-shelf", 2700, 500, 96, 128],
      ["rs-paper-scatter", 2000, 1080, 56, 40],
      ["rs-crate", 1850, 1400, 48, 48],

      ["rs-storage-shelf", 1830, 1710, 96, 128],
      ["rs-field-radio", 2080, 1790, 112, 84],
      ["rs-antenna", 2640, 1840, 80, 180],
      ["rs-crate", 1960, 1900, 48, 48],
      ["rs-cable-bundle", 2220, 1950, 128, 32],
      ["rs-junction-box", 2760, 1700, 40, 52],
      ["rs-paper-scatter", 2080, 1860, 56, 40],

      ["rs-cable-bundle", 1625, 940, 100, 25],
      ["rs-junction-box", 1625, 700, 40, 52],
      ["rs-cable-bundle", 2255, 1535, 90, 23],
      ["rs-crate", 2330, 1565, 48, 48]
    ].forEach(([key, x, y, width, height]) => {
      addArtSprite(this, key, x, y, width, height, 1);
    });
  }

  createStationFixtures() {
    this.researchFindingPanel = this.add.rectangle(
      GAME_WIDTH / 2,
      132,
      GAME_WIDTH - 32,
      92,
      0x101715,
      0.7
    ).setScrollFactor(0).setDepth(95).setVisible(false);
    this.researchFindingText = this.add.text(36, 96, "", {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#e0e6d7",
      lineSpacing: 4,
      wordWrap: { width: GAME_WIDTH - 72 }
    }).setScrollFactor(0).setDepth(96).setVisible(false);

    this.add.rectangle(900, 850, 200, 80, 0x594d3b)
      .setDepth(3)
      .setStrokeStyle(4, 0x86724f);
    this.experimentLog = this.add.rectangle(650, 760, 90, 54, 0xa59468)
      .setDepth(5)
      .setStrokeStyle(3, 0xd4c99f);
    this.add.text(650, 760, "LOG", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#262923",
      fontStyle: "bold"
    }).setOrigin(0.5).setDepth(6);

    this.researchControls = [
      { id: "GROUND", name: "Grounding Coil", requiredState: WORLD_STATES.NORMAL, x: 820, y: 1180, glyph: "O" },
      { id: "PRISM", name: "Prism Relay", requiredState: WORLD_STATES.LIGHT, x: 1080, y: 1180, glyph: "/\\" },
      { id: "ECHO", name: "Echo Receiver", requiredState: WORLD_STATES.NORMAL, x: 1340, y: 1180, glyph: "~" }
    ].map((control) => {
      const indicator = this.add.circle(control.x, control.y, 28, 0x535b52)
        .setDepth(4)
        .setStrokeStyle(4, 0x96977e);
      const glyph = this.add.text(control.x, control.y, control.glyph, {
        fontFamily: "Arial",
        fontSize: "24px",
        color: "#e1dfc3",
        align: "center"
      }).setOrigin(0.5).setDepth(5);
      this.add.text(control.x, control.y + 43, control.name.toUpperCase(), {
        fontFamily: "Arial",
        fontSize: "12px",
        color: "#c6cbbd",
        align: "center"
      }).setOrigin(0.5).setDepth(5);
      return { ...control, indicator, glyph };
    });

    this.receiverGlow = this.add.circle(1100, 930, 95, 0x8fc79a, 0.18)
      .setDepth(2)
      .setVisible(this.researchCalibrationSolved);
    this.calibrationLightClue = this.add.text(
      1100,
      530,
      "GROUNDED  /  SPLIT BEAM  /  QUIET RETURN",
      {
        fontFamily: "Arial",
        fontSize: "16px",
        color: "#c9e1b5",
        align: "center"
      }
    ).setOrigin(0.5).setDepth(5).setVisible(false);

    this.researchPuzzlePanel = this.add.rectangle(
      GAME_WIDTH / 2,
      421,
      GAME_WIDTH - 24,
      82,
      0x101614,
      0.72
    ).setScrollFactor(0).setDepth(100);
    this.researchPuzzleTitle = this.add.text(18, 380, "RECEIVER CALIBRATION", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#d4e0d4",
      fontStyle: "bold"
    }).setScrollFactor(0).setDepth(101);
    this.researchPuzzleSequenceText = this.add.text(18, 402, "TRACE: - -> - -> -", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#b7c9bc"
    }).setScrollFactor(0).setDepth(101);
    this.researchPuzzleStatusText = this.add.text(18, 427, "Read the experiment log to learn the receiver sequence.", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#8da18f"
    }).setScrollFactor(0).setDepth(101);

    this.researchExperimentPanel = this.add.rectangle(
      GAME_WIDTH / 2,
      328,
      GAME_WIDTH - 24,
      88,
      0x101614,
      0.72
    ).setScrollFactor(0).setDepth(100);
    this.researchExperimentTitle = this.add.text(18, 286, "CORE RECOVERY EXPERIMENT", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#d4e0d4",
      fontStyle: "bold"
    }).setScrollFactor(0).setDepth(101);
    this.researchExperimentProgressText = this.add.text(18, 307, "PROGRESS: CALIBRATION REQUIRED", {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#b7c9bc"
    }).setScrollFactor(0).setDepth(101);
    this.researchExperimentStatusText = this.add.text(18, 332, "Complete the receiver calibration before beginning the recovery experiment.", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#8da18f"
    }).setScrollFactor(0).setDepth(101);

    this.add.rectangle(2240, 860, 240, 82, 0x584d3b)
      .setDepth(3)
      .setStrokeStyle(4, 0x86724f);
    this.researchArchive = this.add.rectangle(2430, 760, 70, 82, 0x9b8b63)
      .setDepth(5)
      .setStrokeStyle(3, 0xd4c99f);
    this.add.text(2430, 760, "A", {
      fontFamily: "Arial",
      fontSize: "24px",
      color: "#2b302b",
      fontStyle: "bold"
    }).setOrigin(0.5).setDepth(6);

    this.experimentConsole = this.add.rectangle(1210, 900, 100, 74, 0x566257)
      .setDepth(5)
      .setStrokeStyle(3, 0xa9b69e);
    this.add.text(1210, 900, "CORE\nCONSOLE", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#e0e6d7",
      align: "center",
      fontStyle: "bold"
    }).setOrigin(0.5).setDepth(6);

    this.observatoryRelay = this.add.circle(1390, 900, 25, 0x667b71, 0.85)
      .setDepth(5)
      .setStrokeStyle(4, 0xb6c6a7);
    this.observatoryRelayGlow = this.add.circle(1390, 900, 38, 0xb7dca0, 0.14)
      .setDepth(4)
      .setVisible(this.researchExperimentSolved);
    this.add.text(1390, 972, "OBSERVATORY RELAY", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#d6dfc7",
      align: "center",
      fontStyle: "bold"
    }).setOrigin(0.5).setDepth(6);

    this.add.rectangle(2280, 1810, 300, 90, 0x414847)
      .setDepth(3)
      .setStrokeStyle(4, 0x73817d);
    this.abandonedDevice = this.add.rectangle(2280, 1730, 112, 90, 0x596763)
      .setDepth(5)
      .setStrokeStyle(4, 0x98aaa0);
    this.abandonedDeviceGlow = this.add.circle(2280, 1730, 30, 0xa5d19b, 0.48)
      .setDepth(6)
      .setVisible(false);

    this.stationReturnDoor = this.add.circle(500, 900, 20, 0xffffff, 0.01)
      .setDepth(4);
    this.add.text(500, 990, "RETURN TO TUNNELS", {
      fontFamily: "Arial",
      fontSize: "13px",
      color: "#cbd3c6",
      align: "center"
    }).setOrigin(0.5).setDepth(5);
  }

  createResearchInteractions() {
    this.interactionSystem.addInteractable({
      target: this.experimentLog,
      range: 100,
      prompt: "E: Read Experiment Log",
      sfx: "clue",
      action: () => this.readExperimentLog()
    });

    this.interactionSystem.addInteractable({
      target: this.experimentConsole,
      range: 110,
      prompt: "E: Record Laboratory Baseline",
      sfx: "progress",
      action: () => this.runResearchExperimentStage("laboratory")
    });

    this.interactionSystem.addInteractable({
      target: this.observatoryRelay,
      range: 105,
      prompt: () => localStorage.getItem("researchStationExperimentSolved") === "true"
        ? "E: Follow the signal to the Observatory"
        : "The Observatory relay is dormant; the recovery experiment must be completed.",
      sfx: "door",
      action: () => {
        if (localStorage.getItem("researchStationExperimentSolved") !== "true") {
          this.interactionText.setText(
            "The relay cannot hold a route until the core recovery experiment is complete."
          );
          audioDirector.playSfx("locked");
          return;
        }

        this.observatoryRelayGlow.setVisible(true);
        startSceneWithFade(this, "ObservatoryScene");
      }
    });

    this.researchControls.forEach((control) => {
      this.interactionSystem.addInteractable({
        target: control.indicator,
        range: 95,
        isAvailable: () => !this.researchCalibrationSolved,
        prompt: `E: Test ${control.name}`,
        sfx: "progress",
        action: () => this.selectResearchControl(control)
      });
    });

    this.interactionSystem.addInteractable({
      target: this.researchArchive,
      range: 100,
      prompt: "E: Review Research Archive",
      sfx: "clue",
      action: () => this.inspectResearchArchive()
    });

    this.interactionSystem.addInteractable({
      target: this.abandonedDevice,
      range: 110,
      prompt: "E: Inspect Abandoned Receiver",
      sfx: "clue",
      action: () => this.inspectAbandonedDevice()
    });

    this.interactionSystem.addInteractable({
      target: this.stationReturnDoor,
      range: 100,
      prompt: "E: Return to the Deeper Tunnel Chamber",
      sfx: "door",
      action: () => this.returnToTunnelChamber()
    });
  }

  showResearchFinding(message) {
    this.researchFindingText.setText(message);
    this.researchFindingText.setVisible(true);
    this.researchFindingPanel.setVisible(true);
  }

  readExperimentLog() {
    this.researchLogRead = true;
    if (!this.researchCalibrationSolved) {
      this.showResearchFinding(
        "EXPERIMENT LOG: Ground the coil in NORMAL. Pass the return through the Prism Relay in LIGHT. Store the echo at the receiver in NORMAL. The bench trace reads: grounded -> split beam -> quiet return."
      );
      this.researchPuzzleStatusText.setText(
        "Log clue: Grounding Coil (NORMAL) -> Prism Relay (LIGHT) -> Echo Receiver (NORMAL)."
      );
      return;
    }

    this.showResearchFinding(
      "RECOVERY EXPERIMENT LOG: Repeat the core echo trial across the three station rooms. The office plate resolves in LIGHT; the laboratory baseline is stable in NORMAL; the equipment receiver fixes the final harmonic in LIGHT. A broken trace must be restarted at the archive."
    );
    this.researchExperimentStatusText.setText(
      "Protocol: read the office plate in LIGHT, record the lab baseline in NORMAL, then capture the equipment echo in LIGHT."
    );
  }

  inspectResearchArchive() {
    this.researchArchiveRead = true;
    this.showResearchFinding(
      worldState.current === WORLD_STATES.LIGHT
        ? "ARCHIVE FRAGMENT: The forest gate's crescent, eye, and tower recur in the lighthouse beam records. Their spacing matches three harmonics in the recovered core. Beneath the spectral plate, a protocol note reads: 'The returning glow reveals the office trace. Carry its quiet baseline to the central laboratory. Restore the glow at the equipment receiver to fix the answering echo.' The notes stop before identifying what answers the signal."
        : "ARCHIVE FRAGMENT: The forest gate's crescent, eye, and tower recur in the lighthouse beam records. Their spacing matches three harmonics in the recovered core. The notes stop before identifying what answers the signal."
    );
    this.objectiveText.setText(
      "Objective: Compare the archive's forest marks with the recovered core."
    );
    this.runResearchExperimentStage("office");
  }

  inspectAbandonedDevice() {
    this.researchDeviceInspected = true;
    this.researchDeviceLastState = worldState.current;
    const response = worldState.current === WORLD_STATES.LIGHT
      ? "In LIGHT, the abandoned receiver catches three returning harmonics - the same crescent, eye, and tower pattern recorded at the forest gate."
      : "In NORMAL, the receiver is quiet. Its last trace was cut off midway through a return pulse.";
    this.abandonedDeviceGlow.setVisible(worldState.current === WORLD_STATES.LIGHT);
    this.showResearchFinding(response);
    this.objectiveText.setText(response);
    this.runResearchExperimentStage("equipment");
  }

  runResearchExperimentStage(room) {
    if (this.researchExperimentSolved) {
      this.researchExperimentStatusText.setText("Experiment complete. The Observatory is the next comparison site.");
      return;
    }
    if (!this.researchCalibrationSolved) {
      this.researchExperimentStatusText.setText("Calibration required. Stabilize the receiver before running this experiment.");
      this.researchExperimentProgressText.setText("PROGRESS: CALIBRATION REQUIRED");
      return;
    }

    const expected = [
      { room: "office", state: WORLD_STATES.LIGHT, evidence: "office", label: "OFFICE TRACE" },
      { room: "laboratory", state: WORLD_STATES.NORMAL, evidence: "laboratory", label: "LAB BASELINE" },
      { room: "equipment", state: WORLD_STATES.LIGHT, evidence: "equipment", label: "EQUIPMENT ECHO" }
    ][this.researchExperimentStage];

    if (!expected || room !== expected.room || worldState.current !== expected.state) {
      this.researchExperimentStage = 0;
      this.updateResearchExperimentUI(
        `Trace reset safely. Use the archive in LIGHT; previously collected evidence is retained.`
      );
      this.showResearchFinding(
        "The recovery trace falls quiet without damaging the records. Restart at the office archive in LIGHT; collected evidence is retained."
      );
      audioDirector.playSfx("failure");
      return;
    }

    this.researchExperimentEvidence[expected.evidence] = true;
    this.researchExperimentStage += 1;
    if (this.researchExperimentStage === 3) {
      this.solveResearchExperiment();
      return;
    }

    const next = this.researchExperimentStage === 1
      ? "Evidence secured. Record the laboratory baseline in NORMAL."
      : "Baseline secured. Restore LIGHT and capture the equipment receiver echo.";
    this.updateResearchExperimentUI(next);
    if (expected.evidence === "office") {
      this.showResearchFinding(
        "OFFICE TRACE recorded. The returning glow reveals the office trace. Carry its quiet baseline to the central laboratory; restore the glow at the equipment receiver to fix the answering echo."
      );
    } else {
      this.showResearchFinding(`${expected.label} recorded. ${next}`);
    }
  }

  updateResearchExperimentUI(status) {
    const progress = this.researchExperimentSolved
      ? "OFFICE TRACE [x]   LAB BASELINE [x]   EQUIPMENT ECHO [x]"
      : `OFFICE TRACE [${this.researchExperimentEvidence.office ? "x" : " "}]   LAB BASELINE [${this.researchExperimentEvidence.laboratory ? "x" : " "}]   EQUIPMENT ECHO [${this.researchExperimentEvidence.equipment ? "x" : " "}]`;
    this.researchExperimentProgressText.setText(`PROGRESS: ${progress}`);
    this.researchExperimentStatusText.setText(status);
  }

  solveResearchExperiment() {
    if (this.researchExperimentSolved) {
      return;
    }
    this.researchExperimentSolved = true;
    localStorage.setItem("researchStationExperimentSolved", "true");
    this.observatoryRelayGlow.setVisible(true);
    this.researchExperimentEvidence.equipment = true;
    this.updateResearchExperimentUI("The core's answering resonance is recorded. Observatory lead added to the log.");
    this.objectiveText.setText("Objective: Follow the Observatory lead and compare its resonance records.");
    this.showResearchFinding(
      "The completed trace shows the lighthouse drew a response from the resonance core; it did not create the signal. An Observatory ledger is cited as the next comparison source, though its final pages are missing."
    );
    audioDirector.playSfx("discovery");
  }

  selectResearchControl(control) {
    if (this.researchCalibrationSolved) {
      return;
    }

    const expected = [
      { id: "GROUND", state: WORLD_STATES.NORMAL },
      { id: "PRISM", state: WORLD_STATES.LIGHT },
      { id: "ECHO", state: WORLD_STATES.NORMAL }
    ][this.researchCalibrationSequence.length];

    if (
      control.id !== expected.id
      || worldState.current !== expected.state
    ) {
      this.researchCalibrationSequence = [];
      this.updateResearchCalibrationUI("Trace reset without damage. Check the experiment log and state lamps.");
      this.showResearchFinding(
        "The receiver drops the trace safely. No equipment is damaged; the sequence has reset."
      );
      audioDirector.playSfx("failure");
      return;
    }

    this.researchCalibrationSequence.push(control.id);
    const accepted = this.researchCalibrationSequence
      .map((id) => this.researchControls.find((item) => item.id === id).name);
    this.updateResearchCalibrationUI(`${accepted.join(" -> ")} -> -`);
    if (this.researchCalibrationSequence.length === 3) {
      this.solveResearchCalibration();
      return;
    }

    this.researchPuzzleStatusText.setText("Signal accepted. Continue the experiment log sequence.");
  }

  updateResearchCalibrationUI(status) {
    this.researchPuzzleSequenceText.setText(`TRACE: ${status}`);
  }

  solveResearchCalibration() {
    this.researchCalibrationSolved = true;
    localStorage.setItem("researchStationCalibrationSolved", "true");
    this.receiverGlow.setVisible(true);
    this.researchPuzzleSequenceText.setText("TRACE: CALIBRATION COMPLETE");
    this.researchPuzzleStatusText.setText(
      "The receiver holds a stable return pulse. The calibration is saved."
    );
    this.objectiveText.setText(
      "Objective: Review the archive and begin the recovery experiment."
    );
    this.updateResearchExperimentUI("Calibration complete. Find the recovery protocol in the research office.");
    this.showResearchFinding(
      "The receiver settles into a steady pulse. Its rhythm matches the core recovered beneath the island."
    );
    audioDirector.playSfx("success");
  }

  applyResearchWorldState() {
    const lightActive = worldState.current === WORLD_STATES.LIGHT;
    this.calibrationLightClue.setVisible(lightActive);
    this.abandonedDeviceGlow.setVisible(lightActive && this.researchDeviceInspected);
    this.researchControls.forEach((control) => {
      control.indicator.setFillStyle(
        control.requiredState === worldState.current ? 0x789a73 : 0x535b52
      );
    });
    applyAtmosphere(this);
    updateWorldStateUI(this);
  }

  refreshDeveloperProgress() {
    this.researchExperimentSolved = localStorage.getItem("researchStationExperimentSolved") === "true";
    this.observatoryRelayGlow.setVisible(this.researchExperimentSolved);
    this.objectiveText.setText(this.getResearchObjective());
    if (this.researchExperimentSolved) {
      this.updateResearchExperimentUI("Experiment complete. The Observatory is the next comparison site.");
    }
  }

  getResearchObjective() {
    const storyComplete = getStoryCompleteObjective();
    if (storyComplete) {
      return storyComplete;
    }
    if (this.researchExperimentSolved) {
      return "Objective: Follow the Observatory lead and compare its resonance records.";
    }
    if (this.researchCalibrationSolved) {
      return "Objective: Review the office archive and begin the recovery experiment.";
    }

    return "Objective: Calibrate the research receiver from the experiment log.";
  }

  returnToTunnelChamber() {
    startSceneWithFade(this, "UndergroundTunnelsScene", {
      returnFromResearchStation: true,
      devCheatBypass: this.devCheatBypass
    });
  }

  update() {
    movePlayer(this);
    this.interactionSystem.update();
    updateInventoryUI(this);

    if (Phaser.Input.Keyboard.JustDown(this.lightShiftKey)) {
      toggleLightShift();
      this.applyResearchWorldState();
    }
  }
}

class ObservatoryScene extends Phaser.Scene {
  constructor() {
    super("ObservatoryScene");
  }

  create() {
    if (localStorage.getItem("researchStationExperimentSolved") !== "true") {
      const fallbackScene = localStorage.getItem("deepTunnelResearchRecordFound") === "true"
        ? "ResearchStationScene"
        : "UndergroundTunnelsScene";
      this.scene.start(fallbackScene);
      return;
    }

    this.observatoryAstronomicalLogRead = localStorage.getItem("observatoryAstronomicalLogRead") === "true";
    this.observatoryStarChartRead = localStorage.getItem("observatoryStarChartRead") === "true";
    this.observatoryNormalTraceFound = localStorage.getItem("observatoryNormalTraceFound") === "true";
    this.observatoryLightTraceFound = localStorage.getItem("observatoryLightTraceFound") === "true";
    this.observatoryMysteryPuzzleSolved = localStorage.getItem("observatoryMysteryPuzzleSolved") === "true";
    this.observatoryMysteryPuzzleStage = 0;
    this.solidObjects = [];

    this.physics.world.setBounds(0, 0, 2200, 1500);
    this.add.rectangle(1100, 750, 2200, 1500, 0x101719).setDepth(-20);
    this.createObservatoryFloors();
    this.createObservatoryWalls();
    this.createObservatoryFixtures();

    this.player = createPlayer(this, 400, 750);
    this.solidObjects.forEach((solid) => this.physics.add.collider(this.player, solid));
    createPlayerControls(this);
    this.lightShiftKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L);
    this.cameras.main.setBounds(0, 0, 2200, 1500);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setZoom(1.05);

    // Night sky: a deep indigo wash with a pale violet lift in LIGHT, and a
    // wider vignette so the dome feels like it opens onto the dark.
    this.atmospherePalette = {
      normalWashColor: 0x191f33,
      lightWashColor: 0xc6b7de,
      normalWashAlphaScale: 1.5,
      lightWashAlphaScale: 1.6,
      vignetteAlphaScale: 1.15
    };
    createAtmosphere(this);

    createGameUI(this);
    this.objectiveText.setText(this.getObservatoryObjective());
    this.interactionSystem = new InteractionSystem(
      this.player,
      this.keys.E,
      this.interactionText
    );
    this.createObservatoryInteractions();
    this.applyObservatoryWorldState();
    this.updateMysteryPuzzleUI(
      this.observatoryMysteryPuzzleSolved
        ? "The meridian alignment has been restored from the Observatory record."
        : "Read the log, compare the chart, and observe the telescope in both world states."
    );

    audioDirector.setGameplayAmbience("observatory");
    fadeInSceneOnArrival(this);
  }

  createObservatoryFloors() {
    const floorSections = [
      [850, 750, 1300, 1100, 0x26302e],
      [1800, 750, 500, 600, 0x2c3431],
      [1525, 750, 50, 300, 0x303a35]
    ];

    floorSections.forEach(([x, y, width, height, color]) => {
      this.add.rectangle(x, y, width, height, color, 0.98).setDepth(-9);
    });

    if (this.textures.exists("tile-observatory-floor")) {
      floorSections.forEach(([x, y, width, height]) => {
        this.add.tileSprite(x, y, width, height, "tile-observatory-floor")
          .setDepth(-8);
      });
    }

    this.add.text(370, 275, "THE OBSERVATORY", {
      fontFamily: "Arial",
      fontSize: "24px",
      color: "#e0d6b8",
      fontStyle: "bold"
    }).setDepth(2);
    this.add.text(1600, 490, "STAR CHART GALLERY", {
      fontFamily: "Arial",
      fontSize: "16px",
      color: "#c9d5c6",
      fontStyle: "bold"
    }).setDepth(2);

    for (let index = 0; index < 28; index += 1) {
      const x = 300 + ((index * 173) % 1250);
      const y = 300 + ((index * 97) % 940);
      this.add.circle(x, y, index % 5 === 0 ? 3 : 2, 0xd2d5c2, 0.2)
        .setDepth(-6);
    }
    this.add.rectangle(1020, 750, 980, 780, 0x91a08a, 0.025)
      .setStrokeStyle(2, 0x96a48d, 0.3)
      .setDepth(-7);
  }

  createObservatoryWalls() {
    const walls = [
      [50, 750, 40, 1400],
      [2150, 750, 40, 1400],
      [1100, 50, 2100, 40],
      [1100, 1450, 2100, 40],
      [850, 200, 1300, 40],
      [850, 1300, 1300, 40],
      [200, 750, 40, 1100],
      [1500, 400, 40, 400],
      [1500, 1100, 40, 400],
      [1800, 450, 500, 40],
      [1800, 1050, 500, 40],
      [1550, 500, 40, 100],
      [1550, 1000, 40, 100],
      [2050, 750, 40, 600]
    ];

    walls.forEach(([x, y, width, height]) => {
      const wall = this.add.rectangle(x, y, width, height, 0x56605b);
      this.physics.add.existing(wall, true);
      this.solidObjects.push(wall);

      // Stone facing over the collision body; geometry untouched.
      if (this.textures.exists("tile-observatory-wall")) {
        wall.setFillStyle(0x56605b, 0);
        this.add.tileSprite(x, y, width, height, "tile-observatory-wall")
          .setDepth(wall.depth);
      }
    });
  }

  createObservatoryFixtures() {
    this.discoveryPanel = this.add.rectangle(
      GAME_WIDTH / 2,
      132,
      GAME_WIDTH - 32,
      92,
      0x101715,
      0.7
    ).setScrollFactor(0).setDepth(95).setVisible(false);
    this.discoveryText = this.add.text(36, 96, "", {
      fontFamily: "Arial",
      fontSize: "14px",
      color: "#e0e6d7",
      lineSpacing: 4,
      wordWrap: { width: GAME_WIDTH - 72 }
    }).setScrollFactor(0).setDepth(96).setVisible(false);

    this.mysteryPuzzlePanel = this.add.rectangle(
      GAME_WIDTH / 2,
      423,
      GAME_WIDTH - 28,
      92,
      0x101614,
      0.72
    ).setScrollFactor(0).setDepth(100);
    this.mysteryPuzzleTitle = this.add.text(18, 376, "MERIDIAN ALIGNMENT", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#d4e0d4",
      fontStyle: "bold"
    }).setScrollFactor(0).setDepth(101);
    this.mysteryPuzzleProgressText = this.add.text(18, 398, "ALIGNMENT: 0 / 3", {
      fontFamily: "Arial",
      fontSize: "15px",
      color: "#b7c9bc"
    }).setScrollFactor(0).setDepth(101);
    this.mysteryPuzzleStatusText = this.add.text(18, 425, "Read the log, compare the chart, and observe the telescope in both world states.", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#8da18f"
    }).setScrollFactor(0).setDepth(101);

    this.astronomicalLogTable = this.add.rectangle(500, 1010, 140, 76, 0x514a3a)
      .setDepth(3)
      .setStrokeStyle(3, 0x887958);
    this.physics.add.existing(this.astronomicalLogTable, true);
    this.solidObjects.push(this.astronomicalLogTable);
    this.astronomicalLog = this.add.rectangle(500, 930, 82, 42, 0xa99a72, 0)
      .setDepth(5);
    this.physics.add.existing(this.astronomicalLog, true);
    const logArt = addArtSprite(this, "ob-log-book", 500, 928, 100, 74, 5);
    if (!logArt) {
      this.astronomicalLog.setFillStyle(0xa99a72, 1);
      this.astronomicalLog.setStrokeStyle(3, 0xd4c99f);
      this.add.text(500, 930, "LOG", {
        fontFamily: "Arial",
        fontSize: "13px",
        color: "#292d29",
        fontStyle: "bold"
      }).setOrigin(0.5).setDepth(6);
    }

    this.telescopePedestal = this.add.rectangle(1000, 750, 220, 92, 0x4c5650, 0)
      .setDepth(3);
    this.physics.add.existing(this.telescopePedestal, true);
    this.solidObjects.push(this.telescopePedestal);
    const telescopeArt = addArtSprite(this, "ob-telescope", 1000, 706, 240, 180, 4);
    if (!telescopeArt) {
      this.telescopePedestal.setFillStyle(0x4c5650, 1);
      this.telescopePedestal.setStrokeStyle(4, 0x7d8b79);
    }
    this.telescopeTube = this.add.rectangle(1000, 670, 180, 28, 0x69766b, 0)
      .setRotation(-0.24)
      .setDepth(5);
    // The eyepiece glow sits on the art's eyepiece: the sprite is centered
    // at (1000, 706) and scaled 1.2x from a 200x150 source, so the drawn
    // eyepiece at source (166, 34) lands at (1079, 657).
    this.telescopeLens = this.add.circle(1079, 657, 13, 0xa2b69b, 0.65)
      .setDepth(6)
      .setStrokeStyle(3, 0xd6dfc5);
    this.telescopeTarget = this.add.circle(1000, 615, 24, 0xffffff, 0.01).setDepth(7);

    // Dome slit with the night sky beyond, and the shutter crank beside it.
    addArtSprite(this, "ob-dome-aperture", 1000, 296, 264, 132, 2);
    addArtSprite(this, "ob-shutter-crank", 740, 300, 56, 96, 2);
    addArtSprite(this, "ob-astrolabe", 1268, 306, 56, 72, 2);
    addArtSprite(this, "ob-star-specks", 420, 300, 320, 80, -5);
    addArtSprite(this, "ob-star-specks", 1740, 310, 320, 80, -5);

    this.observatoryMysteryControls = [
      { id: "bearing", label: "FIXED BEARING", symbol: "TOWER", x: 820, y: 900 },
      { id: "return", label: "RETURN AXIS", symbol: "EYE", x: 1000, y: 900 },
      { id: "terminal", label: "TERMINAL MARK", symbol: "CRESCENT", x: 1180, y: 900 }
    ].map((control) => {
      const ring = this.add.circle(control.x, control.y, 30, 0x4b544d)
        .setDepth(5)
        .setStrokeStyle(4, 0x92977a);
      addArtSprite(this, "ob-meridian-ring", control.x, control.y, 62, 62, 5);
      const marker = this.add.text(control.x, control.y, control.symbol === "CRESCENT" ? "C" : control.symbol[0], {
        fontFamily: "Arial",
        fontSize: "22px",
        color: "#e2dfc8",
        fontStyle: "bold"
      }).setOrigin(0.5).setDepth(6);
      this.add.text(control.x, control.y + 46, control.label, {
        fontFamily: "Arial",
        fontSize: "10px",
        color: "#c6cbbd",
        align: "center"
      }).setOrigin(0.5).setDepth(6);
      return { ...control, ring, marker, activated: this.observatoryMysteryPuzzleSolved };
    });

    this.starChartTable = this.add.rectangle(1800, 750, 220, 130, 0x51594f, 0)
      .setDepth(3);
    this.physics.add.existing(this.starChartTable, true);
    this.solidObjects.push(this.starChartTable);
    const chartArt = addArtSprite(this, "ob-chart-table", 1800, 742, 236, 162, 3);
    if (!chartArt) {
      this.starChartTable.setFillStyle(0x51594f, 1);
      this.starChartTable.setStrokeStyle(4, 0x90977c);
    }
    this.starChartSurface = this.add.ellipse(1800, 750, 190, 88, 0x293c3d, 0)
      .setDepth(4)
      .setStrokeStyle(3, 0xb2b18a, 0);
    this.starChartTarget = this.add.circle(1800, 750, 28, 0xffffff, 0.01).setDepth(6);
    this.chartHiddenLines = [
      this.add.line(0, 0, 1740, 770, 1800, 715, 0x97d9c0, 0.9),
      this.add.line(0, 0, 1800, 715, 1865, 770, 0x97d9c0, 0.9),
      this.add.line(0, 0, 1740, 770, 1865, 770, 0x97d9c0, 0.75)
    ].map((line) => line.setLineWidth(3).setDepth(5).setVisible(false));
    this.chartHiddenPoints = [[1740, 770], [1800, 715], [1865, 770]].map(([x, y]) =>
      this.add.circle(x, y, 6, 0xc9e7c0, 0.85).setDepth(6).setVisible(false)
    );

    this.lighthouseSightline = this.add.rectangle(1030, 770, 5, 430, 0xb7dca0, 0.48)
      .setRotation(-0.72)
      .setDepth(4)
      .setVisible(false);

    // Atmospheric dressing: rug, celestial instruments, candle stands.
    addArtSprite(this, "ob-rug", 1000, 1080, 300, 180, -5);
    addArtSprite(this, "ob-globe", 660, 460, 70, 96, 3);
    addArtSprite(this, "ob-orrery", 1380, 1180, 96, 84, 3);
    addArtSprite(this, "ob-candle-stand", 300, 980, 44, 88, 3);
    addArtSprite(this, "ob-candle-stand", 1750, 420, 44, 88, 3);

    this.returnToResearchStation = this.add.circle(340, 750, 22, 0xffffff, 0.01)
      .setDepth(5);
    this.add.circle(340, 750, 30, 0x99b392, 0.2)
      .setDepth(4)
      .setStrokeStyle(3, 0xa6b69a, 0.65);
    this.add.text(345, 830, "RETURN TO RESEARCH STATION", {
      fontFamily: "Arial",
      fontSize: "12px",
      color: "#cbd3c6",
      align: "center"
    }).setOrigin(0.5).setDepth(6);

    this.sourceBearingRoute = this.add.circle(650, 750, 24, 0xffffff, 0.01)
      .setDepth(5);
    this.sourceBearingRouteRing = this.add.circle(650, 750, 32, 0x9bb394, 0.16)
      .setStrokeStyle(3, 0xb7c9a8, 0.7)
      .setDepth(4)
      .setVisible(this.observatoryMysteryPuzzleSolved);
    this.sourceBearingRouteLabel = this.add.text(650, 808, "BEARING TO LIGHTHOUSE", {
      fontFamily: "Arial",
      fontSize: "11px",
      color: "#cbd3c6",
      align: "center"
    }).setOrigin(0.5).setDepth(6)
      .setVisible(this.observatoryMysteryPuzzleSolved);
  }

  createObservatoryInteractions() {
    this.interactionSystem.addInteractable({
      target: this.astronomicalLog,
      range: 125,
      prompt: "E: Read the Astronomical Log",
      sfx: "clue",
      action: () => this.readAstronomicalLog()
    });
    this.interactionSystem.addInteractable({
      target: this.starChartTarget,
      range: 155,
      prompt: "E: Compare the Star Chart",
      sfx: "clue",
      action: () => this.inspectStarChart()
    });
    this.interactionSystem.addInteractable({
      target: this.telescopeTarget,
      range: 130,
      prompt: "E: Observe through the Telescope",
      sfx: "progress",
      action: () => this.observeThroughTelescope()
    });
    this.observatoryMysteryControls.forEach((control) => {
      this.interactionSystem.addInteractable({
        target: control.ring,
        range: 100,
        isAvailable: () => !this.observatoryMysteryPuzzleSolved,
        prompt: () => this.observatoryMysteryPuzzleSolved
          ? "The meridian alignment is complete."
          : `E: Align ${control.label}`,
        sfx: "progress",
        action: () => this.operateObservatoryMysteryControl(control)
      });
    });
    this.interactionSystem.addInteractable({
      target: this.returnToResearchStation,
      range: 100,
      prompt: "E: Return to the Research Station",
      sfx: "door",
      action: () => startSceneWithFade(this, "ResearchStationScene", {
        returnFromObservatory: true
      })
    });
    this.interactionSystem.addInteractable({
      target: this.sourceBearingRoute,
      range: 100,
      isAvailable: () => this.observatoryMysteryPuzzleSolved,
      prompt: "E: Follow the source bearing to the lighthouse foundation",
      sfx: "door",
      action: () => {
        if (!this.observatoryMysteryPuzzleSolved) {
          this.showDiscovery("The route is not established. Complete the meridian alignment first.");
          audioDirector.playSfx("locked");
          return;
        }
        startSceneWithFade(this, "LighthouseScene", { fromObservatory: true });
      }
    });
  }

  showDiscovery(message) {
    if (this.dialogueController) {
      this.dialogueController.show(message);
      return;
    }
    this.discoveryText.setText(message);
    this.discoveryText.setVisible(true);
    this.discoveryPanel.setVisible(true);
  }

  readAstronomicalLog() {
    this.observatoryAstronomicalLogRead = true;
    localStorage.setItem("observatoryAstronomicalLogRead", "true");
    this.showDiscovery(
      "OBSERVING LOG, 14TH WINTER: The lighthouse beam crosses the eastern sky at a fixed bearing. Each recorded flare is followed by a second pulse from the same bearing, though the instruments register no passing vessel. The sky remains unchanged between pulses. Margin note: establish the fixed bearing against the steady NORMAL sky; then follow the return in LIGHT through the eye mark to the crescent terminal."
    );
    this.updateObservatoryObjective();
  }

  inspectStarChart() {
    this.observatoryStarChartRead = true;
    localStorage.setItem("observatoryStarChartRead", "true");
    const chartFinding = worldState.current === WORLD_STATES.LIGHT
      ? "In LIGHT, three fine paths emerge across the chart. They meet at the logged bearing and continue back toward the lighthouse rather than ending at a named star. The return line passes the eye mark before curling to the crescent."
      : "In NORMAL, the chart's fixed stars frame a crescent, an open eye, and a tower. Their spacing matches the old forest marks and the three harmonics in the recovered core. A surveyor labels the tower the fixed bearing, the eye the return axis, and the crescent the terminal mark.";
    this.showDiscovery(`STAR CHART: ${chartFinding}`);
    this.updateObservatoryObjective();
  }

  observeThroughTelescope() {
    if (worldState.current === WORLD_STATES.NORMAL) {
      this.observatoryNormalTraceFound = true;
      localStorage.setItem("observatoryNormalTraceFound", "true");
      this.showDiscovery(
        "TELESCOPE - NORMAL: The sightline holds steady against the stars. Its bearing matches every lighthouse flare recorded in the log; the mapped sky itself does not shift."
      );
    } else {
      this.observatoryLightTraceFound = true;
      localStorage.setItem("observatoryLightTraceFound", "true");
      this.showDiscovery(
        "TELESCOPE - LIGHT: A returning glow travels along the same sightline. The lighthouse pulse is answered from beyond the visible horizon, in time with the resonance measured below the island."
      );
    }
    this.updateObservatoryObjective();
  }

  getMissingMysteryEvidence() {
    return [
      [this.observatoryAstronomicalLogRead, "astronomical log"],
      [this.observatoryStarChartRead, "star chart"],
      [this.observatoryNormalTraceFound, "telescope reading in NORMAL"],
      [this.observatoryLightTraceFound, "telescope reading in LIGHT"]
    ].filter(([found]) => !found).map(([, name]) => name);
  }

  operateObservatoryMysteryControl(control) {
    if (this.observatoryMysteryPuzzleSolved) {
      return;
    }

    const missingEvidence = this.getMissingMysteryEvidence();
    if (missingEvidence.length > 0) {
      const missingText = missingEvidence.join(", ");
      this.updateMysteryPuzzleUI(`Evidence missing: ${missingText}. No alignment progress was lost.`);
      this.showDiscovery(`The meridian cannot be set yet. Find the ${missingText}, then return to the three labeled rings.`);
      return;
    }

    const requiredAlignment = [
      { id: "bearing", state: WORLD_STATES.NORMAL, name: "fixed bearing" },
      { id: "return", state: WORLD_STATES.LIGHT, name: "return axis" },
      { id: "terminal", state: WORLD_STATES.LIGHT, name: "terminal mark" }
    ][this.observatoryMysteryPuzzleStage];

    if (
      !requiredAlignment
      || control.id !== requiredAlignment.id
      || worldState.current !== requiredAlignment.state
    ) {
      this.observatoryMysteryPuzzleStage = 0;
      this.observatoryMysteryControls.forEach((item) => {
        item.activated = false;
        item.ring.setFillStyle(0x4b544d);
        item.ring.setStrokeStyle(4, 0x92977a);
      });
      this.updateMysteryPuzzleUI("The alignment slips without damage. Restart at the fixed bearing in NORMAL; all recorded clues remain.");
      this.showDiscovery("The meridian slips back to its resting position. No instrument is damaged and no evidence is lost. Begin again with the fixed bearing in NORMAL.");
      audioDirector.playSfx("failure");
      return;
    }

    control.activated = true;
    control.ring.setFillStyle(0x66856f);
    control.ring.setStrokeStyle(4, 0xb9d7a7);
    this.observatoryMysteryPuzzleStage += 1;

    if (this.observatoryMysteryPuzzleStage === 3) {
      this.solveObservatoryMysteryPuzzle();
      return;
    }

    const nextInstruction = this.observatoryMysteryPuzzleStage === 1
      ? "Fixed bearing held. Switch to LIGHT and align the eye on the returning path."
      : "Return axis holds. Keep LIGHT active and set the crescent terminal.";
    this.updateMysteryPuzzleUI(nextInstruction);
    this.showDiscovery(`${requiredAlignment.name} aligned. ${nextInstruction}`);
  }

  updateMysteryPuzzleUI(status) {
    if (this.observatoryMysteryPuzzleSolved) {
      this.mysteryPuzzleProgressText.setText("ALIGNMENT: COMPLETE");
      this.mysteryPuzzleStatusText.setText("The saved meridian alignment remains stable.");
      this.observatoryMysteryControls?.forEach((control) => {
        control.activated = true;
        control.ring.setFillStyle(0x66856f);
        control.ring.setStrokeStyle(4, 0xb9d7a7);
      });
      return;
    }

    this.mysteryPuzzleProgressText.setText(`ALIGNMENT: ${this.observatoryMysteryPuzzleStage} / 3`);
    this.mysteryPuzzleStatusText.setText(status);
  }

  solveObservatoryMysteryPuzzle() {
    if (this.observatoryMysteryPuzzleSolved) {
      return;
    }

    this.observatoryMysteryPuzzleSolved = true;
    localStorage.setItem("observatoryMysteryPuzzleSolved", "true");
    this.sourceBearingRouteRing.setVisible(true);
    this.sourceBearingRoute.setVisible(true);
    this.sourceBearingRouteLabel.setVisible(true);
    this.updateMysteryPuzzleUI("Alignment saved. The source bearing is now recorded.");
    this.updateObservatoryObjective();
    this.showDiscovery(
      "The completed meridian shows the lighthouse beam passing through the island's resonance core and returning along the same bearing. A final annotation points to the lighthouse foundation as the source-side reference, but the corresponding record is missing."
    );
    audioDirector.playSfx("discovery");
  }

  refreshDeveloperProgress() {
    this.observatoryAstronomicalLogRead = localStorage.getItem("observatoryAstronomicalLogRead") === "true";
    this.observatoryStarChartRead = localStorage.getItem("observatoryStarChartRead") === "true";
    this.observatoryNormalTraceFound = localStorage.getItem("observatoryNormalTraceFound") === "true";
    this.observatoryLightTraceFound = localStorage.getItem("observatoryLightTraceFound") === "true";
    this.observatoryMysteryPuzzleSolved = localStorage.getItem("observatoryMysteryPuzzleSolved") === "true";
    this.sourceBearingRouteRing.setVisible(this.observatoryMysteryPuzzleSolved);
    this.sourceBearingRoute.setVisible(this.observatoryMysteryPuzzleSolved);
    this.sourceBearingRouteLabel.setVisible(this.observatoryMysteryPuzzleSolved);
    this.updateMysteryPuzzleUI("Developer progress restored from saved flags.");
    this.updateObservatoryObjective();
  }

  updateObservatoryObjective() {
    this.objectiveText.setText(this.getObservatoryObjective());
  }

  getObservatoryObjective() {
    const storyComplete = getStoryCompleteObjective(
      " Return to the source register to review the ending."
    );
    if (storyComplete) {
      return storyComplete;
    }
    if (this.observatoryMysteryPuzzleSolved) {
      return localStorage.getItem("lighthouseLightPuzzleSolved") === "true"
        ? "Objective: Follow the source bearing to the lighthouse foundation; anchor it in NORMAL, then release the return in LIGHT."
        : "Objective: Follow the source bearing to the lighthouse foundation and restore its lens crystal.";
    }
    if (!this.observatoryAstronomicalLogRead) {
      return "Objective: Read the Observatory's astronomical log.";
    }
    if (!this.observatoryStarChartRead) {
      return "Objective: Compare the star chart with the recovered records.";
    }
    if (!this.observatoryNormalTraceFound) {
      return "Objective: Record the telescope's steady sightline in NORMAL.";
    }
    if (!this.observatoryLightTraceFound) {
      return "Objective: Switch to LIGHT and inspect the returning telescope signal.";
    }
    return "Objective: The Observatory records align. Use the three-ring meridian to fix the bearing and trace the return.";
  }

  applyObservatoryWorldState() {
    const lightActive = worldState.current === WORLD_STATES.LIGHT;
    this.chartHiddenLines.forEach((line) => line.setVisible(lightActive));
    this.chartHiddenPoints.forEach((point) => point.setVisible(lightActive));
    this.lighthouseSightline.setVisible(lightActive);
    this.telescopeLens.setFillStyle(lightActive ? 0xb6f1d4 : 0x829084, lightActive ? 0.95 : 0.65);
    applyAtmosphere(this);
    updateWorldStateUI(this);
  }

  update() {
    movePlayer(this);
    this.interactionSystem.update();
    updateInventoryUI(this);

    if (Phaser.Input.Keyboard.JustDown(this.lightShiftKey)) {
      toggleLightShift();
      this.applyObservatoryWorldState();
    }
  }
}

const config = {
  type: Phaser.AUTO,
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: "#17231d",

  physics: {
    default: "arcade",
    arcade: {
      debug: false
    }
  },

  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    min: { width: 320, height: 180 },
    max: { width: 1920, height: 1080 },
    expandParent: true
  },

  scene: [
    BootScene,
    VillageScene,
    TownHallScene,
    AbandonedHouseScene,
    LighthouseScene,
    ForestScene,
    UndergroundTunnelsScene,
    ResearchStationScene,
    ObservatoryScene,
    LighthouseUpperScene,
    TitleScene,
    OpeningCutsceneScene
  ]
};

const game = new Phaser.Game(config);
phaserGame = game;
installMenuShortcut();
installAudioShortcut();

if (DEV_DEBUG_HOOK_ENABLED) {
  window.__phaserGame = game;
  // The audio engine is exposed next to the scene graph so the audio
  // behaviour can be inspected in a development build.
  window.__audioDirector = audioDirector;
}
