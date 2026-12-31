import type { Page } from "@playwright/test";

// These static snapshots matched Playwright's full-page PNG pixel for pixel.
// Keep the default path for lazy or live content and for any new route.
const verified = new Set([
  "/stock", "/regimes", "/events", "/backtest", "/risk", "/lab", "/bought",
  "/watch", "/holdings", "/snapshot", "/compare", "/market", "/heatmap", "/forecast",
]);

export async function mobileCapture(page: Page) {
  const viewport = page.viewportSize()!;
  const session = await page.context().newCDPSession(page);
  const metrics = await page.evaluate(() => ({
    deviceScaleFactor: devicePixelRatio, screenWidth: screen.width, screenHeight: screen.height,
  }));
  // A separate Chromium session would otherwise capture at 1x, losing native detail.
  await session.send("Emulation.setDeviceMetricsOverride", {
    ...viewport, ...metrics, mobile: true, screenOrientation: { angle: 0, type: "portraitPrimary" },
  });
  return async (route: string) => {
    if (!verified.has(route)) return page.screenshot({ fullPage: true });
    const clip = await page.evaluate(async () => {
      await document.fonts.ready;
      const nodes = [document.body, document.documentElement];
      return {
        x: 0, y: 0, scale: 1,
        width: Math.max(...nodes.flatMap(n => [n.scrollWidth, n.offsetWidth, n.clientWidth])),
        height: Math.max(...nodes.flatMap(n => [n.scrollHeight, n.offsetHeight, n.clientHeight])),
      };
    });
    const { data } = await session.send("Page.captureScreenshot", {
      format: "png", optimizeForSpeed: true, captureBeyondViewport: true, clip,
    });
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const png = Buffer.from(data, "base64");
    // PNG IHDR dimensions. Detect clipped output or a reset emulation scale.
    for (const [offset, size] of [[16, clip.width], [20, clip.height]] as const) {
      if (Math.abs(png.readUInt32BE(offset) - size * metrics.deviceScaleFactor) > 1)
        throw new Error("Unexpected full-page pixel dimensions on " + route);
    }
    return png;
  };
}
