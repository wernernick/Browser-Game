// Colonia Aurelia – eigene Körper für den 3D-Rundgang. Nur Zahlen, kein WebGL.
//
//   buildModels()   { name: { data, count, half } }; data: je Ecke 20 Bytes
//                   (Lage 3 × float32, Normale 3 × int8 + 1, Farbe 3 × uint8 + Material)
//   groundMesh(city)  Boden, Straßen und Wasser der ganzen Karte im selben Format
//
// Maße in Feldern: u nach rechts, v zum Betrachter (die Schauseite liegt bei großem v),
// z nach oben. Gebäude stehen mit ihrer Mitte im Ursprung.

import { TERRAIN } from './config.js';

/** Werkstoffe; tour.js malt dafür Fugen, Ziegel, Wellen und bewegt Figuren. */
export const MATERIAL = Object.freeze({
  plain: 0, plaster: 1, tiles: 2, stone: 3, wood: 4, leaves: 5, water: 6, grass: 7, soil: 8,
  road: 9, glow: 10, crop: 11, cloth: 12, legLeft: 13, legRight: 14, blob: 15, thatch: 16, steam: 17,
});
const X = MATERIAL;

const WHITE = '#f6eedb';
const WALL = '#efe1c0';
const RED = '#a8452f';
const ROOF = '#c4603c';
const WOOD = '#8b6238';
const DARK = '#3f2a1c';
const GLASS = '#41586f';
const GOLD = '#e8c45a';
const STONE = '#cfc4a8';
const POOL = '#3f9fc0';

class Mesh {
  constructor(span = 1) {
    this.half = span / 2;
    this.points = [];
  }

  /**
   * Fläche aus drei oder vier Ecken [u, v, z]; out zeigt grob nach außen.
   * normals: eigene Richtung je Ecke, damit Rundes auch rund aussieht.
   */
  face(corners, out, color, material = X.plain, normals = null) {
    const [a, b, c] = corners;
    const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const length = Math.hypot(...n) || 1;
    const side = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1;
    n = n.map((k) => (k / length) * side);
    const order = corners.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of order) this.points.push([corners[i], normals?.[i] ?? n, color, material]);
  }

  box(u0, v0, u1, v1, z0, z1, color, material = X.plaster) {
    const f = (corners, out) => this.face(corners, out, color, material);
    f([[u0, v1, z0], [u1, v1, z0], [u1, v1, z1], [u0, v1, z1]], [0, 1, 0]);
    f([[u0, v0, z0], [u1, v0, z0], [u1, v0, z1], [u0, v0, z1]], [0, -1, 0]);
    f([[u1, v0, z0], [u1, v1, z0], [u1, v1, z1], [u1, v0, z1]], [1, 0, 0]);
    f([[u0, v0, z0], [u0, v1, z0], [u0, v1, z1], [u0, v0, z1]], [-1, 0, 0]);
    f([[u0, v0, z1], [u1, v0, z1], [u1, v1, z1], [u0, v1, z1]], [0, 0, 1]);
    if (z0 > 0.2) f([[u0, v0, z0], [u1, v0, z0], [u1, v1, z0], [u0, v1, z0]], [0, 0, -1]);
  }

  flat(u0, v0, u1, v1, z, color, material = X.stone) {
    this.face([[u0, v0, z], [u1, v0, z], [u1, v1, z], [u0, v1, z]], [0, 0, 1], color, material);
  }

  /** Satteldach mit Überstand; along: First entlang 'u' oder 'v'. */
  gable(u0, v0, u1, v1, z, rise, { along = 'u', color = ROOF, material = X.tiles, wall = WALL, over = 0.05 } = {}) {
    const at = along === 'u' ? (a, b, h) => [a, b, h] : (a, b, h) => [b, a, h];
    const [a0, b0, a1, b1] = along === 'u' ? [u0, v0, u1, v1] : [v0, u0, v1, u1];
    const mid = (b0 + b1) / 2;
    const drop = (rise * over) / (mid - b0);
    for (const [edge, end] of [[a0, -1], [a1, 1]]) {
      this.face([at(edge, b0, z), at(edge, b1, z), at(edge, mid, z + rise)], at(end, 0, 0), wall, X.plaster);
    }
    for (const [edge, side] of [[b0 - over, -1], [b1 + over, 1]]) {
      const low = z - drop;
      const [s, e] = [a0 - over, a1 + over];
      this.face([at(s, edge, low), at(e, edge, low), at(e, mid, z + rise), at(s, mid, z + rise)], at(0, side, 1), color, material);
      this.face([at(s, edge, low - 0.025), at(e, edge, low - 0.025), at(e, mid, z + rise - 0.025), at(s, mid, z + rise - 0.025)],
        at(0, -side, -1), WOOD, X.wood);
      this.face([at(s, edge, low - 0.025), at(e, edge, low - 0.025), at(e, edge, low), at(s, edge, low)], at(0, side, 0), color);
      for (const [a, end] of [[s, -1], [e, 1]]) {
        this.face([at(a, edge, low - 0.025), at(a, mid, z + rise - 0.025), at(a, mid, z + rise), at(a, edge, low)], at(end, 0, 0), color);
      }
    }
  }

  /** Zylinder oder Kegelstumpf. */
  round(u, v, z0, z1, r0, r1, color, material = X.plain, sides = 10) {
    const p = (i, r, z) => {
      const a = (i / sides) * Math.PI * 2;
      return [u + Math.cos(a) * r, v + Math.sin(a) * r, z];
    };
    for (let i = 0; i < sides; i++) {
      const out = [Math.cos(((i + 0.5) / sides) * Math.PI * 2), Math.sin(((i + 0.5) / sides) * Math.PI * 2), 0.01];
      const top = r1 < 1e-4;
      const lean = (r0 - r1) / (z1 - z0);
      const normal = (j) => {
        const a = (j / sides) * Math.PI * 2;
        const length = Math.hypot(1, lean);
        return [Math.cos(a) / length, Math.sin(a) / length, lean / length];
      };
      const [a, b] = [normal(i), normal(i + 1)];
      this.face(top ? [p(i, r0, z0), p(i + 1, r0, z0), [u, v, z1]]
        : [p(i, r0, z0), p(i + 1, r0, z0), p(i + 1, r1, z1), p(i, r1, z1)], out, color, material, top ? [a, b, out] : [a, b, b, a]);
      if (!top) this.face([p(i, r1, z1), p(i + 1, r1, z1), [u, v, z1]], [0, 0, 1], color, material);
    }
  }

  /** Kugel (oder obere Hälfte), mit k in der Höhe gestreckt. */
  ball(u, v, z, r, color, { material = X.plain, k = 1, half = false, sides = 8, rings = 5 } = {}) {
    const p = (i, j) => {
      const a = (i / sides) * Math.PI * 2;
      const b = half ? (j / rings) * Math.PI / 2 : (j / rings - 0.5) * Math.PI;
      return [u + Math.cos(a) * Math.cos(b) * r, v + Math.sin(a) * Math.cos(b) * r, z + Math.sin(b) * r * k];
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < sides; i++) {
        const middle = p(i + 0.5, j + 0.5);
        const out = [middle[0] - u, middle[1] - v, middle[2] - z];
        const last = j === rings - 1;
        const corners = j === 0 && !half ? [p(i, 1), p(i + 1, 1), p(i, 0)]
          : last ? [p(i, j), p(i + 1, j), p(i, j + 1)] : [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
        this.face(corners, out, color, material, corners.map(([a, b, c]) => {
          const n = [a - u, b - v, (c - z) / k / k];
          const length = Math.hypot(...n) || 1;
          return n.map((q) => q / length);
        }));
      }
    }
  }

  column(u, v, z0, z1, r = 0.032) {
    this.box(u - r * 1.6, v - r * 1.6, u + r * 1.6, v + r * 1.6, z0, z0 + r, WHITE, X.stone);
    this.round(u, v, z0 + r, z1 - r * 1.4, r, r * 0.84, WHITE, X.plain, 9);
    this.box(u - r * 1.6, v - r * 1.6, u + r * 1.6, v + r * 1.6, z1 - r * 1.4, z1, WHITE, X.plain);
  }

  /** Tür oder Fenster vor einer Wand. side: 'front' | 'back' | 'left' | 'right'. */
  opening(side, at, w, z0, z1, wall, color = GLASS, arch = false) {
    const t = side === 'front' || side === 'right' ? 1 : -1;
    const slab = (a, b, low, high, depth, fill, material) => (side === 'front' || side === 'back'
      ? this.box(a, Math.min(wall, wall + t * depth), b, Math.max(wall, wall + t * depth), low, high, fill, material)
      : this.box(Math.min(wall, wall + t * depth), a, Math.max(wall, wall + t * depth), b, low, high, fill, material));
    slab(at - 0.018, at + w + 0.018, z0 > 0.05 ? z0 - 0.02 : z0, z1 + 0.02, 0.008, WHITE, X.plain);
    slab(at, at + w, z0, z1, 0.012, color, color === WOOD ? X.wood : X.plain);
    if (arch) {
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        const half = (w / 2) * Math.cos((i / steps) * Math.PI / 2);
        slab(at + w / 2 - half, at + w / 2 + half, z1 + (w / 2) * (i / steps), z1 + (w / 2) * ((i + 1) / steps), 0.012, color, X.plain);
      }
    }
  }

  /** Fensterreihe auf allen vier Seiten eines Körpers. */
  windows(u0, v0, u1, v1, z0, z1, n, sides = ['front', 'back', 'left', 'right'], w = 0.09) {
    for (const side of sides) {
      const [a, b, wall] = { front: [u0, u1, v1], back: [u0, u1, v0], left: [v0, v1, u0], right: [v0, v1, u1] }[side];
      const count = Math.max(1, Math.round(n * (b - a)));
      for (let i = 0; i < count; i++) this.opening(side, a + ((i + 0.5) / count) * (b - a) - w / 2, w, z0, z1, wall);
    }
  }

  amphora(u, v, z = 0, s = 1) {
    this.round(u, v, z, z + 0.05 * s, 0.02 * s, 0.05 * s, '#b8663c', X.plain, 7);
    this.round(u, v, z + 0.05 * s, z + 0.13 * s, 0.05 * s, 0.018 * s, '#c0703f', X.plain, 7);
    this.round(u, v, z + 0.13 * s, z + 0.17 * s, 0.018 * s, 0.026 * s, '#9c5030', X.plain, 7);
  }

  sack(u, v, z = 0) {
    this.ball(u, v, z + 0.06, 0.065, '#cdb079', { k: 1.1, sides: 7, rings: 4 });
    this.round(u, v, z + 0.11, z + 0.16, 0.02, 0.03, '#a98c58', X.plain, 6);
  }

  crate(u, v, z, s) {
    this.box(u, v, u + s, v + s, z, z + s, '#b98a52', X.wood);
  }

  tree(u, v, kind, s = 1) {
    const trunk = (h, r) => this.round(u, v, 0, h * s, r * s, r * 0.7 * s, '#6b4a2b', X.wood, 6);
    if (kind === 0) {                            // Pinie
      trunk(0.62, 0.035);
      this.ball(u, v, 0.68 * s, 0.32 * s, '#4c7a3c', { material: X.leaves, k: 0.42 });
      this.ball(u + 0.09 * s, v - 0.06 * s, 0.76 * s, 0.2 * s, '#5d8c46', { material: X.leaves, k: 0.5 });
    } else if (kind === 1) {                     // Zypresse
      trunk(0.14, 0.03);
      this.ball(u, v, 0.55 * s, 0.13 * s, '#34603a', { material: X.leaves, k: 3.5, sides: 8, rings: 7 });
    } else {                                     // Ölbaum
      trunk(0.34, 0.04);
      this.ball(u, v, 0.47 * s, 0.2 * s, '#7d9a62', { material: X.leaves, k: 0.85 });
      this.ball(u + 0.13 * s, v + 0.05 * s, 0.42 * s, 0.14 * s, '#6f8d55', { material: X.leaves, k: 0.85 });
      this.ball(u - 0.12 * s, v - 0.05 * s, 0.43 * s, 0.15 * s, '#8aa66c', { material: X.leaves, k: 0.85 });
    }
  }

  person(u, v, z, color, s = 1) {
    this.round(u, v, z, z + 0.16 * s, 0.05 * s, 0.03 * s, color, X.plain, 7);
    this.ball(u, v, z + 0.2 * s, 0.032 * s, '#d9a27a', { sides: 7, rings: 5 });
  }

  finish() {
    const data = new ArrayBuffer(this.points.length * 20);
    const view = new DataView(data);
    this.points.forEach(([[u, v, z], n, color, material], i) => {
      const at = i * 20;
      view.setFloat32(at, u - this.half, true);
      view.setFloat32(at + 4, z, true);
      view.setFloat32(at + 8, v - this.half, true);
      view.setInt8(at + 12, Math.round(n[0] * 127));
      view.setInt8(at + 13, Math.round(n[2] * 127));
      view.setInt8(at + 14, Math.round(n[1] * 127));
      const rgb = parseInt(color.slice(1), 16);
      view.setUint8(at + 16, rgb >> 16);
      view.setUint8(at + 17, (rgb >> 8) & 255);
      view.setUint8(at + 18, rgb & 255);
      view.setUint8(at + 19, material);
    });
    return { data, count: this.points.length, half: this.half };
  }
}

const noise = (a, b = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

// --- Gebäude ------------------------------------------------------------------

function tent(m, u, v, color) {
  m.gable(u, v, u + 0.4, v + 0.4, 0.01, 0.4, { along: 'v', color, material: X.plain, wall: '#bda271', over: 0.01 });
  m.face([[u + 0.12, v + 0.413, 0.01], [u + 0.28, v + 0.413, 0.01], [u + 0.2, v + 0.413, 0.26]], [0, 1, 0], DARK);
}

const HOUSES = [
  (m) => {
    m.flat(0.05, 0.05, 0.95, 0.95, 0.008, '#a99a62', X.grass);
    tent(m, 0.08, 0.1, '#e8d6ab');
    tent(m, 0.52, 0.34, '#d9b889');
    for (let i = 0; i < 6; i++) m.ball(0.26 + Math.cos(i) * 0.07, 0.75 + Math.sin(i) * 0.07, 0.015, 0.025, '#8d867a', { sides: 5, rings: 3 });
    m.round(0.26, 0.75, 0.01, 0.14, 0.045, 0, '#ff9d3a', X.glow, 6);
  },
  (m) => {
    m.flat(0.03, 0.03, 0.97, 0.97, 0.008, '#b3a06c', X.soil);
    m.box(0.14, 0.16, 0.86, 0.78, 0, 0.36, '#c9a878', X.wood);
    m.opening('front', 0.42, 0.16, 0, 0.26, 0.78, DARK);
    m.windows(0.14, 0.16, 0.86, 0.78, 0.18, 0.27, 1.4, ['left', 'right', 'back'], 0.08);
    m.gable(0.14, 0.16, 0.86, 0.78, 0.36, 0.34, { color: '#cfa850', material: X.thatch, wall: '#c9a878', over: 0.08 });
    m.amphora(0.78, 0.88);
    m.amphora(0.68, 0.9, 0, 0.8);
  },
  (m) => {
    m.flat(0.02, 0.02, 0.98, 0.98, 0.008, '#c3b183', X.stone);
    m.box(0.1, 0.1, 0.9, 0.88, 0, 0.52, WALL);
    m.box(0.095, 0.095, 0.905, 0.885, 0, 0.11, '#b4614a');
    m.opening('front', 0.42, 0.16, 0, 0.3, 0.885, WOOD);
    for (const u of [0.18, 0.72]) m.opening('front', u, 0.1, 0.24, 0.38, 0.88);
    m.windows(0.1, 0.1, 0.9, 0.88, 0.24, 0.38, 2, ['left', 'right', 'back']);
    m.gable(0.1, 0.1, 0.9, 0.88, 0.52, 0.3);
  },
  (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#cbbd97', X.stone);
    m.box(0.06, 0.05, 0.94, 0.62, 0, 0.94, '#f2e8cc');
    m.windows(0.06, 0.05, 0.94, 0.62, 0.62, 0.78, 3);
    m.windows(0.06, 0.05, 0.94, 0.62, 0.22, 0.38, 2, ['left', 'right', 'back']);
    m.gable(0.06, 0.05, 0.94, 0.62, 0.94, 0.26, { wall: '#f2e8cc' });
    m.box(0.06, 0.62, 0.94, 0.94, 0, 0.44, '#e7cfa8');
    m.flat(0.06, 0.62, 0.94, 0.94, 0.445, '#b8573a', X.stone);
    m.opening('front', 0.42, 0.16, 0, 0.3, 0.94, WOOD);
    for (const u of [0.16, 0.72]) m.opening('front', u, 0.12, 0.16, 0.32, 0.94);
    m.box(0.06, 0.92, 0.94, 0.94, 0.54, 0.56, WHITE, X.plain);
    for (let i = 0; i <= 8; i++) m.round(0.07 + i * 0.1075, 0.93, 0.44, 0.55, 0.01, 0.01, WHITE, X.plain, 5);
  },
  (m) => villa(m, 0.64, '#f8f0da', false),
  (m) => villa(m, 0.92, '#f6e3c2', true),
  (m) => {
    m.box(0.01, 0.01, 0.99, 0.99, 0, 0.1, '#e3d9bd', X.stone);
    m.box(0.3, 0.94, 0.7, 1, 0, 0.05, '#e3d9bd', X.stone);
    m.box(0.05, 0.05, 0.95, 0.66, 0.1, 0.96, '#fbf3e0');
    m.windows(0.05, 0.05, 0.95, 0.66, 0.62, 0.82, 3.4);
    m.windows(0.05, 0.05, 0.95, 0.66, 0.26, 0.46, 3.4, ['left', 'right', 'back']);
    m.box(0.02, 0.02, 0.98, 0.69, 0.95, 1.02, GOLD, X.plain);
    m.round(0.5, 0.35, 1.02, 1.1, 0.27, 0.27, WHITE, X.plain, 16);
    m.ball(0.5, 0.35, 1.1, 0.27, '#d9a93f', { half: true, sides: 16, rings: 6 });
    m.round(0.5, 0.35, 1.36, 1.48, 0.02, 0, GOLD, X.plain, 6);
    m.opening('front', 0.41, 0.18, 0.1, 0.5, 0.66, '#6d2c20');
    for (const u of [0.2, 0.4, 0.6, 0.8]) m.column(u, 0.88, 0.1, 0.62, 0.03);
    m.box(0.14, 0.64, 0.86, 0.93, 0.62, 0.69, WHITE, X.plain);
    m.gable(0.14, 0.64, 0.86, 0.93, 0.69, 0.17, { along: 'v', wall: '#fbf3e0', over: 0.03 });
    m.ball(0.5, 0.935, 0.75, 0.035, GOLD);
    for (const u of [0.08, 0.92]) m.tree(u, 0.9, 1, 0.66);
    for (const u of [0.2, 0.74]) m.box(u, 0.66, u + 0.06, 0.672, 0.3, 0.84, RED, X.plain);
  },
];

function villa(m, height, color, tall) {
  m.flat(0, 0, 1, 1, 0.008, '#ddd0ae', X.stone);
  m.box(0.03, 0.03, 0.97, 0.38, 0, height, color);
  m.box(0.025, 0.025, 0.975, 0.385, 0, 0.09, RED);
  m.windows(0.03, 0.03, 0.97, 0.38, height - 0.3, height - 0.13, 4, ['front', 'back', 'left', 'right'], 0.08);
  if (tall) {
    m.box(0.025, 0.025, 0.975, 0.385, 0.44, 0.49, RED);
    m.windows(0.03, 0.03, 0.97, 0.38, 0.18, 0.34, 4, ['back', 'left', 'right'], 0.08);
  }
  m.gable(0.03, 0.03, 0.97, 0.38, height, 0.24, { wall: color });
  m.box(0.03, 0.38, 0.3, 0.97, 0, 0.44, color);
  m.opening('front', 0.1, 0.13, 0, 0.3, 0.97, WOOD);
  m.windows(0.03, 0.42, 0.3, 0.97, 0.2, 0.32, 3, ['left']);
  m.gable(0.03, 0.38, 0.3, 0.97, 0.44, 0.14, { along: 'v', wall: color, over: 0.04 });
  m.flat(0.32, 0.4, 0.97, 0.97, 0.012, '#86a955', X.grass);
  m.flat(0.46, 0.52, 0.86, 0.84, 0.016, '#e8dfc6', X.stone);
  m.flat(0.51, 0.57, 0.81, 0.79, 0.02, POOL, X.water);
  for (const u of [0.35, 0.5, 0.65, 0.8, 0.95]) m.column(u, 0.95, 0, 0.4, 0.024);
  if (tall) for (const v of [0.45, 0.62, 0.79]) m.column(0.95, v, 0, 0.4, 0.024);
  m.box(0.32, 0.92, 0.98, 0.98, 0.4, 0.45, WHITE, X.plain);
  if (tall) m.box(0.92, 0.4, 0.98, 0.98, 0.4, 0.45, WHITE, X.plain);
  m.tree(0.4, 0.47, 1, 0.62);
  m.tree(0.9, 0.47, 1, 0.62);
}

/** people = false: leer, solange es brennt. */
function theatre(m, people) {
  m.flat(0, 0, 2, 2, 0.008, '#d6c9a6', X.stone);
  const [cu, cv] = [1, 1.04];
  const tiers = 6;
  const r = (i) => 0.96 - i * 0.115;
  const h = (i) => 0.9 - i * 0.14;
  const p = (j, radius, z) => {
    const a = Math.PI + (Math.PI * j) / 20;
    return [cu + Math.cos(a) * radius, cv + Math.sin(a) * radius, z];
  };
  for (let j = 0; j < 20; j++) {
    const a = Math.PI + (Math.PI * (j + 0.5)) / 20;
    const out = [Math.cos(a), Math.sin(a), 0];
    const inward = out.map((k) => -k);
    m.face([p(j, r(0), 0), p(j + 1, r(0), 0), p(j + 1, r(0), h(0)), p(j, r(0), h(0))], out, '#cdb88c', X.stone);
    for (let i = 0; i < tiers; i++) {
      m.face([p(j, r(i), h(i)), p(j + 1, r(i), h(i)), p(j + 1, r(i + 1), h(i)), p(j, r(i + 1), h(i))], [0, 0, 1], i % 2 ? '#efe3c6' : '#e2d3b0', X.plain);
      const low = i + 1 < tiers ? h(i + 1) : 0;
      m.face([p(j, r(i + 1), low), p(j + 1, r(i + 1), low), p(j + 1, r(i + 1), h(i)), p(j, r(i + 1), h(i))], inward, '#d3c096', X.plain);
      if (people && noise(i, j) > 0.45) {
        const [u, v] = p(j + 0.5, r(i) - 0.06, 0);
        m.person(u, v, h(i) - 0.03, ['#b8472f', '#4f7d8c', '#c99a3a', '#f4f0e4'][(i + j) % 4], 0.75);
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < tiers; i++) {
      m.face([[cu + side * r(i), cv, 0], [cu + side * r(i + 1), cv, 0], [cu + side * r(i + 1), cv, h(i)], [cu + side * r(i), cv, h(i)]], [0, 1, 0], '#d8c49a', X.stone);
    }
  }
  m.round(1, 1.1, 0, 0.014, 0.27, 0.27, '#c98a5c', X.soil, 18);
  m.box(0.24, 1.42, 1.76, 1.84, 0, 0.14, '#b07c4e', X.wood);
  for (const u of [0.28, 1.72]) {
    m.column(u, 1.78, 0.14, 0.74, 0.035);
    m.ball(u, 1.78, 0.78, 0.045, GOLD);
    m.box(u < 1 ? u : u - 0.16, 1.775, u < 1 ? u + 0.16 : u, 1.785, 0.14, 0.68, RED, X.plain);
  }
  m.box(0.26, 1.765, 1.74, 1.795, 0.66, 0.69, WOOD, X.wood);
  if (!people) return;
  m.person(0.8, 1.6, 0.14, '#8e4f8a');
  m.person(1.2, 1.56, 0.14, '#4f7d8c');
}

const BUILD = {
  plot: [1, (m) => {
    m.flat(0.05, 0.05, 0.95, 0.95, 0.008, '#b89b66', X.soil);
    for (const [u, v] of [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]) m.round(u, v, 0, 0.18, 0.02, 0.016, WOOD, X.wood, 5);
    for (const [a, b, c, d] of [[0.1, 0.1, 0.9, 0.1], [0.1, 0.9, 0.9, 0.9], [0.1, 0.1, 0.1, 0.9], [0.9, 0.1, 0.9, 0.9]]) {
      m.box(a - 0.004, b - 0.004, c + 0.004, d + 0.004, 0.13, 0.138, '#efe3c2', X.plain);
    }
  }],
  well: [1, (m) => {
    m.flat(0.08, 0.08, 0.92, 0.92, 0.008, '#b9ab85', X.stone);
    m.round(0.5, 0.5, 0, 0.2, 0.27, 0.27, '#a59d8e', X.stone, 14);
    m.round(0.5, 0.5, 0.2, 0.205, 0.2, 0.2, '#2f6f92', X.water, 14);
    for (const u of [0.26, 0.74]) m.box(u - 0.02, 0.48, u + 0.02, 0.52, 0.1, 0.62, WOOD, X.wood);
    m.round(0.5, 0.5, 0.5, 0.52, 0.03, 0.03, WOOD, X.wood, 6);
    m.gable(0.2, 0.26, 0.8, 0.74, 0.62, 0.2, { wall: WOOD });
    m.amphora(0.84, 0.8);
  }],
  granary: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#bcae8a', X.stone);
    m.box(0.12, 0.12, 1.88, 1.66, 0, 0.16, '#b3a58a', X.stone);
    m.box(0.2, 0.2, 1.8, 1.54, 0.16, 0.86, '#d7b783', X.wood);
    for (const u of [0.42, 1.24]) m.opening('front', u, 0.32, 0.16, 0.6, 1.54, DARK);
    m.windows(0.2, 0.2, 1.8, 1.54, 0.6, 0.72, 2, ['left', 'right', 'back'], 0.12);
    m.gable(0.2, 0.2, 1.8, 1.54, 0.86, 0.5, { color: '#a87c48', material: X.thatch, wall: '#d7b783', over: 0.1 });
    for (const [u, v] of [[0.3, 1.78], [0.46, 1.82], [0.38, 1.72], [1.66, 1.8], [1.5, 1.84]]) m.sack(u, v);
    m.crate(0.9, 1.72, 0, 0.18);
  }],
  market: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#d3c39b', X.stone);
    const stall = (u, v, color) => {
      for (const [du, dv] of [[0, 0], [0.36, 0], [0, 0.3], [0.36, 0.3]]) {
        m.round(u + du, v + dv, 0, dv ? 0.4 : 0.52, 0.012, 0.012, WOOD, X.wood, 5);
      }
      m.box(u + 0.01, v + 0.08, u + 0.35, v + 0.27, 0, 0.18, '#a97c4a', X.wood);
      for (let i = 0; i < 9; i++) {
        m.ball(u + 0.06 + (i % 5) * 0.06, v + 0.13 + Math.floor(i / 5) * 0.07, 0.2, 0.026, ['#d9542f', '#e2b23c', '#6d9a3a'][(i + Math.floor(u * 10)) % 3], { sides: 6, rings: 4 });
      }
      for (let i = 0; i < 6; i++) {
        const a = u - 0.02 + i * 0.0667;
        m.face([[a, v - 0.03, 0.54], [a + 0.0667, v - 0.03, 0.54], [a + 0.0667, v + 0.35, 0.38], [a, v + 0.35, 0.38]], [0, 0.3, 1], i % 2 ? '#f4ecd8' : color);
      }
    };
    stall(0.08, 0.56, '#b8472f');
    stall(0.55, 0.52, '#3f7d8f');
    stall(0.3, 0.06, '#c28a2c');
    m.amphora(0.12, 0.3);
    m.amphora(0.2, 0.22);
    m.sack(0.86, 0.3);
  }],
  temple: [2, (m) => {
    m.box(0.06, 0.06, 1.94, 1.96, 0, 0.07, STONE, X.stone);
    m.box(0.13, 0.13, 1.87, 1.86, 0.07, 0.14, '#d9cfb4', X.stone);
    m.box(0.2, 0.2, 1.8, 1.76, 0.14, 0.21, '#e6dcc3', X.stone);
    m.box(0.48, 0.36, 1.52, 1.24, 0.21, 1.06, '#efe6cd');
    m.opening('front', 0.82, 0.36, 0.21, 0.82, 1.24, '#6d4326');
    for (let i = 0; i < 5; i++) {
      m.column(0.3 + i * 0.35, 1.64, 0.21, 1.06, 0.05);
      m.column(0.3 + i * 0.35, 0.28, 0.21, 1.06, 0.05);
    }
    for (let i = 1; i < 5; i++) for (const u of [0.3, 1.7]) m.column(u, 0.28 + i * 0.272, 0.21, 1.06, 0.05);
    m.box(0.2, 0.18, 1.8, 1.74, 1.06, 1.18, WHITE, X.plain);
    m.gable(0.2, 0.18, 1.8, 1.74, 1.18, 0.4, { along: 'v', wall: '#e9d9b6', over: 0.06 });
    m.ball(1, 1.75, 1.32, 0.07, GOLD);
    m.round(1, 1.76, 1.58, 1.74, 0.03, 0, GOLD, X.plain, 6);
    m.box(0.9, 1.8, 1.1, 1.94, 0.07, 0.3, '#d6ccb2', X.stone);
    m.round(1, 1.87, 0.3, 0.46, 0.05, 0, '#ff9d3a', X.glow, 7);
  }],
  claypit: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#b98d5c', X.soil);
    for (const [r, z, color] of [[0.36, 0.05, '#a87246'], [0.27, 0.045, '#8a5a36'], [0.18, 0.04, '#5f3a22']]) {
      m.round(0.42, 0.46, 0, z + (0.36 - r) * 0.1, r, r - 0.05, color, X.soil, 12);
    }
    for (const [u, v, r] of [[0.84, 0.24, 0.16], [0.82, 0.6, 0.13], [0.2, 0.86, 0.13]]) m.round(u, v, 0, r * 1.2, r, 0.02, '#c87a4c', X.soil, 8);
    m.box(0.55, 0.82, 0.8, 0.96, 0.07, 0.15, WOOD, X.wood);
    m.ball(0.67, 0.89, 0.15, 0.08, '#c87a4c', { k: 0.5, sides: 7 });
  }],
  pottery: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#c2ad84', X.stone);
    m.box(0.06, 0.06, 0.6, 0.66, 0, 0.44, '#e6d3ac');
    m.opening('front', 0.24, 0.18, 0, 0.3, 0.66, DARK);
    m.windows(0.06, 0.06, 0.6, 0.66, 0.22, 0.34, 2, ['left', 'back']);
    m.gable(0.06, 0.06, 0.6, 0.66, 0.44, 0.24, { wall: '#e6d3ac' });
    m.round(0.79, 0.42, 0, 0.06, 0.2, 0.2, '#8e5034', X.stone, 12);
    m.ball(0.79, 0.42, 0.06, 0.19, '#b0673f', { half: true, k: 1.5, sides: 12 });
    m.round(0.79, 0.42, 0.3, 0.42, 0.05, 0.04, '#8e5034', X.plain, 8);
    m.box(0.74, 0.59, 0.84, 0.62, 0.02, 0.14, '#ff8a2a', X.glow);
    for (let i = 0; i < 7; i++) m.amphora(0.1 + i * 0.13, 0.84 + (i % 2) * 0.07, 0, 0.9);
  }],
  forum: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.01, '#ddd2b4', X.stone);
    m.box(0.04, 0.04, 1.96, 0.2, 0, 0.66, '#eee3c6');
    m.box(0.04, 0.2, 0.2, 1.96, 0, 0.66, '#eee3c6');
    m.box(1.8, 0.2, 1.96, 1.96, 0, 0.66, '#eee3c6');
    for (let i = 0; i < 6; i++) {
      m.column(0.5 + i * 0.2, 0.52, 0, 0.62, 0.032);
      m.column(0.5, 0.52 + i * 0.27, 0, 0.62, 0.032);
      m.column(1.5, 0.52 + i * 0.27, 0, 0.62, 0.032);
    }
    for (let i = 0; i < 4; i++) m.opening('front', 0.62 + i * 0.22, 0.1, 0, 0.36, 0.2, '#7a3a28');
    m.box(0.02, 0.02, 1.98, 0.57, 0.62, 0.7, '#f4ecd6', X.plain);
    m.box(0.02, 0.57, 0.55, 1.98, 0.62, 0.7, '#f4ecd6', X.plain);
    m.box(1.45, 0.57, 1.98, 1.98, 0.62, 0.7, '#f4ecd6', X.plain);
    m.flat(0.03, 0.03, 1.97, 0.56, 0.705, ROOF, X.tiles);
    m.box(0.86, 1.02, 1.14, 1.3, 0, 0.1, STONE, X.stone);
    m.box(0.9, 1.06, 1.1, 1.26, 0.1, 0.36, '#e3dac0', X.stone);
    m.round(1, 1.16, 0.36, 0.62, 0.07, 0.045, '#c99b3c', X.plain, 9);
    m.ball(1, 1.16, 0.67, 0.045, GOLD);
    m.box(1.03, 1.14, 1.06, 1.17, 0.52, 0.8, GOLD, X.plain);
    for (const u of [0.72, 1.28]) m.tree(u, 1.72, 1, 0.7);
    for (const u of [0.12, 1.88]) {
      m.round(u, 1.9, 0.7, 1.12, 0.012, 0.012, WOOD, X.wood, 5);
      m.box(u, 1.89, u + 0.22, 1.9, 0.96, 1.1, RED, X.plain);
    }
  }],
  garden: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.01, '#7fa24c', X.grass);
    m.flat(0.42, 0, 0.58, 1, 0.014, '#e0d0a2', X.soil);
    m.flat(0, 0.42, 1, 0.58, 0.014, '#e0d0a2', X.soil);
    m.round(0.5, 0.5, 0, 0.09, 0.17, 0.17, '#e9e0c8', X.stone, 14);
    m.round(0.5, 0.5, 0.09, 0.094, 0.14, 0.14, POOL, X.water, 14);
    m.round(0.5, 0.5, 0.09, 0.26, 0.025, 0.02, WHITE, X.plain, 8);
    m.round(0.5, 0.5, 0.26, 0.29, 0.03, 0.07, WHITE, X.plain, 10);
    for (const [u, v] of [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78]]) {
      for (let i = 0; i < 10; i++) {
        const a = noise(u * 9 + i, v) * 6.3;
        const r = 0.05 + noise(v * 7, i) * 0.13;
        m.ball(u + Math.cos(a) * r, v + Math.sin(a) * r, 0.035, 0.018, ['#e4657a', '#f3d864', '#f4f0e6'][i % 3], { sides: 5, rings: 3 });
      }
      m.tree(u, v, (u + v) === 1 ? 2 : 1, 0.55);
    }
  }],
  baths: [2, (m) => {
    m.flat(0, 0, 2, 2, 0.01, '#d9cdae', X.stone);
    m.box(0.08, 0.06, 1.92, 1.02, 0, 0.74, '#f0ddb9');
    m.box(0.075, 0.055, 1.925, 1.025, 0, 0.1, '#3f7d8f');
    m.box(0.04, 0.02, 1.96, 1.06, 0.72, 0.8, WHITE, X.plain);
    for (const [u, r] of [[0.58, 0.38], [1.42, 0.29]]) {
      m.round(u, 0.54, 0.8, 0.86, r, r, WHITE, X.plain, 18);
      m.ball(u, 0.54, 0.86, r, '#c98f6a', { half: true, k: 0.85, sides: 18, rings: 6 });
    }
    for (const u of [0.2, 0.52, 1.32, 1.64]) m.opening('front', u, 0.16, 0.16, 0.44, 1.02, '#4f7d8c', true);
    m.opening('front', 0.87, 0.26, 0, 0.46, 1.02, WOOD, true);
    m.windows(0.08, 0.06, 1.92, 1.02, 0.3, 0.52, 2, ['left', 'right', 'back'], 0.14);
    m.box(0.16, 1.16, 1.84, 1.8, 0, 0.05, '#f3ead2', X.stone);
    m.flat(0.26, 1.25, 1.74, 1.71, 0.056, '#4aa8c6', X.water);
    for (let i = 0; i < 6; i++) m.column(0.1 + i * 0.36, 1.92, 0, 0.36, 0.028);
    m.box(0.04, 1.88, 1.96, 1.96, 0.36, 0.42, WHITE, X.plain);
    m.person(0.5, 1.38, -0.02, '#d9a27a', 0.9);
    m.person(1.4, 1.52, -0.02, '#c98f6a', 0.9);
  }],
  theatre: [2, (m) => theatre(m, true)],
  theatreEmpty: [2, (m) => theatre(m, false)],
  harbour: [2, (m) => {
    m.box(0, 0, 2, 2, -0.08, 0.03, '#bdb095', X.stone);
    m.box(0.14, 0.12, 1.32, 0.92, 0.03, 0.66, '#dcae84');
    for (const u of [0.26, 0.6, 0.94]) m.opening('front', u, 0.24, 0.03, 0.36, 0.92, DARK, true);
    m.windows(0.14, 0.12, 1.32, 0.92, 0.36, 0.5, 2, ['left', 'right', 'back'], 0.12);
    m.gable(0.14, 0.12, 1.32, 0.92, 0.66, 0.34, { wall: '#dcae84', over: 0.08 });
    m.box(1.6, 0.44, 1.66, 0.5, 0.03, 1.04, WOOD, X.wood);
    m.box(1.6, 0.44, 1.66, 1.12, 0.98, 1.04, WOOD, X.wood);
    m.box(1.627, 1.06, 1.633, 1.066, 0.42, 0.98, '#e6d8b4', X.plain);
    m.crate(1.55, 0.98, 0.26, 0.16);
    for (const [u, v, s] of [[0.24, 1.3, 0.22], [0.5, 1.34, 0.2], [0.32, 1.56, 0.17], [1.5, 1.5, 0.22]]) m.crate(u, v, 0.03, s);
    m.crate(0.32, 1.34, 0.25, 0.18);
    for (const [u, v] of [[1, 1.3], [1.12, 1.36], [1.02, 1.46], [1.16, 1.5], [1.28, 1.42]]) m.amphora(u, v, 0.03, 1.1);
    m.sack(0.8, 1.7, 0.03);
    m.sack(0.94, 1.74, 0.03);
    for (const [u, v] of [[0.08, 1.92], [1, 1.92], [1.92, 1.92], [1.92, 1], [1.92, 0.08], [0.08, 1]]) m.round(u, v, 0.03, 0.15, 0.03, 0.036, '#5a4632', X.wood, 7);
  }],
  ship: [1, (m) => {
    const hull = [[-0.62, 0.05, 0.16], [-0.4, 0.17, 0.1], [0, 0.2, 0.08], [0.4, 0.17, 0.1], [0.62, 0.05, 0.18]];
    for (let i = 0; i < hull.length - 1; i++) {
      const [a, w, z] = hull[i];
      const [b, x, y] = hull[i + 1];
      for (const s of [-1, 1]) {
        m.face([[0.5 + a, 0.5 + s * w * 0.6, -0.12], [0.5 + b, 0.5 + s * x * 0.6, -0.12], [0.5 + b, 0.5 + s * x, y], [0.5 + a, 0.5 + s * w, z]], [0, s, 0], '#8a5a34', X.wood);
      }
      m.face([[0.5 + a, 0.5 - w, z - 0.03], [0.5 + b, 0.5 - x, y - 0.03], [0.5 + b, 0.5 + x, y - 0.03], [0.5 + a, 0.5 + w, z - 0.03]], [0, 0, 1], '#c9a05e', X.wood);
    }
    m.round(0.5, 0.5, 0, 0.92, 0.022, 0.016, WOOD, X.wood, 6);
    m.box(0.49, 0.14, 0.51, 0.86, 0.8, 0.82, WOOD, X.wood);
    for (let i = 0; i < 5; i++) {
      const v = 0.16 + i * 0.136;
      m.face([[0.53, v, 0.8], [0.53, v + 0.136, 0.8], [0.58, v + 0.136, 0.3], [0.58, v, 0.3]], [1, 0, 0], i % 2 ? '#b8472f' : '#f0e4c6');
    }
  }],
  fire: [1, (m) => {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      m.round(0.5 + Math.cos(a) * 0.28, 0.5 + Math.sin(a) * 0.28, 0.3, 0.75 + noise(i) * 0.3, 0.12, 0, i % 2 ? '#ff7a24' : '#ffc64a', X.glow, 6);
    }
  }],
  // Brand; steht an den Stellen aus BLAZE_SPOTS leicht in Dach oder Boden versenkt.
  blaze: [1, (m) => {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.1 + noise(i, 2) * 0.26;
      const [u, v, h] = [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, 0.52 + noise(i) * 0.46];
      m.round(u, v, -0.1, 0.02, 0.05, 0.11, '#e2521c', X.glow, 7);
      m.round(u, v, 0.02, h, 0.11, 0, i % 3 ? '#f07a22' : '#e2521c', X.glow, 7);
      m.round(u + 0.03, v + 0.03, 0, h * 0.66, 0.075, 0, '#ffcf52', X.glow, 6);
    }
  }],
  // Flammen, die unten aus den Wänden schlagen
  embers: [1, (m) => {
    for (const [i, [u, v]] of [[0.02, 0.3], [0.02, 0.72], [0.98, 0.25], [0.98, 0.66], [0.3, 0.98], [0.7, 0.98], [0.34, 0.02], [0.75, 0.02]].entries()) {
      // Drei Zungen nebeneinander, bauchig und verschieden hoch; die helle steht vorn.
      const [du, dv] = [Math.sign(u - 0.5) * (Math.abs(u - 0.5) > 0.4), Math.sign(v - 0.5) * (Math.abs(v - 0.5) > 0.4)];
      for (const [k, side, front, r, color] of [[1, 0, 0, 0.045, '#e2521c'], [0.62, 0.05, 0.01, 0.034, '#f07a22'], [0.5, -0.03, 0.03, 0.026, '#ffcf52']]) {
        const h = (0.14 + noise(i, 7) * 0.14) * k;
        const [a, b] = [u + side * Math.abs(dv) + front * du, v + side * Math.abs(du) + front * dv];
        m.round(a, b, 0, h * 0.3, r * 0.5, r, color, X.glow, 7);
        m.round(a, b, h * 0.3, h, r, 0, color, X.glow, 7);
      }
    }
  }],
  firehouse: [1, (m) => {
    m.flat(0, 0, 1, 1, 0.008, '#c9b78f', X.stone);
    m.box(0.36, 0.1, 0.95, 0.7, 0, 0.5, '#e6c39a');
    m.box(0.35, 0.09, 0.96, 0.71, 0, 0.09, '#a8392a', X.stone);
    for (const u of [0.42, 0.69]) m.opening('front', u, 0.2, 0.01, 0.36, 0.71, '#a8392a');
    m.windows(0.36, 0.1, 0.95, 0.7, 0.24, 0.38, 2, ['right', 'back']);
    m.gable(0.36, 0.1, 0.95, 0.7, 0.5, 0.24, { wall: '#e6c39a' });
    // Wachturm mit Umgang und Glocke
    m.box(0.06, 0.08, 0.36, 0.38, 0, 1.12, '#d9a67c');
    m.windows(0.06, 0.08, 0.36, 0.38, 0.78, 0.96, 3, ['front', 'back', 'left', 'right'], 0.08);
    m.box(0.01, 0.03, 0.41, 0.43, 1.12, 1.18, WOOD, X.wood);
    for (const [u, v] of [[0.04, 0.06], [0.38, 0.06], [0.04, 0.4], [0.38, 0.4]]) m.box(u - 0.014, v - 0.014, u + 0.014, v + 0.014, 1.18, 1.48, WOOD, X.wood);
    for (const [a, b, c, d] of [[0.03, 0.39, 0.39, 0.41], [0.03, 0.05, 0.39, 0.07], [0.03, 0.05, 0.05, 0.41], [0.37, 0.05, 0.39, 0.41]]) m.box(a, b, c, d, 1.27, 1.29, WOOD, X.wood);
    m.round(0.21, 0.23, 1.28, 1.4, 0.055, 0.02, GOLD, X.plain, 10);
    m.gable(0.02, 0.04, 0.4, 0.42, 1.48, 0.2);
    // Löschwasser und Eimer
    m.round(0.19, 0.72, 0, 0.26, 0.12, 0.13, WOOD, X.wood, 12);
    m.round(0.19, 0.72, 0.26, 0.262, 0.11, 0.11, POOL, X.water, 12);
    for (const [u, v] of [[0.42, 0.86], [0.55, 0.9], [0.36, 0.95]]) m.round(u, v, 0, 0.09, 0.03, 0.045, '#a97c4a', X.wood, 8);
  }],
  ruin: [1, (m) => {
    m.flat(0.03, 0.03, 0.97, 0.97, 0.008, '#4a4038', X.soil);
    const wall = (along, fixed, heights, color) => heights.forEach((h, i) => {
      const [a, b] = [0.12 + (i * 0.76) / heights.length, 0.12 + ((i + 1) * 0.76) / heights.length];
      if (h <= 0) return;
      if (along === 'u') m.box(a, fixed, b, fixed + 0.07, 0, h, color);
      else m.box(fixed, a, fixed + 0.07, b, 0, h, color);
    });
    wall('u', 0.12, [0.62, 0.5, 0.56, 0.24, 0.34, 0.14], '#8d7a66');
    wall('v', 0.12, [0.6, 0.42, 0.5, 0.18, 0.1, 0.22], '#7a6856');
    wall('v', 0.81, [0.1, 0, 0.24, 0.3, 0.12, 0.08], '#857260');
    wall('u', 0.81, [0.2, 0.1, 0, 0, 0.16, 0.24], '#927e69');
    // Verkohlte Balken, schräg auf dem Schutt
    for (const [u, v, d, h] of [[0.3, 0.3, 0.42, 0.42], [0.5, 0.24, 0.36, 0.3], [0.36, 0.56, 0.4, 0.2]]) {
      m.face([[u, v, h], [u + 0.06, v, h], [u + 0.06, v + d, 0.02], [u, v + d, 0.02]], [0, 0.5, 1], '#221a15', X.wood);
      m.face([[u, v, h - 0.05], [u, v, h], [u, v + d, 0.02], [u, v + d, 0]], [-1, 0, 0], '#1a1410', X.wood);
      m.face([[u + 0.06, v, h - 0.05], [u + 0.06, v, h], [u + 0.06, v + d, 0.02], [u + 0.06, v + d, 0]], [1, 0, 0], '#1a1410', X.wood);
    }
    for (let i = 0; i < 8; i++) m.ball(0.2 + noise(i, 4) * 0.6, 0.2 + noise(i, 5) * 0.6, 0.01, 0.05 + noise(i, 6) * 0.07, i % 3 ? '#6f6357' : '#97503a', { sides: 6, rings: 4, material: X.soil });
  }],
  // Rauch und Dampf sind durchsichtig und werden deshalb nach allem anderen gezeichnet.
  potterySmoke: [1, (m) => m.round(0.79, 0.42, 0.4, 1.15, 0.03, 0.15, '#e8e4da', X.steam, 12)],
  bathsSmoke: [2, (m) => {
    for (const [u, r] of [[0.58, 0.38], [1.42, 0.29]]) m.round(u, 0.54, 0.84 + r * 0.8, 1.5 + r * 0.8, 0.03, 0.16, '#ffffff', X.steam, 12);
  }],
  fireSmoke: [1, (m) => m.round(0.5, 0.5, 0.7, 2.1, 0.12, 0.36, '#4a423e', X.steam, 12)],
  person: [0, (m) => {
    m.round(0, 0, 0.1, 0.24, 0.05, 0.034, '#ffffff', X.cloth, 9);
    m.round(0, 0, 0.17, 0.18, 0.046, 0.046, '#6b4a2b', X.plain, 9);
    m.round(-0.018, 0, 0, 0.11, 0.013, 0.016, '#b98058', X.legLeft, 6);
    m.round(0.018, 0, 0, 0.11, 0.013, 0.016, '#b98058', X.legRight, 6);
    for (const u of [-0.045, 0.045]) m.round(u, 0.004, 0.13, 0.225, 0.01, 0.013, '#c98f66', u < 0 ? X.legRight : X.legLeft, 6);
    m.ball(0, 0, 0.272, 0.03, '#d9a27a', { sides: 9, rings: 7, k: 1.12 });
    m.ball(0, -0.006, 0.28, 0.0315, '#4a3020', { half: true, sides: 9, rings: 4 });
  }],
  helmet: [0, (m) => {
    m.ball(0, -0.002, 0.283, 0.036, '#d9a93f', { half: true, sides: 9, rings: 4 });
    m.box(-0.004, -0.034, 0.004, 0.03, 0.312, 0.335, '#a8392a', X.plain);
  }],
  // Wasserbogen eines Löschenden, nach vorn (+v)
  water: [0, (m) => {
    for (let i = 0; i < 15; i++) {
      const k = i / 14;
      m.ball(Math.sin(i * 5) * 0.015, 0.08 + k * 0.44, 0.2 + Math.sin(k * Math.PI * 0.72) * 0.34, 0.017 - k * 0.006, i % 2 ? '#8fd2ea' : '#dff5fc', { sides: 6, rings: 4, material: X.glow });
    }
  }],
  shadow: [0, (m) => m.round(0, 0, 0, 0.012, 0.07, 0.07, '#000000', X.blob, 10)],
  basket: [0, (m) => m.round(0, 0.05, 0.2, 0.27, 0.03, 0.045, '#b98a4c', X.plain, 8)],
  rock0: [1, (m) => {
    for (let i = 0; i < 4; i++) m.ball(0.25 + noise(i, 1) * 0.5, 0.25 + noise(i, 2) * 0.5, 0.02, 0.18 + noise(i, 3) * 0.16, i % 2 ? '#a8a294' : '#8f897c', { k: 1.1, sides: 6, rings: 4, material: X.soil });
  }],
  trees0: [1, (m) => { m.tree(0.28, 0.3, 0, 1); m.tree(0.74, 0.42, 1, 0.95); m.tree(0.45, 0.78, 2, 1.05); }],
  trees1: [1, (m) => { m.tree(0.3, 0.26, 1, 1.05); m.tree(0.72, 0.36, 2, 0.95); m.tree(0.44, 0.76, 0, 1.1); }],
  trees2: [1, (m) => { m.tree(0.26, 0.34, 2, 1); m.tree(0.7, 0.28, 0, 1.1); m.tree(0.62, 0.78, 1, 1); }],
};
for (let stage = 0; stage < 3; stage++) {
  BUILD[`farm${stage}`] = [2, (m) => {
    m.flat(0, 0, 2, 2, 0.008, '#a8823f', X.soil);
    m.box(0.12, 0.12, 0.88, 0.72, 0, 0.42, '#e9dcba');
    m.opening('front', 0.38, 0.22, 0, 0.3, 0.72, WOOD);
    m.windows(0.12, 0.12, 0.88, 0.72, 0.2, 0.32, 2, ['left', 'right', 'back']);
    m.gable(0.12, 0.12, 0.88, 0.72, 0.42, 0.26, { color: '#b98d52', material: X.thatch, wall: '#e9dcba', over: 0.07 });
    const tall = [0.05, 0.12, 0.2][stage];
    const color = ['#8fae4a', '#c9bb4e', '#eacb5c'][stage];
    for (let v = 0.12; v < 1.95; v += 0.13) {
      for (let u = 0.08; u < 1.95; u += 0.1) {
        if (u < 0.98 && v < 0.98) continue;
        const [a, b] = [u + noise(u, v) * 0.05, v + noise(v, u) * 0.04];
        const high = tall * (0.85 + noise(u + 3, v) * 0.3);
        m.face([[a - 0.045, b, 0], [a + 0.045, b, 0], [a + 0.028, b, high], [a - 0.028, b, high]], [0, 0.4, 1], color, X.crop);
        m.face([[a, b - 0.045, 0], [a, b + 0.045, 0], [a, b + 0.028, high], [a, b - 0.028, high]], [0.4, 0, 1], color, X.crop);
      }
    }
    for (const [u, v] of [[1.1, 0.25], [1.3, 0.4]]) m.round(u, v, 0, 0.2, 0.1, 0.05, '#d9b84e', X.thatch, 8);
  }];
}
HOUSES.forEach((paint, level) => { BUILD[`house${level}`] = [1, paint]; });

/**
 * Wo es an einem Gebäude brennt: [u, v, Höhe, Maß] in Feldern ab der Ecke, die Schauseite
 * liegt bei großem v. Die Höhe sitzt knapp unter der Oberfläche, sonst schweben die Flammen.
 * Neues brennbares Gebäude: hier eintragen, sonst brennt es nur in der Mitte am Boden.
 */
const BLAZE_SPOTS = {
  house0: [[0.28, 0.3, 0.2, 0.4], [0.72, 0.54, 0.2, 0.4]],
  house1: [[0.34, 0.47, 0.5, 0.5], [0.66, 0.47, 0.5, 0.5]],
  house2: [[0.33, 0.49, 0.65, 0.55], [0.67, 0.49, 0.65, 0.55]],
  house3: [[0.3, 0.335, 1.04, 0.48], [0.7, 0.335, 1.04, 0.48], [0.28, 0.78, 0.46, 0.28]],
  house4: [[0.5, 0.205, 0.76, 0.32], [0.2, 0.205, 0.76, 0.3], [0.8, 0.205, 0.76, 0.3], [0.165, 0.72, 0.5, 0.26]],
  house5: [[0.5, 0.205, 1.04, 0.32], [0.2, 0.205, 1.04, 0.3], [0.8, 0.205, 1.04, 0.3], [0.165, 0.72, 0.5, 0.26]],
  house6: [[0.5, 0.35, 1.3, 0.4], [0.17, 0.35, 1.03, 0.26], [0.83, 0.35, 1.03, 0.26]],
  farm: [[0.5, 0.42, 0.54, 0.55], [1.5, 0.7, 0, 0.7], [0.6, 1.5, 0, 0.7], [1.45, 1.5, 0, 0.8]],
  granary: [[1, 0.87, 1.14, 0.75], [0.5, 0.87, 1.14, 0.7], [1.5, 0.87, 1.14, 0.7]],
  market: [[0.48, 0.21, 0.14, 0.55], [0.26, 0.72, 0.14, 0.55], [0.73, 0.68, 0.14, 0.55]],
  claypit: [[0.42, 0.46, 0.05, 0.5], [0.67, 0.89, 0.12, 0.24]],
  pottery: [[0.33, 0.36, 0.55, 0.45], [0.79, 0.42, 0.2, 0.42]],
  theatre: [[1.1, 1.62, 0.13, 0.55], [0.55, 1.62, 0.13, 0.45],
    ...[0.12, 0.32, 0.5, 0.68, 0.88].map((k) => [1 - Math.cos(k * Math.PI) * 0.72, 1.04 - Math.sin(k * Math.PI) * 0.72, 0.57, 0.36])],
  harbour: [[0.73, 0.52, 0.85, 0.6], [0.36, 0.52, 0.85, 0.5], [1.1, 0.52, 0.85, 0.5], [0.5, 1.46, 0.08, 0.45]],
};
/** Dieselben Stellen, von der Mitte des Gebäudes aus: [{ u, v, z, scale }]. */
export function blazeSpots(name, span) {
  return (BLAZE_SPOTS[name] ?? [[span / 2, span / 2, 0.05, span * 0.8]])
    .map(([u, v, z, scale]) => ({ u: u - span / 2, v: v - span / 2, z, scale }));
}

export const buildModels = () => Object.fromEntries(Object.entries(BUILD).map(([name, [span, paint]]) => {
  const mesh = new Mesh(span);
  paint(mesh);
  return [name, mesh.finish()];
}));

const FAR = 70;                  // so weit reicht das Land über den Kartenrand hinaus
export const WATER_LEVEL = -0.07;

export function groundMesh(city, isRoad) {
  const { size, terrain } = city.map;
  const mesh = new Mesh(0);
  const kind = (x, y) => TERRAIN[terrain[y * size + x]].id;
  const edge = (i) => (i === 0 ? -FAR : i);
  const far = (i) => (i === size ? size + FAR : i);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [x0, y0, x1, y1] = [edge(x), edge(y), far(x + 1), far(y + 1)];
      const id = kind(x, y);
      if (id === 'water') {
        mesh.flat(x0, y0, x1, y1, WATER_LEVEL, '#3f8bab', X.water);
        for (const [nx, ny, corners, out] of [
          [x - 1, y, [[x, y0], [x, y1]], [1, 0, 0]], [x + 1, y, [[x + 1, y0], [x + 1, y1]], [-1, 0, 0]],
          [x, y - 1, [[x0, y], [x1, y]], [0, 1, 0]], [x, y + 1, [[x0, y + 1], [x1, y + 1]], [0, -1, 0]],
        ]) {
          if (nx < 0 || ny < 0 || nx >= size || ny >= size || kind(nx, ny) === 'water') continue;
          const [[au, av], [bu, bv]] = corners;
          mesh.face([[au, av, WATER_LEVEL - 0.1], [bu, bv, WATER_LEVEL - 0.1], [bu, bv, 0], [au, av, 0]], out, '#cdb67c', X.soil);
        }
        continue;
      }
      if (id === 'fertile') {
        mesh.flat(x, y, x + 1, y + 1, 0, '#a8823f', X.soil);
        if (x0 !== x || y0 !== y || x1 !== x + 1 || y1 !== y + 1) mesh.flat(x0, y0, x1, y1, -0.004, '#8cab55', X.grass);
      } else {
        mesh.flat(x0, y0, x1, y1, 0, id === 'rock' ? '#a09c74' : '#8cab55', X.grass);
      }
      if (isRoad(x, y)) mesh.flat(x, y, x + 1, y + 1, 0.006, '#bfb196', X.road);
    }
  }
  return mesh.finish();
}
