// NODEFLOW // INFINITE – Inline-SVG-Icons. Reine Zeichenketten, keine Imports.
//
// Alle Funktionen liefern SVG-Markup. Farben kommen über `currentColor` aus
// style.css (Node-Farbe über [data-type]).
//
//   nodeIcon(type, { mode })     Spielfeld- und Paletten-Icon eines Nodes
//   linkOverlay(inputs, outputs) Leitungsstücke einer Zelle, absolute DIR (0=N … 3=W)
//   icon(name)                   Bedien-Icon, Namen: Object.keys(UI_PATHS)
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
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  lock: '<path d="M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  warning: '<path d="M12 4 21 20H3ZM12 10v4M12 17v.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5V8"/>',
  amp: '<path d="M12 4 21 19H3Z"/>',
});

export function icon(name) {
  return Object.hasOwn(UI_PATHS, name) ? svg('0 0 24 24', UI_PATHS[name], 'ui-icon') : '';
}

export function mountIcons(root) {
  for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
  for (const el of root.querySelectorAll('[data-node-icon]')) {
    el.innerHTML = nodeIcon(el.dataset.nodeIcon);
  }
}
