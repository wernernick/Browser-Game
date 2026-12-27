// NODEFLOW // INFINITE – Inline-SVG-Icons. Reine Zeichenketten, keine Imports.
//
// Alle Funktionen liefern SVG-Markup. Farben kommen über `currentColor` aus
// style.css (Node-Farbe über [data-type]).
//
//   nodeIcon(type, { mode })     Spielfeld- und Paletten-Icon eines Nodes
//   linkOverlay(inputs, outputs) Leitungsstücke einer Zelle, absolute DIR (0=N … 3=W)
//   icon(name)                   Bedien-Icon, Namen: Object.keys(UI_PATHS)
//   slotIcon(name)               Slot-Symbol, Farbe über [data-symbol] in casino.css
//   suitIcon(suit)               Kartenfarbe, 0–3 = Pik, Herz, Karo, Kreuz
//   mountIcons(root)             füllt alle [data-icon] und [data-node-icon]
//
// Node-Icons sind nach Norden (dir = 0) gezeichnet. Mit der CSS-Variable --dir
// drehen sich .nf-ports und die Richtungssymbole (.nf-turn); Text bleibt aufrecht.

const svg = (viewBox, body, cls) =>
  `<svg class="${cls}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

// --- Anschlüsse (48×48, Blickrichtung oben) ---------------------------------

const OUT = 'M24 2 L30 10 L18 10 Z';                       // Pfeil am Rand
const turn = (deg, body) => `<g transform="rotate(${deg} 24 24)">${body}</g>`;
const outPort = (deg) => turn(deg, `<path class="nf-out" d="${OUT}"/>`);
const inPort = (deg) => turn(deg, '<path class="nf-in" d="M19 4 H29"/>');

// Winkel: 0 = front, 90 = right, 180 = back, 270 = left
const PORTS = {
  source: outPort(0),
  bus: outPort(0) + inPort(90) + inPort(180) + inPort(270),
  splitter: outPort(0) + outPort(90) + inPort(180),
  merger: outPort(0) + inPort(90) + inPort(180) + inPort(270),
  amplifier: outPort(0) + inPort(180),
  overclocker: '',
  core: '',
};

// --- Symbole in der Mitte ----------------------------------------------------

// Diese Symbole zeigen eine Flussrichtung und drehen sich mit den Anschlüssen.
const DIRECTIONAL = new Set(['bus', 'splitter', 'merger']);

const AMP_LABEL = { x2: '×2', x3: '×3', add: '+X' };

const GLYPHS = {
  source: '<circle cx="24" cy="24" r="10"/><circle class="nf-fill" cx="24" cy="24" r="4"/>',
  bus: '<path d="M16 26 L24 18 L32 26 M16 34 L24 26 L32 34"/>',
  splitter: '<path d="M24 35 V13 M19 18 L24 13 L29 18 M24 29 Q24 24 29 24 H35 M31 20 L35 24 L31 28"/>',
  merger: '<path d="M13 35 L24 24 L35 35 M24 24 V13 M19 18 L24 13 L29 18"/>',
  amplifier: (mode) => '<path d="M24 11 L36 33 H12 Z"/>'
    + `<text x="24" y="30">${Object.hasOwn(AMP_LABEL, mode) ? AMP_LABEL[mode] : AMP_LABEL.x2}</text>`,
  overclocker: '<circle cx="24" cy="24" r="14" stroke-dasharray="5.5 5.5"/>'
    + '<path class="nf-fill" d="M26 13 L17 26 H23 L21 35 L31 21 H25 Z"/>',
  core: '<path d="M24 7 L39 15.5 V32.5 L24 41 L9 32.5 V15.5 Z"/>'
    + '<path d="M24 15 L32 24 L24 33 L16 24 Z"/><circle class="nf-fill" cx="24" cy="24" r="3"/>',
};

export function nodeIcon(type, { mode } = {}) {
  if (!Object.hasOwn(GLYPHS, type)) return '';
  const glyph = typeof GLYPHS[type] === 'function' ? GLYPHS[type](mode) : GLYPHS[type];
  const cls = DIRECTIONAL.has(type) ? 'nf-glyph nf-turn' : 'nf-glyph';
  return svg('0 0 48 48',
    `<g class="nf-ports">${PORTS[type]}</g><g class="${cls}">${glyph}</g>`, 'nf-icon');
}

// --- Leitungen ---------------------------------------------------------------

const EDGE = ['24 0', '48 24', '24 48', '0 24'];

export function linkOverlay(inputs = [], outputs = []) {
  const line = (dir, cls) => (EDGE[dir] ? `<path class="${cls}" d="M24 24 L${EDGE[dir]}"/>` : '');
  return svg('0 0 48 48',
    inputs.map((d) => line(d, 'nf-link-in')).join('') + outputs.map((d) => line(d, 'nf-link-out')).join(''),
    'nf-links');
}

// --- Bedien-Icons (24×24) ----------------------------------------------------

export const UI_PATHS = Object.freeze({
  credits: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5A4 4 0 1 0 15 14.5"/>',
  kernel: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z"/><circle cx="12" cy="12" r="3"/>',
  rate: '<path d="M3 17 9 11l4 4 8-8M15 7h6v6"/>',
  erase: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5"/>',
  upgrade: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M12 8v8M8 12h8"/>',
  factory: '<path d="M4 4h6v6H4ZM14 14h6v6h-6ZM10 7h7v7"/>',
  contract: '<path d="M7 3h7l4 4v14H7ZM14 3v5h4M10 13h5M10 17h5"/>',
  reboot: '<path d="M7 6.5a8 8 0 1 0 10 0M12 3v9"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  games: '<path d="M7 7h10a5 5 0 0 1 5 5v2.5a2.5 2.5 0 0 1-4.6 1.4L16 14H8l-1.4 1.9A2.5 2.5 0 0 1 2 14.5V12a5 5 0 0 1 5-5zM7 9v3M5.5 10.5h3M16.5 10.5h.01"/>',
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  lock: '<path d="M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  warning: '<path d="M12 4 21 20H3ZM12 10v4M12 17v.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5V8"/>',
  amp: '<path d="M12 4 21 19H3Z"/>',
  sector: '<path d="M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM16.5 13.5v6M13.5 16.5h6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  casino: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5v0M15.5 8.5v0M12 12v0M8.5 15.5v0M15.5 15.5v0" stroke-width="2.6"/>',
  wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>',
  cards: '<rect x="4" y="6" width="10" height="14" rx="2"/><path d="M9 6V5a2 2 0 0 1 2.4-2l6.4 1.3a2 2 0 0 1 1.6 2.3L17.5 17a2 2 0 0 1-2 1.5"/>',
});

export function icon(name) {
  return Object.hasOwn(UI_PATHS, name) ? svg('0 0 24 24', UI_PATHS[name], 'ui-icon') : '';
}

// --- Casino (48×48) ----------------------------------------------------------

const label = (text) => `<text x="24" y="31">${text}</text>`;
const SLOT_GLYPHS = {
  cherry: '<circle class="nf-soft" cx="16" cy="33" r="8"/><circle class="nf-soft" cx="33" cy="35" r="7"/><path d="M17 25Q20 13 32 9Q29 18 33 28M32 9Q40 8 42 15Q35 17 32 9"/>',
  lemon: '<path class="nf-soft" d="M8 34Q6 18 20 12Q30 8 37 11L41 9L39 14Q43 28 32 36Q22 42 12 37L8 39Z"/><path d="M18 20Q22 16 28 16"/>',
  plum: '<circle class="nf-soft" cx="24" cy="29" r="13"/><path d="M24 16Q21 23 24 30M24 16Q25 9 33 7Q33 14 24 16"/>',
  bell: '<path class="nf-soft" d="M10 34Q15 30 15 21Q15 11 24 11Q33 11 33 21Q33 30 38 34Z"/><path d="M24 11V7M20 38Q24 43 28 38"/>',
  bar: '<rect class="nf-soft" x="5" y="14" width="38" height="20" rx="4"/><text x="24" y="30" font-size="15">BAR</text>',
  seven: '<path class="nf-soft" d="M11 9H38V16Q27 27 25 40H15Q17 27 28 17H16V21H11Z"/>',
  zero: `<rect x="9" y="7" width="30" height="34" rx="7" opacity=".45"/>${label('0')}`,
  one: `<rect x="9" y="7" width="30" height="34" rx="7" opacity=".45"/>${label('1')}`,
  wave: '<path d="M4 24H11L16 11L24 37L31 15L35 24H44"/>',
  cpu: '<rect class="nf-soft" x="13" y="13" width="22" height="22" rx="4"/><rect x="19" y="19" width="10" height="10" rx="1.5"/><path d="M18 13V7M24 13V7M30 13V7M18 41V35M24 41V35M30 41V35M13 18H7M13 24H7M13 30H7M41 18H35M41 24H35M41 30H35"/>',
  bolt: '<path class="nf-soft" d="M28 5L11 27H22L18 43L37 20H25Z"/>',
  kernel: '<path class="nf-soft" d="M24 5L41 14.5V33.5L24 43L7 33.5V14.5Z"/><path d="M24 14L33 24L24 34L15 24Z"/><circle class="nf-fill" cx="24" cy="24" r="3.5"/>',
  wild: '<path class="nf-soft" d="M24 4L29.5 17.5L44 18.5L33 28L36.5 42L24 34L11.5 42L15 28L4 18.5L18.5 17.5Z"/><text x="24" y="29" font-size="11">WILD</text>',
  portal: '<circle class="nf-soft" cx="24" cy="24" r="18"/><circle cx="24" cy="24" r="11" stroke-dasharray="6 4"/><circle class="nf-fill" cx="24" cy="24" r="4.5"/>',
  blank: '<path d="M20 24H28" opacity=".3"/>',
};

export function slotIcon(name) {
  return Object.hasOwn(SLOT_GLYPHS, name) ? svg('0 0 48 48', SLOT_GLYPHS[name], 'slot-icon') : '';
}

const SUITS = [
  '<path d="M12 2Q20 9 20 14A4 4 0 0 1 13 16L15 21H9L11 16A4 4 0 0 1 4 14Q4 9 12 2Z"/>',
  '<path d="M12 21Q3 14 3 8.5A4.7 4.7 0 0 1 12 6.5A4.7 4.7 0 0 1 21 8.5Q21 14 12 21Z"/>',
  '<path d="M12 2L19.5 12L12 22L4.5 12Z"/>',
  '<path d="M12 2A4.3 4.3 0 0 1 15.5 9A4.3 4.3 0 1 1 13 15.5L15 21H9L11 15.5A4.3 4.3 0 1 1 8.5 9A4.3 4.3 0 0 1 12 2Z"/>',
];
export const suitIcon = (suit) => svg('0 0 24 24', SUITS[suit] ?? '', 'suit-icon');

export function mountIcons(root) {
  for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
  for (const el of root.querySelectorAll('[data-node-icon]')) {
    el.innerHTML = nodeIcon(el.dataset.nodeIcon);
  }
}
