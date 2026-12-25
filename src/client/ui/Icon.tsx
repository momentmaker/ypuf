const PATHS = {
  home: 'M4 11.5 12 5l8 6.5M6 10v9h12v-9M10 19v-5h4v5',
  properties: 'M4 19V9l5-4 5 4v10M14 19v-7h6v7M2.5 19h19M8 12h2M8 15.5h2',
  expenses: 'M6 3.5h12v17l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 20.5zM9 8.5h6M9 12.5h6',
  earnings:
    'M4.5 20V9.500L12 4l7.500 5.500V20zM12 9v8M14.500 10.700c-.500-.700-1.400-1-2.500-1-1.400 0-2.500.600-2.500 1.700 0 2.500 5 1 5 3.400 0 1.100-1.100 1.700-2.500 1.700-1.100 0-2-.300-2.500-1',
  bills: 'M5 11a7 7 0 0 1 12-4l2 2M19 4.5V9h-4.5M19 13a7 7 0 0 1-12 4l-2-2M5 19.5V15h4.5',
  repairs:
    'M19.6 7.1 16.2 10.5 13.5 7.8l3.4-3.4a5 5 0 0 0-6.4 6.3l-6 6a1.9 1.9 0 0 0 2.8 2.8l6-6a5 5 0 0 0 6.3-6.4z',
  files: 'M3.5 6.5h6l2 2.5h9v10h-17z',
  taxes:
    'M12 4v16M8 20h8M5 7.5h14M5 7.5 2.5 14h5zM19 7.5 16.5 14h5zM2.5 14a2.5 2.5 0 0 0 5 0M16.5 14a2.5 2.5 0 0 0 5 0',
  listings: 'M6 3.5v17M3.5 20.5h5M6 6h13.5M10 6v3M16.5 6v3M8.5 9h10v6.5h-10z',
  worksheet: 'M6 3.5h12v17H6zM9 7.5h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01',
  rules: 'M4 11.5 12 5l8 6.5M6 10v9h12v-9M9 14.5l2.2 2.2 4-4.2',
  settings:
    'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  week: 'M4 6.5h16v13.5H4zM4 10.5h16M8.5 4v4M15.5 4v4',
  freeze:
    'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500',
  year: 'M19.500 14.500A8 8 0 1 1 9.500 4.500a6.500 6.500 0 0 0 10 10zM17 4v4M15 6h4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  rent: 'M7.5 14a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM11 10.5h9.5v3.5M17 10.5v2.5',
  receipt: 'M6 3.5h12v17l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 20.5zM9 8.5h6M9 12.5h6',
  document: 'M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6',
  papers: 'M8 3.5h8l3.5 3.500V17H8zM16 3.500V7h3.500M15.500 17v3.500h-11V7H8M11 10.500h5.500M11 13.500h5.500',
  photo: 'M4 5.5h16v13H4zM4 15.5l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01',
  copy: 'M9 9h10.5v10.5H9zM15 9V4.5H4.5V15H9',
  check: 'M5 12.5 10 17.5 19 7',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  forward: 'M9.5 5.5 16 12l-6.5 6.5',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  undo: 'M8.5 5 4 9.5 8.500 14M4 9.500h10a5 5 0 0 1 0 10h-4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20 20',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The street's sign that something needs the owner, small enough for a table. */
export function LitWindow() {
  return (
    <svg className="lit-window" viewBox="0 0 16 18" width={14} height={16} aria-hidden="true">
      <rect x={1} y={1} width={14} height={16} rx={1.5} fill="#ffc861" stroke="#8d5c25" strokeWidth={1.5} />
      <path d="M8 1v16M1 9h14" stroke="#8d5c25" strokeWidth={1.5} />
    </svg>
  );
}
