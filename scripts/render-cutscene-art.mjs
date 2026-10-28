// Renders the opening cutscene illustration to a PNG preview so the artwork can
// be inspected outside the game. Usage:
//   node scripts/render-cutscene-art.mjs [outFile]
import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const source = resolve(process.cwd(), "public/assets/game/opening-village.svg");
const out = resolve(process.cwd(), process.argv[2] ?? "test-results/opening-village-preview.png");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(pathToFileURL(source).href);
await page.locator("svg").screenshot({ path: out });
await browser.close();
console.log(`wrote ${out}`);
