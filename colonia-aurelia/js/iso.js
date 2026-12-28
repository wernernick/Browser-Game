// Colonia Aurelia – Grundformen für alle isometrischen Grafiken. Nur Zeichenbefehle.
//
// Kachelkoordinaten: u nach rechts unten, v nach links unten, z nach oben, alles
// in Feldern. Eine Kachel ist 100 Einheiten breit und 50 hoch. P(u, v, z) rechnet um.
// Von hinten (kleines u, v) nach vorn zeichnen: Es gibt keine Tiefenprüfung.

export const TAU = Math.PI * 2;
export const sx = (u, v) => (u - v) * 50;
export const sy = (u, v, z = 0) => (u + v) * 25 - z * 50;
export const P = (u, v, z = 0) => [sx(u, v), sy(u, v, z)];

/** Fester „Zufall“, damit nichts flimmert. */
export const noise = (a, b = 0, k = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

// --- Grundformen -------------------------------------------------------------

export function poly(c, points, fill, edge) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = 1; c.stroke(); }
}
export function line(c, points, stroke, width) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
export function oval(c, x, y, rx, ry, fill) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}
export const flat = (c, u0, v0, u1, v1, fill, z = 0, edge) =>
  poly(c, [P(u0, v0, z), P(u1, v0, z), P(u1, v1, z), P(u0, v1, z)], fill, edge);
export const shade = (c, u0, v0, u1, v1) => flat(c, u0 + 0.08, v0 + 0.02, u1 + 0.14, v1 + 0.08, 'rgba(45,30,10,.22)');

/** Quader: linke Seite (v = v1), rechte Seite (u = u1) und Deckel. */
export function box(c, u0, v0, u1, v1, z0, z1, left, right, top) {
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
export function opening(c, side, at, edge, w, z0, z1, fill = '#4a3020') {
  const pts = side === 'l'
    ? [P(at, edge, z0), P(at + w, edge, z0), P(at + w, edge, z1), P(at, edge, z1)]
    : [P(edge, at, z0), P(edge, at + w, z0), P(edge, at + w, z1), P(edge, at, z1)];
  poly(c, pts, fill, '#e9dcc0');
}

export const TILE = ['#c8603c', '#a5462c', '#8d3a25'];
export const THATCH = ['#d9b65e', '#b8953f', '#9a7b30'];
export const WOODROOF = ['#b98d52', '#98703c', '#7d5a2e'];

/** Satteldach, First entlang u. colors: [vorn, Giebel, hinten]. */
export function gable(c, u0, v0, u1, v1, z, rise, colors, wall = '#e4d5b0') {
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

export function column(c, u, v, z0, z1) {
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

export function amphora(c, u, v, z = 0, s = 1) {
  const [x, y] = P(u, v, z);
  oval(c, x + 2 * s, y, 6 * s, 2.5 * s, 'rgba(40,20,5,.25)');
  oval(c, x, y - 8 * s, 5 * s, 8 * s, '#b8663c');
  c.fillStyle = '#9c5030';
  c.fillRect(x - 2 * s, y - 20 * s, 4 * s, 6 * s);
  oval(c, x - 1.6 * s, y - 10 * s, 1.6 * s, 4 * s, '#d8895a');
}
export function sack(c, u, v, z = 0) {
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

/** Kuppel auf Höhe z, r in Feldern. */
export function dome(c, u, v, z, r, color, dark) {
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

export const plot = (c, s, fill, inset = 0.04) => flat(c, inset, inset, s - inset, s - inset, fill);
