// Put the finished home page into dist/index.html, so it can be read and used before the script arrives.
// It is drawn by the same components from the data files of this very build (src/prerender.tsx);
// the browser still verifies those files and then replaces the static page with the live one.
//
// Usage: node scripts/prerender.mjs   (run by `npm run build` after vite build)
import { readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { build } from "vite";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = join(web, "node_modules", ".prerender");
await build({ configFile: false, root: web, logLevel: "warn", publicDir: false, build: { ssr: "src/prerender.tsx", outDir, emptyOutDir: true, target: "es2022" } });

const { renderHome } = await import(pathToFileURL(join(outDir, "prerender.js")).href);
const files = Object.fromEntries(["summary.json", "provenance.json"].map((name) => [name, JSON.parse(readFileSync(join(web, "dist", "data", name), "utf8"))]));
const home = renderHome(files);
if (!home.includes("<h1")) throw new Error("The home page did not render");

const index = join(web, "dist", "index.html");
const html = readFileSync(index, "utf8");
const slot = /<!--home-->[\s\S]*?<!--\/home-->/;
if (!slot.test(html)) throw new Error("index.html has no place for the home page");
const page = `<div class="boot-home" data-prerendered>${home}</div>`;
writeFileSync(index, html.replace(slot, () => page));
await rm(outDir, { recursive: true, force: true });
console.log(`home page: ${(page.length / 1024).toFixed(1)} KB of HTML`);
