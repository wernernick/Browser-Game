// Colonia Aurelia – selbst gezeichnete isometrische Grafiken. Nur Zeichenbefehle.
//
// Kachelkoordinaten: u nach rechts unten, v nach links unten, z nach oben, alles
// in Feldern. Eine Kachel ist 100 Einheiten breit und 50 hoch.

const TAU = Math.PI * 2;
export const sx = (u, v) => (u - v) * 50;
export const sy = (u, v, z = 0) => (u + v) * 25 - z * 50;
const P = (u, v, z = 0) => [sx(u, v), sy(u, v, z)];

/** Fester „Zufall“, damit nichts flimmert. */
export const noise = (a, b = 0, k = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

// --- Grundformen -------------------------------------------------------------

function poly(c, points, fill, edge) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = 1; c.stroke(); }
}
function line(c, points, stroke, width) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
function oval(c, x, y, rx, ry, fill) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}
const flat = (c, u0, v0, u1, v1, fill, z = 0, edge) =>
  poly(c, [P(u0, v0, z), P(u1, v0, z), P(u1, v1, z), P(u0, v1, z)], fill, edge);
const shade = (c, u0, v0, u1, v1) => flat(c, u0 + 0.08, v0 + 0.02, u1 + 0.14, v1 + 0.08, 'rgba(45,30,10,.22)');

/** Quader: linke Seite (v = v1), rechte Seite (u = u1) und Deckel. */
function box(c, u0, v0, u1, v1, z0, z1, left, right, top) {
  poly(c, [P(u0, v1, z0), P(u1, v1, z0), P(u1, v1, z1), P(u0, v1, z1)], left, 'rgba(60,35,15,.35)');
  poly(c, [P(u1, v0, z0), P(u1, v1, z0), P(u1, v1, z1), P(u1, v0, z1)], right, 'rgba(60,35,15,.35)');
  // Sanftes Licht: oben hell, zum Boden hin dunkler.
  if (z1 - z0 >= 0.2) {
    const [, y1] = P(u1, v1, z1);
    const light = c.createLinearGradient(0, y1 - (u1 - u0) * 25, 0, sy(u1, v1, z0));
    light.addColorStop(0, 'rgba(255,240,200,.16)');
    light.addColorStop(0.55, 'rgba(255,240,200,0)');
    light.addColorStop(1, 'rgba(50,25,5,.28)');
    poly(c, [P(u0, v1, z0), P(u1, v1, z0), P(u1, v1, z1), P(u0, v1, z1)], light);
    poly(c, [P(u1, v0, z0), P(u1, v1, z0), P(u1, v1, z1), P(u1, v0, z1)], light);
  }
  if (top) flat(c, u0, v0, u1, v1, top, z1);
}
/** Tür oder Fenster auf der linken (side 'l') bzw. rechten Seite eines Quaders. */
function opening(c, side, at, edge, w, z0, z1, fill = '#4a3020') {
  const pts = side === 'l'
    ? [P(at, edge, z0), P(at + w, edge, z0), P(at + w, edge, z1), P(at, edge, z1)]
    : [P(edge, at, z0), P(edge, at + w, z0), P(edge, at + w, z1), P(edge, at, z1)];
  poly(c, pts, fill, '#e9dcc0');
}

const TILE = ['#c8603c', '#a5462c', '#8d3a25'];
const THATCH = ['#d9b65e', '#b8953f', '#9a7b30'];
const WOODROOF = ['#b98d52', '#98703c', '#7d5a2e'];

/** Satteldach, First entlang u. colors: [vorn, Giebel, hinten]. */
function gable(c, u0, v0, u1, v1, z, rise, colors, wall = '#e4d5b0') {
  const mid = (v0 + v1) / 2;
  const top = z + rise;
  poly(c, [P(u0, v0, z), P(u1, v0, z), P(u1, mid, top), P(u0, mid, top)], colors[2]);
  poly(c, [P(u1, v0, z), P(u1, v1, z), P(u1, mid, top)], wall, 'rgba(60,35,15,.35)');
  poly(c, [P(u0, v1, z), P(u1, v1, z), P(u1, mid, top), P(u0, mid, top)], colors[0], colors[1]);
  const sheen = c.createLinearGradient(0, sy(u0, mid, top), 0, sy(u1, v1, z));
  sheen.addColorStop(0, 'rgba(255,230,190,.32)');
  sheen.addColorStop(1, 'rgba(60,20,0,.16)');
  poly(c, [P(u0, v1, z), P(u1, v1, z), P(u1, mid, top), P(u0, mid, top)], sheen);
  const n = Math.round((u1 - u0) * 9);
  for (let i = 1; i < n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    line(c, [P(u, v1, z), P(u, mid, top)], 'rgba(70,25,8,.28)', 1.4);
  }
  line(c, [P(u0, v1, z), P(u1, v1, z)], colors[1], 3);
  line(c, [P(u0, mid, top), P(u1, mid, top)], '#efc49a', 2.6);
}

function column(c, u, v, z0, z1) {
  const [x, y0] = P(u, v, z0);
  const [, y1] = P(u, v, z1);
  c.fillStyle = '#f6eedb';
  c.fillRect(x - 3.6, y1, 7.2, y0 - y1);
  c.fillStyle = '#c3b495';
  c.fillRect(x + 1, y1, 2.6, y0 - y1);
  oval(c, x, y0, 5, 2.6, '#ddd0b2');
  c.fillStyle = '#fff9ea';
  c.fillRect(x - 5.5, y1 - 3, 11, 4);
}

function amphora(c, u, v, z = 0, s = 1) {
  const [x, y] = P(u, v, z);
  oval(c, x + 2 * s, y, 6 * s, 2.5 * s, 'rgba(40,20,5,.25)');
  oval(c, x, y - 8 * s, 5 * s, 8 * s, '#b8663c');
  c.fillStyle = '#9c5030';
  c.fillRect(x - 2 * s, y - 20 * s, 4 * s, 6 * s);
  oval(c, x - 1.6 * s, y - 10 * s, 1.6 * s, 4 * s, '#d8895a');
}
function sack(c, u, v, z = 0) {
  const [x, y] = P(u, v, z);
  oval(c, x, y - 5, 6, 7, '#cdb079');
  oval(c, x, y - 12, 2.5, 2.5, '#a98c58');
}

export function tree(c, u, v, kind, scale = 1) {
  const [x, y] = P(u, v);
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  oval(c, 8, 2, 16, 6, 'rgba(30,40,10,.28)');
  c.fillStyle = '#6b4a2b';
  c.fillRect(-2.5, -14, 5, 15);
  if (kind === 0) {                              // Pinie
    oval(c, 0, -30, 19, 11, '#3f6a34');
    oval(c, -5, -34, 12, 7, '#56843f');
    oval(c, 7, -27, 9, 5, '#335829');
  } else if (kind === 1) {                       // Zypresse
    oval(c, 0, -34, 8, 27, '#2f5530');
    oval(c, -2.5, -38, 4, 19, '#47753c');
  } else {                                       // Ölbaum
    oval(c, -6, -22, 11, 10, '#6d8a52');
    oval(c, 7, -25, 11, 11, '#5d7b46');
    oval(c, 0, -32, 10, 9, '#85a166');
  }
  c.restore();
}

export function rock(c, seed) {
  for (let i = 0; i < 3; i++) {
    const u = 0.25 + noise(seed, i, 1) * 0.5;
    const v = 0.25 + noise(seed, i, 2) * 0.5;
    const [x, y] = P(u, v);
    const s = 0.7 + noise(seed, i, 3) * 0.6;
    oval(c, x + 5, y, 20 * s, 7 * s, 'rgba(40,30,10,.25)');
    poly(c, [[x - 18 * s, y], [x - 8 * s, y - 20 * s], [x + 4 * s, y - 25 * s], [x, y + 5 * s]], '#b4ad9f');
    poly(c, [[x, y + 5 * s], [x + 4 * s, y - 25 * s], [x + 14 * s, y - 13 * s], [x + 18 * s, y]], '#857f73');
  }
}

// --- Boden --------------------------------------------------------------------

const GROUND = { grass: '#8cab55', fertile: '#a8823f', water: '#4a8fb0', rock: '#9a9c68', trees: '#7e9c4b' };

/** shore: Bitmaske der Landseiten eines Wasserfelds (1 N, 2 O, 4 S, 8 W). */
export function ground(c, id, variant, shore = 0) {
  poly(c, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)], GROUND[id]);
  const r = (k) => noise(variant + 1, k, id.length);
  if (id === 'water') {
    for (let i = 0; i < 3; i++) {
      const [x, y] = P(0.2 + r(i) * 0.6, 0.2 + r(i + 5) * 0.6);
      line(c, [[x - 11, y], [x - 5, y - 2.5], [x + 1, y], [x + 7, y - 2.5]], 'rgba(215,242,255,.55)', 1.6);
    }
  } else if (id === 'fertile') {
    for (let v = 0.12; v < 1; v += 0.19) {
      line(c, [P(0.04, v), P(0.96, v)], '#8a6429', 3.4);
      for (let u = 0.1 + r(3) * 0.08; u < 0.95; u += 0.17) oval(c, sx(u, v), sy(u, v) - 3, 2, 2, '#bfae52');
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const [x, y] = P(0.1 + r(i) * 0.8, 0.1 + r(i + 11) * 0.8);
      if (i < 3) oval(c, x, y, 11, 5, i % 2 ? 'rgba(255,240,170,.10)' : 'rgba(40,70,10,.10)');
      else line(c, [[x - 2.5, y - 4], [x, y], [x + 2.5, y - 4.5]], i % 2 ? '#6f8c3c' : '#a6c06a', 1.5);
    }
    if (id === 'grass' && variant === 3) {
      for (let i = 0; i < 4; i++) oval(c, ...P(0.3 + r(i + 20) * 0.4, 0.3 + r(i + 30) * 0.4), 1.8, 1.8, i % 2 ? '#f4e27a' : '#f0f0e6');
    }
  }
  if (shore) {
    const sand = '#dcc690';
    const foam = 'rgba(240,250,255,.7)';
    const edge = (u0, v0, u1, v1, fu0, fv0, fu1, fv1) => {
      flat(c, u0, v0, u1, v1, sand);
      line(c, [P(fu0, fv0), P(fu1, fv1)], foam, 2);
    };
    if (shore & 1) edge(0, 0, 1, 0.14, 0, 0.17, 1, 0.17);
    if (shore & 2) edge(0.86, 0, 1, 1, 0.83, 0, 0.83, 1);
    if (shore & 4) edge(0, 0.86, 1, 1, 0, 0.83, 1, 0.83);
    if (shore & 8) edge(0, 0, 0.14, 1, 0.17, 0, 0.17, 1);
  }
}

/** links: Bitmaske der Nachbarstraßen (1 N, 2 O, 4 S, 8 W). */
export function road(c, links) {
  const parts = [[0.2, 0.2, 0.8, 0.8]];
  if (links & 1) parts.push([0.2, -0.01, 0.8, 0.2]);
  if (links & 2) parts.push([0.8, 0.2, 1.01, 0.8]);
  if (links & 4) parts.push([0.2, 0.8, 0.8, 1.01]);
  if (links & 8) parts.push([-0.01, 0.2, 0.2, 0.8]);
  for (const [a, b, d, e] of parts) flat(c, a - 0.05, b - 0.05, d + 0.05, e + 0.05, '#8d7c5e');
  for (const [a, b, d, e] of parts) flat(c, a, b, d, e, '#bfb196');
  for (let i = 0; i < 16; i++) {
    const u = 0.26 + (i % 4) * 0.16 + noise(i, 1) * 0.05;
    const v = 0.26 + Math.floor(i / 4) * 0.16 + noise(i, 2) * 0.05;
    oval(c, sx(u, v), sy(u, v), 4.6, 2.4, i % 3 ? '#cdc0a5' : '#a79a80');
  }
}

// --- Gebäude ------------------------------------------------------------------

const plot = (c, s, fill, inset = 0.04) => flat(c, inset, inset, s - inset, s - inset, fill);

function tent(c, u, v, cloth, dark) {
  shade(c, u, v, u + 0.42, v + 0.36);
  const mid = v + 0.18;
  poly(c, [P(u, v), P(u + 0.42, v), P(u + 0.42, mid, 0.4), P(u, mid, 0.4)], dark);
  poly(c, [P(u, v + 0.36), P(u + 0.42, v + 0.36), P(u + 0.42, mid, 0.4), P(u, mid, 0.4)], cloth, dark);
  poly(c, [P(u + 0.42, v), P(u + 0.42, v + 0.36), P(u + 0.42, mid, 0.4)], '#bda271');
  poly(c, [P(u + 0.42, mid - 0.07), P(u + 0.42, mid + 0.07), P(u + 0.42, mid, 0.22)], '#4a3020');
}

function house(c, level, empty, seed) {
  if (level === 0 && empty) {
    plot(c, 1, '#b89b66', 0.08);
    for (const [u, v] of [[0.14, 0.14], [0.86, 0.14], [0.86, 0.86], [0.14, 0.86]]) {
      line(c, [P(u, v), P(u, v, 0.18)], '#6b4a2b', 3);
    }
    line(c, [P(0.14, 0.14, 0.13), P(0.86, 0.14, 0.13), P(0.86, 0.86, 0.13), P(0.14, 0.86, 0.13), P(0.14, 0.14, 0.13)], '#efe3c2', 1.2);
    return;
  }
  if (level === 0) {
    plot(c, 1, '#a99a62', 0.08);
    tent(c, 0.1, 0.12, '#e8d6ab', '#c2a875');
    tent(c, 0.46, 0.5, seed % 2 ? '#d9b889' : '#e0cfa0', '#b79a68');
    oval(c, sx(0.28, 0.7), sy(0.28, 0.7), 9, 4.5, '#5a4632');
    oval(c, sx(0.28, 0.7), sy(0.28, 0.7) - 4, 3.5, 5, '#f0913a');
    oval(c, sx(0.28, 0.7), sy(0.28, 0.7) - 3, 1.8, 3, '#ffd766');
    return;
  }
  if (level === 1) {
    plot(c, 1, '#b3a06c');
    shade(c, 0.16, 0.2, 0.82, 0.76);
    box(c, 0.16, 0.2, 0.82, 0.76, 0, 0.34, '#c9a878', '#a9885c');
    for (let u = 0.26; u < 0.82; u += 0.14) line(c, [P(u, 0.76, 0), P(u, 0.76, 0.34)], 'rgba(90,55,25,.45)', 1.6);
    opening(c, 'l', 0.4, 0.76, 0.16, 0, 0.24);
    gable(c, 0.1, 0.14, 0.88, 0.82, 0.34, 0.34, THATCH, '#c9a878');
    amphora(c, 0.88, 0.84, 0, 0.8);
    return;
  }
  if (level === 2) {
    plot(c, 1, '#c3b183');
    shade(c, 0.12, 0.14, 0.86, 0.82);
    box(c, 0.12, 0.14, 0.86, 0.82, 0, 0.5, '#efe3c4', '#cdbd99');
    box(c, 0.12, 0.14, 0.861, 0.821, 0, 0.1, '#b4614a', '#94493a');
    opening(c, 'l', 0.4, 0.82, 0.16, 0, 0.3);
    opening(c, 'l', 0.18, 0.82, 0.1, 0.24, 0.38, '#56708a');
    opening(c, 'l', 0.68, 0.82, 0.1, 0.24, 0.38, '#56708a');
    opening(c, 'r', 0.36, 0.86, 0.14, 0.22, 0.38, '#46607a');
    gable(c, 0.07, 0.08, 0.92, 0.88, 0.5, 0.36, TILE, '#efe3c4');
    return;
  }
  if (level === 3) {
    plot(c, 1, '#cbbd97');
    shade(c, 0.1, 0.08, 0.9, 0.88);
    box(c, 0.1, 0.08, 0.9, 0.58, 0, 0.9, '#f2e8cc', '#cfc09d');
    for (const u of [0.18, 0.4, 0.62]) opening(c, 'l', u, 0.58, 0.1, 0.62, 0.76, '#56708a');
    for (const v of [0.18, 0.38]) opening(c, 'r', v, 0.9, 0.09, 0.56, 0.72, '#46607a');
    gable(c, 0.05, 0.03, 0.95, 0.63, 0.9, 0.3, TILE, '#f2e8cc');
    box(c, 0.1, 0.58, 0.9, 0.9, 0, 0.44, '#e7cfa8', '#c6ad86');
    for (const u of [0.18, 0.66]) opening(c, 'l', u, 0.9, 0.12, 0.14, 0.32, '#56708a');
    opening(c, 'l', 0.42, 0.9, 0.16, 0, 0.3);
    flat(c, 0.1, 0.58, 0.9, 0.9, '#b8573a', 0.44);
    line(c, [P(0.1, 0.9, 0.56), P(0.9, 0.9, 0.56), P(0.9, 0.6, 0.56)], '#f6eedb', 3);
    for (let u = 0.1; u <= 0.91; u += 0.16) line(c, [P(u, 0.9, 0.44), P(u, 0.9, 0.56)], '#f6eedb', 2);
    tree(c, 0.3, 0.74, 2, 0.36);
    return;
  }
  if (level === 5) return domus(c);
  if (level >= 6) return palace(c);
  plot(c, 1, '#d8cdb0', 0.01);
  box(c, 0.04, 0.04, 0.96, 0.34, 0, 0.62, '#f8f0da', '#d6c8a6');
  for (const u of [0.14, 0.36, 0.58, 0.8]) opening(c, 'l', u, 0.34, 0.08, 0.3, 0.48, '#56708a');
  gable(c, 0.02, 0.01, 0.98, 0.37, 0.62, 0.28, TILE, '#f8f0da');
  box(c, 0.04, 0.34, 0.32, 0.96, 0, 0.42, '#f8f0da', '#d6c8a6');
  flat(c, 0.04, 0.34, 0.32, 0.96, '#b8502f', 0.42);
  line(c, [P(0.18, 0.34, 0.5), P(0.18, 0.96, 0.5)], '#d9744c', 9);
  opening(c, 'l', 0.12, 0.96, 0.12, 0, 0.28);
  flat(c, 0.34, 0.36, 0.95, 0.95, '#86a955');
  flat(c, 0.52, 0.52, 0.8, 0.8, '#e8dfc6');
  flat(c, 0.56, 0.56, 0.76, 0.76, '#62b0cc');
  tree(c, 0.45, 0.45, 1, 0.55);
  tree(c, 0.9, 0.5, 1, 0.55);
  for (const u of [0.42, 0.6, 0.78, 0.95]) column(c, u, 0.96, 0, 0.3);
  line(c, [P(0.34, 0.96, 0.33), P(0.97, 0.96, 0.33)], '#f6eedb', 5);
}

/** Kuppel auf Höhe z, r in Feldern. */
function dome(c, u, v, z, r, color, dark) {
  const [x, y] = P(u, v, z);
  const w = r * 70;
  c.beginPath();
  c.ellipse(x, y, w, w * 0.92, 0, Math.PI, TAU);
  c.ellipse(x, y, w, w / 2, 0, 0, Math.PI);
  const light = c.createLinearGradient(x - w, 0, x + w, 0);
  light.addColorStop(0, color);
  light.addColorStop(0.4, '#f7ead0');
  light.addColorStop(1, dark);
  c.fillStyle = light;
  c.fill();
  c.strokeStyle = 'rgba(60,35,15,.4)';
  c.lineWidth = 1;
  c.stroke();
  for (const k of [-0.6, -0.2, 0.25, 0.65]) {
    c.beginPath();
    c.ellipse(x, y, Math.abs(k) * w, w * 0.92, 0, k < 0 ? Math.PI : -Math.PI / 2, k < 0 ? 1.5 * Math.PI : 0);
    c.strokeStyle = 'rgba(80,45,20,.22)';
    c.stroke();
  }
  oval(c, x, y - w * 0.92, 4, 2.6, dark);
}

/** Domus: zwei Geschosse um einen Säulenhof mit Wasserbecken. */
function domus(c) {
  plot(c, 1, '#ddd0ae', 0.01);
  box(c, 0.03, 0.03, 0.97, 0.36, 0, 0.92, '#f6e3c2', '#d2b88f');
  box(c, 0.03, 0.03, 0.972, 0.362, 0.44, 0.5, '#a8452f', '#8a3726');
  for (const u of [0.12, 0.34, 0.56, 0.78]) {
    opening(c, 'l', u, 0.36, 0.09, 0.58, 0.78, '#4f6a86');
    opening(c, 'l', u, 0.36, 0.09, 0.16, 0.36, '#4f6a86');
  }
  opening(c, 'r', 0.14, 0.97, 0.1, 0.58, 0.78, '#41586f');
  gable(c, 0, 0, 1, 0.39, 0.92, 0.26, TILE, '#f6e3c2');
  box(c, 0.03, 0.36, 0.3, 0.97, 0, 0.56, '#f6e3c2', '#d2b88f');
  opening(c, 'l', 0.11, 0.97, 0.12, 0, 0.32);
  flat(c, 0, 0.34, 0.33, 1, '#a5462c', 0.56);
  line(c, [P(0.165, 0.34, 0.66), P(0.165, 1, 0.66)], '#d9744c', 12);
  flat(c, 0.32, 0.38, 0.97, 0.97, '#e9e0c8');
  flat(c, 0.46, 0.5, 0.84, 0.84, '#c9b88e');
  flat(c, 0.5, 0.54, 0.8, 0.8, '#4fa3c4');
  flat(c, 0.52, 0.56, 0.66, 0.66, 'rgba(255,255,255,.35)');
  tree(c, 0.4, 0.46, 1, 0.6);
  tree(c, 0.9, 0.46, 1, 0.6);
  for (const u of [0.36, 0.51, 0.66, 0.81, 0.96]) column(c, u, 0.97, 0, 0.42);
  for (const v of [0.5, 0.66, 0.82]) column(c, 0.96, v, 0, 0.42);
  poly(c, [P(0.32, 0.99, 0.42), P(0.98, 0.99, 0.42), P(0.98, 0.99, 0.5), P(0.32, 0.99, 0.5)], '#f6eedb', '#c3b495');
  poly(c, [P(0.98, 0.4, 0.42), P(0.98, 0.99, 0.42), P(0.98, 0.99, 0.5), P(0.98, 0.4, 0.5)], '#d8c9a5', '#c3b495');
}

/** Palast: Sockel, hoher Mittelbau mit Kuppel, vergoldete Säulenfront. */
function palace(c) {
  box(c, 0.01, 0.01, 0.99, 0.99, 0, 0.12, '#d8ccad', '#b3a582', '#ece2c8');
  box(c, 0.06, 0.06, 0.94, 0.62, 0.12, 0.96, '#fbf3e0', '#d9cba9', '#e6dabb');
  for (const u of [0.13, 0.71]) {
    opening(c, 'l', u, 0.62, 0.11, 0.6, 0.82, '#4f6a86');
  }
  for (const v of [0.14, 0.36]) {
    opening(c, 'r', v, 0.94, 0.11, 0.6, 0.82, '#41586f');
    opening(c, 'r', v, 0.94, 0.11, 0.24, 0.46, '#41586f');
  }
  box(c, 0.02, 0.02, 0.98, 0.66, 0.92, 1, '#e8c45a', '#b8923a', '#c05a3c');
  dome(c, 0.5, 0.34, 1, 0.3, '#d9a93f', '#a3762a');
  oval(c, ...P(0.5, 0.34, 1.44), 3, 4.5, '#ffe07a');
  // Vorhalle
  box(c, 0.2, 0.62, 0.8, 0.9, 0.12, 0.18, '#e3d7b8', '#bfae88', '#f1e8d0');
  opening(c, 'l', 0.42, 0.63, 0.16, 0.18, 0.56, '#6d2c20');
  for (const u of [0.24, 0.41, 0.59, 0.76]) column(c, u, 0.86, 0.18, 0.64);
  box(c, 0.17, 0.62, 0.83, 0.92, 0.64, 0.7, '#fbf3e0', '#d9cba9', '#b8502f');
  poly(c, [P(0.17, 0.92, 0.7), P(0.83, 0.92, 0.7), P(0.5, 0.92, 0.9)], '#fbf3e0', '#c9a24a');
  oval(c, ...P(0.5, 0.92, 0.77), 3, 3.4, '#e8c45a');
  for (const u of [0.1, 0.9]) {
    tree(c, u, 0.84, 1, 0.62);
    line(c, [P(u, 0.67, 0.86), P(u, 0.67, 0.5)], '#a8392a', 5);
  }
}

const BUILD = {
  baths(c) {
    plot(c, 2, '#d9cdae', 0.02);
    shade(c, 0.1, 0.1, 1.9, 1.05);
    box(c, 0.1, 0.08, 1.9, 0.98, 0, 0.72, '#f0ddb9', '#cbb48a', '#c9bb98');
    box(c, 0.1, 0.08, 1.902, 0.982, 0, 0.1, '#3f7d8f', '#336a7a');
    box(c, 0.06, 0.04, 1.94, 1.02, 0.7, 0.78, '#f8f0da', '#d6c8a6', '#c4684a');
    dome(c, 0.56, 0.52, 0.78, 0.4, '#c98f6a', '#8f5a3c');
    dome(c, 1.44, 0.52, 0.78, 0.3, '#c98f6a', '#8f5a3c');
    for (const u of [0.22, 0.52, 1.36, 1.66]) {
      opening(c, 'l', u, 0.98, 0.16, 0.16, 0.46, '#4f7d8c');
      oval(c, ...P(u + 0.08, 0.98, 0.46), 4.2, 4.6, '#4f7d8c');
    }
    opening(c, 'l', 0.88, 0.98, 0.26, 0, 0.5);
    for (const v of [0.24, 0.6]) opening(c, 'r', v, 1.9, 0.16, 0.2, 0.52, '#3f6877');
    // Becken im Hof
    flat(c, 0.2, 1.16, 1.8, 1.84, '#f3ead2');
    flat(c, 0.28, 1.24, 1.72, 1.76, '#8fb9bd');
    flat(c, 0.31, 1.28, 1.69, 1.73, '#4aa8c6');
    for (const [u, v] of [[0.5, 1.4], [0.9, 1.6], [1.3, 1.42]]) {
      line(c, [P(u, v), P(u + 0.18, v)], 'rgba(230,250,255,.75)', 1.6);
    }
    for (const u of [0.1, 0.5, 0.9, 1.3, 1.7, 1.92]) column(c, u, 1.92, 0, 0.36);
    line(c, [P(0.06, 1.92, 0.4), P(1.96, 1.92, 0.4)], '#f8f0da', 5);
    line(c, [P(0.06, 1.92, 0.46), P(1.96, 1.92, 0.46)], '#b8573a', 3);
    amphora(c, 1.9, 1.2);
  },
  theatre(c, { empty = false }) {
    plot(c, 2, '#d6c9a6', 0.02);
    // Halbrund der Ränge, nach vorn offen; von außen nach innen immer tiefer.
    const half = (r, z) => Array.from({ length: 25 }, (_, i) => {
      const a = Math.PI + (Math.PI * i) / 24;
      return P(1 + Math.cos(a) * r, 1.02 + Math.sin(a) * r, z);
    });
    const tiers = 6;
    const radius = (i) => 0.94 - i * 0.11;
    const height = (i) => 0.92 - i * 0.145;
    const foot = half(0.94, 0);
    const rim = half(0.94, 0.92);
    for (let i = 0; i < 24; i++) poly(c, [foot[i], foot[i + 1], rim[i + 1], rim[i]], i % 3 ? '#c2ad82' : '#b7a176', '#b39d72');
    for (let i = 0; i < tiers; i++) {
      poly(c, half(radius(i), height(i)), i % 2 ? '#efe3c6' : '#e2d3b0', 'rgba(110,80,45,.45)');
      const low = i + 1 < tiers ? height(i + 1) : 0.03;
      const inner = half(radius(i + 1), height(i));
      poly(c, [...inner, ...half(radius(i + 1), low).reverse()], '#b9a57c');
      // Zuschauer
      for (let n = 2 + (i % 2); n < 23; n += 2) {
        if (empty || noise(i, n, 5) < 0.45) continue;
        const [x, y] = inner[n];
        oval(c, x, y - 4, 2.6, 3.6, ['#b8472f', '#4f7d8c', '#c99a3a', '#f4f0e4'][(n + i) % 4]);
        oval(c, x, y - 9, 2, 2.1, '#e0ac82');
      }
    }
    // Schnittflächen links und rechts der Orchestra
    for (const side of [-1, 1]) {
      for (let i = 0; i < tiers; i++) {
        const a = 1 + side * radius(i);
        const b = 1 + side * radius(i + 1);
        poly(c, [P(a, 1.02, 0), P(b, 1.02, 0), P(b, 1.02, height(i)), P(a, 1.02, height(i))], '#d8c49a', 'rgba(110,80,45,.35)');
      }
    }
    poly(c, half(radius(tiers), 0.02), '#c98a5c');
    flat(c, 0.7, 1.02, 1.3, 1.24, '#c98a5c');
    // Bühne
    shade(c, 0.26, 1.3, 1.76, 1.8);
    box(c, 0.24, 1.26, 1.76, 1.8, 0, 0.18, '#a9764a', '#855a36', '#c79a64');
    for (let u = 0.4; u < 1.74; u += 0.17) line(c, [P(u, 1.26, 0.18), P(u, 1.8, 0.18)], 'rgba(90,55,25,.35)', 1.2);
    for (const u of [0.3, 1.7]) column(c, u, 1.72, 0.18, 0.72);
    for (const u of [0.3, 1.7]) oval(c, ...P(u, 1.72, 0.84), 4, 5, '#e8c45a');
    poly(c, [P(0.3, 1.72, 0.72), P(0.52, 1.72, 0.68), P(0.44, 1.72, 0.2), P(0.3, 1.72, 0.2)], '#a8392a');
    poly(c, [P(1.7, 1.72, 0.72), P(1.48, 1.72, 0.68), P(1.56, 1.72, 0.2), P(1.7, 1.72, 0.2)], '#a8392a');
    line(c, [P(0.3, 1.72, 0.72), P(1.7, 1.72, 0.72)], '#8d3a25', 3);
  },
  harbour(c) {
    plot(c, 2, '#b7a98a', 0.01);
    box(c, 0.02, 0.02, 1.98, 1.98, 0, 0.1, '#9d9079', '#7f7461', '#cbbfa2');
    for (let i = 1; i < 6; i++) {
      line(c, [P(i / 3, 0.04, 0.1), P(i / 3, 1.96, 0.1)], 'rgba(110,92,64,.35)', 1.2);
      line(c, [P(0.04, i / 3, 0.1), P(1.96, i / 3, 0.1)], 'rgba(110,92,64,.35)', 1.2);
    }
    // Lagerhalle mit Toren
    box(c, 0.16, 0.16, 1.3, 0.92, 0.1, 0.72, '#dcae84', '#b0835c');
    for (const u of [0.28, 0.62, 0.96]) {
      opening(c, 'l', u, 0.92, 0.22, 0.1, 0.46);
      oval(c, ...P(u + 0.11, 0.92, 0.46), 5.6, 5.6, '#4a3020');
    }
    gable(c, 0.08, 0.08, 1.38, 1, 0.72, 0.4, TILE, '#dcae84');
    // Kran
    const [x, y] = P(1.62, 0.62, 0.1);
    line(c, [[x - 9, y], [x, y - 58]], '#6b4a2b', 4.5);
    line(c, [[x + 9, y], [x, y - 58]], '#7d5833', 4.5);
    line(c, [[x - 4, y - 48], [x + 34, y - 66]], '#8b6238', 4);
    line(c, [[x + 34, y - 66], [x + 34, y - 28]], '#e6d8b4', 1.4);
    poly(c, [[x + 27, y - 28], [x + 41, y - 28], [x + 41, y - 16], [x + 27, y - 16]], '#a97c4a', '#6b4a2b');
    // Kisten, Krüge und Poller
    for (const [u, v, h] of [[0.3, 1.3, 0.22], [0.56, 1.36, 0.2], [0.36, 1.58, 0.16]]) {
      box(c, u, v, u + 0.2, v + 0.2, 0.1, 0.1 + h, '#b98a52', '#94693a', '#d2a76c');
    }
    for (const [u, v] of [[1, 1.3], [1.14, 1.36], [1.04, 1.5], [1.2, 1.54]]) amphora(c, u, v, 0.1, 0.9);
    sack(c, 0.82, 1.72, 0.1);
    sack(c, 0.96, 1.76, 0.1);
    for (const [u, v] of [[0.12, 1.88], [1, 1.9], [1.88, 1.88], [1.9, 1], [1.9, 0.14]]) {
      const [px, py] = P(u, v, 0.1);
      c.fillStyle = '#5a4632';
      c.fillRect(px - 3, py - 10, 6, 11);
      oval(c, px, py - 10, 4, 2.4, '#8b7150');
    }
  },
  well(c) {
    plot(c, 1, '#b9ab85', 0.14);
    const [x, y] = P(0.5, 0.5);
    oval(c, x + 6, y + 3, 26, 13, 'rgba(45,30,10,.25)');
    oval(c, x, y, 24, 12, '#8d867a');
    c.fillStyle = '#8d867a';
    c.fillRect(x - 24, y - 12, 48, 12);
    oval(c, x, y - 12, 24, 12, '#c3bcae');
    oval(c, x, y - 12, 17, 8.5, '#2f6f92');
    oval(c, x - 5, y - 14, 5, 2.5, '#9bd2e6');
    for (const dx of [-22, 22]) line(c, [[x + dx, y - 10], [x + dx, y - 44]], '#6b4a2b', 4);
    poly(c, [[x - 30, y - 42], [x, y - 60], [x + 30, y - 42], [x, y - 36]], '#b4553a', '#8d3a25');
  },
  farm(c, { stage = 2 }) {
    plot(c, 2, '#b08a44', 0.03);
    const tall = [5, 11, 17][stage];
    const color = ['#8fae4a', '#c9bb4e', '#eacb5c'][stage];
    for (let v = 0.2; v < 2; v += 0.22) {
      line(c, [P(0.1, v), P(1.9, v)], '#8a6429', 3);
      for (let u = 0.14; u < 1.9; u += 0.13) {
        if (u < 0.95 && v < 0.85) continue;
        const [x, y] = P(u, v);
        line(c, [[x, y], [x + 1.5, y - tall]], color, 2.4);
        if (stage) oval(c, x + 1.8, y - tall - 2, 1.8, 3.4, stage === 2 ? '#f6dc7a' : '#d8cc62');
      }
    }
    shade(c, 0.12, 0.14, 0.86, 0.74);
    box(c, 0.12, 0.14, 0.86, 0.74, 0, 0.42, '#e9dcba', '#c5b48c');
    opening(c, 'l', 0.36, 0.74, 0.2, 0, 0.3);
    gable(c, 0.07, 0.08, 0.92, 0.8, 0.42, 0.34, WOODROOF, '#e9dcba');
    for (const [u, v] of [[1.05, 0.3], [1.22, 0.42]]) {
      const [x, y] = P(u, v);
      oval(c, x, y - 7, 9, 10, '#d9b84e');
      line(c, [[x - 7, y - 8], [x + 7, y - 8]], '#9a7b30', 2);
    }
    line(c, [P(0.05, 1.97, 0.12), P(1.97, 1.97, 0.12), P(1.97, 0.05, 0.12)], '#7a5630', 2.5);
  },
  granary(c) {
    plot(c, 2, '#bcae8a', 0.03);
    shade(c, 0.16, 0.16, 1.8, 1.6);
    box(c, 0.14, 0.14, 1.82, 1.62, 0, 0.18, '#b3a58a', '#938670', '#cabd9f');
    box(c, 0.24, 0.24, 1.72, 1.5, 0.18, 0.82, '#d7b783', '#b4955f');
    for (let u = 0.34; u < 1.72; u += 0.2) line(c, [P(u, 1.5, 0.18), P(u, 1.5, 0.82)], 'rgba(100,62,25,.4)', 2);
    opening(c, 'l', 0.5, 1.5, 0.26, 0.18, 0.62);
    opening(c, 'l', 1.16, 1.5, 0.26, 0.18, 0.62);
    opening(c, 'r', 0.7, 1.72, 0.3, 0.18, 0.62);
    gable(c, 0.14, 0.12, 1.82, 1.62, 0.82, 0.62, WOODROOF, '#d7b783');
    for (const [u, v] of [[0.4, 1.8], [0.58, 1.84], [0.5, 1.72], [1.86, 0.5], [1.88, 0.72]]) sack(c, u, v);
  },
  market(c) {
    plot(c, 1, '#d3c39b', 0.02);
    const stall = (u, v, color) => {
      for (const [du, dv] of [[0, 0], [0.34, 0]]) line(c, [P(u + du, v + dv), P(u + du, v + dv, 0.46)], '#6b4a2b', 2.5);
      box(c, u, v + 0.04, u + 0.34, v + 0.26, 0, 0.18, '#a97c4a', '#8a6138', '#c49a60');
      for (let i = 0; i < 3; i++) oval(c, ...P(u + 0.07 + i * 0.1, v + 0.15, 0.22), 4, 3.5, ['#d9542f', '#e2b23c', '#6d9a3a'][i]);
      for (let i = 0; i < 4; i++) {
        const a = u + (i * 0.34) / 4;
        poly(c, [P(a, v, 0.52), P(a + 0.085, v, 0.52), P(a + 0.085, v + 0.3, 0.38), P(a, v + 0.3, 0.38)], i % 2 ? '#f4ecd8' : color);
      }
      for (const du of [0, 0.34]) line(c, [P(u + du, v + 0.3), P(u + du, v + 0.3, 0.38)], '#6b4a2b', 2.5);
    };
    stall(0.1, 0.08, '#b8472f');
    stall(0.56, 0.2, '#3f7d8f');
    stall(0.14, 0.56, '#c28a2c');
    amphora(c, 0.66, 0.78);
    amphora(c, 0.8, 0.7);
    sack(c, 0.78, 0.86);
  },
  temple(c) {
    plot(c, 2, '#d5cbb0', 0.02);
    shade(c, 0.14, 0.14, 1.86, 1.86);
    box(c, 0.12, 0.12, 1.88, 1.88, 0, 0.12, '#cfc4a8', '#aea389', '#e3dac0');
    box(c, 0.22, 0.22, 1.78, 1.68, 0.12, 0.26, '#d9cfb4', '#b9ae94', '#ece4cc');
    box(c, 0.34, 0.32, 1.66, 1.2, 0.26, 1.04, '#efe6cd', '#c9bc9c');
    opening(c, 'l', 0.84, 1.2, 0.32, 0.26, 0.78);
    for (let v = 0.34; v < 1.3; v += 0.3) column(c, 1.68, v, 0.26, 1.02);
    for (let i = 0; i < 5; i++) column(c, 0.34 + i * 0.335, 1.56, 0.26, 1.02);
    box(c, 0.26, 0.24, 1.76, 1.64, 1.02, 1.14, '#f6eedb', '#d3c6a6');
    gable(c, 0.22, 0.2, 1.8, 1.68, 1.14, 0.46, TILE, '#f6eedb');
    oval(c, ...P(1.8, 0.94, 1.3), 4.5, 6.5, '#e8c45a');
    oval(c, ...P(1.8, 0.94, 1.66), 3.5, 5, '#e8c45a');
    box(c, 1.62, 1.72, 1.82, 1.9, 0.12, 0.34, '#d6ccb2', '#b4a98f', '#8d8478');
  },
  claypit(c) {
    plot(c, 1, '#b98d5c', 0.02);
    flat(c, 0.14, 0.14, 0.78, 0.78, '#99673e');
    flat(c, 0.24, 0.24, 0.68, 0.68, '#7d5030');
    flat(c, 0.34, 0.34, 0.58, 0.58, '#5f3a22');
    for (const [u, v, s] of [[0.84, 0.24, 1.2], [0.86, 0.46, 0.9], [0.2, 0.86, 1]]) {
      const [x, y] = P(u, v);
      poly(c, [[x - 13 * s, y], [x, y - 15 * s], [x + 13 * s, y], [x, y + 5 * s]], '#c87a4c');
      poly(c, [[x, y - 15 * s], [x + 13 * s, y], [x, y + 5 * s]], '#a65f39');
    }
    line(c, [P(0.66, 0.8), P(0.8, 0.66, 0.4)], '#6b4a2b', 3);
    line(c, [P(0.62, 0.84), P(0.7, 0.76)], '#9a958a', 8);
  },
  pottery(c) {
    plot(c, 1, '#c2ad84', 0.02);
    shade(c, 0.08, 0.1, 0.56, 0.62);
    box(c, 0.08, 0.1, 0.56, 0.62, 0, 0.44, '#e6d3ac', '#c2ac84');
    opening(c, 'l', 0.22, 0.62, 0.18, 0, 0.3);
    gable(c, 0.04, 0.05, 0.6, 0.67, 0.44, 0.3, TILE, '#e6d3ac');
    const [x, y] = P(0.76, 0.42);
    oval(c, x, y, 20, 10, '#8e5034');
    c.beginPath();
    c.ellipse(x, y, 20, 26, 0, Math.PI, TAU);
    c.fillStyle = '#b0673f';
    c.fill();
    oval(c, x + 6, y - 6, 6, 7, '#3c2014');
    oval(c, x + 6, y - 4, 3, 4, '#f0913a');
    for (const [u, v] of [[0.3, 0.84], [0.46, 0.86], [0.62, 0.8], [0.78, 0.74]]) amphora(c, u, v);
  },
  forum(c) {
    plot(c, 2, '#ddd2b4', 0.01);
    for (let i = 1; i < 8; i++) {
      line(c, [P(i / 4, 0.05), P(i / 4, 1.95)], '#c6b998', 1);
      line(c, [P(0.05, i / 4), P(1.95, i / 4)], '#c6b998', 1);
    }
    box(c, 0.06, 0.06, 1.94, 0.3, 0, 0.66, '#eee3c6', '#c8b996');
    box(c, 0.06, 0.3, 0.3, 1.94, 0, 0.66, '#eee3c6', '#c8b996');
    for (let i = 0; i < 6; i++) column(c, 0.46 + i * 0.28, 0.52, 0, 0.6);
    for (let i = 0; i < 6; i++) column(c, 0.52, 0.46 + i * 0.28, 0, 0.6);
    box(c, 0.02, 0.02, 1.96, 0.6, 0.6, 0.7, '#f4ecd6', '#d2c3a0', '#b8573a');
    box(c, 0.02, 0.6, 0.6, 1.96, 0.6, 0.7, '#f4ecd6', '#d2c3a0', '#b8573a');
    shade(c, 1.1, 1.1, 1.42, 1.42);
    box(c, 1.08, 1.08, 1.42, 1.42, 0, 0.3, '#cfc4a8', '#a99e84', '#e3dac0');
    const [x, y] = P(1.25, 1.25, 0.3);
    poly(c, [[x - 6, y], [x - 4, y - 24], [x + 4, y - 24], [x + 6, y]], '#c99b3c');
    oval(c, x, y - 29, 5, 5, '#e8c45a');
    line(c, [[x + 3, y - 20], [x + 13, y - 34]], '#e8c45a', 3);
    for (const [u, v] of [[1.8, 0.9], [0.9, 1.8]]) tree(c, u, v, 1, 0.6);
  },
  firehouse(c) {
    plot(c, 1, '#c9b78f', 0.02);
    shade(c, 0.1, 0.12, 0.9, 0.74);
    // Halle mit zwei Toren, dahinter der Wachturm mit Umgang und Glocke
    box(c, 0.06, 0.08, 0.38, 0.4, 0, 1.14, '#d9a67c', '#b27c55');
    opening(c, 'l', 0.17, 0.4, 0.1, 0.78, 0.98, '#4a3020');
    opening(c, 'r', 0.18, 0.38, 0.1, 0.78, 0.98, '#4a3020');
    box(c, 0.02, 0.04, 0.42, 0.44, 1.14, 1.2, '#8b6238', '#6b4a2b', '#b98d52');
    for (const [u, v] of [[0.05, 0.07], [0.39, 0.07], [0.05, 0.41], [0.39, 0.41]]) line(c, [P(u, v, 1.2), P(u, v, 1.62)], '#6b4a2b', 2.6);
    oval(c, ...P(0.22, 0.24, 1.47), 5, 6, '#e8c45a');
    oval(c, ...P(0.22, 0.24, 1.39), 6.4, 2.4, '#b8923a');
    poly(c, [P(0, 0.46, 1.6), P(0.44, 0.46, 1.6), P(0.22, 0.24, 1.86)], TILE[0], TILE[1]);
    poly(c, [P(0.44, 0.02, 1.6), P(0.44, 0.46, 1.6), P(0.22, 0.24, 1.86)], TILE[2], TILE[1]);
    box(c, 0.38, 0.1, 0.94, 0.72, 0, 0.5, '#e6c39a', '#bf9468');
    box(c, 0.38, 0.1, 0.942, 0.722, 0, 0.08, '#a8392a', '#852b20');
    for (const u of [0.43, 0.69]) {
      opening(c, 'l', u, 0.72, 0.19, 0, 0.36, '#a8392a');
      line(c, [P(u + 0.095, 0.722, 0.02), P(u + 0.095, 0.722, 0.35)], '#5f1f16', 1.6);
    }
    opening(c, 'r', 0.32, 0.94, 0.16, 0.18, 0.36, '#46607a');
    gable(c, 0.34, 0.04, 0.99, 0.78, 0.5, 0.3, TILE, '#e6c39a');
    // Löschwasser, Eimer und Leiter
    const [x, y] = P(0.2, 0.74);
    oval(c, x + 4, y + 1, 15, 7, 'rgba(45,30,10,.25)');
    poly(c, [[x - 13, y - 17], [x + 13, y - 17], [x + 12, y + 1], [x, y + 6], [x - 12, y + 1]], '#8b6238', '#5a3d20');
    line(c, [[x - 13, y - 9], [x, y - 4], [x + 13, y - 9]], '#4a3a2c', 2);
    oval(c, x, y - 17, 13, 6.5, '#b98d52');
    oval(c, x, y - 17, 10, 4.8, '#4aa8c6');
    oval(c, x - 3, y - 18.5, 3, 1.3, '#c8edf7');
    for (const [u, v] of [[0.46, 0.88], [0.6, 0.9]]) {
      const [a, b] = P(u, v);
      poly(c, [[a - 5, b - 9], [a + 5, b - 9], [a + 3.6, b], [a - 3.6, b]], '#a97c4a', '#5a3d20');
      oval(c, a, b - 9, 5, 2.2, '#62b0cc');
    }
    for (const d of [0, 0.09]) line(c, [P(0.8 + d, 0.94, 0), P(0.8 + d, 0.76, 0.56)], '#d9b26c', 2.4);
    for (let i = 1; i < 6; i++) line(c, [P(0.8, 0.94 - i * 0.03, i * 0.093), P(0.89, 0.94 - i * 0.03, i * 0.093)], '#d9b26c', 1.6);
  },
  ruin(c, { seed = 0 }) {
    plot(c, 1, '#6d6152', 0.03);
    for (let i = 0; i < 9; i++) {
      oval(c, ...P(0.16 + noise(seed, i, 1) * 0.68, 0.16 + noise(seed, i, 2) * 0.68), 9, 4.5, i % 2 ? 'rgba(30,24,20,.55)' : 'rgba(150,140,126,.5)');
    }
    // Abgebrochene Mauern: hinten hoch, vorn nur noch Reste
    const wall = (u0, v0, u1, v1, heights, face) => {
      const n = heights.length - 1;
      const at = (i) => [u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n];
      const top = heights.map((h, i) => P(...at(i), h));
      poly(c, [P(u0, v0), ...top, P(u1, v1)], face, 'rgba(25,15,8,.6)');
      line(c, top, '#2c231d', 3);
    };
    const jag = (k) => 0.12 + noise(seed, k, 4) * 0.16;
    wall(0.12, 0.14, 0.88, 0.14, [0.62, 0.5, 0.56, jag(1), 0.3, 0.2], '#a08a70');
    wall(0.12, 0.14, 0.12, 0.86, [0.62, 0.44, 0.5, jag(2), 0.16], '#7d6a55');
    flat(c, 0.2, 0.22, 0.8, 0.8, '#3a3029');
    for (const [a, b, d, e, h] of [[0.18, 0.7, 0.62, 0.22, 0.5], [0.28, 0.26, 0.78, 0.66, 0.36], [0.5, 0.84, 0.84, 0.4, 0.22]]) {
      const shift = noise(seed, a, 6) * 0.08;
      line(c, [P(a + shift, b), P(d, e - shift, h)], '#1f1813', 5);
      line(c, [P(a + shift, b, 0.02), P(d, e - shift, h + 0.02)], '#4b3a2d', 1.6);
    }
    wall(0.88, 0.5, 0.88, 0.88, [0.1, 0.24, 0.12], '#8d7861');
    wall(0.4, 0.88, 0.88, 0.88, [0.05, 0.16, 0.08, 0.2, 0.12], '#ab947a');
    for (let i = 0; i < 7; i++) {
      const [x, y] = P(0.22 + noise(seed, i, 7) * 0.6, 0.3 + noise(seed, i, 8) * 0.58);
      poly(c, [[x - 6, y], [x - 2, y - 6], [x + 4, y - 5], [x + 6, y + 1], [x, y + 3]], i % 3 ? '#8f8170' : '#b0553a', 'rgba(25,15,8,.4)');
    }
  },
  garden(c) {
    plot(c, 1, '#7fa24c', 0.03);
    flat(c, 0.42, 0.06, 0.58, 0.94, '#e0d0a2');
    flat(c, 0.06, 0.42, 0.94, 0.58, '#e0d0a2');
    for (const [u, v] of [[0.24, 0.24], [0.76, 0.24], [0.24, 0.76], [0.76, 0.76]]) {
      for (let i = 0; i < 7; i++) {
        oval(c, ...P(u - 0.12 + noise(u, i, v) * 0.24, v - 0.12 + noise(v, i, u) * 0.24, 0.03), 2.4, 2.4, i % 2 ? '#e4657a' : '#f3d864');
      }
    }
    tree(c, 0.22, 0.22, 1, 0.62);
    const [x, y] = P(0.5, 0.5);
    oval(c, x, y, 15, 7.5, '#e9e0c8');
    oval(c, x, y - 1, 10, 5, '#62b0cc');
    line(c, [[x, y - 2], [x, y - 13]], '#dff4fb', 2);
    tree(c, 0.78, 0.24, 2, 0.5);
    tree(c, 0.24, 0.78, 2, 0.5);
    tree(c, 0.78, 0.78, 1, 0.62);
  },
};

export function building(c, type, { level = 0, empty = false, stage = 2, seed = 0, links = 10 } = {}) {
  if (type === 'road') road(c, links);
  else if (type === 'house') house(c, level, empty, seed);
  else BUILD[type]?.(c, { stage, seed, empty });
}

/** Ruß auf allem, was schon gemalt ist: für brennende Gebäude. */
export function soot(c, span) {
  c.save();
  c.globalCompositeOperation = 'source-atop';
  const dark = c.createLinearGradient(0, -100, 0, span * 50);
  dark.addColorStop(0, 'rgba(20,10,5,.72)');
  dark.addColorStop(1, 'rgba(40,20,8,.3)');
  c.fillStyle = dark;
  c.fillRect(-span * 50 - 20, -120, span * 100 + 40, span * 50 + 140);
  c.restore();
}

/** Fläche, in der blaze() zeichnet; high = Höhe des Gebäudes in Feldern. */
export const blazeBox = (span, high) => [-span * 46 - 6, -high * 50 - 112, span * 46 + 44, span * 50 + 6];

/**
 * Brennendes Gebäude, Ursprung an seiner Ecke. stage 1 bis 3: so lange brennt es schon.
 * Flammen schlagen aus dem Dach und lecken unten an den beiden sichtbaren Wänden.
 */
export function blaze(c, span, high, stage, t) {
  const flame = (x, y, size, i) => {
    const h = size * (1 + Math.sin(t * 9 + i * 2.3) * 0.18 + Math.sin(t * 14 + i) * 0.1);
    const lean = Math.sin(t * 5 + i * 1.7) * size * 0.12 + size * 0.1;
    for (const [k, color] of [[1, 'rgba(214,66,24,.88)'], [0.72, 'rgba(244,138,40,.95)'], [0.42, '#ffe27a']]) {
      const [w, tall] = [size * 0.34 * k, h * k];
      c.beginPath();
      c.moveTo(x - w, y - w * 0.4);
      c.quadraticCurveTo(x - w * 1.1, y - tall * 0.5, x + lean * k, y - tall);
      c.quadraticCurveTo(x + w * 1.3, y - tall * 0.45, x + w, y - w * 0.4);
      c.quadraticCurveTo(x, y + w * 0.7, x - w, y - w * 0.4);
      c.fillStyle = color;
      c.fill();
    }
  };
  const [mx, my] = P(span / 2, span / 2, high * 0.75);
  const glow = c.createRadialGradient(mx, my, 4, mx, my, 50 * span + 20);
  glow.addColorStop(0, `rgba(255,170,60,${0.4 + Math.sin(t * 8) * 0.06})`);
  glow.addColorStop(1, 'rgba(255,120,30,0)');
  c.fillStyle = glow;
  c.fillRect(mx - 50 * span - 20, my - 50 * span - 20, 100 * span + 40, 100 * span + 40);
  for (let i = 0; i < 5 + stage; i++) {
    const rise = (t * 0.22 + i / (5 + stage)) % 1;
    const wide = 7 + rise * 13;
    oval(c, mx + rise * 26 + Math.sin(t * 0.9 + i * 2) * 5, my - 16 - rise * 78, wide, wide * 0.8, `rgba(52,42,38,${0.62 * (1 - rise)})`);
  }
  const n = (2 + stage) * span;
  for (let i = 0; i < n; i++) {
    const u = 0.16 + ((i + 0.5) / n) * (span - 0.32);
    const v = span * (0.3 + noise(i, 3) * 0.4);
    flame(...P(u, v, high * 0.82), 22 + noise(i, 4) * 12 + stage * 3, i);
  }
  for (let i = 0; i < stage * span; i++) {
    const a = 0.2 + ((i + 0.5) / (stage * span)) * (span - 0.4);
    if (i % 2) flame(...P(a, span - 0.12), 17 + noise(i, 5) * 8, i + 20);
    else flame(...P(span - 0.12, a), 17 + noise(i, 6) * 8, i + 30);
  }
  for (let i = 0; i < 6; i++) {
    const rise = (t * 0.6 + noise(i, 9)) % 1;
    oval(c, mx + (noise(i, 8) - 0.4) * 60 * span + rise * 14, my - rise * 70, 1.5, 1.5, `rgba(255,200,90,${1 - rise})`);
  }
}

/** Fläche [x0, y0, x1, y1] in Einheiten ab der Gebäudeecke, in der lively() zeichnet. */
export const LIVELY = Object.freeze({
  pottery: [-8, -60, 52, 14], temple: [-18, 40, 12, 86], forum: [-92, -28, 108, 24], well: [-20, 4, 20, 24],
  baths: [-40, -46, 76, 6], harbour: [22, -14, 56, 34], theatre: [-60, 30, 60, 88],
  ship: [-46, -52, 46, 52], fire: [-46, -40, 46, 60],
});

/**
 * Bewegte Zutaten über dem fertigen Bild: Rauch, Altarfeuer, Fahnen, Wellen. Dazu
 * 'ship' (Boot auf einem Wasserfeld) und 'fire' (brennendes Gebäude).
 */
export function lively(c, type, t) {
  if (type === 'ship') {
    const [x, y0] = P(0.5, 0.5);
    const y = y0 + Math.sin(t * 1.6) * 1.6;
    const roll = Math.sin(t * 1.1) * 1.8;
    oval(c, x + 2, y0 + 5, 38, 12, 'rgba(20,60,80,.35)');
    poly(c, [[x - 36, y - 9], [x + 36, y - 11], [x + 26, y + 7], [x - 24, y + 8]], '#8a5a34', '#5a3a20');
    poly(c, [[x - 36, y - 9], [x + 36, y - 11], [x + 33, y - 6], [x - 33, y - 4]], '#c9a05e');
    line(c, [[x - 36, y - 9], [x - 42, y - 20]], '#8a5a34', 4);
    line(c, [[x, y - 8], [x + roll, y - 48]], '#6b4a2b', 3);
    poly(c, [[x - 19 + roll, y - 44], [x + 20 + roll, y - 46], [x + 16, y - 16], [x - 14, y - 14]], '#f0e4c6', '#b8a47c');
    poly(c, [[x - 5 + roll, y - 45], [x + 6 + roll, y - 45.5], [x + 5, y - 15], [x - 3, y - 15]], '#b8472f');
    return;
  }
  if (type === 'fire') {
    for (let i = 0; i < 6; i++) {
      const rise = (t * 0.5 + i / 6) % 1;
      oval(c, Math.sin(i * 4) * 14 + rise * 14, 6 - rise * 36, 6 + rise * 6, 5 + rise * 5, `rgba(60,52,48,${0.55 * (1 - rise)})`);
    }
    for (let i = 0; i < 5; i++) {
      const x = -26 + i * 13;
      const h = 14 + Math.sin(t * 9 + i * 2.3) * 5 + (i % 2) * 5;
      const y = 38 - Math.abs(i - 2) * 5;
      oval(c, x, y - h / 2, 7, h, 'rgba(236,104,36,.9)');
      oval(c, x + 1, y - h / 3, 3.6, h * 0.6, '#ffd766');
    }
    return;
  }
  if (type === 'baths') {
    for (const [i, u] of [[0, 0.56], [1, 1.44]]) {
      const [x, y] = P(u, 0.52, 1.36 - i * 0.14);
      for (let n = 0; n < 3; n++) {
        const rise = (t * 0.28 + n / 3 + i * 0.4) % 1;
        oval(c, x + Math.sin(t + n * 2) * 3 + rise * 8, y - 2 - rise * 26, 3 + rise * 7, 2.6 + rise * 5, `rgba(255,255,255,${0.5 * (1 - rise)})`);
      }
    }
  } else if (type === 'harbour') {
    const [x, y] = P(1.62, 0.62, 0.1);
    const sway = Math.sin(t * 1.4) * 1.6;
    line(c, [[x + 34, y - 28], [x + 34 + sway, y - 22]], '#e6d8b4', 1.4);
    poly(c, [[x + 28 + sway, y - 22], [x + 40 + sway, y - 22], [x + 40 + sway, y - 11], [x + 28 + sway, y - 11]], '#b98a52', '#6b4a2b');
  } else if (type === 'theatre') {
    // Zwei Schauspieler auf der Bühne
    for (const [i, u] of [[0, 0.8], [1, 1.2]]) {
      const [x, y] = P(u + Math.sin(t * 0.7 + i * 3) * 0.08, 1.5, 0.18);
      poly(c, [[x - 4, y - 14], [x + 4, y - 14], [x + 6, y], [x - 6, y]], i ? '#4f7d8c' : '#8e4f8a');
      oval(c, x, y - 18, 3.8, 4, '#f4ecd8');
      const lift = Math.sin(t * 2.4 + i * 2) * 5;
      line(c, [[x + (i ? -4 : 4), y - 12], [x + (i ? -11 : 11), y - 13 - lift]], '#e0ac82', 2.2);
    }
  } else if (type === 'pottery') {
    const [x, y] = P(0.76, 0.42);
    for (let i = 0; i < 4; i++) {
      const rise = (t * 0.35 + i / 4) % 1;
      oval(c, x - 2 + rise * 18 + Math.sin(t + i * 2) * 2, y - 30 - rise * 46, 4 + rise * 9, 3.5 + rise * 7,
        `rgba(236,232,220,${0.6 * (1 - rise)})`);
    }
  } else if (type === 'temple') {
    const flick = Math.sin(t * 11) * 1.2 + Math.sin(t * 17);
    const [x, y] = P(1.72, 1.81, 0.36);
    oval(c, x, y - 6, 9, 9, 'rgba(255,190,80,.22)');
    oval(c, x, y - 6 - flick / 2, 4, 7 + flick, '#f0913a');
    oval(c, x, y - 4, 2, 4 + flick / 2, '#ffdc70');
  } else if (type === 'forum') {
    for (const [u, v] of [[1.85, 0.16], [0.16, 1.85]]) {
      const [x, y] = P(u, v, 0.7);
      line(c, [[x, y], [x, y - 30]], '#6b4a2b', 2);
      const wave = Math.sin(t * 4 + u) * 2.5;
      poly(c, [[x, y - 30], [x + 9, y - 28 + wave], [x + 18, y - 30 + wave / 2], [x + 18, y - 19 + wave / 2],
        [x + 9, y - 17 + wave], [x, y - 19]], '#a8392a');
    }
  } else if (type === 'well') {
    const [x, y] = P(0.5, 0.5);
    const ring = (t * 0.6) % 1;
    c.beginPath();
    c.ellipse(x, y - 12, 4 + ring * 12, 2 + ring * 6, 0, 0, TAU);
    c.strokeStyle = `rgba(210,240,255,${0.7 * (1 - ring)})`;
    c.lineWidth = 1.2;
    c.stroke();
  }
}

// --- Figuren ------------------------------------------------------------------

const TUNICS = ['#d9d2bd', '#b8472f', '#4f7d8c', '#c99a3a', '#7d8f4a'];
const DRESS = {
  carrier: '#9c6b3f', vendor: '#4f7d8c', collector: '#7a2f55', priest: '#f4f0e4',
  bearer: '#5f86a8', farmer: '#b58a3c', bather: '#e9efe9', actor: '#8e4f8a',
  fireman: '#b3301f',
};

/** Figur mit den Füßen im Ursprung, etwa 26 Einheiten hoch. facing: -1 links, 1 rechts. */
export function figure(c, w, facing) {
  const swing = Math.sin(w.phase) * 3.6;
  const color = DRESS[w.kind] ?? TUNICS[(w.tone ?? 0) % TUNICS.length];
  oval(c, 1, 0, 7, 3, 'rgba(30,20,5,.3)');
  line(c, [[-2, -9], [-2 + swing, 0]], '#8a5a3a', 2.8);
  line(c, [[2, -9], [2 - swing, 0]], '#8a5a3a', 2.8);
  poly(c, [[-4, -20], [4, -20], [6, -7], [-6, -7]], color, 'rgba(40,20,5,.55)');
  if (w.kind === 'collector' || w.kind === 'priest') line(c, [[-4, -19], [5, -9]], w.kind === 'priest' ? '#b8472f' : '#e8c45a', 2);
  oval(c, 0, -24, 4, 4.2, '#e0ac82');
  oval(c, -facing * 0.8, -26, 4, 2.6, w.kind === 'priest' ? '#f4f0e4' : '#4a3020');
  if (w.kind === 'fireman') {
    oval(c, 0, -27.5, 5.2, 3.4, '#d9a93f');
    line(c, [[0, -32], [-facing * 3, -30]], '#a8392a', 2.6);
    if (w.still) splash(c, w);
    else {
      const x = facing * 6;
      poly(c, [[x - 3.5, -12], [x + 3.5, -12], [x + 2.5, -5], [x - 2.5, -5]], '#8b6238', '#4a3020');
      oval(c, x, -12, 3.5, 1.5, '#7cc4dc');
    }
  } else if (w.kind === 'farmer') {
    oval(c, 0, -27, 7.5, 2.6, '#e6cd7a');
    line(c, [[facing * 4, -15], [facing * 12, -3]], '#6b4a2b', 2);
  } else if (w.kind === 'bearer' || w.load === 'pots') {
    oval(c, -facing * 6, -21, 3.6, 6, '#b8663c');
  } else if (w.load === 'grain') {
    oval(c, -facing * 5.5, -20, 6, 6.5, '#d8bd80');
  } else if (w.load === 'clay') {
    oval(c, -facing * 5.5, -19, 6, 5.5, '#b5653c');
  } else if (w.kind === 'bather') {
    line(c, [[-4, -18], [3, -12]], '#5fa3b8', 3.4);
  } else if (w.kind === 'actor') {
    oval(c, facing * 7, -15, 3.4, 4, '#f4ecd8');
    line(c, [[facing * 5.6, -14], [facing * 8.4, -14]], '#8d3a25', 1.4);
  } else if (w.kind === 'vendor') {
    oval(c, facing * 7, -10, 4.5, 3.5, '#a97c4a');
    oval(c, facing * 7, -13, 3, 2, '#d9542f');
  }
}

/** Eimer in hohem Bogen auf den Brand; w.dx, w.dy zeigen zum Gebäude. */
function splash(c, w) {
  const [tx, ty] = [(w.dx - w.dy) * 32, (w.dx + w.dy) * 16 - 26];
  const throwing = (w.phase * 0.11) % 1;
  const arm = throwing < 0.5 ? 1 : 0;
  const [bx, by] = [Math.sign(tx) * (5 + arm * 4), -13 - arm * 7];
  line(c, [[0, -17], [bx, by]], '#e0ac82', 2.4);
  poly(c, [[bx - 3.5, by - 3], [bx + 3.5, by - 3], [bx + 2.5, by + 4], [bx - 2.5, by + 4]], '#8b6238', '#4a3020');
  if (!arm) return;
  for (let i = 0; i < 14; i++) {
    const k = throwing * 2.6 - i * 0.045;
    if (k < 0 || k > 1) continue;
    const spread = (noise(i, 2) - 0.5) * 9 * k;
    oval(c, bx + (tx - bx) * k + spread, by + (ty - by) * k - Math.sin(k * Math.PI) * 15 + spread * 0.5,
      1.4 + noise(i, 4) * 1.3, 1.6 + noise(i, 4) * 1.5, i % 3 ? '#bfe6f5' : '#6fbfe0');
  }
}
/** Platz des Wasserbogens um die Füße. */
export const SPLASH_BOX = Object.freeze([-40, -66, 40, 12]);
