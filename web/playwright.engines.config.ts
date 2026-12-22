import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  workers: 1,
  testMatch: ["**/transfer-recovery.spec.ts", "**/quality.spec.ts"],
  grep: /temporary data outage|layout never scrolls horizontally|unknown routes/,
  projects: [
    { name: "firefox", use: { browserName: "firefox", viewport: { width: 1440, height: 900 } } },
    { name: "webkit-mobile", use: { browserName: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
