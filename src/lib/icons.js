// One outline icon set, 24px grid, 1.6 stroke, currentColor.
const P = {
  tabs: '<path d="M4 6h16M7 12h13M10 18h10"/>',
  cookie:
    '<path d="M20.4 13.2A8.5 8.5 0 1 1 10.8 3.6c.5 2.8 2.8 4.8 5.6 4.4.5 1.1.8 2.3.8 3.5 1.1 0 2.2.6 3.2 1.7z"/><circle cx="9" cy="10" r=".9" fill="currentColor" stroke="none"/><circle cx="13" cy="15" r=".9" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r=".9" fill="currentColor" stroke="none"/>',
  copy:
    '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5z"/>',
  sliders:
    '<path d="M4 7h7M15 7h5M4 17h3M11 17h9"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  external:
    '<path d="M14 4h6v6M20 4l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  pencil: '<path d="M4 20l4-1L18.5 8.5a2.1 2.1 0 0 0-3-3L5 16l-1 4z"/>',
  download: '<path d="M12 4v10m0 0l4-4m-4 4l-4-4M5 19h14"/>',
  upload: '<path d="M12 16V6m0 0L8 10m4-4l4 4M5 19h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  pin: '<path d="M9 3h6l-.8 5.2L18 12H6l3.8-3.8z"/><path d="M12 12v8"/>',
  volume: '<path d="M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
  tree: '<path d="M5 4v15h8"/><path d="M9 9h7M9 14h5"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  sort: '<path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3"/>',
  arrow: '<path d="M4 12h15m0 0l-5-5m5 5l-5 5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  kebab: '<circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.5"/>',
  select: '<path d="M4 4h4M4 4v4M20 20h-4M20 20v-4"/>',
  erase:
    '<path d="M4 16.5L12.5 8a2.1 2.1 0 0 1 3 0l3.5 3.5a2.1 2.1 0 0 1 0 3L14.5 20H8z"/><path d="M9 20h11"/>',
};

export function icon(name, size = 16, extra = '') {
  const path = P[name] || P.info;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${path}</svg>`;
}

export function mark(size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M2.6 4.4v12.2" stroke="var(--guide)" stroke-width="1.1" stroke-linecap="round"/>
    <rect x="2.6" y="3.6" width="15.4" height="2.1" rx="1.05" fill="currentColor"/>
    <rect x="6.4" y="8.9" width="11.6" height="2.1" rx="1.05" fill="currentColor" opacity=".55"/>
    <rect x="10.2" y="14.2" width="7.8" height="2.1" rx="1.05" fill="var(--accent)"/>
  </svg>`;
}
