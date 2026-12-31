import { useState } from "react";
export function useShelf<T>(name: string, parse: (value: unknown) => T, initial: T) {
  const key = "market:lab-" + name;
  const [value, set] = useState<T>(() => {
    try {
      return parse(JSON.parse(localStorage.getItem(key) || "null"));
    } catch {
      return initial;
    }
  });
  const [message, notice] = useState("");
  function save(next: T) {
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      notice("已儲存於本機");
    } catch {
      notice("此瀏覽器無法儲存，本次離開後會失效");
    }
  }
  return [value, save, message] as const;
}
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x) => typeof x === "string" && x.length < 2000).slice(0, 40) : [];
}
