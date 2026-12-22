import { expect, test } from "@playwright/test";

test("a temporary data outage can be recovered from the page", async ({ page }) => {
  const path = "**/data/overview.json*";
  await page.route(path, route => route.fulfill({ status: 503, body: "unavailable" }));
  await page.goto("./");
  const alert = page.getByRole("alert").filter({ hasText: "HTTP 503" }).first();
  await expect(alert).toBeVisible();
  await page.unroute(path);
  const recovered = page.waitForResponse(response => response.url().includes("/data/overview.json") && response.ok());
  await alert.getByRole("button", { name: "重新載入頁面" }).click();
  await recovered;
  await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(alert).toHaveCount(0);
});
