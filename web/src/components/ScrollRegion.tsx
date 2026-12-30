import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import "./ScrollRegion.css";

interface ScrollRegionProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/** Show paging controls only while the content extends beyond its viewport. */
export function ScrollRegion({ label, children, className }: ScrollRegionProps) {
  const region = useRef<HTMLDivElement>(null);
  const id = useId();
  const [position, setPosition] = useState<number | null>(null);

  useEffect(() => {
    const node = region.current;
    if (!node) return;
    const check = () => {
      const distance = node.scrollWidth - node.clientWidth;
      if (!node.clientWidth || distance <= 1) {
        setPosition(null);
      } else if (node.scrollLeft <= 0.5) {
        setPosition(0);
      } else if (distance - node.scrollLeft <= 0.5) {
        setPosition(100);
      } else {
        setPosition(Math.max(1, Math.min(99, Math.round(100 * node.scrollLeft / distance))));
      }
    };
    check();
    node.addEventListener("scroll", check, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    observer?.observe(node);
    for (const child of node.children) observer?.observe(child);
    const changes = new MutationObserver(records => {
      for (const record of records) {
        for (const child of record.removedNodes) if (child instanceof Element) observer?.unobserve(child);
        for (const child of record.addedNodes) if (child instanceof Element) observer?.observe(child);
      }
      check();
    });
    changes.observe(node, {childList:true});
    return () => {
      node.removeEventListener("scroll", check);
      observer?.disconnect();
      changes.disconnect();
    };
  }, []);

  function move(direction: number) {
    const node = region.current;
    if (node) node.scrollBy({ left: direction * Math.max(1, Math.floor(node.clientWidth * 0.8)), behavior: "instant" });
  }

  return (
    <>
      {position !== null && (
        <div className="table-pager" role="group" aria-label={label + "橫向捲動"}>
          <button type="button" aria-controls={id} aria-label="向左捲動" disabled={position === 0} onClick={() => move(-1)}>
            <span aria-hidden="true">←</span> 向左
          </button>
          <span className="table-track" aria-hidden="true">
            <span style={{ left: position + "%" }} />
          </span>
          <button type="button" aria-controls={id} aria-label="向右捲動" disabled={position === 100} onClick={() => move(1)}>
            向右 <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
      <div id={id} ref={region} className={className ? `table-scroll ${className}` : "table-scroll"} role="region" aria-label={label} tabIndex={0}>
        {children}
      </div>
    </>
  );
}
