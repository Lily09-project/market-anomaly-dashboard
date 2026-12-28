/**
 * Browser checks on a built site: benchmark, stress, accessibility, visual, compatibility.
 * The site is served from memory by this script, so faults and slow networks never leave the machine.
 *
 *   node scripts/site-check.mjs <mode> [--dist dist] [--previous other-dist] [--out folder] [--seconds 0]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { availableParallelism, cpus, totalmem } from "node:os";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, firefox, webkit } from "@playwright/test";

const MODES = { benchmark, stress, accessibility, visual, compatibility };
const LIMITS = { firstHeadingMs: 1500, appMs: 1500, lcpMs: 2500, cls: 0.1, interactionMs: 200 };
const WIDTHS = [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920, 2560];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".xml": "application/xml" };

const here = fileURLToPath(new URL("..", import.meta.url));
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { dist: { type: "string", default: join(here, "dist") }, previous: { type: "string" }, out: { type: "string", default: join(here, "test-results/site-check") }, seconds: { type: "string", default: "0" } },
});
const mode = positionals[0];
if (!Object.hasOwn(MODES, mode)) throw new Error(`mode must be one of ${Object.keys(MODES).join(", ")}`);
const { routes, operations } = JSON.parse(readFileSync(new URL("site-routes.json", import.meta.url), "utf8"));
const out = resolve(options.out);
mkdirSync(out, { recursive: true });
const failures = [];
const expect = (ok, message) => { if (!ok) failures.push(message); };
const round = (value, digits = 1) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const percentile = (values, q) => { const s = [...values].sort((a, b) => a - b); return s.length ? round(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]) : null; };
const summary = (values) => ({ n: values.length, p50: percentile(values, 0.5), p95: percentile(values, 0.95), p99: percentile(values, 0.99), max: percentile(values, 1) });

/** `fault.data` makes every data request answer 503 until it is cleared. */
async function serve(dist) {
  const root = resolve(dist);
  if (!existsSync(join(root, "index.html"))) throw new Error(`No built site in ${root}`);
  const files = new Map(readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => {
    const path = join(f.parentPath, f.name);
    const body = readFileSync(path), type = TYPES[extname(path)] ?? "application/octet-stream";
    const text = /text|json|javascript|xml/.test(type);
    return [`/${relative(root, path).split(sep).join("/")}`, { type, body: text ? gzipSync(body) : body, text }];
  }));
  const fault = { data: false };
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const file = files.get(path.endsWith("/") ? `${path}index.html` : path);
    if (fault.data && path.startsWith("/data/")) response.writeHead(503).end();
    else if (!file) response.writeHead(404).end();
    else response.writeHead(200, { "Content-Type": file.type, "Cache-Control": "no-cache", ...(file.text && { "Content-Encoding": "gzip" }) }).end(file.body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${server.address().port}/`, fault, close: () => { server.closeAllConnections(); server.close(); } };
}

const watch = (page) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};
const ready = async (page) => {
  // index.html paints the home page's fixed text; the page is usable once React has replaced it.
  await page.locator(".boot-home").waitFor({ state: "detached" });
  await page.locator("main h1").first().waitFor();
  await page.locator(".state-loading").first().waitFor({ state: "detached" });
};
const open = async (page, url, route) => { await page.goto(`${url}#${route}`); await ready(page); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settle = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

async function measure(browser, url, route, network) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = watch(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  if (network) { await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: network.latency, downloadThroughput: network.kbps * 125, uploadThroughput: network.kbps * 125 }); }
  await page.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, interaction: 0, heading: 0, app: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__m.interaction = Math.max(window.__m.interaction, e.duration); }).observe({ type: "event", durationThreshold: 16, buffered: true });
    // heading: the first h1 a visitor can read. app: the first h1 React rendered, so the page also responds.
    const seen = new MutationObserver(() => {
      const h1 = document.querySelector("main h1");
      if (!h1) return;
      const fixed = h1.closest(".boot-home");
      if (!window.__m.heading && (!fixed || document.documentElement.dataset.boot === "home")) window.__m.heading = performance.now();
      if (!fixed) { window.__m.app = performance.now(); seen.disconnect(); }
    });
    seen.observe(document, { childList: true, subtree: true });
  });
  await open(page, url, route);
  await page.waitForLoadState("networkidle");
  await settle(page);
  const load = await page.evaluate(() => ({ ...window.__m, nodes: document.querySelectorAll("*").length, bytes: performance.getEntriesByType("resource").reduce((n, r) => n + r.encodedBodySize, 0) }));
  // Interaction cost: open the first two other pages from the menu, as a visitor would.
  const links = page.locator("nav a[href^='#/']:visible");
  for (let i = 0; i < Math.min(3, await links.count()); i += 1) { await links.nth(i).click(); await ready(page); await settle(page); }
  await page.waitForTimeout(100);
  const interaction = await page.evaluate(() => window.__m.interaction);
  const metrics = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  await context.close();
  return { heading: load.heading, app: load.app, lcp: load.lcp, cls: load.cls, interaction, bytes: load.bytes, nodes: load.nodes, heapMb: metrics.JSHeapUsedSize / 1048576, cpuMs: metrics.TaskDuration * 1000, errors };
}

async function benchmarkSite(browser, dist) {
  const site = await serve(dist);
  const rows = [];
  try {
    await measure(browser, site.url, "/"); // warm the browser so the first route is not charged for its start
    for (const { path } of routes) {
      const runs = [];
      for (let i = 0; i < 3; i += 1) runs.push(await measure(browser, site.url, path));
      const median = (key) => percentile(runs.map((r) => r[key]), 0.5);
      rows.push({ route: path, firstHeadingMs: median("heading"), appMs: median("app"), lcpMs: median("lcp"), cls: round([...runs].sort((a, b) => a.cls - b.cls)[1].cls, 4), interactionMs: median("interaction"), kilobytes: round(median("bytes") / 1024), domNodes: median("nodes"), heapMb: median("heapMb"), cpuMs: median("cpuMs"), errors: runs.flatMap((r) => r.errors) });
    }
    return rows;
  } finally { site.close(); }
}

async function benchmark() {
  const browser = await chromium.launch();
  try {
    const current = await benchmarkSite(browser, options.dist);
    for (const row of current) {
      for (const [key, limit] of Object.entries(LIMITS)) expect(row[key] <= limit, `${row.route}: ${key} ${row[key]} > ${limit}`);
      expect(row.errors.length === 0, `${row.route}: ${row.errors[0]}`);
    }
    const site = await serve(options.dist);
    const networks = [];
    try {
      for (const [name, network] of Object.entries({ "Fast 4G": { latency: 60, kbps: 9000 }, "Slow 4G": { latency: 150, kbps: 1600 }, "3G": { latency: 300, kbps: 700 } })) {
        const r = await measure(browser, site.url, "/", network);
        networks.push({ network: name, firstHeadingMs: round(r.heading), appMs: round(r.app), lcpMs: round(r.lcp) });
      }
    } finally { site.close(); }
    const previous = options.previous ? await benchmarkSite(browser, options.previous).catch((e) => String(e)) : undefined;
    return { limits: LIMITS, note: "Local machine, no CDN. Median of 3 cold loads. interactionMs is the slowest menu click, a lab stand-in for INP. This is not a Lighthouse score.", routes: current, networks, previous };
  } finally { await browser.close(); }
}

async function stress() {
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
  const site = await serve(options.dist);
  const report = { checkpoints: [], concurrency: [] };
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = watch(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const state = async () => {
      // Collect both JavaScript objects and Blink's detached DOM before checking retained nodes.
      await cdp.send("HeapProfiler.collectGarbage");
      const dom = await cdp.send("Memory.getDOMCounters");
      const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      return { heapMb: round(m.JSHeapUsedSize / 1048576, 2), domNodes: dom.nodes, listeners: dom.jsEventListeners, cpuSeconds: round(m.TaskDuration) };
    };
    const times = [];
    const step = async (i) => {
      const { path } = routes[i % routes.length];
      const start = performance.now();
      await page.evaluate((hash) => { window.location.hash = hash; }, path);
      await page.waitForFunction((hash) => decodeURIComponent(location.hash) === decodeURIComponent(`#${hash}`) || location.hash.startsWith(`#${hash.split("?")[0]}`), path);
      await ready(page);
      await settle(page);
      times.push(performance.now() - start);
    };
    await open(page, site.url, "/");
    for (let i = 0; i < routes.length * 2; i += 1) await step(i);
    times.length = 0;
    // Same route each time, so growth is retained memory and not a different page.
    const checkpoint = async (n) => {
      await open(page, site.url, "/");
      await page.locator("main .page-home .cover-copy[aria-busy=\"false\"]").waitFor();
      await settle(page);
      report.checkpoints.push({ operations: n, latencyMs: summary(times), ...(await state()), errors: errors.length });
      writeFileSync(join(out, "stress-progress.json"), JSON.stringify({ checkpoints: report.checkpoints }, null, 2));
    };
    await checkpoint(0);
    const until = performance.now() + Number(options.seconds) * 1000;
    const marks = new Set(operations);
    let done = 0;
    while (done < operations.at(-1) || performance.now() < until) {
      await step(done);
      done += 1;
      if (marks.has(done) || (done % 5000 === 0)) await checkpoint(done);
    }
    if (!marks.has(done)) await checkpoint(done);
    const first = report.checkpoints[1], last = report.checkpoints.at(-1);
    expect(errors.length === 0, `${errors.length} page errors, first: ${errors[0]}`);
    expect(last.heapMb <= first.heapMb * 1.5 + 5, `heap grew from ${first.heapMb} to ${last.heapMb} MB`);
    expect(last.domNodes <= first.domNodes * 1.5 + 500, `DOM nodes grew from ${first.domNodes} to ${last.domNodes}`);

    // Fault: data answers 503, the page must say so, and work again once the server recovers.
    site.fault.data = true;
    const broken = await (await browser.newContext()).newPage();
    await broken.goto(site.url);
    await broken.getByRole("alert").first().waitFor();
    site.fault.data = false;
    const start = performance.now();
    await broken.reload();
    await ready(broken);
    report.recoveryMs = round(performance.now() - start);
    expect((await broken.getByRole("alert").count()) === 0, "error message remains after recovery");
    await broken.context().close();
    await context.close();

    for (const users of [1, 5, 10, 25, 50]) {
      const start = performance.now();
      const loads = await Promise.all(Array.from({ length: users }, async () => {
        const visitor = await browser.newContext();
        try {
          const tab = await visitor.newPage(), t = performance.now();
          await open(tab, site.url, "/");
          return performance.now() - t;
        } catch (error) { return String(error); } finally { await visitor.close(); }
      }));
      const ok = loads.filter((t) => typeof t === "number");
      report.concurrency.push({ users, loadMs: summary(ok), failed: users - ok.length, pagesPerSecond: round((1000 * ok.length) / (performance.now() - start), 2) });
      expect(ok.length === users, `${users - ok.length} of ${users} simultaneous visitors failed`);
    }
    return { ...report, note: "All simulated visitors share this computer's CPU, so concurrent times describe the machine, not GitHub Pages." };
  } finally { site.close(); await browser.close(); }
}

async function accessibility() {
  const browser = await chromium.launch();
  const site = await serve(options.dist);
  const rows = [];
  try {
    for (const width of [1440, 320]) {
      const page = await (await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" })).newPage();
      for (const { path } of routes) {
        await open(page, site.url, path);
        const { violations, incomplete } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        const found = violations.map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
        // Every keyboard stop must look different from its unfocused self, on the element or right around it.
        await page.evaluate(() => {
          document.activeElement?.blur();
          window.__look = (el) => [el, ...[...el.querySelectorAll("*")].slice(0, 8), el.nextElementSibling, el.parentElement, el.parentElement?.parentElement].filter(Boolean).map((node) => {
            const s = getComputedStyle(node);
            return [s.outlineStyle === "none" ? "" : s.outline, s.boxShadow, s.borderColor, s.borderWidth, s.backgroundColor, s.stroke, s.strokeWidth].join();
          }).join(";");
          window.__rest = new Map([...document.querySelectorAll("a, button, input, select, textarea, summary, [tabindex]")].map((el) => [el, window.__look(el)]));
        });
        const hidden = [];
        for (let i = 0; i < 25; i += 1) {
          await page.keyboard.press("Tab");
          await settle(page); // even a 0.01 ms transition reports the old style until the next frame
          const problem = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body || !window.__rest.has(el)) return null;
            // The calendar button inside a date field draws the browser's own ring, which styles of the field cannot report.
            if (el.matches("input[type^=date]") && !el.matches(":focus-visible")) return null;
            return el.getBoundingClientRect().width > 0 && window.__look(el) !== window.__rest.get(el) ? null : `focus not visible on ${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.id ?? "").slice(0, 30)}"`;
          });
          if (problem) hidden.push(problem);
        }
        rows.push({ width, route: path, violations: found, needsReview: incomplete.map((v) => `${v.id} (${v.nodes.length})`), focusNotVisible: [...new Set(hidden)] });
        for (const v of [...found, ...new Set(hidden)]) failures.push(`${path} @${width}: ${v}`);
      }
      await page.context().close();
    }
    return { standard: "WCAG 2.2 A/AA rules in axe-core, plus visible keyboard focus. Automated checks cannot prove full conformance.", rows };
  } finally { site.close(); await browser.close(); }
}

async function visual() {
  const browser = await chromium.launch();
  const sites = [["current", await serve(options.dist)]];
  if (options.previous) sites.push(["previous", await serve(options.previous)]);
  const rows = [], changes = [];
  const slug = (path) => path.replace(/[^\w]+/g, "_").slice(0, 60) || "home";
  try {
    await Promise.all(WIDTHS.map(async (width) => {
      const shots = {};
      for (const [name, site] of sites) {
        const page = await (await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" })).newPage();
        for (const { path } of routes) {
          try { await open(page, site.url, path); } catch (error) { if (name === "current") throw error; continue; }
          await settle(page);
          const image = await page.screenshot({ fullPage: true, animations: "disabled" });
          (shots[slug(path)] ??= {})[name] = image;
          if (name !== "current") continue;
          const extra = await overflow(page);
          rows.push({ width, route: path, overflowPx: extra });
          expect(extra <= 0, `${path} @${width}: page scrolls sideways by ${extra}px`);
          if ([320, 768, 1440].includes(width)) writeFileSync(join(out, `${slug(path)}-${width}.png`), image);
        }
        await page.context().close();
      }
      if (sites.length < 2) return;
      const page = await (await browser.newContext()).newPage();
      for (const [route, pair] of Object.entries(shots)) {
        if (!pair.current || !pair.previous) { changes.push({ width, route, changedPercent: null }); continue; }
        const changed = await page.evaluate(async ([a, b]) => {
          const [x, y] = await Promise.all([a, b].map(async (src) => createImageBitmap(await (await fetch(`data:image/png;base64,${src}`)).blob())));
          const w = Math.max(x.width, y.width), h = Math.max(x.height, y.height);
          const data = [x, y].map((image) => { const c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true }); c.drawImage(image, 0, 0); return c.getImageData(0, 0, w, h).data; });
          let n = 0;
          for (let i = 0; i < data[0].length; i += 4) if (Math.abs(data[0][i] - data[1][i]) + Math.abs(data[0][i + 1] - data[1][i + 1]) + Math.abs(data[0][i + 2] - data[1][i + 2]) > 48) n += 1;
          return (100 * n) / (w * h);
        }, [pair.current.toString("base64"), pair.previous.toString("base64")]);
        changes.push({ width, route, changedPercent: round(changed, 2) });
      }
      await page.context().close();
    }));
    return { widths: WIDTHS, rows: rows.sort((a, b) => a.width - b.width), changes: options.previous ? changes : "no --previous build given" };
  } finally { sites.forEach(([, site]) => site.close()); await browser.close(); }
}

async function compatibility() {
  const site = await serve(options.dist);
  const engines = { chromium: () => chromium.launch(), edge: () => chromium.launch({ channel: "msedge" }), chrome: () => chromium.launch({ channel: "chrome" }), firefox: () => firefox.launch(), webkit: () => webkit.launch() };
  try {
    const rows = await Promise.all(Object.entries(engines).map(async ([name, launch]) => {
      let browser;
      try { browser = await launch(); } catch (error) {
        // Branded browsers are optional; the three engines are not.
        if (["chromium", "firefox", "webkit"].includes(name)) failures.push(`${name} is not installed`);
        return { browser: name, status: "not installed", detail: String(error).split("\n")[0] };
      }
      const problems = [];
      try {
        for (const width of [1280, 390]) {
          const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
          const errors = watch(page);
          for (const { path } of routes) {
            try { await open(page, site.url, path); const extra = await overflow(page); if (extra > 0) problems.push(`${path} @${width}: overflow ${extra}px`); } catch (error) { problems.push(`${path} @${width}: ${String(error).split("\n")[0]}`); }
          }
          problems.push(...errors);
        }
        return { browser: name, version: browser.version(), status: problems.length ? "failed" : "passed", problems };
      } finally { await browser.close(); for (const p of problems) failures.push(`${name}: ${p}`); }
    }));
    return { rows };
  } finally { site.close(); }
}

const started = performance.now();
const result = await MODES[mode]();
const report = { mode, status: failures.length ? "failed" : "passed", seconds: round((performance.now() - started) / 1000), machine: { cpu: cpus()[0]?.model, threads: availableParallelism(), memoryGb: round(totalmem() / 2 ** 30) }, failures, ...result };
writeFileSync(join(out, `${mode}.json`), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
process.exitCode = failures.length ? 1 : 0;
