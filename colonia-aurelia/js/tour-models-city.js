// Colonia Aurelia – Körper der Bauten aus „Ausbau 3, Teil B“ für den 3D-Rundgang. Nur Zahlen, kein WebGL.
//
//   CITY_MODELS    { name: [Größe, paint(m)] }, ergänzt BUILD in tour-models.js
//   MANSIONS       Hausstufen 7 bis 9
//
// Leitungen und Mauern bestehen aus Teilen, die tour.js je nach Nachbarn zusammensetzt. Ein „Arm“ reicht
// von der Mitte des Felds bis zur Kante auf der Schauseite (großes v) und wird dorthin gedreht.
//   ductArm, ductPost   Aquädukt mit Bogen, Mittelpfeiler     ductBare   Rinne ohne Bogen
//   wallArm, wallCore, wallTower                              gate, archway   Straße läuft entlang v

import {
  MATERIAL as X, noise, WHITE, WALL, RED, ROOF, WOOD, DARK, GLASS, GOLD, STONE, POOL,
} from './tour-mesh.js';

const MARBLE = '#fbf3e0';
const SAND = '#e2d6b8';
const MASONRY = '#cdbb93';
const SLATE = '#4f8c92';
const GREEN = '#6f9a55';
const PURPLE = '#7a3f78';
const LIME = '#fbf5e6';

const DECK = 0.58;               // Unterkante der Rinne, wie in sprites-city.js
const RAMPART = 0.46;

/** Rinne von v0 bis v1 mit Wasser darin. */
function channel(m, v0, v1) {
  m.box(0.37, v0, 0.63, v1, DECK, DECK + 0.05, SAND, X.stone);
  for (const u of [0.37, 0.57]) m.box(u, v0, u + 0.06, v1, DECK + 0.05, DECK + 0.14, SAND, X.stone);
  m.flat(0.43, v0, 0.57, v1, DECK + 0.09, POOL, X.water);
}

/** Bogen längs v von foot (Pfeiler) bis v1 (Scheitel); dir = -1: gespiegelt. */
function vault(m, from, to, u0, u1, foot, crown, top) {
  const n = 6;
  const at = (i) => {
    const k = (i / n) * (Math.PI / 2);
    return [from + (to - from) * (1 - Math.cos(k)), foot + (crown - foot) * Math.sin(k)];
  };
  for (let i = 0; i < n; i++) {
    const [[a, low], [b, high]] = [at(i), at(i + 1)];
    for (const [u, side] of [[u0, -1], [u1, 1]]) {
      m.face([[u, a, low], [u, b, high], [u, b, top], [u, a, top]], [side, 0, 0], SAND, X.stone);
    }
    m.face([[u0, a, low], [u0, b, high], [u1, b, high], [u1, a, low]], [0, Math.sign(to - from), -1], '#cbbd9b', X.stone);
  }
}

/** Zinnen auf den Kanten eines Rechtecks. */
function crown(m, u0, v0, u1, v1, z, color = MASONRY) {
  const row = (a, b) => Math.max(2, Math.round((b - a) / 0.19));
  for (let i = 0, n = row(u0, u1); i < n; i++) {
    const u = u0 + (i * (u1 - u0 - 0.1)) / (n - 1);
    for (const v of [v0, v1 - 0.06]) m.box(u, v, u + 0.1, v + 0.06, z, z + 0.09, color, X.stone);
  }
  for (let i = 1, n = row(v0, v1); i < n - 1; i++) {
    const v = v0 + (i * (v1 - v0 - 0.1)) / (n - 1);
    for (const u of [u0, u1 - 0.06]) m.box(u, v, u + 0.06, v + 0.1, z, z + 0.09, color, X.stone);
  }
}

function staff(m, u, v, h = 0.62) {
  m.round(u, v, 0, h, 0.016, 0.014, WOOD, X.wood, 7);
  m.ball(u, v, h + 0.02, 0.03, GOLD);
  for (let i = 0; i < 26; i++) {
    const a = i * 0.62;
    m.ball(u + Math.cos(a) * 0.032, v + Math.sin(a) * 0.032, 0.1 + (i / 26) * (h - 0.18), 0.017, '#3f7a3c', { sides: 5, rings: 3 });
  }
  m.ball(u + 0.045, v + 0.02, h - 0.06, 0.026, '#3f7a3c', { sides: 6, rings: 4 });
}

function shield(m, u, v, z, color = RED) {
  m.box(u - 0.045, v, u + 0.045, v + 0.014, z - 0.08, z + 0.08, color, X.plain);
  m.box(u - 0.014, v + 0.014, u + 0.014, v + 0.024, z - 0.02, z + 0.02, GOLD, X.plain);
}

const banner = (m, u, v, z0, z1, w, color) => {
  m.box(u, v, u + w, v + 0.012, z0, z1, color, X.plain);
  m.box(u - 0.01, v - 0.004, u + w + 0.01, v + 0.018, z1, z1 + 0.015, GOLD, X.plain);
};

function barrel(m, u, v, s = 1) {
  m.round(u, v, 0, 0.09 * s, 0.05 * s, 0.065 * s, '#9a6a3a', X.wood, 10);
  m.round(u, v, 0.09 * s, 0.18 * s, 0.065 * s, 0.05 * s, '#9a6a3a', X.wood, 10);
}

const block = (m, u, v, z, w, d, h) => m.box(u, v, u + w, v + d, z, z + h, '#e6dabb', X.stone);

function crane(m, u, v, s = 1) {
  m.box(u - 0.03, v - 0.03, u + 0.03, v + 0.03, 0, 1.15 * s, WOOD, X.wood);
  m.box(u - 0.6 * s, v - 0.022, u + 0.16 * s, v + 0.022, 1.12 * s, 1.17 * s, WOOD, X.wood);
  m.box(u - 0.565 * s, v - 0.004, u - 0.557 * s, v + 0.004, 0.62 * s, 1.12 * s, '#e6d8b4', X.plain);
  block(m, u - 0.62 * s, v - 0.05, 0.52 * s, 0.13 * s, 0.1, 0.1 * s);
  for (let i = 0; i < 12; i++) {                 // Laufrad
    const a = (i / 12) * Math.PI * 2;
    m.box(u + Math.cos(a) * 0.17 - 0.03, v + 0.03, u + Math.cos(a) * 0.17 + 0.03, v + 0.1, 0.22 + Math.sin(a) * 0.17, 0.25 + Math.sin(a) * 0.17, '#7a5430', X.wood);
  }
}

/** Zeltdach auf vier Seiten. */
function hip(m, u0, v0, u1, v1, z, rise, color) {
  const top = [(u0 + u1) / 2, (v0 + v1) / 2, z + rise];
  for (const [a, b, out] of [[[u0, v1, z], [u1, v1, z], [0, 1, 1]], [[u0, v0, z], [u1, v0, z], [0, -1, 1]], [[u1, v0, z], [u1, v1, z], [1, 0, 1]], [[u0, v0, z], [u0, v1, z], [-1, 0, 1]]]) {
    m.face([a, b, top], out, color, X.tiles);
  }
  m.face([[u0, v0, z], [u1, v0, z], [u1, v1, z], [u0, v1, z]], [0, 0, -1], WOOD, X.wood);
}

/** Das Monument nach level fertigen Abschnitten. */
function monument(m, level) {
  m.flat(0, 0, 3, 3, 0.008, level ? '#d9ceb0' : '#b89b66', level ? X.stone : X.soil);
  if (level === 0) {
    m.flat(0.6, 0.6, 2.4, 2.4, 0.014, '#7a5c36', X.soil);
    for (const u of [0.3, 2.7]) for (const v of [0.3, 2.7]) m.round(u, v, 0, 0.22, 0.02, 0.016, WOOD, X.wood, 5);
    for (const a of [0.3, 2.7]) {
      m.box(0.3, a - 0.004, 2.7, a + 0.004, 0.17, 0.178, '#efe3c2', X.plain);
      m.box(a - 0.004, 0.3, a + 0.004, 2.7, 0.17, 0.178, '#efe3c2', X.plain);
    }
  } else {
    m.box(0.44, 0.44, 2.56, 2.56, 0, 0.12, SAND, X.stone);
    m.box(0.6, 0.6, 2.4, 2.4, 0.12, 0.24, MARBLE, X.stone);
  }
  if (level >= 2) {
    m.box(0.92, 0.92, 2.08, 2.08, 0.24, 0.34, MARBLE, X.stone);
    m.box(1, 1, 2, 2, 0.34, 0.86, '#f0e3c4', X.stone);
    // Relief auf allen vier Seiten
    for (let i = 0; i < 6; i++) {
      const a = 1.14 + i * 0.145;
      for (const [u, v] of [[a, 2.005], [a, 0.995], [2.005, a], [0.995, a]]) {
        m.round(u, v, 0.44, 0.62, 0.035, 0.024, '#c2a673', X.plain, 7);
        m.ball(u, v, 0.66, 0.026, '#c2a673', { sides: 6, rings: 4 });
      }
    }
    m.box(0.92, 0.92, 2.08, 2.08, 0.86, 0.96, MARBLE, X.stone);
  }
  if (level >= 3) {
    m.round(1.5, 1.5, 0.96, 1.04, 0.44, 0.4, MARBLE, X.plain, 22);
    m.round(1.5, 1.5, 1.04, 2.6, 0.34, 0.3, MARBLE, X.plain, 22);
    for (let i = 0; i < 150; i++) {              // gewundenes Bildband
      const a = i * 0.25;
      const z = 1.1 + (i / 150) * 1.42;
      const r = 0.342 - ((z - 1.04) / 1.56) * 0.04;
      m.ball(1.5 + Math.cos(a) * r, 1.5 + Math.sin(a) * r, z, 0.026, i % 3 ? '#c9ae7c' : '#b0925c', { sides: 5, rings: 3 });
    }
    m.box(1.14, 1.14, 1.86, 1.86, 2.6, 2.7, MARBLE, X.plain);
  }
  if (level >= 4) {
    m.round(1.5, 1.5, 2.7, 2.78, 0.2, 0.18, '#b8862c', X.plain, 12);
    m.round(1.5, 1.5, 2.78, 3.16, 0.16, 0.07, '#e0b03c', X.plain, 12);
    m.ball(1.5, 1.5, 3.24, 0.075, '#f2cf66');
    m.round(1.5, 1.5, 3.28, 3.31, 0.08, 0.085, '#ffe07a', X.plain, 10);
    m.round(1.72, 1.52, 2.74, 3.36, 0.014, 0.014, '#b8862c', X.plain, 6);
    m.box(1.56, 1.48, 1.74, 1.53, 3.04, 3.08, '#e0b03c', X.plain);
    m.box(1.3, 1.49, 1.44, 1.53, 3.06, 3.1, '#e0b03c', X.plain);
    m.box(1.29, 1.49, 1.325, 1.53, 3.08, 3.24, '#e0b03c', X.plain);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      m.ball(1.307 + Math.cos(a) * 0.055, 1.51, 3.3 + Math.sin(a) * 0.055, 0.017, '#ffe07a', { sides: 5, rings: 3 });
    }
    for (const u of [0.24, 2.76]) for (const v of [0.24, 2.76]) m.tree(u, v, 1, 0.85);
    return;
  }
  // Baustelle: Kran, Steine, Gerüst um den nächsten Abschnitt
  crane(m, 2.66, 0.36, 1.3);
  block(m, 0.16, 1.1, 0, 0.2, 0.3, 0.16);
  block(m, 0.16, 1.46, 0, 0.2, 0.3, 0.16);
  block(m, 0.16, 1.28, 0.16, 0.2, 0.3, 0.16);
  block(m, 0.7, 2.68, 0, 0.3, 0.18, 0.16);
  m.sack(1.5, 2.78);
  m.sack(1.64, 2.82);
  if (level === 0) return;
  const base = [0, 0.24, 0.96, 0.96][level];
  const high = [0, 0.94, 1.9, 3][level];
  const [a, b] = level === 1 ? [0.86, 2.14] : [1.02, 1.98];
  const mid = (a + b) / 2;
  for (const [u, v] of [[a, a], [mid, a], [b, a], [b, mid], [b, b], [mid, b], [a, b], [a, mid]]) m.round(u, v, base, high, 0.02, 0.018, WOOD, X.wood, 6);
  for (let z = base + 0.32; z < high; z += 0.36) {
    for (const v of [a, b]) m.box(a - 0.04, v - 0.05, b + 0.04, v + 0.05, z, z + 0.02, '#c79a64', X.wood);
    for (const u of [a, b]) m.box(u - 0.05, a, u + 0.05, b, z, z + 0.02, '#c79a64', X.wood);
  }
}

export const CITY_MODELS = {
  ductArm: [1, (m) => {
    channel(m, 0.5, 1);
    vault(m, 0.6, 1, 0.4, 0.6, 0.24, DECK - 0.05, DECK);
  }],
  ductBare: [1, (m) => channel(m, 0.5, 1)],
  ductPost: [1, (m) => {
    m.box(0.4, 0.4, 0.6, 0.6, 0, DECK, SAND, X.stone);
    m.box(0.36, 0.36, 0.64, 0.64, 0, 0.07, SAND, X.stone);
    m.box(0.37, 0.37, 0.63, 0.63, DECK, DECK + 0.05, SAND, X.stone);
    m.flat(0.4, 0.4, 0.6, 0.6, DECK + 0.091, POOL, X.water);
  }],
  // Träger der Rinne über der Straße; die Leitung selbst kommt als ductBare dazu.
  archway: [1, (m) => {
    // Hier läuft die Straße entlang v, der Bogen also entlang u.
    for (const u of [0, 0.85]) m.box(u, 0.39, u + 0.15, 0.61, 0, DECK, SAND, X.stone);
    const n = 10;
    for (let i = 0; i < n; i++) {
      const p = (j) => [0.5 - Math.cos((j / n) * Math.PI) * 0.35, 0.24 + Math.sin((j / n) * Math.PI) * (DECK - 0.29)];
      const [[a, low], [b, high]] = [p(i), p(i + 1)];
      for (const [v, side] of [[0.39, -1], [0.61, 1]]) m.face([[a, v, low], [b, v, high], [b, v, DECK], [a, v, DECK]], [0, side, 0], SAND, X.stone);
      m.face([[a, 0.39, low], [b, 0.39, high], [b, 0.61, high], [a, 0.61, low]], [0.5 - (a + b) / 2, 0, -0.4], '#cbbd9b', X.stone);
    }
  }],
  wallArm: [1, (m) => {
    m.box(0.34, 0.5, 0.66, 1, 0, RAMPART, MASONRY, X.stone);
    for (const v of [0.54, 0.79]) for (const u of [0.34, 0.6]) m.box(u, v, u + 0.06, v + 0.12, RAMPART, RAMPART + 0.09, MASONRY, X.stone);
  }],
  wallCore: [1, (m) => m.box(0.34, 0.34, 0.66, 0.66, 0, RAMPART, MASONRY, X.stone)],
  wallTower: [1, (m) => {
    m.box(0.24, 0.24, 0.76, 0.76, 0, 0.7, MASONRY, X.stone);
    m.box(0.21, 0.21, 0.79, 0.79, 0.68, 0.74, MASONRY, X.stone);
    crown(m, 0.21, 0.21, 0.79, 0.79, 0.74);
    m.windows(0.24, 0.24, 0.76, 0.76, 0.42, 0.56, 2, ['front', 'back', 'left', 'right'], 0.05);
  }],
  gate: [1, (m) => {
    for (const u of [0, 0.8]) {
      m.box(u, 0.2, u + 0.2, 0.8, 0, 0.98, MASONRY, X.stone);
      crown(m, u, 0.17, u + 0.2, 0.83, 0.98);
      for (const side of ['front', 'back']) m.opening(side, u + 0.07, 0.06, 0.56, 0.72, side === 'front' ? 0.8 : 0.2, DARK);
    }
    m.box(0.2, 0.28, 0.8, 0.72, 0.62, 0.82, MASONRY, X.stone);
    for (let i = 0; i < 6; i++) m.box(0.27 + i * 0.09, 0.49, 0.285 + i * 0.09, 0.505, 0.5, 0.62, '#4a3a2c', X.plain);
    for (const [v, w] of [[0.72, 0.014], [0.266, 0.014]]) {
      m.box(0.45, v, 0.55, v + w, 0.66, 0.78, RED, X.plain);
      m.box(0.48, v - 0.003, 0.52, v + w + 0.003, 0.7, 0.74, GOLD, X.plain);
    }
  }],
  reservoir: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#c9bd9a', X.stone);
    m.box(0.08, 0.08, 1.92, 1.92, 0, 0.7, SAND, X.stone);
    for (const side of ['front', 'back', 'left', 'right']) {
      const wall = side === 'front' || side === 'right' ? 1.92 : 0.08;
      for (const a of [0.24, 0.66, 1.08, 1.5]) m.opening(side, a, 0.24, 0.08, 0.36, wall, '#8f8162', true);
    }
    // Rand, damit das Becken wirklich eine Vertiefung ist
    for (const [a, b, c, d] of [[0.04, 0.04, 1.96, 0.24], [0.04, 1.76, 1.96, 1.96], [0.04, 0.24, 0.24, 1.76], [1.76, 0.24, 1.96, 1.76]]) m.box(a, b, c, d, 0.68, 0.82, WHITE, X.stone);
    m.flat(0.24, 0.24, 1.76, 1.76, 0.75, POOL, X.water);
    m.box(0.12, 0.12, 0.68, 0.56, 0.7, 1.14, '#f0ddb9');
    m.opening('front', 0.32, 0.16, 0.76, 1.02, 0.56, WOOD);
    m.gable(0.12, 0.12, 0.68, 0.56, 1.14, 0.22, { wall: '#f0ddb9' });
  }],
  fountain: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#d8ccac', X.stone);
    m.box(0.1, 0.1, 0.9, 0.9, 0, 0.05, WHITE, X.stone);
    for (const [a, b, c, d] of [[0.1, 0.1, 0.9, 0.18], [0.1, 0.82, 0.9, 0.9], [0.1, 0.18, 0.18, 0.82], [0.82, 0.18, 0.9, 0.82]]) m.box(a, b, c, d, 0.05, 0.18, WHITE, X.stone);
    m.flat(0.18, 0.18, 0.82, 0.82, 0.13, POOL, X.water);
    for (const u of [0.14, 0.86]) for (const v of [0.14, 0.86]) m.column(u, v, 0.18, 0.76, 0.03);
    m.round(0.5, 0.5, 0.05, 0.36, 0.06, 0.045, WHITE, X.plain, 10);
    m.round(0.5, 0.5, 0.36, 0.42, 0.06, 0.17, WHITE, X.plain, 16);
    m.round(0.5, 0.5, 0.42, 0.424, 0.15, 0.15, POOL, X.water, 16);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      for (let k = 0; k < 5; k++) m.ball(0.5 + Math.cos(a) * (0.17 + k * 0.018), 0.5 + Math.sin(a) * (0.17 + k * 0.018), 0.4 - k * k * 0.017, 0.013, '#dff5fc', { sides: 5, rings: 3, material: X.glow });
    }
    m.box(0.09, 0.09, 0.91, 0.91, 0.76, 0.82, WHITE, X.plain);
    hip(m, 0.04, 0.04, 0.96, 0.96, 0.82, 0.3, SLATE);
    m.ball(0.5, 0.5, 1.14, 0.035, GOLD);
  }],
  prefecture: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#c9b78f', X.stone);
    m.box(0.26, 0.16, 0.94, 0.76, 0, 0.56, '#ecd9b2');
    m.box(0.255, 0.155, 0.945, 0.765, 0, 0.09, '#4f6a86', X.stone);
    m.box(0.23, 0.13, 0.97, 0.79, 0.54, 0.6, MASONRY, X.stone);
    crown(m, 0.23, 0.13, 0.97, 0.79, 0.6);
    m.opening('front', 0.5, 0.2, 0, 0.36, 0.765, WOOD, true);
    for (const u of [0.38, 0.84]) shield(m, u, 0.76, 0.32, '#4f6a86');
    m.windows(0.26, 0.16, 0.94, 0.76, 0.24, 0.38, 2, ['left', 'right', 'back']);
    m.box(0.05, 0.05, 0.42, 0.42, 0, 1.1, '#e0c79c');
    m.windows(0.05, 0.05, 0.42, 0.42, 0.78, 0.94, 2.5, ['front', 'back', 'left', 'right'], 0.08);
    m.box(0.02, 0.02, 0.45, 0.45, 1.08, 1.15, MASONRY, X.stone);
    crown(m, 0.02, 0.02, 0.45, 0.45, 1.15);
    for (const u of [0.44, 0.76]) {
      m.round(u, 0.86, 0, 0.3, 0.012, 0.016, WOOD, X.wood, 6);
      m.round(u, 0.86, 0.3, 0.42, 0.035, 0, '#ff9d3a', X.glow, 6);
    }
  }],
  engineer: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#c6b288', X.soil);
    m.box(0.06, 0.08, 0.62, 0.62, 0, 0.46, '#e2c99a', X.wood);
    m.opening('front', 0.22, 0.22, 0, 0.32, 0.62, DARK);
    m.windows(0.06, 0.08, 0.62, 0.62, 0.22, 0.34, 2, ['left', 'right', 'back']);
    m.gable(0.06, 0.08, 0.62, 0.62, 0.46, 0.26, { color: '#b98d52', material: X.thatch, wall: '#e2c99a', over: 0.07 });
    crane(m, 0.86, 0.36, 0.78);
    block(m, 0.1, 0.76, 0, 0.18, 0.13, 0.12);
    block(m, 0.32, 0.78, 0, 0.18, 0.13, 0.12);
    block(m, 0.21, 0.77, 0.12, 0.18, 0.13, 0.12);
    for (let i = 0; i < 3; i++) m.box(0.6 + i * 0.05, 0.72, 0.635 + i * 0.05, 0.98, 0.01, 0.045, '#a9764a', X.wood);
  }],
  doctor: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#cfc3a0', X.stone);
    m.box(0.07, 0.08, 0.93, 0.6, 0, 0.56, LIME);
    m.box(0.065, 0.075, 0.935, 0.605, 0, 0.09, '#5c8a56', X.stone);
    m.opening('front', 0.42, 0.16, 0, 0.32, 0.605, WOOD);
    for (const u of [0.18, 0.72]) m.opening('front', u, 0.1, 0.24, 0.4, 0.6);
    m.windows(0.07, 0.08, 0.93, 0.6, 0.24, 0.4, 2, ['left', 'right', 'back']);
    m.gable(0.07, 0.08, 0.93, 0.6, 0.56, 0.26, { color: GREEN, wall: LIME });
    m.face([[0.34, 0.6, 0.42], [0.66, 0.6, 0.42], [0.66, 0.76, 0.36], [0.34, 0.76, 0.36]], [0, 0.4, 1], '#f4ecd8');
    m.box(0.06, 0.72, 0.38, 0.95, 0, 0.03, '#7b5a34', X.soil);
    for (let i = 0; i < 9; i++) m.ball(0.12 + (i % 3) * 0.1, 0.76 + Math.floor(i / 3) * 0.07, 0.06, 0.035, i % 2 ? '#5f8f44' : '#7fae5a', { sides: 6, rings: 4, material: X.leaves });
    m.box(0.52, 0.86, 0.74, 0.93, 0.05, 0.08, '#a9764a', X.wood);
    for (const u of [0.54, 0.7]) m.box(u, 0.87, u + 0.02, 0.92, 0, 0.05, WOOD, X.wood);
    staff(m, 0.88, 0.86);
  }],
  hospital: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#d8cdae', X.stone);
    m.box(0.06, 0.06, 1.94, 0.68, 0, 0.98, LIME);
    m.box(0.055, 0.055, 1.945, 0.685, 0.46, 0.52, '#5c8a56', X.plain);
    m.windows(0.06, 0.06, 1.94, 0.68, 0.62, 0.82, 3, ['front', 'back', 'left', 'right'], 0.11);
    m.windows(0.06, 0.06, 1.94, 0.68, 0.16, 0.36, 3, ['back', 'left', 'right'], 0.11);
    m.gable(0.06, 0.06, 1.94, 0.68, 0.98, 0.28, { color: GREEN, wall: LIME });
    for (const [u, side] of [[0.06, 'right'], [1.5, 'left']]) {
      m.box(u, 0.68, u + 0.44, 1.92, 0, 0.5, LIME);
      m.windows(u, 0.8, u + 0.44, 1.92, 0.18, 0.36, 3, [side, side === 'left' ? 'right' : 'left'], 0.11);
      m.opening('front', u + 0.14, 0.16, 0, 0.32, 1.92, WOOD);
      m.gable(u, 0.6, u + 0.44, 1.92, 0.5, 0.2, { along: 'v', color: GREEN, wall: LIME });
    }
    m.flat(0.52, 0.92, 1.48, 1.96, 0.012, '#8fb35c', X.grass);
    m.flat(0.92, 0.7, 1.08, 1.98, 0.016, '#e6dabb', X.stone);
    m.opening('front', 0.9, 0.2, 0, 0.4, 0.685, WOOD);
    for (const u of [0.62, 0.84, 1.16, 1.38]) m.column(u, 0.88, 0, 0.42, 0.028);
    m.box(0.52, 0.68, 1.48, 0.92, 0.42, 0.47, WHITE, X.plain);
    m.round(1, 1.36, 0, 0.1, 0.17, 0.17, '#e9e0c8', X.stone, 14);
    m.round(1, 1.36, 0.1, 0.104, 0.14, 0.14, POOL, X.water, 14);
    for (const u of [0.68, 1.32]) for (const v of [1.12, 1.62]) for (let i = 0; i < 6; i++) m.ball(u - 0.09 + (i % 3) * 0.09, v + Math.floor(i / 3) * 0.1, 0.05, 0.05, i % 2 ? '#5f8f44' : '#7fae5a', { sides: 6, rings: 4, material: X.leaves });
    for (const u of [0.6, 1.4]) staff(m, u, 1.9, 0.72);
  }],
  olivegrove: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#b59a5c', X.soil);
    m.box(0.08, 0.08, 0.64, 0.5, 0, 0.32, '#e2d3ac');
    m.opening('front', 0.28, 0.15, 0, 0.25, 0.5, WOOD);
    m.gable(0.08, 0.08, 0.64, 0.5, 0.32, 0.2, { wall: '#e2d3ac' });
    for (const [u, v, k] of [[1.1, 0.34, 1.1], [1.66, 0.36, 1], [0.38, 1.02, 1.05], [1, 1, 1.1], [1.62, 1.02, 1], [0.4, 1.64, 1], [1.02, 1.62, 1.05], [1.66, 1.66, 1.1]]) {
      m.tree(u, v, 2, k);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26;
        m.ball(u + Math.cos(a) * 0.2 * k, v + Math.sin(a) * 0.19 * k, (0.4 + noise(i, u) * 0.15) * k, 0.014, i % 3 ? '#3a3f26' : '#6b4a63', { sides: 5, rings: 3 });
      }
    }
    for (const [u, v] of [[0.72, 1.32], [1.34, 1.34]]) {
      m.round(u, v, 0, 0.1, 0.05, 0.07, '#a97c4a', X.wood, 9);
      m.round(u, v, 0.1, 0.115, 0.065, 0.03, '#4b5230', X.plain, 9);
    }
  }],
  oilpress: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#c2ad84', X.stone);
    m.box(0.05, 0.05, 0.95, 0.48, 0, 0.5, '#e8d8ae');
    m.opening('front', 0.14, 0.17, 0, 0.32, 0.48, WOOD);
    m.opening('front', 0.7, 0.12, 0.22, 0.36, 0.48);
    m.windows(0.05, 0.05, 0.95, 0.48, 0.22, 0.36, 2, ['left', 'right', 'back']);
    m.gable(0.05, 0.05, 0.95, 0.48, 0.5, 0.24, { wall: '#e8d8ae' });
    m.round(0.62, 0.74, 0, 0.14, 0.23, 0.23, '#a59d8e', X.stone, 16);
    m.round(0.62, 0.74, 0.14, 0.145, 0.18, 0.18, '#5d6a34', X.plain, 16);
    m.box(0.605, 0.725, 0.635, 0.755, 0.14, 0.46, WOOD, X.wood);
    m.box(0.36, 0.73, 0.88, 0.75, 0.25, 0.275, WOOD, X.wood);
    // Aufrechter Mahlstein aus zwölf Keilen
    for (let i = 0; i < 12; i++) {
      const [a, b] = [(i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2];
      const [p, q] = [[0.74 + Math.cos(a) * 0.12, 0.26 + Math.sin(a) * 0.12], [0.74 + Math.cos(b) * 0.12, 0.26 + Math.sin(b) * 0.12]];
      for (const [v, side] of [[0.7, -1], [0.78, 1]]) m.face([[0.74, v, 0.26], [p[0], v, p[1]], [q[0], v, q[1]]], [0, side, 0], '#d2cbbc', X.plain);
      m.face([[p[0], 0.7, p[1]], [q[0], 0.7, q[1]], [q[0], 0.78, q[1]], [p[0], 0.78, p[1]]], [Math.cos(a), 0, Math.sin(a)], '#b3ab9b', X.plain);
    }
    for (const [u, v] of [[0.12, 0.64], [0.2, 0.74], [0.12, 0.84], [0.26, 0.9]]) m.amphora(u, v, 0, 1.1);
  }],
  vineyard: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#a07a48', X.soil);
    m.box(0.08, 0.08, 0.68, 0.54, 0, 0.36, '#ead8b0');
    m.opening('front', 0.3, 0.16, 0, 0.27, 0.54, WOOD);
    m.gable(0.08, 0.08, 0.68, 0.54, 0.36, 0.22, { wall: '#ead8b0' });
    for (let v = 0.2; v < 2; v += 0.29) {
      const from = v < 0.78 ? 0.86 : 0.1;
      for (let u = from; u < 1.96; u += 0.35) m.round(u, v, 0, 0.32, 0.014, 0.012, WOOD, X.wood, 5);
      m.box(from, v - 0.005, 1.9, v + 0.005, 0.27, 0.28, WOOD, X.wood);
      for (let u = from + 0.06; u < 1.9; u += 0.13) {
        m.ball(u, v + (noise(u, v) - 0.5) * 0.05, 0.2 + noise(v, u) * 0.06, 0.078, ['#5f8f3c', '#76a64a', '#4d7a32'][Math.floor(noise(u, v + 1) * 3)], { sides: 6, rings: 3, material: X.leaves });
        if (noise(u + 2, v) > 0.5) for (const [d, z] of [[-0.012, 0.13], [0.014, 0.13], [0, 0.105]]) m.ball(u + d, v + 0.055, z, 0.017, '#6a3570', { sides: 5, rings: 3 });
      }
    }
  }],
  winery: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#c4ae88', X.stone);
    m.box(0.05, 0.05, 0.95, 0.5, 0, 0.54, '#ecd2bd');
    m.box(0.045, 0.045, 0.955, 0.505, 0, 0.09, PURPLE, X.stone);
    m.opening('front', 0.36, 0.22, 0, 0.32, 0.505, WOOD, true);
    m.windows(0.05, 0.05, 0.95, 0.5, 0.26, 0.4, 2, ['left', 'right', 'back']);
    m.gable(0.05, 0.05, 0.95, 0.5, 0.54, 0.26, { wall: '#ecd2bd' });
    m.round(0.7, 0.74, 0, 0.2, 0.18, 0.2, '#8f6539', X.wood, 16);
    m.round(0.7, 0.74, 0.2, 0.204, 0.17, 0.17, '#6a2f5c', X.plain, 16);
    for (let i = 0; i < 22; i++) {
      const a = noise(i, 1) * 6.3;
      const r = Math.sqrt(noise(i, 2)) * 0.15;
      m.ball(0.7 + Math.cos(a) * r, 0.74 + Math.sin(a) * r, 0.205, 0.022, i % 2 ? '#8b4d86' : '#54294d', { sides: 5, rings: 3 });
    }
    for (const [u, v] of [[0.12, 0.62], [0.27, 0.66], [0.14, 0.82], [0.3, 0.86]]) barrel(m, u, v);
  }],
  school: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#d2c49e', X.stone);
    m.box(0.04, 0.05, 0.96, 0.46, 0, 0.55, '#f6e6c0');
    m.opening('front', 0.1, 0.13, 0, 0.32, 0.46, WOOD);
    m.opening('front', 0.34, 0.4, 0.2, 0.42, 0.46, '#3e5a4a');
    for (const [i, z] of [[0, 0.37], [1, 0.31], [2, 0.25]]) m.box(0.39, 0.472, 0.66 - i * 0.05, 0.476, z, z + 0.012, '#f4ecd8', X.plain);
    m.windows(0.04, 0.05, 0.96, 0.46, 0.26, 0.42, 2, ['left', 'right', 'back']);
    for (const u of [0.08, 0.36, 0.64, 0.92]) m.column(u, 0.64, 0, 0.44, 0.026);
    m.box(0.02, 0.44, 0.98, 0.68, 0.44, 0.49, WHITE, X.plain);
    m.gable(0.04, 0.05, 0.96, 0.66, 0.56, 0.24, { color: SLATE, wall: '#f6e6c0' });
    for (const u of [0.12, 0.52]) {
      for (const v of [0.76, 0.9]) {
        m.box(u, v, u + 0.28, v + 0.055, 0.05, 0.075, '#a9764a', X.wood);
        for (const d of [0.02, 0.24]) m.box(u + d, v + 0.01, u + d + 0.02, v + 0.045, 0, 0.05, WOOD, X.wood);
        m.box(u + 0.09, v + 0.01, u + 0.16, v + 0.045, 0.075, 0.085, '#e8d9b0', X.plain);
      }
    }
    m.tree(0.92, 0.84, 1, 0.55);
  }],
  library: [2, (m) => {
    m.box(0.04, 0.04, 1.96, 1.74, 0, 0.1, STONE, X.stone);
    m.box(0.8, 1.74, 1.2, 1.84, 0, 0.05, STONE, X.stone);
    m.box(0.16, 0.14, 1.84, 1.26, 0.1, 1.2, '#f3e6c8');
    m.box(0.155, 0.135, 1.845, 1.265, 0.66, 0.72, SLATE, X.plain);
    m.windows(0.16, 0.14, 1.84, 1.26, 0.82, 1.06, 2.6, ['front', 'back', 'left', 'right'], 0.15);
    m.windows(0.16, 0.14, 1.84, 1.26, 0.24, 0.5, 2.6, ['back', 'left', 'right'], 0.15);
    m.opening('front', 0.86, 0.28, 0.1, 0.56, 1.265, WOOD, true);
    for (const u of [0.28, 1.36]) {
      m.opening('front', u, 0.36, 0.16, 0.56, 1.26, '#5b3b22');
      for (let i = 0; i < 15; i++) m.ball(u + 0.05 + (i % 5) * 0.065, 1.275, 0.22 + Math.floor(i / 5) * 0.12, 0.024, i % 3 ? '#efe2c0' : '#d9b978', { sides: 6, rings: 4 });
    }
    m.gable(0.16, 0.14, 1.84, 1.26, 1.2, 0.36, { color: SLATE, wall: '#f3e6c8', over: 0.08 });
    for (const u of [0.22, 0.6, 1.4, 1.78]) m.column(u, 1.58, 0.1, 0.62, 0.04);
    m.box(0.12, 1.26, 1.88, 1.66, 0.62, 0.69, WHITE, X.plain);
    m.gable(0.66, 1.26, 1.34, 1.66, 0.69, 0.2, { along: 'v', color: SLATE, wall: MARBLE, over: 0.03 });
    m.ball(1, 1.665, 0.77, 0.04, GOLD);
    for (const u of [0.4, 1.6]) {                // Lesende auf Sockeln
      m.box(u - 0.08, 1.76, u + 0.08, 1.92, 0, 0.18, STONE, X.stone);
      m.round(u, 1.84, 0.18, 0.4, 0.065, 0.035, WHITE, X.plain, 9);
      m.ball(u, 1.84, 0.45, 0.04, WHITE);
      m.box(u - 0.05, 1.89, u + 0.05, 1.92, 0.3, 0.33, WHITE, X.plain);
    }
    for (const u of [0.12, 1.88]) m.tree(u, 1.86, 1, 0.68);
  }],
  barracks: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#c4b07e', X.soil);
    m.box(0.12, 0.12, 1.88, 0.76, 0, 0.6, '#e6c79c');
    m.box(0.115, 0.115, 1.885, 0.765, 0, 0.1, RED, X.stone);
    m.opening('front', 0.88, 0.24, 0, 0.4, 0.765, WOOD, true);
    for (const u of [0.24, 0.52, 1.34, 1.62]) m.opening('front', u, 0.12, 0.26, 0.42, 0.76);
    for (const u of [0.45, 0.77, 1.23, 1.55]) shield(m, u, 0.76, 0.34);
    m.windows(0.12, 0.12, 1.88, 0.76, 0.26, 0.42, 2, ['left', 'right', 'back'], 0.12);
    m.gable(0.12, 0.12, 1.88, 0.76, 0.6, 0.3, { wall: '#e6c79c', over: 0.07 });
    const fence = (u0, v0, u1, v1, n) => {
      for (let i = 0; i <= n; i++) {
        const [u, v] = [u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n];
        const h = 0.34 + noise(i, u0) * 0.04;
        m.round(u, v, 0, h, 0.034, 0.032, i % 2 ? '#8b6238' : '#7a5430', X.wood, 6);
        m.round(u, v, h, h + 0.07, 0.032, 0, '#9a7040', X.wood, 6);
      }
    };
    fence(0.04, 0.8, 0.04, 1.96, 16);
    fence(1.96, 0.8, 1.96, 1.96, 16);
    fence(0.1, 1.96, 0.66, 1.96, 8);
    fence(1.34, 1.96, 1.9, 1.96, 8);
    for (const u of [0.62, 1.38]) {
      m.round(u, 1.9, 0, 0.92, 0.014, 0.012, WOOD, X.wood, 6);
      m.box(u, 1.895, u + 0.2, 1.905, 0.74, 0.9, RED, X.plain);
      m.ball(u, 1.9, 0.94, 0.025, GOLD);
    }
    for (const [u, v] of [[0.4, 1.2], [1.6, 1.24]]) {
      m.round(u, v, 0, 0.4, 0.016, 0.016, WOOD, X.wood, 6);
      m.box(u - 0.15, v - 0.012, u + 0.15, v + 0.012, 0.3, 0.325, WOOD, X.wood);
      m.round(u, v, 0.14, 0.36, 0.05, 0.075, '#d9b84e', X.thatch, 9);
      m.ball(u, v, 0.43, 0.05, '#d9b84e', { material: X.thatch });
    }
    for (let i = 0; i < 4; i++) {
      m.round(0.9 + i * 0.07, 1.02, 0, 0.5, 0.008, 0.008, WOOD, X.wood, 5);
      m.round(0.9 + i * 0.07, 1.02, 0.5, 0.58, 0.018, 0, '#d5d8d8', X.plain, 5);
    }
    m.box(0.86, 1.005, 1.15, 1.035, 0.26, 0.285, WOOD, X.wood);
  }],
  senate: [3, (m) => {
    m.flat(0, 0, 3, 3, 0.01, '#ddd2b4', X.stone);
    for (let i = 0; i < 4; i++) m.box(0.1 + i * 0.045, 0.1, 2.9 - i * 0.045, 2.5 - i * 0.08, i * 0.07, (i + 1) * 0.07, WHITE, X.stone);
    m.box(0.52, 0.42, 2.48, 1.72, 0.28, 1.34, '#f3e4c6');
    m.opening('front', 1.26, 0.48, 0.28, 0.96, 1.72, '#6d2c20');
    m.box(1.495, 1.734, 1.505, 1.738, 0.28, 0.96, '#3a1510', X.plain);
    for (const u of [0.72, 2.06]) {
      m.opening('front', u, 0.22, 0.42, 0.86, 1.72, '#8f8162', true);
      m.round(u + 0.11, 1.75, 0.42, 0.72, 0.06, 0.035, WHITE, X.plain, 9);
      m.ball(u + 0.11, 1.75, 0.77, 0.04, WHITE);
    }
    for (const u of [1.02, 1.85]) banner(m, u, 1.72, 0.5, 1.14, 0.13, '#8b2f3f');
    m.windows(0.52, 0.42, 2.48, 1.72, 0.9, 1.14, 1.6, ['left', 'right', 'back'], 0.14);
    for (let i = 0; i < 8; i++) {
      m.column(0.32 + i * 0.337, 2.08, 0.28, 1.34, 0.055);
      m.column(0.32 + i * 0.337, 0.24, 0.28, 1.34, 0.055);
    }
    for (let i = 1; i < 6; i++) for (const u of [0.32, 2.68]) m.column(u, 0.24 + i * 0.307, 0.28, 1.34, 0.055);
    m.box(0.2, 0.12, 2.8, 2.2, 1.34, 1.5, MARBLE, X.plain);
    m.box(0.19, 0.11, 2.81, 2.21, 1.4, 1.43, GOLD, X.plain);
    m.gable(0.2, 0.12, 2.8, 2.2, 1.5, 0.56, { along: 'v', wall: '#f0e0bc', over: 0.08 });
    for (let i = 0; i < 16; i++) {               // Lorbeerkranz im Giebel
      const a = (i / 16) * Math.PI * 2;
      m.ball(1.5 + Math.cos(a) * 0.17, 2.21, 1.73 + Math.sin(a) * 0.17, 0.035, i % 2 ? '#5f8f44' : '#76a64a', { sides: 6, rings: 4 });
    }
    m.ball(1.5, 2.21, 1.73, 0.06, GOLD);
    m.round(1.5, 2.24, 2.06, 2.34, 0.06, 0.02, GOLD, X.plain, 8);
    m.ball(1.5, 2.24, 2.38, 0.045, '#ffe07a');
    for (const u of [0.44, 2.56]) {
      m.box(u - 0.12, 2.6, u + 0.12, 2.84, 0, 0.3, STONE, X.stone);
      m.round(u, 2.72, 0.3, 0.38, 0.05, 0.13, '#a3762a', X.plain, 12);
      m.round(u, 2.72, 0.37, 0.62, 0.09, 0, '#ff9d3a', X.glow, 8);
      m.round(u + 0.02, 2.74, 0.37, 0.52, 0.05, 0, '#ffd766', X.glow, 7);
    }
    for (const u of [0.12, 2.88]) m.tree(u, 2.86, 1, 0.8);
  }],
  rubble: [1, (m) => {
    m.flat(0.03, 0.03, 0.97, 0.97, 0.008, '#a89b7e', X.soil);
    [0.5, 0.36, 0.42, 0.18, 0.1].forEach((h, i) => m.box(0.1 + i * 0.13, 0.1, 0.23 + i * 0.13, 0.17, 0, h, '#e2d3ac'));
    [0.4, 0.22, 0.28, 0.08].forEach((h, i) => m.box(0.1, 0.17 + i * 0.14, 0.17, 0.31 + i * 0.14, 0, h, WALL));
    for (let i = 0; i < 26; i++) {
      const a = noise(i, 4) * Math.PI * 2;
      const r = 0.36 * Math.sqrt(noise(i, 5));
      const s = 0.05 + noise(i, 6) * 0.07;
      const z = Math.max(0, 0.2 - r * 0.55) * (i % 2);
      const [u, v] = [0.53 + Math.cos(a) * r, 0.55 + Math.sin(a) * r];
      m.box(u - s, v - s * 0.7, u + s, v + s * 0.7, 0, z + s * 1.1, i % 4 === 0 ? ROOF : i % 4 === 1 ? MASONRY : '#eee3c6', X.stone);
    }
    // Säulentrommeln
    for (let i = 0; i < 4; i++) m.round(0.2 + i * 0.16, 0.88 - (i % 2) * 0.04, 0, i % 3 ? 0.07 : 0.14, 0.062, 0.06, WHITE, X.plain, 10);
  }],
};
for (let level = 0; level <= 4; level++) CITY_MODELS[`monument${level}`] = [3, (m) => monument(m, level)];

// --- Hausstufen 7 bis 9 ------------------------------------------------------------------

export const MANSIONS = [
  /** Residenz: drei Geschosse mit Dachgarten. */
  (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#ddd0ae', X.stone);
    m.box(0.04, 0.04, 0.96, 0.52, 0, 1.2, '#f3d5a4');
    for (const z of [0.4, 0.8]) m.box(0.035, 0.035, 0.965, 0.525, z, z + 0.04, MARBLE, X.plain);
    for (const z of [0.52, 0.93]) m.windows(0.04, 0.04, 0.96, 0.52, z, z + 0.18, 4.4, ['front', 'back', 'left', 'right'], 0.09);
    m.windows(0.04, 0.04, 0.96, 0.52, 0.14, 0.32, 4.4, ['back', 'left', 'right'], 0.09);
    m.box(0.01, 0.01, 0.99, 0.55, 1.18, 1.25, MARBLE, X.plain);
    for (const u of [0.07, 0.5, 0.93]) for (const v of [0.08, 0.48]) m.round(u, v, 1.25, 1.52, 0.014, 0.014, WOOD, X.wood, 5);
    for (const v of [0.08, 0.48]) m.box(0.04, v - 0.012, 0.96, v + 0.012, 1.52, 1.545, WOOD, X.wood);
    for (let i = 0; i < 16; i++) m.ball(0.08 + (i % 8) * 0.12, 0.13 + Math.floor(i / 8) * 0.28 + noise(i, 2) * 0.08, 1.55, 0.085, ['#5f8f3c', '#76a64a', '#4d7a32'][i % 3], { sides: 7, rings: 4, k: 0.6, material: X.leaves });
    m.box(0.04, 0.52, 0.3, 0.96, 0, 0.4, '#f3d5a4');
    m.box(0.02, 0.52, 0.32, 0.98, 0.4, 0.44, ROOF, X.tiles);
    m.opening('front', 0.1, 0.14, 0, 0.29, 0.96, WOOD);
    m.opening('front', 0.5, 0.2, 0, 0.32, 0.525, WOOD, true);
    m.tree(0.72, 0.72, 2, 0.6);
    for (const u of [0.38, 0.58, 0.78, 0.96]) m.column(u, 0.95, 0, 0.38, 0.024);
    m.box(0.32, 0.91, 0.99, 0.99, 0.38, 0.43, WHITE, X.plain);
    for (const u of [0.48, 0.88]) m.ball(u, 0.97, 0.33, 0.028, '#ffd766', { material: X.glow, sides: 7 });
  },
  /** Stadtpalast: zwei Türme, Loggia und Springbrunnen. */
  (m) => {
    m.box(0, 0, 1, 1, 0, 0.07, '#e9dfc6', X.stone);
    for (const u of [0.04, 0.66]) {
      m.box(u, 0.08, u + 0.3, 0.44, 0.07, 1.38, MARBLE);
      for (const z of [0.3, 0.68, 1.06]) m.windows(u, 0.08, u + 0.3, 0.44, z, z + 0.19, 3, ['front', 'back', 'left', 'right'], 0.1);
      m.box(u - 0.02, 0.06, u + 0.32, 0.46, 1.36, 1.41, GOLD, X.plain);
      hip(m, u - 0.05, 0.03, u + 0.35, 0.49, 1.41, 0.3, SLATE);
      m.ball(u + 0.15, 0.26, 1.73, 0.03, GOLD);
    }
    m.box(0.34, 0.1, 0.66, 0.52, 0.07, 1.04, '#f8ecd0');
    m.windows(0.34, 0.1, 0.66, 0.52, 0.72, 0.92, 6, ['front', 'back'], 0.09);
    m.gable(0.34, 0.1, 0.66, 0.52, 1.04, 0.2, { along: 'v', color: SLATE, wall: '#f8ecd0', over: 0.03 });
    m.opening('front', 0.42, 0.16, 0.07, 0.42, 0.525, WOOD, true);
    for (const u of [0.07, 0.29, 0.71, 0.93]) m.column(u, 0.64, 0.07, 0.5, 0.026);
    m.box(0.03, 0.44, 0.97, 0.69, 0.5, 0.56, WHITE, X.plain);
    m.box(0.025, 0.685, 0.975, 0.695, 0.52, 0.54, GOLD, X.plain);
    m.round(0.5, 0.84, 0.07, 0.14, 0.13, 0.13, WHITE, X.stone, 14);
    m.round(0.5, 0.84, 0.14, 0.144, 0.11, 0.11, POOL, X.water, 14);
    m.round(0.5, 0.84, 0.14, 0.3, 0.02, 0.012, '#dff5fc', X.glow, 7);
    for (let i = 0; i < 24; i++) {
      const a = (i % 6) * 1.047;
      const k = Math.floor(i / 6) / 3;
      m.ball(0.5 + Math.cos(a) * (0.02 + k * 0.07), 0.84 + Math.sin(a) * (0.02 + k * 0.07), 0.3 + k * 0.03 - k * k * 0.17, 0.011, '#dff5fc', { sides: 5, rings: 3, material: X.glow });
    }
    for (const u of [0.14, 0.86]) {
      m.box(u - 0.11, 0.75, u + 0.11, 0.94, 0.07, 0.09, '#7fa24c', X.grass);
      m.tree(u, 0.84, 1, 0.55);
    }
  },
  /** Patrizierpalast: Marmor, Purpur und Gold unter einer großen Kuppel. */
  (m) => {
    m.box(0, 0, 1, 1, 0, 0.08, '#efe6cd', X.stone);
    m.box(0.02, 0.02, 0.98, 0.98, 0.08, 0.11, GOLD, X.plain);
    m.box(0.03, 0.03, 0.97, 0.97, 0.11, 0.14, MARBLE, X.stone);
    m.box(0.05, 0.05, 0.95, 0.64, 0.14, 0.88, '#fffaf0');
    m.windows(0.05, 0.05, 0.95, 0.64, 0.56, 0.76, 3.6, ['back', 'left', 'right'], 0.09);
    m.windows(0.05, 0.05, 0.95, 0.64, 0.24, 0.44, 3.6, ['back', 'left', 'right'], 0.09);
    for (const u of [0.08, 0.81]) {
      m.opening('front', u, 0.11, 0.54, 0.76, 0.64);
      banner(m, u, 0.65, 0.22, 0.46, 0.11, PURPLE);
    }
    m.box(0.02, 0.02, 0.98, 0.67, 0.87, 0.93, GOLD, X.plain);
    m.box(0.2, 0.06, 0.8, 0.56, 0.93, 1.18, '#fffaf0');
    m.windows(0.2, 0.06, 0.8, 0.56, 0.98, 1.12, 5, ['front', 'back', 'left', 'right'], 0.07);
    m.box(0.17, 0.03, 0.83, 0.59, 1.17, 1.22, GOLD, X.plain);
    m.round(0.5, 0.31, 1.22, 1.29, 0.25, 0.25, WHITE, X.plain, 18);
    m.ball(0.5, 0.31, 1.29, 0.25, PURPLE, { half: true, sides: 18, rings: 7 });
    m.round(0.5, 0.31, 1.53, 1.64, 0.03, 0.01, GOLD, X.plain, 7);
    m.ball(0.5, 0.31, 1.66, 0.028, '#ffe07a');
    for (const u of [0.1, 0.9]) m.ball(u, 0.55, 0.93, 0.08, GOLD, { half: true, sides: 12 });
    m.opening('front', 0.41, 0.18, 0.14, 0.5, 0.64, '#54294d');
    for (const u of [0.24, 0.41, 0.59, 0.76]) m.column(u, 0.86, 0.14, 0.62, 0.028);
    m.box(0.18, 0.62, 0.82, 0.91, 0.62, 0.68, WHITE, X.plain);
    m.gable(0.18, 0.62, 0.82, 0.91, 0.68, 0.17, { along: 'v', color: PURPLE, wall: '#fffaf0', over: 0.03 });
    m.ball(0.5, 0.915, 0.74, 0.034, GOLD);
    for (const u of [0.09, 0.91]) {
      m.box(u - 0.05, 0.82, u + 0.05, 0.92, 0.14, 0.26, WHITE, X.stone);
      m.round(u, 0.87, 0.26, 0.42, 0.04, 0.02, '#e0b03c', X.plain, 8);
      m.ball(u, 0.87, 0.46, 0.028, '#ffe07a');
    }
  },
];
