// Colonia Aurelia – Grafiken der Bauten aus „Ausbau 3, Teil B“. Nur Zeichenbefehle.
//
//   CITY[type](c, opts)     ein Gebäude, Ursprung an seiner hinteren Ecke
//       links               Leitungen und Mauern: Bitmaske der Anschlüsse (1 N, 2 O, 4 S, 8 W)
//       across              nur kombinierte Bauteile: 'u' oder 'v', Richtung der Straße (crossing, gate);
//                           bei wallduct die Bitmaske der Leitung
//       level, busy         Monument: fertige Abschnitte, Gerüst und Kran
//       seed                Schutt: eine von vier Formen
//   MANSIONS[level](c)      Hausstufen 7 bis 9
//   cracks(c, span, high)   Risse auf allem, was schon gemalt ist
// Aufgerufen wird alles über building() in sprites.js.

import {
  TAU, P, noise, poly, line, oval, flat, shade, box, opening, TILE, WOODROOF, gable, column, amphora, sack, tree,
  dome, plot,
} from './iso.js';

const STONE = ['#e2d6b8', '#bcae8c', '#efe6cd'];
const MARBLE = ['#f8f1de', '#d6c9a8', '#fffaf0'];
const WALL = ['#cdbb93', '#a3916b', '#ddcda8'];
const SLATE = ['#4f8c92', '#38696f', '#2f585d'];
const GREEN = ['#6f9a55', '#4f7a3c', '#41672f'];
const PURPLE = ['#8b4d86', '#68345f', '#54294d'];
const GOLD = '#e8c45a';

// --- Kleinteile -----------------------------------------------------------------

/** Senkrecht hängendes Tuch auf der linken Seite. */
const banner = (c, u, v, z, w, h, color) => {
  poly(c, [P(u, v, z), P(u + w, v, z), P(u + w, v, z - h), P(u + w / 2, v, z - h - 0.07), P(u, v, z - h)], color, 'rgba(50,20,5,.5)');
  oval(c, ...P(u + w / 2, v, z - h * 0.5), w * 14, w * 14, GOLD);
};

/** Äskulapstab: das Zeichen von Arzt und Hospital. */
function staff(c, u, v, z, s = 1) {
  const [x, y] = P(u, v, z);
  line(c, [[x, y], [x, y - 34 * s]], '#7a5630', 3.4 * s);
  oval(c, x, y - 35 * s, 3 * s, 3 * s, GOLD);
  c.beginPath();
  c.moveTo(x - 5 * s, y - 4 * s);
  for (let i = 0; i < 3; i++) {
    const side = i % 2 ? -1 : 1;
    c.quadraticCurveTo(x + 9 * s * side, y - (9 + i * 8) * s, x, y - (13 + i * 8) * s);
  }
  c.strokeStyle = '#3f7a3c';
  c.lineWidth = 3 * s;
  c.stroke();
  oval(c, x + 2 * s, y - 30 * s, 2.6 * s, 2 * s, '#3f7a3c');
}

function flag(c, u, v, z, h, color) {
  const [x, y] = P(u, v, z);
  line(c, [[x, y], [x, y - h]], '#6b4a2b', 2.4);
  oval(c, x, y - h, 2.4, 2.4, GOLD);
  poly(c, [[x, y - h + 2], [x + 17, y - h + 5], [x + 15, y - h + 10], [x + 17, y - h + 15], [x, y - h + 13]], color, 'rgba(50,20,5,.4)');
}

/** Hängender Schild an der linken Wand. */
function shield(c, u, v, z, color = '#a8392a') {
  const [x, y] = P(u, v, z);
  c.beginPath();
  c.ellipse(x, y, 5.4, 8.4, 0.12, 0, TAU);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = GOLD;
  c.lineWidth = 1.6;
  c.stroke();
  oval(c, x, y, 1.9, 2.3, GOLD);
}

function barrel(c, u, v, z = 0, s = 1) {
  const [x, y] = P(u, v, z);
  oval(c, x + 2, y, 9 * s, 4 * s, 'rgba(40,20,5,.25)');
  oval(c, x, y - 7 * s, 7.4 * s, 8.4 * s, '#9a6a3a');
  oval(c, x - 2 * s, y - 8 * s, 2 * s, 6 * s, '#b98852');
  for (const d of [-11, -4]) line(c, [[x - 6.4 * s, y + d * s], [x + 6.4 * s, y + d * s]], '#4a3a2c', 1.5);
  oval(c, x, y - 14 * s, 5 * s, 2.3 * s, '#c79a64');
}

function stone(c, u, v, w, d, z, h) {
  box(c, u, v, u + w, v + d, z, z + h, '#ddd0b0', '#b5a684', '#f0e7cf');
}

/** Hölzerner Tretkran, Ausleger nach links. */
function crane(c, u, v, z, s = 1) {
  const [x, y] = P(u, v, z);
  line(c, [[x - 9 * s, y], [x, y - 54 * s]], '#6b4a2b', 4.4 * s);
  line(c, [[x + 9 * s, y], [x, y - 54 * s]], '#7d5833', 4.4 * s);
  line(c, [[x + 6 * s, y - 42 * s], [x - 32 * s, y - 62 * s]], '#8b6238', 4 * s);
  line(c, [[x - 32 * s, y - 62 * s], [x - 32 * s, y - 30 * s]], '#e6d8b4', 1.4);
  poly(c, [[x - 39 * s, y - 30 * s], [x - 25 * s, y - 30 * s], [x - 25 * s, y - 20 * s], [x - 39 * s, y - 20 * s]], '#e6dabb', '#8d7c5e');
  c.beginPath();
  c.arc(x + 3 * s, y - 14 * s, 9 * s, 0, TAU);
  c.strokeStyle = '#5a3d20';
  c.lineWidth = 2.6 * s;
  c.stroke();
}

/** Zinnenkranz um einen Quader; nur die beiden sichtbaren Seiten stehen vor dem Umgang. */
function battlements(c, u0, v0, u1, v1, z, [left, right, top] = WALL, h = 0.09) {
  const t = 0.07;
  const row = (length) => Math.max(2, Math.round(length / 0.19));
  const along = (at, fixed, horizontal, n, length) => {
    for (let i = 0; i < n; i++) {
      const a = at + (i * (length - 0.1)) / Math.max(1, n - 1);
      if (horizontal) box(c, a, fixed, a + 0.1, fixed + t, z, z + h, left, right, top);
      else box(c, fixed, a, fixed + t, a + 0.1, z, z + h, left, right, top);
    }
  };
  along(u0, v0, true, row(u1 - u0), u1 - u0);
  along(v0, u0, false, row(v1 - v0), v1 - v0);
  along(v0, u1 - t, false, row(v1 - v0), v1 - v0);
  along(u0, v1 - t, true, row(u1 - u0), u1 - u0);
}

// --- Leitungen und Mauern ----------------------------------------------------------

const [N, O, S, W] = [1, 2, 4, 8];
const DECK = 0.58;                // Unterkante der Rinne: Fuhrwerke und Fußgänger passen darunter
const [D0, D1] = [0.37, 0.63];
const WATER = '#58b3d2';

/** Bogenzwickel unter der Rinne: von der Säule bei a0 bis zum Scheitel bei a1. */
function spandrel(c, horizontal, a0, a1, edge, foot = 0.26) {
  const at = (a, z) => (horizontal ? P(a, edge, z) : P(edge, a, z));
  const points = [at(a0, foot)];
  for (let i = 1; i <= 7; i++) {
    const k = (i / 7) * (Math.PI / 2);
    points.push(at(a0 + (a1 - a0) * (1 - Math.cos(k)), foot + (DECK - 0.07 - foot) * Math.sin(k)));
  }
  points.push(at(a1, DECK + 0.02), at(a0, DECK + 0.02));
  poly(c, points, horizontal ? '#d9cba6' : '#b0a07b', 'rgba(60,35,15,.3)');
}

/** Rinne auf Bögen. pillar = false: liegt auf etwas anderem auf (Mauer, Straßenbogen). */
function duct(c, links, pillar = true) {
  const arms = links || (O | W);
  const [left, right, top] = STONE;
  const deck = (u0, v0, u1, v1) => box(c, u0, v0, u1, v1, DECK, DECK + 0.13, left, right, top);
  if (pillar) shade(c, 0.4, 0.4, 0.6, 0.6);
  // Die hinteren Arme zuerst, dann die Säule, dann die vorderen.
  if (arms & N) { if (pillar) spandrel(c, false, 0.4, 0, D1); deck(D0, 0, D1, D0); }
  if (arms & W) { if (pillar) spandrel(c, true, 0.4, 0, D1); deck(0, D0, D0, D1); }
  if (pillar) {
    box(c, 0.4, 0.4, 0.6, 0.6, 0, DECK, left, right);
    box(c, 0.36, 0.36, 0.64, 0.64, 0, 0.07, left, right, top);
  }
  deck(D0, D0, D1, D1);
  if (arms & O) { if (pillar) spandrel(c, true, 0.6, 1, D1); deck(D1, D0, 1, D1); }
  if (arms & S) { if (pillar) spandrel(c, false, 0.6, 1, D1); deck(D0, D1, D1, 1); }
  const z = DECK + 0.13;
  const [w0, w1] = [0.43, 0.57];
  flat(c, w0, w0, w1, w1, WATER, z);
  if (arms & N) flat(c, w0, 0, w1, w0, WATER, z);
  if (arms & S) flat(c, w0, w1, w1, 1, WATER, z);
  if (arms & W) flat(c, 0, w0, w0, w1, WATER, z);
  if (arms & O) flat(c, w1, w0, 1, w1, WATER, z);
}

const RAMPART = 0.46;
/** Mauerstück; Ecken, Enden und Kreuzungen bekommen einen Turm. */
function rampart(c, links, tower = null) {
  const arms = links || (O | W);
  const [a, b] = [0.34, 0.66];
  const [left, right, top] = WALL;
  const straight = arms === (O | W) || arms === (N | S);
  const piece = (u0, v0, u1, v1, horizontal) => {
    box(c, u0, v0, u1, v1, 0, RAMPART, left, right, top);
    const joints = 'rgba(95,72,40,.3)';
    for (const z of [0.15, 0.3]) {
      if (horizontal) line(c, [P(u0, v1, z), P(u1, v1, z)], joints, 1);
      else line(c, [P(u1, v0, z), P(u1, v1, z)], joints, 1);
    }
    const n = Math.max(1, Math.round((horizontal ? u1 - u0 : v1 - v0) / 0.2));
    for (const side of [0, 1]) {
      for (let i = 0; i < n; i++) {
        const k = (i + 0.25) / n;
        if (horizontal) {
          const u = u0 + (u1 - u0) * k;
          const v = side ? v1 - 0.07 : v0;
          box(c, u, v, u + 0.1, v + 0.07, RAMPART, RAMPART + 0.09, left, right, top);
        } else {
          const v = v0 + (v1 - v0) * k;
          const u = side ? u1 - 0.07 : u0;
          box(c, u, v, u + 0.07, v + 0.1, RAMPART, RAMPART + 0.09, left, right, top);
        }
      }
    }
  };
  if (straight) {
    if (arms & O) piece(0, a, 1, b, true);
    else piece(a, 0, b, 1, false);
    return;
  }
  if (arms & N) piece(a, 0, b, a, false);
  if (arms & W) piece(0, a, a, b, true);
  if (tower !== false) {
    shade(c, 0.24, 0.24, 0.76, 0.76);
    box(c, 0.24, 0.24, 0.76, 0.76, 0, 0.72, left, right, top);
    box(c, 0.21, 0.21, 0.79, 0.79, 0.68, 0.74, left, right, top);
    battlements(c, 0.21, 0.21, 0.79, 0.79, 0.74);
    opening(c, 'l', 0.46, 0.76, 0.08, 0.38, 0.54);
    opening(c, 'r', 0.46, 0.76, 0.08, 0.38, 0.54);
  } else {
    box(c, a, a, b, b, 0, RAMPART, left, right, top);
  }
  if (arms & O) piece(b, a, 1, b, true);
  if (arms & S) piece(a, b, b, 1, false);
}

/** Quader längs (a) und quer (b) zu einer Straße, die in Richtung axis läuft. */
const turned = (c, axis) => (a0, b0, a1, b1, z0, z1, colors) => (axis === 'u'
  ? box(c, a0, b0, a1, b1, z0, z1, ...colors) : box(c, b0, a0, b1, a1, z0, z1, ...colors));

/** Bogen quer über die Straße, auf der sichtbaren Seite bei a. */
function archway(c, axis, a, b0, b1, foot, crown, top, fill) {
  const at = (b, z) => (axis === 'u' ? P(a, b, z) : P(b, a, z));
  const points = [at(b0, foot)];
  for (let i = 1; i < 12; i++) {
    const k = (i / 12) * Math.PI;
    points.push(at((b0 + b1) / 2 - Math.cos(k) * ((b1 - b0) / 2), foot + (crown - foot) * Math.sin(k)));
  }
  points.push(at(b1, foot), at(b1, top), at(b0, top));
  poly(c, points, fill, 'rgba(60,35,15,.4)');
}

// --- Gebäude ------------------------------------------------------------------------

export const CITY = {
  aqueduct(c, { links = O | W }) { duct(c, links); },

  crossing(c, { across = 'u' }) {
    const put = turned(c, across);
    const face = across === 'u' ? '#b0a07b' : '#d9cba6';
    put(0.39, 0, 0.61, 0.15, 0, DECK, STONE);
    archway(c, across, D1, 0.15, 0.85, 0.24, DECK - 0.05, DECK + 0.02, face);
    put(0.39, 0.85, 0.61, 1, 0, DECK, STONE);
    duct(c, across === 'u' ? N | S : O | W, false);
  },

  wall(c, { links = O | W }) { rampart(c, links); },

  gate(c, { across = 'u' }) {
    const put = turned(c, across);
    const face = across === 'u' ? WALL[1] : WALL[0];
    const crown = (a0, b0, a1, b1, z) => (across === 'u' ? battlements(c, a0, b0, a1, b1, z) : battlements(c, b0, a0, b1, a1, z));
    put(0.2, 0, 0.8, 0.2, 0, 0.98, WALL);
    crown(0.17, 0, 0.83, 0.21, 0.98);
    put(0.28, 0.2, 0.72, 0.8, 0.64, 0.8, WALL);
    archway(c, across, 0.72, 0.2, 0.8, 0.34, 0.62, 0.8, face);
    // Hochgezogenes Fallgitter
    const at = (b, z) => (across === 'u' ? P(0.72, b, z) : P(b, 0.72, z));
    for (let b = 0.29; b < 0.8; b += 0.105) line(c, [at(b, 0.62), at(b, 0.5)], '#4a3a2c', 2);
    line(c, [at(0.27, 0.55), at(0.73, 0.55)], '#4a3a2c', 1.6);
    oval(c, ...at(0.5, 0.71), 4.6, 5, '#a8392a');
    oval(c, ...at(0.5, 0.71), 2.2, 2.4, GOLD);
    put(0.2, 0.8, 0.8, 1, 0, 0.98, WALL);
    crown(0.17, 0.79, 0.83, 1, 0.98);
    for (const b of [0.06, 0.86]) {
      if (across === 'u') opening(c, 'r', b, 0.8, 0.08, 0.56, 0.74);
      else opening(c, 'l', b, 0.8, 0.08, 0.56, 0.74);
    }
  },

  wallduct(c, { links = O | W, across = N | S }) {
    rampart(c, links, false);
    duct(c, across, false);
    // Stützen, wo die Rinne neben der Mauer in der Luft hinge
    if (across & S && !(links & S)) box(c, 0.4, 0.78, 0.6, 0.96, 0, DECK, ...STONE);
    if (across & O && !(links & O)) box(c, 0.78, 0.4, 0.96, 0.6, 0, DECK, ...STONE);
  },

  reservoir(c) {
    plot(c, 2, '#c9bd9a', 0.02);
    shade(c, 0.12, 0.12, 1.88, 1.88);
    box(c, 0.1, 0.1, 1.9, 1.9, 0, 0.72, ...STONE);
    for (const [side, edge] of [['l', 1.9], ['r', 1.9]]) {
      for (const a of [0.24, 0.66, 1.08, 1.5]) {
        opening(c, side, a, edge, 0.24, 0.08, 0.4, side === 'l' ? '#8f8162' : '#776a4e');
        const [x, y] = side === 'l' ? P(a + 0.12, edge, 0.4) : P(edge, a + 0.12, 0.4);
        oval(c, x, y, 6, 6, side === 'l' ? '#8f8162' : '#776a4e');
      }
    }
    box(c, 0.05, 0.05, 1.95, 1.95, 0.7, 0.78, ...MARBLE);
    flat(c, 0.26, 0.26, 1.74, 1.74, '#6d8f95', 0.78);
    flat(c, 0.33, 0.33, 1.74, 1.74, '#3f9cc0', 0.78);
    for (const [u, v] of [[0.6, 0.7], [1.1, 1.3], [1.35, 0.66], [0.62, 1.4]]) {
      line(c, [P(u, v, 0.78), P(u + 0.2, v, 0.78)], 'rgba(230,250,255,.75)', 1.8);
    }
    // Schleusenhäuschen an der hinteren Ecke
    box(c, 0.14, 0.14, 0.7, 0.58, 0.78, 1.16, '#f0ddb9', '#cbb48a');
    opening(c, 'l', 0.34, 0.58, 0.16, 0.78, 1.04);
    gable(c, 0.08, 0.08, 0.76, 0.64, 1.16, 0.26, TILE, '#f0ddb9');
    line(c, [P(1.28, 1.9, 0.46), P(1.28, 1.99, 0.08)], '#8fd2e8', 6);
    oval(c, ...P(1.28, 1.96), 11, 5, '#62b0cc');
  },

  fountain(c) {
    plot(c, 1, '#d8ccac', 0.03);
    shade(c, 0.14, 0.14, 0.86, 0.86);
    box(c, 0.1, 0.1, 0.9, 0.9, 0, 0.16, ...MARBLE);
    flat(c, 0.17, 0.17, 0.83, 0.83, '#3f9cc0', 0.16);
    for (const [u, v] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8]]) column(c, u, v, 0.16, 0.74);
    box(c, 0.42, 0.42, 0.58, 0.58, 0.16, 0.46, ...MARBLE);
    const [x, y] = P(0.5, 0.5, 0.46);
    oval(c, x, y, 13, 6, '#efe4c8');
    oval(c, x, y - 1, 9.5, 4, '#7cc4dc');
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(x, y - 7);
      c.quadraticCurveTo(x + side * 14, y - 8, x + side * 16, y + 13);
      c.strokeStyle = 'rgba(214,242,252,.9)';
      c.lineWidth = 2.4;
      c.stroke();
    }
    column(c, 0.8, 0.8, 0.16, 0.74);
    box(c, 0.13, 0.13, 0.87, 0.87, 0.74, 0.81, ...MARBLE);
    poly(c, [P(0.08, 0.92, 0.81), P(0.92, 0.92, 0.81), P(0.5, 0.5, 1.12)], SLATE[0], SLATE[1]);
    poly(c, [P(0.92, 0.08, 0.81), P(0.92, 0.92, 0.81), P(0.5, 0.5, 1.12)], SLATE[1], SLATE[2]);
    oval(c, ...P(0.5, 0.5, 1.15), 3.4, 4.4, GOLD);
  },

  prefecture(c) {
    plot(c, 1, '#c9b78f', 0.02);
    shade(c, 0.1, 0.1, 0.88, 0.8);
    box(c, 0.08, 0.08, 0.46, 0.46, 0, 1.12, '#e0c79c', '#b89c70');
    box(c, 0.04, 0.04, 0.5, 0.5, 1.06, 1.14, ...WALL);
    battlements(c, 0.04, 0.04, 0.5, 0.5, 1.14);
    opening(c, 'l', 0.22, 0.46, 0.1, 0.78, 0.96);
    opening(c, 'r', 0.22, 0.46, 0.1, 0.78, 0.96);
    box(c, 0.3, 0.24, 0.92, 0.8, 0, 0.56, '#ecd9b2', '#c4ab80');
    box(c, 0.3, 0.24, 0.922, 0.802, 0, 0.09, '#4f6a86', '#3d546c');
    box(c, 0.26, 0.2, 0.96, 0.84, 0.54, 0.6, ...WALL);
    battlements(c, 0.26, 0.2, 0.96, 0.84, 0.6);
    opening(c, 'l', 0.52, 0.8, 0.18, 0, 0.36);
    shield(c, 0.42, 0.8, 0.3, '#4f6a86');
    shield(c, 0.8, 0.8, 0.3, '#4f6a86');
    opening(c, 'r', 0.44, 0.92, 0.14, 0.2, 0.38, '#46607a');
    // Fackeln neben dem Tor
    for (const u of [0.46, 0.77]) {
      const [x, y] = P(u, 0.86, 0);
      line(c, [[x, y], [x, y - 18]], '#5a3d20', 2.6);
      oval(c, x, y - 21, 3, 5, '#f0913a');
      oval(c, x, y - 20, 1.5, 2.8, '#ffdc70');
    }
  },

  engineer(c) {
    plot(c, 1, '#c6b288', 0.02);
    shade(c, 0.1, 0.1, 0.62, 0.62);
    box(c, 0.08, 0.08, 0.62, 0.6, 0, 0.46, '#e2c99a', '#ba9d6c');
    for (let u = 0.16; u < 0.62; u += 0.11) line(c, [P(u, 0.6, 0), P(u, 0.6, 0.46)], 'rgba(90,55,25,.32)', 1.4);
    opening(c, 'l', 0.24, 0.6, 0.22, 0, 0.34);
    gable(c, 0.03, 0.02, 0.67, 0.66, 0.46, 0.32, WOODROOF, '#e2c99a');
    crane(c, 0.84, 0.42, 0, 0.86);
    stone(c, 0.12, 0.76, 0.2, 0.14, 0, 0.12);
    stone(c, 0.36, 0.78, 0.2, 0.14, 0, 0.12);
    stone(c, 0.24, 0.77, 0.2, 0.14, 0.12, 0.12);
    // Winkel und Balken
    for (const d of [0, 0.05, 0.1]) line(c, [P(0.62 + d, 0.92), P(0.92 + d * 0.3, 0.7 + d)], '#a9764a', 3.6);
    line(c, [P(0.66, 0.6, 0.4), P(0.66, 0.6, 0.24), P(0.8, 0.6, 0.24)], '#d8cdb0', 2);
  },

  doctor(c) {
    plot(c, 1, '#cfc3a0', 0.02);
    shade(c, 0.1, 0.08, 0.86, 0.6);
    box(c, 0.08, 0.08, 0.86, 0.56, 0, 0.56, '#fbf5e6', '#d8ccb0');
    box(c, 0.08, 0.08, 0.862, 0.562, 0, 0.09, '#5c8a56', '#467043');
    opening(c, 'l', 0.4, 0.56, 0.16, 0, 0.34);
    opening(c, 'l', 0.17, 0.56, 0.1, 0.24, 0.4, '#56708a');
    opening(c, 'l', 0.69, 0.56, 0.1, 0.24, 0.4, '#56708a');
    opening(c, 'r', 0.24, 0.86, 0.12, 0.24, 0.4, '#46607a');
    gable(c, 0.03, 0.02, 0.92, 0.62, 0.56, 0.3, GREEN, '#fbf5e6');
    poly(c, [P(0.32, 0.58, 0.42), P(0.64, 0.58, 0.42), P(0.64, 0.74, 0.34), P(0.32, 0.74, 0.34)], '#f4ecd8', '#5c8a56');
    // Kräuterbeet und Bank
    flat(c, 0.08, 0.72, 0.42, 0.94, '#7b5a34');
    for (let i = 0; i < 9; i++) {
      const [x, y] = P(0.13 + (i % 3) * 0.11, 0.76 + Math.floor(i / 3) * 0.065);
      oval(c, x, y - 4, 4, 5, i % 2 ? '#5f8f44' : '#7fae5a');
      if (i % 4 === 0) oval(c, x, y - 8, 1.8, 1.8, '#c98bd0');
    }
    box(c, 0.52, 0.82, 0.76, 0.9, 0, 0.1, '#a9764a', '#855a36', '#c79a64');
    staff(c, 0.9, 0.78, 0, 0.95);
  },

  hospital(c) {
    plot(c, 2, '#d8cdae', 0.02);
    shade(c, 0.12, 0.1, 1.9, 0.8);
    // Zwei Geschosse hinten, zwei Flügel um einen Garten
    box(c, 0.08, 0.08, 1.92, 0.68, 0, 0.98, '#fbf5e6', '#d8ccb0');
    box(c, 0.08, 0.08, 1.922, 0.682, 0.46, 0.52, '#5c8a56', '#467043');
    for (const u of [0.16, 0.46, 1.38, 1.68]) {
      opening(c, 'l', u, 0.68, 0.12, 0.6, 0.82, '#56708a');
      opening(c, 'l', u, 0.68, 0.12, 0.14, 0.36, '#56708a');
    }
    for (const v of [0.18, 0.42]) opening(c, 'r', v, 1.92, 0.12, 0.6, 0.82, '#46607a');
    gable(c, 0.02, 0.01, 1.98, 0.75, 0.98, 0.34, GREEN, '#fbf5e6');
    box(c, 0.08, 0.68, 0.5, 1.9, 0, 0.5, '#fbf5e6', '#d8ccb0');
    for (const v of [0.86, 1.16, 1.46]) opening(c, 'r', v, 0.5, 0.12, 0.16, 0.36, '#46607a');
    opening(c, 'l', 0.2, 1.9, 0.18, 0, 0.34);
    flat(c, 0.03, 0.7, 0.55, 1.95, GREEN[1], 0.5);
    line(c, [P(0.29, 0.7, 0.6), P(0.29, 1.95, 0.6)], GREEN[0], 15);
    flat(c, 0.56, 0.76, 1.92, 1.92, '#8fb35c');
    flat(c, 1.12, 0.76, 1.32, 1.92, '#e6dabb');
    flat(c, 0.56, 1.24, 1.92, 1.42, '#e6dabb');
    // Säulengang am Haupthaus
    for (const u of [0.72, 0.96, 1.22, 1.48, 1.74]) column(c, u, 0.86, 0, 0.4);
    box(c, 0.6, 0.68, 1.88, 0.92, 0.4, 0.46, ...MARBLE);
    for (const [u, v] of [[0.82, 1.08], [1.66, 1.08], [0.82, 1.68], [1.66, 1.7]]) {
      for (let i = 0; i < 6; i++) oval(c, ...P(u - 0.12 + (i % 3) * 0.12, v - 0.06 + Math.floor(i / 3) * 0.13, 0.05), 5, 5, i % 2 ? '#5f8f44' : '#7fae5a');
    }
    const [x, y] = P(1.22, 1.33);
    oval(c, x, y, 17, 8.5, '#efe4c8');
    oval(c, x, y - 1, 12, 5.6, '#62b0cc');
    staff(c, 1.84, 1.86, 0, 1.2);
    staff(c, 0.62, 1.86, 0, 1.2);
  },

  olivegrove(c) {
    plot(c, 2, '#b59a5c', 0.03);
    for (let v = 0.24; v < 2; v += 0.24) line(c, [P(0.08, v), P(1.92, v)], 'rgba(125,96,48,.55)', 2);
    for (const [u, v, k] of [[1.1, 0.3, 1], [1.66, 0.34, 0.92], [0.36, 1.06, 0.96], [0.98, 0.98, 1.04], [1.6, 1, 1], [0.42, 1.64, 1], [1.04, 1.62, 0.96], [1.66, 1.66, 1.05]]) {
      tree(c, u, v, 2, k);
      const [x, y] = P(u, v);
      for (let i = 0; i < 6; i++) oval(c, x - 11 + noise(u, i) * 22, y - 18 - noise(v, i) * 16, 1.9, 2.3, i % 3 ? '#3a3f26' : '#6b4a63');
    }
    box(c, 0.1, 0.1, 0.62, 0.5, 0, 0.32, '#e2d3ac', '#bba982');
    opening(c, 'l', 0.28, 0.5, 0.15, 0, 0.24);
    gable(c, 0.05, 0.05, 0.67, 0.56, 0.32, 0.24, TILE, '#e2d3ac');
    for (const [u, v] of [[0.76, 1.36], [1.36, 1.38]]) {
      const [x, y] = P(u, v);
      poly(c, [[x - 9, y - 9], [x + 9, y - 9], [x + 6, y + 1], [x - 6, y + 1]], '#a97c4a', '#6b4a2b');
      oval(c, x, y - 9, 9, 4, '#4b5230');
    }
  },

  oilpress(c) {
    plot(c, 1, '#c2ad84', 0.02);
    shade(c, 0.08, 0.08, 0.9, 0.48);
    box(c, 0.06, 0.06, 0.92, 0.46, 0, 0.5, '#e8d8ae', '#c0ab7e');
    opening(c, 'l', 0.16, 0.46, 0.16, 0, 0.32);
    opening(c, 'l', 0.68, 0.46, 0.12, 0.2, 0.36, '#56708a');
    gable(c, 0.02, 0.01, 0.97, 0.51, 0.5, 0.28, TILE, '#e8d8ae');
    // Mahlstein im Trog
    const [x, y] = P(0.62, 0.7);
    oval(c, x + 4, y + 3, 26, 12, 'rgba(45,30,10,.25)');
    oval(c, x, y, 25, 12.5, '#8d867a');
    c.fillStyle = '#8d867a';
    c.fillRect(x - 25, y - 7, 50, 7);
    oval(c, x, y - 7, 25, 12.5, '#c3bcae');
    oval(c, x, y - 7, 20, 9.5, '#5d6a34');
    oval(c, x + 7, y - 17, 7, 12, '#9a9284');
    oval(c, x + 3.6, y - 17, 7, 12, '#d2cbbc');
    oval(c, x + 3.6, y - 17, 2.2, 3.4, '#6b4a2b');
    line(c, [[x - 24, y - 17], [x + 4, y - 17]], '#8b6238', 3.6);
    line(c, [[x - 3, y - 10], [x - 3, y - 32]], '#6b4a2b', 3.6);
    for (const [u, v] of [[0.14, 0.66], [0.2, 0.8], [0.32, 0.9]]) {
      amphora(c, u, v, 0, 1);
      const [a, b] = P(u, v);
      oval(c, a, b - 20, 2.8, 1.5, '#c9c13f');
    }
  },

  vineyard(c) {
    plot(c, 2, '#a07a48', 0.03);
    for (let v = 0.2; v < 2; v += 0.3) {
      const from = v < 0.75 ? 0.84 : 0.12;
      line(c, [P(from, v + 0.06), P(1.92, v + 0.06)], '#83603a', 5);
      for (let u = from; u < 1.96; u += 0.36) line(c, [P(u, v), P(u, v, 0.3)], '#6b4a2b', 2.4);
      line(c, [P(from, v, 0.27), P(1.92, v, 0.27)], '#8b6238', 1.6);
      for (let u = from + 0.04; u < 1.9; u += 0.095) {
        const [x, y] = P(u, v, 0.16 + noise(u, v) * 0.12);
        oval(c, x, y, 6, 5.4, ['#5f8f3c', '#76a64a', '#4d7a32'][Math.floor(noise(v, u) * 3)]);
        if (noise(u, v, 4) > 0.6) {
          for (const [a, b] of [[-1.8, 4], [1.8, 4], [0, 7]]) oval(c, x + a, y + b, 2.1, 2.1, '#6a3570');
        }
      }
    }
    box(c, 0.1, 0.1, 0.68, 0.56, 0, 0.36, '#ead8b0', '#c2ab80');
    opening(c, 'l', 0.3, 0.56, 0.16, 0, 0.26);
    gable(c, 0.05, 0.05, 0.73, 0.62, 0.36, 0.26, TILE, '#ead8b0');
  },

  winery(c) {
    plot(c, 1, '#c4ae88', 0.02);
    shade(c, 0.08, 0.08, 0.88, 0.5);
    box(c, 0.06, 0.06, 0.9, 0.48, 0, 0.54, '#ecd2bd', '#c4a28d');
    box(c, 0.06, 0.06, 0.902, 0.482, 0, 0.09, PURPLE[0], PURPLE[1]);
    opening(c, 'l', 0.36, 0.48, 0.22, 0, 0.34);
    oval(c, ...P(0.47, 0.48, 0.34), 5.8, 5.8, '#4a3020');
    opening(c, 'r', 0.2, 0.9, 0.12, 0.24, 0.4, '#46607a');
    gable(c, 0.02, 0.01, 0.95, 0.53, 0.54, 0.3, TILE, '#ecd2bd');
    // Trotte: Trauben im Holzbottich
    const [x, y] = P(0.72, 0.72);
    oval(c, x + 3, y + 2, 22, 10, 'rgba(45,30,10,.25)');
    oval(c, x, y, 21, 10, '#7d5530');
    c.fillStyle = '#8f6539';
    c.fillRect(x - 21, y - 13, 42, 13);
    for (let i = -16; i <= 16; i += 8) line(c, [[x + i, y - 12], [x + i, y + 7 - Math.abs(i) * 0.22]], 'rgba(60,34,14,.5)', 1.3);
    oval(c, x, y - 13, 21, 10, '#a97c4a');
    oval(c, x, y - 13, 17, 7.6, '#6a2f5c');
    for (let i = 0; i < 9; i++) oval(c, x - 11 + noise(i, 1) * 22, y - 16 + noise(i, 2) * 6, 2.6, 2.4, i % 2 ? '#8b4d86' : '#54294d');
    barrel(c, 0.16, 0.66);
    barrel(c, 0.28, 0.82);
    barrel(c, 0.18, 0.88, 0, 0.9);
  },

  school(c) {
    plot(c, 1, '#d2c49e', 0.02);
    shade(c, 0.08, 0.06, 0.92, 0.5);
    box(c, 0.05, 0.05, 0.95, 0.42, 0, 0.58, '#f6e6c0', '#d0bc90');
    // Wandtafel mit Buchstaben
    opening(c, 'l', 0.32, 0.42, 0.36, 0.2, 0.46, '#3e5a4a');
    for (const [i, z] of [[0, 0.4], [1, 0.33], [2, 0.26]]) line(c, [P(0.37, 0.42, z), P(0.62 - i * 0.05, 0.42, z)], '#f4ecd8', 1.5);
    opening(c, 'l', 0.12, 0.42, 0.12, 0, 0.32);
    for (const u of [0.08, 0.36, 0.64, 0.92]) column(c, u, 0.62, 0, 0.44);
    box(c, 0.03, 0.4, 0.97, 0.66, 0.44, 0.5, ...MARBLE);
    gable(c, 0.01, 0, 0.99, 0.68, 0.56, 0.28, SLATE, '#f6e6c0');
    // Bänke mit Wachstafeln
    for (const [u, v] of [[0.14, 0.76], [0.5, 0.76], [0.14, 0.9], [0.5, 0.9]]) {
      box(c, u, v, u + 0.26, v + 0.06, 0, 0.09, '#a9764a', '#855a36', '#c79a64');
      const [x, y] = P(u + 0.12, v + 0.03, 0.09);
      poly(c, [[x - 4, y - 2], [x + 3, y - 4], [x + 6, y - 1], [x - 1, y + 1]], '#e8d9b0', '#7a5630');
    }
    tree(c, 0.9, 0.84, 1, 0.5);
  },

  library(c) {
    plot(c, 2, '#ddd2b4', 0.02);
    shade(c, 0.14, 0.12, 1.88, 1.6);
    box(c, 0.08, 0.08, 1.92, 1.72, 0, 0.12, ...MARBLE);
    box(c, 0.2, 0.18, 1.8, 1.24, 0.12, 1.2, '#f3e6c8', '#cdbd97');
    box(c, 0.2, 0.18, 1.802, 1.242, 0.66, 0.72, '#4f8c92', '#38696f');
    // Oben Fenster, unten Nischen voller Schriftrollen
    for (const u of [0.34, 0.68, 1.16, 1.5]) opening(c, 'l', u, 1.24, 0.16, 0.8, 1.06, '#56708a');
    for (const v of [0.34, 0.66, 0.98]) opening(c, 'r', v, 1.8, 0.14, 0.8, 1.06, '#46607a');
    for (const v of [0.34, 0.66, 0.98]) opening(c, 'r', v, 1.8, 0.14, 0.2, 0.52, '#46607a');
    for (const u of [0.3, 1.36]) {
      opening(c, 'l', u, 1.24, 0.34, 0.16, 0.58, '#5b3b22');
      for (let i = 0; i < 12; i++) oval(c, ...P(u + 0.05 + (i % 4) * 0.08, 1.24, 0.24 + Math.floor(i / 4) * 0.12), 2.6, 2.8, i % 3 ? '#efe2c0' : '#d9b978');
    }
    opening(c, 'l', 0.86, 1.24, 0.28, 0.12, 0.6);
    gable(c, 0.12, 0.1, 1.88, 1.32, 1.2, 0.42, SLATE, '#f3e6c8');
    for (const u of [0.24, 0.62, 1.38, 1.76]) column(c, u, 1.54, 0.12, 0.6);
    box(c, 0.14, 1.24, 1.86, 1.62, 0.6, 0.67, ...MARBLE);
    poly(c, [P(0.72, 1.62, 0.67), P(1.28, 1.62, 0.67), P(1, 1.62, 0.92)], '#fbf3e0', GOLD);
    oval(c, ...P(1, 1.62, 0.75), 4, 4, SLATE[0]);
    oval(c, ...P(1.88, 0.71, 1.36), 4.6, 6, GOLD);
    // Lesende Statue im Vorhof
    box(c, 0.92, 1.74, 1.08, 1.9, 0, 0.16, '#cfc4a8', '#a99e84', '#e3dac0');
    const [x, y] = P(1, 1.82, 0.16);
    poly(c, [[x - 6, y], [x - 4, y - 20], [x + 4, y - 20], [x + 7, y]], '#eee6d2', '#b5a684');
    oval(c, x, y - 24, 4.4, 4.8, '#f6f0e0');
    poly(c, [[x - 9, y - 14], [x - 1, y - 11], [x - 1, y - 16], [x - 9, y - 19]], '#fffaf0', '#8d7c5e');
    for (const u of [0.26, 1.74]) tree(c, u, 1.84, 1, 0.6);
  },

  barracks(c) {
    plot(c, 2, '#bba676', 0.02);
    // Hof mit Palisade: hinten zuerst, der vordere Rand bleibt niedrig
    const palisade = (from, to, n, h) => {
      for (let i = 0; i <= n; i++) {
        const [u, v] = [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n];
        const [x, y] = P(u, v);
        poly(c, [[x - 2.8, y], [x - 2.8, y - h], [x, y - h - 4], [x + 2.8, y - h], [x + 2.8, y]], i % 2 ? '#8b6238' : '#7a5430', 'rgba(50,28,10,.5)');
      }
    };
    palisade([0.05, 0.05], [1.95, 0.05], 26, 22);
    palisade([0.05, 0.05], [0.05, 1.95], 26, 22);
    shade(c, 0.18, 0.18, 1.8, 0.82);
    box(c, 0.16, 0.16, 1.84, 0.78, 0, 0.6, '#e6c79c', '#bd9a6c');
    box(c, 0.16, 0.16, 1.842, 0.782, 0, 0.1, '#a8392a', '#852b20');
    for (const u of [0.26, 0.54, 1.3, 1.58]) opening(c, 'l', u, 0.78, 0.12, 0.26, 0.44, '#46607a');
    opening(c, 'l', 0.88, 0.78, 0.24, 0, 0.42);
    for (const u of [0.47, 0.8, 1.2, 1.52]) shield(c, u, 0.78, 0.36);
    opening(c, 'r', 0.38, 1.84, 0.14, 0.26, 0.44, '#46607a');
    gable(c, 0.1, 0.1, 1.9, 0.84, 0.6, 0.36, TILE, '#e6c79c');
    flag(c, 0.24, 0.96, 0, 52, '#a8392a');
    flag(c, 1.82, 0.96, 0, 52, '#a8392a');
    // Übungsplatz: Strohpuppen, Speere und Schilde
    flat(c, 0.24, 1.04, 1.8, 1.8, '#cdb988');
    for (const [u, v] of [[0.5, 1.26], [1.5, 1.3]]) {
      const [x, y] = P(u, v);
      line(c, [[x, y], [x, y - 24]], '#6b4a2b', 3);
      line(c, [[x - 9, y - 18], [x + 9, y - 18]], '#6b4a2b', 2.6);
      oval(c, x, y - 15, 5.4, 7, '#d9b84e');
      oval(c, x, y - 26, 4, 4.2, '#d9b84e');
    }
    const [x, y] = P(1, 1.62);
    for (const d of [-9, -3, 3, 9]) line(c, [[x + d, y], [x + d * 0.35, y - 30]], '#8b6238', 2.2);
    for (const d of [-9, -3, 3, 9]) poly(c, [[x + d * 0.35 - 2, y - 30], [x + d * 0.35, y - 37], [x + d * 0.35 + 2, y - 30]], '#d5d8d8', '#6f7473');
    line(c, [[x - 10, y - 14], [x + 10, y - 14]], '#6b4a2b', 2.4);
    palisade([1.95, 0.05], [1.95, 1.95], 26, 13);
    palisade([0.05, 1.95], [0.74, 1.95], 9, 13);
    palisade([1.26, 1.95], [1.95, 1.95], 9, 13);
  },

  senate(c) {
    plot(c, 3, '#ddd2b4', 0.01);
    for (let i = 1; i < 9; i++) {
      line(c, [P(i / 3, 0.05), P(i / 3, 2.95)], '#cabd9c', 1);
      line(c, [P(0.05, i / 3), P(2.95, i / 3)], '#cabd9c', 1);
    }
    shade(c, 0.24, 0.2, 2.8, 2.3);
    for (let i = 0; i < 4; i++) box(c, 0.16 + i * 0.04, 0.14, 2.84 - i * 0.04, 2.44 - i * 0.08, i * 0.07, (i + 1) * 0.07, ...MARBLE);
    // Sitzungssaal, darum an zwei Seiten Säulen
    box(c, 0.46, 0.26, 2.5, 1.62, 0.28, 1.34, '#f3e4c6', '#cdb992');
    opening(c, 'l', 1.28, 1.62, 0.42, 0.28, 0.98, '#6d2c20');
    line(c, [P(1.49, 1.622, 0.28), P(1.49, 1.622, 0.97)], '#3a1510', 2);
    for (const u of [0.72, 2.02]) {
      opening(c, 'l', u, 1.62, 0.22, 0.4, 0.86, '#8f8162');
      oval(c, ...P(u + 0.11, 1.62, 0.5), 4, 9, '#f6f0e0');
      oval(c, ...P(u + 0.11, 1.62, 0.74), 3.2, 3.6, '#f6f0e0');
    }
    banner(c, 1.06, 1.62, 1.12, 0.13, 0.56, '#8b2f3f');
    banner(c, 1.8, 1.62, 1.12, 0.13, 0.56, '#8b2f3f');
    for (let v = 0.34; v < 1.9; v += 0.3) column(c, 2.68, v, 0.28, 1.28);
    for (let i = 0; i < 8; i++) column(c, 0.32 + i * 0.337, 2.02, 0.28, 1.28);
    box(c, 0.22, 0.2, 2.78, 2.12, 1.28, 1.44, '#fbf3e0', '#d9cba9');
    line(c, [P(0.22, 2.121, 1.36), P(2.78, 2.121, 1.36)], GOLD, 3);
    line(c, [P(2.781, 0.2, 1.36), P(2.781, 2.12, 1.36)], '#c9a24a', 3);
    gable(c, 0.16, 0.14, 2.84, 2.18, 1.44, 0.62, TILE, '#fbf3e0');
    // Lorbeerkranz im Giebel und vergoldete Firstfiguren
    const [gx, gy] = P(2.84, 1.16, 1.66);
    c.beginPath();
    c.ellipse(gx, gy, 8, 10, 0, 0, TAU);
    c.strokeStyle = '#5f8f44';
    c.lineWidth = 4;
    c.stroke();
    oval(c, gx, gy, 3.4, 4.6, GOLD);
    for (const u of [0.16, 2.84]) {
      const [x, y] = P(u, 1.16, 2.06);
      poly(c, [[x - 5, y + 2], [x, y - 14], [x + 5, y + 2]], GOLD, '#a3762a');
      oval(c, x, y - 15, 3.4, 3.8, '#ffe07a');
    }
    // Vorplatz mit Feuerschalen
    for (const u of [0.5, 2.5]) {
      box(c, u - 0.12, 2.56, u + 0.12, 2.8, 0, 0.26, ...STONE);
      const [x, y] = P(u, 2.68, 0.26);
      oval(c, x, y - 4, 10, 4.6, '#a3762a');
      oval(c, x, y - 12, 5, 9, '#f0913a');
      oval(c, x, y - 9, 2.6, 5, '#ffdc70');
    }
    for (const [u, v] of [[0.16, 2.8], [2.86, 2.62]]) tree(c, u, v, 1, 0.7);
  },

  /** level: fertige Abschnitte 0 bis 4; busy: Gerüst und Kran. */
  monument(c, { level = 4, busy = level < 4 }) {
    plot(c, 3, level > 0 ? '#d9ceb0' : '#b89b66', 0.02);
    if (level === 0) {
      for (const [u, v] of [[0.3, 0.3], [2.7, 0.3], [2.7, 2.7], [0.3, 2.7]]) line(c, [P(u, v), P(u, v, 0.2)], '#6b4a2b', 3);
      line(c, [P(0.3, 0.3, 0.16), P(2.7, 0.3, 0.16), P(2.7, 2.7, 0.16), P(0.3, 2.7, 0.16), P(0.3, 0.3, 0.16)], '#efe3c2', 1.6);
      flat(c, 0.6, 0.6, 2.4, 2.4, '#8f6f42');
      flat(c, 0.74, 0.74, 2.4, 2.4, '#7a5c36');
    } else {
      for (let i = 1; i < 9; i++) {
        line(c, [P(i / 3, 0.06), P(i / 3, 2.94)], '#c6b998', 1);
        line(c, [P(0.06, i / 3), P(2.94, i / 3)], '#c6b998', 1);
      }
      shade(c, 0.5, 0.5, 2.5, 2.5);
      box(c, 0.44, 0.44, 2.56, 2.56, 0, 0.12, ...STONE);
      box(c, 0.6, 0.6, 2.4, 2.4, 0.12, 0.24, ...MARBLE);
    }
    if (busy) {
      for (const [u, v] of [[0.2, 1.2], [0.2, 1.62]]) stone(c, u, v, 0.2, 0.3, 0, 0.16);
      stone(c, 0.2, 1.4, 0.2, 0.3, 0.16, 0.16);
      crane(c, 2.68, 0.5, 0, 1.25);
    }
    const [x] = P(1.5, 1.5);
    const height = (z) => P(1.5, 1.5, z)[1];
    if (level >= 2) {
      box(c, 0.92, 0.92, 2.08, 2.08, 0.24, 0.34, ...MARBLE);
      box(c, 1, 1, 2, 2, 0.34, 0.86, '#f3e6c8', '#cdbd97');
      // Relieftafeln auf beiden Seiten
      opening(c, 'l', 1.1, 2, 0.8, 0.42, 0.78, '#d9c79c');
      opening(c, 'r', 1.1, 2, 0.8, 0.42, 0.78, '#b8a57c');
      for (let i = 0; i < 5; i++) {
        for (const [a, b, dark] of [[1.2 + i * 0.15, 2, '#a5895a'], [2, 1.2 + i * 0.15, '#8c7348']]) {
          const [px, py] = P(a, b, 0.5);
          line(c, [[px, py + 3], [px, py - 6]], dark, 4);
          oval(c, px, py - 10, 2.6, 2.8, dark);
        }
      }
      box(c, 0.92, 0.92, 2.08, 2.08, 0.86, 0.96, ...MARBLE);
    }
    if (level >= 3) {
      const [r, y0, y1] = [17, height(0.98), height(2.62)];
      oval(c, x, y0 + 2, r + 6, (r + 6) / 2, '#e6dabb');
      const round = c.createLinearGradient(x - r, 0, x + r, 0);
      round.addColorStop(0, '#d9cba9');
      round.addColorStop(0.35, '#fffaf0');
      round.addColorStop(1, '#a89874');
      c.fillStyle = round;
      c.beginPath();
      c.moveTo(x - r, y0);
      c.lineTo(x - r + 2, y1);
      c.lineTo(x + r - 2, y1);
      c.lineTo(x + r, y0);
      c.ellipse(x, y0, r, r / 2, 0, 0, Math.PI);
      c.fill();
      // Bildband, das sich um die Säule windet
      for (let i = 0; i < 6; i++) {
        const y = y0 - 5 - i * ((y0 - y1 - 8) / 6);
        c.beginPath();
        c.moveTo(x - r + 0.6, y);
        c.quadraticCurveTo(x, y + 13, x + r - 0.8, y - 8);
        c.strokeStyle = '#b0925c';
        c.lineWidth = 1.8;
        c.stroke();
        for (let n = 0; n < 5; n++) {
          const k = (n + 0.7) / 5.4;
          oval(c, x - r + k * r * 2, y - 5 + Math.sin(k * Math.PI) * 6.6 - k * 8, 1.6, 2.6, '#b59a68');
        }
      }
      oval(c, x, y1 + 1, r + 2, (r + 2) / 2, '#d9cba9');
      box(c, 1.22, 1.22, 1.78, 1.78, 2.62, 2.72, ...MARBLE);
    }
    if (level >= 4) {
      // Aurelia mit Kranz und Stab, vergoldet
      const y = height(2.72);
      oval(c, x, y, 11, 5.4, '#a3762a');
      poly(c, [[x - 9, y - 1], [x - 5, y - 19], [x + 5, y - 19], [x + 9, y - 1]], '#e0b03c', '#8f6420');
      poly(c, [[x + 1, y - 19], [x + 5, y - 19], [x + 9, y - 1], [x + 3, y - 1]], '#b8862c');
      line(c, [[x - 4, y - 17], [x - 12, y - 26]], '#e0b03c', 3.4);
      c.beginPath();
      c.arc(x - 13, y - 30, 4.4, 0, TAU);
      c.strokeStyle = '#ffe07a';
      c.lineWidth = 2.2;
      c.stroke();
      line(c, [[x + 5, y - 16], [x + 10, y - 13]], '#e0b03c', 3);
      line(c, [[x + 10, y + 1], [x + 10, y - 27]], '#8f6420', 2.2);
      oval(c, x, y - 23.5, 4, 4.8, '#f2cf66');
      line(c, [[x - 4, y - 26], [x, y - 29], [x + 4, y - 26]], '#ffe998', 2);
      for (const [u, v] of [[0.3, 0.3], [2.7, 0.3], [0.3, 2.7], [2.7, 2.7]]) tree(c, u, v, 1, 0.75);
      for (const [u, v] of [[1.5, 2.78], [2.78, 1.5]]) {
        const [a, b] = P(u, v);
        oval(c, a, b, 20, 10, '#7fa24c');
        for (let i = 0; i < 8; i++) oval(c, a - 13 + noise(i, u) * 26, b - 4 + noise(i, v) * 8, 2.4, 2.4, i % 2 ? '#e4657a' : '#f3d864');
      }
    } else if (busy && level >= 1) {
      // Gerüst um den nächsten Abschnitt, vorn über Eck
      const low = [0.24, 0.24, 0.96, 2.72][level];
      const high = [0, 0.94, 1.9, 3.02][level];
      const [a, b] = level === 1 ? [0.9, 2.1] : [1.08, 1.92];
      const poles = [[a, b], [(a + b) / 2, b], [b, b], [b, (a + b) / 2], [b, a]];
      for (const [u, v] of poles) line(c, [P(u, v, level === 3 ? 0.96 : low), P(u, v, high)], '#8b6238', 2.6);
      const base = level === 3 ? 0.96 : low;
      for (let i = 1; i <= Math.round((high - base) / 0.36); i++) {
        const z = base + i * 0.36 - 0.06;
        line(c, [P(a, b, z), P(b, b, z), P(b, a, z)], '#c79a64', 3);
      }
      line(c, [P(a, b, base), P((a + b) / 2, b, high)], '#7a5430', 1.6);
      line(c, [P(b, b, base), P(b, (a + b) / 2, high)], '#7a5430', 1.6);
    }
    if (busy) {
      stone(c, 0.7, 2.68, 0.3, 0.18, 0, 0.16);
      stone(c, 1.1, 2.7, 0.24, 0.18, 0, 0.13);
      sack(c, 1.5, 2.8);
      sack(c, 1.62, 2.84);
      for (const d of [0, 0.06, 0.12]) line(c, [P(1.9 + d, 2.84), P(2.6 + d, 2.62 + d)], '#a9764a', 3.6);
    }
  },

  rubble(c, { seed = 0 }) {
    plot(c, 1, '#a89b7e', 0.04);
    for (let i = 0; i < 8; i++) oval(c, ...P(0.18 + noise(seed, i, 1) * 0.64, 0.18 + noise(seed, i, 2) * 0.64), 11, 5.5, i % 2 ? 'rgba(214,200,168,.7)' : 'rgba(120,106,82,.35)');
    // Rest einer Mauer, davor der Schutthaufen
    const h = [0.5, 0.36, 0.42, 0.18, 0.26, 0.08];
    poly(c, [P(0.12, 0.16), ...h.map((z, i) => P(0.12 + i * 0.14, 0.16, z * (0.75 + noise(seed, i, 3) * 0.5))), P(0.82, 0.16)], '#e2d3ac', 'rgba(70,45,20,.55)');
    const blocks = Array.from({ length: 15 }, (_, i) => {
      const a = noise(seed, i, 4) * TAU;
      const r = 0.34 * Math.sqrt(noise(seed, i, 5));
      return { u: 0.5 + Math.cos(a) * r, v: 0.54 + Math.sin(a) * r, z: Math.max(0, 0.22 - r * 0.6), s: 0.07 + noise(seed, i, 6) * 0.07, i };
    }).sort((p, q) => p.u + p.v - q.u - q.v);
    for (const { u, v, z, s, i } of blocks) {
      const colors = i % 4 === 0 ? ['#c8603c', '#94452c', '#d9805a'] : i % 4 === 1 ? ['#cdbb93', '#a3916b', '#ddcda8'] : ['#eee3c6', '#bfb08c', '#fbf4e2'];
      box(c, u - s, v - s * 0.8, u + s, v + s * 0.8, z, z + s * 1.1, ...colors);
    }
    // Umgestürzte Säule
    const [x0, y0] = P(0.2, 0.86, 0.05);
    const [x1, y1] = P(0.66, 0.92, 0.05);
    line(c, [[x0, y0], [x1, y1]], '#b5a684', 9);
    line(c, [[x0, y0 - 2], [x1, y1 - 2]], '#f6eedb', 5);
    oval(c, x1 + 2, y1, 4, 5.4, '#ddd0b2');
  },
};

// --- Hausstufen 7 bis 9 ----------------------------------------------------------------

export const MANSIONS = {
  /** Residenz: drei Geschosse, Dachgarten unter einer Pergola, Öllampen am Tor. */
  7(c) {
    plot(c, 1, '#ddd0ae', 0.01);
    box(c, 0.03, 0.03, 0.97, 0.5, 0, 1.22, '#f3d5a4', '#cba873');
    for (const z of [0.4, 0.82]) box(c, 0.03, 0.03, 0.972, 0.502, z, z + 0.05, '#fbf3e0', '#d9cba9');
    for (const u of [0.1, 0.3, 0.6, 0.8]) {
      for (const z of [0.12, 0.52, 0.94]) opening(c, 'l', u, 0.5, 0.09, z, z + 0.2, '#4f6a86');
    }
    for (const v of [0.12, 0.3]) for (const z of [0.12, 0.52, 0.94]) opening(c, 'r', v, 0.97, 0.09, z, z + 0.2, '#41586f');
    box(c, 0, 0, 1, 0.53, 1.18, 1.25, '#fbf3e0', '#d9cba9', '#c9a27a');
    // Dachgarten
    for (const u of [0.08, 0.5, 0.92]) line(c, [P(u, 0.08, 1.25), P(u, 0.08, 1.52)], '#8b6238', 2.4);
    for (let i = 0; i < 12; i++) oval(c, ...P(0.08 + i * 0.077, 0.14 + noise(i, 2) * 0.2, 1.5 + noise(i, 1) * 0.05), 6.6, 4.6, ['#5f8f3c', '#76a64a', '#4d7a32'][i % 3]);
    for (const u of [0.08, 0.5, 0.92]) line(c, [P(u, 0.46, 1.25), P(u, 0.46, 1.5)], '#8b6238', 2.4);
    line(c, [P(0.04, 0.46, 1.5), P(0.96, 0.46, 1.5)], '#a9764a', 3);
    // Hof mit Ölbaum
    flat(c, 0.04, 0.54, 0.96, 0.96, '#e9e0c8');
    box(c, 0.04, 0.5, 0.3, 0.96, 0, 0.42, '#f3d5a4', '#cba873', '#b8573a');
    opening(c, 'l', 0.11, 0.96, 0.12, 0, 0.3);
    tree(c, 0.66, 0.7, 2, 0.62);
    for (const u of [0.36, 0.56, 0.76, 0.96]) column(c, u, 0.97, 0, 0.36);
    box(c, 0.32, 0.94, 0.98, 1, 0.36, 0.42, '#fbf3e0', '#d9cba9', '#b8573a');
    for (const u of [0.46, 0.86]) {
      const [x, y] = P(u, 1, 0.3);
      line(c, [[x, y - 5], [x, y]], '#4a3020', 1.4);
      oval(c, x, y + 2, 5, 5, 'rgba(255,205,90,.35)');
      oval(c, x, y + 2, 2.6, 3, '#ffd766');
    }
  },

  /** Stadtpalast: zwei Türme mit blaugrünen Dächern, davor ein Springbrunnen. */
  8(c) {
    box(c, 0.01, 0.01, 0.99, 0.99, 0, 0.08, ...MARBLE);
    const tower = (u) => {
      box(c, u, 0.06, u + 0.3, 0.44, 0.08, 1.4, '#fbf3e0', '#d9cba9');
      for (const z of [0.3, 0.68, 1.06]) opening(c, 'l', u + 0.1, 0.44, 0.1, z, z + 0.2, '#4f6a86');
      if (u > 0.5) for (const z of [0.3, 0.68, 1.06]) opening(c, 'r', 0.2, u + 0.3, 0.1, z, z + 0.2, '#41586f');
      poly(c, [P(u - 0.03, 0.47, 1.4), P(u + 0.33, 0.47, 1.4), P(u + 0.15, 0.25, 1.74)], SLATE[0], SLATE[1]);
      poly(c, [P(u + 0.33, 0.03, 1.4), P(u + 0.33, 0.47, 1.4), P(u + 0.15, 0.25, 1.74)], SLATE[1], SLATE[2]);
      oval(c, ...P(u + 0.15, 0.25, 1.77), 2.8, 4, GOLD);
    };
    tower(0.05);
    box(c, 0.3, 0.1, 0.7, 0.52, 0.08, 1.06, '#f8ecd0', '#d2c29c');
    for (const u of [0.38, 0.54]) opening(c, 'l', u, 0.52, 0.09, 0.72, 0.94, '#4f6a86');
    gable(c, 0.27, 0.06, 0.73, 0.56, 1.06, 0.26, SLATE, '#f8ecd0');
    tower(0.65);
    // Loggia
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) column(c, u, 0.62, 0.08, 0.5);
    box(c, 0.05, 0.44, 0.95, 0.66, 0.5, 0.57, '#fbf3e0', '#d9cba9', SLATE[0]);
    line(c, [P(0.05, 0.661, 0.535), P(0.95, 0.661, 0.535)], GOLD, 2);
    // Brunnen und Beete
    for (const u of [0.18, 0.82]) {
      flat(c, u - 0.12, 0.74, u + 0.12, 0.92, '#7fa24c', 0.08);
      tree(c, u, 0.82, 1, 0.48);
    }
    const [x, y] = P(0.5, 0.83, 0.08);
    oval(c, x, y, 17, 8.5, '#efe4c8');
    oval(c, x, y - 1.5, 13, 6, '#4aa8c6');
    line(c, [[x, y - 2], [x, y - 16]], '#e6f7fd', 2.6);
    for (const d of [-1, 1]) {
      c.beginPath();
      c.moveTo(x, y - 16);
      c.quadraticCurveTo(x + d * 8, y - 18, x + d * 9, y - 3);
      c.strokeStyle = 'rgba(214,242,252,.9)';
      c.lineWidth = 2;
      c.stroke();
    }
  },

  /** Patrizierpalast: Marmor, Purpur und Gold unter einer großen Kuppel. */
  9(c) {
    box(c, 0, 0, 1, 1, 0, 0.08, ...MARBLE);
    box(c, 0.03, 0.03, 0.97, 0.97, 0.08, 0.14, '#e8c45a', '#b8923a', '#fbf3e0');
    box(c, 0.05, 0.05, 0.95, 0.62, 0.14, 0.88, '#fffaf0', '#ddd0b2');
    for (const v of [0.12, 0.3, 0.46]) for (const z of [0.24, 0.56]) opening(c, 'r', v, 0.95, 0.09, z, z + 0.2, '#41586f');
    box(c, 0.02, 0.02, 0.98, 0.65, 0.86, 0.93, '#e8c45a', '#b8923a', '#efe6cd');
    box(c, 0.2, 0.08, 0.8, 0.54, 0.93, 1.2, '#fffaf0', '#ddd0b2');
    for (const u of [0.28, 0.46, 0.64]) opening(c, 'l', u, 0.54, 0.09, 0.98, 1.13, '#4f6a86');
    box(c, 0.17, 0.05, 0.83, 0.57, 1.18, 1.24, '#e8c45a', '#b8923a', '#efe6cd');
    dome(c, 0.5, 0.31, 1.24, 0.28, PURPLE[0], PURPLE[2]);
    oval(c, ...P(0.5, 0.31, 1.66), 3.6, 6, '#ffe07a');
    for (const u of [0.1, 0.9]) {
      dome(c, u, 0.52, 0.93, 0.1, GOLD, '#a3762a');
      oval(c, ...P(u, 0.52, 1.1), 1.8, 3, '#ffe07a');
    }
    for (const u of [0.1, 0.79]) {
      opening(c, 'l', u, 0.62, 0.11, 0.5, 0.74, '#4f6a86');
      banner(c, u - 0.01, 0.62, 0.48, 0.13, 0.2, PURPLE[0]);
    }
    // Vorhalle mit Giebel
    opening(c, 'l', 0.42, 0.63, 0.16, 0.14, 0.52, '#54294d');
    for (const u of [0.24, 0.41, 0.59, 0.76]) column(c, u, 0.84, 0.14, 0.62);
    box(c, 0.18, 0.62, 0.82, 0.89, 0.62, 0.69, '#fffaf0', '#ddd0b2', PURPLE[1]);
    poly(c, [P(0.18, 0.89, 0.69), P(0.82, 0.89, 0.69), P(0.5, 0.89, 0.9)], '#fffaf0', '#c9a24a');
    oval(c, ...P(0.5, 0.89, 0.76), 3.4, 3.8, PURPLE[0]);
    for (const u of [0.1, 0.9]) {
      const [x, y] = P(u, 0.84, 0.14);
      poly(c, [[x - 5, y], [x - 4, y - 8], [x + 4, y - 8], [x + 5, y]], '#efe6cd', '#b5a684');
      poly(c, [[x - 4, y - 8], [x - 2.6, y - 22], [x + 2.6, y - 22], [x + 4, y - 8]], '#e0b03c', '#8f6420');
      oval(c, x, y - 25, 2.8, 3.2, '#ffe07a');
    }
  },
};

/** Risse über allem, was schon gemalt ist. high: Höhe des Gebäudes in Feldern. */
export function cracks(c, span, high) {
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = 'rgba(70,58,40,.2)';
  c.fillRect(-span * 50 - 20, -120, span * 100 + 40, span * 50 + 140);
  const crack = (at, seed) => {
    const points = [];
    for (let i = 0; i <= 6; i++) points.push(at(i / 6, (noise(seed, i) - 0.5) * 0.22));
    line(c, points, 'rgba(250,240,215,.55)', 5);
    line(c, points, '#2b1c10', 2.8);
    line(c, [points[3], at(0.36, 0.2)], '#2b1c10', 2);
    line(c, [points[4], at(0.9, -0.2)], '#2b1c10', 1.8);
  };
  const edge = span - 0.1;
  for (let i = 0; i < span; i++) {
    crack((k, d) => P(0.42 + i + d, edge, high * (1.05 - k)), i + 2);
    crack((k, d) => P(edge, 0.52 + i + d, high * (0.95 - k * 0.9)), i + 7);
  }
  c.restore();
}
