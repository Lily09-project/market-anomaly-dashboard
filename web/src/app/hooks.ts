import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { Loader } from "../lib/data";
import { parseRoute, routeToHash, type Route } from "../lib/router";
import type { DataFiles } from "../lib/types";

export const LoaderContext = createContext<Loader | null>(null);

export type DatasetState<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; error: Error };

export function useDataset<K extends keyof DataFiles>(name: K): DatasetState<DataFiles[K]>;
export function useDataset<K extends keyof DataFiles>(name: K | null): DatasetState<DataFiles[K]>;
/** Load and verify one data file; pass null to defer loading. */
export function useDataset<K extends keyof DataFiles>(name: K | null): DatasetState<DataFiles[K]> {
  const loader = useContext(LoaderContext);
  const [retry, bump] = useState(0);
  // Remember which file the state belongs to, so switching files (for example
  // one stock's file → another's) never hands back the previous file's data.
  // A file another page already loaded is there on the first render, so moving between pages shows no spinner.
  const [state, setState] = useState<{ name: K | null; value: DatasetState<DataFiles[K]> }>(() => {
    const data = name === null ? undefined : loader?.peek?.(name);
    return { name, value: data === undefined ? { status: "loading" } : { status: "ready", data } };
  });
  useEffect(() => {
    if (!loader || name === null) return;
    let alive = true;
    loader.load(name).then(
      (data) => alive && setState((old) => (old.name === name && old.value.status === "ready" && old.value.data === data ? old : { name, value: { status: "ready", data } })),
      (error: unknown) => alive && setState({ name, value: { status: "error", error: error instanceof Error ? error : new Error(String(error)) } }),
    );
    return () => {
      alive = false;
    };
  }, [loader, name, retry]);
  useEffect(() => {
    if (state.value.status !== "error" || state.name !== name) return;
    const refresh = () => bump(n => n + 1);
    window.addEventListener("retry-datasets", refresh);
    return () => window.removeEventListener("retry-datasets", refresh);
  }, [state, name]);
  return state.name === name ? state.value : { status: "loading" };
}

const subscribeHash = (callback: () => void) => {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
};

export function useRoute(): [Route, (route: Route, options?: { replace?: boolean }) => void] {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const navigate = useCallback((route: Route, options?: { replace?: boolean }) => {
    const next = routeToHash(route);
    if (options?.replace) {
      window.history.replaceState(null, "", next);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else {
      window.location.hash = next;
    }
  }, []);
  return [parseRoute(hash), navigate];
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title}｜Market Regime Lab` : "Market Regime Lab — 市場狀態實驗室";
  }, [title]);
}
