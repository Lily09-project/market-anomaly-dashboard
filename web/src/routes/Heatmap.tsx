import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { Answer, PageHead } from "../components/PageHead";
import { SaveImage } from "../components/SaveImage";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { formatNumber, formatPercent, formatSignedPercent } from "../lib/format";
import { HEAT_COUNT, HEAT_COUNT_PHONE, heatLayout, heatLevel, heatStocks, tileText, type HeatStock, type Tile, type TileText } from "../lib/heatmap";
import { turnoverText } from "../lib/home";
import { routeToHash, type MarketKind, type Route } from "../lib/router";
import type { Summary, TwseMarket } from "../lib/types";
import "./Heatmap.css";

type HeatmapRoute = Extract<Route, { name: "heatmap" }>;

const KINDS: { value: MarketKind | undefined; label: string; all: string }[] = [
  { value: undefined, label: "全部", all: "全市場" },
  { value: "stock", label: "股票", all: "全部股票" },
  { value: "etf", label: "ETF", all: "全部 ETF" },
];
const LEVELS = [
  { level: 3, label: "漲 5% 以上" }, { level: 2, label: "漲 2–5%" }, { level: 1, label: "漲不到 2%" }, { level: 0, label: "平盤" },
  { level: -1, label: "跌不到 2%" }, { level: -2, label: "跌 2–5%" }, { level: -3, label: "跌 5% 以上" },
];
/** Below this width the map holds fewer, larger tiles. */
const PHONE_WIDTH = 600;
const PICTURE = { width: 440, height: 560 };

/** The visible text is part of the link's name as it stands; what the tile has no room for is there for screen readers only. */
function TileLabel({ stock, text, unit }: { stock: HeatStock; text: TileText | null; unit: number }) {
  const change = stock.change === null ? "沒有公布漲跌" : formatSignedPercent(stock.change, 1);
  return (
    <>
      {text?.name !== stock.symbol && <span className="visually-hidden">{stock.symbol} </span>}
      {text && <span style={{ fontSize: text.size }}>{text.name}</span>}
      {text?.name !== stock.name && <span className="visually-hidden"> {stock.name}</span>}
      {text?.change ? <small style={{ fontSize: Math.max(12 * unit, text.size * 0.62) }}>{change}</small> : <span className="visually-hidden"> {change}</span>}
      <span className="visually-hidden">，成交 {turnoverText(stock.value)}</span>
    </>
  );
}

/** The map again as an SVG, for the saved picture. */
function HeatPicture({ stocks, tiles }: { stocks: readonly HeatStock[]; tiles: readonly Tile[] }) {
  return (
    <svg data-share className="heat-picture" viewBox={`0 0 ${PICTURE.width} ${PICTURE.height}`} width={PICTURE.width} height={PICTURE.height}>
      {stocks.map((stock, i) => {
        const tile = tiles[i]!, text = tileText(stock, tile), middle = tile.x + tile.w / 2;
        const small = text ? Math.max(12, text.size * 0.62) : 0;
        return (
          <g key={stock.symbol}>
            <rect x={tile.x + 1} y={tile.y + 1} width={Math.max(tile.w - 2, 0)} height={Math.max(tile.h - 2, 0)} data-level={heatLevel(stock.change) ?? "none"} />
            {text && <text x={middle} y={tile.y + tile.h / 2 + (text.change ? 0 : text.size * 0.35)} textAnchor="middle" style={{ fontSize: text.size }}>{text.name}</text>}
            {text?.change && <text x={middle} y={tile.y + tile.h / 2 + small * 1.25} textAnchor="middle" style={{ fontSize: small }}>{formatSignedPercent(stock.change, 1)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

function HeatmapView({ market, summary, route }: { market: TwseMarket; summary: Summary; route: HeatmapRoute }) {
  const [, navigate] = useRoute();
  const frame = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number; unit: number } | null>(null);
  const [query, setQuery] = useState("");
  const [near, setNear] = useState<string | null>(null);
  const tracked = useMemo(() => new Set(summary.symbols.filter((s) => !s.is_control).map((s) => s.symbol)), [summary]);
  const listed = useMemo(() => heatStocks(market.rows, route.kind, HEAT_COUNT), [market, route.kind]);

  // Measured before the first paint, so the tiles are drawn once and in place.
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
      setBox((old) => (old && old.width === width && old.height === height && old.unit === unit ? old : { width, height, unit }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const phone = box !== null && box.width < PHONE_WIDTH;
  const { stocks, total, share, tiles } = useMemo(() => box ? heatLayout(market.rows, route.kind, phone ? HEAT_COUNT_PHONE : HEAT_COUNT, box.width, box.height) : { ...listed, tiles: [] }, [box, market, route.kind, phone, listed]);
  const picture = useMemo(() => heatLayout(market.rows, route.kind, HEAT_COUNT_PHONE, PICTURE.width, PICTURE.height), [market, route.kind]);
  if (market.status === "unavailable" || market.trade_date === null) {
    return <p className="notice" data-testid="market-unavailable">這次更新沒有取得證交所全市場資料，下次排程會再試。</p>;
  }
  const levels = stocks.map((s) => heatLevel(s.change));
  const up = levels.filter((l) => l !== null && l > 0).length, down = levels.filter((l) => l !== null && l < 0).length;
  const { all } = KINDS.find((k) => k.value === route.kind)!;
  const [first] = stocks;
  const title = `成交最多的 ${stocks.length} 檔，${up} 檔上漲、${down} 檔下跌`;
  const linkTo = (s: HeatStock) => routeToHash(tracked.has(s.symbol) ? { name: "stock", symbol: s.symbol } : { name: "market", q: s.symbol });
  const search = query.trim().toLowerCase();
  const found = search ? stocks.find(s => s.symbol.toLowerCase() === search)
    ?? stocks.find(s => (s.symbol + " " + s.name).toLowerCase().includes(search)) : undefined;
  const shown = stocks.find((s) => s.symbol === near) ?? found;

  return (
    <div className="stack">
      {first ? (
        <Answer title={title} testId="heat-headline">{market.trade_date} 收盤。這些標的占{all}成交金額的 {formatPercent(share, 0)}，{first.name}一檔就占 {formatPercent(first.value / total, 1)}。</Answer>
      ) : <Answer title="這一天沒有成交資料" />}
      {market.status === "sample" && <p className="notice" data-testid="market-sample">預覽用合成數值，正式網站會換成證交所 OpenAPI 的全部上市證券。</p>}
      <section className="heat" aria-labelledby="heat-title">
        <div className="heat-head">
          <h2 id="heat-title">方塊越大，成交越多</h2>
          <fieldset className="segmented">
            <legend className="visually-hidden">類型</legend>
            {KINDS.map((k) => (
              <label key={k.label}>
                <input type="radio" name="heat-kind" checked={route.kind === k.value} onChange={() => navigate({ name: "heatmap", kind: k.value }, { replace: true })} />
                <span>{k.label}</span>
              </label>
            ))}
          </fieldset>
        </div>
        <div className="row">
          <label className="field">定位圖中標的<input type="search" className="input" placeholder="代號或名稱" value={query} onChange={e => setQuery(e.target.value)} /></label>
          {search && (found ? <button type="button" className="btn" onClick={() => frame.current?.querySelector<HTMLElement>("[data-located]")?.focus()}>定位 {found.symbol} {found.name}</button>
            : <p role="status">目前圖中找不到此標的。</p>)}
        </div>
        <p className="heat-readout" aria-hidden="true">
          {shown ? <><strong>{shown.symbol} {shown.name}</strong> 收盤 {formatNumber(shown.close, 2)}，{formatSignedPercent(shown.change, 2)}，成交 {turnoverText(shown.value)}</> : "點方塊看那一檔的資料"}
        </p>
        <div ref={frame} className="heat-frame" data-testid="heatmap">
          <ul aria-label={`成交最多的 ${stocks.length} 檔`}>
            {box && stocks.map((stock, i) => {
              const tile = tiles[i]!, text = tileText(stock, tile, box.unit);
              return (
                <li key={stock.symbol} style={{ left: `${(tile.x / box.width) * 100}%`, top: `${(tile.y / box.height) * 100}%`, width: `${(tile.w / box.width) * 100}%`, height: `${(tile.h / box.height) * 100}%` }}>
                  <a href={linkTo(stock)} data-located={stock === found || undefined} data-level={levels[i] ?? "none"}
                    onPointerEnter={() => setNear(stock.symbol)} onPointerLeave={() => setNear(null)} onFocus={() => setNear(stock.symbol)} onBlur={() => setNear(null)}>
                    <TileLabel stock={stock} text={text} unit={box.unit} />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
        <ul className="heat-legend" aria-label="顏色說明">{LEVELS.map(({ level, label }) => <li key={level}><i data-level={level} aria-hidden="true" />{label}</li>)}</ul>
        {first && (
          <SaveImage chart={<HeatPicture {...picture} />} card={{
            file: `heatmap-${market.trade_date}`,
            kicker: `盤面熱力圖 · ${market.trade_date} 收盤`,
            title,
            figures: [
              { label: `占${all}成交金額`, value: formatPercent(share, 0) },
              { label: `成交最多：${first.name}`, value: turnoverText(first.value) },
            ],
            chartTitle: `方塊越大成交越多，紅漲綠跌${stocks.length > picture.stocks.length ? `（圖中是最大的 ${picture.stocks.length} 檔）` : ""}`,
            note: "證交所盤後資料，不是即時報價，不構成投資建議。",
          }} />
        )}
        <details className="data-table">
          <summary>以表格檢視成交最多的 {listed.stocks.length} 檔</summary>
          <ScrollRegion label="成交最多的標的">
            <table data-testid="heat-table">
              <thead><tr><th scope="col">代號</th><th scope="col">名稱</th><th scope="col" className="num">收盤</th><th scope="col" className="num">漲跌幅</th><th scope="col" className="num">成交金額</th></tr></thead>
              <tbody>{listed.stocks.map((s) => (
                <tr key={s.symbol}><th scope="row" className="mono">{s.symbol}</th><td><a href={linkTo(s)}>{s.name}</a></td><td className="num">{formatNumber(s.close, 2)}</td><td className="num">{formatSignedPercent(s.change, 2)}</td><td className="num">{turnoverText(s.value)}</td></tr>
              ))}</tbody>
            </table>
          </ScrollRegion>
        </details>
      </section>
      <p className="muted small">資料來自<a href="https://openapi.twse.com.tw/">證交所 OpenAPI</a>，只有上市股票與 ETF，不含上櫃。想看全部標的，到<a href={routeToHash({ name: "market", kind: route.kind, sort: "value_twd", desc: true })}>全市場報價</a>。</p>
    </div>
  );
}

export default function Heatmap({ route }: { route: HeatmapRoute }) {
  useDocumentTitle("盤面熱力圖");
  const market = useDataset("twse_market.json");
  const summary = useDataset("summary.json");
  return (
    <div className="page heatmap-page">
      <PageHead title="盤面熱力圖">一張圖看完最近一天的盤面：錢流到哪裡，漲的多還是跌的多。</PageHead>
      <Gate<[TwseMarket, Summary]> states={[market, summary]}>{(m, s) => <HeatmapView market={m} summary={s} route={route} />}</Gate>
    </div>
  );
}
