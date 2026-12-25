import { beforeEach, describe, expect, it } from "vitest";
import html from "../../index.html?raw";
import script from "../../public/theme.js?raw";
import home from "../routes/Home.tsx?raw";
import { applyTheme, currentTheme, THEME_COLORS, THEME_KEY } from "./theme";

describe("the static home page", () => {
  it("says exactly what React renders in its place", () => {
    const page = new DOMParser().parseFromString(html, "text/html");
    expect(home).toContain(`<h1 className="cover-name">${page.querySelector("h1")!.textContent}</h1>`);
    expect(home).toContain(page.querySelector(".cover-verdict")!.textContent!);
    const [before, after] = page.querySelector(".cover-copy .lede")!.textContent!.split("臺股的均線策略放到沒看過的資料裡重跑");
    expect(home).toContain(before!);
    expect(home).toContain(after!);
    for (const link of page.querySelectorAll(".cover-actions a")) expect(home).toContain(`>${link.textContent}</a>`);
  });
});

describe("the palette choice", () => {
  const boot = (hash: string) => {
    location.hash = hash;
    new Function(script)();
    return document.documentElement.dataset;
  };
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.head.innerHTML = '<meta name="color-scheme" content="dark"><meta name="theme-color" content="#0b0e11">';
  });
  it("stays dark unless light was saved", () => {
    expect(boot("#/")).toMatchObject({ boot: "home" });
    expect(currentTheme()).toBe("dark");
    localStorage.setItem(THEME_KEY, "anything");
    boot("#/");
    expect(currentTheme()).toBe("dark");
  });
  it("applies light before the first paint with the same colours the button uses", () => {
    localStorage.setItem(THEME_KEY, "light");
    boot("#/market?q=2330");
    const early = document.head.innerHTML;
    expect(document.documentElement.dataset).toMatchObject({ theme: "light", boot: "page" });
    applyTheme("dark");
    expect(currentTheme()).toBe("dark");
    expect(html).toContain(`<meta name="theme-color" content="${THEME_COLORS.dark}"`);
    applyTheme("light");
    expect(document.head.innerHTML).toBe(early);
  });
});
