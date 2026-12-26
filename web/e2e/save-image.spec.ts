import { readFile } from "node:fs/promises";
import { expect, openRoute, test } from "./fixtures";

/** Pages with a result worth keeping, and the file each one saves. */
const PAGES: [route: string, file: string][] = [["/bought?symbol=2330", "bought-2330.png"], ["/stock?symbol=2330", "stock-2330.png"]];

for (const [route, file] of PAGES) {
  test(`the result on ${route} is saved as a picture`, async ({ page }) => {
    await openRoute(page, route);
    // Without the system share sheet every device downloads the file.
    await page.evaluate(() => Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true }));
    const button = page.getByRole("button", { name: "存成圖片" });
    await expect(button).toBeEnabled({ timeout: 20_000 });
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    expect(download.suggestedFilename()).toBe(file);
    const png = await readFile((await download.path())!);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBeGreaterThan(900);
    // The chart is really in it: many colours in the lower half, not one flat area.
    const colours = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const { data: pixels } = context.getImageData(0, Math.round(image.height / 2), image.width, Math.round(image.height / 4));
      const seen = new Set<string>();
      for (let i = 0; i < pixels.length; i += 4) seen.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      return seen.size;
    }, png.toString("base64"));
    expect(colours).toBeGreaterThan(12);
    await expect(page.getByText("圖片已存到下載項目。")).toBeVisible();
    await expect(page.locator(".save-image-stage")).toHaveCount(0);
  });
}

test("a phone gets the share sheet, and closing it is not an error", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the share sheet is for touch screens");
  const [route, file] = PAGES[0]!;
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", { value: async ({ files }: { files: File[] }) => {
      shared.push(`${files[0]!.name} ${files[0]!.type}`);
      if (shared.length > 1) throw new DOMException("closed", "AbortError");
    }, configurable: true });
  });
  await openRoute(page, route);
  const button = page.getByRole("button", { name: "存成圖片" });
  for (let times = 1; times <= 2; times++) {
    await expect(button).toBeEnabled({ timeout: 20_000 });
    await button.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared.length)).toBe(times);
  }
  expect(await page.evaluate(() => (window as unknown as { shared: string[] }).shared[0])).toBe(`${file} image/png`);
  await expect(page.getByText("圖片已存到下載項目。")).toHaveCount(0);
});

test("the site can be kept on a home screen", async ({ page, request, baseURL }) => {
  await openRoute(page, "/");
  const href = await page.locator("link[rel=manifest]").getAttribute("href");
  const manifest = (await (await request.get(new URL(href!, baseURL).href)).json()) as { display: string; start_url: string; icons: { src: string; sizes: string }[] };
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("./");
  for (const icon of manifest.icons) {
    const png = await (await request.get(new URL(icon.src, baseURL).href)).body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
  }
  const hint = page.locator(".install-hint");
  if (page.viewportSize()!.width > 760) return expect(hint).toBeHidden();
  await hint.locator("summary").click();
  await expect(hint).toContainText("加入主畫面");
});
