import { useState } from "react";
import "./PageGuide.css";

function sections() {
  return Array.from(document.querySelectorAll<HTMLElement>("#main h2"))
    .filter((node) => node.getClientRects().length && !node.closest('[hidden], [aria-hidden="true"], [inert]'))
    .map((node) => ({ node, label: node.innerText.trim() }))
    .filter(({ label }) => label.length > 0);
}

export function PageGuide() {
  const [entries, setEntries] = useState<ReturnType<typeof sections> | null>(null);

  function jump(heading: HTMLElement) {
    if (!heading.isConnected || !heading.getClientRects().length) {
      setEntries(sections());
      return;
    }
    setEntries(null);
    if (!heading.hasAttribute("tabindex")) {
      heading.tabIndex = -1;
      heading.addEventListener("blur", () => heading.removeAttribute("tabindex"), { once: true });
    }
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "center", behavior: "instant" });
  }

  return (
    <nav className="page-guide" aria-label="頁內導覽">
      <div className="guide-actions">
        <button type="button" aria-expanded={entries !== null}
          onClick={() => setEntries(entries ? null : sections())}>
          本頁章節 <span aria-hidden="true">{entries ? "−" : "＋"}</span>
        </button>
        <button type="button" onClick={() => {
          setEntries(null);
          document.getElementById("main")?.focus({ preventScroll: true });
          window.scrollTo({ top: 0, behavior: "instant" });
        }}>
          回到頁首 <span aria-hidden="true">↑</span>
        </button>
      </div>
      {entries && (entries.length ? (
        <ol>
          {entries.map(({ node, label }, index) => (
            <li key={index}><button type="button" onClick={() => jump(node)}>{label}</button></li>
          ))}
        </ol>
      ) : <p role="status">本頁沒有可跳轉的章節。</p>)}
    </nav>
  );
}
