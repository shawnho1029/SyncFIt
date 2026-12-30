/**
 * Crisp Monochrome Line SVG Icons (Unified with Bottom Navigation Bar)
 * Zero emojis anywhere in the app.
 */

function svg(body, size = 16) {
  return `<svg class="ui-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const ICONS = {
  dumbbell: (s = 18) => svg('<path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12"/>', s),
  wallet: (s = 18) => svg('<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M16 12.5h2"/><path d="M3 10h18"/>', s),
  cloud: (s = 16) => svg('<path d="M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.8 9.2 3.8 3.8 0 0 0 7 18z"/><path d="M12 12v5"/><path d="M9.5 14.5 12 12l2.5 2.5"/>', s),
  warmup: (s = 15) => svg('<path d="M12 3c.5 3-2.5 5-2.5 8a3.5 3.5 0 0 0 7 0c0-2-1-3.5-2-5 2.5 1 4.5 3.5 4.5 7a7 7 0 1 1-14 0c0-3.5 2.5-6.5 7-10z"/>', s),
  edit: (s = 15) => svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', s),
  close: (s = 15) => svg('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', s),
  trash: (s = 15) => svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>', s),
  clock: (s = 14) => svg('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>', s),
  hourglass: (s = 14) => svg('<path d="M6 3h12M6 21h12M7 3c0 4.5 5 6.5 5 9s-5 4.5-5 9M17 3c0 4.5-5 6.5-5 9s5 4.5 5 9"/>', s),
  check: (s = 16) => svg('<polyline points="5 12.5 10 17.5 19 7.5"/>', s),
  plus: (s = 16) => svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', s),
  minus: (s = 16) => svg('<line x1="5" y1="12" x2="19" y2="12"/>', s),
  swap: (s = 15) => svg('<polyline points="17 2 21 6 17 10"/><path d="M3 6h18"/><polyline points="7 22 3 18 7 14"/><path d="M21 18H3"/>', s),
  reset: (s = 15) => svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', s),
  grip: (s = 16) => svg('<circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none"/>', s),
  body: (s = 16) => svg('<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>', s),
  copy: (s = 15) => svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', s),
  more: (s = 16) => svg('<circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none"/>', s),
  chevronLeft: (s = 18) => svg('<polyline points="15 18 9 12 15 6"/>', s),
  chevronRight: (s = 18) => svg('<polyline points="9 18 15 12 9 6"/>', s),
  chevronDown: (s = 16) => svg('<polyline points="6 9 12 15 18 9"/>', s),
  chevronUp: (s = 16) => svg('<polyline points="18 15 12 9 6 15"/>', s),
  save: (s = 15) => svg('<path d="M5 4h11l3 3v13H5z"/><path d="M9 4v5h6V4"/><path d="M9 20v-6h6v6"/>', s),
  download: (s = 15) => svg('<path d="M12 4v11"/><polyline points="7 11 12 16 17 11"/><path d="M4 20h16"/>', s),
  upload: (s = 15) => svg('<path d="M12 16V5"/><polyline points="7 9 12 4 17 9"/><path d="M4 20h16"/>', s),
  play: (s = 26) => `<svg class="ui-icon" viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>`,
  pause: (s = 26) => `<svg class="ui-icon" viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>`,
  stop: (s = 24) => `<svg class="ui-icon" viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5"/></svg>`,
  bell: (s = 15) => svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>', s),
  volume: (s = 15) => svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>', s),
};
