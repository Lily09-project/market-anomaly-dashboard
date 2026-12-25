// Enforce the performance budget from docs/ACCEPTANCE.md (Q6):
//   initial JavaScript ≤ 200 KB gzip, first-screen data ≤ 800 KB gzip.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const html = readFileSync(join(dist, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script[^>]+src="\.\/([^"]+)"/g)].map((m) => m[1]);
const preloads = [...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\.\/([^"]+)"/g)].map((m) => m[1]);
const initialJs = [...scripts, ...preloads];
const jsGzip = initialJs.reduce((sum, file) => sum + gzipSync(readFileSync(join(dist, file))).length, 0);

// The home page opens on the summary alone. The stock page is the heaviest one, so it keeps the same limit.
const gzipped = (files) => files.reduce((sum, file) => sum + gzipSync(readFileSync(join(dist, "data", file))).length, 0);
const homeData = gzipped(["manifest.json", "summary.json", "provenance.json"]);
const stockData = gzipped(["manifest.json", "provenance.json", "overview.json", "regimes.json", "events.json", "twse.json", "twse_market.json", "forecast.json"]);

const JS_BUDGET = 200 * 1024;
const DATA_BUDGET = 800 * 1024;
console.log(`initial JS (gzip): ${(jsGzip / 1024).toFixed(1)} KB / ${JS_BUDGET / 1024} KB  [${initialJs.join(", ")}]`);
console.log(`home page data (gzip): ${(homeData / 1024).toFixed(1)} KB / ${DATA_BUDGET / 1024} KB`);
console.log(`stock page data (gzip): ${(stockData / 1024).toFixed(1)} KB / ${DATA_BUDGET / 1024} KB`);
if (initialJs.length === 0) throw new Error("no entry script found in dist/index.html");
if (jsGzip > JS_BUDGET || Math.max(homeData, stockData) > DATA_BUDGET) {
  console.error("Performance budget exceeded.");
  process.exit(1);
}
