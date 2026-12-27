// Rennspiel (Prototyp) – das Auto: eigener Entwurf, ein flaches Coupé ohne reales Vorbild.
// Vorne ist +z, links +x, der Nullpunkt liegt am Boden in der Mitte. Die Schicht eines
// Eckpunkts ist hier das Material (PART); Lichter, Scheiben und Fugen malt der Shader.

import { Mesh } from './mesh.js';

export const PART = { body: 0, cabin: 1, plastic: 2, metal: 3, tyre: 4, rim: 5, dark: 6, wing: 7 };
export const WHEELS = [
  { x: 0.8, z: 1.38, front: true }, { x: -0.8, z: 1.38, front: true },
  { x: 0.81, z: -1.33, front: false }, { x: -0.81, z: -1.33, front: false },
];
export const WHEEL_RADIUS = 0.345;

/** Kurve durch Stützpunkte [z, Wert], weich verbunden. */
function curve(keys) {
  return (z) => {
    let i = 0;
    while (i < keys.length - 2 && z > keys[i + 1][0]) i++;
    const at = (k) => keys[Math.min(keys.length - 1, Math.max(0, k))];
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const span = c[0] - b[0];
    const t = Math.min(1, Math.max(0, (z - b[0]) / span));
    const m0 = ((c[1] - a[1]) / (c[0] - a[0] || 1)) * span;
    const m1 = ((d[1] - b[1]) / (d[0] - b[0] || 1)) * span;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1;
  };
}

const half = curve([[-2.24, 0.8], [-2.16, 0.87], [-1.9, 0.925], [-1.33, 0.965], [-0.6, 0.91], [0.3, 0.9], [1.38, 0.95], [1.9, 0.9], [2.15, 0.78], [2.32, 0.52]]);
const floor = curve([[-2.24, 0.36], [-2.0, 0.24], [-1.4, 0.17], [1.8, 0.16], [2.32, 0.22]]);
const belt = curve([[-2.24, 0.86], [-2.12, 0.93], [-1.4, 0.95], [-0.5, 0.88], [0.6, 0.83], [1.38, 0.81], [1.9, 0.7], [2.32, 0.5]]);
const crown = curve([[-2.24, 0.9], [-2.12, 0.98], [-1.4, 0.99], [-0.5, 0.94], [0.6, 0.93], [1.38, 0.86], [1.9, 0.74], [2.32, 0.52]]);

/** Halbes Profil eines Querschnitts, von unten Mitte über die Seite bis oben Mitte. */
function profile(z) {
  const [w, y0, y1, y2] = [half(z), floor(z), belt(z), crown(z)];
  const mid = y0 + (y1 - y0) * 0.52;
  const keys = [
    [0, y0], [w * 0.8, y0], [w * 0.95, y0 + 0.05], [w * 0.985, y0 + 0.16], [w, mid],
    [w * 0.985, y1 - 0.09], [w * 0.93, y1 - 0.015], [w * 0.84, y1 + 0.02], [w * 0.5, y2 - 0.005], [0, y2],
  ];
  const points = [];
  const steps = 4;
  for (let i = 0; i < keys.length - 1; i++) {
    const at = (k) => (k < 0 ? [-keys[1][0], keys[1][1]] : k >= keys.length ? [-keys.at(-2)[0], keys.at(-2)[1]] : keys[k]);
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      points.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t
        + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)));
    }
  }
  points.push([0, y2]);
  return points;
}

function mirrored(points, z) {
  const right = points.map(([x, y]) => [-x, y, z]);
  const left = points.map(([x, y]) => [x, y, z]).reverse();
  return [...right, ...left.slice(1)];
}

function buildBody(mesh) {
  const zs = [];
  for (let i = 0; i <= 64; i++) zs.push(-2.24 + (4.56 * i) / 64);
  const rows = zs.map((z) => mirrored(profile(z), z));
  mesh.grid(rows, rows.map((row) => row.map((p) => [p[2], p[1]])), PART.body, { flip: false });
  // Heck und Bug schließen: leicht gewölbte Flächen
  for (const [row, z, bulge, sign] of [[rows[0], -2.24, 0.05, -1], [rows.at(-1), 2.32, 0.07, 1]]) {
    const middle = [0, (Math.min(...row.map((p) => p[1])) + Math.max(...row.map((p) => p[1]))) / 2];
    const rings = [1, 0.97, 0.75, 0.5, 0.25, 0].map((k) => row.map((p) => [
      p[0] * k, middle[1] + (p[1] - middle[1]) * k, z + sign * bulge * Math.sqrt(1 - k * k)]));
    mesh.grid(rings, rings.map((ring) => ring.map((p) => [p[2], p[1]])), PART.body, { flip: sign < 0 });
  }
}

const roof = curve([[-1.82, 0.965], [-1.5, 1.07], [-1.0, 1.215], [-0.45, 1.285], [0.0, 1.29], [0.35, 1.23], [0.75, 1.06], [1.08, 0.885]]);
const sill = curve([[-1.82, 0.62], [-1.2, 0.755], [-0.4, 0.785], [0.4, 0.77], [1.08, 0.66]]);

function buildCabin(mesh) {
  const rows = [];
  const uvs = [];
  for (let i = 0; i <= 44; i++) {
    const z = -1.82 + (2.9 * i) / 44;
    const [w, y1, y0] = [sill(z), roof(z), Math.min(belt(z) - 0.04, roof(z) - 0.02)];
    const h = y1 - y0;
    const top = w * (1 - 0.3 * Math.min(1, h / 0.38));
    const keys = [[w, y0], [w * 0.985, y0 + h * 0.15], [(w + top) / 2 + 0.012, y0 + h * 0.55], [top + 0.01, y0 + h * 0.86], [top * 0.93, y0 + h * 0.965], [top * 0.75, y1 - 0.008], [top * 0.4, y1 + 0.008], [0, y1 + 0.014]];
    const line = [];
    const v = [];
    for (let k = 0; k < keys.length - 1; k++) {
      const at = (n) => keys[Math.min(keys.length - 1, Math.max(0, n))];
      const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      for (let q = 0; q < 3; q++) {
        const t = q / 3;
        line.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)));
        v.push((k + t) / (keys.length - 1));
      }
    }
    line.push(keys.at(-1));
    v.push(1);
    rows.push(mirrored(line, z));
    uvs.push([...v, ...[...v].reverse().slice(1)].map((u) => [z, u]));
  }
  mesh.grid(rows, uvs, PART.cabin);
}

/** Querliegende Röhre (Achse x) aus Ringen [x, Radius]. */
function tube(mesh, rings, layer, sides = 28) {
  const rows = rings.map(([x, r]) => Array.from({ length: sides + 1 }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    return [x, Math.sin(a) * r, Math.cos(a) * r];
  }));
  mesh.grid(rows, rows.map((row) => row.map(() => [0, 0])), layer, { flip: true });
}

/** Rad um den Ursprung, Außenseite bei +x. */
export function buildWheel() {
  const mesh = new Mesh();
  const R = WHEEL_RADIUS;
  tube(mesh, [[-0.12, 0.2], [-0.125, 0.3], [-0.105, R - 0.008], [-0.06, R], [0.06, R], [0.105, R - 0.008], [0.125, 0.3], [0.118, 0.25]], PART.tyre, 36);
  tube(mesh, [[0.118, 0.252], [0.125, 0.243], [0.09, 0.225], [-0.1, 0.215]], PART.rim, 36);
  tube(mesh, [[-0.02, 0.001], [-0.02, 0.17]], PART.metal, 24);
  tube(mesh, [[-0.06, 0.001], [-0.06, 0.23]], PART.dark, 24);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 2 * Math.PI + (i % 2 ? -0.13 : 0.13);
    const b = (i / 10) * 2 * Math.PI + (i % 2 ? 0.02 : -0.02);
    mesh.beam([0.095, Math.sin(b) * 0.045, Math.cos(b) * 0.045], [0.105, Math.sin(a) * 0.236, Math.cos(a) * 0.236], 0.036, PART.rim);
  }
  tube(mesh, [[0.12, 0.001], [0.118, 0.05], [0.07, 0.06]], PART.rim, 12);
  return mesh.finish();
}

export function buildCar() {
  const mesh = new Mesh();
  buildBody(mesh);
  buildCabin(mesh);
  // Dunkler Kern, damit man durch die Radkästen nicht hindurchsieht
  mesh.box(0, 0.2, -0.6, [1.24, 0.6, 2.5], 0, PART.dark);
  mesh.box(0, 0.2, 1.3, [1.2, 0.34, 1.4], 0, PART.dark);
  // Heckflügel
  const wing = [[-0.02, 0], [0.06, 0.026], [0.17, 0.03], [0.27, 0.012], [0.17, 0.004], [0.06, 0], [-0.02, 0]];
  const rows = [-0.86, -0.5, 0, 0.5, 0.86].map((x) => wing.map(([z, y]) => [x, 1.17 + y - 0.02 * Math.abs(x), -2.2 + z + 0.05 * Math.abs(x)]));
  mesh.grid(rows, rows.map((row) => row.map(() => [0, 0])), PART.wing, { flip: true });
  for (const side of [-1, 1]) {
    mesh.box(side * 0.86, 1.07, -2.05, [0.02, 0.14, 0.3], 0, PART.wing);
    mesh.box(side * 0.52, 0.95, -2.04, [0.03, 0.23, 0.13], 0, PART.plastic);
    // Außenspiegel
    mesh.box(side * 0.93, 0.93, 0.52, [0.2, 0.12, 0.09], side * 0.15, PART.wing);
    mesh.box(side * 0.8, 0.9, 0.53, [0.12, 0.04, 0.05], 0, PART.plastic);
    // Schweller
    mesh.box(side * 0.88, 0.13, 0.02, [0.1, 0.08, 1.75], 0, PART.plastic);
    // Auspuff
    const pipe = new Mesh();
    tube(pipe, [[0, 0.036], [0.01, 0.05], [0.24, 0.05]], PART.metal, 16);
    const base = mesh.count;
    for (let i = 0; i < pipe.data.length; i += 12) {
      const v = pipe.data.slice(i, i + 12);
      const place = ([x, y, z]) => [z, y, -x];
      const p = place(v);
      const n = place(v.slice(3, 6));
      mesh.data.push(p[0] + side * 0.56, p[1] + 0.33, p[2] * -1 - 2.34, n[0], n[1], -n[2], 0, 0, 1, 1, 1, PART.metal);
    }
    for (let i = 0; i < pipe.index.length; i += 3) mesh.index.push(base + pipe.index[i], base + pipe.index[i + 2], base + pipe.index[i + 1]);
  }
  // Diffusor und Frontlippe
  for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) mesh.box(x, 0.2, -2.12, [0.02, 0.17, 0.36], 0, PART.plastic);
  mesh.box(0, 0.17, -2.1, [1.5, 0.04, 0.3], 0, PART.plastic);
  mesh.box(0, 0.13, 2.08, [1.3, 0.035, 0.34], 0, PART.plastic);
  return mesh.finish();
}
