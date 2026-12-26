import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/**
 * Put theme.js last in <head>. A blocking script holds back every file listed after it, which cost slow phones one
 * extra round trip before the stylesheet and the app; from here it still runs before the body exists, so nothing flashes.
 */
const themeScriptLast: Plugin = {
  name: "theme-script-last",
  transformIndexHtml: {
    order: "post",
    handler(html) {
      const tag = html.match(/<script src="[^"]*theme\.js"><\/script>/)?.[0];
      if (!tag) throw new Error("index.html no longer loads theme.js");
      return html.replace(tag, "").replace("</head>", `  ${tag}\n  </head>`);
    },
  },
};

// Relative base so the same build works under any GitHub Pages sub-path.
export default defineConfig({
  base: "./",
  plugins: [react(), themeScriptLast],
  build: {
    target: "es2022",
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  worker: {
    format: "es",
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test-setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts"],
      exclude: ["src/lib/**/*.test.ts", "src/lib/types.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 85, statements: 85, functions: 85, branches: 75 },
    },
  },
});
