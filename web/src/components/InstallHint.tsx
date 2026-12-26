import { useEffect, useState } from "react";
import "./InstallHint.css";

/** Chrome's offer to add the site to the home screen; not in the DOM typings. */
interface InstallEvent extends Event { prompt: () => Promise<unknown> }

/** How to keep the site on a phone's home screen. Hidden on computers (CSS) and once it was opened from there. */
export function InstallHint() {
  const [offer, setOffer] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(() => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches ?? false));
  useEffect(() => {
    const keep = (event: Event) => { event.preventDefault(); setOffer(event as InstallEvent); };
    const done = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", keep);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("beforeinstallprompt", keep); window.removeEventListener("appinstalled", done); };
  }, []);
  if (installed) return null;
  return (
    <details className="install-hint">
      <summary>加到手機主畫面</summary>
      <p>之後點圖示就能打開，不用再找網址。</p>
      {offer ? (
        // The browser asks once per offer, so the button goes away after it was used.
        <button type="button" className="btn" onClick={() => { void offer.prompt(); setOffer(null); }}>加到主畫面</button>
      ) : (
        <ul>
          <li><strong>iPhone</strong>：用 Safari 打開，點「分享」，再點「加入主畫面」。</li>
          <li><strong>Android</strong>：用 Chrome 打開，點右上角選單，再點「加到主畫面」。</li>
        </ul>
      )}
    </details>
  );
}
