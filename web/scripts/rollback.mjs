// Run against two local builds only. Browser traffic is intercepted before any network I/O.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { chromium } from "@playwright/test";

const [oldDir, newDir, output] = process.argv.slice(2);
assert(oldDir && newDir && output, "Expected previous dist, candidate dist and output folder");
assert.notEqual(resolve(oldDir), resolve(newDir));
mkdirSync(output, { recursive: true });
const hash = data => createHash("sha256").update(data).digest("hex");
function snapshot(root) {
  const digest = createHash("sha256");
  const files = new Map();
  function add(path) {
    for (const entry of readdirSync(path, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) add(full);
      if (!entry.isFile()) continue;
      const key = relative(root, full).replaceAll("\\", "/");
      const bytes = readFileSync(full);
      files.set(key, bytes);
      digest.update(JSON.stringify([key, hash(bytes)]));
    }
  }
  add(root);
  const manifest = JSON.parse(files.get("data/manifest.json"));
  assert(Object.keys(manifest.files).length);
  for (const [key, value] of Object.entries(manifest.files)) assert.equal(hash(files.get("data/" + key)), value);
  return { files, digest: digest.digest("hex"), schema: manifest.schema_version };
}
const before = snapshot(oldDir);
const candidate = snapshot(newDir);
assert.notEqual(before.digest, candidate.digest);
const base = "http://localhost/preview/";
const browser = await chromium.launch();
const errors = [];
const result = { browser: browser.version(), runs: [] };
let active = before;
let outage = false;
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", async route => {
    const url = route.request().url();
    if (!url.startsWith(base)) {
      errors.push(url);
      return route.abort();
    }
    const name = decodeURIComponent(new URL(url).pathname.slice("/preview/".length)) || "index.html";
    if (outage && name === "data/manifest.json") return route.fulfill({ status: 503, body: "offline" });
    const body = active.files.get(name);
    if (!body) return route.fulfill({ status: 404, body: "" });
    const types = { js: "text/javascript", css: "text/css", html: "text/html", json: "application/json",
      svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
    return route.fulfill({ body, contentType: types[name.split(".").pop()] || "application/octet-stream" });
  });
  context.on("page", p => p.on("pageerror", e => errors.push(e.message)));
  async function ready(page) {
    await page.locator("main h1").first().waitFor();
    await page.locator(".state-loading").first().waitFor({state:"detached"});
    assert.equal(await page.locator("main [role=alert]:visible").count(), 0);
    const canonical = await page.locator("link[rel=canonical]").getAttribute("href");
    assert.equal(canonical, await page.locator('meta[property="og:url"]').getAttribute("content"));
    assert(canonical.startsWith("https://"));
    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    assert(image.startsWith(canonical) && active.files.has(image.slice(canonical.length)));
    assert(await page.locator('meta[name="description"]').getAttribute("content"));
    assert(await page.locator('link[rel="icon"]').count());
    return page.locator("main h1").first().innerText();
  }
  async function run(label, count) {
    const pages = await Promise.all(Array.from({length: count}, () => context.newPage()));
    const metrics = await Promise.all(pages.map(async (page,i) => {
      const start = performance.now();
      const manifest = page.waitForResponse(r => r.url().includes("/data/manifest.json") && r.ok());
      await page.goto(base);
      await manifest;
      const heading = await ready(page);
      assert(heading.trim());
      const ms = Math.round(performance.now() - start);
      if (count === 1 && label === "candidate") {
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => document.fonts.ready.then(() => true));
          await page.screenshot({path: join(output, width + ".png")});
        }
        const cdp = await context.newCDPSession(page);
        await cdp.send("Performance.enable");
        async function measure() {
          await cdp.send("HeapProfiler.collectGarbage");
          const raw = await cdp.send("Performance.getMetrics");
          return Object.fromEntries(raw.metrics.filter(m =>
            ["Nodes","JSHeapUsedSize","JSEventListeners","TaskDuration","LayoutCount"].includes(m.name))
            .map(m => [m.name, m.value]));
        }
        const initial = await measure();
        const latency = [];
        for (let n = 0; n < 10; n++) {
          const t = performance.now();
          const previous = await page.locator("main h1").first().innerText();
          await page.evaluate(hashValue => { location.hash = hashValue; }, n % 2 ? "#/" : "#/data");
          await page.waitForFunction(old => {
            const title = document.querySelector("main h1");
            return title && title.innerText !== old && !document.querySelector(".state-loading");
          }, previous);
          assert.equal(await page.locator("main [role=alert]:visible").count(), 0);
          latency.push(Math.round(performance.now() - t));
        }
        assert.equal(await ready(page), heading);
        await page.waitForLoadState("networkidle");
        const warm = await measure();
        for (let n = 0; n < 20; n++) {
          const target = n % 2 ? "#/" : "#/data";
          await page.evaluate(h => { location.hash = h; }, target);
          await page.waitForFunction(([home, text]) => {
            const title = document.querySelector("main h1");
            return title && (title.innerText === text) === home && !document.querySelector(".state-loading");
          }, [target === "#/", heading]);
        }
        assert.equal(await ready(page), heading);
        result.interaction = { initial, warm, after: await measure(), latency };
        await cdp.detach();
      }
      const perf = await page.evaluate(() => ({ resources: performance.getEntriesByType("resource").length,
        nodes: document.querySelectorAll("*").length }));
      return { i, ms, heading, ...perf };
    }));
    await Promise.all(pages.map(page => page.close()));
    result.runs.push({ label, count, digest: active.digest, schema: active.schema, metrics });
    return metrics[0].heading;
  }
  const heading = await run("baseline", 1);
  active = candidate;
  await run("candidate", 1);
  for (const count of [5,10]) await run("parallel", count);
  outage = true;
  const tab = await context.newPage();
  await tab.goto(base);
  await tab.getByRole("alert").filter({hasText:"503"}).first().waitFor();
  const start = performance.now();
  active = snapshot(oldDir);
  outage = false;
  assert.equal(active.digest, before.digest);
  await tab.reload();
  assert.equal(await ready(tab), heading);
  result.recoveryMs = Math.round(performance.now() - start);
  result.restored = active.digest;
  assert.deepEqual(errors, []);
  writeFileSync(join(output, "rollback.json"), JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
