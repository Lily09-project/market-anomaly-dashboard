import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ShareCard } from "../lib/shareImage";
import { Icon } from "./Icon";
import "./SaveImage.css";

const SITE = { name: "市場狀態實驗室 Market Regime Lab", accent: "--accent" };

type State = "idle" | "working" | "shared" | "saved" | "cancelled" | "failed";
const MESSAGE: Record<State, string> = { idle: "", working: "正在畫圖…", shared: "", saved: "圖片已存到下載項目。", cancelled: "", failed: "這個瀏覽器無法產生圖片，可以改用螢幕截圖。" };

/** Turns the page's answer into a picture. `chart` is drawn again off screen at phone width, only while the picture is made. */
export function SaveImage({ card, chart, disabled = false }: { card: ShareCard; chart?: ReactNode; disabled?: boolean }) {
  const [state, setState] = useState<State>("idle");
  const stage = useRef<HTMLDivElement>(null);
  const latest = useRef(card);
  useEffect(() => { latest.current = card; });

  useEffect(() => {
    if (state !== "working") return;
    let current = true;
    const draw = async (): Promise<State> => {
      const { deliver, drawCard } = await import("../lib/shareImage");
      // Two frames: one to measure the chart, one to draw it at that width.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const blob = await drawCard(latest.current, { ...SITE, address: `${location.host}${location.pathname}`.replace(/\/$/, "") }, stage.current);
      return !current ? "cancelled" : deliver(blob, `${latest.current.file}.png`);
    };
    draw().then((result) => { if (current) setState(result); }, () => { if (current) setState("failed"); });
    return () => { current = false; };
  }, [state]);

  return (
    <div className="save-image">
      <button type="button" className="btn" disabled={disabled || state === "working"} onClick={() => setState("working")}>
        <Icon name="image" size={18} />存成圖片
      </button>
      <span role="status" className="small muted">{MESSAGE[state]}</span>
      {state === "working" && chart && <div ref={stage} className="save-image-stage" aria-hidden="true" inert>{chart}</div>}
    </div>
  );
}
