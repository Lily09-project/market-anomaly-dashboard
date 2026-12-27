import type { ReactNode } from "react";

/**
 * A small set of line icons (24px grid, 2px round strokes) drawn inline: no icon
 * font or external request, so the CSP stays `img-src 'self'`. They take the
 * text colour (currentColor) and are always decorative: the label beside them
 * carries the meaning.
 */
const PATHS = {
  image: <><path d="M4 4.5h16v15H4Z" /><path d="m4.5 17 5-5.5 4 4 2.5-2.5 3.5 3.5" /><circle cx="15.5" cy="8.8" r="1.2" /></>,
  home: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  stock: <path d="M7 3v3m0 9v4M5 6h4v9H5ZM17 5v4m0 7v5M15 9h4v7h-4Z" />,
  regimes: (
    <>
      <path d="m12 3 9 4.5-9 4.5-9-4.5Z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </>
  ),
  events: <path d="M13 2 4 14h7l-1 8 9-12h-7Z" />,
  backtest: (
    <>
      <path d="M12 21s7.5-3.5 7.5-9.5V5.5L12 3 4.5 5.5v6C4.5 17.5 12 21 12 21Z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </>
  ),
  forecast: <path d="M3 3v18h18M7 16l5-6 4 2 5-6m-4 0h4v4" />,
  stress: <path d="M21 12h-3.5l-2.8 8L9.3 4l-2.8 8H3" />,
  risk: <path d="M3 5l5 9 4-5 4 10 5-8M3 21h18" />,
  lab: <path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9" />,
  bought: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
      <path d="M3.5 4v4.5H8M12 7.5V12l3 2" />
    </>
  ),
  heatmap: <path d="M3.5 3.5h17v17h-17ZM12.5 3.5v17M3.5 13.5h9M12.5 9.5h8M16.5 9.5v11" />,
  market: (
    <>
      <path d="M3 3v18h18" />
      <path d="M8 17v-5" />
      <path d="M12.5 17V8" />
      <path d="M17 17v-7" />
    </>
  ),
  compare: (
    <>
      <path d="m8 3-4 4 4 4" />
      <path d="M4 7h16" />
      <path d="m16 13 4 4-4 4" />
      <path d="M20 17H4" />
    </>
  ),
  watch: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8Z" />,
  holdings: <><path d="M4 7.5h15.5v12H4Z" /><path d="M4 7.5v-1a2 2 0 0 1 2-2h11v3M15 12h4.5v3.5H15a1.75 1.75 0 0 1 0-3.5Z" /></>,
  snapshot: (
    <>
      <path d="M14.5 4h-5L7.5 7H4a1.5 1.5 0 0 0-1.5 1.5v10A1.5 1.5 0 0 0 4 20h16a1.5 1.5 0 0 0 1.5-1.5v-10A1.5 1.5 0 0 0 20 7h-3.5Z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </>
  ),
  data: (
    <>
      <path d="M14 2.5H6.5A1.5 1.5 0 0 0 5 4v16a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 20V7.5Z" />
      <path d="M14 2.5v5h5" />
      <path d="m9 15 2.2 2.2L15.5 13" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20.5 20.5-4.5-4.5" />
    </>
  ),
  sun: <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export const hasIcon = (name: string): name is IconName => name in PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
