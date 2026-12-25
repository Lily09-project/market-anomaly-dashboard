import type { ReactNode } from "react";

/**
 * A page's opening block. It holds only static copy, so the page name paints
 * before any data file arrives; data-driven text belongs in <Answer>.
 */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {children && <p className="lede">{children}</p>}
    </header>
  );
}

/** The page's conclusion as its largest line, computed from the data shown below it. */
export function Answer({ title, testId, children }: { title: string; testId?: string; children?: ReactNode }) {
  return (
    <section className="answer" aria-label="結論" data-testid="page-answer">
      <h2 data-testid={testId}>
        {/* Break a long sentence only after a comma, never inside a word. */}
        {title.split(/(?<=，)/).map((part) => <span key={part}>{part}</span>)}
      </h2>
      {children && <p className="lede">{children}</p>}
    </section>
  );
}
