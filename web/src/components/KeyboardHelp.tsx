import { useEffect, useRef } from "react";
import "./KeyboardHelp.css";

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["/"], label: "跳到標的搜尋（市場狀態、異常事件、誠實回測、壓力測試、總覽）" },
  { keys: ["↑", "↓"], label: "在搜尋結果中移動" },
  { keys: ["Enter"], label: "選定標的" },
  { keys: ["Esc"], label: "關閉搜尋清單或這個視窗" },
  { keys: ["Tab"], label: "移到下一個可操作的項目" },
  { keys: ["?"], label: "開啟這份說明" },
];

/**
 * Keyboard shortcut reference: "?" anywhere (outside a text field) opens it,
 * and the footer button does the same for pointer users. A native modal
 * dialog traps focus and closes on Esc by itself.
 */
export function KeyboardHelp() {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = () => {
    const element = dialog.current;
    if (element && !element.open && typeof element.showModal === "function") element.showModal();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey || isEditable(event.target)) return;
      event.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button type="button" className="link-button" onClick={open} aria-haspopup="dialog">
        鍵盤快捷鍵
      </button>
      <dialog
        ref={dialog}
        className="keyboard-help"
        aria-labelledby="keyboard-help-title"
        // A click on the backdrop (the dialog element itself) closes it.
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
      >
        <div className="keyboard-help-body">
          <h2 id="keyboard-help-title">鍵盤快捷鍵</h2>
          <dl>
            {SHORTCUTS.map((item) => (
              <div key={item.label}>
                <dt>
                  {item.keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </dt>
                <dd>{item.label}</dd>
              </div>
            ))}
          </dl>
          <form method="dialog">
            <button className="btn" type="submit" autoFocus>
              關閉
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
