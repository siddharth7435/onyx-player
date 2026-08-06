/** Minimal stroke icon set (no icon-font dependency). */

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

export const I = {
  Play: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" stroke="none" />
    </svg>
  ),
  Pause: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <rect x="7" y="5" width="3.4" height="14" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="1" fill="currentColor" stroke="none" />
    </svg>
  ),
  Next: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M6 5.5v13l8.5-6.5L6 5.5z" fill="currentColor" stroke="none" />
      <rect x="16" y="5" width="2.6" height="14" rx="1" fill="currentColor" stroke="none" />
    </svg>
  ),
  Prev: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M18 5.5v13L9.5 12 18 5.5z" fill="currentColor" stroke="none" />
      <rect x="5.4" y="5" width="2.6" height="14" rx="1" fill="currentColor" stroke="none" />
    </svg>
  ),
  Search: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  ),
  Close: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  Minus: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M5 12h14" />
    </svg>
  ),
  Square: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </svg>
  ),
  Copy: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <rect x="8.5" y="8.5" width="10" height="10" rx="1.5" />
      <path d="M5.5 15.5V7a1.5 1.5 0 011.5-1.5h8.5" />
    </svg>
  ),
  Sliders: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M5 4v8M5 18v2M12 4v3M12 13v7M19 4v10M19 20v.5" />
      <circle cx="5" cy="14" r="2" />
      <circle cx="12" cy="10" r="2" />
      <circle cx="19" cy="16.5" r="1.8" />
    </svg>
  ),
  Video: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <rect x="2.5" y="6" width="13" height="12" rx="2" />
      <path d="m15.5 10.2 6-3v9.6l-6-3" />
    </svg>
  ),
  Flame: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M12 3c1 3-4 5.5-4 10a4 4 0 008 0c0-2-1-3-1-3s3 1.5 3 5a6 6 0 11-12 0C6 9 11 7 12 3z" />
    </svg>
  ),
  Moon: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z" />
    </svg>
  ),
  Spark: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </svg>
  ),
  Volume: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M11 5.5L6.8 9H4a1 1 0 00-1 1v4a1 1 0 001 1h2.8L11 18.5v-13z" fill="currentColor" stroke="none" />
      <path d="M14.5 9.5a3.5 3.5 0 010 5M17 7a7 7 0 010 10" />
    </svg>
  ),
  Queue: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M4 7h16M4 12h16M4 17h9" />
      <circle cx="19" cy="17" r="1.6" />
    </svg>
  ),
  Note: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M9 18.5V6l11-2v12.5" />
      <circle cx="6.5" cy="18.5" r="2.5" />
      <circle cx="17.5" cy="16.5" r="2.5" />
    </svg>
  ),
  Translate: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M4 5h9M8.5 3v2c0 3.5-2 6.5-4.5 8M5 8.5c1.2 2.8 3.5 5 6.5 6" />
      <path d="M12.5 20l4.5-10 4.5 10M14.2 16.5h5.6" />
    </svg>
  ),
  ChevronUp: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M6 14l6-6 6 6" />
    </svg>
  ),
  Gauge: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M4 14a8 8 0 1116 0" />
      <path d="M12 14l4-4" />
      <circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  ),
  Folder: (p) => (
    <svg viewBox="0 0 24 24" {...base} {...p}>
      <path d="M3 7a2 2 0 012-2h4l2 2.5h8a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
    </svg>
  ),
  Spinner: (p) => (
    <svg viewBox="0 0 24 24" fill="none" {...p}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.4" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  ),
}
