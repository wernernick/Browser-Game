// Colonia Aurelia – Bedien-Icons als Inline-SVG (24×24). Keine Imports.
//   icon(name)        SVG-Markup
//   mountIcons(root)  füllt alle [data-icon]
//   GLYPHS            reine Pfade; render.js zeichnet sie auch als Zeichen auf die Karte

/** Zeichen für Mängel, Bedürfnisse und Ereignisse: je eine eigene Form. */
export const GLYPHS = Object.freeze({
  // Mängel der Betriebe
  road: 'M8 3 5 21M16 3l3 18M12 4v3M12 11v3M12 18v3',
  residents: 'M4 12 12 5l8 7M6 11v9h12v-9M12 20v-5',
  workers: 'M5 20 14 11M10 6l3-2 7 7-3 3Z',
  input: 'M4 18l4-8 5-3 4 5 3 6Z',
  full: 'M4 8l8-4 8 4v9l-8 4-8-4ZM4 8l8 4 8-4M12 12v9',
  event: 'M12 3 21 20H3ZM12 10v4M12 17v.3',
  // Bedürfnisse der Häuser
  water: 'M12 3q7 8 7 12a7 7 0 0 1-14 0q0-4 7-12Z',
  food: 'M12 21V6M12 11 7 7M12 11l5-4M12 16l-5-4M12 16l5-4M12 6V3',
  faith: 'M3 9l9-5 9 5ZM6 10v8M12 10v8M18 10v8M4 20h16',
  goods: 'M9 4h6M10 4v3q-5 3-4 8t6 5q5 0 6-5t-4-8V4',
  beauty: 'M12 12V7a3 3 0 1 1 3 3ZM12 12h5a3 3 0 1 1-3 3ZM12 12v5a3 3 0 1 1-3-3ZM12 12H7a3 3 0 1 1 3-3Z',
  bath: 'M3 13h18q-1 7-6 7H9q-5 0-6-7ZM8 9q-2-2 0-5M12 9q-2-2 0-5M16 9q-2-2 0-5',
  culture: 'M5 4q7 3 14 0v8q-1 8-7 9-6-1-7-9ZM8.5 9.5h2M13.5 9.5h2M9 14q3 3 6 0',
  oil: 'M12 3q4 5 4 8a4 4 0 0 1-8 0q0-3 4-8ZM4 17q0 4 4 4h8q4 0 4-4Z',
  wine: 'M7 4h10v4q0 5-5 5t-5-5ZM12 13v7M8 20h8',
  doctor: 'M12 3v18M8 6q8 0 8 3.5T8 13t8 3.5',
  running: 'M2 5h20M2 9h20M5 9v11M19 9v11M9 20v-4a3 3 0 0 1 6 0v4',
  school: 'M4 4h11v16H4ZM7.5 8.5h4M7.5 12.5h4M20 4v11l-1 4-1-4V4Z',
  library: 'M7 4h12v12M7 4a2.5 2.5 0 0 0-2.5 2.5V17A3 3 0 0 0 7.5 20H18a2.5 2.5 0 0 0 2.5-3H10M10 8.500h6M10 12.500h6',
  // Waren
  olives: 'M9 11a4 4.5 0 1 0 .1 0M16 8a3 3.5 0 1 0 .1 0M9 11Q10 5 17 3',
  grapes: 'M8 8a2.5 2.5 0 1 0 .1 0M15 8a2.5 2.5 0 1 0 .1 0M11.5 14a2.5 2.5 0 1 0 .1 0M11.5 8V3q4-1 6 1',
  // Gefahren, Überfälle, Rang
  sick: 'M12 3.500a8.5 8.5 0 1 0 .1 0M8.5 10v.3M15.5 10v.3M8.5 16.500q3.5-3.5 7 0',
  cracked: 'M4 20V9l8-5 8 5v11ZM12 4l-2 5 4 3-3 4 1.5 4',
  dry: 'M12 3q7 8 7 12a7 7 0 0 1-14 0q0-4 7-12ZM3 4l18 17',
  theft: 'M9 3h6l-1.5 4q5 3 5.5 8 0 6-5 6h-4q-5 0-5-6 .5-5 5.5-8ZM9.5 13h5M9.5 16.500h5',
  raid: 'M4 4l11 11M20 4 9 15M13.5 18.500l5-5M10.5 18.500l-5-5M17 17l3 3M7 17l-3 3',
  rank: 'M4 19h16M4.5 15.5 3 7l5 4 4-7 4 7 5-4-1.5 8.500Z',
  stage: 'M7 21h10M9 21V9h6v12M7 9h10M12 9V6M10 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  // Ereignisse
  fire: 'M12 21q-7 0-7-6 0-4 4-7 0 3 2 4 0-6 4-9 0 5 3 7 1 2 1 5 0 6-7 6Z',
  drought: 'M12 8a4 4 0 1 0 .1 0ZM12 2v2M4 12H2M22 12h-2M6 6 5 5M18 6l1-1M3 21l5-2 4 2 4-2 5 2',
  fever: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0ZM12 9v8M17 6h3M17 10h3',
  storm: 'M7 13a4 4 0 0 1 0-8 5 5 0 0 1 9-1 4.5 4.5 0 0 1 1 9M12 11l-3 5h4l-2 5M6 17l-1 3M18 17l-1 3',
  harvest: 'M4 12h16l-2 8H6ZM12 12V3M12 8 9 5M12 8l3-3M7 12 5 6M17 12l2-6',
  festival: 'M3 5q9 5 18 0M6 6.5 8 12l2.5-4.5M13.5 7.5 16 12l2-5.5M12 14v7M8 17l4-3 4 3',
  merchants: 'M3 15h18l-3 5H6ZM12 15V3M12 4q7 3 6 8h-6M12 6q-5 2-5 6h5',
  gift: 'M4 10h16v4H4ZM6 14v7h12v-7M12 10v11M12 10Q6 9 8 5t4 5M12 10q6-1 4-5t-4 5',
});

const PATHS = Object.freeze({
  money: '<circle cx="12" cy="12" r="9"/><path d="M9 8h6M9 16h6M12 8v8"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5"/>',
  calendar: '<path d="M4 6h16v14H4ZM4 10h16M8 3v5M16 3v5"/>',
  goals: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M8 5l11 7-11 7Z"/>',
  fast: '<path d="M3 6l8 6-8 6ZM13 6l8 6-8 6Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  games: '<path d="M7 7h10a5 5 0 0 1 5 5v2.5a2.5 2.5 0 0 1-4.6 1.4L16 14H8l-1.4 1.9A2.5 2.5 0 0 1 2 14.5V12a5 5 0 0 1 5-5zM7 9v3M5.5 10.5h3M16.5 10.5h.01"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 3v5h5"/>',
  undo: '<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12h-3"/>',
  missions: '<path d="M4 5h16M4 12h16M4 19h16"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  'sound-on': '<path d="M4 9v6h4l5 4V5L8 9ZM16.5 9q2 3 0 6M19 6.5q4 5.5 0 11"/>',
  'sound-off': '<path d="M4 9v6h4l5 4V5L8 9ZM17 9.5l5 5M22 9.5l-5 5"/>',
  advisor: '<path d="M6 3h12v18H6ZM6 3q-3 0-3 3h3M18 21q3 0 3-3h-3M9 8h6M9 12h6M9 16h4"/>',
  tour: '<path d="M12 3l9 5v8l-9 5-9-5V8ZM3 8l9 5 9-5M12 13v8"/>',
  free: '<path d="M4 21V11l4-3 4 3v10M12 21V7l4-4 4 4v14M3 21h18M8 14v2M16 10v2M16 15v2"/>',
  grain: `<path d="${GLYPHS.food}"/>`,
  clay: `<path d="${GLYPHS.input}"/>`,
  pottery: `<path d="${GLYPHS.goods}"/>`,
  trade: `<path d="${GLYPHS.merchants}"/>`,
  warning: `<path d="${GLYPHS.event}"/>`,
  layers: '<path d="M12 3 22 8 12 13 2 8ZM2 12.5l10 5 10-5M2 17l10 5 10-5"/>',
  book: '<path d="M12 6q-4-3-9-2v14q5-1 9 2 4-3 9-2V4q-5-1-9 2ZM12 6v14"/>',
  home: '<path d="M3 12 12 4l9 8M6 10v10h12V10M10 20v-6h4v6"/>',
  craft: '<path d="M14 7 5 16a2.1 2.1 0 0 0 3 3l9-9M12 5l3-2 6 6-2 3-3-1-3-3Z"/>',
  services: `<path d="${GLYPHS.faith}"/>`,
  shield: '<path d="M12 3l8 3v6q0 6-8 9-8-3-8-9V6Z"/>',
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  lock: '<path d="M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
});

export function icon(name) {
  const body = Object.hasOwn(PATHS, name) ? PATHS[name]
    : Object.hasOwn(GLYPHS, name) ? `<path d="${GLYPHS[name]}"/>` : null;
  return body === null ? ''
    : `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Füllt ein Element mit einem Icon und merkt sich den Namen. */
export function setIcon(el, name) {
  if (el.dataset.icon === name && el.firstChild) return;
  el.dataset.icon = name;
  el.innerHTML = icon(name);
}

export function mountIcons(root) {
  for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
}
