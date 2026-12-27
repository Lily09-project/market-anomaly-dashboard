import { expect, expectAccessible, openNavigation, openRoute, test } from "./fixtures";

// CI enforces the 1.5 s load budget. A local run often shares the CPU with other work,
// so it gets more slack; set CI=1 to check the real budget locally.
const LOAD_BUDGET_MS = process.env.CI ? 1500 : 4000;

const ROUTES = [
  "/",
  "/stock",
  "/regimes",
  "/events",
  "/backtest",
  "/stress",
  "/risk",
  "/lab",
  "/bought",
  "/watch",
  "/holdings",
  "/snapshot",
  "/compare",
  "/data",
  "/market",
  "/heatmap",
];
const FIXED_BACKGROUND = "rgb(13, 16, 20)";
const LIGHT_BACKGROUND = "rgb(250, 248, 244)";
const LEGACY_THEME_KEY = "market-regime-lab-theme";

test.describe("Q4/Q5 navigation, keyboard and accessibility", () => {
  test("skip link, navigation and focus management work by keyboard", async ({ page }) => {
    await openRoute(page, "/");
    await page.keyboard.press("Tab");
    await expect(page.getByText("跳到主要內容")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
    await expect(page.locator("main")).toHaveCSS("outline-style", "solid");
    await expect(page.locator("main")).toHaveCSS("outline-width", "3px");
    const nav = await openNavigation(page);
    await nav.getByRole("link", { name: "誠實回測" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("h1")).toHaveText("誠實回測實驗室");
    await expect(page.locator("main")).toBeFocused();
    await expect((await openNavigation(page)).getByRole("link", { name: "誠實回測" })).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveTitle(/誠實回測實驗室/);
  });

  test("navigation keeps the selected symbol", async ({ page }) => {
    await openRoute(page, "/stock?symbol=2330");
    await (await openNavigation(page)).getByRole("link", { name: "市場狀態" }).click();
    await expect(page).toHaveURL(/#\/regimes\?symbol=2330/);
    await expect(page.getByRole("radio", { name: /2330/ })).toBeChecked();
  });

  test("motion duration stays unchanged under reduced-motion system preference", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openRoute(page, "/");
    const durationMs = await page.locator(":root").evaluate((root) => {
      const value = getComputedStyle(root).getPropertyValue("--duration").trim();
      return value.endsWith("ms") ? Number.parseFloat(value) : Number.parseFloat(value) * 1000;
    });
    expect(durationMs).toBe(220);
  });

  for (const colorScheme of ["light", "dark"] as const) test(`every page keeps one palette under the ${colorScheme} system color preference`, async ({ page }) => {
    // Runs axe on every route; allow a busy local machine more time. CI keeps the default.
    test.slow(!process.env.CI, "many axe passes on a shared local CPU");
    await page.addInitScript((key) => {
      try {
        window.localStorage.setItem(key, "dark");
      } catch {
        // Storage restrictions must not change the fixed site palette.
      }
    }, LEGACY_THEME_KEY);

    await page.emulateMedia({ colorScheme });
    for (const route of ROUTES) {
      await openRoute(page, route);
      await page.locator(".state-loading").waitFor({ state: "detached" });
      await expect(page.getByLabel("介面主題")).toHaveCount(0);
      const appearance = await page.locator("html").evaluate((root) => ({
        dataTheme: root.getAttribute("data-theme"),
        colorScheme: getComputedStyle(root).colorScheme,
        background: getComputedStyle(document.body).backgroundColor,
      }));
      expect(appearance).toEqual({
        dataTheme: null,
        colorScheme: "dark",
        background: FIXED_BACKGROUND,
      });
      await expectAccessible(page);
    }
  });



  test("every page stays readable in the light palette the reader picked", async ({ page }) => {
    test.slow(!process.env.CI, "many axe passes on a shared local CPU");
    await openRoute(page, "/");
    await page.getByRole("button", { name: "切換成淺色" }).click();
    for (const route of ROUTES) {
      await openRoute(page, route);
      await page.locator(".state-loading").waitFor({ state: "detached" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expect(page.locator("body")).toHaveCSS("background-color", LIGHT_BACKGROUND);
      await expectAccessible(page);
    }
    await page.reload();
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#faf8f4");
    await page.getByRole("button", { name: "切換成深色" }).click();
    await expect(page.locator("body")).toHaveCSS("background-color", FIXED_BACKGROUND);
    expect(await page.evaluate(() => localStorage.getItem("market:theme"))).toBe("dark");
  });

  test("the home page can be read before any script arrives, and mounting it moves nothing", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    // Everything down to the search field, which React replaces with a working one.
    const tops = () => page.evaluate(() => ["main h1", ".cover-verdict", ".cover-breadth", ".lookup h2", ".boot-field, .symbol-search"].map((s) => Math.round(document.querySelector(s)!.getBoundingClientRect().top)));
    await page.goto("./", { waitUntil: "commit" });
    try {
      await expect(page.locator("main h1")).toHaveText("臺股收盤重點");
      await expect(page.locator(".boot-home")).toBeVisible();
      await expect(page.locator("body")).toHaveCSS("background-color", FIXED_BACKGROUND); // the stylesheet is in
      const before = await tops();
      release();
      await expect(page.getByTestId("cover-verdict")).toContainText("檔上漲");
      expect(await tops()).toEqual(before);
    } finally {
      release();
    }
  });

  test("unknown routes render a helpful page", async ({ page }) => {
    await page.goto("./#/nowhere");
    await expect(page.getByText("找不到這個頁面")).toBeVisible();
    await expectAccessible(page);
  });

  test("every chart offers an equivalent data table", async ({ page }) => {
    for (const route of ["/stock", "/regimes", "/events", "/backtest", "/stress", "/compare"]) {
      await openRoute(page, route);
      if (route === "/stress") await expect(page.getByTestId("var95")).toBeVisible();
      // The exchange panel loads on its own; count charts only once it has rendered.
      if (route === "/stock") await expect(page.getByTestId("twse-panel").getByRole("figure")).toBeVisible();
      if (route === "/compare") await expect(page.locator("figure.chart-frame").first()).toBeVisible();
      const count = await page.locator("figure.chart-frame").count();
      expect(count, `charts on ${route}`).toBeGreaterThan(0);
      await expect(page.locator("figure.chart-frame details table")).toHaveCount(count);
    }
  });

  test("layout never scrolls horizontally", async ({ page }) => {
    for (const route of ROUTES) {
      await openRoute(page, route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("Q6 performance and Q8 security", () => {
  test("main content appears within 1.5 s and no third-party request is made", async ({ page }) => {
    const hosts = new Set<string>();
    page.on("request", (r) => hosts.add(new URL(r.url()).host));
    const start = Date.now();
    await page.goto("./");
    // The real conclusion, not the text index.html paints before the script runs.
    await expect(page.getByTestId("cover-verdict")).toContainText("檔上漲");
    expect(Date.now() - start).toBeLessThan(LOAD_BUDGET_MS);
    await page.waitForLoadState("networkidle");
    expect([...hosts]).toEqual([new URL(page.url()).host]);
  });

  test("shared links get a title, description and a deployed preview image", async ({ page }) => {
    await page.goto("./");
    const head = page.locator("head");
    const meta = (selector: string) => head.locator(selector).getAttribute("content");
    expect(await page.locator("html").getAttribute("lang")).toBe("zh-Hant-TW");
    const canonical = await head.locator('link[rel="canonical"]').getAttribute("href");
    expect(canonical).toMatch(/^https:\/\/[^/]+\/.+\/$/);
    expect(await meta('meta[property="og:url"]')).toBe(canonical);
    expect(await meta('meta[property="og:title"]')).toContain("Market Regime Lab");
    expect((await meta('meta[name="description"]'))?.length).toBeGreaterThan(40);
    expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(await meta('meta[name="theme-color"]')).toBe("#0b0e11");

    // Crawlers need an absolute URL; it must point at a file this build actually ships.
    const image = await meta('meta[property="og:image"]');
    expect(image).toBe(`${canonical}og-image.png`);
    expect(await meta('meta[name="twitter:image"]')).toBe(image);
    const pngSize = async (path: string) => {
      const response = await page.request.get(path);
      expect(response.ok(), path).toBe(true);
      const bytes = await response.body();
      expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
      return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    };
    expect(await pngSize("./og-image.png")).toEqual([
      Number(await meta('meta[property="og:image:width"]')),
      Number(await meta('meta[property="og:image:height"]')),
    ]);
    expect(await pngSize(`./${await head.locator('link[rel="apple-touch-icon"]').getAttribute("href")}`)).toEqual([180, 180]);
  });

  test("a strict Content-Security-Policy is declared and no inline script exists", async ({ page }) => {
    await page.goto("./");
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(await page.locator("script:not([src])").count()).toBe(0);
  });
});
