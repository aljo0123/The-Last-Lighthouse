import { createRequire } from "node:module";

const require = createRequire("D:/JOYSON/python/Project/the-last-lighthouse/package.json");
const { chromium } = require("@playwright/test");

const URL = "http://127.0.0.1:4173/";

const ENTRY_FLAGS = [
  "oldKey", "brassLens", "lighthouseLightPuzzleSolved", "lighthouseUpperClueFound",
  "forestTreePuzzleSolved", "forestEchoGateSolved", "sealedDoorPuzzleSolved",
  "deepTunnelResearchRecordFound", "tunnelLogFound", "tunnelSymbolsFound",
  "researchStationCalibrationSolved", "researchStationExperimentSolved",
  "observatoryAstronomicalLogRead", "observatoryStarChartRead",
  "observatoryNormalTraceFound", "observatoryLightTraceFound",
  "observatoryMysteryPuzzleSolved"
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.addInitScript((flags) => {
  for (const k of flags) localStorage.setItem(k, "true");
  localStorage.setItem("lighthouseWorldState", "NORMAL");
}, ENTRY_FLAGS);
const page = await context.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));

await page.goto(URL);
await page.waitForFunction(() => Boolean(window.__phaserGame), undefined, { timeout: 30_000 });
await page.waitForTimeout(2500);

const SCENES = [
  "VillageScene", "TownHallScene", "AbandonedHouseScene", "LighthouseScene",
  "ForestScene", "UndergroundTunnelsScene", "ResearchStationScene",
  "ObservatoryScene", "LighthouseUpperScene"
];

async function startScene(key) {
  await page.evaluate((k) => {
    const game = window.__phaserGame;
    if (game.scene.isActive("TitleScene") && k !== "TitleScene") game.scene.stop("TitleScene");
    const active = game.scene.getScenes(true).filter((s) => s.scene.key !== k);
    const source = active.find((s) => s.scene.key !== "TitleScene") ?? active[0];
    if (source) source.scene.start(k, { devCheatBypass: true });
  }, key);
  await page.waitForFunction((k) => window.__phaserGame?.scene.isActive(k), key, { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1600);
}

async function probe() {
  return page.evaluate(() => {
    const game = window.__phaserGame;
    const scene = game.scene.getScenes(true).find((s) => s.scene.key !== "TitleScene") ?? game.scene.getScenes(true)[0];
    if (!scene) return null;
    const cam = scene.cameras?.main;
    const canvas = document.querySelector("canvas");
    const hud = {};
    for (const name of ["titleText", "objectiveText", "worldStateText", "inventoryText", "promptText", "interactionText", "dialogueText"]) {
      const t = scene[name];
      if (t && t.scene) {
        let sp = null;
        try {
          sp = t.getScreenPosition();
        } catch (e) {
          try {
            sp = t.getScreenPosition({ x: 0, y: 0 });
          } catch (e2) {
            sp = null;
          }
        }
        let bounds = null;
        try {
          const b = t.getBounds();
          bounds = { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) };
        } catch (e) {
          bounds = null;
        }
        hud[name] = {
          visible: t.visible,
          worldX: Math.round(t.x),
          worldY: Math.round(t.y),
          screenX: sp && typeof sp.x === "number" ? Math.round(sp.x) : null,
          screenY: sp && typeof sp.y === "number" ? Math.round(sp.y) : null,
          bounds,
          text: (t.text || "").slice(0, 34)
        };
      }
    }
    const solids = scene.solidObjects ?? [];
    const player = scene.player;
    let solidOutsideView = 0;
    if (cam && solids.length) {
      const view = cam.worldView;
      for (const s of solids) {
        const w = s.displayWidth ?? s.width ?? 0;
        const h = s.displayHeight ?? s.height ?? 0;
        if (s.x + w / 2 < view.x || s.x - w / 2 > view.right || s.y + h / 2 < view.y || s.y - h / 2 > view.bottom) solidOutsideView += 1;
      }
    }
    const depths = (scene.children?.list ?? []).map((o) => o.depth);
    return {
      scene: scene.scene.key,
      camera: cam ? {
        zoom: cam.zoom,
        width: Math.round(cam.width),
        height: Math.round(cam.height),
        scrollX: Math.round(cam.scrollX),
        scrollY: Math.round(cam.scrollY),
        centerX: Math.round(cam.centerX),
        centerY: Math.round(cam.centerY),
        roundPixels: cam.roundPixels,
        worldView: cam.worldView ? {
          x: Math.round(cam.worldView.x), y: Math.round(cam.worldView.y),
          w: Math.round(cam.worldView.width), h: Math.round(cam.worldView.height)
        } : null
      } : null,
      canvas: canvas ? {
        clientW: canvas.clientWidth, clientH: canvas.clientHeight,
        bufW: canvas.width, bufH: canvas.height
      } : null,
      scaleDisplayW: game.scale?.width, scaleDisplayH: game.scale?.height,
      solids: solids.length,
      solidsOutsideCamera: solidOutsideView,
      player: player ? {
        x: Math.round(player.x), y: Math.round(player.y),
        scale: player.scale,
        bodyW: player.body?.width, bodyH: player.body?.height,
        displayW: Math.round(player.displayWidth), displayH: Math.round(player.displayHeight)
      } : null,
      depth: { min: Math.min(...depths), max: Math.max(...depths) },
      hud
    };
  });
}

const out = {};
for (const s of SCENES) {
  await startScene(s);
  out[s] = await probe();
}

console.log("scene".padEnd(24), "zoom".padStart(5), "scroll".padStart(14), "worldView".padStart(16), "solids".padStart(6), "outside".padStart(7), "depth".padStart(8), "  hudRight(world)  clippedByScreen");
for (const [k, v] of Object.entries(out)) {
  if (!v) { console.log(k, "NO DATA"); continue; }
  const c = v.camera;
  const wv = c.worldView ? `${c.worldView.x},${c.worldView.y} ${c.worldView.w}x${c.worldView.h}` : "-";
  const inv = v.hud?.inventoryText;
  const obj = v.hud?.objectiveText;
  const right = inv?.bounds?.right ?? "-";
  const scroll = `${c.scrollX},${c.scrollY}`;
  // HUD lives in world space; with scrollFactor 0 Phaser renders it through the
  // camera matrix, so it is clipped when the camera zoom/scroll pushes it out.
  const overflows = c.zoom !== 1 ? `YES (zoom ${c.zoom} + scroll ${scroll})` : "no";
  console.log(
    k.padEnd(24),
    String(c.zoom).padStart(5),
    scroll.padStart(14),
    wv.padStart(16),
    String(v.solids).padStart(6),
    String(v.solidsOutsideCamera).padStart(7),
    `${v.depth.min}..${v.depth.max}`.padStart(8),
    `  ${right} objRight=${obj?.bounds?.right ?? "-"}  ${overflows}`
  );
}
console.log("\nplayer scale per scene:");
for (const [k, v] of Object.entries(out)) {
  if (v?.player) console.log(`  ${k.padEnd(24)} scale=${v.player.scale} display=${v.player.displayW}x${v.player.displayH} body=${v.player.bodyW}x${v.player.bodyH} at (${v.player.x},${v.player.y})`);
}
console.log("\nHUD world bounds (title / objective / inventory):");
for (const [k, v] of Object.entries(out)) {
  if (!v?.hud) continue;
  const t = v.hud.titleText?.bounds;
  const o = v.hud.objectiveText?.bounds;
  const i = v.hud.inventoryText?.bounds;
  console.log(`  ${k.padEnd(24)} title ${t ? `${t.left}..${t.right}` : "-"}  obj ${o ? `${o.left}..${o.right}` : "-"}  inv ${i ? `${i.left}..${i.right}` : "-"}`);
}
if (process.env.AUDIT_JSON) console.log("\n" + JSON.stringify(out, null, 1));
await browser.close();
