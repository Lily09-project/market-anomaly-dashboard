import { DeskBoot } from "./Desk";
import { useEffect, useRef, type ReactNode } from "react";
import { useDataset, useRoute } from "../app/hooks";
import { routeToHash, type Route } from "../lib/router";
import { Icon, type IconName } from "./Icon";
import { InstallHint } from "./InstallHint";
import { PageTools } from "./PageTools";
import { PageGuide } from "./PageGuide";
import { KeyboardHelp } from "./KeyboardHelp";
import { ThemeToggle } from "./ThemeToggle";
import "./Shell.css";

const MOBILE_PRIMARY = new Set<Route["name"]>(["home", "stock", "market", "watch"]);

/** Sidebar groups on desktop; phones flatten them into the bottom tab bar. */
const NAV_GROUPS: { id: string; label: string; names: Route["name"][] }[] = [
  { id: "research", label: "研究", names: ["home", "regimes", "events", "backtest", "stress"] },
  { id: "symbol", label: "個股", names: ["stock", "watch", "holdings", "bought", "risk", "lab", "compare"] },
  { id: "market", label: "市場", names: ["heatmap", "market", "forecast"] },
  { id: "trust", label: "可信度", names: ["snapshot", "data"] },
];

/** Navigation keeps the selected symbol, so switching pages never loses context. */
function navItems(symbol: string | undefined, forecastRoute: Extract<Route, { name: "forecast" }>): { route: Extract<Route, { name: IconName }>; label: string; match: Route["name"][] }[] {
  return [
    { route: { name: "home" }, label: "總覽", match: ["home"] },
    { route: { name: "stock", symbol }, label: "個股", match: ["stock"] },
    { route: { name: "regimes", symbol }, label: "市場狀態", match: ["regimes"] },
    { route: { name: "events", symbol }, label: "異常事件", match: ["events"] },
    { route: { name: "backtest", symbol }, label: "誠實回測", match: ["backtest"] },
    { route: { name: "watch" }, label: "我的自選", match: ["watch"] },
    { route: { name: "holdings" }, label: "我的持股", match: ["holdings"] },
    { route: { name: "bought", symbol }, label: "當時買了", match: ["bought"] },
    { route: { name: "lab", symbol }, label: "策略試算", match: ["lab"] },
    { route: { name: "stress", symbol }, label: "壓力測試", match: ["stress"] },
    { route: { name: "risk", symbol }, label: "風險變化", match: ["risk"] },
    { route: { name: "heatmap" }, label: "盤面熱力圖", match: ["heatmap"] },
    { route: { name: "market" }, label: "全市場", match: ["market"] },
    { route: forecastRoute, label: "風險預測", match: ["forecast"] },
    { route: { name: "compare", symbol }, label: "標的比較", match: ["compare"] },
    { route: { name: "snapshot" }, label: "研究快照", match: ["snapshot"] },
    { route: { name: "data" }, label: "資料可信度", match: ["data"] },
  ];
}

export function Shell({ children }: { children: ReactNode }) {
  const [route] = useRoute();
  const provenance = useDataset("provenance.json");
  const simulated = provenance.status === "ready" ? provenance.data.is_simulated : null;
  const provider = provenance.status === "ready" ? provenance.data.provider : null;
  const symbol = "symbol" in route ? route.symbol : undefined;
  const items = navItems(
    route.name === "forecast" && route.market === "us" ? undefined : symbol,
    route.name === "forecast" ? route : { name: "forecast", symbol },
  );
  const secondary = items.filter((item) => !MOBILE_PRIMARY.has(item.route.name));
  // The phone "更多" menu overlays the page, so it closes like a menu: on Esc
  // (focus returns to its toggle), on a tap outside it, and after a link is chosen.
  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (refocus: boolean) => {
      const menu = more.current;
      if (!menu?.open) return;
      menu.open = false;
      if (refocus) menu.querySelector("summary")?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!more.current?.contains(event.target as Node)) close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && more.current?.open) {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  const navLink = (item: (typeof items)[number]) => (
    <a href={routeToHash(item.route)} aria-current={item.match.includes(route.name) ? "page" : undefined}>
      <Icon name={item.route.name} size={16} className="nav-icon" />
      <span>{item.label}</span>
    </a>
  );

  return (
    <>
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        跳到主要內容
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <a className="brand" href={routeToHash({ name: "home" })}>
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-text">
              <strong>市場狀態實驗室</strong>
              <span>Market Regime Lab</span>
            </span>
          </a>
          <div className="site-tools">
            {simulated !== null && (
              <a className="data-badge" href={routeToHash({ name: "data" })} data-simulated={simulated} data-testid="data-badge">
                {simulated ? "測試資料" : provider === "finmind" ? "FinMind 日資料" : "市場資料"}
              </a>
            )}
            <ThemeToggle />
          </div>
          <nav aria-label="主要頁面" className="site-nav">
            {NAV_GROUPS.map((group) => (
              <div className="nav-group" key={group.label}>
                <p className="nav-group-label" id={`nav-group-${group.id}`}>{group.label}</p>
                <ul aria-labelledby={`nav-group-${group.id}`}>
                  {items.filter((item) => group.names.includes(item.route.name)).map((item) => (
                    <li key={item.label} className={MOBILE_PRIMARY.has(item.route.name) ? undefined : "nav-desktop-only"}>{navLink(item)}</li>
                  ))}
                </ul>
              </div>
            ))}
            <ul className="nav-more-list">
              <li className="nav-more">
                <details key={route.name} ref={more}>
                  <summary data-current={secondary.some((item) => item.match.includes(route.name)) || undefined}>更多</summary>
                  <ul onClick={(event) => {
                    const link = (event.target as Element).closest("a");
                    if (!link || !more.current) return;
                    more.current.open = false;
                    if (link.href === window.location.href && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                      event.preventDefault();
                      more.current.querySelector("summary")?.focus();
                    }
                  }}>{secondary.map((item) => <li key={item.label}>{navLink(item)}</li>)}</ul>
                </details>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="footer-copy">
            <p>
              {provenance.status === "ready" && (
                <>
                  資料期間 {provenance.data.range.start} 至 {provenance.data.range.end}，共 {provenance.data.trading_days.toLocaleString("zh-TW")} 個交易日
                  {provenance.data.is_simulated ? "（測試用合成資料）" : provider === "finmind" ? "（歷史快照，非即時）" : ""}。
                </>
              )}
              本站僅供研究與教學，不構成任何投資建議；所有績效與風險數字都是歷史或模擬結果，不代表未來表現。
            </p>
            <div className="footer-links">
              <a href={routeToHash({ name: "data" })}>方法、限制與資料完整性</a>
              {" · "}
              <KeyboardHelp />
            </div>
            <DeskBoot /><InstallHint />
            <PageTools key={"tools"+routeToHash(route)} href={routeToHash(route)} />
          <PageGuide key={routeToHash(route)} />
          </div>
        </div>
      </footer>
    </>
  );
}
