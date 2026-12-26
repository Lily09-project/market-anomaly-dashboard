import { routeToHash } from "../lib/router";
import "./MineTabs.css";

const TABS = [{ name: "watch", label: "自選" }, { name: "holdings", label: "持股" }] as const;

/** The reader's own two lists, one tap apart. */
export function MineTabs({ current }: { current: (typeof TABS)[number]["name"] }) {
  return (
    <nav className="mine-tabs" aria-label="我的清單">
      {TABS.map((tab) => <a key={tab.name} href={routeToHash({ name: tab.name })} aria-current={tab.name === current ? "page" : undefined}>{tab.label}</a>)}
    </nav>
  );
}
