/** Dark is the site's own look; light is the reader's choice, kept in this browser. */
export type Theme = "dark" | "light";

/** Shared with public/theme.js, which applies the choice before the first paint. */
export const THEME_KEY = "market:theme";
export const THEME_COLORS: Record<Theme, string> = { dark: "#0b0e11", light: "#faf8f4" };

/** The static home page (src/prerender.tsx) is drawn without a browser, in the default palette. */
export const currentTheme = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "dark");

export function applyTheme(theme: Theme): void {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
  document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.setAttribute("content", theme);
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The choice still holds until the page is closed.
  }
}
