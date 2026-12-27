// Flipper – Neonzeichen als Linien in einem Feld von 24 × 24. Dieselben Linien nutzen die
// Oberfläche (SVG) und der Tisch (Canvas).
//
//   setIcon(el, name)          füllt ein Element mit einem Zeichen in der Schriftfarbe
//   fillIcons(root)            füllt alle [data-icon] darunter
//   traceIcon(name)            dieselben Linien als Path2D für eine Leinwand
//   BOOTHS, boothOf(id)        Zeichen und Farbe je Aufgabe
//   TONES                      die Neonfarben

export const TONES = Object.freeze({
  pink: '#ff4fa3', cyan: '#35e0ff', yellow: '#ffe04a', orange: '#ff9340', green: '#6dffb0', violet: '#9a72ff', chrome: '#dbe4ff',
});

/** Buden der Kirmes: id der Aufgabe -> Aussehen. */
export const BOOTHS = Object.freeze({
  ghost: { icon: 'ghost', tone: TONES.green },
  wheel: { icon: 'wheel', tone: TONES.cyan },
  gallery: { icon: 'duck', tone: TONES.yellow },
  scooter: { icon: 'car', tone: TONES.pink },
  lottery: { icon: 'ticket', tone: TONES.orange },
});
export const boothOf = (id) => BOOTHS[id] ?? { icon: 'star', tone: TONES.violet };

const PATHS = {
  // Buden; das Gespenst trägt Zylinder
  ghost: 'M8.5 6.5L9 2h6l.5 4.5M6.5 6.5h11M8 6.5v4.5L3.5 9M16 6.5v4.5l4.5-2M8 11q0 6-3.5 10.5 6 .5 10-3.5 2-2.5 1.5-7M10.5 10v.1M13.5 10v.1M11 13.5h2',
  wheel: 'M12 4a7 7 0 1 0 .01 0zM12 4v14M5 11h14M7 6l10 10M17 6L7 16M12 11l-5 11M12 11l5 11M5 22h14',
  duck: 'M3 13q3 1.5 5.5-1Q7 9.5 7.5 7a4 4 0 0 1 8-.3L19 8l-3.5 1.8q-.3 1.7 1 2.7 3.5 2 1.5 5-1.5 2.5-6 2.5-8 0-9-7zM11.5 6.5v.1M9 15q2.5 2 5 0',
  car: 'M3 17.5v-4q0-4 4-4h10q4 0 4 4v4M1.5 17.5h21M4.5 21h15M7.5 9.5L9 5.5h5.5l2 4M7 13.5v.1M17 13.5v.1M10.5 14h3M14.5 5.5V2M12 2h5',
  ticket: 'M3 7h18v3.5a2 2 0 0 0 0 4V18H3v-3.5a2 2 0 0 0 0-4zM15.5 7v1.5M15.5 11v2M15.5 16.5V18M9 9.5l.9 1.9 2.1.2-1.6 1.4.5 2.1L9 14l-1.9 1.1.5-2.1L6 11.6l2.1-.2z',
  moon: 'M15.5 3.5a9 9 0 1 0 5 12.5 7.5 7.5 0 0 1-5-12.5zM19 5v3M17.5 6.5h3',
  star: 'M12 3l2.6 5.7 6.2.7-4.6 4.2 1.3 6.1L12 16.6l-5.5 3.1 1.3-6.1L3.2 9.4l6.2-.7z',
  // Oberfläche
  play: 'M7 4.5v15L19.5 12z',
  pause: 'M8 5v14M16 5v14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14 5l-7 7 7 7M7 12h13',
  restart: 'M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3v4.5H15',
  gear: 'M12 8.5a3.5 3.5 0 1 0 .01 0zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1',
  help: 'M8.5 8.5a3.5 3.5 0 1 1 5.2 3Q12 12.5 12 14.5M12 18.5v.1',
  cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 5.5H3.5q0 5 4 5M17 5.5h3.5q0 5-4 5M12 14v4M8 20.5h8M9.5 18h5',
  list: 'M4 6h2M10 6h10M4 12h2M10 12h10M4 18h2M10 18h10',
  person: 'M12 4a3.7 3.7 0 1 0 .01 0zM4.5 20.5q0-7 7.5-7t7.5 7z',
  games: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9q2 3 0 6M18.3 6.5q4 5.5 0 11',
  music: 'M9 17.5V5.5l10-2v12M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  bolt: 'M13.5 2.5L5 13.5h6l-1 8 8.5-11h-6z',
  lock: 'M6 11h12v9.5H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11M12 14.5v2.5',
  check: 'M5 12.5l4.5 5L19.5 7',
  erase: 'M9 6h11.5v12H9l-5.5-6zM12 9.5l5 5M17 9.5l-5 5',
  'push-left': 'M12 5l-7 7 7 7M5 12h9M18 6v12M21 8.5v7',
  'push-right': 'M12 5l7 7-7 7M19 12h-9M6 6v12M3 8.5v7',
  flippers: 'M3.5 9.5L10 14M20.5 9.5L14 14M12 4a2 2 0 1 0 .01 0z',
  pull: 'M12 3v12M7.5 11L12 15.5 16.5 11M6 20.5h12',
};

export function iconSvg(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name] ?? PATHS.star}"/></svg>`;
}

export function setIcon(el, name) {
  if (el.dataset.shown === name) return;
  el.dataset.shown = name;
  el.innerHTML = iconSvg(name);
}

export function fillIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) setIcon(el, el.dataset.icon);
}

const traced = new Map();
export function traceIcon(name) {
  if (!traced.has(name)) traced.set(name, new Path2D(PATHS[name] ?? PATHS.star));
  return traced.get(name);
}

/** Titelbild: Riesenrad mit wandernden Lichtern, davor zwei Flipper und die Kugel. */
export function heroSvg() {
  const at = (angle, radius) => [160 + Math.cos(angle) * radius, 128 + Math.sin(angle) * radius].map((v) => v.toFixed(1));
  const spokes = Array.from({ length: 12 }, (_, i) => `M160 128L${at(i * Math.PI / 6, 104).join(' ')}`).join('');
  const tones = [TONES.pink, TONES.yellow, TONES.cyan, TONES.green, TONES.orange, TONES.violet];
  const cabins = Array.from({ length: 12 }, (_, i) => {
    const [x, y] = at(i * Math.PI / 6, 104);
    return `<circle cx="${x}" cy="${y}" r="9" fill="${tones[i % 6]}"/>`;
  }).join('');
  const line = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg viewBox="0 0 320 250" aria-hidden="true">
    <g ${line} stroke="${TONES.violet}" stroke-width="3" opacity=".9"><path d="M160 128L104 246M160 128L216 246"/></g>
    <g class="hero-wheel"><g ${line} stroke="${TONES.cyan}"><circle cx="160" cy="128" r="104" stroke-width="4"/><circle cx="160" cy="128" r="88" stroke-width="1.5" opacity=".7"/><path d="${spokes}" stroke-width="1.5" opacity=".55"/></g>${cabins}</g>
  </svg>`;
}
