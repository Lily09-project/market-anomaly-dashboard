import { useEffect, useState } from "react";
import { applyTheme, currentTheme, saveTheme, THEME_KEY, type Theme } from "../lib/theme";
import { Icon } from "./Icon";

/** One button that names the palette it switches to; other open tabs follow. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  useEffect(() => {
    const follow = (event: StorageEvent) => {
      if (event.key !== THEME_KEY && event.key !== null) return;
      const next: Theme = event.newValue === "light" ? "light" : "dark";
      applyTheme(next);
      setTheme(next);
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);
  const other: Theme = theme === "light" ? "dark" : "light";
  const label = other === "light" ? "切換成淺色" : "切換成深色";
  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} onClick={() => {
      applyTheme(other);
      saveTheme(other);
      setTheme(other);
    }}>
      <Icon name={other === "light" ? "sun" : "moon"} size={18} />
    </button>
  );
}
