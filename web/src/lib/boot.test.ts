import { beforeEach, describe, expect, it } from "vitest";
import html from "../../index.html?raw";
import script from "../../public/theme.js?raw";
import { applyTheme, currentTheme, THEME_COLORS, THEME_KEY } from "./theme";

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
  it("asks for the home page's figures early, on the home page only", () => {
    const early = () => [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')].map((link) => link.getAttribute("href"));
    boot("#/market");
    expect(early()).toEqual([]);
    boot("#/");
    expect(early()).toEqual(["./data/manifest.json", "./data/summary.json", "./data/provenance.json"]);
  });
  it("notes a reader's own watchlist, so the usual symbols are not shown first", () => {
    boot("#/");
    expect("ownList" in document.documentElement.dataset).toBe(false);
    localStorage.setItem("market:watch", "not a list");
    boot("#/");
    expect("ownList" in document.documentElement.dataset).toBe(false);
    localStorage.setItem("market:watch", '["2330"]');
    boot("#/");
    expect("ownList" in document.documentElement.dataset).toBe(true);
    delete document.documentElement.dataset.ownList;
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
