// Render the home-screen icons (public/icon-*.png) from public/favicon.svg.
//
//   cd web && node scripts/render-icons.mjs
//
// Uses the Playwright Chromium that the e2e suite already installs. The maskable icon is square and
// opaque: Android cuts it to its own shape, and the drawing already sits inside the safe circle.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = new URL("../public/", import.meta.url);
const favicon = readFileSync(new URL("favicon.svg", root), "utf8");
const square = favicon.replace(/ rx="[^"]*"/, "");
const ICONS = [["icon-192.png", 192, favicon], ["icon-512.png", 512, favicon], ["icon-maskable-512.png", 512, square]];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [name, size, svg] of ICONS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: fileURLToPath(new URL(name, root)), omitBackground: true });
  }
} finally {
  await browser.close();
}
console.log(`wrote ${ICONS.map(([name]) => name).join(", ")}`);
