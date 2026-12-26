import { useCallback, useMemo, useSyncExternalStore } from "react";

const MAX_LENGTH = 4096;
const listeners = new Set<() => void>();
/** Lists the browser refused to store; they last until the page is closed. */
const session = new Map<string, string>();

function readRaw(key: string): string {
  const held = session.get(key);
  if (held !== undefined) return held;
  try {
    const raw = localStorage.getItem(key) ?? "";
    return raw.length <= MAX_LENGTH ? raw : "";
  } catch {
    return "";
  }
}

function parse(raw: string): string[] {
  try {
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? [...new Set(data.filter((id): id is string => typeof id === "string"))] : [];
  } catch {
    return [];
  }
}

const notify = () => listeners.forEach((listener) => listener());

function write(key: string, ids: readonly string[]): void {
  const raw = JSON.stringify(ids);
  try {
    localStorage.setItem(key, raw);
    session.delete(key);
  } catch {
    session.set(key, raw);
  }
  notify();
}

/**
 * A short list of ids kept in this browser. Every part of the page that shows the
 * same list, and every other tab, follows a change; nothing is sent anywhere.
 */
export function useStoredList(key: string) {
  const subscribe = useCallback((listener: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      session.delete(key);
      listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }, [key]);
  const raw = useSyncExternalStore(subscribe, () => readRaw(key), () => "");
  const ids = useMemo(() => parse(raw), [raw]);
  const change = useCallback((next: readonly string[]) => write(key, next), [key]);
  return { ids, change, temporary: session.has(key) };
}
